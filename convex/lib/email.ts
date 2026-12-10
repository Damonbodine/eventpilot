// Shared email layer.
//
// Mutations call `queueRegistrationEmail` (or `enqueueEmail`), which records
// the message in the `outbox` table and schedules `emails.send`. Sending
// happens in that action, never inside the mutation, so a slow or failing
// email provider can't block or roll back a registration. With RESEND_API_KEY
// and EMAIL_FROM set in Convex the action sends through Resend's HTTP API;
// without them it marks the message "logged" so staff can read it on the
// Outbox page.

import { MutationCtx, QueryCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { eventEndInstant, eventStartInstant, formatEventDay, formatEventWhen } from "./eventTime";
import { buildIcs, googleCalendarUrl, type CalendarEventInput } from "./calendar";

export type EmailKind = Doc<"outbox">["kind"];

/** Absolute site origin from SITE_URL, or "" so links fall back to paths. */
export function siteUrl(): string {
  const raw = (process.env.SITE_URL ?? "").trim();
  if (!/^https?:\/\//i.test(raw)) return "";
  return raw.replace(/\/+$/, "");
}

export function orgName(): string {
  const raw = (process.env.ORG_NAME ?? "").trim();
  return raw ? raw.slice(0, 80) : "EventPilot";
}

export function manageUrl(token: string): string {
  return `${siteUrl()}/r/${token}`;
}

export function publicEventUrl(eventId: Id<"events">): string {
  return `${siteUrl()}/e/${eventId}`;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Base64 of a string's UTF-8 bytes (no Buffer in the Convex runtime). */
export function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[n & 63] : "=";
  }
  return out;
}

export function formatMoney(amount: number): string {
  return `$${amount.toFixed(amount % 1 === 0 ? 0 : 2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
}

// ─── Layout ────────────────────────────────────────────────────────────────

type EmailBody = {
  preheader: string;
  heading: string;
  intro: string;
  ticketCode?: string;
  details?: { label: string; value: string }[];
  cta?: { label: string; url: string };
  links?: { label: string; url: string }[];
  outro?: string;
};

// Every value passed in is plain text; this function escapes it all. No
// images, so the message reads the same with remote images blocked.
export function renderEmail(body: EmailBody): { html: string; text: string } {
  const e = escapeHtml;
  const org = orgName();
  const detailRows = (body.details ?? [])
    .map(
      (d) =>
        `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px;width:96px;vertical-align:top">${e(d.label)}</td>` +
        `<td style="padding:6px 0;color:#111827;font-size:14px;font-weight:600">${e(d.value)}</td></tr>`
    )
    .join("");
  const ticket = body.ticketCode
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 20px;background:#f5f3ff;border-radius:12px"><tr><td style="padding:16px;text-align:center">` +
      `<p style="margin:0 0 4px;font-size:12px;color:#6b7280;text-transform:uppercase;letter-spacing:.06em">Ticket code</p>` +
      `<p style="margin:0;font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:.12em;color:#111827">${e(body.ticketCode)}</p>` +
      `<p style="margin:6px 0 0;font-size:12px;color:#6b7280">Show the QR code on your ticket page at the door, or just tell us this code.</p>` +
      `</td></tr></table>`
    : "";
  const cta = body.cta
    ? `<p style="margin:28px 0 8px"><a href="${e(body.cta.url)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">${e(body.cta.label)}</a></p>`
    : "";
  const links = (body.links ?? [])
    .map((l) => `<a href="${e(l.url)}" style="color:#4f46e5;text-decoration:none;font-size:13px;margin-right:16px">${e(l.label)}</a>`)
    .join("");

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${e(body.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td>
<p style="margin:0 0 20px;font-size:13px;font-weight:600;color:#4f46e5;letter-spacing:.04em;text-transform:uppercase">${e(org)}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#111827">${e(body.heading)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151">${e(body.intro)}</p>
${ticket}
${detailRows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #eee;border-bottom:1px solid #eee;padding:8px 0">${detailRows}</table>` : ""}
${cta}
${links ? `<p style="margin:16px 0 0">${links}</p>` : ""}
${body.outro ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#6b7280">${e(body.outro)}</p>` : ""}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:#9ca3af">Sent by ${e(org)} through EventPilot.</p>
</td></tr></table></body></html>`;

  const text = [
    body.heading,
    "",
    body.intro,
    ...(body.ticketCode ? ["", `Ticket code: ${body.ticketCode}`] : []),
    "",
    ...(body.details ?? []).map((d) => `${d.label}: ${d.value}`),
    ...(body.cta ? ["", `${body.cta.label}: ${body.cta.url}`] : []),
    ...(body.links ?? []).map((l) => `${l.label}: ${l.url}`),
    ...(body.outro ? ["", body.outro] : []),
    "",
    `Sent by ${org} through EventPilot.`,
  ].join("\n");

  return { html, text };
}

// ─── Queueing ──────────────────────────────────────────────────────────────

export async function enqueueEmail(
  ctx: MutationCtx,
  message: {
    kind: EmailKind;
    to: string;
    subject: string;
    html: string;
    text: string;
    icsContent?: string;
    registrationId?: Id<"registrations">;
    eventId?: Id<"events">;
  }
): Promise<Id<"outbox">> {
  const id = await ctx.db.insert("outbox", { ...message, status: "queued", attempts: 0 });
  await ctx.scheduler.runAfter(0, internal.emails.send, { id });
  return id;
}

/** Where the event happens, as one line. */
export async function eventLocation(ctx: QueryCtx | MutationCtx, event: Doc<"events">): Promise<string> {
  if (event.venueId) {
    const venue = await ctx.db.get(event.venueId);
    if (venue) return `${venue.name}, ${venue.address}, ${venue.city}, ${venue.state} ${venue.zip}`;
  }
  return event.isVirtual ? "Online" : "Location to be announced";
}

/** Calendar entry for one registration (also used by the ticket page). */
export function calendarEntry(
  event: Doc<"events">,
  registrationId: Id<"registrations">,
  location: string,
  manageLink: string | undefined
): CalendarEventInput | null {
  const start = eventStartInstant(event);
  const end = eventEndInstant(event);
  if (start === null || end === null) return null;
  return {
    uid: `registration-${registrationId}@eventpilot`,
    title: event.name,
    location,
    description: manageLink ? `Your ticket and cancellation link: ${manageLink}` : `Your registration with ${orgName()}.`,
    start,
    end,
    url: manageLink,
  };
}

/**
 * Compose and queue one email about a registration. Returns null when the
 * attendee has no email address (for example a walk-in who skipped it).
 */
export async function queueRegistrationEmail(
  ctx: MutationCtx,
  registrationId: Id<"registrations">,
  kind: EmailKind,
  extra?: { waitlistPosition?: number }
): Promise<Id<"outbox"> | null> {
  const reg = await ctx.db.get(registrationId);
  if (!reg || !reg.attendeeEmail) return null;
  const event = await ctx.db.get(reg.eventId);
  const ticketType = await ctx.db.get(reg.ticketTypeId);
  if (!event) return null;

  const location = await eventLocation(ctx, event);
  const manage = reg.manageToken ? manageUrl(reg.manageToken) : undefined;
  const firstName = reg.attendeeName.split(/\s+/)[0] || "there";
  const when = formatEventWhen(event);
  const shortDay = formatEventDay(event.startDate, event.startDateMs);
  const cal = calendarEntry(event, reg._id, location, manage);
  const party = reg.quantity > 1 ? `${reg.quantity} people` : "1 person";

  const details = [
    { label: "Event", value: event.name },
    { label: "When", value: when },
    { label: "Where", value: location },
    { label: "Ticket", value: `${ticketType?.name ?? "General"} for ${party}` },
  ];
  if (reg.status === "Confirmed" && event.isVirtual && event.virtualLink && /^https?:\/\//.test(event.virtualLink)) {
    details.push({ label: "Join online", value: event.virtualLink });
  }
  if (reg.paymentStatus === "Pending" && reg.totalAmount > 0 && reg.status === "Confirmed") {
    details.push({ label: "Amount due", value: `${formatMoney(reg.totalAmount)}. The organizer will follow up about payment.` });
  }
  const links = [
    ...(cal ? [{ label: "Add to Google Calendar", url: googleCalendarUrl(cal) }] : []),
    ...(manage ? [{ label: "View or cancel", url: manage }] : []),
  ];
  const ticketCta = manage ? { label: "Open my ticket", url: manage } : undefined;

  let subject: string;
  let body: EmailBody;
  let icsContent: string | undefined;

  switch (kind) {
    case "RegistrationConfirmation":
      subject = `You're registered: ${event.name} on ${shortDay}`;
      body = {
        preheader: `${when}. Your ticket code is ${reg.ticketCode ?? "on your ticket page"}.`,
        heading: `You're in, ${firstName}!`,
        intro: `Thanks for registering. Your ticket is below; a calendar invite is attached. At the door, show the QR code on your ticket page or tell us your code.`,
        ticketCode: reg.ticketCode,
        details,
        cta: ticketCta,
        links,
        outro: "Plans changed? Cancel with the link above so someone on the waitlist can have your seat.",
      };
      icsContent = cal ? buildIcs(cal) : undefined;
      break;
    case "WaitlistJoined":
      subject = `You're on the waitlist: ${event.name}`;
      body = {
        preheader: "We'll email you the moment a seat opens.",
        heading: `You're on the waitlist, ${firstName}`,
        intro: `This event is full right now${extra?.waitlistPosition ? `, and you're number ${extra.waitlistPosition} in line` : ""}. If a seat opens up you'll move up automatically and we'll email your ticket right away.`,
        details,
        cta: manage ? { label: "See my place in line", url: manage } : undefined,
        outro: "No longer interested? Use the link above to leave the waitlist.",
      };
      break;
    case "WaitlistPromotion":
      subject = `A seat opened up: you're confirmed for ${event.name}`;
      body = {
        preheader: `${when}. Your ticket code is ${reg.ticketCode ?? "on your ticket page"}.`,
        heading: `Good news, ${firstName}: you're in!`,
        intro: "A seat opened up and you've moved off the waitlist. You're confirmed, and your ticket is below. A calendar invite is attached.",
        ticketCode: reg.ticketCode,
        details,
        cta: ticketCta,
        links,
        outro: "Can't make it after all? Cancel with the link above so the next person can go.",
      };
      icsContent = cal ? buildIcs(cal) : undefined;
      break;
    case "Cancellation":
      subject = `Cancelled: ${event.name} on ${shortDay}`;
      body = {
        preheader: "Your registration has been cancelled.",
        heading: "Your registration is cancelled",
        intro: "We've cancelled your registration. Thanks for letting us know: your seat goes to the next person in line. We hope to see you at another event soon.",
        details: details.filter((d) => d.label !== "Join online" && d.label !== "Amount due"),
        cta: { label: "See upcoming events", url: `${siteUrl()}/browse` },
      };
      icsContent = cal ? buildIcs({ ...cal, cancelled: true }) : undefined;
      break;
    case "Reminder":
      subject = `Tomorrow: ${event.name}`;
      body = {
        preheader: `${when}. Your ticket code is ${reg.ticketCode ?? "on your ticket page"}.`,
        heading: `See you soon, ${firstName}`,
        intro: "A quick reminder that you're registered. Bring your ticket code or the QR code on your ticket page for a fast check-in. If you can't make it, please cancel so someone on the waitlist can come.",
        ticketCode: reg.ticketCode,
        details,
        cta: ticketCta,
        links,
      };
      break;
    case "ThankYou":
      subject = `Thank you for coming to ${event.name}`;
      body = {
        preheader: "Thank you for being part of it.",
        heading: `Thank you, ${firstName}`,
        intro: `Thank you for joining us at ${event.name}. Events like this only work because people show up, and we're grateful you did. We hope to see you again soon.`,
        cta: { label: "See upcoming events", url: `${siteUrl()}/browse` },
      };
      break;
    default:
      return null;
  }

  const { html, text } = renderEmail(body);
  return await enqueueEmail(ctx, {
    kind,
    to: reg.attendeeEmail,
    subject,
    html,
    text,
    icsContent,
    registrationId: reg._id,
    eventId: event._id,
  });
}
