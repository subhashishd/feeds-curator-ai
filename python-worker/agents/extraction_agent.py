"""
Extraction Agent

Extracts article content from URLs using Playwright:
- Browser rendering with JavaScript support
- HTML parsing and content extraction
- Metadata extraction (title, author, date, image)
"""

import logging
from typing import Dict, Any, List
from .base_agent import BaseAgent


logger = logging.getLogger(__name__)


class ExtractionAgent(BaseAgent):
    """Extraction agent that scrapes article content"""

    def __init__(self, mcp_servers: List[Any]):
        """
        Initialize extraction agent

        Args:
            mcp_servers: List of MCP servers (ExtractionMCPServer)
        """
        super().__init__(
            name="ExtractionAgent",
            skills_file="skills/extraction_skills.md",
            mcp_servers=mcp_servers,
        )

    async def extract_articles(
        self,
        urls: List[str],
        job_id: str,
    ) -> Dict[str, Any]:
        """
        Extract content from discovered URLs

        Args:
            urls: List of article URLs to scrape
            job_id: Job identifier for tracking

        Returns:
            {success, extracted_articles, failed_urls}
        """
        context = {
            "job_id": job_id,
        }

        urls_text = "\n".join(urls)
        user_message = f"""
Extract content from these article URLs:

{urls_text}

For each URL, please:
1. Load the page with browser rendering
2. Extract title, content, author, and publish date
3. Parse metadata (images, categories)
4. Return structured article data

Batch process in groups of 5-10 URLs.
Skip URLs that can't be accessed or extracted.
"""

        result = await self.run(user_message, context)
        return result
