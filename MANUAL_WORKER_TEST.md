# Manual Worker Test Guide

## Overview

This guide explains how to manually run the background worker to populate the database with articles for specific interests before running the frontend application.

## What It Does

The test script (`test_manual_worker.py`) will:

1. Initialize the Agent Factory (all MCP servers + agents)
2. Run feed generation for each of these interests:
   - Indian startups
   - Bollywood
   - Indian food
   - Production Engineering
   - Indian sports
3. For each interest:
   - Search for articles across multiple sources
   - Extract content from discovered URLs
   - Rank articles by relevance and quality
   - Store in PostgreSQL with vector embeddings
4. Provide a summary report

## Prerequisites

### 1. Environment Setup

Ensure you have all environment variables configured:

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai/python-worker

# Create or verify .env file with:
cat .env
```

Required variables:
- `ANTHROPIC_API_KEY` - Claude API key
- `DATABASE_URL` - PostgreSQL connection (should match Next.js)
- `REDIS_URL` - Redis connection (for Celery)
- `JINA_API_KEY` - Jina embeddings API (optional)
- `SERPAPI_API_KEY` - Web search API (optional)

### 2. Services Running

Before running the test, ensure these are running:

```bash
# Terminal 1: PostgreSQL (if not running)
# (Usually runs on localhost:5432)

# Terminal 2: Redis
redis-server

# Verify Redis is running:
redis-cli ping
# Should return: PONG
```

### 3. Python Dependencies

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai/python-worker

# Install dependencies
pip install -r requirements.txt

# Install Playwright browsers
playwright install chromium

# Verify installation
python -c "import anthropic, psycopg, httpx; print('✅ All deps installed')"
```

## Running the Test

### Option 1: Direct Python Execution (Recommended)

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai/python-worker

# Run the test script
python test_manual_worker.py
```

Expected output:
```
================================================================================
Starting Manual Worker Test
================================================================================
Interests to fetch: ['Indian startups', 'Bollywood', 'Indian food', 'Production Engineering', 'Indian sports']
================================================================================

✅ Agent Factory initialized
✅ Coordinator Agent ready

--------------------------------------------------------------------------------
Processing interest: Indian startups
--------------------------------------------------------------------------------
[Search Agent] web_search() → 30+ URLs
[Extraction Agent] scrape_url() → Extract content
[Ranking Agent] analyze_relevance() → Score articles
[Storage Agent] generate_embeddings() → Store with vectors
✅ Feed generation completed for: Indian startups

...

================================================================================
Test Summary
================================================================================
Total interests: 5
Successful: 5
Failed: 0

✅ Indian startups: {success: True, ...}
✅ Bollywood: {success: True, ...}
...

================================================================================
✅ Manual worker test completed!
================================================================================

Database should now be populated with articles for:
  • Indian startups
  • Bollywood
  • Indian food
  • Production Engineering
  • Indian sports

You can now run the frontend app:
  cd /Users/subhashishdas/product-experiments/feeds-curator-ai
  npm run dev
```

### Option 2: With Pre-flight Checks

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai/python-worker

# Run pre-flight checks first
python init.py

# If all checks pass, run test
python test_manual_worker.py
```

Expected init.py output:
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

## Monitoring the Test

### In Another Terminal: Watch Database

```bash
# Connect to PostgreSQL
psql $DATABASE_URL

# Check article count over time
SELECT COUNT(*) as total_articles, 
       COUNT(DISTINCT category) as unique_categories 
FROM "Article";

# See articles by category
SELECT category, COUNT(*) as count, MAX("createdAt") as latest
FROM "Article"
GROUP BY category
ORDER BY count DESC;

# See specific articles
SELECT title, category, source, "publishedAt" 
FROM "Article" 
WHERE category IN ('Indian startups', 'Bollywood', 'Indian food')
ORDER BY "publishedAt" DESC
LIMIT 10;
```

### In Another Terminal: Watch Embeddings

```bash
psql $DATABASE_URL

# Check embedding statistics
SELECT COUNT(*) as total_embeddings,
       AVG(octet_length(embedding::text)) as avg_embedding_size
FROM "ArticleEmbedding";

# Verify embeddings were created for new articles
SELECT ae.id, ae."articleId", a.title, a.category
FROM "ArticleEmbedding" ae
JOIN "Article" a ON ae."articleId" = a.id
WHERE a.category IN ('Indian startups', 'Bollywood')
LIMIT 5;
```

