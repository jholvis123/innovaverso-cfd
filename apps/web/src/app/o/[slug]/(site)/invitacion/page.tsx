import type { Metadata } from 'next';
import { Invitation } from '@/components/account/invitation';

export const metadata: Metadata = { title: 'Invitación', referrer: 'no-referrer' };

export default function InvitationPage() {
  return <Invitation />;
}
