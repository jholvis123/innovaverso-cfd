'use client';

import { type ChallengeProgress, formatNumber, plural } from '@innovaverso/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/org-context';
import { Segments } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { formatShort } from '@/lib/time';

type State = ChallengeProgress['state'];
const states: Record<State, { one: string; many: string }> = {
  solved: { one: 'Resuelto', many: 'Resueltos' },
  tried: { one: 'Intentado', many: 'Intentados' },
  pending: { one: 'Pendiente', many: 'Pendientes' },
};

/** Cómo le va a una persona o a un equipo con cada reto publicado. */
export function ProgressTable(props: { progress: ChallengeProgress[]; withPerson?: boolean }) {
  const { progress, withPerson } = props;
  const { timeZone } = useOrg();
  const [state, setState] = useState<State | 'all'>('all');
  const count = (wanted: State) => progress.filter((row) => row.state === wanted).length;
  const visible = progress.filter((row) => state === 'all' || row.state === state);
  return (
    <Panel>
      <PanelTitle>Retos</PanelTitle>
      {progress.length === 0 ? (
        <p className="mt-3 text-muted">El evento todavía no tiene retos publicados.</p>
      ) : (
        <>
          <Segments
            label="Qué retos mostrar"
            value={state}
            onChange={setState}
            className="mt-3.5 w-max"
            options={[
              { value: 'all', label: 'Todos' },
              ...(Object.keys(states) as State[]).map((value) => ({
                value,
                label: `${states[value].many} (${count(value)})`,
              })),
            ]}
          />
          {visible.length === 0 ? (
            <Empty className="mt-3.5">No hay retos en ese estado.</Empty>
          ) : (
            <Table
              bare
              caption="Avance en cada reto"
              className="mt-2"
              head={
                <>
                  <Th>Reto</Th>
                  <Th>Estado</Th>
                  <Th className="text-right max-sm:hidden">Envíos</Th>
                  <Th className="text-right max-sm:hidden">Vale</Th>
                </>
              }
            >
              {visible.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="font-normal">
                    <Link
                      href={`/admin/retos/${row.id}`}
                      className="font-semibold underline decoration-field underline-offset-[5px] wrap-break-word hover:decoration-accent"
                    >
                      {row.name}
                    </Link>
                    <span className="block text-muted text-note">{row.category}</span>
                  </th>
                  <td className="sm:min-w-38">
                    <span className="flex items-center gap-2.25">
                      <span
                        aria-hidden
                        className={cn(
                          'size-2.5 flex-none rounded-full border-[1.5px]',
                          row.state === 'solved' && 'border-good bg-good',
                          row.state === 'tried' && 'border-bad bg-bad',
                          row.state === 'pending' && 'border-muted',
                        )}
                      />
                      {states[row.state].one}
                    </span>
                    {row.solvedAt && (
                      <span className="block pl-4.75 text-muted text-note">
                        {withPerson && <span className="block wrap-break-word">{row.by}</span>}
                        <span className="whitespace-nowrap">{formatShort(row.solvedAt, timeZone)}</span>
                      </span>
                    )}
                    {row.attempts > 0 && (
                      <span className="block pl-4.75 text-note sm:hidden">
                        {plural(row.attempts, 'envío', 'envíos')}
                      </span>
                    )}
                  </td>
                  <td className="text-right max-sm:hidden">{formatNumber(row.attempts)}</td>
                  <td className="text-right font-bold max-sm:hidden">{formatNumber(row.points)}</td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </Panel>
  );
}
