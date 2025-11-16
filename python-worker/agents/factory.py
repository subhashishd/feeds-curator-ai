"""
Agent Factory

Factory for creating and managing agent instances with all necessary MCP servers
"""

import logging
from typing import Dict, Any

try:
    # Try relative imports first (when used as a package)
    from ..mcp_servers import (
        SearchMCPServer,
        ExtractionMCPServer,
        RankingMCPServer,
        StorageMCPServer,
    )
except ImportError:
    # Fall back to absolute imports (when run as a module)
    from mcp_servers import (
        SearchMCPServer,
        ExtractionMCPServer,
        RankingMCPServer,
        StorageMCPServer,
    )

from .coordinator_agent import CoordinatorAgent
from .search_agent import SearchAgent
from .extraction_agent import ExtractionAgent
from .ranking_agent import RankingAgent
from .storage_agent import StorageAgent


logger = logging.getLogger(__name__)


class AgentFactory:
    """Factory for creating agents with their MCP servers"""

    def __init__(self):
        """Initialize MCP servers"""
        self.mcp_servers = {
            "search": SearchMCPServer(),
            "extraction": ExtractionMCPServer(),
            "ranking": RankingMCPServer(),
            "storage": StorageMCPServer(),
        }

        logger.info(f"Initialized {len(self.mcp_servers)} MCP servers")

    def get_coordinator_agent(self) -> CoordinatorAgent:
        """Get coordinator agent with all MCP servers"""
        return CoordinatorAgent(list(self.mcp_servers.values()))

    def get_search_agent(self) -> SearchAgent:
        """Get search agent"""
        return SearchAgent([self.mcp_servers["search"]])

    def get_extraction_agent(self) -> ExtractionAgent:
        """Get extraction agent"""
        return ExtractionAgent([self.mcp_servers["extraction"]])

    def get_ranking_agent(self) -> RankingAgent:
        """Get ranking agent"""
        return RankingAgent([self.mcp_servers["ranking"]])

    def get_storage_agent(self) -> StorageAgent:
        """Get storage agent"""
        return StorageAgent([self.mcp_servers["storage"]])

    def get_all_agents(self) -> Dict[str, Any]:
        """Get all agents"""
        return {
            "coordinator": self.get_coordinator_agent(),
            "search": self.get_search_agent(),
            "extraction": self.get_extraction_agent(),
            "ranking": self.get_ranking_agent(),
            "storage": self.get_storage_agent(),
        }

    def get_mcp_server(self, name: str):
        """Get a specific MCP server by name"""
        return self.mcp_servers.get(name)
