'use client';

import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type SeatGuest = {
  _id: Id<'registrations'>;
  attendeeName: string;
  organizationName: string | null;
  quantity: number;
  specialRequests: string | null;
  checkedIn: boolean;
};

export type SeatTable = {
  _id: Id<'seatingTables'>;
  name: string;
  capacity: number;
  seated: number;
  guests: SeatGuest[];
};

export function TableCard({
  table,
  canEdit,
  onUnseat,
  onRename,
  onRemove,
}: {
  table: SeatTable;
  canEdit: boolean;
  onUnseat: (guest: SeatGuest) => void;
  onRename: (name: string, capacity: number) => Promise<boolean>;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(table.name);
  const [capacity, setCapacity] = useState(String(table.capacity));
  const full = table.seated >= table.capacity;
  const over = table.seated > table.capacity;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await onRename(name, Number(capacity))) setEditing(false);
  }

  return (
    <div className={cn('flex flex-col rounded-2xl border bg-card p-4', over ? 'border-destructive/50' : full ? 'border-emerald-500/40' : 'border-border')}>
      {editing ? (
        <form onSubmit={save} className="mb-3 flex items-center gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Table name" className="h-8" />
          <Input
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            type="number"
            min={1}
            max={40}
            aria-label="Seats"
            className="h-8 w-16"
          />
          <Button type="submit" size="icon" aria-label="Save table">
            <Check />
          </Button>
          <Button type="button" size="icon" variant="ghost" aria-label="Cancel" onClick={() => setEditing(false)}>
            <X />
          </Button>
        </form>
      ) : (
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">{table.name}</h3>
            <p className={cn('text-xs', over ? 'text-destructive' : 'text-muted-foreground')}>
              {table.seated} of {table.capacity} seats
            </p>
          </div>
          {canEdit && (
            <div className="flex">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={`Edit ${table.name}`}
                onClick={() => {
                  setName(table.name);
                  setCapacity(String(table.capacity));
                  setEditing(true);
                }}
              >
                <Pencil />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Remove ${table.name}`} onClick={onRemove}>
                <Trash2 />
              </Button>
            </div>
          )}
        </div>
      )}
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn('h-full rounded-full', over ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${Math.min(100, (table.seated / Math.max(1, table.capacity)) * 100)}%` }}
        />
      </div>
      <ul className="flex-1 space-y-1 text-sm">
        {table.guests.map((g) => (
          <li key={g._id} className="group flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-foreground" title={g.specialRequests ?? undefined}>
              {g.attendeeName}
              {g.quantity > 1 && <span className="text-muted-foreground"> +{g.quantity - 1}</span>}
              {g.specialRequests && <span className="text-amber-300"> *</span>}
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => onUnseat(g)}
                className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={`Unseat ${g.attendeeName}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}
        {table.guests.length === 0 && <li className="text-xs text-muted-foreground">Empty</li>}
      </ul>
    </div>
  );
}
