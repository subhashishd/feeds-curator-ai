/**
 * GET /api/job-status/:jobId
 * 
 * Poll feed generation job status and retrieve results
 * 
 * Response states:
 * - "queued" - Job waiting in queue
 * - "processing" - Currently being processed
 * - "complete" - Job finished successfully
 * - "failed" - Job failed after retries
 */

import { NextRequest, NextResponse } from "next/server";

interface JobStatus {
  jobId: string;
  status: "queued" | "processing" | "complete" | "failed";
  progress?: {
    stage: "search" | "extraction" | "ranking" | "storage";
    current: number;
    total: number;
  };
  result?: {
    articleCount: number;
    articles: Array<{
      id: string;
      title: string;
      source: string;
      publishedAt: string;
      relevanceScore?: number;
    }>;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
  estimatedTimeRemaining?: number; // seconds
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  try {
    const { jobId } = await params;

    // Proxy to Python orchestration API
    const pythonApiUrl = process.env.PYTHON_API_URL || "http://localhost:8000";

    const response = await fetch(`${pythonApiUrl}/job-status/${jobId}`);

    const data = await response.json();
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error("Error polling job status:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to get job status",
      },
      { status: 500 }
    );
  }
}
