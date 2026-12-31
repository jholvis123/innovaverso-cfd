import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { requireMember } from '@/lib/server-api';

export const metadata: Metadata = { robots: { index: false } };

export default async function AdminLayout(props: { params: Promise<{ slug: string }>; children: ReactNode }) {
  await requireMember((await props.params).slug, 'author');
  return <AdminShell>{props.children}</AdminShell>;
}
