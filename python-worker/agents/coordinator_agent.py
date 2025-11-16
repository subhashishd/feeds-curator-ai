"""
Coordinator Agent

Orchestrates the feed curation workflow by delegating to specialized agents:
1. Search Agent - find URLs
2. Extraction Agent - scrape content
3. Ranking Agent - score articles
4. Storage Agent - persist to database
"""

import logging
from typing import Dict, Any, List, Optional
from .base_agent import BaseAgent


logger = logging.getLogger(__name__)


class CoordinatorAgent(BaseAgent):
    """Coordinator agent that delegates to specialized agents"""

    def __init__(self, mcp_servers: List[Any]):
        """
        Initialize coordinator agent

        Args:
            mcp_servers: List of MCP servers (all of them, since coordinator calls other agents)
        """
        super().__init__(
            name="CoordinatorAgent",
            skills_file="skills/coordinator_skills.md",
            mcp_servers=mcp_servers,
        )

    async def orchestrate_feed_generation(
        self,
        job_id: str,
        user_id: str,
        interests: List[str],
    ) -> Dict[str, Any]:
        """
        Orchestrate feed generation WITHOUT using Claude for orchestration.
        Only use Claude for final ranking/scoring.

        Args:
            job_id: Unique job identifier
            user_id: User requesting the feed
            interests: List of user interests

        Returns:
            {success, articles_stored, error}
        """
        import asyncio
        
        logger.info(f"Starting feed generation: job={job_id}, interests={interests}")
        
        total_articles = 0
        all_articles = []
        
        # Process each interest
        for interest in interests:
            try:
                logger.info(f"Processing interest: {interest}")
                
                # 1. Web search (no Claude)
                search_server = self._get_server_by_name("SearchServer")
                search_response = await search_server.execute_tool(
                    "web_search",
                    {"query": f"{interest} news latest", "limit": 4}  # Only 4 URLs
                )
                
                # Extract results from response
                if not search_response or not search_response.get("success"):
                    logger.warning(f"Search failed for {interest}")
                    continue
                
                search_results = search_response.get("data", [])
                if not search_results:
                    logger.warning(f"No search results for {interest}")
                    continue
                
                urls = [r.get("url") for r in search_results[:4] if r.get("url")]
                logger.info(f"Found {len(urls)} URLs for {interest}")
                
                # 2. Scrape URLs in PARALLEL (no Claude)
                extraction_server = self._get_server_by_name("ExtractionServer")
                
                scrape_tasks = [
                    extraction_server.execute_tool(
                        "scrape_url",
                        {"url": url, "timeout": 15, "render_js": False}
                    )
                    for url in urls
                ]
                
                scrape_results = await asyncio.gather(*scrape_tasks, return_exceptions=True)
                
                # 3. Prepare articles for storage
                articles = []
                for result in scrape_results:
                    if isinstance(result, Exception):
                        continue
                    # Handle nested response structure
                    data = result.get("data", result) if result.get("success") else None
                    if not data or not data.get("text_content"):
                        continue
                    
                    # Only include if text_length is substantial
                    if data.get("text_length", 0) < 500:
                        continue
                    
                    articles.append({
                        "url": data.get("url"),
                        "title": data.get("title", "No title"),
                        "content": data.get("text_content", "")[:1000],  # First 1000 chars
                        "author": data.get("author"),
                        "published_at": data.get("publish_date"),
                        "category": interest,
                        "source_type": "web_search",
                    })
                
                logger.info(f"Extracted {len(articles)} articles for {interest}")
                
                # 4. Store articles (no Claude)
                if articles:
                    storage_server = self._get_server_by_name("StorageServer")
                    store_result = await storage_server.execute_tool(
                        "store_articles",
                        {
                            "articles": articles,
                            "user_id": user_id,
                            "job_id": job_id,
                        }
                    )
                    
                    if store_result.get("success"):
                        stored = store_result.get("stored_count", 0)
                        total_articles += stored
                        all_articles.extend(articles)
                        logger.info(f"Stored {stored} articles for {interest}")
                
            except Exception as e:
                logger.error(f"Error processing {interest}: {str(e)}")
                continue
        
        logger.info(f"Feed generation complete: {total_articles} articles stored")
        
        return {
            "success": True,
            "articles_stored": total_articles,
            "interests_processed": len(interests),
            "job_id": job_id,
        }
    
    def _get_server_by_name(self, name: str):
        """Get MCP server by name"""
        for server in self.mcp_servers:
            if server.name == name:
                return server
        raise ValueError(f"Server {name} not found")
