/**
 * Debug script: Test agent calls directly with user interests
 * Run with: LOG_LEVEL=trace npx tsx test-agents.ts
 */

// Load .env BEFORE any imports
import { config as dotenvConfig } from 'dotenv';
dotenvConfig();

import { SearchAgent } from '@/lib/ai/agents/search-agent';
import { ContentSourceSelectorAgent } from '@/lib/ai/agents/content-source-selector';
import type { AgentContext } from '@/lib/ai/agents/types';

const interests = ['Bollywood', 'Indian startups', 'Indian food', 'Product engineering', 'AI'];

async function testSearchAgent() {
  console.log('\n=== Testing SearchAgent.executeForInterest() ===\n');
  
  const searchAgent = new SearchAgent();
  
  for (const interest of interests) {
    console.log(`\n>>> Testing interest: "${interest}"`);
    
    const context: Partial<AgentContext> = {
      requestId: 'test-' + interest,
      interests: [interest],
    };
    
    try {
      const result = await searchAgent.executeForInterest(interest, context, true);
      
      if (result.success) {
        console.log(`✓ SearchAgent returned ${result.data?.length || 0} articles`);
        if (result.data && result.data.length > 0) {
          console.log(`  First article: "${result.data[0].title}"`);
        }
      } else {
        console.log(`✗ SearchAgent failed: ${result.error}`);
      }
    } catch (error) {
      console.log(`✗ SearchAgent error: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

async function testContentSourceSelector() {
  console.log('\n\n=== Testing ContentSourceSelectorAgent.selectAndFetch() ===\n');
  
  const cssAgent = new ContentSourceSelectorAgent();
  
  try {
    console.log(`>>> Calling selectAndFetch with interests: ${interests.join(', ')}`);
    
    const result = await cssAgent.selectAndFetch({
      interests,
    });
    
    console.log(`\n✓ ContentSourceSelector completed`);
    console.log(`  Articles fetched: ${result.total_fetched}`);
    console.log(`  Articles deduplicated: ${result.total_deduped}`);
    console.log(`  Articles stored: ${result.total_stored}`);
    console.log(`  Execution time: ${result.execution_time_ms}ms`);
    
    if (result.articles && result.articles.length > 0) {
      console.log(`\n  Sample articles:`);
      result.articles.slice(0, 3).forEach((article, idx) => {
        console.log(`    ${idx + 1}. "${article.title}" from ${article.source}`);
      });
    }
  } catch (error) {
    console.log(`\n✗ ContentSourceSelector error: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function main() {
  console.log('Starting agent tests...\n');
  await testSearchAgent();
  await testContentSourceSelector();
  console.log('\n\nTests completed.\n');
  process.exit(0);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
