import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("attendee reminders and thank-yous", { minutes: 15 }, internal.reminders.sendDue, {});
crons.interval("prune abuse-limit counters", { hours: 6 }, internal.reminders.housekeeping, {});

export default crons;
