import type { Metadata } from 'next';

// Staff-only screens without the app sidebar: printouts and the paddle raise
// display for a projector. Signed-in access is enforced by middleware and by
// each Convex query.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function FullscreenLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-background">{children}</div>;
}
