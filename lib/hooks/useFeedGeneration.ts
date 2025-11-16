/**
 * useFeedGeneration Hook
 * 
 * Manages feed generation workflow:
 * 1. Queue on-demand job
 * 2. Poll status
 * 3. Fetch articles when complete
 */

import { useState, useCallback, useEffect } from "react";

export interface Article {
  id: string;
  title: string;
  content: string;
  author?: string | null;
  source: string;
  category: string;
  tags: string[];
  imageUrl?: string | null;
  publishedAt: string;
  upvotes: number;
  comments: number;
  views: number;
}

export interface JobStatus {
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
    }>;
  };
  error?: string;
  createdAt: string;
  updatedAt: string;
  estimatedTimeRemaining?: number;
}

interface UseFeedGenerationState {
  jobId: string | null;
  status: "idle" | "queuing" | "queued" | "polling" | "complete" | "failed";
  articles: Article[];
  error: string | null;
  progress: number; // 0-100
  estimatedTimeRemaining: number | null;
  isPolling: boolean;
}

const initialState: UseFeedGenerationState = {
  jobId: null,
  status: "idle",
  articles: [],
  error: null,
  progress: 0,
  estimatedTimeRemaining: null,
  isPolling: false,
};

export function useFeedGeneration() {
  const [state, setState] = useState<UseFeedGenerationState>(initialState);

  /**
   * Queue a feed generation job
   */
  const generateFeed = useCallback(
    async (userId: string, interests: string[]) => {
      setState((s) => ({ ...s, status: "queuing", error: null }));

      try {
        const response = await fetch("/api/feed/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, interests }),
        });

        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || "Failed to queue feed generation");
        }

        const data = await response.json();
        setState((s) => ({
          ...s,
          jobId: data.jobId,
          status: "queued",
          progress: 10,
        }));

        return data.jobId;
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        setState((s) => ({
          ...s,
          status: "failed",
          error: errorMessage,
        }));
        throw error;
      }
    },
    []
  );

  /**
   * Poll job status
   */
  const pollJobStatus = useCallback(
    async (jobId: string): Promise<JobStatus> => {
      const response = await fetch(`/api/job-status/${jobId}`);

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("Job not found");
        }
        throw new Error("Failed to poll job status");
      }

      const data = await response.json();
      return data.data as JobStatus;
    },
    []
  );

  /**
   * Fetch articles for interests
   */
  const fetchArticles = useCallback(
    async (interests: string[], limit = 30, offset = 0): Promise<Article[]> => {
      const response = await fetch(
        `/api/feed/articles?interests=${interests.join(",")}&limit=${limit}&offset=${offset}`
      );

      if (!response.ok) {
        throw new Error("Failed to fetch articles");
      }

      const data = await response.json();
      return data.data.articles as Article[];
    },
    []
  );

  /**
   * Start polling with automatic retry
   */
  const startPolling = useCallback(
    (jobId: string, maxAttempts = 120) => {
      let attempts = 0;
      let pollInterval: NodeJS.Timeout;

      const poll = async () => {
        attempts++;

        try {
          setState((s) => ({
            ...s,
            status: "polling",
            isPolling: true,
            progress: Math.min(50 + (attempts / maxAttempts) * 40, 90),
          }));

          const jobStatus = await pollJobStatus(jobId);

          // Update estimated time remaining
          if (jobStatus.estimatedTimeRemaining) {
            setState((s) => ({
              ...s,
              estimatedTimeRemaining: jobStatus.estimatedTimeRemaining,
            }));
          }

          if (jobStatus.status === "complete") {
            // Fetch articles from database
            const interests = jobStatus.result?.articles
              ?.map((a) => a.source)
              ?.filter((s, i, arr) => arr.indexOf(s) === i) || [];

            const articles = await fetchArticles(interests || [], 30);

            setState((s) => ({
              ...s,
              status: "complete",
              articles,
              progress: 100,
              isPolling: false,
            }));

            clearInterval(pollInterval);
            return;
          }

          if (jobStatus.status === "failed") {
            setState((s) => ({
              ...s,
              status: "failed",
              error: jobStatus.error || "Job failed",
              isPolling: false,
            }));

            clearInterval(pollInterval);
            return;
          }

          // Still processing, continue polling
          if (attempts >= maxAttempts) {
            setState((s) => ({
              ...s,
              status: "failed",
              error: "Job polling timeout",
              isPolling: false,
            }));

            clearInterval(pollInterval);
          }
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : "Polling error";

          setState((s) => ({
            ...s,
            error: errorMessage,
            isPolling: false,
          }));

          clearInterval(pollInterval);
        }
      };

      // Poll every 5 seconds
      pollInterval = setInterval(poll, 5000);

      // Start immediately
      poll();
    },
    [pollJobStatus, fetchArticles]
  );

  /**
   * Complete workflow: queue + poll
   */
  const generateAndPoll = useCallback(
    async (userId: string, interests: string[]) => {
      const jobId = await generateFeed(userId, interests);
      startPolling(jobId);
    },
    [generateFeed, startPolling]
  );

  /**
   * Reset state
   */
  const reset = useCallback(() => {
    setState(initialState);
  }, []);

  return {
    // State
    ...state,

    // Methods
    generateFeed,
    pollJobStatus,
    fetchArticles,
    startPolling,
    generateAndPoll,
    reset,
  };
}
