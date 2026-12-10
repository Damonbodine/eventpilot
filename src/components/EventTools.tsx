'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useConvex } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Check, Copy, Download, HandCoins, LayoutGrid, QrCode as QrIcon, Users } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/40 px-2 py-1.5 text-xs text-foreground">{value}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            navigator.clipboard.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? <Check /> : <Copy />} {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
    </div>
  );
}

export function EventTools({ event }: { event: { _id: Id<'events'>; status: string; isPublic: boolean } }) {
  const convex = useConvex();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const base = `/events/${event._id}`;
  const shareable = event.status === 'Published' && event.isPublic;
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const publicUrl = `${origin}/e/${event._id}`;
  const embed = `<iframe src="${publicUrl}?embed=1" title="Event registration" style="width:100%;min-height:900px;border:0" loading="lazy"></iframe>`;

  async function exportCsv() {
    setExporting(true);
    setError('');
    try {
      const res = await convex.query(api.attendeeExports.attendeesCsv, { eventId: event._id });
      if (!res) {
        setError("Only this event's coordinators and admins can export attendees.");
        return;
      }
      const url = URL.createObjectURL(new Blob(['﻿', res.csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const tools = [
    { href: `${base}/registrations`, label: 'Registrations', icon: Users },
    { href: `${base}/check-in`, label: 'Door check-in', icon: QrIcon },
    { href: `${base}/seating`, label: 'Seating', icon: LayoutGrid },
    { href: `${base}/paddle-raise`, label: 'Paddle raise', icon: HandCoins },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">Run the event</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {tools.map((t) => (
              <Link key={t.href} href={t.href} className={cn(buttonVariants({ variant: 'outline' }), 'h-12 justify-start')}>
                <t.icon className="text-primary" /> {t.label}
              </Link>
            ))}
          </div>
          <Button variant="ghost" onClick={exportCsv} disabled={exporting}>
            <Download /> {exporting ? 'Preparing...' : 'Export attendees (CSV)'}
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </CardContent>
      </Card>
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">Share and embed</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {shareable ? (
            <>
              <p className="text-sm text-muted-foreground">
                Anyone with this link can register without an account. Paste the embed code into your own website.
              </p>
              <CopyField label="Registration link" value={publicUrl} />
              <CopyField label="Embed code" value={embed} />
              <Link href={`/e/${event._id}`} target="_blank" className="text-sm text-primary underline-offset-4 hover:underline">
                Preview the public page
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Publish this event and mark it public to get a registration link anyone can use, plus an embed code for your website.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
