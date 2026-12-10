import { ConvexError } from 'convex/values';

/**
 * A message that's safe and useful to show a person. User-facing server
 * errors arrive as ConvexError with a { message } payload; anything else gets
 * Convex's "[CONVEX ...] Server Error" wrapper trimmed off.
 */
export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ConvexError) {
    const data = err.data as unknown;
    if (data && typeof data === 'object' && 'message' in data && typeof data.message === 'string') return data.message;
    if (typeof data === 'string') return data;
  }
  if (err instanceof Error && err.message) {
    const cleaned = err.message
      .replace(/^\[CONVEX [^\]]*\]\s*/, '')
      .replace(/^\[Request ID: [^\]]*\]\s*/, '')
      .replace(/^Server Error\s*/, '')
      .replace(/^Uncaught (Error|ConvexError):\s*/, '')
      .split('\n')[0]
      .replace(/\s+at .*$/, '')
      .trim();
    return cleaned || fallback;
  }
  return fallback;
}
