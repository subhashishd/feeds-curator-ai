/**
 * Personalization Agent
 * Specialized in understanding and managing user preferences
 */

import type Anthropic from '@anthropic-ai/sdk';
import { AbstractAgent } from './base-agent';
import { getUserPreferences } from '@/lib/mcp/tools/preferences';
import { logger } from '@/lib/logger';
import type { AgentTask, AgentResult } from './types';

export class PersonalizationAgent extends AbstractAgent {
  constructor(apiKey?: string) {
    super({
      CLAUDE_API_KEY: apiKey,
      name: 'PersonalizationAgent',
      role: 'User Preference Specialist',
      capabilities: [
        'preference_analysis',
        'interest_understanding',
        'interaction_tracking',
        'preference_embedding',
      ],
      model: '',
    });
  }

  getTools(): Anthropic.Messages.Tool[] {
    return [
      {
        name: 'get_user_preferences',
        description:
          'Fetch user interests, preferences, and recent interaction history',
        input_schema: {
          type: 'object',
          properties: {},
        },
      },
    ];
  }

  async execute(task: AgentTask): Promise<AgentResult> {
    const startTime = Date.now();

    try {
      const { userId, sessionId } = task.context;

      logger.info({
        msg: 'PersonalizationAgent executing',
        userId,
        sessionId,
      });

      // Fetch user preferences
      const prefsResult = await getUserPreferences({ userId, sessionId });

      if (!prefsResult.success || !prefsResult.data) {
        return {
          success: false,
          error: prefsResult.error || 'Failed to fetch preferences',
          latency: Date.now() - startTime,
        };
      }

      const preferences = prefsResult.data;

      // Build context-aware preference summary for other agents
      const prefSummary = {
        interests: preferences.interests,
        hasEmbedding: !!preferences.preferenceEmbedding,
        recentInteractions: preferences.recentInteractions || [],
        interactionStats: this.analyzeInteractions(
          preferences.recentInteractions || []
        ),
      };

      logger.info({
        msg: 'PersonalizationAgent completed',
        interests: preferences.interests.length,
        interactions: preferences.recentInteractions?.length || 0,
        latency: Date.now() - startTime,
      });

      return {
        success: true,
        data: prefSummary,
        latency: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({
        msg: 'PersonalizationAgent error',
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
   * Analyze user interactions to extract patterns
   */
  private analyzeInteractions(interactions: any[]): {
    usefulCount: number;
    notUsefulCount: number;
    readCount: number;
    engagementRate: number;
  } {
    const stats = {
      usefulCount: 0,
      notUsefulCount: 0,
      readCount: 0,
      engagementRate: 0,
    };

    interactions.forEach((interaction) => {
      switch (interaction.type) {
        case 'USEFUL':
          stats.usefulCount++;
          break;
        case 'NOT_USEFUL':
          stats.notUsefulCount++;
          break;
        case 'READ':
          stats.readCount++;
          break;
      }
    });

    const totalFeedback = stats.usefulCount + stats.notUsefulCount;
    stats.engagementRate =
      totalFeedback > 0 ? stats.usefulCount / totalFeedback : 0;

    return stats;
  }
}
