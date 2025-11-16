/**
 * Server-Sent Events (SSE) endpoint for progressive feed loading
 * POST /api/feed/stream
 *
 * Streams articles progressively as they arrive from parallel interest processing
 * Events: fetch_started, initial_load, article_batch, still_loading, fetch_complete
 */

import { NextRequest, NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/ai/agent-system";
import { ArticleMerger } from "@/lib/feed/article-merger";
import { redis } from "@/lib/db/redis";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db/postgres";
import * as crypto from "crypto";
import type { Article } from "@/lib/ai/agents/types";

interface FeedStreamRequest {
  interests: string[];
  sessionId?: string;
  userId?: string;
}

function getCacheKey(interests: string[]): string {
  const sorted = interests.sort();
  const hash = crypto
    .createHash("sha256")
    .update(sorted.join(","))
    .digest("hex")
    .slice(0, 16);
  return `feed:stream:${hash}`;
}

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();

  try {
    const body: FeedStreamRequest = await request.json();

    if (!body.interests || body.interests.length === 0) {
      return NextResponse.json(
        { error: "interests array required" },
        { status: 400 }
      );
    }

    // Create SSE response with streaming
    const response = new Response(
      new ReadableStream({
        async start(controller) {
          try {
            const encoder = new TextEncoder();

            // Helper to send SSE event
            const sendEvent = (eventType: string, data: any) => {
              const event = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
              controller.enqueue(encoder.encode(event));
              logger.debug({
                msg: "SSE event sent",
                eventType,
                requestId,
              });
            };

            logger.info({
              msg: "Feed stream request started",
              requestId,
              interests: body.interests,
              interestCount: body.interests.length,
            });

            // Check Redis cache first
            const cacheKey = getCacheKey(body.interests);
            const cached = await redis
              .get(cacheKey)
              .catch((err) => {
                logger.warn({ msg: "Cache read error", err });
                return null;
              });

            if (cached) {
              logger.info({
                msg: "Cache hit",
                requestId,
                cacheKey,
              });

              const cachedData = JSON.parse(cached);
              // Get session to include expiration info
              const session = body.sessionId ? 
                await prisma.anonymousSession.findUnique({
                  where: { sessionId: body.sessionId },
                }) : null;
              
              sendEvent("initial_load", {
                articles: cachedData.articles,
                layout: cachedData.layout,
                fromCache: true,
                message: "Loading from cache...",
                sessionExpiresAt: session?.expiresAt,
              });
              controller.close();
              return;
            }

            // Emit fetch started
            sendEvent("fetch_started", {
              interests: body.interests,
              message: "Discovering content sources...",
            });

            // Track collected articles
            let collectedArticles: Article[] = [];
            let hasEmittedInitialLoad = false;
            let timeoutFired = false;

            // 1.5s timeout for "still_loading" message
            const timeout = setTimeout(() => {
              if (!hasEmittedInitialLoad) {
                timeoutFired = true;
                sendEvent("still_loading", {
                  message:
                    "Taking a bit longer than expected, but we're still discovering sources...",
                });
              }
            }, 1500);

            try {
              // Use Orchestrator to run full agent pipeline with streaming
              const orchestrator = getOrchestrator();
              
              // Start fetch in background (do not await) so SSE isn't blocked by a hanging extractor
              let feedResponse: any = null;
              orchestrator
                .generateFeedStream(
                  body.interests,
                  {
                    sessionId: body.sessionId,
                    userId: body.userId,
                    requestId,
                  },
                  async (batchArticles: Article[], fromInterests: string[]) => {
                    collectedArticles.push(...batchArticles);

                    // Merge and emit if we have enough for initial load (lowered threshold)
                    if (
                      collectedArticles.length >= 1 &&
                      !hasEmittedInitialLoad
                    ) {
                      hasEmittedInitialLoad = true;
                      clearTimeout(timeout);

                      const merged = ArticleMerger.merge(collectedArticles, 5);
                      const layout = ArticleMerger.formatForLayout(merged);

                      // Get session to include expiration info
                      const session = body.sessionId ?
                        await prisma.anonymousSession.findUnique({
                          where: { sessionId: body.sessionId },
                        }) : null;
                      
                      sendEvent("initial_load", {
                        articles: merged,
                        layout,
                        fromInterests,
                        message: "Here's what we found...",
                        sessionExpiresAt: session?.expiresAt,
                      });
                    } else if (
                      collectedArticles.length >= 1 &&
                      hasEmittedInitialLoad
                    ) {
                      // Send batch update after initial load
                      sendEvent("article_batch", {
                        articles: batchArticles,
                        fromInterests,
                        count: collectedArticles.length,
                      });
                    }
                  }
                )
                .then((result) => { feedResponse = result; })
                .catch((err) => {
                  logger.error({
                    msg: 'Background feed generation error (non-blocking)',
                    error: err instanceof Error ? err.message : 'Unknown',
                    requestId,
                  });
                });

              clearTimeout(timeout);

              // Query DB immediately with 7-day window (don't wait for orchestrator)
              const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
              const dbArticles = await prisma.article.findMany({
                where: {
                  category: { in: body.interests },
                  createdAt: { gte: sevenDaysAgo },
                },
                take: 20,
                orderBy: { createdAt: 'desc' },
              });

              logger.info({
                msg: 'DB articles fetched (7-day window)',
                count: dbArticles.length,
                sevenDaysAgo,
                requestId,
              });

              // ALWAYS trigger Python Celery worker for background fetch (regardless of DB results)
              try {
                const pythonApiUrl = process.env.PYTHON_API_URL || 'http://localhost:8000';
                const userId = body.userId || body.sessionId || `session_${Date.now()}`;
                
                logger.info({
                  msg: 'Calling Python orchestrator to queue background worker',
                  pythonApiUrl,
                  userId,
                  interests: body.interests,
                  dbArticlesFound: dbArticles.length,
                  requestId,
                });
                
                // Non-blocking background call
                fetch(`${pythonApiUrl}/feed/generate`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify({
                    userId,
                    interests: body.interests,
                  }),
                })
                  .then(async (pythonResponse) => {
                    if (pythonResponse.ok) {
                      const jobData = await pythonResponse.json();
                      logger.info({
                        msg: 'Python Celery job queued successfully',
                        jobId: jobData.jobId,
                        status: jobData.status,
                        requestId,
                      });
                    } else {
                      const errorText = await pythonResponse.text();
                      logger.error({
                        msg: 'Failed to queue Python Celery job',
                        status: pythonResponse.status,
                        error: errorText,
                        requestId,
                      });
                    }
                  })
                  .catch((pythonError) => {
                    logger.error({
                      msg: 'Error calling Python orchestrator',
                      error: pythonError instanceof Error ? pythonError.message : 'Unknown',
                      requestId,
                    });
                  });
              } catch (pythonError) {
                logger.error({
                  msg: 'Error triggering Python orchestrator',
                  error: pythonError instanceof Error ? pythonError.message : 'Unknown',
                  requestId,
                });
              }

              // If we have DB articles, emit them immediately
              if (dbArticles.length > 0) {
                const formattedDbArticles = dbArticles.map((a) => ({
                  id: a.id,
                  title: a.title,
                  summary: a.summary || '',
                  content: a.content || '',
                  url: a.url,
                  author: a.author || undefined,
                  source: a.source,
                  category: a.category,
                  tags: a.tags,
                  publishedAt: a.createdAt.toISOString(),
                  upvotes: a.upvotes || 0,
                  comments: a.comments || 0,
                }));

                collectedArticles.push(...formattedDbArticles);
                hasEmittedInitialLoad = true;
                clearTimeout(timeout);

                const merged = ArticleMerger.merge(formattedDbArticles, 5);
                const layout = ArticleMerger.formatForLayout(merged);
                const session = body.sessionId ?
                  await prisma.anonymousSession.findUnique({
                    where: { sessionId: body.sessionId },
                  }) : null;

                sendEvent('initial_load', {
                  articles: merged,
                  layout,
                  fromInterests: body.interests,
                  message: `Found ${formattedDbArticles.length} articles in database`,
                  sessionExpiresAt: session?.expiresAt,
                });

                logger.info({
                  msg: 'DB articles emitted immediately',
                  count: formattedDbArticles.length,
                  requestId,
                });
              } else {
                // No DB articles found in 7-day window
                logger.warn({
                  msg: 'No articles found in 7-day window',
                  interests: body.interests,
                  requestId,
                });

                sendEvent('no_articles_found', {
                  interests: body.interests,
                  message: `No articles found for: ${body.interests.join(', ')} in the last 7 days`,
                });
              }

              const finalArticles = collectedArticles.length > 0 ? collectedArticles : [];

              logger.info({
                msg: 'Feed initial response sent to client',
                requestId,
                totalArticles: finalArticles.length,
                note: 'Orchestrator continues fetching externally in background',
              });

              // Emit completion (orchestrator still runs in background)
              sendEvent('fetch_complete', {
                totalArticles: finalArticles.length,
                message: finalArticles.length === 0 ? 'Searching for articles...' : 'Feed ready! New articles may arrive...',
              });

              logger.info({
                msg: "Feed stream completed (via orchestrator)",
                requestId,
                totalArticles: finalArticles.length,
              });

              // Calculate reference date for polling: max createdAt from initial articles
              const maxCreatedDate = collectedArticles.length > 0
                ? new Date(Math.max(...collectedArticles.map(a => new Date(a.publishedAt).getTime())))
                : new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

              logger.info({
                msg: 'Polling will check for articles after',
                referenceDate: maxCreatedDate,
                collectedCount: collectedArticles.length,
                requestId,
              });

              // Keep connection open for 60s to poll for newly stored articles
              const startTime = Date.now();
              const seenArticleUrls = new Set(collectedArticles.map((a) => a.url));
              
              const pollingInterval = setInterval(async () => {
                try {
                  const elapsedSecs = Math.round((Date.now() - startTime) / 1000);
                  
                  // Check if 60s elapsed
                  if (Date.now() - startTime > 60000) {
                    clearInterval(pollingInterval);
                    console.log(`>>> [POLLING] Reached 60s timeout, closing connection (requestId: ${requestId})`);
                    logger.info({ msg: 'Polling timeout reached, closing connection', requestId, elapsedSecs });
                    controller.close();
                    return;
                  }

                  // Query DB for articles created after reference date matching interests
                  console.log(`>>> [POLLING ${elapsedSecs}s] Checking for articles after ${maxCreatedDate.toISOString()} (interests: ${body.interests.join(', ')})`);
                  
                  const newArticles = await prisma.article.findMany({
                    where: {
                      category: { in: body.interests },
                      createdAt: { gte: maxCreatedDate },
                    },
                    take: 10,
                    orderBy: { createdAt: 'desc' },
                  });

                  console.log(`>>> [POLLING ${elapsedSecs}s] DB returned ${newArticles.length} articles total`);

                  // Filter out articles we've already seen
                  const unseenArticles = newArticles.filter(
                    (article) => !seenArticleUrls.has(article.url)
                  );

                  console.log(`>>> [POLLING ${elapsedSecs}s] After dedup: ${unseenArticles.length} unseen articles`);

                  if (unseenArticles.length > 0) {
                    console.log(`>>> [POLLING ${elapsedSecs}s] ✓ Found ${unseenArticles.length} new articles! Emitting...`);
                    logger.info({
                      msg: 'New articles discovered via polling',
                      count: unseenArticles.length,
                      requestId,
                      elapsedSecs,
                    });

                    // Mark as seen
                    unseenArticles.forEach((a) => seenArticleUrls.add(a.url));

                    // Transform to Article format and emit
                    const formattedArticles = unseenArticles.map((a) => ({
                      id: a.id,
                      title: a.title,
                      summary: a.summary || '',
                      content: a.content || '',
                      url: a.url,
                      author: a.author || undefined,
                      source: a.source,
                      category: a.category,
                      tags: a.tags,
                      publishedAt: a.publishedAt?.toISOString() || new Date().toISOString(),
                      upvotes: a.upvotes || 0,
                      comments: a.comments || 0,
                    }));

                    sendEvent('new_articles_available', {
                      articles: formattedArticles,
                      count: formattedArticles.length,
                    });
                  }
                } catch (pollError) {
                  logger.warn({
                    msg: 'Polling error',
                    error: pollError instanceof Error ? pollError.message : 'Unknown',
                    requestId,
                  });
                }
              }, 5000); // Poll every 5 seconds
            } catch (error) {
              clearTimeout(timeout);
              logger.error({
                msg: "Parallel processing error",
                error,
                requestId,
              });

              sendEvent("error", {
                error:
                  error instanceof Error ? error.message : "Processing error",
              });
              controller.close();
            }
          } catch (error) {
            logger.error({
              msg: "Stream controller error",
              error,
              requestId,
            });

            const encoder = new TextEncoder();
            const event = `event: error\ndata: ${JSON.stringify({
              error: error instanceof Error ? error.message : "Unknown error",
            })}\n\n`;
            controller.enqueue(encoder.encode(event));
            controller.close();
          }
        },
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no", // Disable Nginx buffering
        },
      }
    );

    return response;
  } catch (error) {
    logger.error({
      msg: "Feed stream error",
      error,
      requestId,
    });

    return NextResponse.json(
      {
        error: "Failed to stream feed",
      },
      { status: 500 }
    );
  }
}
