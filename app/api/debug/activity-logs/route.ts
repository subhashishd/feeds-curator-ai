/**
 * Debug endpoint: Return recent activity logs from server
 * Shows user what background tasks are running
 */

import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';

// Store in-memory logs (in production, use a proper logging service)
const activityLogs: Array<{
  timestamp: Date;
  level: 'info' | 'warn' | 'error';
  message: string;
  details?: any;
}> = [];

// Keep only last 100 entries
const MAX_LOGS = 100;

export function addActivityLog(
  message: string,
  level: 'info' | 'warn' | 'error' = 'info',
  details?: any
) {
  activityLogs.push({
    timestamp: new Date(),
    level,
    message,
    details,
  });

  if (activityLogs.length > MAX_LOGS) {
    activityLogs.shift();
  }
}

export async function GET() {
  return NextResponse.json({
    logs: activityLogs.slice(-50), // Return last 50
    timestamp: new Date(),
  });
}
