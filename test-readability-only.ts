/**
 * Standalone Readability test - no config dependency
 */
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import axios from 'axios';

async function testReadability() {
  const testUrl = 'https://github.blog/2019-03-29-leader-spotlight-erin-spiceland/';
  
  console.log(`Testing Readability extraction from: ${testUrl}\n`);
  
  try {
    // Fetch the page
    const response = await axios.get(testUrl, {
      timeout: 10000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
    
    console.log('✓ Page fetched successfully');
    
    // Parse with JSDOM
    const dom = new JSDOM(response.data, { url: testUrl });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();
    
    if (!article || !article.content) {
      console.log('✗ No content extracted');
      return;
    }
    
    console.log('\n=== Extraction Result ===');
    console.log(`Title: ${article.title}`);
    console.log(`Author: ${article.byline || 'N/A'}`);
    console.log(`Content length: ${article.content.length} characters`);
    console.log(`Excerpt: ${article.excerpt?.substring(0, 100)}...`);
    console.log(`\n✓ Extraction successful!`);
  } catch (error) {
    console.error(`✗ Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

testReadability();
