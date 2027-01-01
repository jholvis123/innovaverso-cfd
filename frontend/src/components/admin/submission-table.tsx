'use client';

import type { SubmissionRow } from '@innovaverso/contracts';
import Link from 'next/link';
import { ResultMark } from '@/components/challenges/result-mark';
import { useOrg } from '@/components/org-context';
import { Table, Th } from '@/components/ui/table';
import { formatClock, formatShort } from '@/lib/time';
import { RowCheckbox, type Selection } from './selection';

const link = 'underline decoration-field underline-offset-4 wrap-anywhere hover:decoration-accent';

/** Respuestas enviadas. `compact` cabe en un panel: sin la respuesta ni quién la escribió. */
export function SubmissionTable(props: {
  rows: SubmissionRow[];
  compact?: boolean;
  /** Con ella, cada fila se puede elegir. */
  selection?: Selection;
}) {
  const { rows, compact = false, selection } = props;
  return (
    <Table
      caption="Respuestas enviadas"
      bare={compact}
      className={compact ? undefined : 'sm:min-w-[860px]'}
      head={
        <>
          {selection && (
            <Th className="w-12">
              <RowCheckbox label="Elegir todas las respuestas de esta página" {...selection.all} />
            </Th>
          )}
          <Th className="max-sm:hidden">{compact ? 'Hora' : 'Fecha'}</Th>
          <Th>Equipo</Th>
          <Th className="max-sm:hidden">Reto</Th>
          {!compact && <Th className="max-sm:hidden">Respuesta</Th>}
          <Th>Resultado</Th>
        </>
      }
    >
      {rows.map((row) => (
        <Row key={row.id} row={row} compact={compact} selection={selection} />
      ))}
    </Table>
  );
}

function Row(props: { row: SubmissionRow; compact: boolean; selection: Selection | undefined }) {
  const { row, compact, selection } = props;
  const { timeZone } = useOrg();
  const time = <time dateTime={row.at}>{(compact ? formatClock : formatShort)(row.at, timeZone)}</time>;
  const challenge = compact ? (
    row.challenge.name
  ) : (
    <Link href={`/admin/retos/${row.challenge.id}`} className={link}>
      {row.challenge.name}
    </Link>
  );
  const answer = (
    <>
      <span className="font-mono text-note">{row.answer}</span>
      {row.sharedFrom && (
        <span className="block font-semibold text-bad">Es la respuesta que recibió «{row.sharedFrom}».</span>
      )}
    </>
  );
  return (
    <tr className="align-top">
      {selection && (
        <td>
          <RowCheckbox
            label={`Elegir la respuesta de ${row.team.name} a ${row.challenge.name}`}
            checked={selection.has(row.id)}
            onChange={(on) => selection.toggle(row.id, on)}
          />
        </td>
      )}
      <td className="whitespace-nowrap max-sm:hidden">{time}</td>
      <th scope="row" className="min-w-36 font-normal wrap-anywhere">
        <Link href={`/equipos/${row.team.id}`} className={`font-semibold ${link}`}>
          {row.team.name}
        </Link>
        {!compact && row.person !== row.team.name && (
          <span className="block text-muted text-note">{row.person}</span>
        )}
        {/* En un celular, todo va en la misma columna. */}
        <span className="block sm:hidden">
          <span className="block text-muted text-note">
            {challenge}, {time}
          </span>
          {!compact && answer}
        </span>
      </th>
      <td className="min-w-36 wrap-anywhere max-sm:hidden">{challenge}</td>
      {!compact && <td className="min-w-44 max-w-80 wrap-anywhere max-sm:hidden">{answer}</td>}
      <td>
        <ResultMark result={row.result} />
        {!compact && row.reviewer && (
          <span className="block text-muted text-note wrap-anywhere">Lo decidió {row.reviewer}</span>
        )}
      </td>
    </tr>
  );
}
