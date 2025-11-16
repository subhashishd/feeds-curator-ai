"""
Search Agent

Discovers article URLs across multiple sources:
- Web search via SerpAPI
- RSS feed discovery
- Site crawling
"""

import logging
from typing import Dict, Any, List
from .base_agent import BaseAgent


logger = logging.getLogger(__name__)


class SearchAgent(BaseAgent):
    """Search agent that discovers URLs for relevant articles"""

    def __init__(self, mcp_servers: List[Any]):
        """
        Initialize search agent

        Args:
            mcp_servers: List of MCP servers (SearchMCPServer)
        """
        super().__init__(
            name="SearchAgent",
            skills_file="skills/search_skills.md",
            mcp_servers=mcp_servers,
        )

    async def search_for_articles(
        self,
        interests: List[str],
        job_id: str,
    ) -> Dict[str, Any]:
        """
        Search for articles matching user interests

        Args:
            interests: List of interest keywords
            job_id: Job identifier for tracking

        Returns:
            {success, discovered_urls, sources}
        """
        context = {
            "job_id": job_id,
        }

        interests_str = ", ".join(interests)
        user_message = f"""
Search for articles about these topics: {interests_str}

Please:
1. Use web search to discover articles
2. Search RSS feeds for relevant content
3. Crawl major tech/business websites
4. Return at least 30 unique URLs

Topics: {interests_str}
"""

        result = await self.run(user_message, context)
        return result
