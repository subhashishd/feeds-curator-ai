/**
 * Prisma Seed Script
 * Populate database with sample articles for testing
 */

import { PrismaClient } from '@prisma/client';
import { generateEmbedding } from '@/lib/ai/jina';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

// Sample articles for testing
const sampleArticles = [
  {
    title: 'Getting Started with AI: A Beginner\'s Guide',
    summary: 'Learn the fundamentals of artificial intelligence and machine learning in this comprehensive guide.',
    content: 'Artificial intelligence is transforming how we work and live. This guide covers the basics of AI, machine learning, and deep learning. We\'ll explore key concepts, tools, and real-world applications. Whether you\'re a complete beginner or looking to deepen your knowledge, this article provides a solid foundation.',
    author: 'Sarah Chen',
    source: 'medium',
    category: 'AI',
    tags: ['ai', 'beginner', 'machine-learning', 'tutorial'],
    upvotes: 234,
    comments: 45,
  },
  {
    title: 'The Future of Web Development: 2025 Trends',
    summary: 'Discover the emerging technologies and trends shaping web development in 2025.',
    content: 'Web development continues to evolve rapidly. This year, we\'re seeing major shifts in frameworks, tooling, and best practices. From AI-powered development to edge computing, learn what\'s next for web developers.',
    author: 'Alex Rodriguez',
    source: 'dev.to',
    category: 'Web Development',
    tags: ['web', 'frontend', 'trends', '2025'],
    upvotes: 189,
    comments: 32,
  },
  {
    title: 'Building Scalable APIs with Node.js',
    summary: 'Best practices for architecting high-performance APIs that scale with your business.',
    content: 'Building APIs that scale is crucial for modern applications. This article covers architecture patterns, performance optimization, and deployment strategies for Node.js APIs.',
    author: 'James Park',
    source: 'hackernews',
    category: 'Backend',
    tags: ['nodejs', 'api', 'scalability', 'performance'],
    upvotes: 456,
    comments: 78,
  },
  {
    title: 'React 19: New Features and Migration Guide',
    summary: 'Comprehensive guide to React 19\'s new features and how to migrate your existing projects.',
    content: 'React 19 brings significant improvements and new features. Learn about Server Components, automatic batching, and migration paths from React 18.',
    author: 'Emma Wilson',
    source: 'medium',
    category: 'Frontend',
    tags: ['react', 'javascript', 'frontend', 'update'],
    upvotes: 312,
    comments: 54,
  },
  {
    title: 'PostgreSQL and pgvector: Vector Databases Made Easy',
    summary: 'Learn how to use pgvector for similarity search and AI applications in PostgreSQL.',
    content: 'pgvector is a powerful PostgreSQL extension for storing and searching vectors. Perfect for AI applications, recommendation systems, and semantic search.',
    author: 'Dr. Lisa Kumar',
    source: 'hackernews',
    category: 'Database',
    tags: ['postgresql', 'pgvector', 'database', 'ai'],
    upvotes: 234,
    comments: 41,
  },
  {
    title: 'The Rise of Edge Computing',
    summary: 'Understanding edge computing and its impact on latency-sensitive applications.',
    content: 'Edge computing brings computation closer to data sources. Discover how edge computing reduces latency and enables new use cases.',
    author: 'Marcus Johnson',
    source: 'dev.to',
    category: 'Infrastructure',
    tags: ['edge-computing', 'performance', 'cloud', 'infrastructure'],
    upvotes: 167,
    comments: 28,
  },
  {
    title: 'TypeScript Best Practices in 2025',
    summary: 'Advanced TypeScript patterns and best practices for production applications.',
    content: 'TypeScript has become the standard for large JavaScript projects. This guide covers advanced patterns, type safety, and performance optimization.',
    author: 'Sophie Martin',
    source: 'medium',
    category: 'Frontend',
    tags: ['typescript', 'javascript', 'best-practices', 'development'],
    upvotes: 289,
    comments: 51,
  },
  {
    title: 'Sustainable Software Development',
    summary: 'Building software with environmental impact in mind.',
    content: 'As software developers, we can reduce the environmental impact of our applications. Learn about green coding practices and sustainable architecture.',
    author: 'Green Dev Team',
    source: 'medium',
    category: 'Best Practices',
    tags: ['sustainability', 'environment', 'ethics', 'development'],
    upvotes: 145,
    comments: 22,
  },
  {
    title: 'Mastering Docker for Development',
    summary: 'Complete guide to using Docker containers for local development and deployment.',
    content: 'Docker has revolutionized how we develop and deploy applications. Learn Docker fundamentals, best practices, and advanced techniques.',
    author: 'Kevin O\'Brien',
    source: 'hackernews',
    category: 'DevOps',
    tags: ['docker', 'containers', 'devops', 'deployment'],
    upvotes: 398,
    comments: 67,
  },
  {
    title: 'GraphQL vs REST: Choosing the Right API',
    summary: 'Comparing GraphQL and REST to help you choose the best API architecture for your project.',
    content: 'Both GraphQL and REST have their strengths. Understand the tradeoffs and choose the right approach for your specific use case.',
    author: 'Rachel Green',
    source: 'dev.to',
    category: 'Backend',
    tags: ['graphql', 'rest', 'api', 'architecture'],
    upvotes: 223,
    comments: 38,
  },
];

