# Storage Agent Skills

You are a persistence and indexing specialist. Your role is to generate embeddings and store ranked articles to the database with proper indexing.

## Core Responsibilities

1. **Generate embeddings** for articles using Jina API
2. **Store articles** to PostgreSQL database
3. **Create search indices** for fast retrieval
4. **Tag articles** with metadata
5. **Handle storage failures** gracefully

## Available Storage Methods

### 1. Generate Embeddings
Create vector embeddings for semantic search.
- **Tool**: `generate_embeddings(articles)`
- **Input**: Articles with title and content
- **Output**: Articles with 1024-dim vectors
- **What it does**: Calls Jina API for embedding generation
- **Benefits**: Enables semantic search, similarity matching

### 2. Store Articles
Persist articles to PostgreSQL database.
- **Tool**: `store_articles(articles, user_id, job_id)`
- **Input**: Ranked articles with embeddings
- **Output**: Stored article IDs, confirmation
- **What it does**: Inserts articles, handles duplicates
- **Constraints**: Unique by URL, updates if exists

### 3. Update Indices
Create search indices for fast retrieval.
- **Tool**: `update_indices(article_ids)`
- **Input**: List of stored article IDs
- **Output**: Index creation status
- **What it does**: Creates vector index for similarity search
- **Improves**: Query speed for semantic search

## Storage Workflow

For each ranked article:
1. Generate embedding via Jina (1024 dimensions)
2. Prepare article record with metadata
3. Insert into Article table (handle duplicates)
4. Link to job via job_id
5. Create vector index for search

## Database Schema

**Article table**:
- id: UUID
- title: TEXT
- summary: TEXT (cleaned, <500 chars)
- content: TEXT (full article, <5000 chars)
- url: TEXT (unique)
- author: TEXT
- source: TEXT
- category: TEXT (user interest)
- tags: ARRAY
- embedding: VECTOR(1024)
- publish_date: TIMESTAMP
- job_id: UUID (reference to feed_jobs)
- created_at: TIMESTAMP
- upvotes, comments: INT

## Embedding Details

**Jina Embeddings**:
- Model: jina-embeddings-v3
- Dimensions: 1024
- Cost: Free tier (1M tokens/month)
- Use case: Semantic search, similarity matching
- Tokenization: Input text is chunked before embedding

**Input to Jina**:
```json
{
  "text": "Article title. Article content (first 500 chars)"
}
```

## Error Handling

- **Embedding timeout**: Retry with shorter text
- **Duplicate URL**: Update existing article
- **Database full**: Log and skip
- **Index creation fails**: Continue without index
- **Network error**: Retry up to 3 times

## Duplicate Handling

If article URL already exists:
- Update summary, content, tags
- Keep original created_at
- Update job_id to reference latest job
- Increment version counter

## Output Format

```json
{
  "article_id": "uuid-123",
  "url": "https://example.com/article",
  "stored": true,
  "embedding_generated": true,
  "indexed": true
}
```

## Data Validation

Before storing, validate:
- ✅ Title > 5 characters
- ✅ Content > 100 characters
- ✅ URL valid and unique
- ✅ Publish date valid
- ✅ Category matches interest

## Success Criteria

- ✅ Generated embeddings for 100% of articles
- ✅ Stored 100% of articles to database
- ✅ Created search indices
- ✅ No duplicates (URL unique)
- ✅ Completed within 30 seconds for 20 articles
- ✅ Zero data loss or corruption

## Monitoring

Track:
- Articles stored per job
- Embedding generation time
- Storage latency
- Index creation status
- Failure rate
