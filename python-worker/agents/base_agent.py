"""
Base Agent Class

Implements the agentic loop pattern with Claude API:
1. Load skills from markdown
2. Call Claude with tool definitions
3. Process tool calls via MCP servers
4. Return results to Claude
5. Continue until agent says it's done
"""

import logging
from typing import Dict, Any, List, Optional
from anthropic import Anthropic
import json


logger = logging.getLogger(__name__)


class BaseAgent:
    """Base agent class with Claude agentic loop"""

    def __init__(self, name: str, skills_file: str, mcp_servers: List[Any]):
        """
        Initialize agent

        Args:
            name: Agent name (e.g., 'SearchAgent')
            skills_file: Path to skills markdown file
            mcp_servers: List of MCP server instances with tools
        """
        self.name = name
        self.skills_file = skills_file
        self.mcp_servers = mcp_servers
        self.client = Anthropic()

        # Load skills
        with open(skills_file, "r") as f:
            self.skills_doc = f.read()

        # Build tool definitions from MCP servers
        self.tools = self._build_tools()

        logger.info(f"{name} initialized with {len(self.tools)} tools")

    def _build_tools(self) -> List[Dict[str, Any]]:
        """
        Build Claude tool definitions from all MCP servers

        Returns:
            List of tool definitions in Claude API format
        """
        tools = []
        for server in self.mcp_servers:
            server_tools = server.get_tools_for_claude()
            tools.extend(server_tools)
        return tools

    async def run(self, user_message: str, context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """
        Run the agentic loop

        Args:
            user_message: Initial message from user
            context: Additional context (e.g., job_id, user_id)

        Returns:
            Agent response with results
        """
        context = context or {}

        # Build system prompt
        system_prompt = f"""
You are the {self.name} agent.

## Skills & Responsibilities
{self.skills_doc}

## Context
- job_id: {context.get('job_id', 'N/A')}
- user_id: {context.get('user_id', 'N/A')}

Use the available tools to complete your task. When you've finished, respond with a clear summary of what was accomplished.
"""

        # Initialize conversation
        messages = [{"role": "user", "content": user_message}]

        max_iterations = 10
        iteration = 0

        while iteration < max_iterations:
            iteration += 1
            logger.debug(f"{self.name} iteration {iteration}")

            # Call Claude
            response = self.client.messages.create(
                model="claude-sonnet-4-5-20250929",
                max_tokens=4096,
                system=system_prompt,
                tools=self.tools,
                messages=messages,
            )

            logger.debug(f"Claude response: stop_reason={response.stop_reason}, content={len(response.content)} blocks")

            # Check if Claude wants to use a tool
            if response.stop_reason == "tool_use":
                # IMPORTANT: Append the ENTIRE response.content (all blocks including text)
                # to the assistant message. Claude's tool_use blocks must stay with their context.
                messages.append({"role": "assistant", "content": response.content})
                
                # Now process each tool_use block and collect results
                tool_results = []
                for block in response.content:
                    if block.type == "tool_use":
                        # Execute the tool
                        tool_result = await self._execute_tool(
                            block.name,
                            block.input,
                            block.id,
                        )
                        # IMPORTANT: Ensure each tool_use has a corresponding tool_result
                        tool_results.append(tool_result)
                
                # Add ALL tool results in a single user message
                # The key is that EVERY tool_use block from the assistant message
                # must have a corresponding tool_result in the immediately following user message
                if tool_results:
                    messages.append(
                        {
                            "role": "user",
                            "content": tool_results,
                        }
                    )
                else:
                    # Safety: if no tool_results were created, this indicates an error
                    logger.error("tool_use stop_reason but no tool_use blocks found in response")
                    break

            else:
                # Claude is done (stop_reason == "end_turn")
                # Extract final response
                final_text = ""
                for block in response.content:
                    if hasattr(block, "text"):
                        final_text += block.text

                logger.info(f"{self.name} completed in {iteration} iterations")

                return {
                    "success": True,
                    "agent": self.name,
                    "response": final_text,
                    "iterations": iteration,
                }

        logger.error(f"{self.name} exceeded max iterations ({max_iterations})")
        return {
            "success": False,
            "agent": self.name,
            "error": f"Exceeded max iterations ({max_iterations})",
            "iterations": iteration,
        }

    async def _execute_tool(self, tool_name: str, tool_input: Dict[str, Any], tool_use_id: str) -> Dict[str, Any]:
        """
        Execute a tool call via MCP server

        Args:
            tool_name: Name of the tool
            tool_input: Input parameters
            tool_use_id: Claude's tool use ID

        Returns:
            Tool result for Claude
        """
        try:
            logger.debug(f"Executing tool: {tool_name} with input: {tool_input}")

            # Find the MCP server that has this tool
            result = None
            for server in self.mcp_servers:
                if hasattr(server, "execute_tool"):
                    result = await server.execute_tool(tool_name, tool_input)
                    if result is not None:
                        break

            if result is None:
                logger.error(f"Tool {tool_name} not found in any MCP server")
                result = {"success": False, "error": f"Tool {tool_name} not found"}

            # Return in Claude tool result format
            return {
                "type": "tool_result",
                "tool_use_id": tool_use_id,
                "content": json.dumps(result),
            }

        except Exception as e:
            logger.error(f"Tool execution failed: {str(e)}")
            return {
                "type": "tool_result",
                "tool_use_id": tool_use_id,
                "content": json.dumps({"success": False, "error": str(e)}),
                "is_error": True,
            }
