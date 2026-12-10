'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { MonitorPlay, RotateCcw, Undo2 } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { GoalEditor } from './GoalEditor';
import { money } from './money';

const LEVELS = [100, 250, 500, 1000, 2500, 5000, 10000];

export function PledgeConsole({ eventId }: { eventId: Id<'events'> }) {
  const board = useQuery(api.pledges.board, { eventId });
  const add = useMutation(api.pledges.add);
  const setVoided = useMutation(api.pledges.setVoided);

  const [amount, setAmount] = useState('1000');
  const [paddle, setPaddle] = useState('');
  const [donor, setDonor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const paddleRef = useRef<HTMLInputElement>(null);

  if (board === undefined) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (board === null) return <p className="text-sm text-muted-foreground">You don&apos;t have access to this event.</p>;

  async function record(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await add({
        eventId,
        amount: Number(amount.replace(/[$,\s]/g, '')),
        paddleNumber: paddle.trim() || undefined,
        donorName: donor.trim() || undefined,
      });
      // Keep the amount: the auctioneer usually takes several paddles per level.
      setPaddle('');
      setDonor('');
      paddleRef.current?.focus();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const pct = board.goal ? Math.min(100, (board.total / board.goal) * 100) : 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Raised so far</p>
              <p className="text-5xl font-bold tabular-nums text-primary">{money(board.total)}</p>
            </div>
            <div className="flex gap-6 text-sm">
              <div>
                <p className="text-2xl font-semibold tabular-nums text-foreground">{board.count}</p>
                <p className="text-muted-foreground">pledges</p>
              </div>
              <div>
                <p className="text-2xl font-semibold tabular-nums text-foreground">{board.donors}</p>
                <p className="text-muted-foreground">donors</p>
              </div>
            </div>
          </div>
          {board.goal !== null && (
            <div className="mt-4 space-y-1">
              <Progress value={pct} />
              <p className="text-xs text-muted-foreground">
                {Math.round((board.total / board.goal) * 100)}% of {money(board.goal)} goal
              </p>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {board.canEditGoal && <GoalEditor eventId={eventId} goal={board.goal} />}
            <Link href={`/events/${eventId}/paddle-raise/display`} target="_blank" className={buttonVariants({ variant: 'outline' })}>
              <MonitorPlay /> Open projector display
            </Link>
            <Link
              href={`/events/${eventId}/paddle-raise/display?names=1`}
              target="_blank"
              className={buttonVariants({ variant: 'ghost' })}
              title="Shows donor names you entered. Use only if donors agreed to be named."
            >
              Display with names
            </Link>
          </div>
        </div>

        <form onSubmit={record} className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h2 className="font-semibold text-foreground">Record a pledge</h2>
          <div className="flex flex-wrap gap-2">
            {LEVELS.map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setAmount(String(l))}
                className={cn(
                  'rounded-lg border px-3 py-2 text-sm font-medium tabular-nums',
                  Number(amount) === l ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted',
                )}
              >
                {money(l)}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="pl-amount">Amount ($)</Label>
              <Input id="pl-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required className="h-11 text-lg" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-paddle">Paddle #</Label>
              <Input id="pl-paddle" ref={paddleRef} inputMode="numeric" value={paddle} onChange={(e) => setPaddle(e.target.value)} maxLength={12} className="h-11 text-lg" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pl-donor">Name (optional)</Label>
              <Input id="pl-donor" value={donor} onChange={(e) => setDonor(e.target.value)} maxLength={80} className="h-11" />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="h-11 w-full text-base">
            {busy ? 'Saving...' : `Record ${amount ? money(Number(amount.replace(/[$,\s]/g, '')) || 0) : ''} pledge`}
          </Button>
        </form>
      </div>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="mb-3 font-semibold text-foreground">Latest pledges</h2>
        <ul className="max-h-[70vh] space-y-1 overflow-y-auto">
          {board.pledges.map((p) => (
            <li key={p._id} className={cn('flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm', p.voided && 'opacity-50')}>
              <div className="min-w-0">
                <p className={cn('font-semibold tabular-nums text-foreground', p.voided && 'line-through')}>{money(p.amount)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[p.paddleNumber && `Paddle ${p.paddleNumber}`, p.donorName].filter(Boolean).join(' · ') || 'No name'} ·{' '}
                  {new Date(p.createdAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                </p>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={p.voided ? 'Restore pledge' : 'Void pledge'}
                title={p.voided ? 'Restore' : 'Void (entered by mistake)'}
                onClick={() => setVoided({ pledgeId: p._id, voided: !p.voided }).catch((err) => setError(errorMessage(err)))}
              >
                {p.voided ? <RotateCcw /> : <Undo2 />}
              </Button>
            </li>
          ))}
          {board.pledges.length === 0 && <li className="text-sm text-muted-foreground">No pledges yet.</li>}
        </ul>
      </section>
    </div>
  );
}
