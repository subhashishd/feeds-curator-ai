/**
 * Article Merging and Ranking
 * - Deduplicates articles by URL
 * - Ranks by recency and engagement (quick heuristic)
 * - Formats into 3-column layout
 *
 * Note: For more sophisticated ranking, use CurationAgent
 */

import type { Article } from "@/lib/ai/agents/types";

export class ArticleMerger {
  /**
   * Merge and rank articles from multiple interests
   * - Dedup by URL
   * - Rank by recency + engagement
   * - Limit to specified count
   */
  static merge(articles: Article[], limit: number = 20): Article[] {
    // Dedup by URL
    const seen = new Set<string>();
    const unique = articles.filter((article) => {
      if (seen.has(article.url)) return false;
      seen.add(article.url);
      return true;
    });

    // Rank by recency + engagement (fast heuristic)
    const ranked = unique.sort((a, b) => {
      const aScore = this.calculateScore(a);
      const bScore = this.calculateScore(b);
      return bScore - aScore;
    });

    return ranked.slice(0, limit);
  }

  /**
   * Calculate article score based on recency and engagement
   * Formula: 0.7 * recency + 0.3 * engagement
   *
   * Recency: Decays over 7 days
   * Engagement: Upvotes + comments normalized
   */
  private static calculateScore(article: Article): number {
    const now = new Date();
    const publishedAt = new Date(
      article.publishedAt || new Date().toISOString()
    );
    const ageHours =
      (now.getTime() - publishedAt.getTime()) / (1000 * 60 * 60);
    const ageWeeks = ageHours / 168; // 168 hours = 7 days

    // Recency: Higher score for newer articles, decay over 7 days
    const recencyScore = Math.max(0, 1 - ageWeeks);

    // Engagement: Normalize by max expected engagement
    const engagement = (article.upvotes || 0) + (article.comments || 0);
    const maxEngagement = 1000;
    const engagementScore = Math.min(1, engagement / maxEngagement);

    return 0.7 * recencyScore + 0.3 * engagementScore;
  }

  /**
   * Format merged articles into 3-column layout
   * Hero (center) + Left column + Right column
   */
  static formatForLayout(articles: Article[]) {
    if (articles.length === 0) {
      return {
        hero: null,
        left: [],
        right: [],
        remaining: [],
      };
    }

    if (articles.length < 5) {
      return {
        hero: articles[0],
        left: articles.slice(1, 3),
        right: [],
        remaining: [],
      };
    }

    return {
      hero: articles[0],
      left: articles.slice(1, 3),
      right: articles.slice(3, 5),
      remaining: articles.slice(5),
    };
  }
}
