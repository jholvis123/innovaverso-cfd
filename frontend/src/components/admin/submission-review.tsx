'use client';

import { hasRole, plural, type SubmissionRow, type Verdict } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { useOrg, useOrgPath } from '@/components/org-context';
import { ConfirmButton } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { SelectionBar, useSelection } from './selection';
import { SubmissionTable } from './submission-table';

const amount = (rows: SubmissionRow[]) => plural(rows.length, 'respuesta', 'respuestas');

/** Las respuestas enviadas. Quien administra puede corregir lo que decidió la plataforma. */
export function SubmissionReview({ rows }: { rows: SubmissionRow[] }) {
  const { viewer } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const selection = useSelection(rows.map(({ id }) => id));
  if (!hasRole(viewer?.role, 'admin')) return <SubmissionTable rows={rows} />;

  const picked = rows.filter(({ id }) => selection.has(id));
  // A cada decisión van solo las respuestas que cambian con ella.
  const acceptable = picked.filter(({ result }) => result === 'incorrect' || result === 'annulled');
  const valid = picked.filter(({ result }) => result !== 'annulled');
  const reviewed = picked.filter(({ reviewer }) => reviewer);
  const review = async (list: SubmissionRow[], verdict: Verdict | null, done: string) => {
    await api.patch(`${path}/admin/submissions`, { ids: list.map(({ id }) => id), verdict });
    selection.clear();
    toast(done);
    router.refresh();
  };
  return (
    <>
      {picked.length > 0 && (
        <SelectionBar
          label={plural(picked.length, 'respuesta elegida', 'respuestas elegidas')}
          onClear={selection.clear}
        >
          {acceptable.length > 0 && (
            <ConfirmButton
              danger={false}
              title={`¿Dar por ${acceptable.length === 1 ? 'buena' : 'buenas'} ${amount(acceptable)}?`}
              description="Cuentan como correctas desde la hora en que se enviaron y el marcador se actualiza. Puedes deshacerlo después."
              confirm="Dar por buenas"
              onConfirm={() =>
                review(
                  acceptable,
                  'accepted',
                  `${amount(acceptable)} ${acceptable.length === 1 ? 'dada por buena' : 'dadas por buenas'}`,
                )
              }
            >
              Dar por {picked.length === 1 ? 'buena' : 'buenas'}
            </ConfirmButton>
          )}
          {valid.length > 0 && (
            <ConfirmButton
              title={`¿Anular ${amount(valid)}?`}
              description="Dejan de contar, también como intentos gastados. Si con alguna se resolvió un reto, se pierden esos puntos. Puedes deshacerlo después."
              confirm="Anular"
              onConfirm={() =>
                review(valid, 'annulled', `${amount(valid)} ${valid.length === 1 ? 'anulada' : 'anuladas'}`)
              }
            >
              Anular
            </ConfirmButton>
          )}
          {reviewed.length > 0 && (
            <ConfirmButton
              danger={false}
              title={`¿Deshacer lo que se decidió en ${amount(reviewed)}?`}
              description="Cada una vuelve al resultado que le dio la plataforma al recibirla, y el marcador se actualiza."
              confirm="Deshacer"
              onConfirm={() => review(reviewed, null, 'Vuelven a su resultado original')}
            >
              Deshacer la corrección
            </ConfirmButton>
          )}
        </SelectionBar>
      )}
      <SubmissionTable rows={rows} selection={selection} />
    </>
  );
}
