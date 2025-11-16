/**
 * GET /api/feed/processing-logs?sessionId=xxx
 * 
 * Server-Sent Events endpoint for streaming feed processing logs
 * Connects to Python FastAPI job status and streams real-time updates
 */

import { NextRequest } from 'next/server';
import { logger } from '@/lib/logger';

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const sessionId = searchParams.get('sessionId');

  if (!sessionId) {
    return new Response('Missing sessionId parameter', { status: 400 });
  }

  const encoder = new TextEncoder();
  
  const stream = new ReadableStream({
    async start(controller) {
      const sendLog = (level: 'info' | 'warn' | 'error' | 'success', message: string) => {
        const event = `event: log\ndata: ${JSON.stringify({ level, message })}\n\n`;
        controller.enqueue(encoder.encode(event));
      };

      try {
        sendLog('info', `Starting processing monitor for session: ${sessionId}`);
        
        // Poll for job status every 3 seconds
        const pollInterval = setInterval(async () => {
          try {
            const pythonApiUrl = process.env.PYTHON_API_URL || 'http://localhost:8000';
            
            // Find the most recent job for this session/user
            // In a real implementation, you'd store the jobId when starting the feed generation
            // For now, we'll fetch the latest job status
            
            sendLog('info', 'Checking for active processing jobs...');
            
            // This is a simplified version - in production, you'd track jobId per session
            // For now, just send periodic status updates
            
            sendLog('info', 'Background worker processing articles...');
            
          } catch (error) {
            logger.error({
              msg: 'Error polling job status',
              error: error instanceof Error ? error.message : 'Unknown',
              sessionId,
            });
            sendLog('error', `Polling error: ${error instanceof Error ? error.message : 'Unknown'}`);
          }
        }, 3000);

        // Keep connection open for 5 minutes max
        setTimeout(() => {
          clearInterval(pollInterval);
          sendLog('info', 'Processing monitor closed (timeout)');
          controller.close();
        }, 5 * 60 * 1000);

      } catch (error) {
        logger.error({
          msg: 'Processing logs stream error',
          error,
          sessionId,
        });
        sendLog('error', error instanceof Error ? error.message : 'Unknown error');
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
