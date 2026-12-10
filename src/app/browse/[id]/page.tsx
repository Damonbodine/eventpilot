import { redirect } from 'next/navigation';

// The public event page moved to /e/[id], which supports registration without
// an account. Keep old links working.
export default async function LegacyPublicEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/e/${encodeURIComponent(id)}`);
}
