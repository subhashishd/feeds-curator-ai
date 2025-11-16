/**
 * Metrics endpoint for performance monitoring
 * Returns aggregated performance statistics and cost analysis
 */

import { NextRequest, NextResponse } from 'next/server';
import { getOrchestrator } from '@/lib/ai/agent-system';
import { logger } from '@/lib/logger';

/**
 * GET /api/metrics - Returns current performance metrics
 * 
 * Query parameters:
 * - format: 'stats' (aggregated) | 'raw' (all metrics) | 'summary' (text) - default: 'stats'
 * - reset: 'true' to clear metrics after reading - default: 'false'
 */
export async function GET(request: NextRequest) {
  try {
    const orchestrator = getOrchestrator();
    const searchParams = request.nextUrl.searchParams;
    const format = searchParams.get('format') || 'stats';
    const shouldReset = searchParams.get('reset') === 'true';

    let responseData: any;

    switch (format) {
      case 'raw': {
        const metrics = orchestrator.getMetrics();
        responseData = {
          format: 'raw',
          count: metrics.length,
          metrics,
        };
        break;
      }

      case 'summary': {
        const summary = orchestrator.getMetricsSummary();
        responseData = {
          format: 'summary',
          text: summary,
        };
        break;
      }

      case 'stats':
      default: {
        const stats = orchestrator.getPerformanceStats();
        responseData = {
          format: 'stats',
          timestamp: new Date().toISOString(),
          ...stats,
        };
        break;
      }
    }

    // Log metrics access
    logger.info({
      msg: 'Metrics endpoint accessed',
      format,
      metricsCount: orchestrator.getMetrics().length,
    });

    // Clear metrics if requested
    if (shouldReset) {
      orchestrator.clearMetrics();
      responseData.note = 'Metrics cleared after reading';
    }

    return NextResponse.json(responseData);
  } catch (error) {
    logger.error({
      msg: 'Error fetching metrics',
      error,
    });

    return NextResponse.json(
      {
        error: 'Failed to fetch metrics',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

/**
 * POST /api/metrics - For future webhook/export functionality
 */
export async function POST(request: NextRequest) {
  try {
    const orchestrator = getOrchestrator();
    const body = await request.json();
    const { action } = body;

    if (action === 'export') {
      const stats = orchestrator.getPerformanceStats();
      // Could export to external monitoring service here
      return NextResponse.json({
        success: true,
        message: 'Metrics exported',
        stats,
      });
    }

    if (action === 'reset') {
      orchestrator.clearMetrics();
      return NextResponse.json({
        success: true,
        message: 'Metrics cleared',
      });
    }

    return NextResponse.json(
      { error: 'Unknown action', supportedActions: ['export', 'reset'] },
      { status: 400 }
    );
  } catch (error) {
    logger.error({
      msg: 'Error processing metrics request',
      error,
    });

    return NextResponse.json(
      {
        error: 'Failed to process metrics request',
        details: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
