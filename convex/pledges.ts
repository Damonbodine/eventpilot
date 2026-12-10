// Gala mode: the live paddle raise. Staff type pledges as paddles go up; the
// full-screen display and the staff page update instantly through queries.

import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { getStaffUser } from "./auth.helpers";
import { cleanText, staffCanManageEvent, staffCanWorkEvent, userError } from "./lib/attendees";

const MAX_PLEDGE = 10_000_000;

export const board = query({
  args: { eventId: v.id("events") },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) return null;
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanWorkEvent(user, event)) return null;
    const pledges = await ctx.db
      .query("pledges")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .order("desc")
      .take(2000);
    const live = pledges.filter((p) => !p.voidedAt);
    const total = live.reduce((sum, p) => sum + p.amount, 0);
    const paddles = new Set(live.map((p) => p.paddleNumber || p.donorName || p._id));
    return {
      event: { _id: event._id, name: event.name },
      canEditGoal: staffCanManageEvent(user, event),
      goal: event.paddleRaiseGoal ?? null,
      total,
      count: live.length,
      donors: paddles.size,
      largest: live.reduce((m, p) => Math.max(m, p.amount), 0),
      pledges: pledges.slice(0, 200).map((p) => ({
        _id: p._id,
        amount: p.amount,
        paddleNumber: p.paddleNumber ?? null,
        donorName: p.donorName ?? null,
        createdAt: p.createdAt,
        voided: !!p.voidedAt,
      })),
    };
  },
});

export const add = mutation({
  args: {
    eventId: v.id("events"),
    amount: v.number(),
    paddleNumber: v.optional(v.string()),
    donorName: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) throw userError("FORBIDDEN", "Please sign in with a staff account.");
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanWorkEvent(user, event)) throw userError("FORBIDDEN", "You can't record pledges for this event.");
    const amount = Math.round(args.amount * 100) / 100;
    if (!Number.isFinite(amount) || amount < 1 || amount > MAX_PLEDGE) {
      throw userError("INVALID_AMOUNT", "Enter an amount between $1 and $10,000,000.");
    }
    return await ctx.db.insert("pledges", {
      eventId: event._id,
      amount,
      paddleNumber: cleanText(args.paddleNumber, 12, "Paddle number"),
      donorName: cleanText(args.donorName, 80, "Donor name"),
      createdById: user._id,
      createdAt: Date.now(),
    });
  },
});

export const setVoided = mutation({
  args: { pledgeId: v.id("pledges"), voided: v.boolean() },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) throw userError("FORBIDDEN", "Please sign in with a staff account.");
    const pledge = await ctx.db.get(args.pledgeId);
    if (!pledge) throw userError("NOT_FOUND", "Pledge not found.");
    const event = await ctx.db.get(pledge.eventId);
    if (!event || !staffCanWorkEvent(user, event)) throw userError("FORBIDDEN", "You can't change pledges for this event.");
    await ctx.db.patch(pledge._id, { voidedAt: args.voided ? Date.now() : undefined });
  },
});

export const setGoal = mutation({
  args: { eventId: v.id("events"), goal: v.union(v.number(), v.null()) },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) throw userError("FORBIDDEN", "Please sign in with a staff account.");
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanManageEvent(user, event)) throw userError("FORBIDDEN", "Only this event's coordinators can set the goal.");
    if (args.goal !== null && (!Number.isFinite(args.goal) || args.goal < 1 || args.goal > 100_000_000)) {
      throw userError("INVALID_AMOUNT", "Enter a goal between $1 and $100,000,000.");
    }
    await ctx.db.patch(event._id, { paddleRaiseGoal: args.goal === null ? undefined : Math.round(args.goal) });
  },
});
