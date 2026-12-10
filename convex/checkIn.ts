// The door: a live roster, one-tap check-in by name or ticket code, undo,
// and walk-ins. Staff only; every action is safe to repeat (a double tap or a
// second scan of the same QR code never errors or double counts).

import { mutation, query, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getStaffUser } from "./auth.helpers";
import {
  capacitySnapshot,
  cleanEmail,
  cleanName,
  generateToken,
  refreshTicketStatus,
  staffCanWorkEvent,
  uniqueTicketCode,
  userError,
} from "./lib/attendees";
import { extractTicketCode } from "./lib/ticketCode";

async function requireDoorStaff(ctx: MutationCtx, eventId: Id<"events">) {
  const user = await getStaffUser(ctx);
  if (!user) throw userError("FORBIDDEN", "Please sign in with a staff account.");
  const event = await ctx.db.get(eventId);
  if (!event) throw userError("NOT_FOUND", "Event not found.");
  if (!staffCanWorkEvent(user, event)) throw userError("FORBIDDEN", "You don't have check-in access for this event.");
  return { user, event };
}

export const roster = query({
  args: { eventId: v.id("events") },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) return null;
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanWorkEvent(user, event)) return null;

    const regs = await ctx.db
      .query("registrations")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(3000);
    const ticketNames = new Map<Id<"ticketTypes">, string>();
    const tableNames = new Map<Id<"seatingTables">, string>();
    const rows = [];
    let registered = 0;
    let checkedIn = 0;
    let walkIns = 0;
    let waitlisted = 0;
    for (const r of regs) {
      if (r.status === "Cancelled") continue;
      if (r.status === "WaitListed") {
        waitlisted += r.quantity;
        continue;
      }
      registered += r.quantity;
      if (r.checkedIn) checkedIn += r.quantity;
      if (r.source === "WalkIn") walkIns += r.quantity;
      if (!ticketNames.has(r.ticketTypeId)) ticketNames.set(r.ticketTypeId, (await ctx.db.get(r.ticketTypeId))?.name ?? "Ticket");
      if (r.tableId && !tableNames.has(r.tableId)) tableNames.set(r.tableId, (await ctx.db.get(r.tableId))?.name ?? "");
      rows.push({
        _id: r._id,
        attendeeName: r.attendeeName,
        attendeeEmail: r.attendeeEmail,
        organizationName: r.organizationName ?? null,
        quantity: r.quantity,
        ticketTypeName: ticketNames.get(r.ticketTypeId) ?? "Ticket",
        ticketCode: r.ticketCode ?? null,
        checkedIn: r.checkedIn,
        checkedInAt: r.checkedInAt ?? null,
        source: r.source ?? "Staff",
        tableName: r.tableId ? tableNames.get(r.tableId) || null : null,
        specialRequests: r.specialRequests ?? null,
        paymentStatus: r.paymentStatus,
        totalAmount: r.totalAmount,
      });
    }
    rows.sort((a, b) => a.attendeeName.localeCompare(b.attendeeName));

    const tickets = await ctx.db
      .query("ticketTypes")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(50);
    return {
      event: { _id: event._id, name: event.name, maxCapacity: event.maxCapacity ?? null, status: event.status },
      counts: { registered, checkedIn, walkIns, waitlisted, remaining: registered - checkedIn },
      rows,
      ticketTypes: tickets.filter((t) => t.status !== "Inactive").map((t) => ({ _id: t._id, name: t.name, price: t.price })),
    };
  },
});

async function markCheckedIn(ctx: MutationCtx, reg: Doc<"registrations">, userId: Id<"users">) {
  if (reg.checkedIn) return { alreadyCheckedIn: true, checkedInAt: reg.checkedInAt ?? null };
  const checkedInAt = Date.now();
  await ctx.db.patch(reg._id, { checkedIn: true, checkedInAt, checkedInById: userId });
  return { alreadyCheckedIn: false, checkedInAt };
}

export const checkIn = mutation({
  args: { registrationId: v.id("registrations") },
  handler: async (ctx, args) => {
    const reg = await ctx.db.get(args.registrationId);
    if (!reg) throw userError("NOT_FOUND", "Registration not found.");
    const { user } = await requireDoorStaff(ctx, reg.eventId);
    if (reg.status === "Cancelled") throw userError("CANCELLED", "This registration was cancelled.");
    if (reg.status === "WaitListed") throw userError("WAITLISTED", "This person is on the waitlist, not confirmed. Add them as a walk-in if there's room.");
    return await markCheckedIn(ctx, reg, user._id);
  },
});

