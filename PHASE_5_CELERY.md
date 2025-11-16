# Phase 5: Celery Task Queue Integration

## Overview

Background worker system for intelligent article fetching with 7-day retention window.

## Architecture

```
Next.js API
    ↓
Redis Queue (Celery Broker)
    ↓
    ├─→ [Worker] Feed Generation Task (on-demand)
    │   ├─ User selects interests
    │   ├─ Click refresh
    │   └─ Change interests
    │
    └─→ [Worker] Daily Fetch Task (6 AM UTC daily)
        ├─ Query all user interests from DB
        ├─ Fetch articles for each interest
        ├─ Store in PostgreSQL with embeddings
        └─ 7-day retention window
    
    └─→ [Worker] Cleanup Task (2 AM UTC daily)
        └─ Delete articles older than 7 days
```

## Files Created (Phase 5)

### Core Celery Files

1. **celery_app.py** (81 lines)
   - Celery app initialization
   - Redis broker/result backend configuration
   - Queue definitions (feed_generation, default)
   - Periodic task scheduling (Beat)
   - Worker settings (prefetch=1, max_tasks=1000)

2. **tasks.py** (256 lines)
   - `daily_article_fetch_task()` - Runs 6 AM daily
   - `feed_generation_task()` - On-demand feed generation
   - `cleanup_expired_articles_task()` - Runs 2 AM daily
   - Helper functions for agent orchestration

### Utilities

3. **utils/database.py** (154 lines)
   - `get_article_count()` - Article statistics
   - `get_articles_by_category()` - Query by category (7-day window)
   - `cleanup_old_articles()` - Delete expired articles
   - `test_connection()` - DB connectivity check

4. **utils/__init__.py** (21 lines)
   - Utils package initialization

### Configuration & Setup

5. **init.py** (120 lines)
   - Pre-flight checks before worker startup
   - Verifies environment variables
   - Tests database connection
   - Tests Redis connection

6. **run_worker.sh** (19 lines)
   - Shell script to start Celery worker + Beat
   - Installs Playwright browsers
   - Sources .env variables

7. **requirements.txt** (Updated)
   - Added celery[redis]==5.3.6
   - Added kombu==5.3.6

## Task Workflows

### 1. Daily Article Fetch (6 AM UTC)

**Trigger**: Automatic daily at 6 AM

**Flow**:
```
1. Query all unique interests from Users + AnonymousSessions tables
2. For each interest in batches of 5:
   a. Call coordinator.orchestrate_feed_generation()
   b. Search → Extract → Rank → Store articles
   c. Articles stored with embeddings in PostgreSQL
3. Return statistics: total_interests, successful, failed, articles_fetched
```

**Example Task Result**:
```json
{
  "success": true,
  "results": {
    "total_interests": 42,
    "successful": 40,
    "failed": 2,
    "articles_fetched": 1250
  }
}
```

### 2. On-Demand Feed Generation

**Trigger**: 
- First-time user selects interests
- Returning user clicks refresh
- User changes interests

**API Call from Next.js**:
```python
# From Next.js API route
feed_generation_task.delay(
    job_id="job-123",
    user_id="user-456",
    interests=["AI", "Startups", "Python"]
)
```

**Flow**:
```
1. Queue job to "feed_generation" queue
2. Worker picks up task
3. Call coordinator.orchestrate_feed_generation()
4. Search → Extract → Rank → Store
5. Return articles with scores
```

### 3. Cleanup Expired Articles (2 AM UTC)

**Trigger**: Automatic daily at 2 AM

**Flow**:
```
1. Find all articles with publishedAt < 7 days ago
2. Delete ArticleEmbedding records (foreign key first)
3. Delete Article records
4. Return deleted_count
```

## User Experience

### First-Time User (No DB Articles)

```
1. User selects interests: ["AI", "Startups"]
2. Frontend calls POST /api/feed
3. Backend immediately returns "no_articles_found"
4. UI shows placeholder: "Discovering articles for AI, Startups..."
5. Background task runs feed_generation_task
6. Articles stored in DB after Search → Extract → Rank → Store
7. After 60-120s, UI receives notification: "Articles ready"
8. User clicks refresh → GET /api/feed returns articles from DB
```

