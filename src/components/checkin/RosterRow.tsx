'use client';

import { Check, RotateCcw, Users } from 'lucide-react';
import type { Id } from '@/convex/_generated/dataModel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type RosterEntry = {
  _id: Id<'registrations'>;
  attendeeName: string;
  attendeeEmail: string;
  organizationName: string | null;
  quantity: number;
  ticketTypeName: string;
  ticketCode: string | null;
  checkedIn: boolean;
  checkedInAt: number | null;
  source: string;
  tableName: string | null;
  specialRequests: string | null;
  paymentStatus: string;
  totalAmount: number;
};

export function RosterRow({
  row,
  busy,
  onCheckIn,
  onUndo,
}: {
  row: RosterEntry;
  busy: boolean;
  onCheckIn: () => void;
  onUndo: () => void;
}) {
  const owes = row.paymentStatus === 'Pending' && row.totalAmount > 0;
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-xl border p-3 transition-colors',
        row.checkedIn ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-border bg-card',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="truncate text-base font-semibold text-foreground">{row.attendeeName}</p>
          {row.quantity > 1 && (
            <Badge variant="outline" className="gap-1">
              <Users className="h-3 w-3" /> {row.quantity}
            </Badge>
          )}
          {row.source === 'WalkIn' && <Badge variant="outline">Walk-in</Badge>}
          {owes && (
            <Badge variant="outline" className="border-amber-500/40 text-amber-300">
              Owes ${row.totalAmount.toLocaleString('en-US')}
            </Badge>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {[row.ticketTypeName, row.tableName, row.organizationName, row.ticketCode].filter(Boolean).join(' · ')}
        </p>
        {row.specialRequests && <p className="mt-0.5 line-clamp-2 text-xs text-amber-200/80">Note: {row.specialRequests}</p>}
      </div>
      {row.checkedIn ? (
        <div className="flex shrink-0 items-center gap-1">
          <span className="flex items-center gap-1 text-sm font-medium text-emerald-400">
            <Check className="h-4 w-4" /> In
          </span>
          <Button size="icon-lg" variant="ghost" onClick={onUndo} disabled={busy} aria-label={`Undo check-in for ${row.attendeeName}`}>
            <RotateCcw />
          </Button>
        </div>
      ) : (
        <Button className="h-11 shrink-0 px-5 text-base" onClick={onCheckIn} disabled={busy}>
          Check in
        </Button>
      )}
    </li>
  );
}
