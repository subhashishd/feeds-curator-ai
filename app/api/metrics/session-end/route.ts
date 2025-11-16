/**
 * POST /api/metrics/session-end
 * Record metrics for ended anonymous session
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/postgres';
import { recordSessionMetrics } from '@/lib/db/sessions';
import { logger } from '@/lib/logger';

interface SessionEndRequest {
  sessionId: string;
  interests: string[];
  totalArticlesViewed: number;
  totalFeedbackGiven: number;
  sessionDurationSeconds?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body: SessionEndRequest = await request.json();

    if (!body.sessionId) {
      return NextResponse.json(
        { error: 'sessionId required' },
        { status: 400 }
      );
    }

    // Record metrics
    await recordSessionMetrics(body.sessionId, {
      interests: body.interests,
      totalArticlesViewed: body.totalArticlesViewed,
      totalFeedbackGiven: body.totalFeedbackGiven,
      sessionDurationSeconds: body.sessionDurationSeconds,
    });

    logger.info({
      msg: 'Session metrics recorded',
      sessionId: body.sessionId,
      interests: body.interests,
      articlesViewed: body.totalArticlesViewed,
      feedbackGiven: body.totalFeedbackGiven,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({
      msg: 'Failed to record session metrics',
      error,
    });

    return NextResponse.json(
      { error: 'Failed to record metrics' },
      { status: 500 }
    );
  }
}
