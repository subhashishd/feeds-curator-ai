# Python Worker - Feed Curation AI

Production-grade Python backend for the feeds curator AI system. Implements a multi-agent architecture with skills-based agents orchestrated via Claude 4.5 Sonnet API.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│            Claude 4.5 Sonnet (Agentic Orchestrator)         │
└──────────────────────────┬──────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
        ▼                  ▼                  ▼
┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│  Coordinator │   │    Search    │   │ Extraction   │
│    Agent     │───│    Agent     │───│    Agent     │
└──────┬───────┘   └──────────────┘   └──────────────┘
       │                               │
       └───────────────┬───────────────┘
                       │
       ┌───────────────┼───────────────┐
       │               │               │
       ▼               ▼               ▼
  ┌──────────┐   ┌──────────┐   ┌──────────┐
  │ Ranking  │   │ Storage  │   │PostgreSQL│
  │  Agent   │───│  Agent   │───│(pgvector)│
  └──────────┘   └──────────┘   └──────────┘
```

## Project Structure

```
python-worker/
├── mcp_servers/           # Model Context Protocol servers (tools)
│   ├── base_server.py    # Base MCPServer with tool framework
│   ├── search_server.py  # Web search, RSS, crawling
│   ├── extraction_server.py  # Playwright scraping
│   ├── ranking_server.py    # Scoring & filtering
│   ├── storage_server.py    # Embeddings & database
│   └── __init__.py
├── agents/               # Claude-based agents
│   ├── base_agent.py    # Agentic loop with Claude API
│   ├── coordinator_agent.py  # Orchestration
│   ├── search_agent.py      # URL discovery
│   ├── extraction_agent.py  # Content scraping
│   ├── ranking_agent.py     # Article scoring
│   ├── storage_agent.py     # Database persistence
│   ├── factory.py           # Agent initialization
│   └── __init__.py
├── skills/              # Markdown skill definitions (RAG)
│   ├── coordinator_skills.md
│   ├── search_skills.md
│   ├── extraction_skills.md
│   ├── ranking_skills.md
│   └── storage_skills.md
├── requirements.txt     # Python dependencies
└── README.md           # This file
```

## Components

### MCP Servers (Tools)

Each MCP server provides a set of tools that Claude can invoke:

#### SearchMCPServer
- `web_search(query, limit)` - Search the web via SerpAPI
- `rss_discovery(keywords)` - Find relevant RSS feeds
- `site_crawl(domain, depth)` - Crawl website for articles

#### ExtractionMCPServer
- `scrape_url(url)` - Full Playwright-based scraping with JS rendering
- `parse_html(html)` - Extract main content from HTML
- `extract_metadata(html)` - Extract title, author, date, image

#### RankingMCPServer
- `analyze_relevance(article, interests)` - Relevance scoring (0-1)
- `score_quality(article)` - Content quality evaluation
- `compute_similarity(article1, article2)` - Duplicate detection

#### StorageMCPServer
- `generate_embeddings(articles)` - Jina AI embeddings (1024-dim)
- `store_articles(articles, user_id, job_id)` - PostgreSQL upsert
- `update_indices(article_ids)` - pgvector HNSW index creation

### Agents

Each agent is a specialized Claude instance with access to specific MCP servers:

#### CoordinatorAgent
Orchestrates the entire workflow:
1. Receive user request with interests
2. Delegate to Search Agent
3. Delegate to Extraction Agent
4. Delegate to Ranking Agent
5. Delegate to Storage Agent
6. Return final results

#### SearchAgent
Discovers article URLs across multiple sources

#### ExtractionAgent
Scrapes article content from discovered URLs

#### RankingAgent
Scores and filters articles by relevance and quality

#### StorageAgent
Generates embeddings and persists to PostgreSQL

### Skills (RAG)

Markdown files that guide agent behavior via Claude's system prompt. Each skills file documents:
- Core responsibilities
- Available operations
- Workflow sequence
- Error handling
- Success indicators

## Installation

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

## Environment Configuration

Create `.env` file or set environment variables:

```bash
# Claude API
export ANTHROPIC_API_KEY=sk-ant-...

# Database (PostgreSQL with pgvector)
export DATABASE_URL=postgresql://user:pass@localhost:5432/feeds_curator

# Embeddings (Jina AI)
export JINA_API_KEY=...

# Web Search
export SERPAPI_API_KEY=...
```

## Usage

### Quick Start with AgentFactory

```python
import asyncio
from agents.factory import AgentFactory

async def main():
    # Initialize factory (creates all MCP servers and agents)
    factory = AgentFactory()
    
    # Get coordinator agent
    coordinator = factory.get_coordinator_agent()
    
    # Run feed generation
    result = await coordinator.orchestrate_feed_generation(
        job_id="job-123",
        user_id="user-456",
        interests=["AI", "Startups", "Python"],
    )
    
    print(result)

asyncio.run(main())
```

### Individual Agent Usage

```python
factory = AgentFactory()

# Search for articles
search_agent = factory.get_search_agent()
result = await search_agent.search_for_articles(
    interests=["AI", "ML"],
    job_id="job-123"
)

# Extract content
extraction_agent = factory.get_extraction_agent()
result = await extraction_agent.extract_articles(
    urls=["https://example.com/article1", "https://example.com/article2"],
    job_id="job-123"
)

