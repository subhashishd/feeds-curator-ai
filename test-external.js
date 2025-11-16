const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  // Get article distribution by source
  const bySource = await prisma.article.groupBy({
    by: ['source'],
    _count: true,
  });

  console.log('\n=== Articles by Source ===');
  bySource.forEach(s => {
    console.log(`${s.source}: ${s._count}`);
  });

  // Get by sourceType
  const bySourceType = await prisma.article.groupBy({
    by: ['sourceType'],
    _count: true,
  });

  console.log('\n=== Articles by SourceType ===');
  bySourceType.forEach(s => {
    console.log(`${s.sourceType || 'null'}: ${s._count}`);
  });

  // Sample articles
  const articles = await prisma.article.findMany({ take: 3 });
  console.log('\n=== Sample Articles ===');
  articles.forEach(a => {
    console.log(`${a.title.substring(0, 50)} | source: ${a.source} | sourceType: ${a.sourceType}`);
  });

  await prisma.$disconnect();
}

main().catch(console.error);
