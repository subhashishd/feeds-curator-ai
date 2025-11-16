/**
 * Base Agent Class
 * Provides common functionality for all specialized agents
 */

import Anthropic from '@anthropic-ai/sdk';
import { config } from '@/lib/config';
import { logger } from '@/lib/logger';
import type { Agent, AgentTask, AgentResult, BaseAgent } from './types';

// Use Claude model from config
export const CLAUDE_MODEL = config.CLAUDE_MODEL;

export abstract class AbstractAgent<TInput = any, TOutput = any>
  implements Agent<TInput, TOutput>
{
  public readonly name: string;
  public readonly role: string;
  public readonly capabilities: string[];
  public readonly model: string = CLAUDE_MODEL;

  protected anthropic: Anthropic;

  constructor(config: BaseAgent & { CLAUDE_API_KEY?: string }) {
    this.name = config.name;
    this.role = config.role;
    this.capabilities = config.capabilities;
    
    this.anthropic = new Anthropic({
      apiKey: config.CLAUDE_API_KEY,
    });

    logger.info({
      msg: 'Agent initialized',
      agent: this.name,
      role: this.role,
      model: this.model,
    });
  }

  /**
   * Execute the agent's task
   * Must be implemented by each specialized agent
   */
  abstract execute(task: AgentTask): Promise<AgentResult<TOutput>>;

  /**
   * Get MCP tools available to this agent
   * Must be implemented by each specialized agent
   */
  abstract getTools(): Anthropic.Messages.Tool[];

  /**
   * Helper: Call Claude with tool use
   */
  protected async callClaude(
    prompt: string,
    tools?: Anthropic.Messages.Tool[],
    temperature = 0.3
  ): Promise<Anthropic.Messages.Message> {
    const startTime = Date.now();

    try {
      const params: Anthropic.Messages.MessageCreateParams = {
        model: this.model,
        max_tokens: 4000,
        temperature,
        messages: [{ role: 'user', content: prompt }],
      };

      if (tools && tools.length > 0) {
        params.tools = tools;
      }

      const response = await this.anthropic.messages.create(params);

      const latency = Date.now() - startTime;

      logger.info({
        msg: 'Claude API call',
        agent: this.name,
        model: this.model,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        latency,
      });

      return response;
    } catch (error) {
      logger.error({
        msg: 'Claude API error',
        agent: this.name,
        error,
      });
      throw error;
    }
  }

  /**
   * Helper: Extract text from Claude response
   */
  protected extractText(response: Anthropic.Messages.Message): string {
    const textBlock = response.content.find((block) => block.type === 'text');
    return textBlock && textBlock.type === 'text' ? textBlock.text : '';
  }

  /**
   * Helper: Extract tool use from Claude response
   */
  protected extractToolUse(
    response: Anthropic.Messages.Message
  ): Anthropic.Messages.ToolUseBlock | null {
    const toolBlock = response.content.find((block) => block.type === 'tool_use');
    return toolBlock && toolBlock.type === 'tool_use' ? toolBlock : null;
  }
}
