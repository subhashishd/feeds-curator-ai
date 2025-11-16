'use client';

import { useState } from 'react';

interface ArticleCardProps {
  id: string;
  title: string;
  summary: string;
  author?: string;
  source: string;
  publishedAt?: string;
  isHero?: boolean;
  sourceType?: 'web_search' | 'site_fetch' | 'database';
  confidenceLevel?: number; // 0-1
  tags?: string[];
  relevanceScore?: number; // 0-1
  onFeedback: (articleId: string, feedback: 'USEFUL' | 'NOT_USEFUL') => void;
}

export default function ArticleCard({
  id,
  title,
  summary,
  author,
  source,
  publishedAt,
  isHero = false,
  sourceType = 'database',
  confidenceLevel = 1.0,
  tags = [],
  relevanceScore,
  onFeedback,
}: ArticleCardProps) {
  const [feedbackGiven, setFeedbackGiven] = useState<'USEFUL' | 'NOT_USEFUL' | null>(null);

  // Helper to get confidence badge color and text
  const getConfidenceBadge = () => {
    const aiRankedTag = tags?.find(t => t.startsWith('AI_ranked_'));
    if (aiRankedTag) {
      return {
        color: 'bg-purple-100 text-purple-900 dark:bg-purple-900/30 dark:text-purple-200',
        label: aiRankedTag,
      };
    }
    if (sourceType === 'web_search') {
      return {
        color: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
        label: '🔍 Unfiltered',
      };
    }
    return null;
  };

  const confidenceBadge = getConfidenceBadge();

  const handleFeedback = (feedback: 'USEFUL' | 'NOT_USEFUL') => {
    setFeedbackGiven(feedback);
    onFeedback(id, feedback);
  };

  const formatTime = (date?: string) => {
    if (!date) return 'Recently';
    const time = new Date(date);
    const now = new Date();
    const diff = now.getTime() - time.getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const minutes = Math.floor(diff / (1000 * 60));

    if (minutes < 60) return `${minutes}m`;
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
  };

  if (isHero) {
    return (
      <div className="flex flex-col rounded-lg border border-zinc-200 bg-white p-6 shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
        <h2 className="line-clamp-3 text-2xl font-bold text-black dark:text-white">{title}</h2>
        
        <p className="mt-3 line-clamp-4 text-base text-zinc-600 dark:text-zinc-400">{summary}</p>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200">
            {source}
          </span>
          {confidenceBadge && (
            <span className={`rounded-full px-2 py-1 ${confidenceBadge.color}`}>
              {confidenceBadge.label}
            </span>
          )}
          <span>{formatTime(publishedAt)}</span>
          {author && <span>by {author}</span>}
        </div>

        <div className="mt-6 flex gap-3">
          <button
            onClick={() => handleFeedback('USEFUL')}
            className={`flex-1 rounded-lg px-4 py-2 font-semibold transition-colors ${
              feedbackGiven === 'USEFUL'
                ? 'bg-green-600 text-white'
                : 'border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
            }`}
          >
            👍 Useful
          </button>
          <button
            onClick={() => handleFeedback('NOT_USEFUL')}
            className={`flex-1 rounded-lg px-4 py-2 font-semibold transition-colors ${
              feedbackGiven === 'NOT_USEFUL'
                ? 'bg-red-600 text-white'
                : 'border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
            }`}
          >
            👎 Not Useful
          </button>
        </div>
      </div>
    );
  }

  // Small card variant
  return (
    <div className="flex flex-col rounded-lg border border-zinc-200 bg-white p-4 shadow dark:border-zinc-700 dark:bg-zinc-800">
      <h3 className="line-clamp-2 text-sm font-semibold text-black dark:text-white">{title}</h3>
      
      <p className="mt-2 line-clamp-3 text-xs text-zinc-600 dark:text-zinc-400">{summary}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span className="rounded-full bg-blue-100 px-2 py-1 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200">
          {source}
        </span>
        {confidenceBadge && (
          <span className={`rounded-full px-2 py-1 ${confidenceBadge.color}`}>
            {confidenceBadge.label}
          </span>
        )}
        <span>{formatTime(publishedAt)}</span>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          onClick={() => handleFeedback('USEFUL')}
          className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
            feedbackGiven === 'USEFUL'
              ? 'bg-green-600 text-white'
              : 'border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          👍
        </button>
        <button
          onClick={() => handleFeedback('NOT_USEFUL')}
          className={`flex-1 rounded px-2 py-1 text-xs font-medium transition-colors ${
            feedbackGiven === 'NOT_USEFUL'
              ? 'bg-red-600 text-white'
              : 'border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
          }`}
        >
          👎
        </button>
      </div>
    </div>
  );
}
