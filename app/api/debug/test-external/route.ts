import { ContentSourceSelectorAgent } from '@/lib/ai/agents/content-source-selector';
import { logger } from '@/lib/logger';
import { NextResponse } from 'next/server';

export async function GET() {
  logger.info('=== Starting external fetch debug test ===');
  
  const agent = new ContentSourceSelectorAgent();
  
  try {
    logger.info('Calling selectAndFetch for Technology');
    const result = await agent.selectAndFetch({
      interests: ['Technology'],
      domain: 'general',
      geography: undefined,
      language: undefined,
    }, 15000);
    
    logger.info('Result received', {
      articlesCount: result.articles?.length || 0,
      totalFetched: result.total_fetched,
      totalDeduped: result.total_deduped,
      totalStored: result.total_stored,
      executionTime: result.execution_time_ms,
    });
    
    if (result.articles && result.articles.length > 0) {
      logger.info(`Got ${result.articles.length} articles`);
      return NextResponse.json({
        success: true,
        articlesCount: result.articles.length,
        articles: result.articles.slice(0, 5),
        result,
      });
    } else {
      logger.warn('NO ARTICLES FETCHED from external sources');
      return NextResponse.json({
        success: false,
        error: 'No articles fetched',
        result,
      });
    }
  } catch (err) {
    logger.error('Test failed', {
      error: err instanceof Error ? err.message : 'Unknown error',
    });
    
    return NextResponse.json({
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error',
    }, { status: 500 });
  }
}
