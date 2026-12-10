'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { cn } from '@/lib/utils';
import { money } from './money';
import { useCountUp } from './useCountUp';

/**
 * Projector view of the paddle raise. Shows paddle numbers only, unless the
 * page is opened with ?names=1, so donors who want to stay anonymous do.
 */
export function PaddleDisplay({ eventId, showNames }: { eventId: Id<'events'>; showNames: boolean }) {
  const board = useQuery(api.pledges.board, { eventId });
  const total = useCountUp(board?.total ?? 0);

  if (board === undefined) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading...</div>;
  if (board === null) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Sign in with a staff account to show this display.</div>;
  }

  const pct = board.goal ? Math.min(100, (board.total / board.goal) * 100) : null;
  const latest = board.pledges.filter((p) => !p.voided).slice(0, 6);
  const label = (p: (typeof latest)[number]) =>
    (showNames && p.donorName) || (p.paddleNumber ? `Paddle ${p.paddleNumber}` : 'Thank you!');

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-10 bg-background px-8 py-12 text-center">
      <p className="text-2xl font-medium uppercase tracking-[0.3em] text-muted-foreground sm:text-3xl">{board.event.name}</p>
      <div>
        <p className="text-7xl font-black tabular-nums text-primary sm:text-8xl lg:text-[10rem] lg:leading-none">
          {money(Math.round(total))}
        </p>
        <p className="mt-4 text-2xl text-muted-foreground">
          raised tonight from {board.donors} {board.donors === 1 ? 'donor' : 'donors'}
        </p>
      </div>
      {pct !== null && board.goal !== null && (
        <div className="w-full max-w-4xl space-y-3">
          <div className="h-8 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-out" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-2xl text-foreground">
            {board.total >= board.goal ? (
              <span className="font-bold text-primary">Goal reached! {money(board.goal)}</span>
            ) : (
              <>
                {money(board.goal - board.total)} to go to our {money(board.goal)} goal
              </>
            )}
          </p>
        </div>
      )}
      {latest.length > 0 && (
        <ul className="flex max-w-5xl flex-wrap justify-center gap-3">
          {latest.map((p, i) => (
            <li
              key={p._id}
              className={cn(
                'rounded-2xl border border-border bg-card px-6 py-3 text-xl',
                i === 0 && 'border-primary/60 text-2xl',
              )}
            >
              <span className="font-bold tabular-nums text-foreground">{money(p.amount)}</span>
              <span className="text-muted-foreground"> · {label(p)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
