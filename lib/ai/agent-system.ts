/**
 * Multi-Agent Orchestrator System
 * Production-grade agent coordination for content curation
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '@/lib/logger';
import { config } from '@/lib/config';
import { OrchestratorAgent } from './agents/orchestrator-agent';
import { SearchAgent } from './agents/search-agent';
import { PersonalizationAgent } from './agents/personalization-agent';
import { CurationAgent } from './agents/curation-agent';
import { SummaryAgent } from './agents/summary-agent';
import type {
  AgentContext,
  AgentTask,
  FeedResponse,
  Article,
  AgentMetrics,
  PerformanceStats,
} from './agents/types';

/**
 * Token pricing for Claude Sonnet (per 1M tokens)
 */
const TOKEN_PRICING = {
  input: 0.003,      // $3 per 1M input tokens
  output: 0.009,     // $9 per 1M output tokens
  cacheRead: 0.0003, // $0.30 per 1M cache read tokens (90% discount)
};

/**
 * Calculate cost in USD for tokens used
 */
function calculateTokenCost(
  inputTokens: number,
  outputTokens: number,
  cacheHit: boolean = false
): number {
  const inputCost = (inputTokens * TOKEN_PRICING.input) / 1_000_000;
  const outputCost = cacheHit
    ? (outputTokens * TOKEN_PRICING.cacheRead) / 1_000_000
    : (outputTokens * TOKEN_PRICING.output) / 1_000_000;
  return inputCost + outputCost;
}

/**
 * Multi-Agent Orchestrator
 * Coordinates specialized agents to generate personalized feeds
 * Includes comprehensive performance monitoring and cost tracking
 */
export class AgentOrchestrator {
  private orchestratorAgent: OrchestratorAgent;
  private searchAgent: SearchAgent;
  private personalizationAgent: PersonalizationAgent;
  private curationAgent: CurationAgent;
  private summaryAgent: SummaryAgent;
  private metrics: AgentMetrics[] = [];
  private performanceWindow: AgentMetrics[] = []; // Last 1000 metrics for stats
  private readonly MAX_METRICS_WINDOW = 1000;

  constructor() {
    // Initialize all specialized agents with API key
    const apiKey = config.CLAUDE_API_KEY || '';
    this.orchestratorAgent = new OrchestratorAgent(apiKey);
    this.searchAgent = new SearchAgent(apiKey);
    this.personalizationAgent = new PersonalizationAgent(apiKey);
    this.curationAgent = new CurationAgent(apiKey);
    this.summaryAgent = new SummaryAgent(apiKey);

    logger.info({
      msg: 'AgentOrchestrator initialized with 5 agents',
      agents: [
        this.orchestratorAgent.name,
        this.searchAgent.name,
        this.personalizationAgent.name,
        this.curationAgent.name,
        this.summaryAgent.name,
      ],
    });
  }

