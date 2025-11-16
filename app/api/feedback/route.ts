/**
 * POST /api/feedback
 * Record user feedback for articles (thumbs up/down)
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/postgres';
import { logger } from '@/lib/logger';

interface FeedbackRequest {
  articleId: string;
  feedback: 'USEFUL' | 'NOT_USEFUL' | 'READ' | 'BOOKMARK';
  userId?: string;
  sessionId?: string;
}

export async function POST(request: NextRequest) {
  const requestId = crypto.randomUUID();

  try {
    logger.info({
      msg: 'Feedback request received',
      requestId,
    });

    const body: FeedbackRequest = await request.json();

    // Validate input
    if (!body.articleId || typeof body.articleId !== 'string') {
      return NextResponse.json(
        {
          success: false,
          error: 'articleId is required and must be a string',
        },
        { status: 400 }
      );
    }

    if (!body.feedback || !['USEFUL', 'NOT_USEFUL', 'READ', 'BOOKMARK'].includes(body.feedback)) {
      return NextResponse.json(
        {
          success: false,
          error: 'feedback must be one of: USEFUL, NOT_USEFUL, READ, BOOKMARK',
        },
        { status: 400 }
      );
    }

    if (!body.userId && !body.sessionId) {
      return NextResponse.json(
        {
          success: false,
          error: 'Either userId or sessionId must be provided',
        },
        { status: 400 }
      );
    }

    // For logged-in users only (with userId)
    if (body.userId) {
      // Verify user exists
      const user = await prisma.user.findUnique({
        where: { id: body.userId },
      });

      if (!user) {
        return NextResponse.json(
          {
            success: false,
            error: 'User not found',
          },
          { status: 404 }
        );
      }

      // Record interaction
      const interaction = await prisma.userArticleInteraction.upsert({
        where: {
          userId_articleId_type: {
            userId: body.userId,
            articleId: body.articleId,
            type: body.feedback,
          },
        },
        update: {
          createdAt: new Date(),
        },
        create: {
          userId: body.userId,
          articleId: body.articleId,
          type: body.feedback,
        },
      });

      logger.info({
        msg: 'Feedback recorded',
        requestId,
        userId: body.userId,
        articleId: body.articleId,
        feedback: body.feedback,
      });

      return NextResponse.json(
        {
          success: true,
          data: {
            interactionId: interaction.id,
            recordedAt: interaction.createdAt.toISOString(),
          },
        },
        { status: 200 }
      );
    }

    // For anonymous users, would typically store in session/localStorage
    // Here we just log it (no database storage for anon users)
    logger.info({
      msg: 'Anonymous feedback received',
      requestId,
      sessionId: body.sessionId,
      articleId: body.articleId,
      feedback: body.feedback,
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Feedback recorded (anonymous)',
        data: {
          recordedAt: new Date().toISOString(),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    logger.error({
      msg: 'Feedback recording failed',
      error,
      requestId,
    });

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to record feedback',
      },
      { status: 500 }
    );
  }
}
