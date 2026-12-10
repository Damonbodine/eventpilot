'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { CalendarDays, CalendarPlus, CheckCircle2, Clock, Download, MapPin, Video, XCircle } from 'lucide-react';
import { formatEventWhen } from '@/convex/lib/eventTime';
import { buildIcs, googleCalendarUrl, type CalendarEventInput } from '@/convex/lib/calendar';
import { Button, buttonVariants } from '@/components/ui/button';
import { QrCode } from '@/components/QrCode';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { PublicShell } from './PublicShell';

function downloadIcs(entry: CalendarEventInput, name: string) {
  const blob = new Blob([buildIcs(entry)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'event'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TicketView({ token }: { token: string }) {
  const ticket = useQuery(api.publicEvents.getByToken, { token });
  const cancel = useMutation(api.publicEvents.cancelByToken);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (ticket === undefined) {
    return <PublicShell><p className="text-sm text-muted-foreground">Loading your ticket...</p></PublicShell>;
  }
  if (ticket === null) {
    return (
      <PublicShell>
        <div className="mx-auto max-w-md py-16 text-center">
          <h1 className="text-xl font-semibold text-foreground">We couldn&apos;t find this ticket</h1>
          <p className="mt-2 text-sm text-muted-foreground">Check that you opened the full link from your confirmation email.</p>
        </div>
      </PublicShell>
    );
  }

  const { event } = ticket;
  const entry: CalendarEventInput | null =
    event.startsAt !== null && event.endsAt !== null
      ? {
          uid: `registration-${ticket.registrationId}@eventpilot`,
          title: event.name,
          location: event.virtualLink ?? event.location,
          description: 'Bring your ticket code from your confirmation email.',
          start: event.startsAt,
          end: event.endsAt,
        }
      : null;

  async function doCancel() {
    setBusy(true);
    setError('');
    try {
      await cancel({ token });
      setConfirming(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const status =
    event.status === 'Cancelled'
      ? { icon: XCircle, text: 'This event was cancelled', tone: 'text-destructive' }
      : ticket.status === 'Cancelled'
        ? { icon: XCircle, text: 'Registration cancelled', tone: 'text-muted-foreground' }
        : ticket.status === 'WaitListed'
          ? { icon: Clock, text: `Waitlist: number ${ticket.waitlistPosition ?? '?'} in line`, tone: 'text-amber-400' }
          : ticket.checkedIn
            ? { icon: CheckCircle2, text: 'Checked in. Enjoy the event!', tone: 'text-emerald-400' }
            : { icon: CheckCircle2, text: "You're confirmed", tone: 'text-emerald-400' };

  return (
    <PublicShell>
      <div className="mx-auto max-w-md space-y-5">
        <div className="overflow-hidden rounded-3xl border border-border bg-card">
          <div className="space-y-2 p-6">
            <p className={cn('flex items-center gap-2 text-sm font-medium', status.tone)}>
              <status.icon className="h-4 w-4" /> {status.text}
            </p>
            <h1 className="text-2xl font-bold leading-tight text-foreground">{event.name}</h1>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0" /> {formatEventWhen(event)}
            </p>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {event.location}
            </p>
          </div>

          {ticket.ticketCode && ticket.status === 'Confirmed' && event.status !== 'Cancelled' && (
            <div className="flex flex-col items-center gap-3 border-t border-dashed border-border bg-background/40 p-6">
              <QrCode value={ticket.ticketCode} size={232} label={`Ticket QR code ${ticket.ticketCode}`} />
              <p className="font-mono text-3xl font-bold tracking-[0.15em] text-foreground">{ticket.ticketCode}</p>
              <p className="text-center text-xs text-muted-foreground">
                Show this at the door, or just tell us the code. Turn your screen brightness up for faster scanning.
              </p>
            </div>
          )}

          <dl className="grid grid-cols-2 gap-3 border-t border-border p-6 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Name</dt>
              <dd className="font-medium text-foreground">{ticket.attendeeName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Ticket</dt>
              <dd className="font-medium text-foreground">
                {ticket.ticketTypeName}
                {ticket.quantity > 1 ? `, party of ${ticket.quantity}` : ''}
              </dd>
            </div>
            {ticket.maskedEmail && (
              <div>
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd className="font-medium text-foreground">{ticket.maskedEmail}</dd>
              </div>
            )}
            {ticket.totalAmount > 0 && (
              <div>
                <dt className="text-xs text-muted-foreground">Amount</dt>
                <dd className="font-medium text-foreground">
                  ${ticket.totalAmount.toLocaleString('en-US')} ({ticket.paymentStatus === 'Pending' ? 'payment due' : ticket.paymentStatus.toLowerCase()})
                </dd>
              </div>
            )}
          </dl>
        </div>

        {event.virtualLink && (
          <a href={event.virtualLink} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: 'lg' }), 'h-11 w-full')}>
            <Video /> Join online
          </a>
        )}

        {entry && ticket.status !== 'Cancelled' && event.status !== 'Cancelled' && (
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" size="lg" className="h-11" onClick={() => downloadIcs(entry, event.name)}>
              <Download /> Calendar file
            </Button>
            <a href={googleCalendarUrl(entry)} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'h-11')}>
              <CalendarPlus /> Google Calendar
            </a>
          </div>
        )}

        {ticket.canCancel && (
          <div className="rounded-2xl border border-border p-4 text-sm">
            {confirming ? (
              <div className="space-y-3">
                <p className="text-foreground">
                  {ticket.status === 'WaitListed'
                    ? 'Leave the waitlist for this event?'
                    : `Cancel your registration${ticket.quantity > 1 ? ` for all ${ticket.quantity} people` : ''}? Your seat goes to the next person in line.`}
                </p>
                <div className="flex gap-2">
                  <Button variant="destructive" onClick={doCancel} disabled={busy}>
                    {busy ? 'Cancelling...' : 'Yes, cancel'}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirming(true)} className="text-muted-foreground underline-offset-4 hover:underline">
                {ticket.status === 'WaitListed' ? 'Leave the waitlist' : "Can't make it? Cancel registration"}
              </button>
            )}
            {error && <p role="alert" className="mt-2 text-destructive">{error}</p>}
          </div>
        )}

        {ticket.status === 'Cancelled' && event.publicPage && (
          <Link href={`/e/${event._id}`} className="block text-center text-sm text-primary underline-offset-4 hover:underline">
            Register again
          </Link>
        )}
      </div>
    </PublicShell>
  );
}
