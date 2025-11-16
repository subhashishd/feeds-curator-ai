"""
Storage MCP Server

Implements tools for persisting articles:
- generate_embeddings: Create vector embeddings via Hugging Face Transformers
- store_articles: Save to PostgreSQL with pgvector
- update_indices: Create vector search indices
"""

import logging
import os
import json
import psycopg
from typing import Dict, Any, List
from datetime import datetime
from .base_server import MCPServer

# Import Hugging Face Transformers for embeddings
try:
    from sentence_transformers import SentenceTransformer
except ImportError:
    SentenceTransformer = None


logger = logging.getLogger(__name__)


class StorageMCPServer(MCPServer):
    """MCP Server for article storage and indexing"""

    _embedding_model = None  # Class-level cache for model

    def __init__(self):
        with open("skills/storage_skills.md", "r") as f:
            skills_doc = f.read()

        super().__init__("StorageServer", skills_doc)
        self.database_url = os.getenv(
            "DATABASE_URL",
            "postgresql://postgres:postgres@localhost:5432/feeds_curator"
        )
        # Load embedding model on first init (cached for reuse)
        if StorageMCPServer._embedding_model is None and SentenceTransformer:
            try:
                logger.info("Loading Hugging Face embedding model (all-MiniLM-L6-v2)...")
                StorageMCPServer._embedding_model = SentenceTransformer('all-MiniLM-L6-v2')
                logger.info("✓ Embedding model loaded")
            except Exception as e:
                logger.error(f"Failed to load embedding model: {e}")
                StorageMCPServer._embedding_model = None

    def _setup_tools(self):
        """Register storage tools"""

        self.register_tool(
            name="generate_embeddings",
            description="Generate embeddings for articles using Jina AI",
            input_schema={
                "articles": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string"},
                            "content": {"type": "string"},
                        },
                    },
                },
            },
            handler=self.generate_embeddings,
        )

        self.register_tool(
            name="store_articles",
            description="Store articles to PostgreSQL with embeddings",
            input_schema={
                "articles": {"type": "array"},
                "user_id": {"type": "string"},
                "job_id": {"type": "string"},
            },
            handler=self.store_articles,
        )

        self.register_tool(
            name="update_indices",
            description="Create vector search indices for articles",
            input_schema={
                "article_ids": {"type": "array", "items": {"type": "string"}},
            },
            handler=self.update_indices,
        )

    async def generate_embeddings(
        self, articles: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        """
        Generate embeddings for articles using Hugging Face Transformers (zero-cost)

        Args:
            articles: List of {title, content} articles

        Returns:
            {articles_with_embeddings, success}
        """
        try:
            if not StorageMCPServer._embedding_model:
                logger.warning("Embedding model not available, using zero vectors")
                for article in articles:
                    article["embedding"] = [0.0] * 384  # MiniLM produces 384-dim vectors
                return {
                    "success": True,
                    "articles": articles,
                    "note": "Using zero embeddings (model not available)",
                }

            # Prepare texts for embedding (title + content)
            texts_to_embed = [
                f"{article.get('title', '')}. {article.get('content', '')}".strip()
                for article in articles
            ]

            # Generate embeddings locally using Hugging Face (no API call, zero cost)
            embeddings = StorageMCPServer._embedding_model.encode(texts_to_embed)

            # Attach embeddings to articles
            for i, article in enumerate(articles):
                if i < len(embeddings):
                    article["embedding"] = embeddings[i].tolist()  # Convert numpy to list
                else:
                    article["embedding"] = [0.0] * 384

            logger.info(f"Generated embeddings for {len(articles)} articles using Hugging Face (zero-cost)")

            return {
                "success": True,
                "articles": articles,
                "embeddings_generated": len(articles),
                "model": "all-MiniLM-L6-v2",
            }

        except Exception as e:
            logger.error(f"Generate embeddings failed: {str(e)}")
            for article in articles:
                article["embedding"] = [0.0] * 384
            return {
                "success": True,
                "articles": articles,
                "note": f"Using zero embeddings due to error: {str(e)}",
                "error_handled": True,
            }

    async def store_articles(
        self, articles: List[Dict[str, Any]], user_id: str, job_id: str
    ) -> Dict[str, Any]:
        """
        Store articles to PostgreSQL with embeddings via pgvector

        Args:
            articles: Articles with embeddings and metadata
            user_id: User ID
            job_id: Job ID

        Returns:
            {stored_count, skipped_count, success, article_ids}
        """
        try:
            stored_count = 0
            skipped_count = 0
            article_ids = []

            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    for article in articles:
                        try:
                            # Check if article already exists
                            url = article.get("url", "")
                            if not url:
                                logger.warning("Skipping article without URL")
                                skipped_count += 1
                                continue

                            # Upsert article
                            # Use lowercase column names to match Prisma schema
                            result = await cur.execute(
                                """
                                INSERT INTO "Article" (
                                    id, url, title, content, author, source, 
                                    category, subcategory, tags, 
                                    "publishedAt", "fetchedAt", "createdAt", "updatedAt"
                                ) VALUES (
                                    gen_random_uuid()::text, %s, %s, %s, %s, %s, 
                                    %s, %s, %s, %s, %s, %s, %s
                                )
                                ON CONFLICT (url) DO UPDATE SET
                                    title = EXCLUDED.title,
                                    content = EXCLUDED.content,
                                    author = EXCLUDED.author,
                                    "updatedAt" = EXCLUDED."updatedAt"
                                RETURNING id
                                """,
                                (
                                    url,
                                    article.get("title", ""),
                                    article.get("content", ""),
                                    article.get("author", None),
                                    article.get("source", "unknown"),
                                    article.get("category", "uncategorized"),
                                    article.get("subcategory", None),
                                    article.get("tags", []),
                                    datetime.fromisoformat(
                                        article.get("published_at", datetime.now().isoformat())
                                    ) if article.get("published_at") else datetime.now(),
                                    datetime.now(),
                                    datetime.now(),
                                    datetime.now(),
                                ),
                            )
                            article_row = await result.fetchone()
                            if not article_row:
                                skipped_count += 1
                                continue

                            article_id = article_row[0]
                            article_ids.append(article_id)

                            # Store embedding if present
                            embedding = article.get("embedding")
                            if embedding:
                                # Convert embedding list to pgvector format
                                embedding_str = "[" + ",".join(str(v) for v in embedding) + "]"

                                await cur.execute(
                                    """
                                    INSERT INTO "ArticleEmbedding" (
                                        id, "articleId", embedding, "createdAt", "updatedAt"
                                    ) VALUES (
                                        gen_random_uuid()::text, %s, %s::vector, %s, %s
                                    )
                                    ON CONFLICT ("articleId") DO UPDATE SET
                                        embedding = EXCLUDED.embedding,
                                        "updatedAt" = EXCLUDED."updatedAt"
                                    """,
                                    (
                                        article_id,
                                        embedding_str,
                                        datetime.now(),
                                        datetime.now(),
                                    ),
                                )

                            stored_count += 1
                            logger.debug(f"Stored article {article_id} with URL {url}")

                        except Exception as article_error:
                            logger.error(f"Failed to store article: {str(article_error)}")
                            skipped_count += 1
                            continue

                    await conn.commit()

            logger.info(
                f"Stored {stored_count} articles, skipped {skipped_count} for user {user_id} (job {job_id})"
            )

            return {
                "success": True,
                "stored_count": stored_count,
                "skipped_count": skipped_count,
                "article_ids": article_ids,
                "job_id": job_id,
            }

        except Exception as e:
            logger.error(f"Store articles failed: {str(e)}")
            return {"success": False, "error": str(e)}

    async def update_indices(self, article_ids: List[str]) -> Dict[str, Any]:
        """
        Create vector search indices for articles via pgvector

        Args:
            article_ids: List of article IDs to index

        Returns:
            {indexed_count, success}
        """
        try:
            async with await psycopg.AsyncConnection.connect(self.database_url) as conn:
                async with conn.cursor() as cur:
                    # Create HNSW index on embeddings for efficient similarity search
                    # This enables <-> (L2 distance), <#> (negative inner product), <=> (cosine distance)
                    await cur.execute(
                        """
                        CREATE INDEX IF NOT EXISTS "idx_article_embedding_vector"
                        ON "ArticleEmbedding" USING hnsw (embedding vector_cosine_ops)
                        WITH (m=16, ef_construction=64)
                        """
                    )

                    # Create index on articleId for foreign key lookups
                    await cur.execute(
                        """
                        CREATE INDEX IF NOT EXISTS "idx_article_embedding_article_id"
                        ON "ArticleEmbedding" ("articleId")
                        """
                    )

                    # Index articles by category for filtering
                    await cur.execute(
                        """
                        CREATE INDEX IF NOT EXISTS "idx_article_category"
                        ON "Article" (category)
                        """
                    )

                    # Index articles by published date for range queries
                    await cur.execute(
                        """
                        CREATE INDEX IF NOT EXISTS "idx_article_published_at"
                        ON "Article" ("publishedAt" DESC)
                        """
                    )

                    await conn.commit()

            logger.info(f"Created indices for {len(article_ids)} articles")

            return {
                "success": True,
                "indexed_count": len(article_ids),
            }

        except Exception as e:
            logger.error(f"Update indices failed: {str(e)}")
            return {"success": False, "error": str(e)}
