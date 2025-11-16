/**
 * MCP Tool Handlers for Content Sources
 * 
 * Intelligent implementation with:
 * - Web search API for dynamic source discovery
 * - RSS and HTML parsing for content extraction
 * - Deduplication and relevance ranking
 * - Jina embeddings (1024-dim) generation
 * - PostgreSQL storage with pgvector
 * 
 * Claude autonomously decides which sources to fetch based on interests.
 */

import axios from 'axios';
import * as cheerio from 'cheerio';
import Parser from 'rss-parser';
import { prisma } from '@/lib/db/postgres';
import { generateEmbeddings } from '@/lib/ai/jina';
import { config } from '@/lib/config';
import { logger } from '@/lib/logger';
import type { SearchResult, StoreArticlesResult, MCPToolResult } from '@/lib/mcp/types';

const RSS_PARSER = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
});

const MAX_RETRIES = 3;
const RETRY_DELAY = 1000; // ms
const HTTP_TIMEOUT = 30000; // ms - increased from 10s to 30s for slower sites
const SEARCH_RESULTS_LIMIT = 5; // Number of sources to try

/**
 * Handler: fetch_content
 * Simplified: Web search for article URLs -> Extract content -> Return
 * No RSS feeds, no sitemap parsing, no homepage scraping
 */
