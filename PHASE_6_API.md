# Phase 6: Next.js API Integration

## Overview

REST API routes to integrate with Celery background worker system. Enables on-demand feed generation, job polling, and article retrieval.

## Architecture

```
Frontend (React)
    ↓
useFeedGeneration Hook
    ├─→ POST /api/feed/generate (Queue job)
    ├─→ GET /api/job-status/:jobId (Poll status)
    └─→ GET /api/feed/articles (Fetch articles)
         ↓
Next.js API Routes
    ├─→ Redis (Job tracking)
    └─→ PostgreSQL (Article queries)
         ↓
Celery Worker
    └─→ MCP Agents → Articles → DB
```

## API Endpoints

### 1. Queue Feed Generation

**Endpoint**: `POST /api/feed/generate`

**Purpose**: Queue on-demand feed generation task

**Request**:
```json
{
  "userId": "user-123",
  "interests": ["AI", "Startups", "Python"]
}
```

**Response (202 Accepted)**:
```json
{
  "success": true,
  "jobId": "job-user-123-1700760466000",
  "status": "queued",
  "message": "Feed generation started for interests: AI, Startups, Python. Articles will be available shortly."
}
```

**Error (400 Bad Request)**:
```json
{
  "success": false,
  "error": "Invalid request",
  "details": [
    {
      "code": "too_small",
      "minimum": 1,
      "type": "array",
      "path": ["interests"],
      "message": "Array must contain at least 1 element(s)"
    }
  ]
}
```

**Implementation**:
- File: `app/api/feed/generate/route.ts` (109 lines)
- Validates input (userId, interests array)
- Generates unique jobId: `job-{userId}-{timestamp}`
- Formats Celery task message
- Stores in Redis: `celery:feed_generation` queue
- Tracks metadata in Redis: `job:{jobId}`
- Returns 202 (Accepted) - processing in background

### 2. Poll Job Status

**Endpoint**: `GET /api/job-status/:jobId`

**Purpose**: Poll job status and get results when complete

**Query Parameters**: None

**Response - Status: queued**:
```json
{
  "success": true,
  "data": {
    "jobId": "job-user-123-1700760466000",
    "status": "queued",
    "createdAt": "2025-11-23T15:27:46Z",
    "updatedAt": "2025-11-23T15:27:50Z",
    "estimatedTimeRemaining": 120
  }
}
```

**Response - Status: processing**:
```json
{
  "success": true,
  "data": {
    "jobId": "job-user-123-1700760466000",
    "status": "processing",
    "progress": {
      "stage": "extraction",
      "current": 12,
      "total": 30
    },
    "createdAt": "2025-11-23T15:27:46Z",
    "updatedAt": "2025-11-23T15:27:52Z",
    "estimatedTimeRemaining": 45
  }
}
```

**Response - Status: complete**:
```json
{
  "success": true,
  "data": {
    "jobId": "job-user-123-1700760466000",
    "status": "complete",
    "result": {
      "articleCount": 27,
      "articles": [
        {
          "id": "article-123",
          "title": "Latest AI Breakthroughs",
          "source": "hackernews",
          "publishedAt": "2025-11-23T14:00:00Z"
        }
      ]
    },
    "createdAt": "2025-11-23T15:27:46Z",
    "updatedAt": "2025-11-23T15:28:30Z"
  }
}
```

**Response - Status: failed**:
```json
{
  "success": true,
  "data": {
    "jobId": "job-user-123-1700760466000",
    "status": "failed",
    "error": "Search agent timeout",
    "createdAt": "2025-11-23T15:27:46Z",
    "updatedAt": "2025-11-23T15:30:00Z"
  }
}
```

**Error (404 Not Found)**:
```json
{
  "success": false,
  "error": "Job not found"
}
```

**Implementation**:
- File: `app/api/job-status/[jobId]/route.ts` (143 lines)
- Looks up job metadata in Redis: `job:{jobId}`
- Queries database when status=complete
- Returns articles from last 7 days matching interests
- Provides progress if still processing
- Includes estimated time remaining

### 3. Fetch Pre-fetched Articles

**Endpoint**: `GET /api/feed/articles`

**Purpose**: Fetch pre-fetched articles from database (7-day retention)

**Query Parameters**:
- `interests` (required): Comma-separated interest list
- `limit` (optional): Articles per page, default 30, max 100
- `offset` (optional): Pagination offset, default 0

