import type { SessionInfo } from '@innovaverso/contracts';
import { CreateWizard } from '@/components/platform/create-wizard';
import { domain, platformUrl, protocol } from '@/lib/org';
import { publicMetadata } from '@/lib/seo';
import { fetchApi, starterPack } from '@/lib/server-api';

export const metadata = publicMetadata(
  'Crea tu evento CTF | INNOVA VERSO',
  'Configura el nombre, las fechas, la inscripción y los retos de tu competición de ciberseguridad.',
  `${platformUrl}/crear`,
);

export default async function CreatePage() {
  const [{ user }, packItems] = await Promise.all([fetchApi<SessionInfo>('/session'), starterPack()]);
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
