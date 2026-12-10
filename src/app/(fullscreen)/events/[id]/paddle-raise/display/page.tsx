import type { Id } from '@/convex/_generated/dataModel';
import { PaddleDisplay } from '@/components/paddle/PaddleDisplay';

export const metadata = { title: 'Paddle raise' };

export default async function PaddleDisplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ names?: string }>;
}) {
  const { id } = await params;
  const { names } = await searchParams;
  return <PaddleDisplay eventId={id as Id<'events'>} showNames={names === '1'} />;
}