**Example Request**:
```
GET /api/feed/articles?interests=AI,Startups,Python&limit=20&offset=0
```

**Response (200 OK)**:
```json
{
  "success": true,
  "data": {
    "articles": [
      {
        "id": "article-123",
        "title": "AI Model Achieves 99% Accuracy",
        "content": "Lorem ipsum dolor sit amet...",
        "author": "John Doe",
        "source": "hackernews",
        "category": "AI",
        "tags": ["machine-learning", "nlp", "gpt"],
        "imageUrl": "https://example.com/image.jpg",
        "publishedAt": "2025-11-23T14:30:00Z",
        "upvotes": 245,
        "comments": 89,
        "views": 1203
      }
    ],
    "pagination": {
      "limit": 20,
      "offset": 0,
      "total": 245,
      "hasMore": true
    },
    "metadata": {
      "interests": ["AI", "Startups", "Python"],
      "timeWindow": "7 days",
      "fetchedAt": "2025-11-23T15:28:00Z"
    }
  }
}
```

**Error (400 Bad Request)**:
```json
{
  "success": false,
  "error": "Missing required parameter: interests"
}
```

**Implementation**:
- File: `app/api/feed/articles/route.ts` (152 lines)
- Parses interests from query param
- Validates pagination (limit 1-100, offset >= 0)
- Queries PostgreSQL for articles from last 7 days
- Matches category IN interests
- Returns with pagination info
- Sorted by publishedAt DESC

## React Hook: useFeedGeneration

**File**: `lib/hooks/useFeedGeneration.ts` (279 lines)

**Usage**:
```typescript
import { useFeedGeneration } from "@/lib/hooks/useFeedGeneration";

export function FeedComponent() {
  const {
    status,
    articles,
    error,
    progress,
    estimatedTimeRemaining,
    generateAndPoll,
    reset,
  } = useFeedGeneration();

  const handleGenerateFeed = async () => {
    await generateAndPoll("user-123", ["AI", "Startups"]);
  };

  return (
    <div>
      {status === "idle" && (
        <button onClick={handleGenerateFeed}>Generate Feed</button>
      )}

      {(status === "queuing" || status === "queued" || status === "polling") && (
        <div>
          <ProgressBar value={progress} />
          <p>
            {status === "queuing" && "Queuing..."}
            {status === "queued" && "Waiting in queue..."}
            {status === "polling" && `Processing... ${estimatedTimeRemaining}s remaining`}
          </p>
        </div>
      )}

      {status === "complete" && (
        <ArticleGrid articles={articles} />
      )}

      {status === "failed" && (
        <ErrorMessage error={error} onRetry={handleGenerateFeed} />
      )}
    </div>
  );
}
```

**State Management**:
```typescript
interface UseFeedGenerationState {
  jobId: string | null;
  status: "idle" | "queuing" | "queued" | "polling" | "complete" | "failed";
  articles: Article[];
  error: string | null;
  progress: number; // 0-100
  estimatedTimeRemaining: number | null;
  isPolling: boolean;
}
```

**Methods**:
- `generateFeed(userId, interests)` - Queue job
- `pollJobStatus(jobId)` - Single poll
- `fetchArticles(interests, limit, offset)` - Get articles
- `startPolling(jobId, maxAttempts)` - Auto-poll every 5s
- `generateAndPoll(userId, interests)` - Complete workflow
- `reset()` - Reset to initial state

## User Flow

### First-Time User (New Interests)

```
1. User selects interests: ["AI", "Startups"]
   ↓
2. Frontend calls useFeedGeneration.generateAndPoll("user-123", ["AI", "Startups"])
   ↓
3. POST /api/feed/generate
   ├─ Queue task to Celery
   ├─ Store job metadata in Redis
   └─ Return 202 Accepted with jobId
   ↓
4. Frontend immediately starts polling (every 5s)
   ├─ GET /api/job-status/:jobId
   ├─ Shows progress: "Queued..." → "Processing..." → "Complete!"
   └─ Updates estimatedTimeRemaining
   ↓
5. When status === "complete"
   ├─ Hook fetches articles from DB: GET /api/feed/articles?interests=AI,Startups
   ├─ Articles from last 7 days
   └─ Renders article grid
   ↓
6. Celery worker (in background) continues fetching from external sources
   ├─ Search → Extract → Rank → Store
   ├─ Future refreshes show more articles
```

