'use client';

import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { CalendarDays, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { OutboxPreview } from '@/components/outbox/OutboxPreview';
import { errorMessage } from '@/lib/errors';
import { cn, formatEnumLabel } from '@/lib/utils';

const FILTERS = [
  ['', 'All'],
  ['queued', 'Queued'],
  ['sent', 'Sent'],
  ['logged', 'Logged only'],
  ['failed', 'Failed'],
] as const;

const STATUS_TONE: Record<string, string> = {
  queued: 'border-sky-500/40 text-sky-300',
  sending: 'border-sky-500/40 text-sky-300',
  sent: 'border-emerald-500/40 text-emerald-300',
  logged: 'border-border text-muted-foreground',
  failed: 'border-destructive/50 text-destructive',
};

export default function OutboxPage() {
  const [status, setStatus] = useState('');
  const data = useQuery(api.emails.list, { status: status || undefined });
  const retry = useMutation(api.emails.retry);
  const [preview, setPreview] = useState<Id<'outbox'> | null>(null);
  const [error, setError] = useState('');

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Outbox</h1>
        <p className="text-sm text-muted-foreground">Every email EventPilot sends to attendees: confirmations, waitlist news, reminders and thank-yous.</p>
      </div>

      {data && data.allowed && !data.providerConfigured && (
        <div className="flex gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
          <p className="text-foreground">
            Email delivery is not set up yet, so messages are saved here as &quot;logged&quot; instead of being sent. Set RESEND_API_KEY
            and EMAIL_FROM in the Convex dashboard to start sending. You can then resend logged messages one by one.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-1 text-sm">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setStatus(value)}
            className={cn('rounded-full px-3 py-1', status === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {data === undefined && <p className="text-sm text-muted-foreground">Loading...</p>}
      {data && !data.allowed && <p className="text-sm text-muted-foreground">Only admins and event coordinators can see the outbox.</p>}
      {data && data.allowed && (
        <div className="overflow-hidden rounded-xl border border-border">
          <ul className="divide-y divide-border">
            {data.rows.map((m) => (
              <li key={m._id} className="flex flex-wrap items-center gap-3 bg-card px-4 py-3 text-sm">
                <button type="button" onClick={() => setPreview(m._id)} className="min-w-0 flex-1 text-left">
                  <p className="truncate font-medium text-foreground">
                    {m.subject}
                    {m.hasCalendar && <CalendarDays className="ml-1.5 inline h-3.5 w-3.5 text-muted-foreground" aria-label="Has calendar file" />}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {m.to} · {formatEnumLabel(m.kind)}
                    {m.eventName ? ` · ${m.eventName}` : ''} ·{' '}
                    {new Date(m.sentAt ?? m._creationTime).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                  </p>
                  {m.error && <p className="truncate text-xs text-destructive">{m.error}</p>}
                </button>
                <Badge variant="outline" className={STATUS_TONE[m.status]}>
                  {m.status === 'logged' ? 'logged only' : m.status}
                </Badge>
                {(m.status === 'failed' || (m.status === 'logged' && data.providerConfigured)) && (
                  <Button size="sm" variant="outline" onClick={() => retry({ id: m._id }).catch((err) => setError(errorMessage(err)))}>
                    Send again
                  </Button>
                )}
              </li>
            ))}
            {data.rows.length === 0 && <li className="bg-card px-4 py-8 text-center text-sm text-muted-foreground">No emails yet.</li>}
          </ul>
        </div>
      )}
      <OutboxPreview id={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
