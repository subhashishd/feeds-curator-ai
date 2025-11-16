/**
 * POST /api/search
 * Quick search for articles without full curation
 */

import { NextRequest, NextResponse } from 'next/server';
import { searchForArticles } from '@/lib/ai/agent-system';
import { logger } from '@/lib/logger';

/**
 * Calculate source distribution for analytics
 */
function getSourceBreakdown(articles: any[]): Record<string, number> {
  const breakdown: Record<string, number> = {};
  for (const article of articles) {
    const source = article.source || 'unknown';
    breakdown[source] = (breakdown[source] || 0) + 1;
  }
  return breakdown;
}

interface SearchRequest {
  query: string;
  userId?: string;
  sessionId?: string;
  interests?: string[];
  geography?: string;
  language?: string;
}

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();
  const startTime = Date.now();

  try {
    logger.info({
      msg: 'Search request received',
      requestId,
    });

    const body: SearchRequest = await request.json();

    // Validate input
    if (!body.query || typeof body.query !== 'string' || body.query.trim().length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'query is required and must be a non-empty string',
        },
        { status: 400 }
      );
    }

    // Search articles
    const articles = await searchForArticles(body.query, {
      userId: body.userId,
      sessionId: body.sessionId,
      interests: body.interests,
      geography: body.geography,
      language: body.language,
      requestId,
    });

    const latency = Date.now() - startTime;

    logger.info({
      msg: 'Search completed',
      requestId,
      resultsCount: articles.length,
      latency,
    });

    // Add source attribution to each article for UI badges
    const articlesWithSource = articles.map((article: any) => ({
      ...article,
      source: article.source || 'unknown',
    }));

    return NextResponse.json(
      {
        success: true,
        data: articlesWithSource,
        metadata: {
          requestId,
          latency,
          resultCount: articlesWithSource.length,
          searchedAt: new Date().toISOString(),
          // Source distribution for analytics
          sourceBreakdown: getSourceBreakdown(articlesWithSource),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    const latency = Date.now() - startTime;

    logger.error({
      msg: 'Search failed',
      error,
      requestId,
      latency,
    });

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Search failed',
      },
      { status: 500 }
    );
  }
}