### Returning User (Has DB Articles from Daily Worker)

```
1. User logs in
2. Frontend calls GET /api/feed with interests
3. Backend queries DB: articles from last 7 days matching interests
4. User sees 20-30 precomputed articles <500ms
5. Optional: User clicks refresh to get latest additions
```

### Interest Change

```
1. User updates interests: ["AI", "Backend", "DevOps"]
2. Frontend calls POST /api/feed/change-interests
3. Backend triggers feed_generation_task for new interests
4. Within 1-2 minutes, new articles appear
5. Next login, daily worker updates articles for new interests
```

## Installation & Setup

### 1. Install Dependencies

```bash
cd python-worker
pip install -r requirements.txt
playwright install chromium
```

### 2. Environment Configuration

Create `.env` file:
```bash
# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/feeds_curator

# Redis (Celery broker)
REDIS_URL=redis://localhost:6379/0

# Claude API
ANTHROPIC_API_KEY=sk-ant-...

# Optional
JINA_API_KEY=...
SERPAPI_API_KEY=...
```

### 3. Pre-flight Checks

```bash
cd python-worker
python init.py
```

Output:
```
🚀 Initializing Python Worker...

▶️  Checking Environment Variables...
✅ All required environment variables set

▶️  Checking Database Connection...
✅ Database connection successful

▶️  Checking Redis Connection...
✅ Redis connection successful

==================================================
Initialization Summary:
==================================================
Environment Variables: ✅ PASS
Database Connection: ✅ PASS
Redis Connection: ✅ PASS
==================================================
✅ All checks passed! Worker is ready.
```

### 4. Start Celery Worker

```bash
# Option 1: Using shell script
./run_worker.sh

# Option 2: Direct command
celery -A celery_app worker --loglevel=info --beat --scheduler celery.beat:PersistentScheduler
```

Output:
```
-------------- celery@hostname v5.3.6 (emerald-rush)
--- ***** -----
-- ******* ----
- *** --- * ---
- ** ---------- [config]
- ** ---------- .broker: redis://localhost:6379/0
- ** ---------- .app: feeds_curator
- ** ---------- .concurrency: 4
- ** ---------- .pool: prefork
- ** ---------- .result_backend: redis://localhost:6379/0
- *** --- * ---
- ** ---------- [queues]
- ** ---------- .feed_generation: direct
- ** ---------- .default: direct
--- ******* ----
-- ******* ----
-------------- [tasks]
- tasks.cleanup_expired_articles_task
- tasks.daily_article_fetch_task
- tasks.feed_generation_task

[2025-11-23 15:00:00,000: INFO/MainProcess] celery@hostname ready to accept tasks
```

## Task Scheduling

### Periodic Tasks (via Celery Beat)

```python
# From celery_app.py
app.conf.beat_schedule = {
    "daily-article-fetch": {
        "task": "tasks.daily_article_fetch_task",
        "schedule": crontab(hour=6, minute=0),  # 6 AM UTC daily
    },
    "cleanup-expired-articles": {
        "task": "tasks.cleanup_expired_articles_task",
        "schedule": crontab(hour=2, minute=0),  # 2 AM UTC daily
    },
}
```

### Time Zone

All times are in **UTC**. Adjust for your server timezone:
- Daily Fetch: 6 AM UTC = 1 AM EST = 11 PM PST
- Cleanup: 2 AM UTC = 9 PM EST = 6 PM PST

## Monitoring Tasks

### View Task Queue

```bash
# Connect to Redis CLI
redis-cli

# List pending tasks
KEYS celery*

# Monitor live tasks
MONITOR
```

### View Task Results

```python
from celery_app import app
from tasks import daily_article_fetch_task

# Check task result
result = daily_article_fetch_task.AsyncResult("task_id")
print(result.state)  # PENDING, STARTED, SUCCESS, FAILURE
print(result.result)  # Task output
```

### Task Statistics

