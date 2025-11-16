"""
Storage Agent

Persists ranked articles to database:
- Generate vector embeddings via Jina AI
- Store articles in PostgreSQL
- Create vector search indices via pgvector
"""

import logging
from typing import Dict, Any, List
from .base_agent import BaseAgent


logger = logging.getLogger(__name__)


class StorageAgent(BaseAgent):
    """Storage agent that persists articles to database"""

    def __init__(self, mcp_servers: List[Any]):
        """
        Initialize storage agent

        Args:
            mcp_servers: List of MCP servers (StorageMCPServer)
        """
        super().__init__(
            name="StorageAgent",
            skills_file="skills/storage_skills.md",
            mcp_servers=mcp_servers,
        )

    async def store_articles(
        self,
        articles: List[Dict[str, Any]],
        user_id: str,
        job_id: str,
    ) -> Dict[str, Any]:
        """
        Store ranked articles to database

        Args:
            articles: List of ranked articles to store
            user_id: User ID for tracking
            job_id: Job identifier for tracking

        Returns:
            {success, stored_count, article_ids}
        """
        context = {
            "job_id": job_id,
            "user_id": user_id,
        }

        articles_count = len(articles)
        user_message = f"""
Store {articles_count} ranked articles to database for user {user_id}.

Please:
1. Generate vector embeddings for all articles using Jina AI
2. Store articles in PostgreSQL with embeddings
3. Create vector search indices for similarity queries
4. Return stored article IDs

Articles to store: {articles_count}
User ID: {user_id}
Job ID: {job_id}

Process in batches of 10 articles to avoid timeouts.
Skip any articles that fail during storage.
"""

        result = await self.run(user_message, context)
        return result
