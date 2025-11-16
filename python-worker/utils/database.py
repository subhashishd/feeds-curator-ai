"""
Database Utilities

Helper functions for database operations
Uses existing Prisma schema (no migrations)
"""

import logging
import asyncio
import os
from datetime import datetime, timedelta
from pathlib import Path
from dotenv import load_dotenv
import psycopg

# Load .env from project root
env_path = Path(__file__).parent.parent.parent / ".env"
if env_path.exists():
    load_dotenv(env_path)


logger = logging.getLogger(__name__)

# Lazy load DATABASE_URL to ensure .env is applied and to use compose defaults

def get_database_url() -> str:
    return os.getenv(
        "DATABASE_URL",
        "postgresql://user:password@localhost:5432/feeds_curator_dev",
    )


async def get_article_count() -> int:
    """
    Get total count of articles in database

    Returns:
        Number of articles
    """
    try:
        async with await psycopg.AsyncConnection.connect(get_database_url()) as conn:
            async with conn.cursor() as cur:
                await cur.execute('SELECT COUNT(*) FROM "Article"')
                result = await cur.fetchone()
                return result[0] if result else 0
    except Exception as e:
        logger.error(f"Failed to get article count: {str(e)}")
        return 0


async def get_articles_by_category(category: str, limit: int = 20) -> list:
    """
    Get articles for a specific category

    Args:
        category: Category name
        limit: Maximum number of articles to return

    Returns:
        List of articles
    """
    try:
        async with await psycopg.AsyncConnection.connect(get_database_url()) as conn:
            async with conn.cursor() as cur:
                # Query from last 7 days
                seven_days_ago = datetime.utcnow() - timedelta(days=7)
                
                await cur.execute(
                    """
                    SELECT id, title, content, author, source, "publishedAt"
                    FROM "Article"
                    WHERE category = %s AND "publishedAt" >= %s
                    ORDER BY "publishedAt" DESC
                    LIMIT %s
                    """,
                    (category, seven_days_ago, limit)
                )
                
                rows = await cur.fetchall()
                return [
                    {
                        "id": row[0],
                        "title": row[1],
                        "content": row[2],
                        "author": row[3],
                        "source": row[4],
                        "publishedAt": row[5].isoformat() if row[5] else None,
                    }
                    for row in rows
                ]

    except Exception as e:
        logger.error(f"Failed to get articles by category: {str(e)}")
        return []


async def cleanup_old_articles(days: int = 7) -> int:
    """
    Delete articles older than specified days

    Args:
        days: Number of days to retain

    Returns:
        Number of deleted articles
    """
    try:
        cutoff_date = datetime.utcnow() - timedelta(days=days)
        deleted = 0

        async with await psycopg.AsyncConnection.connect(get_database_url()) as conn:
            async with conn.cursor() as cur:
                # Delete embeddings first (foreign key constraint)
                await cur.execute(
                    """
                    DELETE FROM "ArticleEmbedding"
                    WHERE "articleId" IN (
                        SELECT id FROM "Article" WHERE "publishedAt" < %s
                    )
                    """,
                    (cutoff_date,)
                )

                # Delete articles
                await cur.execute(
                    """
                    DELETE FROM "Article"
                    WHERE "publishedAt" < %s
                    """,
                    (cutoff_date,)
                )

                deleted = cur.rowcount
                await conn.commit()
                logger.info(f"Deleted {deleted} articles older than {days} days")

        return deleted

    except Exception as e:
        logger.error(f"Failed to cleanup old articles: {str(e)}")
        return 0


async def test_connection() -> bool:
    """
    Test database connection

    Returns:
        True if connection successful
    """
    try:
        async with await psycopg.AsyncConnection.connect(get_database_url()) as conn:
            async with conn.cursor() as cur:
                await cur.execute("SELECT 1")
                logger.info("Database connection successful")
                return True
    except Exception as e:
        logger.error(f"Database connection failed: {str(e)}")
        return False


# Sync wrapper for use in non-async contexts
def test_connection_sync():
    """Synchronous wrapper for test_connection"""
    return asyncio.run(test_connection())
