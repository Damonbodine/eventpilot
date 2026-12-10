// Day-before reminders and next-day thank-yous, queued by a cron. Each
// registration gets each email at most once: the sent time is stamped in the
// same transaction that queues the message.

import { internalMutation } from "./_generated/server";
import { Doc } from "./_generated/dataModel";
import { eventEndInstant, eventStartInstant } from "./lib/eventTime";
import { ensureTicketCredentials, pruneRateLimits } from "./lib/attendees";
import { queueRegistrationEmail } from "./lib/email";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const MAX_EMAILS_PER_RUN = 200;

export const sendDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let queued = 0;
    const events = await ctx.db
      .query("events")
      .withIndex("by_status", (q) => q.eq("status", "Published"))
      .take(500);
    const completed = await ctx.db
      .query("events")
      .withIndex("by_status", (q) => q.eq("status", "Completed"))
      .order("desc")
      .take(100);

    const registrationsFor = async (event: Doc<"events">) =>
      await ctx.db
        .query("registrations")
        .withIndex("by_eventId_status", (q) => q.eq("eventId", event._id).eq("status", "Confirmed"))
        .take(3000);

    // Reminders: the event starts within the next 24 hours.
    for (const event of events) {
      if (queued >= MAX_EMAILS_PER_RUN) break;
      const start = eventStartInstant(event);
      if (start === null || start <= now || start - now > DAY) continue;
      for (const reg of await registrationsFor(event)) {
        if (queued >= MAX_EMAILS_PER_RUN) break;
        if (reg.reminderSentAt || !reg.attendeeEmail || reg.checkedIn) continue;
        // Someone who got their ticket in the last 6 hours doesn't need a nudge.
        if (now - (reg.promotedAt ?? reg.createdAt) < 6 * HOUR) {
          await ctx.db.patch(reg._id, { reminderSentAt: now });
          continue;
        }
        await ensureTicketCredentials(ctx, reg);
        await ctx.db.patch(reg._id, { reminderSentAt: now });
        await queueRegistrationEmail(ctx, reg._id, "Reminder");
        queued++;
      }
    }

    // Thank-yous: the event ended in the last 3 days (but at least an hour ago).
    for (const event of [...events, ...completed]) {
      if (queued >= MAX_EMAILS_PER_RUN) break;
      const end = eventEndInstant(event);
      if (end === null || now - end < HOUR || now - end > 3 * DAY) continue;
      const regs = await registrationsFor(event);
      // If nobody was checked in, staff didn't use check-in: thank everyone.
      const usedCheckIn = regs.some((r) => r.checkedIn);
      for (const reg of regs) {
        if (queued >= MAX_EMAILS_PER_RUN) break;
        if (reg.thankYouSentAt || !reg.attendeeEmail) continue;
        if (usedCheckIn && !reg.checkedIn) {
          await ctx.db.patch(reg._id, { thankYouSentAt: now });
          continue;
        }
        await ctx.db.patch(reg._id, { thankYouSentAt: now });
        await queueRegistrationEmail(ctx, reg._id, "ThankYou");
        queued++;
      }
    }
    return { queued };
  },
});

export const housekeeping = internalMutation({
  args: {},
  handler: async (ctx) => {
    return { rateLimitsRemoved: await pruneRateLimits(ctx) };
  },
});
