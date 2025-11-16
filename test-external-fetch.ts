import { ContentSourceSelectorAgent } from '@/lib/ai/agents/content-source-selector';
import { logger } from '@/lib/logger';

async function testExternalFetch() {
  logger.info('=== Testing ContentSourceSelectorAgent ===');
  
  const agent = new ContentSourceSelectorAgent();
  
  try {
    logger.info('Starting selectAndFetch with Technology interest');
    const result = await agent.selectAndFetch({
      interests: ['Technology'],
      domain: 'general',
      geography: undefined,
      language: undefined,
    }, 15000); // 15 second timeout
    
    logger.info('selectAndFetch completed', {
      articlesCount: result.articles?.length || 0,
      totalFetched: result.total_fetched,
      totalDeduped: result.total_deduped,
      totalStored: result.total_stored,
      executionTime: result.execution_time_ms,
    });
    
    if (result.articles && result.articles.length > 0) {
      logger.info('Sample articles:', {
        count: result.articles.length,
        firstArticle: result.articles[0],
      });
    } else {
      logger.warn('NO ARTICLES FETCHED');
    }
  } catch (err) {
    logger.error('Test failed', {
      error: err instanceof Error ? err.message : 'Unknown error',
      stack: err instanceof Error ? err.stack : undefined,
    });
  }
}

testExternalFetch();
