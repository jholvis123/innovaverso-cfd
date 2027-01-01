import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { FieldsForm } from '@/components/admin/fields-form';
import { requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Formulario' };

export default async function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireMember((await params).slug, 'admin');
  return (
    <>
      <AdminHeading
        title="Formulario"
        intro="Lo que pides al inscribirse, además del nombre. Pide solo lo que vayas a usar: son datos personales."
      />
      <FieldsForm />
    </>
  );
}