export const undoCheckIn = mutation({
  args: { registrationId: v.id("registrations") },
  handler: async (ctx, args) => {
    const reg = await ctx.db.get(args.registrationId);
    if (!reg) throw userError("NOT_FOUND", "Registration not found.");
    await requireDoorStaff(ctx, reg.eventId);
    if (reg.checkedIn) await ctx.db.patch(reg._id, { checkedIn: false, checkedInAt: undefined, checkedInById: undefined });
    return { ok: true };
  },
});

/** For a scanned QR code or a typed ticket code. Never throws on a bad code. */
export const checkInByCode = mutation({
  args: { eventId: v.id("events"), code: v.string() },
  handler: async (ctx, args) => {
    const { user } = await requireDoorStaff(ctx, args.eventId);
    const code = extractTicketCode(args.code);
    if (!code) return { result: "Unreadable" as const };
    const reg = await ctx.db
      .query("registrations")
      .withIndex("by_ticketCode", (q) => q.eq("ticketCode", code))
      .first();
    if (!reg) return { result: "NotFound" as const, code };
    if (reg.eventId !== args.eventId) {
      // Say which event only if this person may work that one too.
      const other = await ctx.db.get(reg.eventId);
      const name = other && staffCanWorkEvent(user, other) ? other.name : null;
      return { result: "WrongEvent" as const, code, otherEventName: name };
    }
    const who = {
      registrationId: reg._id,
      attendeeName: reg.attendeeName,
      quantity: reg.quantity,
      ticketTypeName: (await ctx.db.get(reg.ticketTypeId))?.name ?? "Ticket",
      code,
    };
    if (reg.status === "Cancelled") return { result: "Cancelled" as const, ...who };
    if (reg.status === "WaitListed") return { result: "WaitListed" as const, ...who };
    const res = await markCheckedIn(ctx, reg, user._id);
    return { result: res.alreadyCheckedIn ? ("AlreadyCheckedIn" as const) : ("CheckedIn" as const), checkedInAt: res.checkedInAt, ...who };
  },
});

export const walkIn = mutation({
  args: {
    eventId: v.id("events"),
    ticketTypeId: v.id("ticketTypes"),
    name: v.string(),
    email: v.optional(v.string()),
    quantity: v.number(),
    paymentStatus: v.optional(v.union(v.literal("Paid"), v.literal("Comped"), v.literal("Pending"))),
  },
  handler: async (ctx, args) => {
    const { user, event } = await requireDoorStaff(ctx, args.eventId);
    const ticketType = await ctx.db.get(args.ticketTypeId);
    if (!ticketType || ticketType.eventId !== event._id) throw userError("INVALID_TICKET", "Pick a ticket type.");
    const attendeeName = cleanName(args.name);
    const email = args.email?.trim() ? cleanEmail(args.email) : "";
    if (!Number.isInteger(args.quantity) || args.quantity < 1 || args.quantity > 20) {
      throw userError("INVALID_QUANTITY", "Party size must be 1 to 20.");
    }

    const snap = await capacitySnapshot(ctx, event._id);
    const overCapacity =
      typeof event.maxCapacity === "number" && snap.eventConfirmed + args.quantity > event.maxCapacity;
    const now = Date.now();
    const totalAmount = ticketType.price * args.quantity;
    const id = await ctx.db.insert("registrations", {
      eventId: event._id,
      ticketTypeId: ticketType._id,
      attendeeName,
      attendeeEmail: email,
      quantity: args.quantity,
      totalAmount,
      paymentStatus: args.paymentStatus ?? (totalAmount === 0 ? "Paid" : "Pending"),
      registrationDate: now,
      status: "Confirmed",
      checkedIn: true,
      checkedInAt: now,
      checkedInById: user._id,
      registeredById: user._id,
      createdAt: now,
      ticketCode: await uniqueTicketCode(ctx),
      manageToken: email ? generateToken() : undefined,
      source: "WalkIn",
    });
    await refreshTicketStatus(ctx, ticketType._id);
    return { registrationId: id, overCapacity };
  },
});
