/**
 * MCP Tool Types
 * Defines interfaces for MCP tool inputs and outputs
 */

export interface SearchToolInput {
  query: string;
  userId?: string;
  sessionId?: string;
  limit?: number;
  categories?: string[];
  sources?: string[];
  dateFrom?: string;
  dateTo?: string;
}

export interface SearchResult {
  id: string;
  title: string;
  summary: string;
  url: string;
  author?: string;
  source: string;
  category: string;
  tags: string[];
  publishedAt: string;
  upvotes: number;
  comments: number;
  similarity?: number;
}

export interface MetadataToolInput {
  articleIds: string[];
}

export interface ArticleMetadata {
  id: string;
  title: string;
  content: string;
  summary?: string;
  url: string;
  author?: string;
  source: string;
  category: string;
  subcategory?: string;
  tags: string[];
  imageUrl?: string;
  upvotes: number;
  comments: number;
  views: number;
  publishedAt: string;
  fetchedAt: string;
}

export interface PreferencesToolInput {
  userId?: string;
  sessionId?: string;
}

export interface UserPreferences {
  interests: string[];
  preferenceEmbedding?: number[];
  recentInteractions?: {
    articleId: string;
    type: string;
    createdAt: string;
  }[];
}

export interface RankingToolInput {
  articleIds: string[];
  userId?: string;
  sessionId?: string;
  context?: string;
}

export interface RankedArticle {
  id: string;
  score: number;
  reasoning?: string;
}

export interface MCPToolResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Content Source Tool Types
 * Reuse existing types where possible; add only what's new
 */

/**
 * Article with Embedding (extends SearchResult with vector)
 */
export interface ArticleWithEmbedding extends SearchResult {
  embedding: number[]; // 1024-dim vector from Jina
}

/**
 * Store Articles Result
 */
export interface StoreArticlesResult {
  stored_count: number;
  skipped_count: number;
  source: string;
}

/**
 * Content Source Selector Context
 * Claude uses to autonomously decide which sources to fetch
 */
export interface ContentSourceSelectorContext {
  interests: string[];
  domain?: string; // e.g., 'technology', 'cooking', 'sports'
  geography?: string; // e.g., 'India', 'US'
  language?: string; // e.g., 'en', 'hi'
}

/**
 * Content Source Selector Result
 * Final output after fetch → deduplicate → embed → store
 */
export interface ContentSourceSelectorResult {
  articles: ArticleWithEmbedding[]; // Ready for ranking
  sources_used: string[]; // Which sources Claude fetched from
  total_fetched: number;
  total_deduped: number;
  total_stored: number;
  execution_time_ms: number;
}
