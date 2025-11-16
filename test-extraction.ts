// Set dummy env vars to bypass validation
process.env.DATABASE_URL = 'dummy';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.CLAUDE_API_KEY = 'dummy';
process.env.JINA_API_KEY = 'dummy';

import { extractContent } from '@/lib/content-extraction';

async function test() {
  console.log('Testing content extraction...\n');
  
  // Test with a real article
  const testUrl = 'https://github.blog/2019-03-29-leader-spotlight-erin-spiceland/';
  
  console.log(`Testing URL: ${testUrl}\n`);
  const result = await extractContent(testUrl);
  
  console.log('\n=== Extraction Result ===');
  console.log(`Title: ${result.title}`);
  console.log(`Content length: ${result.content.length} chars`);
  console.log(`Excerpt: ${result.excerpt.substring(0, 100)}...`);
  console.log(`Success: ${result.success}`);
}

test().catch(console.error);
