"""
Extraction MCP Server

Implements tools for extracting article content:
- scrape_url: Use Playwright to scrape article
- parse_html: Extract content from HTML
- extract_metadata: Get title, author, date
"""

import logging
import re
from typing import Dict, Any, Optional
from datetime import datetime
from bs4 import BeautifulSoup
from playwright.async_api import async_playwright, Browser, BrowserContext
from .base_server import MCPServer


logger = logging.getLogger(__name__)


class ExtractionMCPServer(MCPServer):
    """MCP Server for content extraction"""

    def __init__(self):
        # Read skills documentation
        with open("skills/extraction_skills.md", "r") as f:
            skills_doc = f.read()

        super().__init__("ExtractionServer", skills_doc)
        self.browser: Optional[Browser] = None

    def _setup_tools(self):
        """Register extraction tools"""

        self.register_tool(
            name="scrape_url",
            description="Scrape article from URL using Playwright",
            input_schema={
                "url": {"type": "string", "description": "Article URL"},
                "timeout": {"type": "integer", "description": "Timeout in seconds (default 30)"},
                "render_js": {"type": "boolean", "description": "Wait for JS rendering"},
            },
            handler=self.scrape_url,
        )

        self.register_tool(
            name="parse_html",
            description="Extract article content from HTML",
            input_schema={
                "html": {"type": "string", "description": "Raw HTML"},
                "extract_type": {"type": "string", "description": "full/main/metadata"},
            },
            handler=self.parse_html,
        )

        self.register_tool(
            name="extract_metadata",
            description="Extract title, author, date from content",
            input_schema={
                "url": {"type": "string", "description": "Article URL"},
                "html": {"type": "string", "description": "Raw HTML"},
                "content": {"type": "string", "description": "Extracted content text"},
            },
            handler=self.extract_metadata,
        )

    async def scrape_url(
        self, url: str, timeout: int = 30, render_js: bool = True
    ) -> Dict[str, Any]:
        """
        Scrape article from URL using Playwright

        Args:
            url: Article URL
            timeout: Timeout in seconds
            render_js: Wait for JavaScript rendering

        Returns:
            {html, screenshot_path, status_code, headers, success}
        """
        context = None
        page = None
        try:
            async with async_playwright() as p:
                # Launch browser
                browser = await p.chromium.launch(headless=True)
                context = await browser.new_context(
                    user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                )
                page = await context.new_page()

                # Set timeout
                page.set_default_timeout(timeout * 1000)

                logger.info(f"Scraping URL: {url} (timeout={timeout}s, render_js={render_js})")

                # Navigate to URL
                response = await page.goto(url, wait_until="networkidle" if render_js else "load")

                # Get page content
                html = await page.content()
                status_code = response.status if response else 0

                # Get headers
                headers = response.headers if response else {}

                # IMPORTANT: Truncate HTML to prevent Claude token overflow
                # Parse HTML immediately to extract clean text instead of raw HTML
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(html, "html.parser")
                
                # Remove script, style, nav, footer
                for tag in soup(["script", "style", "nav", "footer", "aside"]):
                    tag.decompose()
                
                # Get clean text content (preserves line breaks)
                clean_text = soup.get_text(separator="\n", strip=True)
                
                # Extract metadata NOW (while we have parsed HTML)
                title = ""
                title_tag = soup.find("title") or soup.find("h1") or soup.find("meta", {"property": "og:title"})
                if title_tag:
                    if title_tag.name == "meta":
                        title = title_tag.get("content", "")
                    else:
                        title = title_tag.get_text(strip=True)
                
                # Extract author
                author = None
                author_meta = soup.find("meta", {"name": "author"})
                if author_meta:
                    author = author_meta.get("content")
                
                # Extract publish date
                publish_date = None
                date_meta = soup.find("meta", {"property": "article:published_time"}) or soup.find("time")
                if date_meta:
                    publish_date = date_meta.get("content") or date_meta.get("datetime")
                
                # Truncate to max 50KB of text (roughly 12K tokens)
                max_chars = 50000
                if len(clean_text) > max_chars:
                    clean_text = clean_text[:max_chars] + "\n[... content truncated for size ...]"
                    logger.warning(f"Truncated content for {url}")

                logger.info(f"Scraped {url}: title='{title[:40] if title else 'N/A'}...', text_len={len(clean_text)}")

                # Close browser properly before returning
                await page.close()
                await context.close()
                await browser.close()

                return {
                    "success": True,
                    "html": clean_text,  # Clean text ONLY (no raw HTML to save tokens)
                    "text_content": clean_text,
                    "title": title,  # Pre-extracted metadata
                    "author": author,
                    "publish_date": publish_date,
                    "text_length": len(clean_text),
                    "status_code": status_code,
                    "url": page.url,
                }

        except Exception as e:
            logger.error(f"Scrape failed for {url}: {str(e)}")
            return {
                "success": False,
                "error": str(e),
                "url": url,
            }

    async def parse_html(
        self, html: str, extract_type: str = "full"
    ) -> Dict[str, Any]:
        """
        Extract article content from HTML using BeautifulSoup

        Args:
            html: Raw HTML
            extract_type: Type of extraction (full/main/metadata)

        Returns:
            {title, content, word_count, success}
        """
        try:
            soup = BeautifulSoup(html, "html.parser")

            # Remove script and style elements
            for script in soup(["script", "style", "nav", "footer"]):
                script.decompose()

            # Find article content
            article_text = ""

            # Try to find main article element
            main_content = soup.find(
                ["article", "main", ["div", {"class": re.compile(r"(content|article|post)", re.I)}]]
            )

            if main_content:
                article_text = main_content.get_text(separator="\n", strip=True)
            else:
                # Fallback: get all body text
                body = soup.find("body")
                if body:
                    article_text = body.get_text(separator="\n", strip=True)

            # Clean up whitespace
            lines = [line.strip() for line in article_text.split("\n") if line.strip()]
            content = "\n".join(lines)

            # Get title
            title = ""
            title_tag = soup.find("h1") or soup.find("title")
            if title_tag:
                title = title_tag.get_text(strip=True)

            word_count = len(content.split())

            logger.info(f"Parsed HTML: title_len={len(title)}, content_len={len(content)}, words={word_count}")

            return {
                "success": True,
                "title": title,
                "content": content,
                "word_count": word_count,
                "extraction_type": extract_type,
            }

        except Exception as e:
            logger.error(f"Parse HTML failed: {str(e)}")
            return {
                "success": False,
                "error": str(e),
            }

    async def extract_metadata(
        self, url: str, html: str, content: str
    ) -> Dict[str, Any]:
        """
        Extract structured metadata from content

        Args:
            url: Article URL
            html: Raw HTML
            content: Extracted content text

        Returns:
            {title, author, publish_date, canonical_url, image_url, success}
        """
        try:
            soup = BeautifulSoup(html, "html.parser")
            metadata = {
                "success": True,
                "canonical_url": url,
            }

            # Extract title
            title = None
            # Try JSON-LD first
            json_ld = soup.find("script", {"type": "application/ld+json"})
            if json_ld:
                try:
                    import json
                    data = json.loads(json_ld.string)
                    title = data.get("headline")
                except:
                    pass

            # Fallback to meta og:title
            if not title:
                og_title = soup.find("meta", {"property": "og:title"})
                if og_title:
                    title = og_title.get("content")

            # Fallback to title tag
            if not title:
                title_tag = soup.find("title")
                if title_tag:
                    title = title_tag.get_text()

            metadata["title"] = title or ""

            # Extract author
            author = None
            author_meta = soup.find("meta", {"name": "author"})
            if author_meta:
                author = author_meta.get("content")

            # Try to find author in content
            if not author and content:
                author_match = re.search(r"(?:by|written by)\s+([A-Za-z\s]+)", content[:500], re.I)
                if author_match:
                    author = author_match.group(1).strip()

            metadata["author"] = author

            # Extract publish date
            publish_date = None
            date_meta = soup.find("meta", {"property": "article:published_time"})
            if date_meta:
                publish_date = date_meta.get("content")

            # Fallback to modified date
            if not publish_date:
                date_meta = soup.find("meta", {"property": "article:modified_time"})
                if date_meta:
                    publish_date = date_meta.get("content")

            # Try time tag
            if not publish_date:
                time_tag = soup.find("time")
                if time_tag:
                    publish_date = time_tag.get("datetime")

            metadata["publish_date"] = publish_date

            # Extract image URL
            image_url = None
            og_image = soup.find("meta", {"property": "og:image"})
            if og_image:
                image_url = og_image.get("content")

            # Fallback to first img tag
            if not image_url:
                img_tag = soup.find("img")
                if img_tag:
                    image_url = img_tag.get("src")

            metadata["image_url"] = image_url

            logger.info(f"Extracted metadata: title={bool(title)}, author={bool(author)}, date={bool(publish_date)}")

            return metadata

        except Exception as e:
            logger.error(f"Extract metadata failed: {str(e)}")
            return {
                "success": False,
                "error": str(e),
                "canonical_url": url,
            }
