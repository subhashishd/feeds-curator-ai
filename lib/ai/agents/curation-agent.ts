/**
 * Curation Agent  
 * Specialized in ranking and evaluating article quality
 */

import type Anthropic from '@anthropic-ai/sdk';
import { AbstractAgent } from './base-agent';
import { rankArticles } from '@/lib/mcp/tools/ranking';
import { logger } from '@/lib/logger';
import type { AgentTask, AgentResult } from './types';

export class CurationAgent extends AbstractAgent {
  constructor(apiKey?: string) {
    super({
      CLAUDE_API_KEY: apiKey,
      name: 'CurationAgent',
      role: 'Content Quality & Relevance Evaluator',
      capabilities: [
        'quality_assessment',
        'relevance_ranking',
        'engagement_analysis',
        'editorial_judgment',
      ],
      model: '',
    });
  }

  getTools(): Anthropic.Messages.Tool[] {
    return [
      {
        name: 'rank_articles',
        description:
          'Rank articles based on quality, relevance, and user preferences',
        input_schema: {
          type: 'object',
          properties: {
            articleIds: {
              type: 'array',
              items: { type: 'string' },
              description: 'Article IDs to rank',
            },
            context: {
              type: 'string',
              description: 'Additional context for ranking',
            },
          },
          required: ['articleIds'],
        },
      },
    ];
  }

  async execute(task: AgentTask): Promise<AgentResult> {
    const startTime = Date.now();

    try {
      const { userId, sessionId } = task.context;
      const { articles, limit = 20 } = task.input;

      if (!articles || articles.length === 0) {
        return {
          success: false,
          error: 'No articles provided for curation',
          latency: Date.now() - startTime,
        };
      }

      logger.info({
        msg: 'CurationAgent executing',
        articleCount: articles.length,
        userId,
      });

      const articleIds = articles.map((a: any) => a.id);

      // Call rank_articles tool via Claude
      const rankResult = await rankArticles({
        articleIds,
        userId,
        sessionId,
        context: task.description,
      });

      if (!rankResult.success || !rankResult.data) {
        return {
          success: false,
          error: rankResult.error || 'Ranking failed',
          latency: Date.now() - startTime,
        };
      }

      // Merge ranking scores with articles and add confidence tags
      const rankedArticles = rankResult.data
        .map((ranked) => {
          const article = articles.find((a: any) => a.id === ranked.id);
          if (!article) return null;

          // Calculate confidence level based on ranking score
          // web_search (unfiltered) articles get boosted if they rank well
          const confidenceLevel = article.sourceType === 'web_search'
            ? Math.min(0.9, 0.5 + (ranked.score * 0.4))  // 0.5-0.9 range for web_search
            : Math.min(1.0, 0.7 + (ranked.score * 0.3)); // 0.7-1.0 range for site_fetch

          // Add AI relevance score to tags
          const relevanceTag = `AI_ranked_${Math.round(ranked.score * 100)}%`;
          const updatedTags = [...(article.tags || [])].filter(t => !t.startsWith('AI_ranked'));
          updatedTags.push(relevanceTag);

          return {
            ...article,
            relevanceScore: ranked.score,
            reasoning: ranked.reasoning,
            confidenceLevel,
            tags: updatedTags,
            sourceType: article.sourceType || 'database', // Preserve source type
          };
        })
        .filter(Boolean)
        .slice(0, limit);

      logger.info({
        msg: 'CurationAgent completed',
        ranked: rankedArticles.length,
        latency: Date.now() - startTime,
      });

      return {
        success: true,
        data: rankedArticles,
        latency: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({
        msg: 'CurationAgent error',
        error,
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        latency: Date.now() - startTime,
      };
    }
  }
}
