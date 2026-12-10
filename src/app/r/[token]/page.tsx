import { TicketView } from '@/components/public/TicketView';

export default async function TicketPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TicketView token={token} />;
}
