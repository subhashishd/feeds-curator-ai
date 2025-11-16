/**
 * POST /api/auth/transfer-preferences
 * Transfer anonymous session preferences to authenticated user after sign-in
 */

import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { transferPreferencesToAuthenticatedUser } from '@/lib/db/sessions';
import { logger } from '@/lib/logger';

interface TransferRequest {
  sessionId: string;
}

export async function POST(request: NextRequest) {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const body: TransferRequest = await request.json();

    if (!body.sessionId) {
      return NextResponse.json(
        { error: 'sessionId required' },
        { status: 400 }
      );
    }

    // Transfer preferences from anonymous session to authenticated user
    const user = await transferPreferencesToAuthenticatedUser(
      body.sessionId,
      userId
    );

    logger.info({
      msg: 'Preferences transferred to authenticated user',
      sessionId: body.sessionId,
      userId,
      interests: user.interests,
    });

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        interests: user.interests,
      },
    });
  } catch (error) {
    logger.error({
      msg: 'Failed to transfer preferences',
      error,
    });

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Transfer failed' },
      { status: 500 }
    );
  }
}
