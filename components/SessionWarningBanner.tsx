'use client';

import { formatTimeRemaining } from '@/app/hooks/useSession';

interface SessionWarningBannerProps {
  warningType: 'initial' | 'warning-30min' | 'warning-10min' | null;
  remainingMinutes: number;
  onLoginClick: () => void;
  onDismiss: () => void;
}

export default function SessionWarningBanner({
  warningType,
  remainingMinutes,
  onLoginClick,
  onDismiss,
}: SessionWarningBannerProps) {
  if (!warningType) return null;

  let bgColor = 'bg-blue-50 dark:bg-blue-900/20';
  let borderColor = 'border-blue-200 dark:border-blue-800';
  let textColor = 'text-blue-900 dark:text-blue-100';
  let accentColor = 'text-blue-700 dark:text-blue-300';
  let title = '';
  let message = '';
  let showLoginButton = false;

  switch (warningType) {
    case 'initial':
      bgColor = 'bg-blue-50 dark:bg-blue-900/20';
      title = '⏱️ Temporary Session';
      message = `Your preferences will expire in 1 hour unless you log in to save them.`;
      showLoginButton = true;
      break;

    case 'warning-30min':
      bgColor = 'bg-amber-50 dark:bg-amber-900/20';
      borderColor = 'border-amber-200 dark:border-amber-800';
      textColor = 'text-amber-900 dark:text-amber-100';
      accentColor = 'text-amber-700 dark:text-amber-300';
      title = '⚠️ Preferences Expiring Soon';
      message = `Your preferences will expire in ${remainingMinutes} minutes.`;
      showLoginButton = true;
      break;

    case 'warning-10min':
      bgColor = 'bg-red-50 dark:bg-red-900/20';
      borderColor = 'border-red-200 dark:border-red-800';
      textColor = 'text-red-900 dark:text-red-100';
      accentColor = 'text-red-700 dark:text-red-300';
      title = '🚨 Log In Now';
      message = `Your preferences will expire in ${remainingMinutes} minutes. Log in to save them!`;
      showLoginButton = true;
      break;
  }

  return (
    <div
      className={`${bgColor} border-l-4 ${borderColor} ${textColor} px-4 py-3 sm:px-6 rounded mb-4`}
      role="alert"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <h3 className={`font-semibold ${accentColor}`}>{title}</h3>
          <p className="mt-1 text-sm">{message}</p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          {showLoginButton && (
            <button
              onClick={onLoginClick}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${accentColor} bg-white/20 hover:bg-white/40 transition-colors`}
            >
              Log In
            </button>
          )}
          <button
            onClick={onDismiss}
            className={`rounded-md px-2 py-1.5 text-sm ${accentColor} hover:bg-white/20 transition-colors`}
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
