import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testFlow() {
  console.log('\n🧪 Testing Agent Flow\n');
  
  try {
    // Step 1: Verify DB has articles
    console.log('Step 1: Checking database...');
    const articleCount = await prisma.article.count();
    const embeddingCount = await prisma.articleEmbedding.count();
    console.log(`  ✅ Articles: ${articleCount}`);
    console.log(`  ✅ Embeddings: ${embeddingCount}`);
    
    if (articleCount === 0) {
      console.log('  ❌ No articles in database!');
      process.exit(1);
    }
    
    // Step 2: Check articles by category
    console.log('\nStep 2: Articles by category...');
    const categories = await prisma.article.groupBy({
      by: ['category'],
      _count: true,
    });
    
    for (const cat of categories) {
      console.log(`  - ${cat.category}: ${cat._count} articles`);
    }
    
    // Step 3: Simulate search for each category
    console.log('\nStep 3: Testing search for each category...');
    for (const category of categories) {
      const articles = await prisma.article.findMany({
        where: {
          category: category.category,
        },
        take: 3,
      });
      
      console.log(`  ✅ ${category.category}: Found ${articles.length} articles`);
      articles.forEach(a => {
        console.log(`     - ${a.title}`);
      });
    }
    
    console.log('\n✅ Agent flow test completed\n');
    
  } catch (error) {
    console.error('❌ Error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

testFlow();
