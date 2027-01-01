'use client';

import type { AdminChallengeRow } from '@innovaverso/contracts';
import { plural } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Select } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useDraft } from '@/lib/use-draft';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';
import { AdminHeading } from './admin-heading';
import { MoveButtons, moved } from './move-buttons';

/** En qué orden ven los retos los participantes. */
export function ChallengeOrder({ challenges }: { challenges: AdminChallengeRow[] }) {
  /** La organización ya eligió un orden; si no, se ordenan solos. */
  const ordered = challenges.some(({ position }) => position !== null);
  const path = `${useOrgPath()}/admin/challenges/order`;
  const router = useRouter();
  const toast = useToast();
  const { values, unsaved, change, markSaved } = useDraft(() => ({ ids: challenges.map(({ id }) => id) }));
  const { ids } = values;
  const save = useSubmit(async () => {
    await api.put(path, { ids });
    markSaved(values);
    toast('Orden guardado');
    router.refresh();
  });
  const byId = new Map(challenges.map((challenge) => [challenge.id, challenge]));
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/retos', label: 'Retos' }}
        title="Orden de los retos"
        intro="Los participantes los ven por categorías: primero la del primer reto de esta lista, y dentro de cada una, sus retos en este orden."
      />
      {ids.length === 0 ? (
        <Empty>Este evento todavía no tiene retos.</Empty>
      ) : (
        <ol className="max-w-200 rounded-[18px] border border-line bg-card">
          {ids.map((id, index) => {
            const challenge = byId.get(id)!;
            const move = (to: number) => change({ ids: moved(ids, index, to) });
            return (
              <li
                key={id}
                className="flex items-center gap-2.5 border-line border-b px-3 py-2.5 last:border-b-0 sm:gap-4 sm:px-4"
              >
                <Select
                  aria-label={`Puesto de ${challenge.name}`}
                  value={index}
                  onChange={(input) => move(Number(input.target.value))}
                  className="tnum h-11 w-18 flex-none px-2"
                >
                  {ids.map((other, position) => (
                    <option key={other} value={position}>
                      {position + 1}
                    </option>
                  ))}
                </Select>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold wrap-anywhere">{challenge.name}</span>
                  <span className="block text-muted text-note">
                    {challenge.category}, {plural(challenge.points, 'punto', 'puntos')}
                  </span>
                </span>
                <span className="flex flex-none gap-1.5">
                  <MoveButtons name={challenge.name} index={index} total={ids.length} onMove={move} />
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <ActionBar
        error={save.error?.message}
        status={
          unsaved
            ? 'Tienes cambios sin guardar.'
            : ordered
              ? 'Todo está guardado.'
              : 'Ahora se ordenan solos: en cada categoría, de menos a más puntos.'
        }
      >
        {ordered && (
          <ConfirmButton
            size="md"
            danger={false}
            title="¿Usar el orden automático?"
            description="Los retos van de menos a más puntos y los nuevos se colocan solos. Se pierde el orden que elegiste."
            confirm="Usar el automático"
            onConfirm={async () => {
              await api.put(path, { ids: [] });
              markSaved(values);
              toast('Los retos se ordenan solos');
              router.push('/admin/retos');
            }}
          >
            Orden automático
          </ConfirmButton>
        )}
        <Button look="primary" disabled={!unsaved} pending={save.pending} onClick={() => save.run()}>
          Guardar el orden
        </Button>
      </ActionBar>
    </>
  );
}
