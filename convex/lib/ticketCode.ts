// Ticket codes like "K7QM-2XPD": 8 characters from a 32-letter alphabet with
// no look-alikes (no 0, 1, I or O), so they survive being read aloud or typed
// from a phone screen. About 10^12 combinations. Pure functions, shared by the
// server and the check-in screen.

export const TICKET_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

/** A random code; 256 is a multiple of 32, so there's no modulo bias. */
export function randomTicketCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => TICKET_ALPHABET[b % 32]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

/**
 * Pull a ticket code out of typed or scanned text: accepts lower case, spaces,
 * a missing dash, or a URL or label around it. Returns "ABCD-EFGH" or null.
 */
export function extractTicketCode(raw: string): string | null {
  if (!raw || raw.length > 500) return null;
  const upper = raw.toUpperCase();
  const match = /(?:^|[^0-9A-Z])([2-9A-HJ-NP-Z]{4})[\s-]?([2-9A-HJ-NP-Z]{4})(?![0-9A-Z])/.exec(upper);
  return match ? `${match[1]}-${match[2]}` : null;
}
