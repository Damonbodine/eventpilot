import type { Id } from '@/convex/_generated/dataModel';
import { SeatingPrint } from '@/components/seating/SeatingPrint';

export const metadata = { title: 'Seating printout' };

export default async function SeatingPrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const { view } = await searchParams;
  return <SeatingPrint eventId={id as Id<'events'>} view={view === 'cards' ? 'cards' : 'list'} />;
}
