// No-account registration. Everything here is callable by anyone on the
// internet, so every function returns only what a member of the public may
// see, validates and bounds its input, and rate-limits writes.

import { mutation, query, QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { eventEndInstant, eventStartInstant } from "./lib/eventTime";
import {
  cancelAndBackfill,
  capacitySnapshot,
  cleanEmail,
  cleanName,
  cleanPhone,
  cleanText,
  generateToken,
  hitRateLimit,
  isWellFormedToken,
  maskEmail,
  refreshTicketStatus,
  seatsLeft,
  uniqueTicketCode,
  userError,
  waitlistPosition,
} from "./lib/attendees";
import { eventLocation, queueRegistrationEmail } from "./lib/email";

const MAX_PARTY = 10;
const HOUR = 3_600_000;

function isOpenToPublic(event: Doc<"events"> | null): event is Doc<"events"> {
  return !!event && event.isPublic && event.status === "Published";
}

/** Why registration is closed, or null when it's open. */
function closedReason(event: Doc<"events">, now: number): string | null {
  if (event.status !== "Published") return "Registration is closed for this event.";
  if (event.registrationDeadlineMs && now > event.registrationDeadlineMs) return "The registration deadline has passed.";
  const start = eventStartInstant(event);
  if (start !== null && now >= start) return "This event has already started.";
  return null;
}

function ticketUnavailableReason(tt: Doc<"ticketTypes">, now: number): string | null {
  if (tt.status === "Inactive") return "No longer available";
  if (tt.salesStartDateMs && now < tt.salesStartDateMs) return "Not on sale yet";
  if (tt.salesEndDateMs && now > tt.salesEndDateMs) return "Sales have ended";
  return null;
}

async function venueSummary(ctx: QueryCtx, event: Doc<"events">) {
  if (!event.venueId) return null;
  const venue = await ctx.db.get(event.venueId);
  if (!venue) return null;
  return { name: venue.name, address: venue.address, city: venue.city, state: venue.state, zip: venue.zip };
}

function safeEventFields(event: Doc<"events">) {
  return {
    _id: event._id,
    name: event.name,
    description: event.description ?? null,
    eventType: event.eventType,
    startDate: event.startDate,
    startDateMs: event.startDateMs,
    startTime: event.startTime,
    endDate: event.endDate,
    endDateMs: event.endDateMs,
    endTime: event.endTime,
    timezone: event.timezone,
    isVirtual: event.isVirtual,
    coverImageUrl: event.coverImageUrl ?? null,
    startsAt: eventStartInstant(event),
    endsAt: eventEndInstant(event),
  };
}

const EVENT_TYPES = new Set([
  "Fundraiser",
  "Gala",
  "Workshop",
  "Conference",
  "Webinar",
  "BoardMeeting",
  "CommunityEvent",
  "VolunteerOrientation",
  "AnnualMeeting",
  "Other",
]);

// ─── Browse ────────────────────────────────────────────────────────────────

export const listEvents = query({
  args: { eventType: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const now = Date.now();
    const events = await ctx.db
      .query("events")
      .withIndex("by_status", (q) => q.eq("status", "Published"))
      .take(300);
    const type = args.eventType && EVENT_TYPES.has(args.eventType) ? args.eventType : undefined;
    const upcoming = events.filter((e) => {
      if (!e.isPublic || (type && e.eventType !== type)) return false;
      const end = eventEndInstant(e);
      return end === null || end > now;
    });
    upcoming.sort((a, b) => (eventStartInstant(a) ?? 0) - (eventStartInstant(b) ?? 0));

    const out = [];
    for (const event of upcoming.slice(0, 60)) {
      const venue = await venueSummary(ctx, event);
      const snap = await capacitySnapshot(ctx, event._id);
      const tickets = await ctx.db
        .query("ticketTypes")
        .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
        .take(50);
      const onSale = tickets.filter((t) => !ticketUnavailableReason(t, now));
      let spotsLeft: number | null = null;
      if (onSale.length > 0) {
        const left = Math.max(...onSale.map((t) => seatsLeft(event, t, snap)));
        spotsLeft = Number.isFinite(left) ? left : null;
      }
      out.push({
        ...safeEventFields(event),
        venueName: venue?.name ?? null,
        venueCity: venue?.city ?? null,
        venueState: venue?.state ?? null,
        spotsLeft,
        isFull: spotsLeft === 0,
        priceFrom: onSale.length > 0 ? Math.min(...onSale.map((t) => t.price)) : null,
        registrationOpen: closedReason(event, now) === null && onSale.length > 0,
      });
    }
    return out;
  },
});

export const getEvent = query({
  args: { id: v.string() },
  handler: async (ctx, args) => {
    if (args.id.length > 64) return null;
    const eventId = ctx.db.normalizeId("events", args.id);
    if (!eventId) return null;
    const event = await ctx.db.get(eventId);
    if (!isOpenToPublic(event)) return null;

    const now = Date.now();
    const snap = await capacitySnapshot(ctx, event._id);
    const tickets = await ctx.db
      .query("ticketTypes")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .take(50);
    const ticketTypes = tickets
      .filter((t) => t.status !== "Inactive")
      .sort((a, b) => a.price - b.price || a.createdAt - b.createdAt)
      .map((t) => {
        const left = seatsLeft(event, t, snap);
        return {
          _id: t._id,
          name: t.name,
          description: t.description ?? null,
          price: t.price,
          seatsLeft: Number.isFinite(left) ? left : null,
          unavailableReason: ticketUnavailableReason(t, now),
          maxPerOrder: Math.min(MAX_PARTY, t.maxQuantity ?? MAX_PARTY),
        };
      });

    return {
      ...safeEventFields(event),
      venue: await venueSummary(ctx, event),
      ticketTypes,
      closedReason: closedReason(event, now),
    };
  },
});

// ─── Register ──────────────────────────────────────────────────────────────

export const register = mutation({
  args: {
    eventId: v.string(),
    ticketTypeId: v.string(),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    organizationName: v.optional(v.string()),
    quantity: v.number(),
    specialRequests: v.optional(v.string()),
    // Honeypot: hidden from people, filled in by naive bots.
    website: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args
  ): Promise<
    | { result: "Confirmed" | "WaitListed"; manageToken: string; waitlistPosition: number | null }
    | { result: "CheckEmail" }
  > => {
    const now = Date.now();
    const eventId = args.eventId.length <= 64 ? ctx.db.normalizeId("events", args.eventId) : null;
    const event = eventId ? await ctx.db.get(eventId) : null;
    if (!isOpenToPublic(event)) throw userError("NOT_FOUND", "This event isn't open for registration.");

    const attendeeName = cleanName(args.name);
    const attendeeEmail = cleanEmail(args.email);
    const attendeePhone = cleanPhone(args.phone);
    const organizationName = cleanText(args.organizationName, 120, "Organization");
    const specialRequests = cleanText(args.specialRequests, 500, "Notes");
    if (!Number.isInteger(args.quantity) || args.quantity < 1 || args.quantity > MAX_PARTY) {
      throw userError("INVALID_QUANTITY", `You can register 1 to ${MAX_PARTY} people at a time.`);
    }

    // A flood guard for the whole event, then a tighter one per address.
    await hitRateLimit(ctx, `reg-event:${event._id}`, 300, HOUR, "We're getting a lot of registrations right now. Please try again in a few minutes.");
    await hitRateLimit(ctx, `reg:${event._id}:${attendeeEmail}`, 5, HOUR, "Too many attempts for this email address. Please try again later.");

    if (args.website && args.website.trim() !== "") return { result: "CheckEmail" };

    const closed = closedReason(event, now);
    if (closed) throw userError("CLOSED", closed);

    const ticketTypeId = args.ticketTypeId.length <= 64 ? ctx.db.normalizeId("ticketTypes", args.ticketTypeId) : null;
    const ticketType = ticketTypeId ? await ctx.db.get(ticketTypeId) : null;
    if (!ticketType || ticketType.eventId !== event._id) throw userError("INVALID_TICKET", "Please choose a ticket type.");
    const unavailable = ticketUnavailableReason(ticketType, now);
    if (unavailable) throw userError("TICKET_UNAVAILABLE", `${ticketType.name}: ${unavailable.toLowerCase()}.`);
    if (ticketType.maxQuantity !== undefined && args.quantity > ticketType.maxQuantity) {
      throw userError("INVALID_QUANTITY", `${ticketType.name} allows at most ${ticketType.maxQuantity} per order.`);
    }

    // Already registered with this address? Re-send their link instead of
    // making a duplicate, and don't reveal anything to whoever is asking.
    const existing = await ctx.db
      .query("registrations")
      .withIndex("by_attendeeEmail", (q) => q.eq("attendeeEmail", attendeeEmail))
      .take(200);
    const active = existing.find((r) => r.eventId === event._id && r.status !== "Cancelled");
    if (active) {
      let reg = active;
      if (!reg.manageToken) {
        const manageToken = generateToken();
        await ctx.db.patch(reg._id, { manageToken });
        reg = { ...reg, manageToken };
      }
      if (reg.status === "Confirmed" && !reg.ticketCode) {
        await ctx.db.patch(reg._id, { ticketCode: await uniqueTicketCode(ctx) });
      }
      await queueRegistrationEmail(
        ctx,
        reg._id,
        reg.status === "Confirmed" ? "RegistrationConfirmation" : "WaitlistJoined",
        { waitlistPosition: (await waitlistPosition(ctx, reg)) ?? undefined }
      );
      return { result: "CheckEmail" };
    }

    const snap = await capacitySnapshot(ctx, event._id);
    const status = seatsLeft(event, ticketType, snap) >= args.quantity ? "Confirmed" : "WaitListed";
    const totalAmount = ticketType.price * args.quantity;
    const manageToken = generateToken();
    const id: Id<"registrations"> = await ctx.db.insert("registrations", {
      eventId: event._id,
      ticketTypeId: ticketType._id,
      attendeeName,
      attendeeEmail,
      attendeePhone,
      organizationName,
      quantity: args.quantity,
      totalAmount,
      paymentStatus: totalAmount === 0 ? "Paid" : "Pending",
      registrationDate: now,
      specialRequests,
      status,
      checkedIn: false,
      createdAt: now,
      ticketCode: status === "Confirmed" ? await uniqueTicketCode(ctx) : undefined,
      manageToken,
      source: "Public",
    });

    let position: number | null = null;
    if (status === "Confirmed") {
      await refreshTicketStatus(ctx, ticketType._id);
      await queueRegistrationEmail(ctx, id, "RegistrationConfirmation");
    } else {
      const reg = await ctx.db.get(id);
      position = reg ? await waitlistPosition(ctx, reg) : null;
      await queueRegistrationEmail(ctx, id, "WaitlistJoined", { waitlistPosition: position ?? undefined });
    }
    return { result: status, manageToken, waitlistPosition: position };
  },
});

// ─── The attendee's own ticket page (/r/<token>) ───────────────────────────

export const getByToken = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    if (!isWellFormedToken(args.token)) return null;
    const reg = await ctx.db
      .query("registrations")
      .withIndex("by_manageToken", (q) => q.eq("manageToken", args.token))
      .first();
    if (!reg) return null;
    const event = await ctx.db.get(reg.eventId);
    if (!event) return null;
    const ticketType = await ctx.db.get(reg.ticketTypeId);
    const now = Date.now();
    const startsAt = eventStartInstant(event);
    const confirmed = reg.status === "Confirmed";
    const canCancel =
      reg.status !== "Cancelled" && event.status !== "Cancelled" && !reg.checkedIn && (startsAt === null || now < startsAt);

    return {
      registrationId: reg._id,
      attendeeName: reg.attendeeName,
      maskedEmail: reg.attendeeEmail ? maskEmail(reg.attendeeEmail) : null,
      status: reg.status,
      quantity: reg.quantity,
      ticketTypeName: ticketType?.name ?? "General admission",
      totalAmount: reg.totalAmount,
      paymentStatus: reg.paymentStatus,
      ticketCode: confirmed ? reg.ticketCode ?? null : null,
      checkedIn: reg.checkedIn,
      waitlistPosition: await waitlistPosition(ctx, reg),
      canCancel,
      event: {
        ...safeEventFields(event),
        status: event.status,
        location: await eventLocation(ctx, event),
        virtualLink:
          confirmed && event.isVirtual && event.virtualLink && /^https?:\/\//.test(event.virtualLink)
            ? event.virtualLink
            : null,
        publicPage: isOpenToPublic(event),
      },
    };
  },
});

export const cancelByToken = mutation({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    if (!isWellFormedToken(args.token)) throw userError("NOT_FOUND", "We couldn't find that registration.");
    await hitRateLimit(ctx, `cancel:${args.token.slice(0, 24)}`, 10, HOUR, "Too many attempts. Please try again later.");
    const reg = await ctx.db
      .query("registrations")
      .withIndex("by_manageToken", (q) => q.eq("manageToken", args.token))
      .first();
    if (!reg) throw userError("NOT_FOUND", "We couldn't find that registration.");
    if (reg.status === "Cancelled") return { ok: true };
    if (reg.checkedIn) throw userError("CHECKED_IN", "You've already checked in, so this can't be cancelled online.");
    const event = await ctx.db.get(reg.eventId);
    const startsAt = event ? eventStartInstant(event) : null;
    if (startsAt !== null && Date.now() >= startsAt) {
      throw userError("STARTED", "This event has already started. Please contact the organizer.");
    }
    await cancelAndBackfill(ctx, reg, { notifyAttendee: true });
    return { ok: true };
  },
});
