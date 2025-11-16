'use client';

import { useState, useEffect, useRef } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';

interface ProcessingLog {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

interface ProcessingStatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string | null;
}

export default function ProcessingStatusModal({
  isOpen,
  onClose,
  sessionId,
}: ProcessingStatusModalProps) {
  const [logs, setLogs] = useState<ProcessingLog[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const logsEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !sessionId) return;

    // Connect to SSE endpoint for processing logs
    const eventSource = new EventSource(`/api/feed/processing-logs?sessionId=${sessionId}`);

    eventSource.onopen = () => {
      setIsConnected(true);
      addLog('info', 'Connected to processing stream');
    };

    eventSource.addEventListener('log', (e) => {
      try {
        const data = JSON.parse(e.data);
        addLog(data.level || 'info', data.message || '');
      } catch (err) {
        console.error('Failed to parse log event:', err);
      }
    });

    eventSource.onerror = () => {
      setIsConnected(false);
      addLog('error', 'Connection lost. Attempting to reconnect...');
    };

    return () => {
      eventSource.close();
      setIsConnected(false);
    };
  }, [isOpen, sessionId]);

  const addLog = (level: ProcessingLog['level'], message: string) => {
    const timestamp = new Date().toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    
    setLogs((prev) => [...prev, { timestamp, level, message }]);
  };

  // Auto-scroll to bottom when new logs arrive
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  if (!isOpen) return null;

  const getLevelColor = (level: ProcessingLog['level']) => {
    switch (level) {
      case 'error':
        return 'text-red-500';
      case 'warn':
        return 'text-yellow-500';
      case 'success':
        return 'text-green-500';
      default:
        return 'text-blue-500';
    }
  };

  const getLevelBadge = (level: ProcessingLog['level']) => {
    switch (level) {
      case 'error':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      case 'warn':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'success':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      default:
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-3xl max-h-[80vh] bg-white dark:bg-zinc-900 rounded-lg shadow-xl flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
              Feed Processing Status
            </h2>
            <div className="flex items-center gap-2">
              <div
                className={`h-2 w-2 rounded-full ${
                  isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'
                }`}
              />
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                {isConnected ? 'Connected' : 'Disconnected'}
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <XMarkIcon className="h-5 w-5 text-zinc-600 dark:text-zinc-400" />
          </button>
        </div>

        {/* Logs Container */}
        <div className="flex-1 overflow-y-auto p-4 bg-zinc-50 dark:bg-black font-mono text-sm">
          {logs.length === 0 ? (
            <div className="text-center text-zinc-500 dark:text-zinc-400 py-8">
              Waiting for processing logs...
            </div>
          ) : (
            <div className="space-y-1">
              {logs.map((log, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-3 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-900 px-2 rounded"
                >
                  <span className="text-zinc-500 dark:text-zinc-400 text-xs shrink-0">
                    {log.timestamp}
                  </span>
                  <span
                    className={`text-xs font-semibold uppercase shrink-0 px-2 py-0.5 rounded ${getLevelBadge(
                      log.level
                    )}`}
                  >
                    {log.level}
                  </span>
                  <span className="text-zinc-700 dark:text-zinc-300 text-xs leading-relaxed">
                    {log.message}
                  </span>
                </div>
              ))}
              <div ref={logsEndRef} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-zinc-200 dark:border-zinc-800 p-4 flex justify-between items-center">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {logs.length} log entries
          </span>
          <button
            onClick={() => setLogs([])}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          >
            Clear logs
          </button>
        </div>
      </div>
    </div>
  );
}