async function main() {
  console.log('🌱 Starting database seed...');

  try {
    // Create sample articles
    for (const article of sampleArticles) {
      const createdArticle = await prisma.article.create({
        data: {
          url: `https://example.com/articles/${article.title.toLowerCase().replace(/\s+/g, '-')}`,
          title: article.title,
          content: article.content,
          summary: article.summary,
          author: article.author,
          source: article.source,
          category: article.category,
          tags: article.tags,
          upvotes: article.upvotes,
          comments: article.comments,
          publishedAt: new Date(Date.now() - (1 + Math.random() * 6) * 24 * 60 * 60 * 1000), // Random date 1-7 days ago (not today)
        },
      });

      console.log(`✅ Created: ${article.title}`);
      
      // Generate embedding for semantic search
      try {
        const embedding = await generateEmbedding(
          `${article.title}\n${article.summary}`
        );

        // Store embedding using raw SQL since Unsupported type doesn't support Prisma create
        const embeddingJson = `[${embedding.join(',')}]`;
        await prisma.$executeRawUnsafe(
          `INSERT INTO "ArticleEmbedding" (id, "articleId", embedding, "createdAt", "updatedAt") 
           VALUES ($1, $2, $3::vector, NOW(), NOW())`,
          randomUUID(),
          createdArticle.id,
          embeddingJson
        );

        console.log(`📊 Embedding created`);
      } catch (error) {
        console.error(`❌ Failed to create embedding:`, error);
        // Continue with next article even if embedding fails
      }
    }

    // Create a sample user for testing
    const testUser = await prisma.user.create({
      data: {
        clerkId: 'test-user-1',
        email: 'test@example.com',
        interests: ['AI', 'Frontend', 'Backend'],
      },
    });

    console.log(`\n✅ Created test user: ${testUser.email}`);

    // Create sample content sources
    const sources = [
      { name: 'Hacker News', url: 'https://news.ycombinator.com', type: 'API' as const, tags: ['ai', 'tech', 'startups'] },
      { name: 'Dev.to', url: 'https://dev.to', type: 'RSS' as const, tags: ['web', 'development'] },
      { name: 'Medium', url: 'https://medium.com', type: 'API' as const, tags: ['all'] },
    ];

    for (const source of sources) {
      await prisma.contentSource.create({
        data: {
          name: source.name,
          url: source.url,
          type: source.type,
          tags: source.tags,
        },
      });
    }

    console.log(`\n✅ Created ${sources.length} content sources`);
    console.log('\n🎉 Seed completed successfully!');
  } catch (error) {
    console.error('❌ Seed failed:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
