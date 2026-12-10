'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Printer, Sparkles } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { TableCard, type SeatGuest } from './TableCard';

export function SeatingBoard({ eventId }: { eventId: Id<'events'> }) {
  const data = useQuery(api.seating.forEvent, { eventId });
  const addTables = useMutation(api.seating.addTables);
  const updateTable = useMutation(api.seating.updateTable);
  const removeTable = useMutation(api.seating.removeTable);
  const assign = useMutation(api.seating.assign);
  const autoSeat = useMutation(api.seating.autoSeat);

  const [count, setCount] = useState('10');
  const [seats, setSeats] = useState('10');
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading seating...</p>;
  if (data === null) return <p className="text-sm text-muted-foreground">You don&apos;t have access to seating for this event.</p>;

  async function run<T>(fn: () => Promise<T>, ok?: (r: T) => string): Promise<boolean> {
    setBusy(true);
    try {
      const r = await fn();
      setMessage(ok ? { bad: false, text: ok(r) } : null);
      return true;
    } catch (err) {
      setMessage({ bad: true, text: errorMessage(err) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const seat = (guest: SeatGuest, tableId: Id<'seatingTables'> | null) =>
    run(() => assign({ registrationId: guest._id, tableId }));
  const totalSeats = data.tables.reduce((s, t) => s + t.capacity, 0);
  const seatedSeats = data.tables.reduce((s, t) => s + t.seated, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto text-sm text-muted-foreground">
          {data.tables.length} tables · {seatedSeats} of {totalSeats} seats filled · {data.unassignedSeats} guests not seated
        </div>
        <Link href={`/events/${eventId}/seating/print?view=list`} target="_blank" className={buttonVariants({ variant: 'outline' })}>
          <Printer /> Table list
        </Link>
        <Link href={`/events/${eventId}/seating/print?view=cards`} target="_blank" className={buttonVariants({ variant: 'outline' })}>
          <Printer /> Place cards
        </Link>
      </div>

      {data.canEdit && (
        <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => addTables({ eventId, count: Number(count), capacity: Number(seats) }),
                () => `Added ${count} tables.`,
              );
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="seat-count">Tables</Label>
              <Input id="seat-count" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} className="w-20" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="seat-cap">Seats each</Label>
              <Input id="seat-cap" type="number" min={1} max={40} value={seats} onChange={(e) => setSeats(e.target.value)} className="w-20" />
            </div>
            <Button type="submit" disabled={busy}>
              Add tables
            </Button>
          </form>
          <Button
            variant="outline"
            className="ml-auto"
            disabled={busy || data.tables.length === 0 || data.unassigned.length === 0}
            onClick={() =>
              run(
                () => autoSeat({ eventId }),
                (r) =>
                  r.unseated > 0
                    ? `Seated ${r.seated} guests. ${r.unseated} didn't fit; add tables or seats.`
                    : `Seated ${r.seated} guests, keeping each party together.`,
              )
            }
          >
            <Sparkles /> Seat everyone
          </Button>
        </div>
      )}

      {message && (
        <p role="status" className={cn('text-sm', message.bad ? 'text-destructive' : 'text-emerald-400')}>
          {message.text}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <section className="rounded-2xl border border-border bg-card p-4">
          <h2 className="mb-3 font-semibold text-foreground">Not seated ({data.unassignedSeats})</h2>
          <ul className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
            {data.unassigned.map((g) => (
              <li key={g._id} className="space-y-1 rounded-lg border border-border p-2">
                <p className="text-sm font-medium text-foreground">
                  {g.attendeeName}
                  {g.quantity > 1 && <span className="text-muted-foreground"> (party of {g.quantity})</span>}
                </p>
                {g.organizationName && <p className="text-xs text-muted-foreground">{g.organizationName}</p>}
                {g.specialRequests && <p className="text-xs text-amber-200/80">{g.specialRequests}</p>}
                {data.canEdit && data.tables.length > 0 && (
                  <select
                    aria-label={`Seat ${g.attendeeName}`}
                    value=""
                    disabled={busy}
                    onChange={(e) => e.target.value && seat(g, e.target.value as Id<'seatingTables'>)}
                    className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs text-foreground"
                  >
                    <option value="" className="bg-background">
                      Seat at...
                    </option>
                    {data.tables.map((t) => {
                      const left = t.capacity - t.seated;
                      return (
                        <option key={t._id} value={t._id} disabled={left < g.quantity} className="bg-background">
                          {t.name} ({left} left)
                        </option>
                      );
                    })}
                  </select>
                )}
              </li>
            ))}
            {data.unassigned.length === 0 && <li className="text-sm text-muted-foreground">Everyone has a seat.</li>}
          </ul>
        </section>

        <section className="grid content-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.tables.map((t) => (
            <TableCard
              key={t._id}
              table={t}
              canEdit={data.canEdit}
              onUnseat={(g) => seat(g, null)}
              onRename={(name, capacity) => run(() => updateTable({ tableId: t._id, name, capacity }))}
              onRemove={() => {
                if (window.confirm(`Remove ${t.name}? Its ${t.guests.length} parties go back to "Not seated".`)) {
                  run(() => removeTable({ tableId: t._id }));
                }
              }}
            />
          ))}
          {data.tables.length === 0 && (
            <p className="col-span-full rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {data.canEdit ? 'No tables yet. Add some above.' : 'No tables have been set up yet.'}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
