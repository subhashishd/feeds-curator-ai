"""
Ranking Agent

Evaluates and scores extracted articles:
- Relevance scoring based on user interests
- Quality evaluation (content length, author, source authority)
- Similarity detection to avoid duplicates
- Final ranking and filtering
"""

import logging
from typing import Dict, Any, List
from .base_agent import BaseAgent


logger = logging.getLogger(__name__)


class RankingAgent(BaseAgent):
    """Ranking agent that scores and filters articles"""

    def __init__(self, mcp_servers: List[Any]):
        """
        Initialize ranking agent

        Args:
            mcp_servers: List of MCP servers (RankingMCPServer)
        """
        super().__init__(
            name="RankingAgent",
            skills_file="skills/ranking_skills.md",
            mcp_servers=mcp_servers,
        )

    async def rank_articles(
        self,
        articles: List[Dict[str, Any]],
        interests: List[str],
        job_id: str,
    ) -> Dict[str, Any]:
        """
        Rank extracted articles by relevance and quality

        Args:
            articles: List of extracted articles
            interests: User interests for relevance scoring
            job_id: Job identifier for tracking

        Returns:
            {success, ranked_articles, top_articles}
        """
        context = {
            "job_id": job_id,
        }

        interests_str = ", ".join(interests)
        articles_count = len(articles)
        user_message = f"""
Rank {articles_count} articles by relevance and quality.

User interests: {interests_str}

For each article, please:
1. Analyze relevance to user interests (0-1 score)
2. Evaluate content quality (length, title, author, source authority)
3. Calculate similarity to avoid near-duplicates
4. Assign a final rank score

Return:
- Top 20-30 articles sorted by rank score
- Include relevance and quality scores
- Filter out low-quality articles (score < 0.4)
- Remove duplicate/similar articles

Total articles to process: {articles_count}
"""

        result = await self.run(user_message, context)
        return result
