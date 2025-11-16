"""
Celery Tasks

Background tasks for article fetching and maintenance
"""

import logging
import asyncio
import os
import sys
from typing import List, Dict, Any
from datetime import datetime, timedelta

# Load .env from project root BEFORE importing anything that needs credentials
from dotenv import load_dotenv
load_dotenv("/Users/subhashishdas/product-experiments/feeds-curator-ai/.env")

import psycopg
from celery_app import app

# Ensure we can import agents module
if sys.path[0] != os.path.dirname(os.path.abspath(__file__)):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from agents.factory import AgentFactory


logger = logging.getLogger(__name__)
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://user:password@localhost:5432/feeds_curator_dev"
)


@app.task(name="tasks.daily_article_fetch_task", bind=True, max_retries=3)
def daily_article_fetch_task(self):
    """
    Daily background task to fetch articles for all user interests

    Runs every day at 6 AM UTC.
    Fetches new articles for all unique interests from Users and AnonymousSessions
    """
    try:
        logger.info("Starting daily article fetch task")
        
        # Get all unique interests from database
        interests = asyncio.run(_get_all_user_interests())
        logger.info(f"Found {len(interests)} unique interests to process")
        
        if not interests:
            logger.warning("No interests found in database")
            return {"success": False, "message": "No interests found"}
        
        # Process interests in batches
        batch_size = 5
        results = {
            "total_interests": len(interests),
            "successful": 0,
            "failed": 0,
            "articles_fetched": 0,
        }
        
        for i in range(0, len(interests), batch_size):
            batch = interests[i : i + batch_size]
            logger.info(f"Processing batch: {batch}")
            
            for interest in batch:
                try:
                    articles = asyncio.run(
                        _fetch_articles_for_interest(interest)
                    )
                    results["articles_fetched"] += len(articles)
                    results["successful"] += 1
                    logger.info(f"Fetched {len(articles)} articles for {interest}")
                except Exception as e:
                    logger.error(f"Failed to fetch articles for {interest}: {str(e)}")
                    results["failed"] += 1
        
        logger.info(f"Daily fetch completed: {results}")
        return {"success": True, "results": results}
        
    except Exception as exc:
        logger.error(f"Daily article fetch task failed: {str(exc)}")
        raise self.retry(exc=exc, countdown=300)  # Retry after 5 minutes


@app.task(name="tasks.feed_generation_task", bind=True, max_retries=2)
def feed_generation_task(self, job_id: str, user_id: str, interests: List[str]):
    """
    On-demand feed generation task

    Called when:
    1. First-time user selects interests
    2. Returning user clicks refresh
    3. User changes interests

    Args:
        job_id: Unique job identifier
        user_id: User requesting the feed
        interests: List of user interests
    """
    try:
        logger.info(f"Starting feed generation: job_id={job_id}, user_id={user_id}, interests={interests}")
        
        result = asyncio.run(
            _generate_feed(job_id, user_id, interests)
        )
        
        logger.info(f"Feed generation completed: job_id={job_id}")
        return {"success": True, "job_id": job_id, "result": result}
        
    except Exception as exc:
        logger.error(f"Feed generation task failed: {str(exc)}")
        raise self.retry(exc=exc, countdown=60, max_retries=2)


@app.task(name="tasks.cleanup_expired_articles_task", bind=True)
def cleanup_expired_articles_task(self):
    """
    Daily task to clean up expired articles

    Runs every day at 2 AM UTC.
    Deletes articles older than 7 days and their associated embeddings
    """
    try:
        logger.info("Starting article cleanup task")
        
        deleted_count = asyncio.run(_cleanup_expired_articles())
        logger.info(f"Deleted {deleted_count} expired articles")
        
        return {"success": True, "deleted_count": deleted_count}
        
    except Exception as exc:
        logger.error(f"Article cleanup task failed: {str(exc)}")
        return {"success": False, "error": str(exc)}


# Helper functions

async def _get_all_user_interests() -> List[str]:
    """
    Get all unique interests from Users and AnonymousSessions

    Returns:
        List of unique interest strings
    """
    interests = set()
    
    async with await psycopg.AsyncConnection.connect(DATABASE_URL) as conn:
        async with conn.cursor() as cur:
            # Get interests from authenticated users
            await cur.execute(
                'SELECT DISTINCT unnest("interests") FROM "User" WHERE "interests" IS NOT NULL'
            )
            user_interests = await cur.fetchall()
            interests.update([row[0] for row in user_interests if row[0]])
            
            # Get interests from anonymous sessions
            await cur.execute(
                'SELECT DISTINCT unnest("interests") FROM "AnonymousSession" WHERE "interests" IS NOT NULL AND "expiresAt" > NOW()'
            )
            session_interests = await cur.fetchall()
            interests.update([row[0] for row in session_interests if row[0]])
    
    return sorted(list(interests))


async def _fetch_articles_for_interest(interest: str) -> List[Dict[str, Any]]:
    """
    Fetch articles for a specific interest

    Args:
        interest: Interest keyword to fetch articles for

    Returns:
        List of fetched articles
    """
    factory = AgentFactory()
    coordinator = factory.get_coordinator_agent()
    
    result = await coordinator.orchestrate_feed_generation(
        job_id=f"daily-fetch-{interest}-{datetime.now().timestamp()}",
        user_id="system",
        interests=[interest],
    )
    
    if result.get("success"):
        logger.info(f"Successfully fetched articles for {interest}")
        return result.get("response", [])
    else:
        logger.error(f"Failed to fetch articles for {interest}: {result.get('error')}")
        return []


async def _generate_feed(
    job_id: str, user_id: str, interests: List[str]
) -> Dict[str, Any]:
    """
    Generate personalized feed for user

    Args:
        job_id: Job identifier
        user_id: User ID
        interests: List of interests

    Returns:
        Feed generation result
    """
    factory = AgentFactory()
    coordinator = factory.get_coordinator_agent()
    
    result = await coordinator.orchestrate_feed_generation(
        job_id=job_id,
        user_id=user_id,
        interests=interests,
    )
    
    return result


async def _cleanup_expired_articles() -> int:
    """
    Clean up articles older than 7 days

    Returns:
        Number of deleted articles
    """
    seven_days_ago = datetime.utcnow() - timedelta(days=7)
    deleted_count = 0
    
    async with await psycopg.AsyncConnection.connect(DATABASE_URL) as conn:
        async with conn.cursor() as cur:
            # Get article IDs to delete
            await cur.execute(
                """
                SELECT id FROM "Article"
                WHERE "publishedAt" < %s
                """,
                (seven_days_ago,)
            )
            article_ids = [row[0] for row in await cur.fetchall()]
            
            if article_ids:
                # Delete embeddings first (foreign key)
                await cur.execute(
                    """
                    DELETE FROM "ArticleEmbedding"
                    WHERE "articleId" = ANY(%s)
                    """,
                    (article_ids,)
                )
                
                # Delete articles
                await cur.execute(
                    """
                    DELETE FROM "Article"
                    WHERE id = ANY(%s)
                    """,
                    (article_ids,)
                )
                
                deleted_count = len(article_ids)
                await conn.commit()
                logger.info(f"Cleaned up {deleted_count} expired articles")
    
    return deleted_count
