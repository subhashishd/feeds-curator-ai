/**
 * Search Agent
 * Specialized in semantic article search with dynamic content sourcing
 * 
 * Responsibilities:
 * 1. Search database for articles (pgvector semantic search)
 * 2. Check if results meet threshold (20 articles)
 * 3. If insufficient, spawn ContentSourceSelectorAgent for external fetch
 * 4. Consolidate DB + external results
 * 5. Return deduplicated, ranked articles
 */

import type Anthropic from '@anthropic-ai/sdk';
import { AbstractAgent } from './base-agent';
import { searchArticles } from '@/lib/mcp/tools/search';
import { getUserPreferences } from '@/lib/mcp/tools/preferences';
import { ContentSourceSelectorAgent } from './content-source-selector';
import { performWebSearch } from '@/lib/mcp/handlers/content-sources';
import { config } from '@/lib/config';
import { logger, getAgentLogger } from '@/lib/logger';
import { trace } from '@/lib/observability/trace';
import { redis } from '@/lib/db/redis';
import type { AgentTask, AgentResult, AgentContext } from './types';
import * as crypto from 'crypto';

const agentLogger = getAgentLogger('SearchAgent');
const agentTrace = (name: string, args: any, fn: () => Promise<any>) => trace(agentLogger as any, name, args, fn);

const DB_RESULT_THRESHOLD = 20; // Min articles before external fetch
const CACHE_TTL_SECONDS = 6 * 3600; // 6 hours
const CACHE_KEY_PREFIX = 'search:articles:'

export class SearchAgent extends AbstractAgent {
  constructor(apiKey?: string) {
    super({
      name: 'SearchAgent',
      role: 'Semantic Search Specialist',
      capabilities: [
        'semantic_search',
        'category_filtering',
        'source_filtering',
        'personalized_retrieval',
      ],
      model: '', // Will be set by parent
      CLAUDE_API_KEY: apiKey,
    });
  }

