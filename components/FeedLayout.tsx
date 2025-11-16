'use client';

import ArticleCard from './ArticleCard';

interface Article {
  id: string;
  title: string;
  summary: string;
  content: string;
  author?: string;
  source: string;
  publishedAt?: string;
  sourceType?: 'web_search' | 'site_fetch' | 'database';
  confidenceLevel?: number;
  tags?: string[];
  relevanceScore?: number;
}

interface FeedLayoutProps {
  articles: Article[];
  isLoading?: boolean;
  onRefresh: () => void;
  onFeedback: (articleId: string, feedback: 'USEFUL' | 'NOT_USEFUL') => void;
  lastUpdated?: Date;
  onChangeInterests?: () => void;
  onShowProcessingStatus?: () => void;
}

export default function FeedLayout({
  articles,
  isLoading = false,
  onRefresh,
  onFeedback,
  lastUpdated,
  onChangeInterests,
  onShowProcessingStatus,
}: FeedLayoutProps) {
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin">
            <div className="h-8 w-8 rounded-full border-4 border-zinc-300 border-t-blue-600"></div>
          </div>
          <p className="mt-4 text-zinc-600 dark:text-zinc-400">
            Tailoring your experience as per your choices...
          </p>
        </div>
      </div>
    );
  }

  // Need at least 1 article to show something (will build layout progressively)
  if (articles.length === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-zinc-600 dark:text-zinc-400">No articles available</p>
      </div>
    );
  }

  // Build layout based on article count
  const heroArticle = articles[0];
  const leftArticles = articles.slice(1, Math.min(3, articles.length));
  const rightArticles = articles.slice(3, Math.min(5, articles.length));
  const bottomArticles = articles.slice(5);

  const formatLastUpdated = () => {
    if (!lastUpdated) return '';
    const now = new Date();
    const diff = now.getTime() - lastUpdated.getTime();
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} minutes ago`;
    if (hours < 24) return `${hours} hours ago`;
    return lastUpdated.toLocaleDateString();
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      {/* Header */}
      <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-black dark:text-white">🎯 Your Daily Feed</h1>
              {lastUpdated && (
                <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                  Updated {formatLastUpdated()}
                </p>
              )}
            </div>
            <div className="flex gap-3">
              {onShowProcessingStatus && (
                <button
                  onClick={onShowProcessingStatus}
                  className="rounded-lg bg-zinc-200 px-4 py-2 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600"
                  title="View feed processing logs"
                >
                  📊 Processing Status
                </button>
              )}
              <button
                onClick={onRefresh}
                className="rounded-lg bg-blue-600 px-6 py-2 font-semibold text-white transition-colors hover:bg-blue-700"
              >
                🔄 Refresh Feed
              </button>
              {onChangeInterests && (
                <button
                  onClick={onChangeInterests}
                  className="rounded-lg bg-zinc-600 px-6 py-2 font-semibold text-white transition-colors hover:bg-zinc-700"
                >
                  ⚙️ Change Interests
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Main Feed */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* 3-Column Layout with Hero - responsive based on article count */}
        <div className={`grid gap-6 ${articles.length < 3 ? 'lg:grid-cols-1' : articles.length < 5 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'}`}>
          {/* Left Column */}
          <div className="flex flex-col gap-6">
            {leftArticles.map((article) => (
              <ArticleCard
                key={article.id}
                id={article.id}
                title={article.title}
                summary={article.summary}
                author={article.author}
                source={article.source}
                publishedAt={article.publishedAt}
                sourceType={article.sourceType}
                confidenceLevel={article.confidenceLevel}
                tags={article.tags}
                relevanceScore={article.relevanceScore}
                onFeedback={onFeedback}
              />
            ))}
          </div>

          {/* Center Column (Hero) */}
          <div className="flex items-center justify-center">
            <ArticleCard
              key={heroArticle.id}
              id={heroArticle.id}
              title={heroArticle.title}
              summary={heroArticle.summary}
              author={heroArticle.author}
              source={heroArticle.source}
              publishedAt={heroArticle.publishedAt}
              sourceType={heroArticle.sourceType}
              confidenceLevel={heroArticle.confidenceLevel}
              tags={heroArticle.tags}
              relevanceScore={heroArticle.relevanceScore}
              isHero={true}
              onFeedback={onFeedback}
            />
          </div>

          {/* Right Column */}
          <div className="flex flex-col gap-6">
            {rightArticles.map((article) => (
              <ArticleCard
                key={article.id}
                id={article.id}
                title={article.title}
                summary={article.summary}
                author={article.author}
                source={article.source}
                publishedAt={article.publishedAt}
                sourceType={article.sourceType}
                confidenceLevel={article.confidenceLevel}
                tags={article.tags}
                relevanceScore={article.relevanceScore}
                onFeedback={onFeedback}
              />
            ))}
          </div>
        </div>

        {/* Bottom Articles */}
        {bottomArticles.length > 0 && (
          <div className="mt-12">
            <h2 className="mb-6 text-xl font-bold text-black dark:text-white">More Articles</h2>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {bottomArticles.map((article) => (
                <ArticleCard
                  key={article.id}
                  id={article.id}
                  title={article.title}
                  summary={article.summary}
                  author={article.author}
                  source={article.source}
                  publishedAt={article.publishedAt}
                  sourceType={article.sourceType}
                  confidenceLevel={article.confidenceLevel}
                  tags={article.tags}
                  relevanceScore={article.relevanceScore}
                  onFeedback={onFeedback}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
