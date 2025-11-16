'use client';

import { useState, useEffect, useCallback } from 'react';

interface SessionState {
  expiresAt: Date | null;
  remainingMinutes: number;
  isExpired: boolean;
  shouldShowWarning: boolean;
  warningType: 'initial' | 'warning-30min' | 'warning-10min' | null;
}

export function useSession(sessionExpiresAt: Date | string | undefined) {
  const [state, setState] = useState<SessionState>({
    expiresAt: null,
    remainingMinutes: 60,
    isExpired: false,
    shouldShowWarning: false,
    warningType: null,
  });

  const [hasShownInitialWarning, setHasShownInitialWarning] = useState(false);
  const [hasShown30MinWarning, setHasShown30MinWarning] = useState(false);
  const [hasShown10MinWarning, setHasShown10MinWarning] = useState(false);

  const calculateRemainingMinutes = useCallback((expiresAt: Date): number => {
    const remainingMs = new Date(expiresAt).getTime() - Date.now();
    return Math.floor(Math.max(0, remainingMs / (1000 * 60)));
  }, []);

  useEffect(() => {
    if (!sessionExpiresAt) return;

    const expiresDate = new Date(sessionExpiresAt);
    const updateState = () => {
      const remainingMinutes = calculateRemainingMinutes(expiresDate);
      const isExpired = remainingMinutes <= 0;

      let warningType: 'initial' | 'warning-30min' | 'warning-10min' | null = null;
      let shouldShowWarning = false;

      // Initial warning on first load (always show)
      if (!hasShownInitialWarning) {
        warningType = 'initial';
        shouldShowWarning = true;
        setHasShownInitialWarning(true);
      }
      // 30 min remaining warning
      else if (remainingMinutes <= 30 && !hasShown30MinWarning) {
        warningType = 'warning-30min';
        shouldShowWarning = true;
        setHasShown30MinWarning(true);
      }
      // 10 min remaining warning
      else if (remainingMinutes <= 10 && !hasShown10MinWarning) {
        warningType = 'warning-10min';
        shouldShowWarning = true;
        setHasShown10MinWarning(true);
      }

      setState({
        expiresAt: expiresDate,
        remainingMinutes,
        isExpired,
        shouldShowWarning,
        warningType,
      });
    };

    updateState();

    // Update every minute
    const interval = setInterval(updateState, 60 * 1000);
    return () => clearInterval(interval);
  }, [sessionExpiresAt, hasShownInitialWarning, hasShown30MinWarning, hasShown10MinWarning, calculateRemainingMinutes]);

  return state;
}

/**
 * Format remaining time into human-readable string
 */
export function formatTimeRemaining(minutes: number): string {
  if (minutes <= 0) return 'Session expired';
  if (minutes < 1) return 'Less than 1 minute';
  if (minutes === 1) return '1 minute';
  if (minutes <= 59) return `${minutes} minutes`;
  
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 1) {
    return mins === 0 ? '1 hour' : `1 hour ${mins} min`;
  }
  return `${hours} hours ${mins} min`;
}
