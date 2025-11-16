'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth, SignIn } from '@clerk/nextjs';
import OnboardingModal from '@/components/OnboardingModal';
import FeedLayout from '@/components/FeedLayout';
import SkeletonLoader from '@/components/SkeletonLoader';
import SessionWarningBanner from '@/components/SessionWarningBanner';
import ProcessingStatusModal from '@/components/ProcessingStatusModal';
import { useSession } from '@/app/hooks/useSession';

interface Article {
  id: string;
  title: string;
  summary: string;
  content: string;
  author?: string;
  source: string;
  publishedAt?: string;
}

export default function Home() {
  const { isSignedIn } = useAuth();
  const [showOnboarding, setShowOnboarding] = useState(true);
  const [interests, setInterests] = useState<string[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [streamMessage, setStreamMessage] = useState('');
  const [sessionExpiresAt, setSessionExpiresAt] = useState<Date | undefined>();
  const [dismissedWarnings, setDismissedWarnings] = useState<Set<string>>(new Set());
  const [showSignInModal, setShowSignInModal] = useState(false);
  const [showProcessingStatus, setShowProcessingStatus] = useState(false);
  const sessionState = useSession(sessionExpiresAt);
  const articlesViewedRef = useRef<Set<string>>(new Set());
  const feedbackCountRef = useRef<number>(0);

  // Check localStorage on mount and when it changes
  useEffect(() => {
    const checkLocalStorage = () => {
      const savedInterests = localStorage.getItem('userInterests');
      const sessionIdStored = localStorage.getItem('sessionId');
      const sessionExpiresAtStored = localStorage.getItem('sessionExpiresAt');

      // Check if session has expired
      // Treat missing sessionExpiresAt as expired (migrating old sessions)
      let isSessionExpired = false;
      if (sessionExpiresAtStored) {
        const sessionExpiresAt = new Date(sessionExpiresAtStored);
        isSessionExpired = sessionExpiresAt < new Date();
      } else {
        isSessionExpired = true;
      }

      if (savedInterests && !isSessionExpired) {
        try {
          const parsedInterests = JSON.parse(savedInterests);
          setInterests(parsedInterests);
          setShowOnboarding(false);
          // Fetch feed with saved interests via streaming
          fetchFeedStream(parsedInterests);
        } catch (e) {
          console.error('Failed to parse saved interests:', e);
          setShowOnboarding(true);
        }
      } else {
        // No saved interests or session expired - show onboarding and clear old data
        if (isSessionExpired) {
          console.log('Session expired - clearing stored preferences');
          localStorage.removeItem('userInterests');
          localStorage.removeItem('sessionId');
          localStorage.removeItem('sessionExpiresAt');
        }
        setShowOnboarding(true);
        setInterests([]);
        setArticles([]);
      }
    };

    // Check on initial mount
    checkLocalStorage();

    // Listen for storage changes (e.g., from other tabs or devtools)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'userInterests' || e.key === null) {
        // userInterests changed or all storage cleared
        checkLocalStorage();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Transfer preferences when user signs in
  useEffect(() => {
    if (isSignedIn) {
      const transferPreferences = async () => {
        const sessionId = localStorage.getItem('sessionId');
        if (!sessionId) return;

        try {
          await fetch('/api/auth/transfer-preferences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sessionId }),
          });
          
          console.log('Preferences transferred to authenticated user');
        } catch (err) {
          console.error('Error transferring preferences:', err);
        }
      };

      transferPreferences();
    }
  }, [isSignedIn]);

  const fetchFeedStream = async (selectedInterests: string[]) => {
    setIsLoading(true);
    setError(null);
    // Keep existing articles visible until new ones arrive
    // setArticles([]);
    setStreamMessage('Discovering content sources...');

    try {
      const response = await fetch('/api/feed/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          interests: selectedInterests,
          sessionId: getOrCreateSessionId(),
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to connect to feed stream');
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('No response body');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        let i = 0;
        while (i < lines.length) {
          if (lines[i].startsWith('event: ')) {
            const eventType = lines[i].substring(7);
            i++;

            let data = '';
            while (i < lines.length && lines[i].startsWith('data: ')) {
              data += lines[i].substring(6);
              i++;
            }

            if (data) {
              const payload = JSON.parse(data);
              handleSSEEvent(eventType, payload);
            }
          } else {
            i++;
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stream error');
      console.error('Feed stream error:', err);
    } finally {
      setIsStreaming(false);
      setIsLoading(false);
    }
  };

  const handleSSEEvent = (eventType: string, data: any) => {
    switch (eventType) {
      case 'fetch_started':
        setStreamMessage(data.message || 'Discovering content...');
        break;

      case 'initial_load':
        // Clear any previous errors and set articles
        setError(null);
        setArticles((prev) => {
          if (prev.length > 0) {
            // Already have articles from polling, just deduplicate
            const all = [...prev, ...data.articles];
            const seen = new Set<string>();
            return all.filter((a) => {
              if (seen.has(a.url)) return false;
              seen.add(a.url);
              return true;
            });
          }
          // First load, just set the articles
          return data.articles;
        });
        setLastUpdated(new Date());
        setStreamMessage('');
        // Capture session expiration time from backend
        if (data.sessionExpiresAt) {
          const exp = new Date(data.sessionExpiresAt);
          setSessionExpiresAt(exp);
          // Persist to localStorage so TTL check works on next load
          localStorage.setItem('sessionExpiresAt', exp.toISOString());
        }
        break;

      case 'article_batch':
        // Merge new articles with existing, avoiding duplicates
        setArticles((prev) => {
          const all = [...prev, ...data.articles];
          const seen = new Set<string>();
          return all.filter((a) => {
            if (seen.has(a.url)) return false;
            seen.add(a.url);
            return true;
          });
        });
        // Track articles viewed
        data.articles.forEach((a: Article) => {
          articlesViewedRef.current.add(a.id);
        });
        break;

      case 'still_loading':
        setStreamMessage(data.message || 'Still discovering sources...');
        break;

      case 'fetch_complete':
        setStreamMessage('');
        setIsLoading(false);
        setIsStreaming(false);
        break;

      case 'new_articles_available':
        // New articles discovered via polling - append to feed
        console.log(`New articles available from polling: ${data.count}`);
        setArticles((prev) => {
          const all = [...prev, ...data.articles];
          const seen = new Set<string>();
          return all.filter((a) => {
            if (seen.has(a.url)) return false;
            seen.add(a.url);
            return true;
          });
        });
        // Optionally show a toast notification (could add toast library later)
        console.log(`✨ ${data.count} new articles added to feed`);
        break;

      case 'no_articles_found':
        // Only show error if we actually have no articles
        // Don't override error state if articles already exist from polling/orchestrator
        setArticles((prev) => {
          if (prev.length === 0) {
            const errorMsg = data.message || `No articles found for: ${data.interests?.join(', ')}`;
            setError(errorMsg);
            console.log('✗ No initial articles found for interests:', data.interests);
            console.log('Error message set:', errorMsg);
          } else {
            console.log(`✓ Has ${prev.length} articles already, not showing error. Polling continues...`);
          }
          return prev;
        });
        setIsLoading(false);
        setIsStreaming(false);
        setStreamMessage('');
        console.log('Background fetch will continue - polling active for 60s');
        break;

      case 'error':
        setError(data.error);
        break;
    }
  };

  const getOrCreateSessionId = () => {
    let sessionId = localStorage.getItem('sessionId');
    const sessionExpiresAtStored = localStorage.getItem('sessionExpiresAt');

    // Check if existing session has expired
    if (sessionId && sessionExpiresAtStored) {
      const expiresAt = new Date(sessionExpiresAtStored);
      if (expiresAt < new Date()) {
        // Session expired - clear and create new one
        console.log('Previous session expired, creating new one');
        localStorage.removeItem('sessionId');
        localStorage.removeItem('sessionExpiresAt');
        sessionId = null;
      }
    }

    // Create new session if needed
    if (!sessionId) {
      sessionId = `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      // Session expires in 1 hour from now
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      localStorage.setItem('sessionId', sessionId);
      localStorage.setItem('sessionExpiresAt', expiresAt.toISOString());
    }
    return sessionId;
  };

  const handleOnboardingComplete = async (selectedInterests: string[]) => {
    if (selectedInterests.length === 0) return;
    setInterests(selectedInterests);
    localStorage.setItem('userInterests', JSON.stringify(selectedInterests));
    setShowOnboarding(false);
    setError(null);
    setArticles([]);
    await fetchFeedStream(selectedInterests);
  };

  const handleRefresh = async () => {
    await fetchFeedStream(interests);
  };

  const handleChangeInterests = () => {
    // Show onboarding modal to select new interests
    // Keep current interests until new ones are selected (user can cancel)
    setShowOnboarding(true);
  };

  const handleCancelInterests = () => {
    // Close onboarding without changing interests
    setShowOnboarding(false);
  };

  const handleFeedback = async (articleId: string, feedback: 'USEFUL' | 'NOT_USEFUL') => {
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          articleId,
          feedback,
          sessionId: getOrCreateSessionId(),
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to submit feedback');
      }

      // Store locally as well
      const feedbackKey = `feedback_${articleId}`;
      localStorage.setItem(feedbackKey, feedback);
      
      // Track feedback count
      feedbackCountRef.current += 1;
    } catch (err) {
      console.error('Feedback error:', err);
    }
  };

  const recordSessionMetrics = async () => {
    const sessionId = localStorage.getItem('sessionId');
    if (!sessionId) return;

    try {
      const sessionDuration = sessionExpiresAt 
        ? Math.round((Date.now() - (sessionExpiresAt.getTime() - 60 * 60 * 1000)) / 1000)
        : undefined;

      await fetch('/api/metrics/session-end', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          interests,
          totalArticlesViewed: articlesViewedRef.current.size,
          totalFeedbackGiven: feedbackCountRef.current,
          sessionDurationSeconds: sessionDuration,
        }),
      });
    } catch (err) {
      console.error('Error recording session metrics:', err);
    }
  };

  const handleLoginClick = () => {
    setShowSignInModal(true);
  };

  // Record metrics on unmount
  useEffect(() => {
    return () => {
      recordSessionMetrics();
    };
  }, [interests, sessionExpiresAt]);

  // Show sign in modal if clicked
  if (showSignInModal) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-black">
        <SignIn />
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <>
        {!isSignedIn && sessionExpiresAt && (
          <div className="bg-white dark:bg-zinc-900 px-4 py-3 sm:px-6">
            <SessionWarningBanner
              warningType={sessionState.warningType}
              remainingMinutes={sessionState.remainingMinutes}
              onLoginClick={handleLoginClick}
              onDismiss={() => {
                if (sessionState.warningType) {
                  setDismissedWarnings(new Set([...dismissedWarnings, sessionState.warningType]));
                }
              }}
            />
          </div>
        )}
        <OnboardingModal 
          onComplete={handleOnboardingComplete} 
          onCancel={handleCancelInterests}
          isOpen={true} 
          initialInterests={interests}
        />
      </>
    );
  }

  if (error) {
    const isNoArticlesError = error.includes('No articles found');
    return (
      <>
        <ProcessingStatusModal
          isOpen={showProcessingStatus}
          onClose={() => setShowProcessingStatus(false)}
          sessionId={localStorage.getItem('sessionId')}
        />
        <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-black">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-red-600">
              {isNoArticlesError ? 'No Articles Found' : 'Error'}
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">{error}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center sm:gap-3">
            {isNoArticlesError ? (
              <>
                <button
                  onClick={() => setShowProcessingStatus(true)}
                  className="rounded-lg bg-zinc-200 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600 transition-colors"
                >
                  📊 Processing Status
                </button>
                <button
                  onClick={() => handleRefresh()}
                  className="rounded-lg bg-blue-600 px-6 py-2 font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  Refresh
                </button>
                <button
                  onClick={() => handleChangeInterests()}
                  className="rounded-lg bg-zinc-200 px-6 py-2 font-semibold text-zinc-900 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-white dark:hover:bg-zinc-600 transition-colors"
                >
                  Change Interests
                </button>
              </>
            ) : (
              <button
                onClick={() => handleChangeInterests()}
                className="rounded-lg bg-blue-600 px-6 py-2 font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                Try Different Interests
              </button>
            )}
          </div>
          {isNoArticlesError && (
            <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">
              Background search is running. New articles may appear shortly.
            </p>
          )}
        </div>
      </div>
      </>
    );
  }
  // Show skeleton loader while streaming
  if (isStreaming || articles.length === 0) {
    return <SkeletonLoader message={streamMessage} />;
  }

  return (
    <>
      {!isSignedIn && sessionExpiresAt && !dismissedWarnings.has(sessionState.warningType || 'initial') && (
        <div className="bg-white dark:bg-zinc-900 px-4 py-3 sm:px-6 border-b border-zinc-200 dark:border-zinc-800">
          <SessionWarningBanner
            warningType={sessionState.warningType}
            remainingMinutes={sessionState.remainingMinutes}
            onLoginClick={handleLoginClick}
            onDismiss={() => {
              if (sessionState.warningType) {
                setDismissedWarnings(new Set([...dismissedWarnings, sessionState.warningType]));
              }
            }}
          />
        </div>
      )}
      <ProcessingStatusModal
        isOpen={showProcessingStatus}
        onClose={() => setShowProcessingStatus(false)}
        sessionId={localStorage.getItem('sessionId')}
      />
      <FeedLayout
        articles={articles}
        isLoading={false}
        onRefresh={handleRefresh}
        onFeedback={handleFeedback}
        lastUpdated={lastUpdated}
        onChangeInterests={handleChangeInterests}
        onShowProcessingStatus={() => setShowProcessingStatus(true)}
      />
    </>
  );
}
