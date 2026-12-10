'use client';

import { useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

export type PublicTicketType = {
  _id: string;
  name: string;
  description: string | null;
  price: number;
  seatsLeft: number | null;
  unavailableReason: string | null;
  maxPerOrder: number;
};

export type RegistrationOutcome =
  | { result: 'Confirmed' | 'WaitListed'; manageToken: string; waitlistPosition: number | null }
  | { result: 'CheckEmail' };

function price(amount: number) {
  return amount === 0 ? 'Free' : `$${amount.toLocaleString('en-US', { minimumFractionDigits: amount % 1 ? 2 : 0 })}`;
}

export function PublicRegistrationForm({
  eventId,
  ticketTypes,
  onDone,
}: {
  eventId: string;
  ticketTypes: PublicTicketType[];
  onDone: (outcome: RegistrationOutcome) => void;
}) {
  const register = useMutation(api.publicEvents.register);
  const firstOpen = ticketTypes.find((t) => !t.unavailableReason) ?? ticketTypes[0];
  const [ticketId, setTicketId] = useState(firstOpen._id);
  const [quantity, setQuantity] = useState(1);
  const [form, setForm] = useState({ name: '', email: '', phone: '', organizationName: '', specialRequests: '', website: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const ticket = ticketTypes.find((t) => t._id === ticketId) ?? firstOpen;
  const willWaitlist = ticket.seatsLeft !== null && ticket.seatsLeft < quantity;
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const outcome = await register({
        eventId,
        ticketTypeId: ticket._id,
        name: form.name,
        email: form.email,
        phone: form.phone || undefined,
        organizationName: form.organizationName || undefined,
        specialRequests: form.specialRequests || undefined,
        quantity,
        website: form.website || undefined,
      });
      onDone(outcome);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h2 className="text-lg font-semibold text-foreground">Register</h2>

      <fieldset className="space-y-2">
        <legend className="sr-only">Ticket type</legend>
        {ticketTypes.map((t) => {
          const disabled = !!t.unavailableReason;
          return (
            <label
              key={t._id}
              className={cn(
                'flex cursor-pointer items-start justify-between gap-3 rounded-xl border p-3 text-sm transition-colors',
                t._id === ticket._id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40',
                disabled && 'cursor-not-allowed opacity-50'
              )}
            >
              <span className="flex items-start gap-2">
                <input
                  type="radio"
                  name="ticket"
                  className="mt-1 accent-[var(--primary)]"
                  checked={t._id === ticket._id}
                  disabled={disabled}
                  onChange={() => {
                    setTicketId(t._id);
                    setQuantity((q) => Math.min(q, t.maxPerOrder));
                  }}
                />
                <span>
                  <span className="block font-medium text-foreground">{t.name}</span>
                  {t.description && <span className="block text-xs text-muted-foreground">{t.description}</span>}
                  <span className="block text-xs text-muted-foreground">
                    {t.unavailableReason ??
                      (t.seatsLeft === null ? 'Open' : t.seatsLeft === 0 ? 'Full: join the waitlist' : `${t.seatsLeft} left`)}
                  </span>
                </span>
              </span>
              <span className="font-semibold text-foreground">{price(t.price)}</span>
            </label>
          );
        })}
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="pr-qty">How many people?</Label>
        <select
          id="pr-qty"
          value={quantity}
          onChange={(e) => setQuantity(Number(e.target.value))}
          className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm text-foreground"
        >
          {Array.from({ length: ticket.maxPerOrder }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n} className="bg-background">
              {n === 1 ? 'Just me' : `${n} people (me + ${n - 1} guest${n > 2 ? 's' : ''})`}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="pr-name">Your name</Label>
        <Input id="pr-name" required maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pr-email">Email</Label>
        <Input id="pr-email" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={set('email')} />
        <p className="text-xs text-muted-foreground">Your ticket goes here. No account needed.</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="pr-phone">Phone (optional)</Label>
          <Input id="pr-phone" type="tel" maxLength={30} autoComplete="tel" value={form.phone} onChange={set('phone')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pr-org">Organization (optional)</Label>
          <Input id="pr-org" maxLength={120} autoComplete="organization" value={form.organizationName} onChange={set('organizationName')} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pr-notes">Dietary needs or accessibility requests (optional)</Label>
        <Textarea id="pr-notes" maxLength={500} rows={2} value={form.specialRequests} onChange={set('specialRequests')} />
      </div>

      {/* Honeypot: invisible to people, tempting to bots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor="pr-website">Website</label>
        <input id="pr-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
      </div>

      {ticket.price > 0 && (
        <p className="rounded-lg bg-muted/50 p-2.5 text-xs text-muted-foreground">
          Total {price(ticket.price * quantity)}. No payment is taken online; the organizer will follow up.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="h-11 w-full text-base" disabled={submitting}>
        {submitting ? 'Registering...' : willWaitlist ? 'Join the waitlist' : 'Register'}
      </Button>
    </form>
  );
}
