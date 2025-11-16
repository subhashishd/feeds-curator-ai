/**
 * POST /api/feed/generate
 * 
 * Queue on-demand feed generation task
 * Called when:
 * - First-time user selects interests
 * - User clicks refresh
 * - User changes interests
 * 
 * This proxies to the Python API orchestration layer which handles
 * proper Celery task formatting and queuing.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const requestSchema = z.object({
  userId: z.string().min(1, "User ID required"),
  interests: z.array(z.string()).min(1, "At least one interest required").max(10),
});

type GenerateFeedRequest = z.infer<typeof requestSchema>;

/**
 * Queue a feed generation task
 * 
 * Returns:
 * {
 *   jobId: "unique-task-id",
 *   status: "queued",
 *   message: "Feed generation started..."
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, interests } = requestSchema.parse(body);

    // Forward to Python orchestration API
    const pythonApiUrl = process.env.PYTHON_API_URL || "http://localhost:8000";
    
    const response = await fetch(`${pythonApiUrl}/feed/generate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId,
        interests,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      return NextResponse.json(
        {
          success: false,
          error: error.detail || "Failed to queue feed generation",
        },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data, { status: 202 }); // Accepted
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid request",
          details: error.errors,
        },
        { status: 400 }
      );
    }

    console.error("Error queuing feed generation:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to queue feed generation",
      },
      { status: 500 }
    );
  }
}