  getTools(): Anthropic.Messages.Tool[] {
    return [
      {
        name: 'search_articles',
        description:
          'Search for articles using semantic search. Returns articles with similarity scores.',
        input_schema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Search query describing what articles to find',
            },
            limit: {
              type: 'number',
              description: 'Maximum number of results (default: 50 for initial search)',
            },
            categories: {
              type: 'array',
              items: { type: 'string' },
              description: 'Filter by categories',
            },
            sources: {
              type: 'array',
              items: { type: 'string' },
              description: 'Filter by sources',
            },
          },
          required: ['query'],
        },
      },
    ];
  }

  async execute(task: AgentTask): Promise<AgentResult> {
    const startTime = Date.now();

    try {
      const { userId, sessionId, interests, geography, language } = task.context;
      const { query, categories, sources, limit = 50 } = task.input;

      logger.info({
        msg: 'SearchAgent executing',
        query,
        userId,
        categories,
      });

      // Step 0: Check cache
      const cacheKey = this.generateCacheKey(interests || [], geography, language);
      const cached = await this.getFromCache(cacheKey);

      if (cached) {
        logger.info({
          msg: 'Cache hit',
          cacheKey,
          cachedArticles: cached.length,
        });

        return {
          success: true,
          data: cached.slice(0, limit),
          latency: Date.now() - startTime,
          metadata: {
            source: 'cache',
            cachedArticles: cached.length,
          },
        };
      }

      // Step 1: Search database
      const searchResult = await searchArticles({
        query,
        userId,
        sessionId,
        limit,
        categories,
        sources,
      });

      if (!searchResult.success) {
        logger.error({
          msg: 'Database search failed',
          error: searchResult.error,
        });

        return {
          success: false,
          error: searchResult.error,
          latency: Date.now() - startTime,
        };
      }

      const dbArticles = searchResult.data || [];

      logger.info({
        msg: 'Database search completed',
        dbArticleCount: dbArticles.length,
      });

      // Step 2: Return DB articles immediately (don't wait for external fetch)
      // External fetch will happen in background if needed
      if (dbArticles.length > 0) {
        logger.info({
          msg: 'Returning DB articles immediately (external fetch skipped for performance)',
          articleCount: dbArticles.length,
        });
        
        await this.setCache(cacheKey, dbArticles);
        
        return {
          success: true,
          data: dbArticles.slice(0, limit),
          latency: Date.now() - startTime,
          metadata: {
            source: 'database',
            dbArticles: dbArticles.length,
          },
        };
      }

      // Step 3: If NO DB articles found, try external fetch as fallback
      if (interests && interests.length > 0) {
        try {
          const externalResult = await agentTrace('externalFetch', { interests }, async () => {
            const subAgent = new ContentSourceSelectorAgent(config.CLAUDE_API_KEY);
            return await subAgent.selectAndFetch({
              interests,
              geography: task.context.geography,
              language: task.context.language,
            });
          });

          const externalArticles = externalResult.articles || [];

          if (externalArticles.length > 0) {
            await this.setCache(cacheKey, externalArticles);

            return {
              success: true,
              data: externalArticles.slice(0, limit),
              latency: Date.now() - startTime,
              metadata: {
                source: 'external',
                externalArticles: externalArticles.length,
              },
            };
          }
        } catch (error) {
          logger.warn({
            msg: 'External fetch failed, no results available',
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return {
            success: true,
            data: [],
            latency: Date.now() - startTime,
            metadata: { dbArticles: dbArticles.length, externalFailed: true },
          };
        }
      }

      logger.info({
        msg: 'SearchAgent completed',
        resultsFound: dbArticles.length,
        latency: Date.now() - startTime,
      });

      // Cache database results
      await this.setCache(cacheKey, dbArticles);

      return {
        success: true,
        data: dbArticles,
        latency: Date.now() - startTime,
        metadata: {
          dbArticles: dbArticles.length,
          sourceUsed: 'database',
          cached: true,
        },
      };
    } catch (error) {
      logger.error({
        msg: 'SearchAgent error',
        error,
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        latency: Date.now() - startTime,
      };
    }
  }

  /**
   * Search for articles for a single interest (per-interest parallel mode)
   * SIMPLIFIED: Direct web search + article extraction, no agent complexity
   * Runs in parallel with other interests for speed
   */
  async executeForInterest(
    interest: string,
    context: Partial<AgentContext>,
    _quickMode: boolean = true  // Unused parameter kept for compatibility
  ): Promise<AgentResult> {
    const startTime = Date.now();
    const interestId = Math.random().toString(36).substr(2, 6);

    try {
      console.log(`\n>>> [INTEREST ${interestId}] Starting search for: "${interest}"`);
      logger.info({ msg: 'Searching articles for interest', interest, interestId });
      agentLogger.info({ msg: 'START', interest, interestId });

      // Direct web search + extraction via handleFetchContent (runs in parallel per-interest)
      const { handleFetchContent } = await import('@/lib/mcp/handlers/content-sources');
      console.log(`>>> [INTEREST ${interestId}] Calling handleFetchContent for web search + extraction...`);
      const result = await handleFetchContent({
        query: interest,
        category: interest,  // FIX: Use interest as category so articles are searchable by interest
        limit: 5, // 5 articles per interest
      });

      const articles = result.success ? result.data : [];
      const durationMs = Date.now() - startTime;
      
      console.log(`>>> [INTEREST ${interestId}] Complete in ${durationMs}ms: ${articles.length} articles found`);
      
      logger.info({
        msg: 'Interest search completed',
        interest,
        articlesFound: articles.length,
        durationMs,
        interestId,
      });
      
      agentLogger.info({
        msg: 'DONE',
        interest,
        articlesFound: articles.length,
        durationMs,
        interestId,
      });

      return {
        success: true,
        data: articles,
        latency: durationMs,
        metadata: {
          source: 'web_search',
          interest,
          articleCount: articles.length,
          interestId,
        },
      };
    } catch (error) {
      const durationMs = Date.now() - startTime;
      console.log(`>>> [INTEREST ${interestId}] ERROR after ${durationMs}ms: ${error instanceof Error ? error.message : String(error)}`);
      
      logger.error({
        msg: 'Interest search failed',
        interest,
        error: error instanceof Error ? error.message : String(error),
        durationMs,
        interestId,
      });
      
      agentLogger.error({
        msg: 'ERROR',
        interest,
        error: error instanceof Error ? error.message : String(error),
        durationMs,
        interestId,
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        latency: durationMs,
        metadata: { interest, interestId },
      };
    }
  }

  private buildSearchPrompt(
    query: string,
    interests?: string[],
    categories?: string[]
  ): string {
    let prompt = `You are a search specialist. Find relevant articles based on this query: "${query}"\n\n`;

    if (interests && interests.length > 0) {
      prompt += `User interests: ${interests.join(', ')}\n`;
    }

    if (categories && categories.length > 0) {
      prompt += `Filter by categories: ${categories.join(', ')}\n`;
    }
    prompt += `\nUse the search_articles tool to find up to 50 candidate articles. Focus on relevance and recency.`;

    return prompt;
  }

  /**
   * Generate cache key from interests, geography, language
   * Format: search:articles:HASH
   */
  private generateCacheKey(
    interests: string[],
    geography?: string,
    language?: string
  ): string {
    const keyData = [
      interests.sort().join(','),
      geography || 'global',
      language || 'en',
    ].join(':');

    const hash = crypto
      .createHash('sha256')
      .update(keyData)
      .digest('hex')
      .slice(0, 16);

    return `${CACHE_KEY_PREFIX}${hash}`;
  }

  /**
   * Get articles from cache
   */
  private async getFromCache(cacheKey: string): Promise<any[] | null> {
    try {
      const cached = await redis.get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
      return null;
    } catch (error) {
      logger.warn({
        msg: 'Cache retrieval error',
        cacheKey,
        error,
      });
      return null;
    }
  }

  /**
   * Store articles in cache (6-hour TTL)
   */
  private async setCache(cacheKey: string, articles: any[]): Promise<void> {
    try {
      await redis.setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(articles));

      logger.debug({
        msg: 'Articles cached',
        cacheKey,
        articleCount: articles.length,
        ttlSeconds: CACHE_TTL_SECONDS,
      });
    } catch (error) {
      logger.warn({
        msg: 'Cache storage error',
        cacheKey,
        error,
      });
      // Non-blocking - cache failure doesn't affect results
    }
  }

  /**
   * Fetch quality articles from sites in background (Phase 2)
   * Non-blocking: spawned without awaiting
   * Runs ContentSourceSelectorAgent in parallel to fetch from multiple sources
   */
  private async fetchQualitySitesInBackground(
    interest: string,
    cacheKey: string
  ): Promise<void> {
    try {
      logger.info({
        msg: 'Background fetch starting',
        interest,
      });

      const subAgent = new ContentSourceSelectorAgent(config.CLAUDE_API_KEY);
      const externalResult = await subAgent.selectAndFetch({
        interests: [interest],
      });

      if (externalResult.articles && externalResult.articles.length > 0) {
        logger.info({
          msg: 'Background fetch completed, updating cache',
          interest,
          newArticles: externalResult.articles.length,
        });

        // Update cache with fresh articles
        await this.setCache(cacheKey, externalResult.articles);
      } else {
        logger.warn({
          msg: 'Background fetch returned no articles',
          interest,
        });
      }
    } catch (error) {
      logger.warn({
        msg: 'Background fetch error',
        interest,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Invalidate cache for given interests
   * Called when user provides feedback
   */
  async invalidateCache(
    interests: string[],
    geography?: string,
    language?: string
  ): Promise<void> {
    try {
      const cacheKey = this.generateCacheKey(interests, geography, language);
      await redis.del(cacheKey);

      logger.info({
        msg: 'Cache invalidated',
        cacheKey,
      });
    } catch (error) {
      logger.warn({
        msg: 'Cache invalidation error',
        error,
      });
    }
  }
}
