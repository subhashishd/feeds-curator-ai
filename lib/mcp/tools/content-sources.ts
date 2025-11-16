/**
 * MCP Tools for Dynamic Content Source Discovery
 * 
 * Claude autonomously:
 * 1. Analyzes user interests
 * 2. Decides which content sources to query (based on interest category/domain)
 * 3. Fetches articles from selected sources
 * 4. Deduplicates and ranks results
 * 5. Generates embeddings and stores
 *
 * Tools are generic - Claude determines source selection and query parameters
 */

import type Anthropic from '@anthropic-ai/sdk';

/**
 * MCP Tool: Discover and Fetch Content
 * Generic tool - Claude decides:
 * - Which sources to query based on interests
 * - What query parameters to use
 * - How many results to fetch
 */
export const FETCH_CONTENT_TOOL: Anthropic.Messages.Tool = {
  name: 'fetch_content',
  description:
    'Fetch articles from available content sources based on search criteria. ' +
    'Claude autonomously decides which sources to query and what parameters to use. ' +
    'Sources may include tech sites, general news, RSS feeds, niche communities, etc.',
  input_schema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description:
          'Search query or keywords. Claude formulates this based on user interests.',
      },
      category: {
        type: 'string',
        description:
          'Content category/domain (e.g., "technology", "cooking", "sports", "business"). ' +
          'Helps Claude select appropriate sources.',
      },
      source_hint: {
        type: 'string',
        description:
          'Optional hint about preferred sources (e.g., "technical blogs, forums, news sites"). ' +
          'Claude uses this to guide source selection, not enforce it.',
      },
      limit: {
        type: 'number',
        description:
          'Maximum articles to fetch across all selected sources (default 30, max 100)',
      },
      geography: {
        type: 'string',
        description:
          'Geographic region for localized content (e.g., "India", "US"). Optional.',
      },
    },
    required: ['query', 'category'],
  },
};

/**
 * MCP Tool: Deduplicate and Rank Articles
 * Remove duplicates across sources and rank by relevance
 */
export const DEDUPLICATE_AND_RANK_TOOL: Anthropic.Messages.Tool = {
  name: 'deduplicate_and_rank',
  description:
    'Remove duplicate articles across sources and rank by relevance to user interests. ' +
    'Call after fetching content from multiple sources.',
  input_schema: {
    type: 'object',
    properties: {
      articles: {
        type: 'array',
        description: 'Articles from fetch_content calls (will deduplicate by URL/title)',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            url: { type: 'string' },
            summary: { type: 'string' },
            source: { type: 'string' },
            author: { type: 'string' },
            published_at: { type: 'string' },
          },
        },
      },
      user_interests: {
        type: 'array',
        items: { type: 'string' },
        description:
          'User interests for relevance ranking (e.g., ["AI", "Indian startups", "cooking"])',
      },
    },
    required: ['articles', 'user_interests'],
  },
};

/**
 * MCP Tool: Generate Embeddings
 * Create 1024-dim vectors for semantic search
 */
export const GENERATE_EMBEDDINGS_TOOL: Anthropic.Messages.Tool = {
  name: 'generate_embeddings',
  description:
    'Generate 1024-dimensional embeddings for articles using Jina API. ' +
    'Call after deduplicate_and_rank to prepare articles for storage and semantic search.',
  input_schema: {
    type: 'object',
    properties: {
      articles: {
        type: 'array',
        description: 'Articles from deduplicate_and_rank (with relevance scores)',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            summary: { type: 'string' },
            url: { type: 'string' },
          },
        },
      },
      batch_size: {
        type: 'number',
        description:
          'Articles per Jina batch call (1-100, default 10 for cost optimization)',
      },
    },
    required: ['articles'],
  },
};

/**
 * MCP Tool: Store Articles
 * Persist articles with embeddings to database
 */
export const STORE_ARTICLES_TOOL: Anthropic.Messages.Tool = {
  name: 'store_articles',
  description:
    'Store articles with embeddings to PostgreSQL database with pgvector. ' +
    'Automatically deduplicates against existing database. Call after generate_embeddings.',
  input_schema: {
    type: 'object',
    properties: {
      articles: {
        type: 'array',
        description: 'Articles with 1024-dim embeddings from generate_embeddings',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            summary: { type: 'string' },
            url: { type: 'string' },
            source: { type: 'string' },
            author: { type: 'string' },
            embedding: {
              type: 'array',
              items: { type: 'number' },
              description: '1024-dim vector from Jina',
            },
          },
        },
      },
      source_label: {
        type: 'string',
        description:
          'Label for article source origin (e.g., "composite", "external_fetch", "dynamic_sources")',
      },
    },
    required: ['articles', 'source_label'],
  },
};

/**
 * All Content Source Tools
 * Used by Content Source Selector sub-agent
 */
export const CONTENT_SOURCE_TOOLS: Anthropic.Messages.Tool[] = [
  FETCH_CONTENT_TOOL,
  DEDUPLICATE_AND_RANK_TOOL,
  GENERATE_EMBEDDINGS_TOOL,
  STORE_ARTICLES_TOOL,
];