### Returning User (Logged In)

```
1. User logs in
   ↓
2. Frontend calls GET /api/feed/articles?interests=AI,Startups
   ├─ No job queueing needed
   ├─ Query DB: articles from last 7 days
   └─ <500ms response
   ↓
3. Display 20-30 pre-fetched articles (from daily worker)
   ↓
4. Optional: User clicks "Refresh"
   ├─ Triggers useFeedGeneration.generateAndPoll()
   ├─ Updates article list within 1-2 minutes
```

### Interest Change

```
1. User updates interests: ["AI", "Backend", "DevOps"]
   ↓
2. Frontend calls POST /api/feed/generate
   ├─ Queue feed_generation_task
   ├─ New interests processed
   ↓
3. Polling shows progress
   ↓
4. After 1-2 minutes, new articles appear
   ↓
5. Next daily worker run (6 AM UTC) includes new interests
```

## Error Handling

### Invalid Request
```
POST /api/feed/generate
{
  "interests": []  // Empty array
}
→ 400 Bad Request
{
  "success": false,
  "error": "Invalid request",
  "details": [...]
}
```

### Job Not Found
```
GET /api/job-status/invalid-job-id
→ 404 Not Found
{
  "success": false,
  "error": "Job not found"
}
```

### Missing Parameter
```
GET /api/feed/articles
→ 400 Bad Request
{
  "success": false,
  "error": "Missing required parameter: interests"
}
```

### Server Error
```
→ 500 Internal Server Error
{
  "success": false,
  "error": "Failed to [action]"
}
```

## Performance

| Operation | Expected Time | Notes |
|-----------|---|---|
| Queue job | <100ms | Synchronous Redis write |
| Poll status | 50-200ms | Redis lookup |
| Fetch articles | 200-500ms | Database query, 7-day window |
| Complete flow | 1-2 min | Includes Celery processing |

## Integration with Existing Code

### Using with Authentication

```typescript
// In authenticated page component
import { useAuth } from "@clerk/nextjs";
import { useFeedGeneration } from "@/lib/hooks/useFeedGeneration";

export default function FeedPage() {
  const { user } = useAuth();
  const { generateAndPoll, ...state } = useFeedGeneration();

  const handleGenerateFeed = async (interests: string[]) => {
    if (!user) return;
    await generateAndPoll(user.id, interests);
  };

  return (
    // Render UI with state
  );
}
```

### Updating App Layout

```typescript
// pages/app/feed/page.tsx
import { useFeedGeneration } from "@/lib/hooks/useFeedGeneration";
import { FeedLoader } from "@/components/feed/FeedLoader";
import { FeedGrid } from "@/components/feed/FeedGrid";
import { ErrorBanner } from "@/components/ui/ErrorBanner";

export default function FeedPage() {
  const { status, articles, error, progress } = useFeedGeneration();

  if (error) return <ErrorBanner message={error} />;
  
  if (status === "queued" || status === "polling") {
    return <FeedLoader progress={progress} />;
  }

  return <FeedGrid articles={articles} />;
}
```

## Files Created (Phase 6)

| File | Lines | Purpose |
|------|-------|---------|
| app/api/feed/generate/route.ts | 109 | Queue on-demand task |
| app/api/job-status/[jobId]/route.ts | 143 | Poll job status |
| app/api/feed/articles/route.ts | 152 | Fetch articles from DB |
| lib/hooks/useFeedGeneration.ts | 279 | React hook for complete workflow |
| **Total** | **683** | Phase 6 complete |

## Next Steps (Phase 7)

1. **Database Migrations**
   - Create feed_jobs table to track job history
   - Add user_id, interests, status, result_articles columns
   - Create indexes on user_id and createdAt

2. **WebSocket Support**
   - Replace polling with real-time updates
   - Reduce latency from 5s polling to instant notifications

3. **Rate Limiting**
   - Per-user job queue limits
   - Prevent abuse (max 1 job per user per 5 minutes)

4. **UI Components**
   - Progress bar with stage indicators
   - Article preview cards
   - Error retry dialog

5. **Notifications**
   - Email when articles ready
   - In-app toast notifications
   - Browser push notifications

## Status

✅ **Phase 6 Complete** - Next.js API fully integrated
- 3 REST endpoints for complete feed workflow
- React hook for seamless frontend integration
- All endpoints implemented with error handling
- Ready for Phase 7 (Database & Notifications)
