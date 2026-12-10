'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Camera, Search, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { Scanner, cameraScanSupported } from './Scanner';
import { RosterRow } from './RosterRow';
import { WalkInDialog } from './WalkInDialog';
import { describeScan, type Banner } from './scanResult';

type Filter = 'all' | 'waiting' | 'in';
const CODE_LIKE = /^[0-9a-z]{4}-?[0-9a-z]{4}$/i;

export function CheckInScreen({ eventId }: { eventId: Id<'events'> }) {
  const data = useQuery(api.checkIn.roster, { eventId });
  const checkIn = useMutation(api.checkIn.checkIn);
  const undo = useMutation(api.checkIn.undoCheckIn);
  const byCode = useMutation(api.checkIn.checkInByCode);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [scanning, setScanning] = useState(false);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const rows = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const compact = q.replace(/[^0-9a-z]/g, '');
    return data.rows.filter((r) => {
      if (filter === 'waiting' && r.checkedIn) return false;
      if (filter === 'in' && !r.checkedIn) return false;
      if (!q) return true;
      return (
        r.attendeeName.toLowerCase().includes(q) ||
        r.attendeeEmail.toLowerCase().includes(q) ||
        (r.organizationName ?? '').toLowerCase().includes(q) ||
        (compact.length >= 3 && (r.ticketCode ?? '').toLowerCase().replace('-', '').includes(compact))
      );
    });
  }, [data, query, filter]);

  if (data === undefined) return <p className="text-sm text-muted-foreground">Loading guest list...</p>;
  if (data === null) {
    return <p className="text-sm text-muted-foreground">You don&apos;t have access to check-in for this event.</p>;
  }

  async function runCode(raw: string) {
    try {
      const res = await byCode({ eventId, code: raw });
      setBanner(describeScan(res));
      if (res.result === 'CheckedIn' || res.result === 'AlreadyCheckedIn') setQuery('');
    } catch (err) {
      setBanner({ tone: 'bad', title: 'Could not check in', detail: errorMessage(err) });
    }
  }

  async function tap(id: Id<'registrations'>, name: string, action: 'in' | 'undo') {
    setBusyId(id);
    try {
      if (action === 'in') {
        const res = await checkIn({ registrationId: id });
        setBanner({ tone: 'good', title: res.alreadyCheckedIn ? `${name} was already checked in` : `${name} checked in` });
      } else {
        await undo({ registrationId: id });
        setBanner({ tone: 'info', title: `Undid check-in for ${name}` });
      }
    } catch (err) {
      setBanner({ tone: 'bad', title: 'Could not update', detail: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  const { counts } = data;
  const stats: Array<[string, number, string]> = [
    ['Checked in', counts.checkedIn, 'text-emerald-400'],
    ['Expected', counts.registered, 'text-foreground'],
    ['Still to arrive', counts.remaining, 'text-foreground'],
    ['Walk-ins', counts.walkIns, 'text-primary'],
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stats.map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3">
            <p className={cn('text-3xl font-bold tabular-nums', tone)}>{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      {data.event.maxCapacity !== null && counts.registered > data.event.maxCapacity && (
        <p className="text-xs text-amber-300">Over capacity by {counts.registered - data.event.maxCapacity}.</p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (CODE_LIKE.test(query.trim())) runCode(query);
          else if (rows.length === 1 && !rows[0].checkedIn) tap(rows[0]._id, rows[0].attendeeName, 'in');
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, email or ticket code"
            aria-label="Search guests"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="h-12 pl-10 text-base"
          />
        </div>
        {cameraScanSupported() && (
          <Button type="button" variant={scanning ? 'secondary' : 'outline'} className="h-12 px-4" onClick={() => setScanning((s) => !s)}>
            <Camera className="size-5" /> <span className="hidden sm:inline">Scan</span>
          </Button>
        )}
        <Button type="button" variant="outline" className="h-12 px-4" onClick={() => setWalkInOpen(true)}>
          <UserPlus className="size-5" /> <span className="hidden sm:inline">Walk-in</span>
        </Button>
      </form>

      {scanning && <Scanner onCode={runCode} onClose={() => setScanning(false)} />}

      {banner && (
        <div
          role="status"
          className={cn(
            'rounded-xl border p-3',
            banner.tone === 'good' && 'border-emerald-500/40 bg-emerald-500/10',
            banner.tone === 'warn' && 'border-amber-500/40 bg-amber-500/10',
            banner.tone === 'bad' && 'border-destructive/40 bg-destructive/10',
            banner.tone === 'info' && 'border-border bg-muted/40',
          )}
        >
          <p className="font-semibold text-foreground">{banner.title}</p>
          {banner.detail && <p className="text-sm text-muted-foreground">{banner.detail}</p>}
        </div>
      )}

      <div className="flex gap-1 text-sm">
        {(['all', 'waiting', 'in'] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn('rounded-full px-3 py-1', filter === f ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
          >
            {f === 'all' ? 'Everyone' : f === 'waiting' ? 'Not here yet' : 'Checked in'}
          </button>
        ))}
        <span className="ml-auto self-center text-xs text-muted-foreground">{rows.length} shown</span>
      </div>

      <ul className="space-y-2">
        {rows.slice(0, 300).map((row) => (
          <RosterRow
            key={row._id}
            row={row}
            busy={busyId === row._id}
            onCheckIn={() => tap(row._id, row.attendeeName, 'in')}
            onUndo={() => tap(row._id, row.attendeeName, 'undo')}
          />
        ))}
        {rows.length === 0 && (
          <li className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            {query ? 'No match. Check the spelling, or add them as a walk-in.' : 'Nobody here yet.'}
          </li>
        )}
      </ul>
      {rows.length > 300 && <p className="text-center text-xs text-muted-foreground">Showing the first 300. Search to narrow down.</p>}
      {counts.waitlisted > 0 && (
        <p className="text-center text-xs text-muted-foreground">{counts.waitlisted} on the waitlist are not listed.</p>
      )}

      <WalkInDialog
        open={walkInOpen}
        onOpenChange={setWalkInOpen}
        eventId={eventId}
        ticketTypes={data.ticketTypes}
        onDone={(message, warn) => setBanner({ tone: warn ? 'warn' : 'good', title: message })}
      />
    </div>
  );
}
