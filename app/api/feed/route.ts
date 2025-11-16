/**
 * POST /api/feed
 * Generate personalized feed using the multi-agent system
 */

import { NextRequest, NextResponse } from 'next/server';
import { generatePersonalizedFeed } from '@/lib/ai/agent-system';
import { logger } from '@/lib/logger';

interface FeedRequest {
  interests: string[];
  userId?: string;
  sessionId?: string;
}

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    logger.info({
      msg: 'Feed request received',
      requestId,
    });

    const body: FeedRequest = await request.json();

    // Validate input
    if (!body.interests || !Array.isArray(body.interests) || body.interests.length === 0) {
      logger.warn({
        msg: 'Invalid feed request: no interests provided',
        requestId,
      });

      return NextResponse.json(
        {
          success: false,
          error: 'interests array is required and must not be empty',
        },
        { status: 400 }
      );
    }

    // Generate feed using orchestrator
    const feed = await generatePersonalizedFeed(body.interests, {
      userId: body.userId,
      sessionId: body.sessionId,
      requestId,
    });

    const latency = Date.now() - startTime;

    // Validate feed response
    if (!feed || !feed.metadata) {
      logger.error({
        msg: 'Invalid feed response from orchestrator',
        requestId,
        feed: JSON.stringify(feed).substring(0, 200),
      });
      throw new Error('Feed response missing required metadata');
    }

    logger.info({
      msg: 'Feed generated successfully',
      requestId,
      articlesCount: feed.metadata?.totalArticles || 0,
      latency,
    });

    return NextResponse.json(
      {
        success: true,
        data: feed,
        metadata: {
          requestId,
          latency,
          generatedAt: new Date().toISOString(),
          // Source attribution & performance (if provided by agents)
          sources: (feed as any)?.metadata?.sources || ['database'],
          dbArticles: (feed as any)?.metadata?.dbArticles || 0,
          externalArticles: (feed as any)?.metadata?.externalArticles || 0,
          sourcesFetched: (feed as any)?.metadata?.sourcesFetched || [],
          fromCache: (feed as any)?.metadata?.fromCache || false,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const latency = Date.now() - startTime;

    logger.error({
      msg: 'Feed generation failed',
      error,
      requestId,
      latency,
    });

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate feed',
      },
      { status: 500 }
    );
  }
}