  /**
   * Generate personalized feed for user
   */
  async generateFeed(
    userQuery: string,
    context: Partial<AgentContext>
  ): Promise<FeedResponse> {
    const fullContext: AgentContext = {
      ...context,
      requestId: context.requestId || uuidv4(),
      timestamp: Date.now(),
      interests: context.interests || [],  // Ensure interests are preserved
    };

    logger.info({
      msg: 'Generating personalized feed',
      requestId: fullContext.requestId,
      query: userQuery,
      userId: fullContext.userId,
    });

    try {
      // Step 1: Get user preferences if available
      let userPreferences;
      if (fullContext.userId || fullContext.sessionId) {
        const personalizationTask: AgentTask = {
          type: 'personalize',
          description: 'Fetch user preferences',
          input: {},
          context: fullContext,
        };

        const prefResult = await this.personalizationAgent.execute(personalizationTask);
        this.recordMetrics(
          'PersonalizationAgent',
          prefResult,
          fullContext.requestId,
          !!(prefResult?.metadata?.fromCache || prefResult?.metadata?.cacheHit)
        );

        if (prefResult.success) {
          userPreferences = prefResult.data;
          fullContext.userPreferences = userPreferences;
          
          logger.info({
            msg: 'User preferences loaded',
            interests: userPreferences.interests?.length || 0,
            engagementRate: userPreferences.interactionStats?.engagementRate || 0,
          });
        }
      }

      // Step 2: Search for relevant articles
      const searchTask: AgentTask = {
        type: 'search',
        description: userQuery,
        input: {
          query: userQuery,
          limit: 50, // Get more candidates for curation
          categories: fullContext.interests,
        },
        context: fullContext,
      };

      const searchResult = await this.searchAgent.execute(searchTask);
      this.recordMetrics(
        'SearchAgent',
        searchResult,
        fullContext.requestId,
        !!(searchResult?.metadata?.fromCache || searchResult?.metadata?.cacheHit)
      );

      if (!searchResult.success || !searchResult.data) {
        throw new Error(searchResult.error || 'Search failed');
      }

      const candidateArticles = searchResult.data;

      logger.info({
        msg: 'Search completed',
        candidatesFound: candidateArticles.length,
      });

      // Step 3: Curate and rank articles
      const curationTask: AgentTask = {
        type: 'curate',
        description: `Rank these articles for ${userQuery}`,
        input: {
          articles: candidateArticles,
          limit: 20, // Final feed size
        },
        context: {
          ...fullContext,
          searchResults: candidateArticles,
        },
      };

      const curationResult = await this.curationAgent.execute(curationTask);
      this.recordMetrics(
        'CurationAgent',
        curationResult,
        fullContext.requestId,
        !!(curationResult?.metadata?.fromCache || curationResult?.metadata?.cacheHit)
      );

      if (!curationResult.success || !curationResult.data) {
        throw new Error(curationResult.error || 'Curation failed');
      }

      const rankedArticles = curationResult.data as Article[];

      logger.info({
        msg: 'Curation completed',
        finalArticles: rankedArticles.length,
      });

      // Step 4: Format response with Summary Agent
      const summaryTask: AgentTask = {
        type: 'summarize',
        description: 'Format feed layout',
        input: {
          rankedArticles,
          generateExplanation: true,
        },
        context: fullContext,
      };

      const summaryResult = await this.summaryAgent.execute(summaryTask);
      this.recordMetrics(
        'SummaryAgent',
        summaryResult,
        fullContext.requestId,
        !!(summaryResult?.metadata?.fromCache || summaryResult?.metadata?.cacheHit)
      );

      if (!summaryResult.success || !summaryResult.data) {
        throw new Error(summaryResult.error || 'Summary failed');
      }

      const feedResponse = summaryResult.data;

      const requestMetrics = this.metrics.filter((m) => m.requestId === fullContext.requestId);
      const totalTokens = requestMetrics.reduce((sum, m) => sum + m.tokensUsed, 0);
      const totalCost = requestMetrics.reduce((sum, m) => sum + (m.costUSD || 0), 0);

      logger.info({
        msg: 'Feed generation completed',
        requestId: fullContext.requestId,
        agentsCalled: requestMetrics.length,
        totalTokens,
        totalCostUSD: Number(totalCost.toFixed(6)),
        metricsSummary: this.getMetricsSummary(),
      });

      return feedResponse;
    } catch (error) {
      logger.error({
        msg: 'Feed generation failed',
        error,
        requestId: fullContext.requestId,
      });

      throw error;
    }
  }

