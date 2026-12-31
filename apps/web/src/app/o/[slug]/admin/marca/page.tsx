import type { ChallengeCard, PackItem } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { BrandForm } from '@/components/admin/brand-form';
import { domain } from '@/lib/org';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Marca' };

export default async function BrandPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  const challenges = await fetchApi<ChallengeCard[]>(`/o/${slug}/challenges`);
  return (
    <>
      <AdminHeading title="Marca" intro="Así se ve tu página para todas las personas que entran." />
      <BrandForm
        address={`${slug}.${domain}`}
        // Sin retos propios, la vista previa usa los del paquete de inicio.
        challenges={challenges.length > 0 ? challenges : await fetchApi<PackItem[]>('/starter-pack')}
      />
    </>
  );
}
