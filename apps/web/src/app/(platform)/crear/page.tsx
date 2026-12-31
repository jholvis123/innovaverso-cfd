import type { PackItem, SessionInfo } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { CreateWizard } from '@/components/platform/create-wizard';
import { domain, protocol } from '@/lib/org';
import { fetchApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Crea tu página' };

export default async function CreatePage() {
  const [{ user }, packItems] = await Promise.all([
    fetchApi<SessionInfo>('/session'),
    fetchApi<PackItem[]>('/starter-pack'),
  ]);
  return (
    <CreateWizard
      domain={domain}
      protocol={protocol}
      packItems={packItems}
      userName={user?.name ?? null}
      now={new Date().toISOString()}
    />
  );
}
