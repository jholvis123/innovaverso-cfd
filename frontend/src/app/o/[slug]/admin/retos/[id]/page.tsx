import type { AdminChallenge, AdminChallengeRow } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeEditor } from '@/components/admin/challenge-editor';
import { fetchApi, fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Editar reto' };

export default async function EditChallengePage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug: name, id } = await props.params;
  const { slug } = await requireMember(name, 'author');
  const [challenge, all] = await Promise.all([
    fetchOrNotFound<AdminChallenge>(`/o/${slug}/admin/challenges/${encodeURIComponent(id)}`),
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
  ]);
  return <ChallengeEditor key={id} challenge={challenge} others={all.filter((item) => item.id !== id)} />;
}
