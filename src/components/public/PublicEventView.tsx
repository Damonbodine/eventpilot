'use client';

import { useState } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { CalendarDays, Globe, MapPin } from 'lucide-react';
import { formatEventWhen } from '@/convex/lib/eventTime';
import { formatEnumLabel } from '@/lib/utils';
import { PublicShell } from './PublicShell';
import { PublicRegistrationForm, type RegistrationOutcome } from './PublicRegistrationForm';
import { RegistrationSuccess } from './RegistrationSuccess';

export function PublicEventView({ id, embed }: { id: string; embed: boolean }) {
  const event = useQuery(api.publicEvents.getEvent, { id });
  const [outcome, setOutcome] = useState<RegistrationOutcome | null>(null);

  if (event === undefined) {
    return (
      <PublicShell embed={embed}>
        <p className="text-sm text-muted-foreground">Loading event...</p>
      </PublicShell>
    );
  }
  if (event === null) {
    return (
      <PublicShell embed={embed}>
        <div className="mx-auto max-w-md py-16 text-center">
          <h1 className="text-xl font-semibold text-foreground">Event not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This event may have ended, been cancelled, or not be open for registration.
          </p>
        </div>
      </PublicShell>
    );
  }

  const where = event.venue
    ? `${event.venue.name}, ${event.venue.address}, ${event.venue.city}, ${event.venue.state} ${event.venue.zip}`
    : event.isVirtual
      ? 'Online. The link is in your confirmation email.'
      : 'Location to be announced';

  return (
    <PublicShell embed={embed}>
      <div className={embed ? 'mx-auto max-w-2xl space-y-6' : 'grid gap-8 lg:grid-cols-[1fr_400px]'}>
        <section className="space-y-5">
          {!embed && event.coverImageUrl && (
            // Cover images are arbitrary URLs set by staff, so a plain img is used.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={event.coverImageUrl} alt="" className="h-56 w-full rounded-2xl object-cover" />
          )}
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-primary">{formatEnumLabel(event.eventType)}</p>
            <h1 className="text-3xl font-bold leading-tight text-foreground">{event.name}</h1>
          </div>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p className="flex items-start gap-2">
              <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>{formatEventWhen(event)}</span>
            </p>
            <p className="flex items-start gap-2">
              {event.isVirtual && !event.venue ? (
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              ) : (
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              )}
              <span>{where}</span>
            </p>
          </div>
          {event.description && !embed && (
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">{event.description}</p>
          )}
        </section>

        <aside className="h-fit rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-6">
          {outcome ? (
            <RegistrationSuccess outcome={outcome} eventName={event.name} embed={embed} onAnother={() => setOutcome(null)} />
          ) : event.closedReason ? (
            <div className="space-y-1 text-center">
              <h2 className="font-semibold text-foreground">Registration closed</h2>
              <p className="text-sm text-muted-foreground">{event.closedReason}</p>
            </div>
          ) : event.ticketTypes.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">Tickets aren&apos;t available yet. Check back soon.</p>
          ) : (
            <PublicRegistrationForm eventId={event._id} ticketTypes={event.ticketTypes} onDone={setOutcome} />
          )}
        </aside>
      </div>
    </PublicShell>
  );
}
