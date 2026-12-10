'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorMessage } from '@/lib/errors';

const SELECT_CLASS =
  'h-10 w-full rounded-lg border border-input bg-transparent px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30';

type TicketOption = { _id: Id<'ticketTypes'>; name: string; price: number };

export function WalkInDialog({
  open,
  onOpenChange,
  eventId,
  ticketTypes,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: Id<'events'>;
  ticketTypes: TicketOption[];
  onDone: (message: string, warn: boolean) => void;
}) {
  const walkIn = useMutation(api.checkIn.walkIn);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [ticketId, setTicketId] = useState<string>('');
  const [payment, setPayment] = useState<'Paid' | 'Comped' | 'Pending'>('Paid');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const ticket = ticketTypes.find((t) => t._id === ticketId) ?? ticketTypes[0];
  const due = ticket ? ticket.price * quantity : 0;

  function reset() {
    setName('');
    setEmail('');
    setQuantity(1);
    setPayment('Paid');
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ticket) return;
    setBusy(true);
    setError('');
    try {
      const res = await walkIn({
        eventId,
        ticketTypeId: ticket._id,
        name,
        email: email.trim() || undefined,
        quantity,
        paymentStatus: due > 0 ? payment : undefined,
      });
      const party = quantity > 1 ? ` (party of ${quantity})` : '';
      onDone(
        res.overCapacity
          ? `${name.trim()}${party} checked in as a walk-in. Heads up: the event is now over capacity.`
          : `${name.trim()}${party} checked in as a walk-in.`,
        res.overCapacity,
      );
      reset();
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Walk-in</DialogTitle>
            <DialogDescription>Registers and checks in at the same time.</DialogDescription>
          </DialogHeader>
          {ticketTypes.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a ticket type to this event before taking walk-ins.</p>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="walkin-name">Name</Label>
                <Input id="walkin-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" className="h-10" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="walkin-email">Email (optional, for the thank-you note)</Label>
                <Input id="walkin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" className="h-10" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="walkin-ticket">Ticket</Label>
                  <select id="walkin-ticket" className={SELECT_CLASS} value={ticket?._id ?? ''} onChange={(e) => setTicketId(e.target.value)}>
                    {ticketTypes.map((t) => (
                      <option key={t._id} value={t._id} className="bg-background">
                        {t.name}
                        {t.price > 0 ? ` ($${t.price})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="walkin-qty">Party size</Label>
                  <select id="walkin-qty" className={SELECT_CLASS} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
                    {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n} className="bg-background">
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {due > 0 && (
                <div className="space-y-1.5">
                  <Label htmlFor="walkin-pay">Payment (${due.toLocaleString('en-US')} due)</Label>
                  <select id="walkin-pay" className={SELECT_CLASS} value={payment} onChange={(e) => setPayment(e.target.value as typeof payment)}>
                    <option value="Paid" className="bg-background">Paid at the door</option>
                    <option value="Comped" className="bg-background">Comped</option>
                    <option value="Pending" className="bg-background">Will pay later</option>
                  </select>
                </div>
              )}
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
              Close
            </Button>
            <Button type="submit" disabled={busy || ticketTypes.length === 0 || name.trim().length < 2}>
              {busy ? 'Checking in...' : 'Check in walk-in'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
