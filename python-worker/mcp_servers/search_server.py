"""
Search MCP Server

Implements tools for discovering article URLs:
- web_search: Find articles via web search
- rss_discovery: Find RSS feeds
- site_crawl: Crawl news sites for articles
"""

import httpx
import logging
import os
from typing import Dict, Any, List
from .base_server import MCPServer


logger = logging.getLogger(__name__)


class SearchMCPServer(MCPServer):
    """MCP Server for article discovery"""

    def __init__(self):
        # Read skills documentation
        with open("skills/search_skills.md", "r") as f:
            skills_doc = f.read()

        super().__init__("SearchServer", skills_doc)

    def _setup_tools(self):
        """Register search tools"""

        self.register_tool(
            name="web_search",
            description="Search web for articles matching query",
            input_schema={
                "query": {"type": "string", "description": "Search query"},
                "limit": {"type": "integer", "description": "Max results (default 10)"},
            },
            handler=self.web_search,
        )

        self.register_tool(
            name="rss_discovery",
            description="Discover RSS feeds for domains",
            input_schema={
                "domain": {"type": "string", "description": "Website domain"},
                "keywords": {"type": "array", "description": "Topic keywords"},
                "limit": {"type": "integer", "description": "Max feeds to find"},
            },
            handler=self.rss_discovery,
        )

        self.register_tool(
            name="site_crawl",
            description="Crawl news site for article URLs",
            input_schema={
                "domain": {"type": "string", "description": "Website domain"},
                "category": {"type": "string", "description": "Article category"},
                "limit": {"type": "integer", "description": "Max URLs to find"},
            },
            handler=self.site_crawl,
        )

    async def web_search(self, query: str, limit: int = 10) -> List[Dict[str, Any]]:
        """
        Search web for articles using DuckDuckGo (free, no API key needed)

        Args:
            query: Search query
            limit: Maximum results

        Returns:
            List of {url, title, snippet, source}
        """
        try:
            # Use DuckDuckGo HTML search (free)
            params = {
                "q": query,
                "kl": "us-en",  # Region
                "df": "w",  # Past week for fresher results
            }
            
            headers = {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }

            async with httpx.AsyncClient() as client:
                response = await client.get(
                    "https://html.duckduckgo.com/html/",
                    params=params,
                    headers=headers,
                    timeout=15,
                    follow_redirects=True,
                )
                
                if response.status_code != 200:
                    logger.error(f"DuckDuckGo returned status {response.status_code}")
                    return []
                
                # Parse HTML results
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(response.text, "html.parser")
                
                results = []
                for result_div in soup.select(".result")[:limit]:
                    title_link = result_div.select_one(".result__a")
                    snippet_div = result_div.select_one(".result__snippet")
                    
                    if title_link and title_link.get("href"):
                        url = title_link["href"]
                        
                        # DuckDuckGo uses redirect URLs - extract actual URL
                        if "//duckduckgo.com/l/" in url and "uddg=" in url:
                            from urllib.parse import unquote, parse_qs, urlparse
                            # Extract uddg parameter
                            parsed = urlparse(url)
                            params = parse_qs(parsed.query)
                            actual_url = params.get("uddg", [url])[0]
                            url = unquote(actual_url)
                        
                        # Ensure URL has protocol
                        if url.startswith("/"):
                            url = f"https:{url}"
                        elif not url.startswith(("http://", "https://")):
                            url = f"https://{url}"
                        
                        results.append({
                            "url": url,
                            "title": title_link.get_text(strip=True),
                            "snippet": snippet_div.get_text(strip=True) if snippet_div else "",
                            "source": "duckduckgo",
                            "source_type": "web_search",
                        })
                
                logger.info(f"Web search found {len(results)} results for: {query}")
                return results

        except Exception as e:
            logger.error(f"Web search failed: {str(e)}")
            return []
        
        # SerpAPI COMMENTED OUT - quota exceeded (188/250 used)
        # Keeping code for reference if needed later
        # try:
        #     api_key = os.getenv("SERPAPI_API_KEY")
        #     if not api_key:
        #         return []
        #     params = {
        #         "q": query,
        #         "api_key": api_key,
        #         "num": limit,
        #         "type": "news",
        #     }
        #     async with httpx.AsyncClient() as client:
        #         response = await client.get(
        #             "https://serpapi.com/search",
        #             params=params,
        #             timeout=30,
        #         )
        #         response.raise_for_status()
        #         data = response.json()
        #     results = []
        #     for result in data.get("news_results", [])[:limit]:
        #         results.append({
        #             "url": result.get("link"),
        #             "title": result.get("title"),
        #             "snippet": result.get("snippet"),
        #             "source": result.get("source"),
        #             "source_type": "web_search",
        #         })
        #     return results
        # except Exception as e:
        #     logger.error(f"SerpAPI failed: {str(e)}")
        #     return []

    async def rss_discovery(
        self, domain: str, keywords: List[str], limit: int = 5
    ) -> List[Dict[str, Any]]:
        """
        Discover RSS feeds for a domain

        Args:
            domain: Website domain (e.g., techcrunch.com)
            keywords: Topic filters
            limit: Maximum feeds to return

        Returns:
            List of {feed_url, feed_title, is_valid}
        """
        try:
            # Common RSS endpoints to try
            rss_endpoints = [
                f"https://{domain}/feed",
                f"https://{domain}/feeds",
                f"https://{domain}/rss",
                f"https://{domain}/rss.xml",
                f"https://{domain}/feed.xml",
                f"https://{domain}/index.xml",
                f"https://www.{domain}/feed",
                f"https://www.{domain}/rss.xml",
            ]

            results = []
            async with httpx.AsyncClient() as client:
                for endpoint in rss_endpoints[:limit]:
                    try:
                        response = await client.get(endpoint, timeout=5)
                        if response.status_code == 200 and "<?xml" in response.text:
                            results.append({
                                "feed_url": endpoint,
                                "feed_title": domain,
                                "is_valid": True,
                                "source_type": "rss",
                            })
                            if len(results) >= limit:
                                break
                    except Exception:
                        continue

            logger.info(f"RSS discovery found {len(results)} feeds for: {domain}")
            return results

        except Exception as e:
            logger.error(f"RSS discovery failed: {str(e)}")
            return []

    async def site_crawl(
        self, domain: str, category: str, limit: int = 10
    ) -> List[Dict[str, Any]]:
        """
        Crawl news site for article URLs

        Args:
            domain: Website domain
            category: Article category
            limit: Maximum URLs to find

        Returns:
            List of {url, title, category}
        """
        try:
            # In production, use Playwright for real crawling
            # For now, return empty - will be implemented with Playwright
            logger.warning(f"Site crawl not yet implemented for: {domain}")
            return []

        except Exception as e:
            logger.error(f"Site crawl failed: {str(e)}")
            return []
