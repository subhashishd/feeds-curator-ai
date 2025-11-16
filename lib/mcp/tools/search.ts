/**
 * MCP Search Tool
 * Semantic search using Jina embeddings + pgvector similarity
 */

import { prisma } from '@/lib/db/postgres';
import { logger } from '@/lib/logger';
import { generateQueryEmbedding } from '@/lib/ai/jina';
import { toSql } from 'pgvector';
import type {
  SearchToolInput,
  SearchResult,
  MCPToolResult,
} from '@/lib/mcp/types';

const DEFAULT_LIMIT = 20;
const SIMILARITY_THRESHOLD = 0.5; // Only return results with >50% similarity

/**
 * Semantic search for articles using pgvector
 */
export async function searchArticles(
  input: SearchToolInput
): Promise<MCPToolResult<SearchResult[]>> {
  try {
    const {
      query,
      userId,
      sessionId,
      limit = DEFAULT_LIMIT,
      categories,
      sources,
      dateFrom,
      dateTo,
    } = input;

    logger.info({
      msg: 'MCP Search Tool called',
      query,
      userId,
      sessionId,
      limit,
    });

    // Generate embedding for the search query
    const queryEmbedding = await generateQueryEmbedding(query);

    // Build WHERE clause conditions
    const conditions: string[] = ['e.embedding IS NOT NULL'];
    const params: any[] = [];
    let paramIndex = 1;

    if (categories && categories.length > 0) {
      // Allow interests to match either category OR tags to avoid over-filtering
      // Example: interest "React" should match tag "react" even if category is "Frontend"
      params.push(categories);
      conditions.push(`(a.category = ANY($${paramIndex}) OR a.tags && $${paramIndex}::text[])`);
      paramIndex++;
    }

    if (sources && sources.length > 0) {
      params.push(sources);
      conditions.push(`a.source = ANY($${paramIndex})`);
      paramIndex++;
    }

    if (dateFrom) {
      params.push(new Date(dateFrom));
      conditions.push(`a."publishedAt" >= $${paramIndex}`);
      paramIndex++;
    }

    if (dateTo) {
      params.push(new Date(dateTo));
      conditions.push(`a."publishedAt" <= $${paramIndex}`);
      paramIndex++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Compute similarity score using query embedding
    params.push(toSql(queryEmbedding));
    const similarityExpression = `(1 - (e.embedding <=> $${paramIndex}::vector)) AS similarity`;
    paramIndex++;

    // Use pgvector's cosine distance operator (<=>)
    // Note: pgvector returns distance (0 = identical, 2 = opposite)
    // Convert to similarity (1 - distance) where 1 = identical, 0 = orthogonal
    const sql = `
      SELECT 
        a.id,
        a.title,
        a.summary,
        a.url,
        a.author,
        a.source,
        a.category,
        a.tags,
        a."publishedAt",
        a.upvotes,
        a.comments,
        ${similarityExpression}
      FROM "Article" a
      INNER JOIN "ArticleEmbedding" e ON e."articleId" = a.id
      ${whereClause}
      ORDER BY similarity DESC
      LIMIT $${paramIndex}
    `;

    params.push(limit);

    logger.debug({
      msg: 'Executing vector search query',
      sql,
      paramCount: params.length,
    });

    // Execute raw SQL query for vector search
    const rawResults = await prisma.$queryRawUnsafe<any[]>(sql, ...params);

    // Filter by similarity threshold and format results
    let results: SearchResult[] = rawResults
      .filter((row) => row.similarity >= SIMILARITY_THRESHOLD)
      .map((row) => ({
        id: row.id,
        title: row.title,
        summary: row.summary ?? '',
        url: row.url,
        author: row.author ?? undefined,
        source: row.source,
        category: row.category,
        tags: row.tags,
        publishedAt: row.publishedAt.toISOString(),
        upvotes: row.upvotes,
        comments: row.comments,
        similarity: row.similarity,
      }));

    // Cold-start fallback: if no results with embeddings found, get any articles from the categories
    if (results.length === 0 && categories && categories.length > 0) {
      logger.info({
        msg: 'No semantic search results, using category fallback',
        categories,
      });

      const fallbackArticles = await prisma.article.findMany({
        where: {
          category: { in: categories },
        },
        take: limit,
        orderBy: { publishedAt: 'desc' },
      });

      results = fallbackArticles.map((article) => ({
        id: article.id,
        title: article.title,
        summary: article.summary ?? '',
        url: article.url,
        author: article.author ?? undefined,
        source: article.source,
        category: article.category,
        tags: article.tags,
        publishedAt: article.publishedAt.toISOString(),
        upvotes: article.upvotes,
        comments: article.comments,
        similarity: 0.5,  // Default similarity for cold-start
      }));
    }

    logger.info({
      msg: 'Search completed',
      query,
      resultsCount: results.length,
      avgSimilarity:
        results.length > 0
          ? results.reduce((sum, r) => sum + (r.similarity ?? 0), 0) / results.length
          : 0,
      usedFallback: results.length > 0 && rawResults.filter((r) => r.similarity >= SIMILARITY_THRESHOLD).length === 0,
    });

    return {
      success: true,
      data: results,
    };
  } catch (error) {
    logger.error({
      msg: 'Search tool error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
