import { roleLabels } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChangePassword } from '@/components/account/change-password';
import { PageHeading } from '@/components/site/page-heading';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { getOrg } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Mi cuenta' };

export default async function AccountPage({ params }: { params: Promise<{ slug: string }> }) {
  const { viewer, name } = await getOrg((await params).slug);
  if (!viewer) redirect('/entrar?volver=/cuenta');
  const facts = [
    ['Nombre visible', viewer.name],
    ['Entras con', viewer.login],
    [`En ${name}`, viewer.role ? roleLabels[viewer.role] : 'Sin inscripción'],
  ];
  return (
    <>
      <PageHeading title="Mi cuenta" />
      <div className="wrap grid items-start gap-6 lg:grid-cols-2">
        <Panel>
          <PanelTitle>Tus datos</PanelTitle>
          <dl className="mt-3">
            {facts.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap justify-between gap-x-6 border-line border-t py-2.5 first:border-t-0"
              >
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel>
          <PanelTitle>Cambiar la contraseña</PanelTitle>
          <ChangePassword />
        </Panel>
      </div>
    </>
  );
}
