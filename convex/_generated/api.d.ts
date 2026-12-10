/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as attendeeExports from "../attendeeExports.js";
import type * as checkIn from "../checkIn.js";
import type * as crons from "../crons.js";
import type * as emails from "../emails.js";
import type * as eventSponsors from "../eventSponsors.js";
import type * as events from "../events.js";
import type * as lib_attendees from "../lib/attendees.js";
import type * as lib_calendar from "../lib/calendar.js";
import type * as lib_csv from "../lib/csv.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_eventTime from "../lib/eventTime.js";
import type * as lib_ticketCode from "../lib/ticketCode.js";
import type * as pledges from "../pledges.js";
import type * as publicEvents from "../publicEvents.js";
import type * as registrations from "../registrations.js";
import type * as reminders from "../reminders.js";
import type * as reports from "../reports.js";
import type * as seating from "../seating.js";
import type * as seed from "../seed.js";
import type * as sessions from "../sessions.js";
import type * as speakers from "../speakers.js";
import type * as sponsors from "../sponsors.js";
import type * as ticketTypes from "../ticketTypes.js";
import type * as users from "../users.js";
import type * as venues from "../venues.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  attendeeExports: typeof attendeeExports;
  checkIn: typeof checkIn;
  crons: typeof crons;
  emails: typeof emails;
  eventSponsors: typeof eventSponsors;
  events: typeof events;
  "lib/attendees": typeof lib_attendees;
  "lib/calendar": typeof lib_calendar;
  "lib/csv": typeof lib_csv;
  "lib/email": typeof lib_email;
  "lib/eventTime": typeof lib_eventTime;
  "lib/ticketCode": typeof lib_ticketCode;
  pledges: typeof pledges;
  publicEvents: typeof publicEvents;
  registrations: typeof registrations;
  reminders: typeof reminders;
  reports: typeof reports;
  seating: typeof seating;
  seed: typeof seed;
  sessions: typeof sessions;
  speakers: typeof speakers;
  sponsors: typeof sponsors;
  ticketTypes: typeof ticketTypes;
  users: typeof users;
  venues: typeof venues;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
