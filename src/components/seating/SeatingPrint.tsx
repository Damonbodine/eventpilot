'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Card = { key: string; name: string; sub: string | null; table: string };

/** Printable seating chart (alphabetical index plus table lists) or place cards. */
export function SeatingPrint({ eventId, view }: { eventId: Id<'events'>; view: 'list' | 'cards' }) {
  const data = useQuery(api.seating.forEvent, { eventId });
  if (data === undefined) return <p className="p-8 text-sm text-muted-foreground">Loading...</p>;
  if (data === null) return <p className="p-8 text-sm text-muted-foreground">You don&apos;t have access to this event.</p>;

  const index = data.tables
    .flatMap((t) => t.guests.map((g) => ({ ...g, table: t.name })))
    .sort((a, b) => a.attendeeName.localeCompare(b.attendeeName));

  const cards: Card[] = [];
  for (const t of data.tables) {
    for (const g of t.guests) {
      cards.push({ key: g._id, name: g.attendeeName, sub: g.organizationName, table: t.name });
      for (let i = 1; i < g.quantity; i++) {
        cards.push({ key: `${g._id}-${i}`, name: `Guest of ${g.attendeeName}`, sub: null, table: t.name });
      }
    }
  }

  return (
    <div className="min-h-screen bg-white p-8 text-black print:p-0">
      <style>{`@media print { @page { margin: 12mm; } body { background: white !important; } }`}</style>
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <h1 className="text-xl font-bold">{data.event.name}</h1>
          <p className="text-sm text-neutral-600">
            {view === 'cards' ? `${cards.length} place cards` : `${index.length} parties at ${data.tables.length} tables`}
          </p>
        </div>
        <Button onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </div>

      {view === 'cards' ? (
        <div className="grid grid-cols-2 gap-0">
          {cards.map((c) => (
            <div key={c.key} className="flex h-[2.5in] break-inside-avoid flex-col items-center justify-center border border-dashed border-neutral-300 p-4 text-center">
              <p className="text-2xl font-semibold leading-tight">{c.name}</p>
              {c.sub && <p className="mt-1 text-sm text-neutral-600">{c.sub}</p>}
              <p className="mt-3 text-sm uppercase tracking-widest text-neutral-500">{c.table}</p>
            </div>
          ))}
          {cards.length === 0 && <p className="text-sm text-neutral-600">Nobody is seated yet.</p>}
        </div>
      ) : (
        <div className="space-y-8">
          <section>
            <h2 className="mb-2 border-b border-neutral-300 pb-1 text-lg font-bold print:mt-0">Find your table</h2>
            <div className="columns-2 gap-8 text-sm sm:columns-3">
              {index.map((g) => (
                <div key={g._id} className="flex break-inside-avoid justify-between gap-2 py-0.5">
                  <span>
                    {g.attendeeName}
                    {g.quantity > 1 ? ` +${g.quantity - 1}` : ''}
                  </span>
                  <span className="font-semibold">{g.table}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="break-before-page">
            <h2 className="mb-2 border-b border-neutral-300 pb-1 text-lg font-bold">Tables</h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {data.tables.map((t) => (
                <div key={t._id} className="break-inside-avoid rounded border border-neutral-300 p-3 text-sm">
                  <p className="font-bold">
                    {t.name} <span className="font-normal text-neutral-500">({t.seated}/{t.capacity})</span>
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {t.guests.map((g) => (
                      <li key={g._id}>
                        {g.attendeeName}
                        {g.quantity > 1 ? ` +${g.quantity - 1}` : ''}
                        {g.specialRequests ? <span className="text-neutral-500"> ({g.specialRequests})</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
          {data.unassigned.length > 0 && (
            <p className="text-sm text-neutral-600">{data.unassignedSeats} guests are not seated yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
