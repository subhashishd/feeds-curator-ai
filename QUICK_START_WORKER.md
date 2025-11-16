# Quick Start: Manual Worker Test

## Setup (5 minutes)

### 1. Start Docker Services

The project already has `docker-compose.yml` configured with PostgreSQL + Redis. Just start it:

```bash
cd /Users/subhashishdas/product-experiments/feeds-curator-ai

# Start PostgreSQL + Redis
docker-compose up -d

# Verify services are running
docker-compose ps
# Should show: postgres, redis, redis-commander (all running)
```

### 2. Verify .env Configuration

The root `.env` file is already configured. Python worker will use it:

```bash
# Check required variables exist
cat .env | grep -E "DATABASE_URL|REDIS_URL|ANTHROPIC_API_KEY|JINA_API_KEY|SERPAPI_API_KEY"

# Should see:
# DATABASE_URL=postgresql://user:password@localhost:5432/feeds_curator_dev
# REDIS_URL=redis://localhost:6379
# ANTHROPIC_API_KEY=sk-ant-...
# JINA_API_KEY=jina-...
# SERPAPI_API_KEY=...
```

If `.env` doesn't exist, copy from example:

```bash
cp .env.example .env

# Edit .env with your API keys
nano .env
```

### 3. Set up Python Worker

```bash
cd python-worker

# Create virtual environment
python -m venv venv
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Install Playwright browsers
playwright install chromium
```

### 4. Run Pre-flight Checks

```bash
cd python-worker

# Verify all connections work
python init.py

# Expected output:
# ✅ Environment Variables: PASS
# ✅ Database Connection: PASS
# ✅ Redis Connection: PASS
```

## Run Manual Worker Test

```bash
cd python-worker

# Run test to populate database with 5 interests
python test_manual_worker.py
```

**Expected Output**:
```
================================================================================
Starting Manual Worker Test
================================================================================
Interests to fetch: ['Indian startups', 'Bollywood', 'Indian food', 'Production Engineering', 'Indian sports']

✅ Agent Factory initialized
✅ Coordinator Agent ready

Processing interest: Indian startups
[Search Agent] web_search() → 30+ URLs
[Extraction Agent] scrape_url() → Extract content
[Ranking Agent] analyze_relevance() → Score articles
[Storage Agent] generate_embeddings() → Store with vectors
✅ Feed generation completed

... (repeat for other interests)

================================================================================
✅ Manual worker test completed!
================================================================================

Database should now be populated with articles for:
  • Indian startups
  • Bollywood
  • Indian food
  • Production Engineering
  • Indian sports
```

**Duration**: 10-25 minutes (depending on API response times)

## Monitor Progress (Optional)

In another terminal, watch the database grow:

```bash
# Connect to PostgreSQL
psql postgresql://user:password@localhost:5432/feeds_curator_dev

# Check article count
SELECT COUNT(*) as total, COUNT(DISTINCT category) as categories FROM "Article";

# See by category
SELECT category, COUNT(*) as count FROM "Article" GROUP BY category ORDER BY count DESC;
```

## After Test Completes

### 1. Start Next.js Frontend

```bash
# In new terminal
cd /Users/subhashishdas/product-experiments/feeds-curator-ai

npm run dev

# Browser opens at http://localhost:3000
```

### 2. Test the App

1. Navigate to http://localhost:3000
2. Select interests: Indian startups, Bollywood, etc.
3. Should see:
   - **<500ms**: Articles immediately from database (pre-fetched)
   - Progress bar: "Queued..." → "Processing..." → "Complete!"
   - After 1-2 min: Additional articles from background fetch

## Shared Configuration

Both Next.js and Python worker use:

| Component | Location | Reused |
|-----------|----------|--------|
| PostgreSQL | docker-compose.yml | ✅ Shared database |
| Redis | docker-compose.yml | ✅ Shared queue |
| .env | Root directory | ✅ Python imports it |
| API Keys | .env | ✅ All configured centrally |

**Python worker automatically reads** from root `.env` (parent directory).

## Environment Variables Reference

```
# Database (shared with Next.js)
DATABASE_URL=postgresql://user:password@localhost:5432/feeds_curator_dev

# Redis (shared with Celery)
REDIS_URL=redis://localhost:6379/0

# Claude API
ANTHROPIC_API_KEY=sk-ant-...

# Embeddings
JINA_API_KEY=jina-...

# Web Search
SERPAPI_API_KEY=...
```

## Troubleshooting

### Docker services won't start

```bash
# Check if ports are in use
lsof -i :5432
lsof -i :6379

# Kill conflicting processes if needed
kill -9 <PID>

# Or use different ports in docker-compose
```

### Python can't connect to PostgreSQL

```bash
# Verify PostgreSQL is running
docker-compose ps

# Check connection manually
psql postgresql://user:password@localhost:5432/feeds_curator_dev

# If fails, restart
docker-compose restart postgres
```

### Redis connection refused

```bash
# Check Redis is running
docker-compose logs redis

# Restart if needed
docker-compose restart redis

# Test connection
redis-cli ping
```

### API keys missing

```bash
# Edit .env with your actual keys
nano .env

# Verify they're set
grep ANTHROPIC_API_KEY .env
grep JINA_API_KEY .env
```

## Commands Quick Reference

```bash
# Start services
docker-compose up -d

# Stop services
docker-compose down

# View logs
docker-compose logs postgres
docker-compose logs redis

# Access Redis UI
# Open http://localhost:8081

# Run worker test
cd python-worker && python test_manual_worker.py

# Run pre-flight checks
cd python-worker && python init.py

# Start frontend
npm run dev
```

## Next Steps

After database is populated:

1. ✅ Worker test complete → Database has ~75-100 articles
2. ✅ Frontend starts → `npm run dev`
3. Test user flows:
   - Select interests → Articles appear <500ms
   - Refresh → Additional articles within 1-2 min
   - Change interests → New articles processed
4. Observe:
   - API response times
   - Polling efficiency
   - Database query performance

---

**Total Setup Time**: ~15 minutes
**Total Test Run**: ~10-25 minutes
**Result**: Production-ready system with populated database
