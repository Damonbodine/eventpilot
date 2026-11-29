import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getStaffUser, getAuthenticatedUser, assertRole } from "./auth.helpers";

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    return user ?? null;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    if (!(await getStaffUser(ctx))) return [];
    return await ctx.db.query("users").order("desc").take(200);
  },
});

const ROLE = v.union(
  v.literal("Admin"),
  v.literal("EventCoordinator"),
  v.literal("Coordinator"),
  v.literal("Volunteer"),
  v.literal("Registrant")
);

/**
 * Creates or refreshes the signed-in user's record from their verified identity.
 * New accounts are Registrants; an Admin grants staff roles on the Team page.
 */
export const upsertUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");
    const profile = {
      email: identity.email ?? "",
      firstName: identity.givenName,
      lastName: identity.familyName,
      imageUrl: identity.pictureUrl,
      lastLoginAt: Date.now(),
    };

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, profile);
      return existing._id;
    }
    return await ctx.db.insert("users", {
      clerkId: identity.tokenIdentifier,
      ...profile,
      role: "Registrant",
      isActive: true,
      createdAt: Date.now(),
    });
  },
});

/** Admin only: change a user's role or switch their access off and on. */
export const updateAccess = mutation({
  args: {
    userId: v.id("users"),
    role: v.optional(ROLE),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const me = await getAuthenticatedUser(ctx);
    assertRole(me, ["Admin"]);
    if (args.userId === me._id) throw new Error("You can't change your own access");
    const target = await ctx.db.get(args.userId);
    if (!target) throw new Error("User not found");
    const patch: { role?: typeof target.role; isActive?: boolean; updatedAt: number } = { updatedAt: Date.now() };
    if (args.role !== undefined) patch.role = args.role;
    if (args.isActive !== undefined) patch.isActive = args.isActive;
    await ctx.db.patch(args.userId, patch);
  },
});

/**
 * First-admin bootstrap, run from the CLI after that person has signed in once:
 *   npx convex run users:activateAdmin '{"email":"you@yourorg.org"}' --prod
 */
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(2);
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}. Sign in once first.`);
    }
    await ctx.db.patch(matches[0]._id, { role: "Admin", isActive: true, updatedAt: Date.now() });
  },
});
