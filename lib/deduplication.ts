/**
 * Client-side article deduplication using localStorage
 * Tracks URLs of articles user has seen to prevent duplicates on refresh
 */

export interface Article {
  url: string;
  [key: string]: any;
}

export class ArticleDeduplication {
  private static STORAGE_KEY = 'seenArticles';
  private static MAX_STORED = 500; // Limit storage size to prevent bloat

  /**
   * Get set of seen article URLs from localStorage
   */
  static getSeenUrls(): Set<string> {
    if (typeof window === 'undefined') return new Set(); // SSR safety
    
    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      return new Set(stored ? JSON.parse(stored) : []);
    } catch (err) {
      console.warn('Failed to read seen articles from localStorage:', err);
      return new Set();
    }
  }

  /**
   * Mark URLs as seen (add to localStorage)
   */
  static markAsSeen(urls: string[]): void {
    if (typeof window === 'undefined') return; // SSR safety
    
    try {
      const seen = this.getSeenUrls();
      urls.forEach(url => seen.add(url));
      
      // Keep only last MAX_STORED URLs to prevent localStorage bloat
      const seenArray = Array.from(seen).slice(-this.MAX_STORED);
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(seenArray));
    } catch (err) {
      console.warn('Failed to save seen articles to localStorage:', err);
    }
  }

  /**
   * Filter out articles that have been seen
   */
  static filterUnseen(articles: Article[]): Article[] {
    const seen = this.getSeenUrls();
    return articles.filter(a => !seen.has(a.url));
  }

  /**
   * Clear all seen articles (useful for testing or user reset)
   */
  static clear(): void {
    if (typeof window === 'undefined') return; // SSR safety
    
    try {
      localStorage.removeItem(this.STORAGE_KEY);
    } catch (err) {
      console.warn('Failed to clear seen articles from localStorage:', err);
    }
  }

  /**
   * Get count of seen articles
   */
  static getSeenCount(): number {
    return this.getSeenUrls().size;
  }
}
