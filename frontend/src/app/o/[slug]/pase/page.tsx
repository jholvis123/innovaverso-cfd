import type { Metadata } from 'next';
import { ClaimPass } from '@/components/account/claim-pass';
import { safePath } from '@/lib/navigation';

export const metadata: Metadata = { title: 'Abriendo tu página', referrer: 'no-referrer' };

export default async function PassPage({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  return <ClaimPass next={safePath((await searchParams).a)} />;
}
