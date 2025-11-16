import { prisma } from './postgres';

const SESSION_TTL_HOURS = 1;
const SESSION_TTL_MS = SESSION_TTL_HOURS * 60 * 60 * 1000;

/**
 * Generate or retrieve anonymous session with 1-hour expiration
 */
export async function getOrCreateAnonymousSession(sessionId: string) {
  let session = await prisma.anonymousSession.findUnique({
    where: { sessionId },
  });

  if (!session || new Date() > session.expiresAt) {
    // Create new session if expired or doesn't exist
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    session = await prisma.anonymousSession.create({
      data: {
        sessionId,
        expiresAt,
        interests: [],
      },
    });
  }

  return session;
}

/**
 * Update session interests
 */
export async function updateSessionInterests(sessionId: string, interests: string[]) {
  return prisma.anonymousSession.update({
    where: { sessionId },
    data: { interests },
  });
}

/**
 * Check if session is expired
 */
export function isSessionExpired(expiresAt: Date): boolean {
  return new Date() > expiresAt;
}

/**
 * Calculate remaining time in minutes
 */
export function getSessionRemainingMinutes(expiresAt: Date): number {
  const remainingMs = expiresAt.getTime() - Date.now();
  return Math.floor(Math.max(0, remainingMs / (1000 * 60)));
}

/**
 * Record session metrics when session ends
 */
export async function recordSessionMetrics(
  sessionId: string,
  data: {
    interests: string[];
    totalArticlesViewed: number;
    totalFeedbackGiven: number;
    sessionDurationSeconds?: number;
  }
) {
  try {
    // Ensure session exists before recording metrics
    const session = await prisma.anonymousSession.findUnique({
      where: { sessionId },
    });

    // Only record metrics if session exists (not expired beyond database)
    if (!session) {
      console.warn(`Session ${sessionId} not found, skipping metrics recording`);
      return null;
    }

    return prisma.anonymousUserMetrics.upsert({
      where: { sessionId },
      update: {
        interests: data.interests,
        totalArticlesViewed: data.totalArticlesViewed,
        totalFeedbackGiven: data.totalFeedbackGiven,
        sessionDurationSeconds: data.sessionDurationSeconds,
        recordedAt: new Date(),
      },
      create: {
        sessionId,
        interests: data.interests,
        totalArticlesViewed: data.totalArticlesViewed,
        totalFeedbackGiven: data.totalFeedbackGiven,
        sessionDurationSeconds: data.sessionDurationSeconds,
      },
    });
  } catch (error) {
    console.error('Error recording session metrics:', error);
    // Don't throw, just log - this is not critical
    return null;
  }
}

/**
 * Mark user as converted (when they log in) and link to Clerk ID
 */
export async function markSessionConverted(sessionId: string, clerkId: string) {
  return prisma.anonymousUserMetrics.update({
    where: { sessionId },
    data: { 
      convertedToUser: true,
      clerkId,
      convertedAt: new Date(),
    },
  });
}

/**
 * Transfer anonymous user preferences to authenticated user
 * This should be called when a user signs up with Clerk
 */
export async function transferPreferencesToAuthenticatedUser(
  sessionId: string,
  clerkId: string
) {
  // Find the anonymous session and metrics
  const metrics = await prisma.anonymousUserMetrics.findUnique({
    where: { sessionId },
    include: { session: true },
  });

  if (!metrics || !metrics.session) {
    throw new Error(`Session ${sessionId} not found`);
  }

  // Update or create User preferences with the interests from anonymous session
  const user = await prisma.user.upsert({
    where: { clerkId },
    update: {
      interests: metrics.session.interests,
      lastActive: new Date(),
    },
    create: {
      clerkId,
      email: '', // Email should be set separately via Clerk webhook
      interests: metrics.session.interests,
      lastActive: new Date(),
    },
  });

  // Mark metrics as converted
  await markSessionConverted(sessionId, clerkId);

  return user;
}

/**
 * Get session time remaining formatted as string
 */
export function formatTimeRemaining(minutes: number): string {
  if (minutes <= 0) return 'Expired';
  if (minutes < 1) return 'Less than 1 minute';
  if (minutes === 1) return '1 minute';
  if (minutes <= 59) return `${minutes} minutes`;
  
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 1) {
    return mins === 0 ? '1 hour' : `1 hour ${mins} minute${mins !== 1 ? 's' : ''}`;
  }
  return `${hours} hours ${mins} minute${mins !== 1 ? 's' : ''}`;
}
