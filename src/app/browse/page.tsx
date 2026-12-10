'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useState } from 'react';
import { PublicEventCard } from '@/components/PublicEventCard';
import { PublicShell } from '@/components/public/PublicShell';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TYPES: Array<[string, string]> = [
  ['Fundraiser', 'Fundraiser'],
  ['Gala', 'Gala'],
  ['Workshop', 'Workshop'],
  ['Conference', 'Conference'],
  ['Webinar', 'Webinar'],
  ['CommunityEvent', 'Community Event'],
  ['VolunteerOrientation', 'Volunteer Orientation'],
  ['AnnualMeeting', 'Annual Meeting'],
];

export default function PublicEventsPage() {
  const [typeFilter, setTypeFilter] = useState<string | undefined>(undefined);
  const events = useQuery(api.publicEvents.listEvents, { eventType: typeFilter });

  return (
    <PublicShell>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Upcoming events</h1>
          <p className="mt-1 text-sm text-muted-foreground">Register in under a minute. No account needed.</p>
        </div>
        <Select onValueChange={(v: string | null) => setTypeFilter(v === null || v === 'all' ? undefined : v)}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="All event types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All event types</SelectItem>
            {TYPES.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        {(events ?? []).map((event) => (
          <PublicEventCard key={event._id} event={event} />
        ))}
        {!events && <p className="col-span-full text-muted-foreground">Loading...</p>}
        {events && events.length === 0 && (
          <p className="col-span-full text-muted-foreground">No upcoming public events right now. Check back soon.</p>
        )}
      </div>
    </PublicShell>
  );
}
