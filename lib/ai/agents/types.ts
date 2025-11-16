/**
 * Multi-Agent System Types
 * Production-grade types for orchestrator and specialized agents
 */

import type Anthropic from '@anthropic-ai/sdk';

/**
 * Base agent interface
 */
export interface BaseAgent {
  name: string;
  role: string;
  capabilities: string[];
  model: string;
}

/**
 * Agent execution context passed between agents
 */
export interface AgentContext {
  userId?: string;
  sessionId?: string;
  interests?: string[];
  locale?: string;
  geography?: string;
  language?: string;
  
  // Shared state between agents
  searchResults?: any[];
  rankedArticles?: any[];
  userPreferences?: any;
  
  // Metadata
  requestId: string;
  timestamp: number;
}

/**
 * Agent task definition
 */
export interface AgentTask {
  type: 'search' | 'curate' | 'personalize' | 'summarize';
  description: string;
  input: Record<string, any>;
  context: AgentContext;
}

/**
 * Agent execution result
 */
export interface AgentResult<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  tokensUsed?: {
    input: number;
    output: number;
  };
  latency?: number;
  metadata?: Record<string, any>;
}

/**
 * Agent interface that all agents must implement
 */
export interface Agent<TInput = any, TOutput = any> extends BaseAgent {
  /**
   * Execute the agent's task
   */
  execute(task: AgentTask): Promise<AgentResult<TOutput>>;
  
  /**
   * Get available MCP tools for this agent
   */
  getTools(): Anthropic.Messages.Tool[];
}

/**
 * Orchestrator routing decision
 */
export interface RoutingDecision {
  agentSequence: Array<'search' | 'curate' | 'personalize' | 'summarize'>;
  parallelizable: boolean;
  reasoning: string;
}

/**
 * Final response to user
 */
export interface FeedResponse {
  heroArticle: Article;
  leftColumn: Article[];
  rightColumn: Article[];
  metadata: {
    totalArticles: number;
    refreshedAt: string;
    personalized: boolean;
  };
}

/**
 * Article type for responses
 */
export interface Article {
  id: string;
  title: string;
  summary: string;
  url: string;
  author?: string;
  source: string;
  category: string;
  tags: string[];
  imageUrl?: string;
  publishedAt: string;
  upvotes: number;
  comments: number;
  relevanceScore?: number;
  sourceType?: 'web_search' | 'site_fetch' | 'database'; // Track confidence/filtering level
  confidenceLevel?: number; // 0-1, where 1 = AI-ranked, 0.5 = web_search unfiltered
}

/**
 * Agent performance metrics
 */
export interface AgentMetrics {
  agentName: string;
  executionTime: number;
  tokensUsed: number;
  success: boolean;
  timestamp: number;
  costUSD?: number;
  inputTokens?: number;
  outputTokens?: number;
  cacheHit?: boolean;
  requestId?: string;
}

/**
 * Aggregated performance statistics
 */
export interface PerformanceStats {
  totalRequests: number;
  successRate: number;
  avgLatency: number;
  minLatency: number;
  maxLatency: number;
  totalTokens: number;
  totalCost: number;
  avgCostPerRequest: number;
  cacheHitRate: number;
  agentBreakdown: Record<string, {
    callCount: number;
    avgLatency: number;
    avgTokens: number;
    avgCost: number;
    successRate: number;
  }>;
}
