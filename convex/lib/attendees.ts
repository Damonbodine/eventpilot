// Registration building blocks shared by the public pages, the staff app and
// the door: input hygiene, secrets, abuse limits, capacity and the
// self-filling waitlist.

import { ConvexError } from "convex/values";
import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { randomTicketCode } from "./ticketCode";
import { queueRegistrationEmail } from "./email";

// ─── Input hygiene ─────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[a-z]{2,}$/i;

/** A user-facing error: its message reaches the browser even in production. */
export function userError(code: string, message: string): ConvexError<{ code: string; message: string }> {
  return new ConvexError({ code, message });
}

export function cleanEmail(raw: string): string {
  const email = raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254 || !EMAIL_RE.test(email)) {
    throw userError("INVALID_EMAIL", "Please enter a valid email address.");
  }
  return email;
}

function stripControl(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

export function cleanName(raw: string): string {
  const name = stripControl(raw);
  if (name.length < 2 || name.length > 80) {
    throw userError("INVALID_NAME", "Please enter a name (2 to 80 characters).");
  }
  if (/[<>]/.test(name)) throw userError("INVALID_NAME", "Names can't contain < or >.");
  return name;
}

export function cleanPhone(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const phone = raw.trim();
  if (!phone) return undefined;
  const digits = phone.replace(/\D/g, "");
  if (phone.length > 30 || !/^[0-9+().\-\s]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
    throw userError("INVALID_PHONE", "Please enter a valid phone number, or leave it blank.");
  }
  return phone;
}

/** Optional free text: trimmed, capped, and dropped when empty. */
export function cleanText(raw: string | undefined, max: number, label: string): string | undefined {
  if (raw === undefined) return undefined;
  // Keep line breaks in longer notes, strip other control characters.
  const text = raw.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim();
  if (!text) return undefined;
  if (text.length > max) throw userError("TOO_LONG", `${label} can be at most ${max} characters.`);
  return text;
}

/** "jamie@example.com" -> "j•••@e•••.com", for screens anyone can see. */
export function maskEmail(email: string): string {
  const [local, domain = ""] = email.split("@");
  const dot = domain.lastIndexOf(".");
  const host = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : "";
  return `${local.slice(0, 1)}•••@${host.slice(0, 1)}•••${tld}`;
}

// ─── Secrets ───────────────────────────────────────────────────────────────

/** 256 random bits as 64 hex characters, from the platform's CSPRNG. */
export function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isWellFormedToken(token: string): boolean {
  return /^[0-9a-f]{64}$/.test(token);
}

export async function uniqueTicketCode(ctx: QueryCtx | MutationCtx): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomTicketCode();
    const clash = await ctx.db
      .query("registrations")
      .withIndex("by_ticketCode", (q) => q.eq("ticketCode", code))
      .first();
    if (!clash) return code;
  }
  throw new Error("Could not generate a unique ticket code");
}

/** Give a registration a ticket code and manage link if it lacks them. */
export async function ensureTicketCredentials(
  ctx: MutationCtx,
  registration: Doc<"registrations">
): Promise<Doc<"registrations">> {
  if (registration.ticketCode && registration.manageToken) return registration;
  const patch = {
    ticketCode: registration.ticketCode ?? (await uniqueTicketCode(ctx)),
    manageToken: registration.manageToken ?? generateToken(),
  };
  await ctx.db.patch(registration._id, patch);
  return { ...registration, ...patch };
}

// ─── Abuse limits ──────────────────────────────────────────────────────────

/**
 * Fixed-window counter. Throws a user-facing error once `limit` is reached in
 * the window. Mutations are transactions, so a request that fails for any
 * other reason rolls its count back too.
 */
export async function hitRateLimit(
  ctx: MutationCtx,
  key: string,
  limit: number,
  windowMs: number,
  message: string
): Promise<void> {
  const now = Date.now();
  const row = await ctx.db
    .query("rateLimits")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();
  if (!row) {
    await ctx.db.insert("rateLimits", { key, windowStart: now, count: 1 });
    return;
  }
  if (row.windowStart + windowMs <= now) {
    await ctx.db.patch(row._id, { windowStart: now, count: 1 });
    return;
  }
  if (row.count >= limit) throw userError("RATE_LIMITED", message);
  await ctx.db.patch(row._id, { count: row.count + 1 });
}

/** Delete abuse-limit counters whose window ended over a day ago. */
export async function pruneRateLimits(ctx: MutationCtx): Promise<number> {
  const cutoff = Date.now() - 86_400_000;
  const rows = await ctx.db.query("rateLimits").take(1000);
  let removed = 0;
  for (const row of rows) {
    if (row.windowStart < cutoff) {
      await ctx.db.delete(row._id);
      removed++;
    }
  }
  return removed;
}

// ─── Capacity and the waitlist ─────────────────────────────────────────────

export type CapacitySnapshot = {
  eventConfirmed: number;
  byTicket: Map<Id<"ticketTypes">, number>;
};

/** Seats taken by confirmed registrations, overall and per ticket type. */
export async function capacitySnapshot(
  ctx: QueryCtx | MutationCtx,
  eventId: Id<"events">
): Promise<CapacitySnapshot> {
  const confirmed = await ctx.db
    .query("registrations")
    .withIndex("by_eventId_status", (q) => q.eq("eventId", eventId).eq("status", "Confirmed"))
    .take(5000);
  const byTicket = new Map<Id<"ticketTypes">, number>();
  let eventConfirmed = 0;
  for (const r of confirmed) {
    eventConfirmed += r.quantity;
    byTicket.set(r.ticketTypeId, (byTicket.get(r.ticketTypeId) ?? 0) + r.quantity);
  }
  return { eventConfirmed, byTicket };
}

