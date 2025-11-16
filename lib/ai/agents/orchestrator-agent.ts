/**
 * Orchestrator Agent
 * Routes queries and coordinates specialized agents
 */

import type Anthropic from '@anthropic-ai/sdk';
import { AbstractAgent } from './base-agent';
import { logger } from '@/lib/logger';
import type { AgentTask, AgentResult, RoutingDecision } from './types';

export class OrchestratorAgent extends AbstractAgent {
  constructor(apiKey?: string) {
    super({
      name: 'OrchestratorAgent',
      role: 'Query Router & Coordinator',
      capabilities: [
        'intent_analysis',
        'agent_routing',
        'context_management',
        'error_handling',
      ],
      model: '',
      CLAUDE_API_KEY: apiKey,
    });
  }

  getTools(): Anthropic.Messages.Tool[] {
    // Orchestrator doesn't use MCP tools, it coordinates other agents
    return [];
  }

  async execute(task: AgentTask): Promise<AgentResult<RoutingDecision>> {
    const startTime = Date.now();

    try {
      const { query, context } = task.input;

      logger.info({
        msg: 'OrchestratorAgent analyzing query',
        query,
      });

      // Analyze query intent and determine agent sequence
      const routing = await this.analyzeQueryIntent(query, context);

      logger.info({
        msg: 'Orchestrator routing decision',
        sequence: routing.agentSequence,
        parallelizable: routing.parallelizable,
        reasoning: routing.reasoning,
        latency: Date.now() - startTime,
      });

      return {
        success: true,
        data: routing,
        latency: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({
        msg: 'OrchestratorAgent error',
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
   * Analyze query and determine which agents to use
   */
  private async analyzeQueryIntent(
    query: string,
    context: any
  ): Promise<RoutingDecision> {
    const prompt = `You are a query routing specialist. Analyze this user query and determine which agents should handle it.

User Query: "${query}"
User Context: ${context?.userId ? 'Logged in' : 'Anonymous'}, Interests: ${context?.interests?.join(', ') || 'None'}

Available Agents:
1. SearchAgent - Finds relevant articles using semantic search
2. PersonalizationAgent - Fetches user preferences and interaction history
3. CurationAgent - Ranks articles by quality and relevance
4. SummaryAgent - Formats results into feed layout

For this query, which agents are needed and in what order?

Respond with:
- Agent sequence (array of agent types)
- Whether any agents can run in parallel
- Brief reasoning

Example response format:
{
  "agentSequence": ["search", "personalize", "curate", "summarize"],
  "parallelizable": false,
  "reasoning": "Need to search first, then personalize and curate based on results"
}`;

    try {
      const response = await this.callClaude(prompt, [], 0.2);
      const text = this.extractText(response);

      // Parse Claude's response
      const routing = this.parseRoutingDecision(text, context);
      return routing;
    } catch (error) {
      logger.warn({
        msg: 'Failed to analyze query intent, using default routing',
        error,
      });

      // Default routing: all agents in sequence
      return {
        agentSequence: ['search', 'curate', 'summarize'],
        parallelizable: false,
        reasoning: 'Default routing due to analysis error',
      };
    }
  }

  /**
   * Parse Claude's routing decision
   */
  private parseRoutingDecision(
    response: string,
    context: any
  ): RoutingDecision {
    try {
      // Try to extract JSON from response
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          agentSequence: parsed.agentSequence || ['search', 'curate', 'summarize'],
          parallelizable: parsed.parallelizable || false,
          reasoning: parsed.reasoning || 'Parsed from Claude response',
        };
      }
    } catch (error) {
      logger.warn({
        msg: 'Failed to parse routing decision',
        error,
      });
    }

    // Fallback: smart default based on context
    const hasUser = !!(context?.userId || context?.sessionId);
    
    return {
      agentSequence: hasUser
        ? ['personalize', 'search', 'curate', 'summarize']
        : ['search', 'curate', 'summarize'],
      parallelizable: false,
      reasoning: 'Fallback routing based on user context',
    };
  }
}