## Expected Behavior

### Timing

- **Per Interest**: 2-5 minutes depending on:
  - Search results (30+ URLs needed)
  - Extraction success rate (60-70% typically)
  - Ranking and filtering
  - Embedding generation and storage

- **Total Time**: ~10-25 minutes for all 5 interests

### Articles Generated

Expected results per interest:
- Search: 30+ URLs
- Extraction: 18-21 articles (60-70% success)
- Ranking: Top 15-20 articles stored
- Total per interest: ~15-20 articles
- **Total for all 5**: ~75-100 articles

### Database State

After successful completion:

```sql
-- Check total articles
SELECT COUNT(*) FROM "Article";  -- Should be ~75-100

-- Check coverage
SELECT COUNT(DISTINCT category) FROM "Article";  -- Should be 5

-- Verify embeddings
SELECT COUNT(*) FROM "ArticleEmbedding";  -- Should match article count

-- Check 7-day retention
SELECT COUNT(*) FROM "Article" 
WHERE "publishedAt" >= NOW() - INTERVAL '7 days';  -- Should be all articles
```

## Troubleshooting

### Issue: "Module not found: anthropic"

```bash
pip install anthropic==0.31.1
```

### Issue: "Connection refused: PostgreSQL"

```bash
# Check PostgreSQL is running
psql --version

# Start PostgreSQL (macOS)
brew services start postgresql@15

# Or if using Docker
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16
```

### Issue: "Connection refused: Redis"

```bash
# Start Redis (macOS)
brew services start redis

# Or using Docker
docker run -d -p 6379:6379 redis:latest

# Verify connection
redis-cli ping
```

### Issue: "API key missing: ANTHROPIC_API_KEY"

```bash
# Verify environment variable is set
echo $ANTHROPIC_API_KEY

# If empty, add to .env
echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env
```

### Issue: "Search returned 0 results"

This is normal for some interests. The system will:
1. Log a warning
2. Continue to next interest
3. Still populate DB with any extracted articles

### Issue: "Timeout during extraction"

Some websites may block scraping. The system:
1. Retries up to 2 times
2. Skips failed URLs
3. Continues with successful ones

Expected extraction success rate: 60-70%

## After Test Completes

### 1. Verify Database Population

```bash
# Check articles were stored
psql $DATABASE_URL << EOF
SELECT 
  category,
  COUNT(*) as articles,
  COUNT(DISTINCT source) as sources,
  MAX("publishedAt") as latest
FROM "Article"
GROUP BY category
ORDER BY articles DESC;
EOF
```

### 2. Run Frontend Application

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai

# Install dependencies if needed
npm install

# Start development server
npm run dev

# Browser will open at http://localhost:3000
```

### 3. Test in Frontend

1. Go to http://localhost:3000
2. Select interests: Indian startups, Bollywood, etc.
3. Should see:
   - <500ms: Articles immediately from database
   - Progress bar showing "Queued..." → "Processing..."
   - After 1-2 min: Additional articles from continued background fetch

## Optional: Custom Interests

To test with different interests, edit the test script:

```python
# test_manual_worker.py line 24-30
TEST_INTERESTS = [
    "Your Interest 1",
    "Your Interest 2",
    "Your Interest 3",
]
```

Then run:
```bash
python test_manual_worker.py
```

## Performance Metrics

Track these during the test:

```bash
# Time per interest
# Database size growth
# Extraction success rate
# Embedding generation time
```

These will help optimize the system for production.

## Next Steps

After database is populated:

1. ✅ Run frontend (`npm run dev`)
2. Test user flows:
   - First-time user (select interests)
   - Returning user (articles appear immediately)
   - Interest change (update and refresh)
3. Monitor:
   - API response times
   - Polling efficiency
   - Database query performance

## Support

If issues persist:

1. Check logs: `test_manual_worker.py` output
2. Verify environment: `python init.py`
3. Check services: `redis-cli ping`, `psql`
4. Review database: `psql $DATABASE_URL`

---

**Status**: ✅ Ready to test
**Expected Duration**: 10-25 minutes
**Output**: Database populated with ~75-100 articles across 5 categories
