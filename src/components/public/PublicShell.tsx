import Link from 'next/link';
import { CalendarDays } from 'lucide-react';

/**
 * Chrome for public pages. In embed mode (an iframe on the nonprofit's own
 * site) it drops the header and footer so only the content shows.
 */
export function PublicShell({ embed = false, children }: { embed?: boolean; children: React.ReactNode }) {
  if (embed) return <div className="min-h-screen bg-background p-4">{children}</div>;
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-8">
          <Link href="/browse" className="flex items-center gap-2 font-semibold text-foreground">
            <CalendarDays className="h-5 w-5 text-primary" />
            Upcoming events
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-8">{children}</main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        Registration powered by EventPilot
      </footer>
    </div>
  );
}
