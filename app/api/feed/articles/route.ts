/**
 * GET /api/feed/articles
 * 
 * Fetch pre-fetched articles from database
 * Returns articles from last 7 days matching user interests
 * 
 * Query params:
 * - interests: comma-separated list of interests (required)
 * - limit: number of articles to return (default: 30, max: 100)
 * - offset: pagination offset (default: 0)
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface ArticleResult {
  id: string;
  title: string;
  content: string;
  author?: string | null;
  source: string;
  category: string;
  tags: string[];
  imageUrl?: string | null;
  publishedAt: string;
  upvotes: number;
  comments: number;
  views: number;
}

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const interestsParam = searchParams.get("interests");
    const limitParam = searchParams.get("limit");
    const offsetParam = searchParams.get("offset");

    if (!interestsParam) {
      return NextResponse.json(
        {
          success: false,
          error: "Missing required parameter: interests",
        },
        { status: 400 }
      );
    }

    // Parse interests
    const interests = interestsParam
      .split(",")
      .map((i) => i.trim())
      .filter((i) => i.length > 0);

    if (interests.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "At least one interest required",
        },
        { status: 400 }
      );
    }

    // Parse pagination
    const limit = Math.min(
      Math.max(1, parseInt(limitParam || "30")),
      100
    );
    const offset = Math.max(0, parseInt(offsetParam || "0"));

    // Query articles from last 7 days
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [articles, total] = await Promise.all([
      prisma.article.findMany({
        where: {
          category: { in: interests },
          publishedAt: { gte: sevenDaysAgo },
        },
        select: {
          id: true,
          title: true,
          content: true,
          author: true,
          source: true,
          category: true,
          tags: true,
          imageUrl: true,
          publishedAt: true,
          upvotes: true,
          comments: true,
          views: true,
        },
        orderBy: { publishedAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.article.count({
        where: {
          category: { in: interests },
          publishedAt: { gte: sevenDaysAgo },
        },
      }),
    ]);

    // Format response
    const results: ArticleResult[] = articles.map((article) => ({
      id: article.id,
      title: article.title,
      content: article.content,
      author: article.author,
      source: article.source,
      category: article.category,
      tags: article.tags,
      imageUrl: article.imageUrl,
      publishedAt: article.publishedAt.toISOString(),
      upvotes: article.upvotes,
      comments: article.comments,
      views: article.views,
    }));

    return NextResponse.json(
      {
        success: true,
        data: {
          articles: results,
          pagination: {
            limit,
            offset,
            total,
            hasMore: offset + limit < total,
          },
          metadata: {
            interests,
            timeWindow: "7 days",
            fetchedAt: new Date().toISOString(),
          },
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching articles:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch articles",
      },
      { status: 500 }
    );
  }
}
