/**
 * MCP Ranking Tool
 * AI-powered ranking using Claude with tool use for structured outputs
 */

import Anthropic from '@anthropic-ai/sdk';
import { config } from '@/lib/config';
import { logger } from '@/lib/logger';
import { getArticleMetadata } from './metadata';
import { getUserPreferences } from './preferences';
import type {
  RankingToolInput,
  RankedArticle,
  MCPToolResult,
} from '@/lib/mcp/types';

const anthropic = new Anthropic({
  apiKey: config.CLAUDE_API_KEY,
});

// Define tool schema for ranking
const RANKING_TOOL: Anthropic.Messages.Tool = {
  name: 'rank_articles',
  description: 'Rank articles based on relevance, quality, and user preferences',
  input_schema: {
    type: 'object',
    properties: {
      rankings: {
        type: 'array',
        description: 'Ranked articles in descending order of relevance (best first)',
        items: {
          type: 'object',
          properties: {
            id: {
              type: 'string',
              description: 'Article ID',
            },
            score: {
              type: 'number',
              description: 'Relevance score between 0.0 and 1.0 (1.0 = perfect match)',
            },
            reasoning: {
              type: 'string',
              description: 'Brief explanation for the ranking (1-2 sentences)',
            },
          },
          required: ['id', 'score', 'reasoning'],
        },
      },
    },
    required: ['rankings'],
  },
};

/**
 * Rank articles using Claude with tool use
 */
export async function rankArticles(
  input: RankingToolInput
): Promise<MCPToolResult<RankedArticle[]>> {
  try {
    const { articleIds, userId, sessionId, context } = input;

    if (!articleIds || articleIds.length === 0) {
      return {
        success: false,
        error: 'No article IDs provided',
      };
    }

    logger.info({
      msg: 'MCP Ranking Tool called',
      articleCount: articleIds.length,
      userId,
      sessionId,
      hasContext: !!context,
    });

    // Fetch article metadata
    const metadataResult = await getArticleMetadata({ articleIds });
    if (!metadataResult.success || !metadataResult.data) {
      return {
        success: false,
        error: 'Failed to fetch article metadata',
      };
    }

    const articles = metadataResult.data;

    // Fetch user preferences if available
    let preferences;
    if (userId || sessionId) {
      const prefResult = await getUserPreferences({ userId, sessionId });
      if (prefResult.success) {
        preferences = prefResult.data;
      }
    }

    // Build prompt for Claude
    const prompt = buildRankingPrompt(articles, preferences, context);

    logger.debug({
      msg: 'Sending ranking request to Claude',
      articleCount: articles.length,
      promptLength: prompt.length,
    });

    // Call Claude with tool use
    const response = await anthropic.messages.create({
      model: config.CLAUDE_MODEL,
      max_tokens: 2000,
      temperature: 0.3,
      tools: [RANKING_TOOL],
      tool_choice: { type: 'tool', name: 'rank_articles' },
      messages: [
        {
          role: 'user',
          content: prompt,
        },
      ],
    });

    // Extract tool use result
    const toolUse = response.content.find(
      (block) => block.type === 'tool_use' && block.name === 'rank_articles'
    );

    if (!toolUse || toolUse.type !== 'tool_use') {
      throw new Error('No tool use response from Claude');
    }

    const rankings = (toolUse.input as any).rankings;

    if (!Array.isArray(rankings)) {
      throw new Error('Invalid rankings format');
    }

    // Validate and normalize scores
    const rankedArticles: RankedArticle[] = rankings
      .filter((item: any) => item.id && articleIds.includes(item.id))
      .map((item: any) => ({
        id: item.id,
        score: Math.max(0, Math.min(1, Number(item.score) || 0)),
        reasoning: item.reasoning || undefined,
      }));

    // Add any missing articles with default score
    const rankedIds = new Set(rankedArticles.map((r) => r.id));
    const missing = articleIds.filter((id) => !rankedIds.has(id));

    missing.forEach((id) => {
      rankedArticles.push({
        id,
        score: 0.5,
        reasoning: 'Not explicitly ranked by AI',
      });
    });

    logger.info({
      msg: 'Ranking completed',
      articleCount: rankedArticles.length,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    });

    return {
      success: true,
      data: rankedArticles,
    };
  } catch (error) {
    logger.error({
      msg: 'Ranking tool error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Build ranking prompt for Claude
 */
function buildRankingPrompt(
  articles: any[],
  preferences?: any,
  context?: string
): string {
  let prompt = `Rank the following articles based on quality, relevance, and interest.

`;

  if (preferences) {
    prompt += `User Interests: ${preferences.interests.join(', ')}\n\n`;

    if (preferences.recentInteractions && preferences.recentInteractions.length > 0) {
      const useful = preferences.recentInteractions.filter(
        (i: any) => i.type === 'USEFUL'
      ).length;
      const notUseful = preferences.recentInteractions.filter(
        (i: any) => i.type === 'NOT_USEFUL'
      ).length;
      prompt += `Recent feedback: ${useful} positive, ${notUseful} negative\n\n`;
    }
  }

  if (context) {
    prompt += `Additional Context: ${context}\n\n`;
  }

  prompt += `Articles:\n\n`;

  articles.forEach((article, index) => {
    prompt += `${index + 1}. [ID: ${article.id}]
Title: ${article.title}
Summary: ${article.summary || article.content.slice(0, 200)}
Category: ${article.category}
Tags: ${article.tags.join(', ')}
Engagement: ${article.upvotes} upvotes, ${article.comments} comments
Source: ${article.source}

`;
  });

  prompt += `Rank all articles in descending order (best first). Score 1.0 = perfect match, 0.0 = not relevant.`;

  return prompt;
}
