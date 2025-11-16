/**
 * MCP Preferences Tool
 * Fetches user preferences and interaction history
 */

import { prisma } from '@/lib/db/postgres';
import { logger } from '@/lib/logger';
import type {
  PreferencesToolInput,
  UserPreferences,
  MCPToolResult,
} from '@/lib/mcp/types';

const MAX_RECENT_INTERACTIONS = 20;

/**
 * Get user preferences and recent interactions
 */
export async function getUserPreferences(
  input: PreferencesToolInput
): Promise<MCPToolResult<UserPreferences>> {
  try {
    const { userId, sessionId } = input;

    if (!userId && !sessionId) {
      return {
        success: false,
        error: 'Either userId or sessionId must be provided',
      };
    }

    logger.info({
      msg: 'MCP Preferences Tool called',
      userId,
      sessionId,
    });

    // Fetch preferences for authenticated user
    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          interests: true,
        },
      });

      if (!user) {
        return {
          success: false,
          error: 'User not found',
        };
      }

      // Fetch recent interactions
      const interactions = await prisma.userArticleInteraction.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: MAX_RECENT_INTERACTIONS,
        select: {
          articleId: true,
          type: true,
          createdAt: true,
        },
      });

      const preferences: UserPreferences = {
        interests: user.interests,
        recentInteractions: interactions.map((i) => ({
          articleId: i.articleId,
          type: i.type,
          createdAt: i.createdAt.toISOString(),
        })),
      };

      logger.info({
        msg: 'User preferences fetched',
        userId,
        interestCount: preferences.interests.length,
        interactionCount: preferences.recentInteractions?.length ?? 0,
      });

      return {
        success: true,
        data: preferences,
      };
    }

    // Fetch preferences for anonymous session
    if (sessionId) {
      const session = await prisma.anonymousSession.findUnique({
        where: { sessionId },
        select: {
          interests: true,
          interactions: true,
        },
      });

      if (!session) {
        return {
          success: false,
          error: 'Session not found',
        };
      }

      const preferences: UserPreferences = {
        interests: session.interests,
        recentInteractions: session.interactions
          ? (session.interactions as any[]).slice(0, MAX_RECENT_INTERACTIONS)
          : undefined,
      };

      logger.info({
        msg: 'Anonymous preferences fetched',
        sessionId,
        interestCount: preferences.interests.length,
        interactionCount: preferences.recentInteractions?.length ?? 0,
      });

      return {
        success: true,
        data: preferences,
      };
    }

    return {
      success: false,
      error: 'No valid user or session identifier',
    };
  } catch (error) {
    logger.error({
      msg: 'Preferences tool error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