```bash
# Via Celery Flower (optional, requires: pip install flower)
flower -A celery_app --port=5555

# Visit: http://localhost:5555
# Monitor tasks, workers, queues in real-time
```

## Error Handling

### Task Retries

```python
# From tasks.py

@app.task(bind=True, max_retries=3)
def daily_article_fetch_task(self):
    try:
        # ... task logic
    except Exception as exc:
        logger.error(f"Task failed: {str(exc)}")
        raise self.retry(exc=exc, countdown=300)  # Retry after 5 min
```

### Soft vs Hard Timeout

```python
app.conf.task_time_limit = 600      # 10 min hard timeout
app.conf.task_soft_time_limit = 540 # 9 min soft timeout (graceful)
```

When soft timeout is hit, worker attempts graceful shutdown. If not complete by hard timeout, kills task forcefully.

## Integration with Next.js

### From Next.js API Route

```typescript
// /app/api/feed/generate/route.ts
import { feed_generation_task } from "@/python-worker/tasks";

export async function POST(req: Request) {
  const { userId, interests } = await req.json();
  
  // Queue background task
  const task = await feed_generation_task.delay(
    job_id: `job-${Date.now()}`,
    user_id: userId,
    interests: interests
  );
  
  return Response.json({
    jobId: task.id,
    status: "queued",
    message: "Feed generation started. Articles will be available shortly."
  });
}

export async function GET(req: Request) {
  const { jobId } = new URL(req.url).searchParams;
  
  // Poll task status
  const task = AsyncResult(jobId);
  
  return Response.json({
    status: task.state,
    result: task.result,
    ready: task.ready(),
  });
}
```

## Performance Characteristics

| Task | Duration | Frequency | Notes |
|------|----------|-----------|-------|
| Daily Fetch | 30-60 min | 1x daily (6 AM) | Parallel batch processing |
| Feed Generation | 1-2 min | On-demand | Per user request |
| Cleanup | 1-5 min | 1x daily (2 AM) | Deletes 7-day old articles |

## Troubleshooting

### Worker won't start

```bash
# Check Redis connection
redis-cli ping
# Should return: PONG

# Check environment variables
env | grep -E "ANTHROPIC|DATABASE|REDIS"

# Run init checks
python init.py
```

### Tasks not running

```bash
# Check Celery Beat is running
ps aux | grep celery

# View Celery logs
tail -f celery_beat.log

# Check schedule
celery -A celery_app inspect scheduled
```

### Database errors

```bash
# Check PostgreSQL connection
psql "$DATABASE_URL"

# Verify tables exist
\dt Article
\dt ArticleEmbedding

# Check article count
SELECT COUNT(*) FROM "Article";
```

### Redis errors

```bash
# Check Redis is running
redis-cli info server

# Flush queue if needed (WARNING: loses pending tasks)
redis-cli FLUSHDB

# Monitor Redis
redis-cli MONITOR
```

## Next Steps (Phase 6)

1. **Next.js API Routes** - Create REST endpoints for:
   - POST `/api/feed/generate` - Queue on-demand task
   - GET `/api/job-status/:jobId` - Poll task progress
   - GET `/api/feed` - Fetch from DB

2. **WebSocket Support** - Real-time task updates instead of polling

3. **Rate Limiting** - Per-user quota management

4. **Notifications** - Notify users when articles are ready

## Files Summary

| File | Lines | Purpose |
|------|-------|---------|
| celery_app.py | 81 | Celery configuration |
| tasks.py | 256 | Task definitions |
| utils/database.py | 154 | Database operations |
| utils/__init__.py | 21 | Utils package |
| init.py | 120 | Pre-flight checks |
| run_worker.sh | 19 | Worker startup |
| requirements.txt | 11 | Dependencies |
| **Total** | **662** | Phase 5 complete |

## Status

✅ **Phase 5 Complete** - Celery task queue fully integrated
- Daily background worker for all user interests
- On-demand feed generation for users
- 7-day article retention and cleanup
- All code compiled and verified
- Ready for Phase 6 (Next.js API integration)
