"use client";

/**
 * Skeleton Loader Component
 * Shows animated placeholder while feed is loading via SSE streaming
 * Matches 3-column layout: left, hero (center), right
 */

export default function SkeletonLoader({
  message,
}: {
  message?: string;
}) {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-black">
      {/* Header Skeleton */}
      <div className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="h-8 w-40 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
        </div>
      </div>

      {/* Feed Skeleton - 3 Column Layout */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Column - 2 Cards */}
          <div className="flex flex-col gap-6">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="rounded-lg bg-white p-6 dark:bg-zinc-900"
              >
                <div className="mb-4 h-40 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="mb-3 h-6 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="space-y-2">
                  <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                  <div className="h-4 w-5/6 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>

          {/* Center (Hero) */}
          <div className="flex items-center justify-center">
            <div className="w-full rounded-lg bg-white p-8 dark:bg-zinc-900">
              <div className="mb-6 h-60 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
              <div className="mb-4 h-8 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
              <div className="space-y-3">
                <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="h-4 w-4/5 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
              </div>
            </div>
          </div>

          {/* Right Column - 2 Cards */}
          <div className="flex flex-col gap-6">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="rounded-lg bg-white p-6 dark:bg-zinc-900"
              >
                <div className="mb-4 h-40 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="mb-3 h-6 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                <div className="space-y-2">
                  <div className="h-4 w-full rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                  <div className="h-4 w-5/6 rounded bg-zinc-200 dark:bg-zinc-700 animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Status Message */}
      {message && (
        <div className="fixed bottom-6 left-6">
          <div className="rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white shadow-lg">
            {message}
          </div>
        </div>
      )}
    </div>
  );
}