  /**
   * Generate personalized feed with progressive streaming (SSE)
   * 
   * Flow:
   * 1. Spawn 10 parallel per-interest searches via SearchAgent.executeForInterest()
   * 2. Emit initial_load when 5+ articles collected
   * 3. Continue collecting via callbacks
   * 4. Final: Apply CurationAgent + SummaryAgent on all articles
   * 5. Cache and return
   */
  async generateFeedStream(
    interests: string[],
    context: Partial<AgentContext>,
    onBatch: (articles: Article[], fromInterests: string[]) => Promise<void>
  ): Promise<FeedResponse> {
    const fullContext: AgentContext = {
      ...context,
      requestId: context.requestId || uuidv4(),
      timestamp: Date.now(),
      interests,
    };

    logger.info({
      msg: 'Generating personalized feed (streaming)',
      requestId: fullContext.requestId,
      interests,
      userId: fullContext.userId,
    });

    try {
      // Step 1: Get user preferences if available
      let userPreferences;
      if (fullContext.userId || fullContext.sessionId) {
        const personalizationTask: AgentTask = {
          type: 'personalize',
          description: 'Fetch user preferences',
          input: {},
          context: fullContext,
        };

        const prefResult = await this.personalizationAgent.execute(personalizationTask);
        this.recordMetrics(
          'PersonalizationAgent',
          prefResult,
          fullContext.requestId,
          !!(prefResult?.metadata?.fromCache || prefResult?.metadata?.cacheHit)
        );

        if (prefResult.success) {
          userPreferences = prefResult.data;
          fullContext.userPreferences = userPreferences;

          logger.info({
            msg: 'User preferences loaded (streaming)',
            interests: userPreferences.interests?.length || 0,
          });
        }
      }

      // Step 2a: Check database FIRST for immediate response
      // Stream DB articles to UI within 500ms before external fetch starts
      const { searchArticles } = await import('@/lib/mcp/tools/search');
      const dbResult = await searchArticles({
        query: interests.join(' OR '),
        limit: 20,
        categories: interests,
      });

      if (dbResult.success && dbResult.data && dbResult.data.length > 0) {
        logger.info({
          msg: 'Streaming DB articles immediately',
          count: dbResult.data.length,
        });
        await onBatch(dbResult.data, interests);
      } else {
        logger.info({ msg: 'No DB articles found for immediate streaming' });
      }

      // Step 2b: Parallel per-interest search via SearchAgent
      // Each interest runs independently in parallel, emitting batches as they arrive
      const allArticles: Article[] = [];

      // Spawn parallel per-interest searches
      const interestPromises = interests.map((interest) =>
        this.searchAgent
          .executeForInterest(interest, fullContext, true) // quickMode: true
          .then((result) => ({
            interest,
            result: result as any,
            latency: (result as any).latency || 0,
          }))
          .catch((error) => ({
            interest,
            result: {
              success: false,
              error: error instanceof Error ? error.message : 'Unknown error',
              latency: 0,
            },
          }))
      );

      // Collect results as they arrive - don't wait for all
      const results = await Promise.allSettled(interestPromises);

      for (const result of results) {
        if (result.status === 'fulfilled') {
          const { interest, result: searchResult } = result.value;

          if (searchResult.success && searchResult.data) {
            const articles = (searchResult.data as Article[]).slice(0, 3);
            allArticles.push(...articles);

            logger.info({
              msg: 'Interest search completed (streaming)',
              interest,
              articlesFound: articles.length,
              totalCollected: allArticles.length,
            });

            // Emit batch callback for streaming
            await onBatch(articles, [interest]);
          } else {
            logger.warn({
              msg: 'Interest search failed (streaming)',
              interest,
              error: searchResult.error,
            });
          }
        }
      }

      logger.info({
        msg: 'Parallel interest search completed (streaming)',
        totalArticles: allArticles.length,
      });

      // Step 2b: Deduplicate within fetched articles
      logger.info({ msg: 'Deduplicating articles' });
      
      const seenUrls = new Set<string>();
      const uniqueArticles = allArticles.filter((article) => {
        if (seenUrls.has(article.url)) return false;
        seenUrls.add(article.url);
        return true;
      });

      logger.info({
        msg: 'Deduplication completed',
        before: allArticles.length,
        after: uniqueArticles.length,
        duplicatesRemoved: allArticles.length - uniqueArticles.length,
      });

      // Step 2c: Store new articles in database (async, non-blocking)
      // Store happens AFTER deduplication to avoid storing duplicates
      if (uniqueArticles.length > 0) {
        logger.info({
          msg: 'Storing fetched articles to database',
          count: uniqueArticles.length,
        });
        
        // Store articles in background WITHOUT waiting for embeddings
        // This ensures articles appear in UI immediately, embeddings can be generated later
        (async () => {
          try {
            const { handleStoreArticles } = await import('@/lib/mcp/handlers/content-sources');
            const { handleGenerateEmbeddings } = await import('@/lib/mcp/handlers/content-sources');
            
            console.log(`>>> [AGENT] Starting background storage of ${uniqueArticles.length} articles...`);
            
            // Try to generate embeddings with 5-second timeout
            let articlesToStore = uniqueArticles;
            try {
              console.log(`>>> [AGENT] Attempting to generate embeddings (timeout: 5s)...`);
              const embeddingsResult = (await Promise.race([
                handleGenerateEmbeddings({
                  articles: uniqueArticles,
                  batch_size: 10,
                }),
                new Promise((_, reject) => 
                  setTimeout(() => reject(new Error('Embeddings timeout')), 5000)
                ),
              ])) as any;
              
              if (embeddingsResult?.success && embeddingsResult?.data?.articles) {
                console.log(`>>> [AGENT] ✓ Embeddings generated, storing with vectors...`);
                articlesToStore = embeddingsResult.data.articles;
              } else {
                console.log(`>>> [AGENT] Embeddings generation failed, storing without vectors`);
              }
            } catch (embErr) {
              console.log(`>>> [AGENT] Embeddings timeout/error (will store without): ${embErr instanceof Error ? embErr.message : 'Unknown'}`);
              logger.warn({
                msg: 'Embeddings generation failed, storing articles without vectors',
                error: embErr instanceof Error ? embErr.message : 'Unknown',
              });
              // Continue with articlesToStore = uniqueArticles (no embeddings)
            }
            
            // Store articles (with or without embeddings)
            console.log(`>>> [AGENT] Storing ${articlesToStore.length} articles to database...`);
            const storeResult = await handleStoreArticles({
              articles: articlesToStore,
              source_label: 'external_fetch',
            });
            
            if (storeResult.success) {
              console.log(`>>> [AGENT] ✓ Successfully stored ${storeResult.data?.stored_count || 0} articles`);
              logger.info({
                msg: 'Articles stored to database',
                count: storeResult.data?.stored_count || 0,
                skipped: storeResult.data?.skipped_count || 0,
              });
            } else {
              console.log(`>>> [AGENT] ✗ Storage failed: ${storeResult.error}`);
              logger.error({
                msg: 'Failed to store articles',
                error: storeResult.error,
              });
            }
          } catch (err) {
            console.log(`>>> [AGENT] ✗ Background storage error: ${err instanceof Error ? err.message : 'Unknown'}`);
            logger.error({
              msg: 'Background article storage failed',
              error: err instanceof Error ? err.message : 'Unknown error',
            });
          }
        })(); // Fire and forget
      }

      // Step 3: Curate and rank all collected articles
      const curationTask: AgentTask = {
        type: 'curate',
        description: `Rank articles for interests: ${interests.join(', ')}`,
        input: {
          articles: allArticles,
          limit: 20,
        },
        context: {
          ...fullContext,
          searchResults: allArticles,
        },
      };

      const curationResult = await this.curationAgent.execute(curationTask);
      this.recordMetrics(
        'CurationAgent',
        curationResult,
        fullContext.requestId,
        !!(curationResult?.metadata?.fromCache || curationResult?.metadata?.cacheHit)
      );

      if (!curationResult.success || !curationResult.data) {
        throw new Error(curationResult.error || 'Curation failed');
      }

      const rankedArticles = curationResult.data as Article[];

      logger.info({
        msg: 'Curation completed (streaming)',
        finalArticles: rankedArticles.length,
      });

      // Step 4: Format response with Summary Agent
      const summaryTask: AgentTask = {
        type: 'summarize',
        description: 'Format feed layout',
        input: {
          rankedArticles,
          generateExplanation: true,
        },
        context: fullContext,
      };

      const summaryResult = await this.summaryAgent.execute(summaryTask);
      this.recordMetrics(
        'SummaryAgent',
        summaryResult,
        fullContext.requestId,
        !!(summaryResult?.metadata?.fromCache || summaryResult?.metadata?.cacheHit)
      );

      if (!summaryResult.success || !summaryResult.data) {
        throw new Error(summaryResult.error || 'Summary failed');
      }

      const feedResponse = summaryResult.data;

      const requestMetrics = this.metrics.filter((m) => m.requestId === fullContext.requestId);
      const totalTokens = requestMetrics.reduce((sum, m) => sum + m.tokensUsed, 0);
      const totalCost = requestMetrics.reduce((sum, m) => sum + (m.costUSD || 0), 0);

      logger.info({
        msg: 'Feed generation completed (streaming)',
        requestId: fullContext.requestId,
        agentsCalled: requestMetrics.length,
        totalTokens,
        totalCostUSD: Number(totalCost.toFixed(6)),
      });

      return feedResponse;
    } catch (error) {
      logger.error({
        msg: 'Feed generation failed (streaming)',
        error,
        requestId: fullContext.requestId,
      });

      throw error;
    }
  }

