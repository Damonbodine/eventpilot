import type { FunctionReturnType } from 'convex/server';
import type { api } from '@/convex/_generated/api';

export type Banner = { tone: 'good' | 'warn' | 'bad' | 'info'; title: string; detail?: string };
type ScanResult = FunctionReturnType<typeof api.checkIn.checkInByCode>;

function party(quantity: number) {
  return quantity > 1 ? ` (party of ${quantity})` : '';
}

/** Turns a check-in-by-code result into the message shown at the door. */
export function describeScan(res: ScanResult): Banner {
  switch (res.result) {
    case 'CheckedIn':
      return { tone: 'good', title: `${res.attendeeName}${party(res.quantity)} checked in`, detail: res.ticketTypeName };
    case 'AlreadyCheckedIn':
      return {
        tone: 'warn',
        title: `${res.attendeeName} is already checked in`,
        detail: res.checkedInAt
          ? `Checked in at ${new Date(res.checkedInAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}.`
          : undefined,
      };
    case 'Cancelled':
      return { tone: 'bad', title: `${res.attendeeName}'s registration was cancelled`, detail: 'Add them as a walk-in if there is room.' };
    case 'WaitListed':
      return { tone: 'bad', title: `${res.attendeeName} is on the waitlist`, detail: 'Their ticket was never confirmed. Add them as a walk-in if there is room.' };
    case 'WrongEvent':
      return {
        tone: 'bad',
        title: 'Ticket is for a different event',
        detail: res.otherEventName ? `This ticket is for ${res.otherEventName}.` : undefined,
      };
    case 'NotFound':
      return { tone: 'bad', title: `No ticket with code ${res.code}`, detail: 'Try searching by name instead.' };
    default:
      return { tone: 'bad', title: "Couldn't read that code", detail: 'Ticket codes look like ABCD-2345.' };
  }
}
