/**
 * Parallel Processor for Multiple Interests
 * Spawns concurrent SearchAgent calls for each interest
 * Emits results as they arrive for progressive streaming
 */

import { SearchAgent } from "@/lib/ai/agents/search-agent";
import { config } from "@/lib/config";
import { logger } from "@/lib/logger";
import type { AgentContext, Article } from "@/lib/ai/agents/types";

export class ParallelInterestProcessor {
  private searchAgent: SearchAgent;

  constructor() {
    this.searchAgent = new SearchAgent(config.CLAUDE_API_KEY);
  }

  /**
   * Process multiple interests in parallel
   * Emits batches of articles as they arrive via callback
   * Returns all collected articles
   */
  async processInterestsStream(
    interests: string[],
    context: Partial<AgentContext>,
    onBatch: (articles: Article[], fromInterests: string[]) => Promise<void>
  ): Promise<Article[]> {
    const startTime = Date.now();
    const allArticles: Article[] = [];
    const processedInterests = new Set<string>();

    logger.info({
      msg: "Starting parallel interest processing",
      interestCount: interests.length,
      interests,
    });

    // Spawn all parallel requests simultaneously
    const promises = interests.map((interest) =>
      this.searchAgent
        .executeForInterest(interest, context, true) // quickMode: true
        .then((result) => ({
          interest,
          result,
          completedAt: Date.now(),
        }))
        .catch((error) => ({
          interest,
          result: {
            success: false,
            error: error instanceof Error ? error.message : "Unknown error",
            latency: Date.now() - startTime,
          },
          completedAt: Date.now(),
        }))
    );

    // Use Promise.allSettled for graceful degradation (no fail-fast)
    const results = await Promise.allSettled(promises);

    // Process results as they complete
    let articleBatch: Article[] = [];
    const batchInterests: string[] = [];

    for (const result of results) {
      if (result.status === "fulfilled") {
        const { interest, result: searchResult } = result.value;

        if (searchResult.success && 'data' in searchResult && searchResult.data) {
          // Take first 3 articles from this interest
          const interestArticles = (searchResult.data as Article[]).slice(0, 3);
          articleBatch.push(...interestArticles);
          batchInterests.push(interest);
          allArticles.push(...interestArticles);
          processedInterests.add(interest);

          logger.info({
            msg: "Interest processed",
            interest,
            articlesFound: interestArticles.length,
            totalProcessed: processedInterests.size,
            latency: searchResult.latency || 0,
          });

          // Emit batch every 2-3 interests or when batch reaches 5+ articles
          if (batchInterests.length >= 2 || articleBatch.length >= 5) {
            await onBatch(articleBatch, batchInterests);
            articleBatch = [];
            batchInterests.length = 0;
          }
        } else {
          logger.warn({
            msg: "Interest fetch failed",
            interest,
            error: searchResult.error,
          });
        }
      } else {
        // Promise rejected
        logger.error({
          msg: "Interest promise rejected",
          reason: result.reason,
        });
      }
    }

    // Emit remaining batch if any
    if (articleBatch.length > 0) {
      await onBatch(articleBatch, batchInterests);
    }

    const totalTime = Date.now() - startTime;

    logger.info({
      msg: "Parallel processing completed",
      totalArticles: allArticles.length,
      uniqueInterests: processedInterests.size,
      totalTime,
      successRate: `${((processedInterests.size / interests.length) * 100).toFixed(1)}%`,
    });

    return allArticles;
  }
}