export function seatsLeft(
  event: Doc<"events">,
  ticketType: Doc<"ticketTypes">,
  snap: CapacitySnapshot
): number {
  let left = Infinity;
  if (typeof event.maxCapacity === "number") left = Math.min(left, event.maxCapacity - snap.eventConfirmed);
  if (typeof ticketType.maxQuantity === "number") {
    left = Math.min(left, ticketType.maxQuantity - (snap.byTicket.get(ticketType._id) ?? 0));
  }
  return Math.max(0, left);
}

/** Keep a capped ticket type's Active/SoldOut flag in step with sales. */
export async function refreshTicketStatus(ctx: MutationCtx, ticketTypeId: Id<"ticketTypes">): Promise<void> {
  const tt = await ctx.db.get(ticketTypeId);
  if (!tt || tt.status === "Inactive" || typeof tt.maxQuantity !== "number") return;
  const snap = await capacitySnapshot(ctx, tt.eventId);
  const sold = snap.byTicket.get(tt._id) ?? 0;
  const next = sold >= tt.maxQuantity ? "SoldOut" : "Active";
  if (next !== tt.status) await ctx.db.patch(tt._id, { status: next });
}

/** 1-based place in line among the event's waitlisted registrations. */
export async function waitlistPosition(
  ctx: QueryCtx | MutationCtx,
  registration: Doc<"registrations">
): Promise<number | null> {
  if (registration.status !== "WaitListed") return null;
  const waiting = await ctx.db
    .query("registrations")
    .withIndex("by_eventId_status", (q) => q.eq("eventId", registration.eventId).eq("status", "WaitListed"))
    .take(2000);
  waiting.sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime);
  const index = waiting.findIndex((r) => r._id === registration._id);
  return index >= 0 ? index + 1 : null;
}

/**
 * Move waitlisted parties into open seats, oldest first. A party that doesn't
 * fit is skipped (not split), so a smaller party behind it can still go.
 */
export async function promoteFromWaitlist(ctx: MutationCtx, eventId: Id<"events">): Promise<Id<"registrations">[]> {
  const event = await ctx.db.get(eventId);
  if (!event || event.status === "Cancelled") return [];
  const waiting = await ctx.db
    .query("registrations")
    .withIndex("by_eventId_status", (q) => q.eq("eventId", eventId).eq("status", "WaitListed"))
    .take(2000);
  if (waiting.length === 0) return [];
  waiting.sort((a, b) => a.createdAt - b.createdAt || a._creationTime - b._creationTime);

  const snap = await capacitySnapshot(ctx, eventId);
  const ticketCache = new Map<Id<"ticketTypes">, Doc<"ticketTypes"> | null>();
  const promoted: Id<"registrations">[] = [];
  for (const reg of waiting) {
    if (!ticketCache.has(reg.ticketTypeId)) ticketCache.set(reg.ticketTypeId, await ctx.db.get(reg.ticketTypeId));
    const tt = ticketCache.get(reg.ticketTypeId);
    if (!tt || tt.status === "Inactive") continue;
    if (seatsLeft(event, tt, snap) < reg.quantity) continue;

    const withCreds = await ensureTicketCredentials(ctx, reg);
    await ctx.db.patch(reg._id, { status: "Confirmed", promotedAt: Date.now() });
    snap.eventConfirmed += reg.quantity;
    snap.byTicket.set(tt._id, (snap.byTicket.get(tt._id) ?? 0) + reg.quantity);
    promoted.push(reg._id);
    if (withCreds.attendeeEmail) await queueRegistrationEmail(ctx, reg._id, "WaitlistPromotion");
  }
  for (const id of ticketCache.keys()) await refreshTicketStatus(ctx, id);
  return promoted;
}

/** Cancel a registration and hand any freed seats to the waitlist. */
export async function cancelAndBackfill(
  ctx: MutationCtx,
  registration: Doc<"registrations">,
  opts: { notifyAttendee: boolean }
): Promise<{ promoted: Id<"registrations">[] }> {
  if (registration.status === "Cancelled") return { promoted: [] };
  const wasConfirmed = registration.status === "Confirmed";
  await ctx.db.patch(registration._id, { status: "Cancelled", cancelledAt: Date.now() });
  if (opts.notifyAttendee && registration.attendeeEmail) {
    await queueRegistrationEmail(ctx, registration._id, "Cancellation");
  }
  if (!wasConfirmed) return { promoted: [] };
  const promoted = await promoteFromWaitlist(ctx, registration.eventId);
  await refreshTicketStatus(ctx, registration.ticketTypeId);
  return { promoted };
}

// ─── Who can work an event's door ──────────────────────────────────────────

/** Staff who can check in at an event (same rule as assertCanCheckIn). */
export function staffCanWorkEvent(user: Doc<"users">, event: Doc<"events">): boolean {
  if (user.role === "Admin" || user.role === "Volunteer") return true;
  if (user.role === "EventCoordinator" || user.role === "Coordinator") {
    return event.coordinatorId === user._id || event.createdById === user._id;
  }
  return false;
}

/** Staff who can manage an event (same rule as assertCanManageEvent). */
export function staffCanManageEvent(user: Doc<"users">, event: Doc<"events">): boolean {
  if (user.role === "Admin") return true;
  if (user.role === "EventCoordinator" || user.role === "Coordinator") {
    return event.coordinatorId === user._id || event.createdById === user._id;
  }
  return false;
}
