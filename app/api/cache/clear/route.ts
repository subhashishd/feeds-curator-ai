import { NextResponse } from 'next/server';
import { redis } from '@/lib/db/redis';
import { logger } from '@/lib/logger';

export async function POST() {
  try {
    // Clear all feed:* keys
    const result = await redis.eval(
      `return redis.call('del', unpack(redis.call('keys', ARGV[1])))`,
      0,
      'feed:*'
    );

    logger.info({
      msg: 'Cache cleared',
      keysDeleted: result,
    });

    return NextResponse.json({
      success: true,
      message: 'Cache cleared',
      keysDeleted: result,
    });
  } catch (error) {
    logger.error({
      msg: 'Failed to clear cache',
      error,
    });

    return NextResponse.json(
      { error: 'Failed to clear cache' },
      { status: 500 }
    );
  }
}
