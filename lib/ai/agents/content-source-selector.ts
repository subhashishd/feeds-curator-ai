/**
 * Content Source Selector Agent
 * 
 * Multi-agent agentic system using Claude Agents SDK:
 * 1. Runs autonomous agentic loop
 * 2. Claude autonomously calls MCP tools
 * 3. Agent executes tool handlers internally (token efficient)
 * 4. Claude decides next action based on results
 * 5. Returns consolidated, embedded articles
 *
 * Uses Anthropic's MCP protocol for token efficiency.
 */

import Anthropic from '@anthropic-ai/sdk';
import { config } from '@/lib/config';
import { logger, getAgentLogger } from '@/lib/logger';
import { CONTENT_SOURCE_TOOLS } from '@/lib/mcp/tools/content-sources';
import * as handlers from '@/lib/mcp/handlers/content-sources';

const agentLogger = getAgentLogger('ContentSourceSelector');
import type {
  ContentSourceSelectorContext,
  ContentSourceSelectorResult,
  ArticleWithEmbedding,
  SearchResult,
} from '@/lib/mcp/types';

export class ContentSourceSelectorAgent {
  private anthropic: Anthropic;
  private model: string = config.CLAUDE_MODEL;

  constructor(apiKey?: string) {
    this.anthropic = new Anthropic({
      apiKey: apiKey || config.CLAUDE_API_KEY,
    });

    logger.info({
      msg: 'ContentSourceSelectorAgent initialized',
      model: this.model,
    });
  }