  /**
   * Quick search without full curation (for search queries)
   */
  async quickSearch(
    query: string,
    context: Partial<AgentContext>
  ): Promise<Article[]> {
    const fullContext: AgentContext = {
      ...context,
      requestId: context.requestId || uuidv4(),
      timestamp: Date.now(),
    };

    const searchTask: AgentTask = {
      type: 'search',
      description: query,
      input: {
        query,
        limit: 20,
        categories: fullContext.interests,
      },
      context: fullContext,
    };

    const result = await this.searchAgent.execute(searchTask);

    if (!result.success || !result.data) {
      throw new Error(result.error || 'Search failed');
    }

    return result.data;
  }

  /**
   * Format articles into 3-column feed layout
   * Hero article in center, smaller articles on sides
   */
  private formatFeedLayout(articles: Article[]): FeedResponse {
    if (articles.length === 0) {
      throw new Error('No articles to format');
    }

    // Best article goes in center as hero
    const [heroArticle, ...rest] = articles;

    // Distribute remaining articles between left and right columns
    const leftColumn: Article[] = [];
    const rightColumn: Article[] = [];

    rest.forEach((article, index) => {
      if (index % 2 === 0) {
        leftColumn.push(article);
      } else {
        rightColumn.push(article);
      }
    });

    return {
      heroArticle,
      leftColumn,
      rightColumn,
      metadata: {
        totalArticles: articles.length,
        refreshedAt: new Date().toISOString(),
        personalized: !!(articles[0].relevanceScore),
      },
    };
  }

