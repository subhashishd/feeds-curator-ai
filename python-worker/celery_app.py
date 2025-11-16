"""
Celery Application

Initialize and configure Celery for background task processing
"""

import os
import logging
from celery import Celery
from kombu import Exchange, Queue


logger = logging.getLogger(__name__)

# Initialize Celery app
app = Celery("feeds_curator")

# Broker and result backend (Redis)
app.conf.broker_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")
app.conf.result_backend = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# Task serialization
app.conf.task_serializer = "json"
app.conf.result_serializer = "json"
app.conf.accept_content = ["json"]
app.conf.timezone = "UTC"
app.conf.enable_utc = True

# Task timeouts
app.conf.task_time_limit = 600  # 10 minutes hard timeout
app.conf.task_soft_time_limit = 540  # 9 minutes soft timeout

# Result expiration
app.conf.result_expires = 3600  # 1 hour
app.conf.result_persistent = True

# Queue configuration
default_exchange = Exchange("default", type="direct", durable=True)
feed_generation_exchange = Exchange("feed_generation", type="direct", durable=True)

app.conf.task_queues = (
    Queue(
        "feed_generation",
        exchange=feed_generation_exchange,
        routing_key="feed_generation",
        durable=True,
    ),
    Queue(
        "default",
        exchange=default_exchange,
        routing_key="default",
        durable=True,
    ),
)

# Task routing
app.conf.task_routes = {
    "tasks.feed_generation_task": {"queue": "feed_generation"},
    "tasks.daily_article_fetch_task": {"queue": "feed_generation"},
    "tasks.cleanup_expired_articles_task": {"queue": "default"},
}

# Worker configuration
app.conf.worker_prefetch_multiplier = 1  # One task at a time
app.conf.worker_max_tasks_per_child = 1000  # Restart after 1000 tasks

# Periodic tasks (schedule)
from celery.schedules import crontab

app.conf.beat_schedule = {
    "daily-article-fetch": {
        "task": "tasks.daily_article_fetch_task",
        "schedule": crontab(hour=6, minute=0),  # 6 AM daily
        "options": {"queue": "feed_generation"},
    },
    "cleanup-expired-articles": {
        "task": "tasks.cleanup_expired_articles_task",
        "schedule": crontab(hour=2, minute=0),  # 2 AM daily
        "options": {"queue": "default"},
    },
}

logger.info("Celery app initialized")

# Import tasks only when running as a worker (not when imported by API)
# Check if we're being run as part of Celery worker startup
import sys
if 'celery' in sys.modules or 'celery.bin' in sys.modules or __name__ == '__main__':
    try:
        import tasks  # noqa: F401
        logger.info("Tasks registered")
    except ImportError as e:
        logger.warning(f"Could not import tasks: {e}")
