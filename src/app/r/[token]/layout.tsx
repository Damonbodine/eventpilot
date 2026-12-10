import type { Metadata } from 'next';

// The URL itself is the attendee's key, so keep it out of search engines and
// out of the Referer header sent to any site linked from the page.
export const metadata: Metadata = {
  title: 'Your ticket',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function TicketLayout({ children }: { children: React.ReactNode }) {
  return children;
}