  /**
   * Record agent performance metrics with cost calculation
   */
  private recordMetrics(agentName: string, result: any, requestId?: string, cacheHit?: boolean): void {
    const inputTokens = result.tokensUsed?.input || 0;
    const outputTokens = result.tokensUsed?.output || 0;
    const totalTokens = inputTokens + outputTokens;
    const costUSD = calculateTokenCost(inputTokens, outputTokens, cacheHit);

    const metric: AgentMetrics = {
      agentName,
      executionTime: result.latency || 0,
      tokensUsed: totalTokens,
      inputTokens,
      outputTokens,
      costUSD,
      cacheHit: cacheHit || false,
      success: result.success,
      timestamp: Date.now(),
      requestId,
    };

    this.metrics.push(metric);
    this.performanceWindow.push(metric);

    // Keep performance window bounded
    if (this.performanceWindow.length > this.MAX_METRICS_WINDOW) {
      this.performanceWindow.shift();
    }

    // Log metrics at debug level
    logger.debug({
      msg: 'Agent execution metric recorded',
      agent: agentName,
      latency: metric.executionTime,
      tokens: totalTokens,
      cost: `$${costUSD.toFixed(6)}`,
      cacheHit: metric.cacheHit,
      requestId,
    });
  }

  /**
   * Get performance metrics for monitoring
   */
  getMetrics(): AgentMetrics[] {
    return this.metrics;
  }

