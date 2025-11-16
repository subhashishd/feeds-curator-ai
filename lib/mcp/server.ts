/**
 * MCP Server
 * Orchestrates all MCP tools for the feeds curator
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { logger } from '@/lib/logger';
import { searchArticles } from './tools/search';
import { getArticleMetadata } from './tools/metadata';
import { getUserPreferences } from './tools/preferences';
import { rankArticles } from './tools/ranking';

// Tool definitions
const TOOLS = [
  {
    name: 'search_articles',
    description:
      'Semantic search for articles using embeddings. Returns relevant articles based on query and user preferences.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Search query',
        },
        userId: {
          type: 'string',
          description: 'Optional user ID for personalization',
        },
        sessionId: {
          type: 'string',
          description: 'Optional session ID for anonymous users',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of results (default: 20)',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: 'Filter by categories',
        },
        sources: {
          type: 'array',
          items: { type: 'string' },
          description: 'Filter by sources',
        },
        dateFrom: {
          type: 'string',
          description: 'Filter articles from this date (ISO 8601)',
        },
        dateTo: {
          type: 'string',
          description: 'Filter articles until this date (ISO 8601)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_article_metadata',
    description:
      'Fetch detailed metadata for specific articles by their IDs',
    inputSchema: {
      type: 'object',
      properties: {
        articleIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of article IDs',
        },
      },
      required: ['articleIds'],
    },
  },
  {
    name: 'get_user_preferences',
    description:
      'Fetch user preferences, interests, and recent interaction history',
    inputSchema: {
      type: 'object',
      properties: {
        userId: {
          type: 'string',
          description: 'User ID',
        },
        sessionId: {
          type: 'string',
          description: 'Session ID for anonymous users',
        },
      },
    },
  },
  {
    name: 'rank_articles',
    description:
      'AI-powered ranking of articles based on relevance, quality, and user preferences',
    inputSchema: {
      type: 'object',
      properties: {
        articleIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of article IDs to rank',
        },
        userId: {
          type: 'string',
          description: 'Optional user ID for personalized ranking',
        },
        sessionId: {
          type: 'string',
          description: 'Optional session ID for anonymous users',
        },
        context: {
          type: 'string',
          description: 'Additional context for ranking',
        },
      },
      required: ['articleIds'],
    },
  },
];

/**
 * Create and configure MCP server
 */
export function createMCPServer() {
  const server = new Server(
    {
      name: 'feeds-curator-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // Register tool list handler
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    logger.debug({ msg: 'MCP: Listing tools' });
    return { tools: TOOLS };
  });

  // Register tool call handler
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    logger.info({
      msg: 'MCP: Tool called',
      tool: name,
      args,
    });

    try {
      switch (name) {
        case 'search_articles': {
          const result = await searchArticles(args as any);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'get_article_metadata': {
          const result = await getArticleMetadata(args as any);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'get_user_preferences': {
          const result = await getUserPreferences(args as any);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        case 'rank_articles': {
          const result = await rankArticles(args as any);
          return {
            content: [
              {
                type: 'text',
                text: JSON.stringify(result, null, 2),
              },
            ],
          };
        }

        default:
          throw new Error(`Unknown tool: ${name}`);
      }
    } catch (error) {
      logger.error({
        msg: 'MCP: Tool execution error',
        tool: name,
        error,
      });

      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              success: false,
              error: error instanceof Error ? error.message : 'Unknown error',
            }),
          },
        ],
        isError: true,
      };
    }
  });

  return server;
}

/**
 * Start MCP server (for standalone mode)
 */
export async function startMCPServer() {
  const server = createMCPServer();
  const transport = new StdioServerTransport();

  logger.info({ msg: 'Starting MCP server' });

  await server.connect(transport);

  logger.info({ msg: 'MCP server started and ready' });
}
