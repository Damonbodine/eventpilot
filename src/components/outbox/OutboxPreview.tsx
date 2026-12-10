'use client';

import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function OutboxPreview({ id, onClose }: { id: Id<'outbox'> | null; onClose: () => void }) {
  const msg = useQuery(api.emails.get, id ? { id } : 'skip');
  return (
    <Dialog open={id !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{msg?.subject ?? 'Email'}</DialogTitle>
          <DialogDescription>{msg ? `To ${msg.to}` : 'Loading...'}</DialogDescription>
        </DialogHeader>
        {msg && (
          <>
            {/* Sandboxed with no permissions: no scripts, forms or navigation. */}
            <iframe title="Email preview" sandbox="" srcDoc={msg.html} className="h-[60vh] w-full rounded-lg border border-border bg-white" />
            {msg.error && <p className="text-sm text-destructive">Last error: {msg.error}</p>}
          </>
        )}
        {msg === null && <p className="text-sm text-muted-foreground">This email is not available.</p>}
      </DialogContent>
    </Dialog>
  );
}
