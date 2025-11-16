/**
 * MCP Metadata Tool
 * Fetches detailed article metadata for given article IDs
 */

import { prisma } from '@/lib/db/postgres';
import { logger } from '@/lib/logger';
import type {
  MetadataToolInput,
  ArticleMetadata,
  MCPToolResult,
} from '@/lib/mcp/types';

/**
 * Fetch detailed metadata for specific articles
 */
export async function getArticleMetadata(
  input: MetadataToolInput
): Promise<MCPToolResult<ArticleMetadata[]>> {
  try {
    const { articleIds } = input;

    if (!articleIds || articleIds.length === 0) {
      return {
        success: false,
        error: 'No article IDs provided',
      };
    }

    logger.info({
      msg: 'MCP Metadata Tool called',
      articleCount: articleIds.length,
    });

    // Fetch articles from database
    const articles = await prisma.article.findMany({
      where: {
        id: { in: articleIds },
      },
      orderBy: {
        publishedAt: 'desc',
      },
    });

    const metadata: ArticleMetadata[] = articles.map((article) => ({
      id: article.id,
      title: article.title,
      content: article.content,
      summary: article.summary ?? undefined,
      url: article.url,
      author: article.author ?? undefined,
      source: article.source,
      category: article.category,
      subcategory: article.subcategory ?? undefined,
      tags: article.tags,
      imageUrl: article.imageUrl ?? undefined,
      upvotes: article.upvotes,
      comments: article.comments,
      views: article.views,
      publishedAt: article.publishedAt.toISOString(),
      fetchedAt: article.fetchedAt.toISOString(),
    }));

    logger.info({
      msg: 'Metadata fetched',
      requested: articleIds.length,
      found: metadata.length,
    });

    return {
      success: true,
      data: metadata,
    };
  } catch (error) {
    logger.error({
      msg: 'Metadata tool error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
