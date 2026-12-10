// Gala mode: tables, who sits where, and the data for printed table lists
// and place cards. Door staff can look; event managers can change seating.

import { mutation, query, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { getStaffUser } from "./auth.helpers";
import { cleanText, staffCanManageEvent, staffCanWorkEvent, userError } from "./lib/attendees";

const MAX_TABLES = 200;

async function requireManager(ctx: MutationCtx, eventId: Id<"events">) {
  const user = await getStaffUser(ctx);
  if (!user) throw userError("FORBIDDEN", "Please sign in with a staff account.");
  const event = await ctx.db.get(eventId);
  if (!event) throw userError("NOT_FOUND", "Event not found.");
  if (!staffCanManageEvent(user, event)) throw userError("FORBIDDEN", "Only this event's coordinators can change seating.");
  return { user, event };
}

function cleanCapacity(raw: number): number {
  if (!Number.isInteger(raw) || raw < 1 || raw > 50) throw userError("INVALID_CAPACITY", "Seats per table must be 1 to 50.");
  return raw;
}

function cleanTableName(raw: string): string {
  const name = cleanText(raw, 40, "Table name");
  if (!name) throw userError("INVALID_NAME", "Give the table a name.");
  return name;
}

export const forEvent = query({
  args: { eventId: v.id("events") },
  handler: async (ctx, args) => {
    const user = await getStaffUser(ctx);
    if (!user) return null;
    const event = await ctx.db.get(args.eventId);
    if (!event || !staffCanWorkEvent(user, event)) return null;

    const tables = await ctx.db
      .query("seatingTables")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(MAX_TABLES);
    tables.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt);
    const confirmed = await ctx.db
      .query("registrations")
      .withIndex("by_eventId_status", (q) => q.eq("eventId", args.eventId).eq("status", "Confirmed"))
      .take(3000);

    const guest = (r: Doc<"registrations">) => ({
      _id: r._id,
      attendeeName: r.attendeeName,
      organizationName: r.organizationName ?? null,
      quantity: r.quantity,
      specialRequests: r.specialRequests ?? null,
      checkedIn: r.checkedIn,
    });
    const byTable = new Map<Id<"seatingTables">, ReturnType<typeof guest>[]>();
    const unassigned: ReturnType<typeof guest>[] = [];
    const tableIds = new Set(tables.map((t) => t._id));
    for (const r of confirmed) {
      if (r.tableId && tableIds.has(r.tableId)) {
        const list = byTable.get(r.tableId) ?? [];
        list.push(guest(r));
        byTable.set(r.tableId, list);
      } else {
        unassigned.push(guest(r));
      }
    }
    const byName = (a: { attendeeName: string }, b: { attendeeName: string }) => a.attendeeName.localeCompare(b.attendeeName);
    unassigned.sort(byName);

    return {
      event: { _id: event._id, name: event.name, startDate: event.startDate, startDateMs: event.startDateMs },
      canEdit: staffCanManageEvent(user, event),
      tables: tables.map((t) => {
        const guests = (byTable.get(t._id) ?? []).sort(byName);
        return {
          _id: t._id,
          name: t.name,
          capacity: t.capacity,
          seated: guests.reduce((sum, g) => sum + g.quantity, 0),
          guests,
        };
      }),
      unassigned,
      unassignedSeats: unassigned.reduce((sum, g) => sum + g.quantity, 0),
    };
  },
});

export const addTables = mutation({
  args: { eventId: v.id("events"), count: v.number(), capacity: v.number(), prefix: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await requireManager(ctx, args.eventId);
    const capacity = cleanCapacity(args.capacity);
    if (!Number.isInteger(args.count) || args.count < 1 || args.count > 100) {
      throw userError("INVALID_COUNT", "Add 1 to 100 tables at a time.");
    }
    const prefix = cleanText(args.prefix, 30, "Table name") ?? "Table";
    const existing = await ctx.db
      .query("seatingTables")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(MAX_TABLES);
    if (existing.length + args.count > MAX_TABLES) throw userError("TOO_MANY", `An event can have at most ${MAX_TABLES} tables.`);
    const nextOrder = existing.reduce((m, t) => Math.max(m, t.sortOrder), 0);
    const now = Date.now();
    for (let i = 1; i <= args.count; i++) {
      await ctx.db.insert("seatingTables", {
        eventId: args.eventId,
        name: `${prefix} ${existing.length + i}`,
        capacity,
        sortOrder: nextOrder + i,
        createdAt: now,
      });
    }
  },
});

export const updateTable = mutation({
  args: { tableId: v.id("seatingTables"), name: v.optional(v.string()), capacity: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const table = await ctx.db.get(args.tableId);
    if (!table) throw userError("NOT_FOUND", "Table not found.");
    await requireManager(ctx, table.eventId);
    const patch: Partial<Doc<"seatingTables">> = {};
    if (args.name !== undefined) patch.name = cleanTableName(args.name);
    if (args.capacity !== undefined) patch.capacity = cleanCapacity(args.capacity);
    await ctx.db.patch(table._id, patch);
  },
});

