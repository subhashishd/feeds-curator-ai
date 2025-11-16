"""
Base MCP Server Class

Provides common functionality for all MCP servers:
- Tool registration
- Tool schema generation
- Tool call handling
- Error handling
"""

from abc import ABC, abstractmethod
from typing import Any, Callable, Dict, List, Optional
import json
import logging


logger = logging.getLogger(__name__)


class Tool:
    """Represents a single MCP tool"""

    def __init__(
        self,
        name: str,
        description: str,
        input_schema: Dict[str, Any],
        handler: Callable,
    ):
        self.name = name
        self.description = description
        self.input_schema = input_schema
        self.handler = handler

    def to_claude_format(self) -> Dict[str, Any]:
        """Convert tool to Claude API format"""
        return {
            "name": self.name,
            "description": self.description,
            "input_schema": {
                "type": "object",
                "properties": self.input_schema,
                "required": list(self.input_schema.keys()),
            },
        }

    async def execute(self, **kwargs) -> Dict[str, Any]:
        """Execute the tool with given arguments"""
        try:
            result = await self.handler(**kwargs)
            return {"success": True, "data": result}
        except Exception as e:
            logger.error(f"Tool {self.name} failed: {str(e)}")
            return {"success": False, "error": str(e)}


class MCPServer(ABC):
    """Base class for all MCP servers"""

    def __init__(self, name: str, skills_doc: str):
        self.name = name
        self.skills_doc = skills_doc
        self.tools: Dict[str, Tool] = {}
        self._setup_tools()

    @abstractmethod
    def _setup_tools(self):
        """Register all tools for this server"""
        pass

    def register_tool(
        self,
        name: str,
        description: str,
        input_schema: Dict[str, Any],
        handler: Callable,
    ):
        """Register a new tool"""
        tool = Tool(name, description, input_schema, handler)
        self.tools[name] = tool
        logger.info(f"Registered tool: {name} ({self.name})")

    def get_tools(self) -> List[Dict[str, Any]]:
        """Get all tools in Claude API format"""
        return [tool.to_claude_format() for tool in self.tools.values()]

    def get_tools_for_claude(self) -> List[Dict[str, Any]]:
        """Alias for get_tools() for agent compatibility"""
        return self.get_tools()

    def get_tool_names(self) -> List[str]:
        """Get list of available tool names"""
        return list(self.tools.keys())

    async def handle_tool_call(self, tool_name: str, tool_input: Dict[str, Any]) -> Dict[str, Any]:
        """Handle a tool call from Claude"""
        if tool_name not in self.tools:
            return {
                "success": False,
                "error": f"Tool '{tool_name}' not found. Available: {self.get_tool_names()}",
            }

        tool = self.tools[tool_name]
        logger.info(f"Executing tool: {tool_name} with input: {tool_input}")

        result = await tool.execute(**tool_input)
        logger.info(f"Tool result: {tool_name} -> {result}")

        return result

    async def execute_tool(self, tool_name: str, tool_input: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """Execute a tool if it exists in this server, otherwise return None"""
        if tool_name not in self.tools:
            return None

        return await self.handle_tool_call(tool_name, tool_input)

    def get_skills_doc(self) -> str:
        """Get the skills documentation for this server"""
        return self.skills_doc

    def __repr__(self) -> str:
        return f"{self.__class__.__name__}(tools={self.get_tool_names()})"
