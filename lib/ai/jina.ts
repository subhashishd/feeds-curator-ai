/**
 * Jina AI Embeddings API Wrapper
 * Uses Jina AI's embedding model for generating 768-dimensional vectors
 * https://jina.ai/embeddings
 */

import { config } from '@/lib/config';
import { logger } from '@/lib/logger';

const JINA_API_BASE = 'https://api.jina.ai/v1';
const JINA_EMBEDDING_MODEL = 'jina-embeddings-v3'; // 768 dimensions
const MAX_TOKENS_PER_REQUEST = 8192;
const BATCH_SIZE = 10; // Process 10 documents at once

export interface EmbeddingInput {
  text: string;
  metadata?: Record<string, unknown>;
}

export interface EmbeddingResult {
  embedding: number[];
  text: string;
  metadata?: Record<string, unknown>;
}

export interface JinaEmbeddingResponse {
  model: string;
  object: string;
  usage: {
    total_tokens: number;
    prompt_tokens: number;
  };
  data: Array<{
    object: string;
    index: number;
    embedding: number[];
  }>;
}

/**
 * Generate embedding for a single text
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const results = await generateEmbeddings([{ text }]);
  return results[0].embedding;
}

/**
 * Generate embeddings for multiple texts (batched)
 */
export async function generateEmbeddings(
  inputs: EmbeddingInput[]
): Promise<EmbeddingResult[]> {
  if (inputs.length === 0) {
    return [];
  }

  const results: EmbeddingResult[] = [];

  // Process in batches to avoid rate limits
  for (let i = 0; i < inputs.length; i += BATCH_SIZE) {
    const batch = inputs.slice(i, i + BATCH_SIZE);
    const batchResults = await processBatch(batch);
    results.push(...batchResults);
  }

  return results;
}

/**
 * Process a single batch of embeddings
 */
async function processBatch(
  batch: EmbeddingInput[]
): Promise<EmbeddingResult[]> {
  try {
    const response = await fetch(`${JINA_API_BASE}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.JINA_API_KEY}`,
      },
      body: JSON.stringify({
        model: JINA_EMBEDDING_MODEL,
        input: batch.map((item) => truncateText(item.text)),
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Jina API error: ${response.status} - ${error}`);
    }

    const data: JinaEmbeddingResponse = await response.json();

    logger.info({
      msg: 'Generated embeddings batch',
      count: batch.length,
      tokens: data.usage.total_tokens,
    });

    return data.data.map((item, index) => ({
      embedding: item.embedding,
      text: batch[index].text,
      metadata: batch[index].metadata,
    }));
  } catch (error) {
    logger.error({
      msg: 'Failed to generate embeddings',
      error,
      batchSize: batch.length,
    });
    throw error;
  }
}

/**
 * Truncate text to fit within token limits
 * Rough estimation: 1 token ≈ 4 characters
 */
function truncateText(text: string, maxTokens = MAX_TOKENS_PER_REQUEST): string {
  const maxChars = maxTokens * 4;
  if (text.length <= maxChars) {
    return text;
  }

  logger.warn({
    msg: 'Truncating text for embedding',
    originalLength: text.length,
    truncatedLength: maxChars,
  });

  return text.slice(0, maxChars);
}

/**
 * Generate embedding for article content (title + summary + content)
 */
export async function generateArticleEmbedding(
  title: string,
  summary: string,
  content?: string
): Promise<number[]> {
  // Combine title, summary, and optionally content
  // Weight title more heavily by repeating it
  const textForEmbedding = [
    title,
    title, // Repeat title for emphasis
    summary,
    content ? content.slice(0, 1000) : '', // Limit content to first 1000 chars
  ]
    .filter(Boolean)
    .join('\n\n');

  return generateEmbedding(textForEmbedding);
}

/**
 * Generate embedding for user query (for semantic search)
 */
export async function generateQueryEmbedding(query: string): Promise<number[]> {
  return generateEmbedding(query);
}

/**
 * Generate embedding for user preferences (topics/interests)
 */
export async function generatePreferenceEmbedding(
  topics: string[]
): Promise<number[]> {
  // Combine topics into a single text
  const text = topics.join(', ');
  return generateEmbedding(text);
}
