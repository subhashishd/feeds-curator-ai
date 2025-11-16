/**
 * Summary Agent
 * Specialized in synthesizing results and formatting responses
 */

import type Anthropic from '@anthropic-ai/sdk';
import { AbstractAgent } from './base-agent';
import { logger } from '@/lib/logger';
import type { AgentTask, AgentResult, FeedResponse, Article } from './types';

export class SummaryAgent extends AbstractAgent {
  constructor(apiKey?: string) {
    super({
      CLAUDE_API_KEY: apiKey,
      name: 'SummaryAgent',
      role: 'Response Synthesizer',
      capabilities: [
        'result_aggregation',
        'response_formatting',
        'layout_generation',
        'explanation_generation',
      ],
      model: '',
    });
  }

  getTools(): Anthropic.Messages.Tool[] {
    // Summary agent doesn't need MCP tools, it synthesizes from context
    return [];
  }

  async execute(task: AgentTask): Promise<AgentResult<FeedResponse>> {
    const startTime = Date.now();

    try {
      const { rankedArticles } = task.input;

      if (!rankedArticles || rankedArticles.length === 0) {
        return {
          success: false,
          error: 'No articles provided for summary',
          latency: Date.now() - startTime,
        };
      }

      logger.info({
        msg: 'SummaryAgent executing',
        articleCount: rankedArticles.length,
      });

      // Format into 3-column layout
      const feedResponse = this.formatFeedLayout(rankedArticles);

      // Generate explanatory text using Claude (optional)
      if (task.input.generateExplanation) {
        const explanation = await this.generateExplanation(
          rankedArticles,
          task.context
        );
        (feedResponse as any).explanation = explanation;
      }

      logger.info({
        msg: 'SummaryAgent completed',
        layout: {
          hero: 1,
          left: feedResponse.leftColumn.length,
          right: feedResponse.rightColumn.length,
        },
        latency: Date.now() - startTime,
      });

      return {
        success: true,
        data: feedResponse,
        latency: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({
        msg: 'SummaryAgent error',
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
   * Format articles into 3-column feed layout
   */
  private formatFeedLayout(articles: Article[]): FeedResponse {
    if (articles.length === 0) {
      throw new Error('No articles to format');
    }

    // Best article (highest relevance score) goes in center as hero
    const [heroArticle, ...rest] = articles;

    // Distribute remaining articles between left and right columns
    // Alternate: left, right, left, right, ...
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
        personalized: !!heroArticle.relevanceScore,
      },
    };
  }

  /**
   * Generate natural language explanation of feed
   */
  private async generateExplanation(
    articles: Article[],
    context: any
  ): Promise<string> {
    const interests = context.interests?.join(', ') || 'your interests';
    
    const prompt = `Generate a brief, friendly explanation (2-3 sentences) for why these articles were selected for the user.

User interests: ${interests}
Articles selected: ${articles.length}
Top article: "${articles[0].title}"

Keep it concise and engaging.`;

    try {
      const response = await this.callClaude(prompt, [], 0.7);
      return this.extractText(response);
    } catch (error) {
      logger.warn({
        msg: 'Failed to generate explanation',
        error,
      });
      return `We've curated ${articles.length} articles based on your interests in ${interests}.`;
    }
  }
}