# Rank articles
ranking_agent = factory.get_ranking_agent()
result = await ranking_agent.rank_articles(
    articles=[...],
    interests=["AI", "ML"],
    job_id="job-123"
)

# Store to database
storage_agent = factory.get_storage_agent()
result = await storage_agent.store_articles(
    articles=[...],
    user_id="user-456",
    job_id="job-123"
)
```

## Agentic Loop Pattern

Each agent follows this pattern:

```
1. Load skills from markdown file
   ↓
2. Build tool definitions from MCP servers
   ↓
3. Call Claude API with system prompt + tools
   ↓
4. Claude response:
   - If tool_use: Execute tool → Return results → Loop to step 3
   - If end_turn: Extract response → Return to caller
```

## Database Schema

### Articles Table

```sql
CREATE TABLE "Article" (
  id TEXT PRIMARY KEY,
  url TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  author TEXT,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  publishedAt TIMESTAMP NOT NULL,
  fetchedAt TIMESTAMP DEFAULT NOW(),
  createdAt TIMESTAMP DEFAULT NOW(),
  updatedAt TIMESTAMP DEFAULT NOW()
);
```

### Article Embeddings (pgvector)

```sql
CREATE TABLE "ArticleEmbedding" (
  id TEXT PRIMARY KEY,
  "articleId" TEXT UNIQUE NOT NULL REFERENCES "Article"(id) ON DELETE CASCADE,
  embedding vector(1024) NOT NULL,  -- Jina 1024-dimensional embedding
  createdAt TIMESTAMP DEFAULT NOW(),
  updatedAt TIMESTAMP DEFAULT NOW()
);

-- HNSW index for efficient vector similarity search
CREATE INDEX idx_article_embedding_vector ON "ArticleEmbedding"
  USING hnsw (embedding vector_cosine_ops)
  WITH (m=16, ef_construction=64);
```

## Feed Generation Workflow

```
Input: job_id, user_id, interests
   ↓
[Coordinator] Send request to Search Agent
   ↓
[Search Agent] Discover 30+ URLs
   ↓
[Coordinator] Send URLs to Extraction Agent (batch 5-10)
   ↓
[Extraction Agent] Scrape content (60-70% success rate)
   ↓
[Coordinator] Send articles to Ranking Agent
   ↓
[Ranking Agent] Score by relevance & quality
   ↓
[Coordinator] Send ranked articles to Storage Agent
   ↓
[Storage Agent] Generate embeddings + store in PostgreSQL
   ↓
Output: Top 20-30 articles with scores and embeddings
```

## Key Technologies

- **Claude 4.5 Sonnet** - Agentic orchestration via tool calling
- **Playwright** - Browser automation for JavaScript-heavy sites
- **PostgreSQL + pgvector** - Vector database with HNSW indexing
- **Jina AI** - 1024-dimensional text embeddings
- **SerpAPI** - Web search API
- **BeautifulSoup** - HTML parsing
- **Psycopg** - PostgreSQL async driver
- **Anthropic SDK** - Claude API integration

## Performance Characteristics

| Stage | Time | Notes |
|-------|------|-------|
| Search | 5-10s | 30+ URLs across web, RSS, crawlers |
| Extraction | 30-60s | Batch processing, 60-70% success rate |
| Ranking | 5-10s | 15-20 articles scored |
| Storage | 10-15s | Embeddings + indexing |
| **Total** | **~60-120s** | Full feed generation |

## Error Handling

All MCP tool responses follow a consistent format:

```python
# Success
{
  "success": True,
  "data": {...}
}

# Failure
{
  "success": False,
  "error": "Human-readable error message"
}
```

Agents handle failures gracefully:
- **Search failures**: Retry with different search strategy
- **Extraction failures**: Continue with successful URLs
- **Ranking failures**: Proceed with available articles
- **Storage failures**: Log and return successfully stored articles

## Logging

Enable debug logging:

```python
import logging

logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)
```

Log output shows agent iterations, tool calls, and results.

## Next Steps (Phase 5+)

1. **Celery Integration** - Queue jobs from Next.js API
2. **Redis Pub/Sub** - Real-time status updates
3. **Worker Scaling** - Multi-process task processing
4. **Caching** - Redis cache for frequently accessed content
5. **Rate Limiting** - Per-user quota management
6. **Monitoring** - Metrics collection and alerting

## Troubleshooting

### PostgreSQL Connection
```
Error: connection refused
→ Check DATABASE_URL env var
→ Verify PostgreSQL is running
→ Ensure pgvector extension is installed
```

### Claude API
```
Error: API key invalid
→ Check ANTHROPIC_API_KEY env var
→ Verify key has sufficient quota
→ Check model availability
```

### Playwright
```
Error: Browser not found
→ Run: playwright install chromium
→ Check disk space for browser binary
```

### Jina Embeddings
```
Error: API key invalid
→ Check JINA_API_KEY env var
→ Verify key on jina.ai dashboard
→ Check API quota
```

## Contributing

Follow the existing patterns:
- MCP servers inherit from `MCPServer` base class
- Agents inherit from `BaseAgent` and use skills markdown
- Tools return consistent `{success, data|error}` format
- Use async/await for all I/O operations

## License

Part of the Feeds Curator AI project.
