import type { Metadata } from 'next';
import { PublicEventView } from '@/components/public/PublicEventView';

export const metadata: Metadata = {
  title: 'Register',
};

export default async function PublicEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const { embed } = await searchParams;
  return <PublicEventView id={id} embed={embed === '1' || embed === 'true'} />;
}
