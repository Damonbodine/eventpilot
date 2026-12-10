'use client';

import { use } from 'react';
import Link from 'next/link';
import { useQuery } from 'convex/react';
import { ArrowLeft } from 'lucide-react';
import { api } from '@/convex/_generated/api';
import { Id } from '@/convex/_generated/dataModel';
import { SeatingBoard } from '@/components/seating/SeatingBoard';

export default function SeatingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const eventId = id as Id<'events'>;
  const event = useQuery(api.events.getById, { id: eventId });

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link href={`/events/${id}`} className="text-muted-foreground hover:text-foreground" aria-label="Back to event">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Seating</h1>
          <p className="text-sm text-muted-foreground">{event?.name ?? 'Loading...'}</p>
        </div>
      </div>
      <SeatingBoard eventId={eventId} />
    </div>
  );
}
