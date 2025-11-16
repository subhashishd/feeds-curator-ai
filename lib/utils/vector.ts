/**
 * Vector utility functions for working with embeddings
 */

/**
 * Calculate cosine similarity between two vectors
 * Returns value between -1 and 1 (1 = identical, 0 = orthogonal, -1 = opposite)
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error('Vectors must have the same length');
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i]! * b[i]!;
    magnitudeA += a[i]! * a[i]!;
    magnitudeB += b[i]! * b[i]!;
  }

  magnitudeA = Math.sqrt(magnitudeA);
  magnitudeB = Math.sqrt(magnitudeB);

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  return dotProduct / (magnitudeA * magnitudeB);
}

/**
 * Normalize a vector to unit length
 */
export function normalizeVector(vector: number[]): number[] {
  const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
  
  if (magnitude === 0) {
    return vector;
  }
  
  return vector.map((val) => val / magnitude);
}

/**
 * Calculate weighted average of vectors
 * Useful for updating user preference embeddings
 */
export function weightedAverage(
  vectors: number[][],
  weights: number[]
): number[] {
  if (vectors.length !== weights.length) {
    throw new Error('Number of vectors must match number of weights');
  }

  if (vectors.length === 0) {
    throw new Error('At least one vector is required');
  }

  const dimensions = vectors[0]!.length;
  const result = new Array(dimensions).fill(0);

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  for (let i = 0; i < vectors.length; i++) {
    const vector = vectors[i]!;
    const weight = weights[i]! / totalWeight;

    for (let j = 0; j < dimensions; j++) {
      result[j] += vector[j]! * weight;
    }
  }

  return result;
}

/**
 * Update user preference embedding with new article embedding
 * Uses exponential moving average (90% old, 10% new)
 */
export function updatePreferenceEmbedding(
  currentEmbedding: number[] | null,
  newEmbedding: number[],
  alpha: number = 0.1 // Weight for new embedding
): number[] {
  if (!currentEmbedding) {
    return newEmbedding;
  }

  if (currentEmbedding.length !== newEmbedding.length) {
    throw new Error('Embeddings must have the same dimensions');
  }

  return currentEmbedding.map((val, idx) => 
    val * (1 - alpha) + newEmbedding[idx]! * alpha
  );
}

/**
 * Find top K most similar vectors
 */
export function findTopKSimilar(
  queryVector: number[],
  candidates: Array<{ id: string; embedding: number[] }>,
  k: number,
  threshold: number = 0.0
): Array<{ id: string; similarity: number }> {
  const similarities = candidates.map((candidate) => ({
    id: candidate.id,
    similarity: cosineSimilarity(queryVector, candidate.embedding),
  }));

  return similarities
    .filter((item) => item.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);
}
