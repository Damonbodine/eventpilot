'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from 'convex/react';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { CheckInScreen } from '@/components/checkin/CheckInScreen';

export default function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const eventId = id as Id<'events'>;
  const event = useQuery(api.events.getById, { id: eventId });

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <Link href={`/events/${id}`} className="text-muted-foreground hover:text-foreground" aria-label="Back to event">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-foreground">Check-in</h1>
          <p className="truncate text-sm text-muted-foreground">{event?.name ?? 'Loading...'}</p>
        </div>
      </div>
      <CheckInScreen eventId={eventId} />
    </div>
  );
}
