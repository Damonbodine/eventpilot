import { query } from "./_generated/server";
import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { getStaffUser } from "./auth.helpers";
import { staffCanManageEvent } from "./lib/attendees";
import { toCsv } from "./lib/csv";

/** The attendee list as CSV, for event managers only. */
export const attendeesCsv = query({
  args: { eventId: v.id("events") },
  handler: async (ctx, args): Promise<{ filename: string; csv: string } | null> => {
    const user = await getStaffUser(ctx);
    if (!user) return null;
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanManageEvent(user, event)) return null;

    const regs = await ctx.db
      .query("registrations")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(5000);
    const ticketNames = new Map<Id<"ticketTypes">, string>();
    const tableNames = new Map<Id<"seatingTables">, string>();
    const rows = [];
    for (const r of regs.sort((a, b) => a.createdAt - b.createdAt)) {
      if (!ticketNames.has(r.ticketTypeId)) ticketNames.set(r.ticketTypeId, (await ctx.db.get(r.ticketTypeId))?.name ?? "");
      if (r.tableId && !tableNames.has(r.tableId)) tableNames.set(r.tableId, (await ctx.db.get(r.tableId))?.name ?? "");
      rows.push([
        r.attendeeName,
        r.attendeeEmail,
        r.attendeePhone ?? "",
        r.organizationName ?? "",
        ticketNames.get(r.ticketTypeId) ?? "",
        r.quantity,
        r.status,
        r.paymentStatus,
        r.totalAmount,
        r.ticketCode ?? "",
        r.checkedIn ? "Yes" : "No",
        r.checkedInAt ? new Date(r.checkedInAt).toISOString() : "",
        r.tableId ? tableNames.get(r.tableId) ?? "" : "",
        r.source ?? "Staff",
        new Date(r.createdAt).toISOString(),
        r.specialRequests ?? "",
      ]);
    }
    const header = [
      "Name", "Email", "Phone", "Organization", "Ticket", "Party size", "Status", "Payment",
      "Amount", "Ticket code", "Checked in", "Checked in at", "Table", "Source", "Registered at", "Notes",
    ];
    const slug = event.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "event";
    return { filename: `${slug}-attendees.csv`, csv: toCsv(header, rows) };
  },
});
