import type { Metadata } from 'next';
import { NewPassword } from '@/components/account/new-password';

export const metadata: Metadata = { title: 'Contraseña nueva', referrer: 'no-referrer' };

export default function NewPasswordPage() {
  return <NewPassword />;
}
