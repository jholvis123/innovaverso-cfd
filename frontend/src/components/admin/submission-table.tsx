'use client';

import type { SubmissionRow } from '@innovaverso/contracts';
import { Check, X } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/org-context';
import { Table, Th } from '@/components/ui/table';
import { formatClock, formatShort } from '@/lib/time';

const link = 'underline decoration-field underline-offset-4 wrap-anywhere hover:decoration-accent';

/** Respuestas enviadas. `compact` cabe en un panel: sin la respuesta ni quién la escribió. */
export function SubmissionTable({ rows, compact = false }: { rows: SubmissionRow[]; compact?: boolean }) {
  return (
    <Table
      caption="Respuestas enviadas"
      bare={compact}
      className={compact ? undefined : 'sm:min-w-[860px]'}
      head={
        <>
          <Th className="max-sm:hidden">{compact ? 'Hora' : 'Fecha'}</Th>
          <Th>Equipo</Th>
          <Th className="max-sm:hidden">Reto</Th>
          {!compact && <Th className="max-sm:hidden">Respuesta</Th>}
          <Th>Resultado</Th>
        </>
      }
    >
      {rows.map((row) => (
        <Row key={row.id} row={row} compact={compact} />
      ))}
    </Table>
  );
}

function Row({ row, compact }: { row: SubmissionRow; compact: boolean }) {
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
      <td className="whitespace-nowrap">
        <ResultMark correct={row.correct} />
      </td>
    </tr>
  );
}

const ResultMark = ({ correct }: { correct: boolean }) =>
  correct ? (
    <span className="inline-flex items-center gap-1.5 font-bold text-good">
      <Check aria-hidden strokeWidth={3} className="size-4" />
      Correcta
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-muted">
      <X aria-hidden strokeWidth={2.6} className="size-4" />
      Incorrecta
    </span>
  );
