'use client';

import { useState } from 'react';

interface OnboardingModalProps {
  onComplete: (interests: string[]) => void;
  onCancel?: () => void;
  isOpen: boolean;
  initialInterests?: string[];
}

export default function OnboardingModal({ 
  onComplete, 
  onCancel, 
  isOpen, 
  initialInterests = [] 
}: OnboardingModalProps) {
  const [interests, setInterests] = useState<string[]>(initialInterests);
  const [inputValue, setInputValue] = useState('');

  const addInterest = () => {
    const trimmed = inputValue.trim();
    if (trimmed && interests.length < 10 && !interests.includes(trimmed)) {
      setInterests([...interests, trimmed]);
      setInputValue('');
    }
  };

  const removeInterest = (index: number) => {
    setInterests(interests.filter((_, i) => i !== index));
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addInterest();
    }
  };

  const handleSubmit = () => {
    if (interests.length > 0) {
      onComplete(interests);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-md rounded-lg bg-white p-8 shadow-xl dark:bg-zinc-900">
        {/* Close button */}
        {onCancel && (
          <button
            onClick={onCancel}
            className="absolute top-4 right-4 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
            aria-label="Close"
          >
            ✕
          </button>
        )}
        <h1 className="text-2xl font-bold text-black dark:text-white">
          {initialInterests.length > 0 ? 'Update Your Interests' : 'Welcome to Feeds Curator AI 🎉'}
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          To explore the app, help us understand what interests you with some keywords
        </p>

        {/* Input Section */}
        <div className="mt-6">
          <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Add your interests
          </label>
          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="e.g., AI, React, DevOps..."
              maxLength={30}
              className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-black placeholder-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white dark:placeholder-zinc-500"
            />
            <button
              onClick={addInterest}
              disabled={!inputValue.trim() || interests.length >= 10}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add
            </button>
          </div>
        </div>

        {/* Display Selected Interests */}
        {interests.length > 0 && (
          <div className="mt-6">
            <p className="mb-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
              Max 10 interests • {interests.length} added
            </p>
            <div className="flex flex-wrap gap-2">
              {interests.map((interest, index) => (
                <div
                  key={index}
                  className="flex items-center gap-2 rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-900 dark:bg-blue-900/30 dark:text-blue-200"
                >
                  <span>{interest}</span>
                  <button
                    onClick={() => removeInterest(index)}
                    className="ml-1 font-bold text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-200"
                  >
                    ❌
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Buttons */}
        <div className="mt-6 flex gap-3">
          <button
            onClick={handleSubmit}
            disabled={interests.length === 0}
            className="flex-1 rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {initialInterests.length > 0 ? 'Update' : 'Save & Explore'}
          </button>
          {onCancel && (
            <button
              onClick={onCancel}
              className="flex-1 rounded-lg border border-zinc-300 px-4 py-2 font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
          You can change your interests anytime
        </p>
      </div>
    </div>
  );
}