  /**
   * Main entry point: Run agentic loop for autonomous content discovery
   */
  async selectAndFetch(
    context: ContentSourceSelectorContext,
    timeoutMs: number = 15000  // 15 second timeout - return early with partial results
  ): Promise<ContentSourceSelectorResult> {
    const startTime = Date.now();
    const fetchedArticles: ArticleWithEmbedding[] = [];

    try {
      logger.info({
        msg: 'ContentSourceSelectorAgent.selectAndFetch starting',
        interests: context.interests,
        domain: context.domain,
        geography: context.geography,
      });

      // Build system prompt for autonomous operation
      const systemPrompt = this.buildSystemPrompt(context);

      // Initial user message with interests
      const userMessage = `Fetch and process content for these interests: ${context.interests.join(', ')}${
        context.geography ? ` (Geography: ${context.geography})` : ''
      }${context.language ? ` (Language: ${context.language})` : ''}`;

      // Initialize conversation for agentic loop
      const messages: Anthropic.Messages.MessageParam[] = [
        { role: 'user', content: userMessage },
      ];

      let iterationCount = 0;
      const maxIterations = 10; // Safety limit
      let timeoutOccurred = false;

      // Create timeout that prevents further processing after timeoutMs
      const timeoutId = setTimeout(() => {
        timeoutOccurred = true;
        logger.warn({
          msg: 'ContentSourceSelectorAgent timeout - returning partial results',
          elapsedMs: Date.now() - startTime,
          articlesCollected: fetchedArticles.length,
          interests: context.interests,
        });
      }, timeoutMs);

      // Agentic loop: Claude autonomously decides which tools to call
      while (iterationCount < maxIterations && !timeoutOccurred) {
        iterationCount++;

        agentLogger.info({
          msg: 'Agentic loop iteration',
          iteration: iterationCount,
        });

        // Call Claude with available MCP tools
        agentLogger.debug({ msg: 'Calling Claude with tools' });
        const response = await this.anthropic.messages.create({
          model: this.model,
          max_tokens: 4096,
          system: systemPrompt,
          tools: CONTENT_SOURCE_TOOLS as any,
          messages,
        });

        const toolUseCount = response.content.filter(b => b.type === 'tool_use').length;
        agentLogger.info({
          msg: 'Claude response received',
          stopReason: response.stop_reason,
          toolUseBlocks: toolUseCount,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        });

        // Check if Claude is done
        if (response.stop_reason === 'end_turn') {
          agentLogger.info({
            msg: 'Agentic loop completed (end_turn)',
            iterations: iterationCount,
            totalInputTokens: response.usage.input_tokens,
            totalOutputTokens: response.usage.output_tokens,
          });
          break;
        }

        // Process tool calls from Claude
        if (response.stop_reason === 'tool_use') {
          const toolUseBlocks = response.content.filter(
            (block) => block.type === 'tool_use'
          );

          agentLogger.info({
            msg: 'Processing tool calls',
            toolCount: toolUseBlocks.length,
          });
          if (toolUseBlocks.length === 0) {
            agentLogger.warn('No tool use blocks found');
            break;
          }

          // Add Claude's response to conversation
          messages.push({
            role: 'assistant',
            content: response.content,
          });

          // Execute each tool call and collect results
          const toolResults: Anthropic.ToolResultBlockParam[] = [];

          for (const toolUse of toolUseBlocks) {
            if (toolUse.type !== 'tool_use') continue;

            logger.debug({
              msg: 'Claude called tool',
              tool: toolUse.name,
            });

            // Execute tool handler
            let toolResult: any;
            try {
              toolResult = await this.executeTool(toolUse.name, toolUse.input);
              
              // Track articles if fetch_content was called
              if (toolUse.name === 'fetch_content' && toolResult.success && toolResult.articles) {
                fetchedArticles.push(...toolResult.articles);
                logger.info({
                  msg: 'Articles fetched from external source',
                  source: (toolUse.input as any)?.source,
                  count: toolResult.articles.length,
                });
              }
            } catch (error) {
              logger.error({
                msg: 'Tool handler error',
                tool: toolUse.name,
                error,
              });

              toolResult = {
                success: false,
                error: error instanceof Error ? error.message : 'Unknown error',
              };
            }

            // Add tool result
            toolResults.push({
              type: 'tool_result',
              tool_use_id: toolUse.id,
              content: JSON.stringify(toolResult),
            });
          }

          // Add tool results to conversation
          messages.push({
            role: 'user',
            content: toolResults,
          });
        } else {
          // Unexpected stop reason
          logger.warn({
            msg: 'Unexpected stop reason',
            stopReason: response.stop_reason,
          });
          break;
        }
      }

      if (iterationCount >= maxIterations) {
        logger.warn({
          msg: 'Reached max iterations',
          maxIterations,
        });
      }

      logger.info({
        msg: 'ContentSourceSelectorAgent.selectAndFetch completed',
        executionTime: Date.now() - startTime,
        iterations: iterationCount,
        articlesCollected: fetchedArticles.length,
      });

      // Return fetched articles collected during agentic loop
      return {
        articles: fetchedArticles,
        sources_used: [],
        total_fetched: fetchedArticles.length,
        total_deduped: fetchedArticles.length,
        total_stored: fetchedArticles.length,
        execution_time_ms: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({
        msg: 'ContentSourceSelectorAgent error',
        error,
      });
      throw error;
    }
  }

  /**
   * Execute MCP tool handler based on tool name
   * Called from agentic loop when Claude uses a tool
   */
  private async executeTool(toolName: string, input: any): Promise<any> {
    switch (toolName) {
      case 'fetch_content':
        return await handlers.handleFetchContent(input);

      case 'deduplicate_and_rank':
        return await handlers.handleDeduplicateAndRank(input);

      case 'generate_embeddings':
        return await handlers.handleGenerateEmbeddings(input);

      case 'store_articles':
        return await handlers.handleStoreArticles(input);

      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }

  /**
   * Build system prompt for autonomous content discovery
   */
  private buildSystemPrompt(context: ContentSourceSelectorContext): string {
    return `You are an autonomous content discovery agent using Claude Agents SDK.

Your task: Discover and fetch articles for user interests, then prepare them for ranking.

User Interests: ${context.interests.join(', ')}
Domain: ${context.domain || 'general'}
${context.geography ? `Geography: ${context.geography}` : ''}
${context.language ? `Language: ${context.language}` : ''}

Instructions:
1. Use fetch_content to discover relevant sources and fetch articles based on interests
2. After fetching from sources, use deduplicate_and_rank to consolidate and score results
3. Use generate_embeddings to create 1024-dim vectors for semantic search
4. Use store_articles to persist articles to database
5. Complete when all steps are done (no more tool calls needed)

Be intelligent about source discovery:
- Claude analyzes interests to determine what types of sources would have relevant content
- For "Spanish startups": discover Spanish startup blogs, tech communities, news sites
- For "Indian food": discover Indian recipe sites, food communities, regional sources
- For "Bollywood": discover entertainment news, movie sites, entertainment communities
- Let your knowledge guide source selection based on the interests provided

Execute tools in order: fetch → deduplicate → embed → store.`;
  }
}
