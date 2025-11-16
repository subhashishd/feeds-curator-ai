/**
 * GET /api/health
 * Health check endpoint for deployment monitoring
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/postgres';
import { redis } from '@/lib/db/redis';
import { logger } from '@/lib/logger';

export async function GET() {
  try {
    // Check database connection
    const dbHealth = await checkDatabase();
    
    // Check Redis connection
    const redisHealth = await checkRedis();

    const allHealthy = dbHealth.success && redisHealth.success;

    const response = {
      success: allHealthy,
      status: allHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        database: dbHealth,
        redis: redisHealth,
      },
    };

    logger.info({
      msg: 'Health check',
      status: response.status,
    });

    return NextResponse.json(response, {
      status: allHealthy ? 200 : 503,
    });
  } catch (error) {
    logger.error({
      msg: 'Health check failed',
      error,
    });

    return NextResponse.json(
      {
        success: false,
        status: 'unhealthy',
        error: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}

async function checkDatabase() {
  try {
    // Simple query to verify database connection
    await prisma.$queryRaw`SELECT 1`;
    return {
      success: true,
      message: 'Connected',
    };
  } catch (error) {
    logger.warn({
      msg: 'Database health check failed',
      error,
    });
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Connection failed',
    };
  }
}

async function checkRedis() {
  try {
    // Ping Redis to verify connection
    await redis.ping();
    return {
      success: true,
      message: 'Connected',
    };
  } catch (error) {
    logger.warn({
      msg: 'Redis health check failed',
      error,
    });
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Connection failed',
    };
  }
}
