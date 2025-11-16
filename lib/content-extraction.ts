/**
 * Content Extraction Helper
 * Tier 2 strategy: Extract article content from URLs using Readability
 * Falls back to Jina AI if needed (though disabled for free tier preservation)
 */

import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import axios from 'axios';
import { logger } from './logger';

interface ExtractedContent {
  title: string;
  content: string;
  excerpt: string;
  author?: string;
  publishedDate?: string;
  success: boolean;
}

/**
 * Extract content from URL using Mozilla Readability
 * This is the primary method - open source, zero cost, high accuracy
 */
export async function extractContentViaReadability(url: string): Promise<ExtractedContent> {
  const startTime = Date.now();
  
  try {
    console.log(`\n>>> Extracting content via Readability from: ${url}`);
    
    // Fetch the page
    let html: string;
    try {
      const response = await axios.get(url, {
        timeout: 30000, // 30 seconds for slower sites
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });
      html = response.data;
    } catch (fetchError) {
      console.log(`>>> Fetch failed: ${fetchError instanceof Error ? fetchError.message : 'Unknown error'}`);
      logger.warn({
        msg: 'URL fetch failed for Readability extraction',
        url,
        error: fetchError instanceof Error ? fetchError.message : 'Unknown error',
      });
      return { title: '', content: '', excerpt: '', success: false };
    }

    // Parse with JSDOM
    const dom = new JSDOM(html, { url });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    if (!article || !article.content) {
      console.log(`>>> No content extracted from ${url}`);
      return { title: '', content: '', excerpt: '', success: false };
    }

    const extracted: ExtractedContent = {
      title: article.title || '',
      content: article.content || '',
      excerpt: article.excerpt || '',
      success: true,
    };

    console.log(`>>> ✓ Extracted: "${extracted.title.substring(0, 60)}..."`);
    console.log(`>>> Content length: ${extracted.content.length} chars, Time: ${Date.now() - startTime}ms\n`);

    logger.debug({
      msg: 'Content extracted via Readability',
      url,
      titleLength: extracted.title.length,
      contentLength: extracted.content.length,
      elapsedMs: Date.now() - startTime,
    });

    return extracted;
  } catch (error) {
    console.log(`>>> Readability extraction error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    logger.error({
      msg: 'Readability extraction error',
      url,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return { title: '', content: '', excerpt: '', success: false };
  }
}

/**
 * Extract content from URL using Jina AI API
 * Optional fallback - only used if Readability fails
 * Requires JINA_API_KEY environment variable
 * Note: Disabled by default to preserve free tier tokens for embeddings
 */
export async function extractContentViaJina(url: string): Promise<ExtractedContent> {
  const jina_key = process.env.JINA_API_KEY;
  
  if (!jina_key) {
    logger.debug({
      msg: 'Jina API key not configured, skipping Jina extraction',
    });
    return { title: '', content: '', excerpt: '', success: false };
  }

  const startTime = Date.now();
  const extractId = Math.random().toString(36).substr(2, 6);
  
  try {
    console.log(`>>> [JINA ${extractId}] Starting extraction from: ${url}`);
    logger.info({
      msg: 'Starting Jina extraction',
      url,
      extractId,
    });

    // No timeout - let Jina take as long as it needs
    const response = await axios.get(`https://r.jina.ai/${url}`, {
      headers: {
        Authorization: `Bearer ${jina_key}`,
      },
      // timeout removed - allow natural completion
    });

    const markdown = response.data;
    const elapsedMs = Date.now() - startTime;
    
    if (!markdown || markdown.length < 10) {
      console.log(`>>> [JINA ${extractId}] Empty content returned after ${elapsedMs}ms`);
      logger.warn({
        msg: 'Jina returned empty content',
        url,
        elapsedMs,
        extractId,
      });
      return { title: '', content: '', excerpt: '', success: false };
    }

    // Extract title from markdown (usually first heading)
    const titleMatch = markdown.match(/^#\s+(.+)$/m);
    const title = titleMatch ? titleMatch[1] : 'Article';

    console.log(`>>> [JINA ${extractId}] ✓ Success in ${elapsedMs}ms: "${title.substring(0, 60)}..." (${markdown.length} chars)`);

    logger.info({
      msg: 'Jina extraction successful',
      url,
      title: title.substring(0, 80),
      contentLength: markdown.length,
      elapsedMs,
      extractId,
    });

    return {
      title,
      content: markdown,
      excerpt: markdown.substring(0, 200),
      success: true,
    };
  } catch (error) {
    const elapsedMs = Date.now() - startTime;
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    console.log(`>>> [JINA ${extractId}] ✗ Failed after ${elapsedMs}ms: ${errorMsg}`);
    
    logger.warn({
      msg: 'Jina extraction failed',
      url,
      error: errorMsg,
      elapsedMs,
      extractId,
      errorCode: (error as any).code,
      errorStatus: (error as any).response?.status,
    });
    return { title: '', content: '', excerpt: '', success: false };
  }
}

/**
 * Main extraction function - uses Jina Reader API (handles JS, bypasses 403s)
 * Falls back to Readability if Jina fails or API key not available
 */
export async function extractContent(url: string): Promise<ExtractedContent> {
  console.log(`\n>>> === Content Extraction Started ===`);
  console.log(`>>> URL: ${url}\n`);
  
  // Try Jina Reader API first (handles JavaScript, bypasses anti-bot)
  const jina_key = process.env.JINA_API_KEY;
  
  if (jina_key) {
    console.log(`>>> Trying Jina Reader API...`);
    const jinaResult = await extractContentViaJina(url);
    if (jinaResult.success) {
      return jinaResult;
    }
    console.log(`>>> Jina failed, falling back to Readability...`);
  }

  // Fallback to Readability
  const readabilityResult = await extractContentViaReadability(url);
  
  if (readabilityResult.success) {
    return readabilityResult;
  }

  console.log(`>>> All extraction methods failed for: ${url}\n`);
  logger.warn({
    msg: 'Failed to extract content from URL via any method',
    url,
  });

  return { title: '', content: '', excerpt: '', success: false };
}
