'use client';

import Link from 'next/link';
import { CheckCircle2, Clock, Mail } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { RegistrationOutcome } from './PublicRegistrationForm';

export function RegistrationSuccess({
  outcome,
  eventName,
  embed,
  onAnother,
}: {
  outcome: RegistrationOutcome;
  eventName: string;
  embed: boolean;
  onAnother: () => void;
}) {
  // Inside an iframe the ticket opens in a new tab so it isn't stuck in a
  // small frame on someone else's site.
  const target = embed ? { target: '_blank', rel: 'noopener noreferrer' } : {};

  if (outcome.result === 'CheckEmail') {
    return (
      <div className="space-y-3 text-center">
        <Mail className="mx-auto h-10 w-10 text-primary" />
        <h2 className="text-lg font-semibold text-foreground">Check your email</h2>
        <p className="text-sm text-muted-foreground">
          If this address is registered for {eventName}, we&apos;ve sent the ticket link to it again.
        </p>
        <button type="button" onClick={onAnother} className="text-sm text-primary underline-offset-4 hover:underline">
          Register someone else
        </button>
      </div>
    );
  }

  const confirmed = outcome.result === 'Confirmed';
  return (
    <div className="space-y-4 text-center">
      {confirmed ? (
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
      ) : (
        <Clock className="mx-auto h-12 w-12 text-amber-400" />
      )}
      <div className="space-y-1">
        <h2 className="text-xl font-semibold text-foreground">{confirmed ? "You're in!" : "You're on the waitlist"}</h2>
        <p className="text-sm text-muted-foreground">
          {confirmed
            ? "Your ticket is ready, and we've emailed it to you with a calendar invite."
            : `You're number ${outcome.waitlistPosition ?? 'next'} in line. If a seat opens we'll move you up automatically and email your ticket.`}
        </p>
      </div>
      <Link href={`/r/${outcome.manageToken}`} {...target} className={cn(buttonVariants({ size: 'lg' }), 'h-11 w-full text-base')}>
        {confirmed ? 'View my ticket' : 'See my place in line'}
      </Link>
      <button type="button" onClick={onAnother} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        Register someone else
      </button>
    </div>
  );
}
