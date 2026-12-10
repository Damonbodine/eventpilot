import { internalAction, internalMutation, mutation, query, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getStaffUser } from "./auth.helpers";
import { base64Utf8 } from "./lib/email";

const RESEND_URL = "https://api.resend.com/emails";
const MAX_ATTEMPTS = 4;

type Claimed = {
  to: string;
  subject: string;
  html: string;
  text: string;
  icsContent?: string;
  attempts: number;
};

// Takes a queued message for sending, so two runs never send it twice.
export const claim = internalMutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<Claimed | null> => {
    const msg = await ctx.db.get(args.id);
    if (!msg || msg.status !== "queued") return null;
    const attempts = msg.attempts + 1;
    await ctx.db.patch(args.id, { status: "sending", attempts });
    return {
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      icsContent: msg.icsContent,
      attempts,
    };
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("outbox"),
    status: v.union(v.literal("sent"), v.literal("logged"), v.literal("failed")),
    providerId: v.optional(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<void> => {
    await ctx.db.patch(args.id, {
      status: args.status,
      providerId: args.providerId,
      error: args.error,
      sentAt: args.status === "sent" || args.status === "logged" ? Date.now() : undefined,
    });
  },
});

export const requeue = internalMutation({
  args: { id: v.id("outbox"), error: v.string(), delayMs: v.number() },
  handler: async (ctx, args): Promise<void> => {
    await ctx.db.patch(args.id, { status: "queued", error: args.error });
    await ctx.scheduler.runAfter(args.delayMs, internal.emails.send, { id: args.id });
  },
});

export const send = internalAction({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<void> => {
    const msg: Claimed | null = await ctx.runMutation(internal.emails.claim, { id: args.id });
    if (!msg) return;

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM;
    if (!apiKey || !from) {
      await ctx.runMutation(internal.emails.finish, { id: args.id, status: "logged" });
      return;
    }

    const payload: Record<string, unknown> = {
      from,
      to: [msg.to],
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
    };
    const replyTo = process.env.EMAIL_REPLY_TO;
    if (replyTo) payload.reply_to = replyTo;
    if (msg.icsContent) {
      payload.attachments = [
        { filename: "event.ics", content: base64Utf8(msg.icsContent), content_type: "text/calendar" },
      ];
    }

    let error = "Unknown error";
    let retryable = true;
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          // Resend drops a repeat of the same key, so a retry never double-sends.
          "Idempotency-Key": `outbox-${args.id}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        await ctx.runMutation(internal.emails.finish, {
          id: args.id,
          status: "sent",
          providerId: typeof data.id === "string" ? data.id : undefined,
        });
        return;
      }
      const body = (await res.text().catch(() => "")).slice(0, 500);
      error = `Resend ${res.status}: ${body}`;
      retryable = res.status === 429 || res.status >= 500;
    } catch (e) {
      error = `Network error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 500);
    }

    if (retryable && msg.attempts < MAX_ATTEMPTS) {
      // 1 min, 5 min, 25 min
      const delayMs = 60_000 * Math.pow(5, msg.attempts - 1);
      await ctx.runMutation(internal.emails.requeue, { id: args.id, error, delayMs });
    } else {
      await ctx.runMutation(internal.emails.finish, { id: args.id, status: "failed", error });
    }
  },
});

// ─── Staff Outbox ──────────────────────────────────────────────────────────

type OutboxRow = Omit<Doc<"outbox">, "html" | "text" | "icsContent"> & {
  hasCalendar: boolean;
  eventName: string | null;
};

function canUseOutbox(user: Doc<"users">): boolean {
  return user.role === "Admin" || user.role === "EventCoordinator" || user.role === "Coordinator";
}

async function managedEventIds(ctx: QueryCtx, user: Doc<"users">): Promise<Id<"events">[]> {
  const coordinated = await ctx.db
    .query("events")
    .withIndex("by_coordinatorId", (q) => q.eq("coordinatorId", user._id))
    .take(200);
  const created = await ctx.db
    .query("events")
    .withIndex("by_createdById", (q) => q.eq("createdById", user._id))
    .take(200);
  return [...new Set([...coordinated, ...created].map((e) => e._id))];
}

async function canSeeMessage(ctx: QueryCtx, user: Doc<"users">, msg: Doc<"outbox">): Promise<boolean> {
  if (user.role === "Admin") return true;
  if (!canUseOutbox(user) || !msg.eventId) return false;
  const event = await ctx.db.get(msg.eventId);
  return !!event && (event.coordinatorId === user._id || event.createdById === user._id);
}

// Admins see every message; coordinators see messages about their events.
export const list = query({
  args: { status: v.optional(v.string()) },
  handler: async (
    ctx,
    args
  ): Promise<{ rows: OutboxRow[]; providerConfigured: boolean; allowed: boolean }> => {
    const user = await getStaffUser(ctx);
    if (!user || !canUseOutbox(user)) return { rows: [], providerConfigured: false, allowed: false };
    const providerConfigured = !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

    let rows: Doc<"outbox">[];
    if (user.role === "Admin") {
      rows = await ctx.db.query("outbox").order("desc").take(300);
    } else {
      rows = [];
      for (const eventId of await managedEventIds(ctx, user)) {
        const batch = await ctx.db
          .query("outbox")
          .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
          .order("desc")
          .take(100);
        rows.push(...batch);
      }
      rows.sort((a, b) => b._creationTime - a._creationTime);
      rows = rows.slice(0, 300);
    }
    if (args.status) rows = rows.filter((r) => r.status === args.status);

    const names = new Map<Id<"events">, string>();
    const out: OutboxRow[] = [];
    for (const msg of rows) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { html, text, icsContent, ...rest } = msg;
      let eventName: string | null = null;
      if (msg.eventId) {
        if (!names.has(msg.eventId)) names.set(msg.eventId, (await ctx.db.get(msg.eventId))?.name ?? "");
        eventName = names.get(msg.eventId) || null;
      }
      out.push({ ...rest, hasCalendar: !!icsContent, eventName });
    }
    return { rows: out, providerConfigured, allowed: true };
  },
});

export const get = query({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<Doc<"outbox"> | null> => {
    const user = await getStaffUser(ctx);
    if (!user || !canUseOutbox(user)) return null;
    const msg = await ctx.db.get(args.id);
    if (!msg || !(await canSeeMessage(ctx, user, msg))) return null;
    return msg;
  },
});

export const retry = mutation({
  args: { id: v.id("outbox") },
  handler: async (ctx, args): Promise<void> => {
    const user = await getStaffUser(ctx);
    if (!user || !canUseOutbox(user)) throw new Error("Access denied");
    const msg = await ctx.db.get(args.id);
    if (!msg || !(await canSeeMessage(ctx, user, msg))) throw new Error("Message not found");
    if (msg.status !== "failed" && msg.status !== "logged") {
      throw new Error("Only failed or logged messages can be sent again");
    }
    await ctx.db.patch(msg._id, { status: "queued", error: undefined, attempts: 0 });
    await ctx.scheduler.runAfter(0, internal.emails.send, { id: msg._id });
  },
});