export const removeTable = mutation({
  args: { tableId: v.id("seatingTables") },
  handler: async (ctx, args) => {
    const table = await ctx.db.get(args.tableId);
    if (!table) return;
    await requireManager(ctx, table.eventId);
    const seated = await ctx.db
      .query("registrations")
      .withIndex("by_tableId", (q) => q.eq("tableId", table._id))
      .take(200);
    for (const r of seated) await ctx.db.patch(r._id, { tableId: undefined });
    await ctx.db.delete(table._id);
  },
});

async function seatsUsed(ctx: MutationCtx, tableId: Id<"seatingTables">, except?: Id<"registrations">) {
  const seated = await ctx.db
    .query("registrations")
    .withIndex("by_tableId", (q) => q.eq("tableId", tableId))
    .take(200);
  return seated
    .filter((r) => r.status === "Confirmed" && r._id !== except)
    .reduce((sum, r) => sum + r.quantity, 0);
}

export const assign = mutation({
  args: { registrationId: v.id("registrations"), tableId: v.union(v.id("seatingTables"), v.null()) },
  handler: async (ctx, args) => {
    const reg = await ctx.db.get(args.registrationId);
    if (!reg) throw userError("NOT_FOUND", "Registration not found.");
    await requireManager(ctx, reg.eventId);
    if (args.tableId === null) {
      await ctx.db.patch(reg._id, { tableId: undefined });
      return;
    }
    const table = await ctx.db.get(args.tableId);
    if (!table || table.eventId !== reg.eventId) throw userError("NOT_FOUND", "Table not found.");
    const used = await seatsUsed(ctx, table._id, reg._id);
    if (used + reg.quantity > table.capacity) {
      const left = Math.max(0, table.capacity - used);
      throw userError("TABLE_FULL", `${table.name} has ${left} seat${left === 1 ? "" : "s"} left; this party needs ${reg.quantity}.`);
    }
    await ctx.db.patch(reg._id, { tableId: table._id });
  },
});

/**
 * Seat everyone who isn't seated yet: groups from the same organization stay
 * together where they fit, larger parties first, into the emptiest table
 * that has room. Existing assignments are never moved.
 */
export const autoSeat = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, args) => {
    await requireManager(ctx, args.eventId);
    const tables = await ctx.db
      .query("seatingTables")
      .withIndex("by_eventId", (q) => q.eq("eventId", args.eventId))
      .take(MAX_TABLES);
    tables.sort((a, b) => a.sortOrder - b.sortOrder);
    const free = new Map<Id<"seatingTables">, number>();
    for (const t of tables) free.set(t._id, t.capacity - (await seatsUsed(ctx, t._id)));

    const confirmed = await ctx.db
      .query("registrations")
      .withIndex("by_eventId_status", (q) => q.eq("eventId", args.eventId).eq("status", "Confirmed"))
      .take(3000);
    const tableIds = new Set(tables.map((t) => t._id));
    const waiting = confirmed.filter((r) => !r.tableId || !tableIds.has(r.tableId));

    // Group by organization; solo guests are their own group.
    const groups = new Map<string, Doc<"registrations">[]>();
    for (const r of waiting) {
      const key = r.organizationName?.trim().toLowerCase() || `solo:${r._id}`;
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const ordered = [...groups.values()].sort(
      (a, b) => b.reduce((s, r) => s + r.quantity, 0) - a.reduce((s, r) => s + r.quantity, 0)
    );

    let seated = 0;
    let unseated = 0;
    const place = async (r: Doc<"registrations">, preferred?: Id<"seatingTables">) => {
      let target: Id<"seatingTables"> | undefined;
      if (preferred && (free.get(preferred) ?? 0) >= r.quantity) target = preferred;
      if (!target) {
        let best = -1;
        for (const t of tables) {
          const left = free.get(t._id) ?? 0;
          if (left >= r.quantity && left > best) {
            best = left;
            target = t._id;
          }
        }
      }
      if (!target) {
        unseated += r.quantity;
        return undefined;
      }
      free.set(target, (free.get(target) ?? 0) - r.quantity);
      await ctx.db.patch(r._id, { tableId: target });
      seated += r.quantity;
      return target;
    };

    for (const group of ordered) {
      const total = group.reduce((s, r) => s + r.quantity, 0);
      // Prefer one table that fits the whole group.
      let home: Id<"seatingTables"> | undefined;
      for (const t of tables) if ((free.get(t._id) ?? 0) >= total) { home = t._id; break; }
      group.sort((a, b) => b.quantity - a.quantity);
      for (const r of group) {
        const at = await place(r, home);
        if (at && !home) home = at;
      }
    }
    return { seated, unseated };
  },
});