  /**
   * Get aggregated performance statistics
   */
  getPerformanceStats(): PerformanceStats {
    if (this.performanceWindow.length === 0) {
      return {
        totalRequests: 0,
        successRate: 0,
        avgLatency: 0,
        minLatency: 0,
        maxLatency: 0,
        totalTokens: 0,
        totalCost: 0,
        avgCostPerRequest: 0,
        cacheHitRate: 0,
        agentBreakdown: {},
      };
    }

    const metrics = this.performanceWindow;
    const successfulMetrics = metrics.filter((m) => m.success);
    const latencies = metrics.map((m) => m.executionTime).filter((l) => l > 0);
    const cacheHits = metrics.filter((m) => m.cacheHit).length;

    // Agent breakdown
    const agentAccumulator: Record<string, { calls: AgentMetrics[]; totalTokens: number; totalCost: number; successCount: number; }> = {};
    metrics.forEach((metric) => {
      if (!agentAccumulator[metric.agentName]) {
        agentAccumulator[metric.agentName] = {
          calls: [],
          totalTokens: 0,
          totalCost: 0,
          successCount: 0,
        };
      }
      agentAccumulator[metric.agentName].calls.push(metric);
      agentAccumulator[metric.agentName].totalTokens += metric.tokensUsed;
      agentAccumulator[metric.agentName].totalCost += metric.costUSD || 0;
      if (metric.success) {
        agentAccumulator[metric.agentName].successCount += 1;
      }
    });

    const breakdown: Record<string, { callCount: number; avgLatency: number; avgTokens: number; avgCost: number; successRate: number; }> = {};
    Object.entries(agentAccumulator).forEach(([agent, data]) => {
      const calls = data.calls;
      const callCount = calls.length;
      const successRate = (data.successCount / callCount) * 100;
      const avgLatency = calls.reduce((sum, m) => sum + m.executionTime, 0) / callCount;

      breakdown[agent] = {
        callCount,
        avgLatency: Math.round(avgLatency),
        avgTokens: Math.round(data.totalTokens / callCount),
        avgCost: Number((data.totalCost / callCount).toFixed(6)),
        successRate: Math.round(successRate),
      };
    });

    const totalCost = metrics.reduce((sum, m) => sum + (m.costUSD || 0), 0);

    return {
      totalRequests: metrics.length,
      successRate: Math.round((successfulMetrics.length / metrics.length) * 100),
      avgLatency: latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b) / latencies.length) : 0,
      minLatency: latencies.length > 0 ? Math.min(...latencies) : 0,
      maxLatency: latencies.length > 0 ? Math.max(...latencies) : 0,
      totalTokens: metrics.reduce((sum, m) => sum + m.tokensUsed, 0),
      totalCost: Number(totalCost.toFixed(4)),
      avgCostPerRequest: Number((totalCost / metrics.length).toFixed(6)),
      cacheHitRate: Math.round((cacheHits / metrics.length) * 100),
      agentBreakdown: breakdown,
    };
  }

  /**
   * Get metrics summary for logging
   */
  getMetricsSummary(): string {
    const stats = this.getPerformanceStats();
    if (stats.totalRequests === 0) {
      return 'No metrics recorded';
    }

    const agentSummary = Object.entries(stats.agentBreakdown)
      .map(([agent, data]) => {
        const d = data as { callCount: number; avgLatency: number; avgCost: number };
        return `${agent}: ${d.callCount} calls, ${d.avgLatency}ms avg, $${d.avgCost.toFixed(6)}/call`;
      })
      .join(' | ');

    return (
      `Performance Stats: ${stats.totalRequests} requests, ` +
      `${stats.successRate}% success, ` +
      `${stats.avgLatency}ms avg latency, ` +
      `${stats.cacheHitRate}% cache hit, ` +
      `$${stats.totalCost.toFixed(4)} total cost. ` +
      `Agents: ${agentSummary}`
    );
  }

  /**
   * Clear metrics (call after logging to monitoring service)
   */
  clearMetrics(): void {
    this.metrics = [];
    // Keep performanceWindow for rolling stats
  }
}

// Singleton instance for production use
let orchestratorInstance: AgentOrchestrator | null = null;

/**
 * Get singleton orchestrator instance
 */
export function getOrchestrator(): AgentOrchestrator {
  if (!orchestratorInstance) {
    orchestratorInstance = new AgentOrchestrator();
  }
  return orchestratorInstance;
}

/**
 * Generate personalized feed (convenience function)
 */
export async function generatePersonalizedFeed(
  interests: string[],
  context: Partial<AgentContext> = {}
): Promise<FeedResponse> {
  const orchestrator = getOrchestrator();
  const query = `Show me articles about: ${interests.join(', ')}`;
  
  return orchestrator.generateFeed(query, {
    ...context,
    interests,
  });
}

/**
 * Search for articles (convenience function)
 */
export async function searchForArticles(
  query: string,
  context: Partial<AgentContext> = {}
): Promise<Article[]> {
  const orchestrator = getOrchestrator();
  return orchestrator.quickSearch(query, context);
}