export async function handleFetchContent(input: any): Promise<MCPToolResult<any>> {
  const startTime = Date.now();
  const batchId = Math.random().toString(36).substr(2, 9);
  
  try {
    const { query, category, limit = 10 } = input;

    console.log(`\n>>> [BATCH ${batchId}] Starting fetch_content for: "${query}"`);
    logger.info({
      msg: 'Fetching articles via web search',
      query,
      limit,
      batchId,
    });

    // Step 1: Web search for article URLs
    const searchQuery = `${query} article OR blog`;
    const searchStartTime = Date.now();
    const searchResults = await performWebSearch(searchQuery, limit);
    const searchDuration = Date.now() - searchStartTime;

    console.log(`>>> [BATCH ${batchId}] Web search completed in ${searchDuration}ms: ${searchResults.length} results`);
    logger.info({
      msg: 'Web search completed',
      query,
      resultsFound: searchResults.length,
      durationMs: searchDuration,
      batchId,
    });

    if (searchResults.length === 0) {
      console.log(`>>> [BATCH ${batchId}] No search results found\n`);
      return { success: true, data: [] };
    }

    // Step 2: Extract content from each URL in parallel (NOT sequentially)
    const { extractContent } = await import('@/lib/content-extraction');
    
    console.log(`>>> [BATCH ${batchId}] Starting parallel extraction of ${searchResults.length} URLs...`);
    const extractionStartTime = Date.now();
    
    const extractionPromises = searchResults.map((result, idx) => {
      const urlStartTime = Date.now();
      return extractContent(result.link)
        .then(extracted => {
          const urlDuration = Date.now() - urlStartTime;
          if (!extracted.success || !extracted.title) {
            console.log(`  [${idx+1}/${searchResults.length}] ✗ Failed (${urlDuration}ms): ${result.link}`);
            logger.debug({ 
              msg: 'Extraction failed - no content', 
              url: result.link,
              durationMs: urlDuration,
              batchId,
            });
            return null;
          }
          console.log(`  [${idx+1}/${searchResults.length}] ✓ Success (${urlDuration}ms): "${extracted.title.substring(0, 40)}..."`);
          // Clean up content - use excerpt if available, otherwise trim content
          let summary = extracted.excerpt || extracted.content?.slice(0, 300) || '';
          
          // Remove HTML tags
          summary = summary
            .replace(/<[^>]+>/g, '') // Remove all HTML tags
            .replace(/&nbsp;/g, ' ')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            // Remove markdown formatting if present
            .replace(/^#+\s+/gm, '') // Remove markdown headings
            .replace(/\*\*(.+?)\*\*/g, '$1') // Remove bold
            .replace(/\*(.+?)\*/g, '$1') // Remove italic
            .replace(/\[(.+?)\]\(.+?\)/g, '$1') // Remove links
            .replace(/\n\n+/g, ' ') // Replace multiple newlines with single space
            .trim();
          
          // Ensure it's not too long
          if (summary.length > 300) {
            summary = summary.substring(0, 300) + '...';
          }
          
          return {
            id: result.link,
            title: extracted.title,
            summary: summary, // Only use cleaned summary, not full content
            content: summary, // Store only summary to save space
            url: result.link,
            author: extracted.author,
            source: new URL(result.link).hostname,
            category: category || 'general',
            tags: [category || 'general'],
            publishedAt: extracted.publishedDate || new Date().toISOString(),
            upvotes: 0,
            comments: 0,
          };
        })
        .catch(err => {
          const urlDuration = Date.now() - urlStartTime;
          console.log(`  [${idx+1}/${searchResults.length}] ✗ Exception (${urlDuration}ms): ${result.link} - ${err instanceof Error ? err.message : 'Unknown'}`);
          logger.warn({ 
            msg: 'Extraction exception', 
            url: result.link,
            error: err instanceof Error ? err.message : 'Unknown',
            durationMs: urlDuration,
            batchId,
          });
          return null;
        });
    });

    // Wait for all extractions in parallel
    const extractedResults = await Promise.allSettled(extractionPromises);
    const extractionDuration = Date.now() - extractionStartTime;
    
    const articles = extractedResults
      .map((result, idx) => result.status === 'fulfilled' ? result.value : null)
      .filter(a => a !== null);

    console.log(`>>> [BATCH ${batchId}] Extraction complete in ${extractionDuration}ms: ${articles.length}/${searchResults.length} successful`);
    logger.info({
      msg: 'Article extraction completed',
      query,
      totalSearched: searchResults.length,
      successfulExtractions: articles.length,
      extractionDurationMs: extractionDuration,
      totalBatchDurationMs: Date.now() - startTime,
      batchId,
    });

    return {
      success: true,
      data: articles,
    };
  } catch (error) {
    logger.error({
      msg: 'fetch_content handler error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Discover sources via web search API
 * Uses configured API (Serper or SerpAPI) to find relevant sources
 */
async function discoverSourcesViaWebSearch(
  query: string,
  category: string,
  geography: string | undefined,
  limit: number
): Promise<Array<{ domain: string; type: 'rss' | 'html'; url?: string }>> {
  if (!config.WEB_SEARCH_API_KEY) {
    logger.warn('Web search API key not configured, using fallback sources');
    return getFallbackSources(category);
  }

  try {
    // Build search query
    let searchQuery = query;
    if (category) searchQuery += ` ${category}`;
    if (geography) searchQuery += ` ${geography}`;
    searchQuery += ' news blog article'; // Favor content-rich sites

    logger.debug({
      msg: 'Web search query',
      searchQuery,
    });

    // Perform web search
    const searchResults = await performWebSearch(searchQuery, limit);
    
    console.log('\n>>> Web search completed');
    console.log(`>>> Query: "${searchQuery}"`);
    console.log(`>>> Results: ${searchResults.length}`);
    if (searchResults.length > 0) {
      searchResults.slice(0, 3).forEach((r, i) => {
        console.log(`>>>   ${i+1}. ${r.title} (${r.link})`);
      });
    }
    console.log('');
    
    logger.info({
      msg: 'Web search returned results',
      searchQuery,
      resultCount: searchResults.length,
      results: searchResults.slice(0, 3).map(r => ({ title: r.title, link: r.link })),
    });

    // Extract unique domains
    const domains = new Set<string>();
    const sources: Array<{ domain: string; type: 'rss' | 'html'; url?: string }> = [];

    for (const result of searchResults) {
      try {
        const url = new URL(result.link);
        const domain = url.hostname;

        if (!domains.has(domain)) {
          domains.add(domain);

          // Determine source type
          let type: 'rss' | 'html' = 'html';
          if (
            result.link.includes('/feed') ||
            result.link.includes('/rss') ||
            result.link.endsWith('.xml')
          ) {
            type = 'rss';
          }

          sources.push({
            domain,
            type,
            url: result.link,
          });
        }
      } catch (error) {
        logger.debug('Failed to parse search result URL', { link: result.link });
      }
    }

    return sources.length > 0 ? sources : getFallbackSources(category);
  } catch (error) {
    logger.error({
      msg: 'Source discovery error',
      error,
    });

    return getFallbackSources(category);
  }
}

/**
 * Perform web search using configured API
 * Exported for use in SearchAgent for fast web search fallback
 */
export async function performWebSearch(
  query: string,
  limit: number
): Promise<Array<{ title: string; link: string; snippet: string }>> {
  const apiType = config.WEB_SEARCH_API_TYPE;

  if (apiType === 'serper') {
    return await searchWithSerper(query, limit);
  } else if (apiType === 'serpapi') {
    return await searchWithSerpAPI(query, limit);
  }

  logger.warn('Unknown web search API type', { apiType });
  return [];
}

/**
 * Search using Serper API
 */
async function searchWithSerper(
  query: string,
  limit: number
): Promise<Array<{ title: string; link: string; snippet: string }>> {
  try {
    const response = await axios.post(
      'https://google.serper.dev/search',
      { q: query, num: limit, gl: 'us', hl: 'en' },
      {
        headers: {
          'X-API-KEY': config.WEB_SEARCH_API_KEY,
          'Content-Type': 'application/json',
        },
        timeout: HTTP_TIMEOUT,
      }
    );

    return (response.data.organic || []).map((result: any) => ({
      title: result.title || '',
      link: result.link || '',
      snippet: result.snippet || '',
    }));
  } catch (error) {
    logger.error({
      msg: 'Serper API error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Search using SerpAPI
 */
async function searchWithSerpAPI(
  query: string,
  limit: number
): Promise<Array<{ title: string; link: string; snippet: string }>> {
  try {
    const response = await axios.get('https://serpapi.com/search', {
      params: {
        q: query,
        num: limit,
        api_key: config.WEB_SEARCH_API_KEY,
      },
      timeout: HTTP_TIMEOUT,
    });

    return (response.data.organic_results || []).map((result: any) => ({
      title: result.title || '',
      link: result.link || '',
      snippet: result.snippet || '',
    }));
  } catch (error) {
    logger.error({
      msg: 'SerpAPI error',
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    throw error;
  }
}

/**
 * Fallback sources by category
 */
function getFallbackSources(
  category?: string
): Array<{ domain: string; type: 'rss' | 'html' }> {
  const fallbacks: Record<string, Array<{ domain: string; type: 'rss' | 'html' }>> = {
    technology: [
      { domain: 'news.ycombinator.com', type: 'rss' },
      { domain: 'medium.com', type: 'rss' },
      { domain: 'dev.to', type: 'html' },
    ],
    cooking: [
      { domain: 'seriouseats.com', type: 'html' },
      { domain: 'medium.com', type: 'rss' },
    ],
    sports: [
      { domain: 'espn.com', type: 'html' },
      { domain: 'reddit.com', type: 'html' },
    ],
    business: [
      { domain: 'bloomberg.com', type: 'html' },
      { domain: 'reuters.com', type: 'rss' },
    ],
    general: [
      { domain: 'bbc.com', type: 'rss' },
      { domain: 'reuters.com', type: 'rss' },
      { domain: 'medium.com', type: 'rss' },
    ],
  };

  return fallbacks[category || 'general'] || fallbacks.general;
}

/**
 * Fetch articles from a discovered source
 */
async function fetchFromSource(
  source: { domain: string; type: 'rss' | 'html'; url?: string },
  query: string,
  limit: number
): Promise<SearchResult[]> {
  if (source.type === 'rss') {
    return await fetchFromRSSFeed(source.domain, source.url, query, limit);
  } else {
    return await fetchFromWebsite(source.domain, source.url, query, limit);
  }
}

/**
 * Fetch from RSS feed with retry logic
 */
async function fetchFromRSSFeed(
  domain: string,
  baseUrl: string | undefined,
  query: string,
  limit: number
): Promise<SearchResult[]> {
  // Try comprehensive list of RSS feed patterns
  const possibleRSSUrls = [
    baseUrl,
    // Standard RSS endpoints
    `https://${domain}/feed`,
    `https://${domain}/rss`,
    `https://${domain}/feed.xml`,
    `https://${domain}/rss.xml`,
    `https://${domain}/index.xml`,
    `https://${domain}/feeds/rss`,
    `https://${domain}/atom.xml`,
    // WordPress-style
    `https://${domain}/wp-rss2.php`,
    `https://${domain}/?feed=rss2`,
    // Category-specific (for news sites)
    `https://${domain}/news/feed`,
    `https://${domain}/blog/feed`,
    `https://${domain}/articles/feed`,
    // Common subdomain patterns
    `https://feeds.${domain}`,
    `https://rss.${domain}`,
  ].filter(Boolean) as string[];

  logger.debug({
    msg: 'fetchFromRSSFeed starting',
    domain,
    possibleRSSUrls,
  });

  for (const rssUrl of possibleRSSUrls) {
    try {
      logger.debug({
        msg: 'Trying RSS URL',
        rssUrl,
      });
      const feed = await RSS_PARSER.parseURL(rssUrl);

      const articles = (feed.items || [])
        .filter(
          (item: any) =>
            !query ||
            item.title?.toLowerCase().includes(query.toLowerCase()) ||
            item.content?.toLowerCase().includes(query.toLowerCase()) ||
            item.description?.toLowerCase().includes(query.toLowerCase())
        )
        .slice(0, limit)
        .map((item: any) => ({
          id: item.guid || item.link || '',
          title: item.title || '',
          summary:
            item.contentSnippet ||
            item.content?.slice(0, 300) ||
            item.description?.slice(0, 300) ||
            '',
          url: item.link || '',
          author: item.creator || item.author || undefined,
          source: domain,
          category: 'general',
          tags: [domain],
          publishedAt: item.pubDate || new Date().toISOString(),
          upvotes: 0,
          comments: 0,
        }));

      if (articles.length > 0) {
        return articles;
      }
    } catch (error) {
      logger.debug('RSS URL failed', { rssUrl, error: error instanceof Error ? error.message : 'Unknown' });
    }
  }

  return [];
}

/**
 * Discover article URLs from a domain using sitemap.xml and homepage link scraping
 */
async function discoverArticleUrls(domain: string, limit: number = 5): Promise<string[]> {
  const articleUrls: string[] = [];
  
  // Try sitemap.xml
  try {
    const sitemapUrl = `https://${domain}/sitemap.xml`;
    const response = await axios.get(sitemapUrl, { timeout: 5000 });
    const $ = cheerio.load(response.data, { xmlMode: true });
    $('url > loc').each((i, el) => {
      if (articleUrls.length >= limit) return false;
      const url = $(el).text();
      // Filter for article-like URLs
      if (/\/(article|post|blog|news|story)\//.test(url)) {
        articleUrls.push(url);
      }
    });
    
    if (articleUrls.length > 0) {
      logger.info({ msg: 'Discovered URLs from sitemap.xml', domain, count: articleUrls.length });
    }
  } catch (e) {
    logger.debug({ msg: 'Sitemap parsing failed', domain });
  }
  
  // Try homepage article link scraping if not enough from sitemap
  if (articleUrls.length < limit) {
    try {
      const homepage = await axios.get(`https://${domain}`, { timeout: 5000 });
      const $ = cheerio.load(homepage.data);
      
      // Look for article links in common patterns
      $('article a[href], .article a[href], .post a[href], h2 a[href], h3 a[href]')
        .slice(0, limit * 2)
        .each((i, el) => {
          if (articleUrls.length >= limit) return false;
          const href = $(el).attr('href');
          if (href && !href.startsWith('#') && !href.includes('javascript:')) {
            try {
              const fullUrl = new URL(href, `https://${domain}`).href;
              // Filter out non-article URLs (e.g., category pages, about pages)
              if (!articleUrls.includes(fullUrl) && 
                  !fullUrl.includes('/category/') &&
                  !fullUrl.includes('/tag/') &&
                  !fullUrl.includes('/about') &&
                  !fullUrl.includes('/contact')) {
                articleUrls.push(fullUrl);
              }
            } catch (err) {
              // Invalid URL, skip
            }
          }
        });
      
      if (articleUrls.length > 0) {
        logger.info({ msg: 'Discovered URLs from homepage links', domain, count: articleUrls.length });
      }
    } catch (e) {
      logger.debug({ msg: 'Homepage link scraping failed', domain });
    }
  }
  
  return articleUrls.slice(0, limit);
}

/**
 * Fetch from website via content extraction (Tier 2 strategy)
 * Uses Mozilla Readability for accurate article extraction (zero-cost, high accuracy)
 * First tries to discover specific article URLs, then falls back to homepage
 */
async function fetchFromWebsite(
  domain: string,
  baseUrl: string | undefined,
  query: string,
  limit: number
): Promise<SearchResult[]> {
  try {
    const url = baseUrl || `https://${domain}`;
    
    console.log(`\n>>> Fetching website: ${domain}`);
    console.log(`>>> URL: ${url}`);

    // Import extraction helper dynamically to avoid circular dependencies
    const { extractContent } = await import('@/lib/content-extraction');
    
    // Step 1: Try discovering article URLs first (avoids homepage CSS parsing errors)
    const discoveredUrls = await discoverArticleUrls(domain, limit);
    
    if (discoveredUrls.length > 0) {
      console.log(`>>> Discovered ${discoveredUrls.length} article URLs, extracting content...`);
      
      // Extract from discovered articles in parallel
      const extractionPromises = discoveredUrls.map(async (articleUrl) => {
        try {
          return await extractContent(articleUrl);
        } catch (err) {
          logger.debug({
            msg: 'Article extraction failed',
            url: articleUrl,
            error: err instanceof Error ? err.message : 'Unknown',
          });
          return { success: false };
        }
      });
      
      const results = await Promise.allSettled(extractionPromises);
      const articles: SearchResult[] = results
        .filter((r): r is PromiseFulfilledResult<any> => 
          r.status === 'fulfilled' && r.value.success && 'title' in r.value && !!r.value.title)
        .map((r) => {
          const extracted = r.value;
          return {
            id: extracted.url || '',
            title: extracted.title || '',
            summary: extracted.excerpt || extracted.textContent?.slice(0, 300) || '',
            url: extracted.url || '',
            author: extracted.author,
            source: domain,
            category: 'general',
            tags: [domain],
            publishedAt: extracted.publishedTime || new Date().toISOString(),
            upvotes: 0,
            comments: 0,
          };
        });
      
      if (articles.length > 0) {
        console.log(`>>> ✓ Extracted ${articles.length} articles from discovered URLs`);
        return articles;
      }
    }
    
    // Step 2: Fallback to homepage extraction if no articles discovered
    console.log(`>>> No article URLs discovered, trying homepage extraction...`);
    const extracted = await extractContent(url);

    if (!extracted.success || !extracted.title) {
      console.log(`>>> No content extracted from ${domain}`);
      logger.warn({
        msg: 'Website content extraction failed',
        domain,
        url,
      });
      return [];
    }

    // Note: We don't filter homepages by query because:
    // 1. Homepages are discovered via web search for the category
    // 2. The main article on a homepage may not contain exact query keywords
    // 3. RSS feeds and web search handle query-specific filtering
    // Website extraction is about getting ANY relevant content from the source

    // Create single article from extracted content
    // Note: Homepage usually only has one main article; more URLs can be discovered via web search
    const article: SearchResult = {
      id: url,
      title: extracted.title,
      summary: extracted.excerpt || extracted.content.substring(0, 300),
      url,
      author: extracted.author,
      source: domain,
      category: 'general',
      tags: [domain],
      publishedAt: extracted.publishedDate || new Date().toISOString(),
      upvotes: 0,
      comments: 0,
    };

    console.log(`>>> ✓ Article extracted: "${article.title.substring(0, 50)}..."\n`);

    logger.info({
      msg: 'Website content extracted successfully',
      domain,
      url,
      titleLength: article.title.length,
      summaryLength: article.summary.length,
    });

    return [article];
  } catch (error) {
    console.log(`>>> Website extraction error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    logger.error({
      msg: 'Website extraction error',
      domain,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    // Don't throw - just return empty array to try other sources
    return [];
  }
}

/**
 * Handler: deduplicate_and_rank
 * Remove duplicates and rank by relevance to user interests
 */
export async function handleDeduplicateAndRank(input: any): Promise<MCPToolResult<any>> {
  try {
    const { articles, user_interests } = input;

    logger.info({
      msg: 'MCP Handler: deduplicate_and_rank',
      articleCount: articles.length,
      interests: user_interests,
    });

    // Deduplicate by URL
    const seen = new Set<string>();
    const unique: SearchResult[] = [];

    for (const article of articles) {
      if (!seen.has(article.url)) {
        seen.add(article.url);
        unique.push(article);
      }
    }

    // Rank by relevance to interests
    const ranked = unique.map((article) => {
      const text = `${article.title} ${article.summary}`.toLowerCase();
      let score = 0;

      for (const interest of user_interests) {
        const interestLower = interest.toLowerCase();
        if (text.includes(interestLower)) {
          score += 0.2; // Found exact match
        } else if (text.includes(interestLower.split(' ')[0])) {
          score += 0.1; // Found partial match
        }
      }

      return {
        ...article,
        similarity: Math.min(1, 0.4 + score), // Base score 0.4 + keyword matches
      };
    });

    ranked.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));

    logger.info({
      msg: 'Deduplication completed',
      originalCount: articles.length,
      uniqueCount: unique.length,
      deduplicatedCount: articles.length - unique.length,
    });

    return {
      success: true,
      data: {
        articles: ranked,
        deduped_count: articles.length - unique.length,
        total_unique: unique.length,
      },
    };
  } catch (error) {
    logger.error({
      msg: 'deduplicate_and_rank handler error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Handler: generate_embeddings
 * Generate 1024-dim vectors via Jina API
 */
export async function handleGenerateEmbeddings(input: any): Promise<MCPToolResult<any>> {
  try {
    const { articles, batch_size = 10 } = input;

    console.log(`>>> [EMBEDDINGS] Starting generation for ${articles.length} articles`);
    logger.info({
      msg: 'MCP Handler: generate_embeddings',
      articleCount: articles.length,
      batchSize: batch_size,
    });

    // Prepare texts for embedding
    const textsToEmbed = articles.map(
      (a: SearchResult) => `${a.title}. ${a.summary || ''}`
    );

    console.log(`>>> [EMBEDDINGS] Calling Jina for ${textsToEmbed.length} articles...`);
    
    // Generate embeddings via Jina
    const embeddingResults = await generateEmbeddings(
      textsToEmbed.map((text: string) => ({ text }))
    );

    console.log(`>>> [EMBEDDINGS] Jina returned ${embeddingResults.length} embeddings`);

    // Attach embeddings to articles
    const articlesWithEmbeddings = articles.map(
      (article: SearchResult, index: number) => ({
        ...article,
        embedding: embeddingResults[index]?.embedding || new Array(1024).fill(0),
      })
    );

    console.log(`>>> [EMBEDDINGS] ✓ Generated embeddings for ${articlesWithEmbeddings.length} articles`);
    logger.info({
      msg: 'Embeddings generated',
      count: articlesWithEmbeddings.length,
      successfulEmbeddings: embeddingResults.filter((r: any) => r?.embedding).length,
    });

    return {
      success: true,
      data: {
        articles: articlesWithEmbeddings,
        embeddings_generated: articlesWithEmbeddings.length,
      },
    };
  } catch (error) {
    logger.error({
      msg: 'generate_embeddings handler error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Handler: store_articles
 * Persist articles with embeddings to PostgreSQL
 */
export async function handleStoreArticles(
  input: any
): Promise<MCPToolResult<StoreArticlesResult>> {
  try {
    const { articles, source_label } = input;

    console.log(`>>> [STORE] Starting store_articles for ${articles.length} articles (source: ${source_label})`);
    logger.info({
      msg: 'MCP Handler: store_articles',
      articleCount: articles.length,
      sourceLabel: source_label,
    });

    // Check for existing URLs to avoid duplicates
    const urls = articles.map((a: any) => a.url);
    const existing = await prisma.article.findMany({
      where: { url: { in: urls } },
      select: { url: true },
    });

    const existingUrls = new Set(existing.map((a) => a.url));
    const toStore = articles.filter((a: any) => !existingUrls.has(a.url));

    console.log(`>>> [STORE] Existing: ${existing.length}, to store: ${toStore.length}, duplicates: ${articles.length - toStore.length}`);

    if (toStore.length === 0) {
      console.log(`>>> [STORE] All articles are duplicates, skipping`);
      logger.info({
        msg: 'No new articles to store (all duplicates)',
        skippedCount: articles.length,
      });

      return {
        success: true,
        data: {
          stored_count: 0,
          skipped_count: articles.length,
          source: source_label,
        },
      };
    }

    // Store articles in database
    console.log(`>>> [STORE] Creating ${toStore.length} articles in database...`);
    const result = await prisma.article.createMany({
      data: toStore.map((article: any) => ({
        title: article.title,
        summary: article.summary || '',
        url: article.url,
        author: article.author || null,
        source: source_label,
        category: article.category || 'general',
        tags: article.tags || [],
        publishedAt: article.publishedAt ? new Date(article.publishedAt) : new Date(),
        upvotes: article.upvotes || 0,
        comments: article.comments || 0,
        embedding: article.embedding, // pgvector stores as vector type
        sourceType: article.sourceType || 'database',        // Preserve source tracking
        confidenceLevel: article.confidenceLevel ?? 1.0,     // Preserve confidence level
      })),
      skipDuplicates: true,
    });

    console.log(`>>> [STORE] ✓ Successfully stored ${result.count} articles to database`);
    logger.info({
      msg: 'Articles stored',
      storedCount: result.count,
      skippedCount: articles.length - result.count,
    });

    return {
      success: true,
      data: {
        stored_count: result.count,
        skipped_count: articles.length - result.count,
        source: source_label,
      },
    };
  } catch (error) {
    logger.error({
      msg: 'store_articles handler error',
      error,
      input,
    });

    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
