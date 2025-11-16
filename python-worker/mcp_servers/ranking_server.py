"""
Ranking MCP Server

Implements tools for evaluating and ranking articles:
- analyze_relevance: Score relevance to interests
- score_quality: Evaluate content quality
- compute_similarity: Calculate semantic similarity
"""

import logging
import re
from typing import Dict, Any, List
from .base_server import MCPServer


logger = logging.getLogger(__name__)


class RankingMCPServer(MCPServer):
    """MCP Server for article ranking and evaluation"""

    def __init__(self):
        with open("skills/ranking_skills.md", "r") as f:
            skills_doc = f.read()

        super().__init__("RankingServer", skills_doc)

    def _setup_tools(self):
        """Register ranking tools"""

        self.register_tool(
            name="analyze_relevance",
            description="Analyze relevance of article to interests",
            input_schema={
                "article_title": {"type": "string"},
                "article_content": {"type": "string"},
                "interests": {"type": "array", "items": {"type": "string"}},
            },
            handler=self.analyze_relevance,
        )

        self.register_tool(
            name="score_quality",
            description="Score overall quality of article",
            input_schema={
                "title": {"type": "string"},
                "content": {"type": "string"},
                "source": {"type": "string"},
                "author": {"type": "string"},
            },
            handler=self.score_quality,
        )

        self.register_tool(
            name="compute_similarity",
            description="Compute semantic similarity between article and interests",
            input_schema={
                "article_text": {"type": "string"},
                "interests": {"type": "array", "items": {"type": "string"}},
            },
            handler=self.compute_similarity,
        )

    async def analyze_relevance(
        self, article_title: str, article_content: str, interests: List[str]
    ) -> Dict[str, Any]:
        """
        Analyze relevance of article to user interests

        Args:
            article_title: Article title
            article_content: Article content
            interests: List of user interests

        Returns:
            {relevance_score, matched_interests, explanation}
        """
        try:
            combined_text = f"{article_title} {article_content}".lower()
            matched_interests = []
            total_matches = 0

            for interest in interests:
                interest_lower = interest.lower()
                # Count keyword matches (full word matches)
                pattern = r"\b" + re.escape(interest_lower) + r"\b"
                matches = len(re.findall(pattern, combined_text))
                total_matches += matches
                if matches > 0:
                    matched_interests.append(interest)

            # Calculate relevance score
            # More matched interests = higher relevance
            # More frequent matches = higher relevance
            base_score = len(matched_interests) / max(len(interests), 1) * 0.5
            frequency_bonus = min(total_matches / 20, 0.5)  # Cap bonus at 0.5
            relevance_score = min(base_score + frequency_bonus, 1.0)

            explanation = f"Matched {len(matched_interests)} of {len(interests)} interests: {', '.join(matched_interests)}"

            logger.info(f"Relevance analysis: score={relevance_score}, matched={len(matched_interests)}")

            return {
                "success": True,
                "relevance_score": relevance_score,
                "matched_interests": matched_interests,
                "explanation": explanation,
                "total_matches": total_matches,
            }

        except Exception as e:
            logger.error(f"Analyze relevance failed: {str(e)}")
            return {"success": False, "error": str(e)}

    async def score_quality(
        self, title: str, content: str, source: str = "", author: str = ""
    ) -> Dict[str, Any]:
        """
        Score overall quality of article

        Args:
            title: Article title
            content: Article content
            source: Publication source
            author: Article author

        Returns:
            {quality_score, indicators}
        """
        try:
            quality_score = 0.5  # Base score

            # Content length bonus (200+ words = good)
            word_count = len(content.split())
            if word_count >= 1000:
                quality_score += 0.3
            elif word_count >= 500:
                quality_score += 0.2
            elif word_count >= 200:
                quality_score += 0.1

            # Title quality (5-15 words is good)
            title_length = len(title.split())
            if 5 <= title_length <= 15:
                quality_score += 0.1

            # Author presence bonus
            if author and author.strip():
                quality_score += 0.1

            # Source authority bonus (known sources get boost)
            authoritative_sources = [
                "techcrunch", "medium", "bbc", "reuters", "forbes",
                "wired", "theverge", "hackernews", "producthunt"
            ]
            if any(s in source.lower() for s in authoritative_sources if source):
                quality_score += 0.1

            # Readability check (presence of formatting)
            has_good_structure = len(re.findall(r"\n", content)) > 3

            quality_score = min(quality_score, 1.0)

            indicators = {
                "word_count": word_count,
                "title_quality": "good" if 5 <= title_length <= 15 else "fair",
                "has_author": bool(author),
                "authoritative_source": any(
                    s in source.lower() for s in authoritative_sources if source
                ),
                "has_structure": has_good_structure,
            }

            logger.info(f"Quality score: {quality_score}, indicators={indicators}")

            return {
                "success": True,
                "quality_score": quality_score,
                "indicators": indicators,
            }

        except Exception as e:
            logger.error(f"Score quality failed: {str(e)}")
            return {"success": False, "error": str(e)}

    async def compute_similarity(
        self, article_text: str, interests: List[str]
    ) -> Dict[str, Any]:
        """
        Compute semantic similarity between article and interests

        Note: This is a simplified implementation using TF-IDF-like approach.
        In production, would use embeddings from Jina API.

        Args:
            article_text: Combined article text
            interests: List of user interests

        Returns:
            {similarity_score}
        """
        try:
            # Simplified TF-IDF-like scoring
            article_lower = article_text.lower()
            article_words = set(article_lower.split())

            total_similarity = 0

            for interest in interests:
                interest_words = set(interest.lower().split())
                # Jaccard similarity
                intersection = len(article_words & interest_words)
                union = len(article_words | interest_words)
                similarity = intersection / union if union > 0 else 0
                total_similarity += similarity

            avg_similarity = total_similarity / max(len(interests), 1)

            # In production, replace with actual embedding similarity
            # from Jina API for better semantic understanding

            logger.info(f"Similarity score: {avg_similarity}")

            return {
                "success": True,
                "similarity_score": min(avg_similarity, 1.0),
                "note": "Using simplified TF-IDF. Use embeddings for better results.",
            }

        except Exception as e:
            logger.error(f"Compute similarity failed: {str(e)}")
            return {"success": False, "error": str(e)}
