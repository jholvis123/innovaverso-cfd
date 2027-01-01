'use client';

import type { Credentials } from '@innovaverso/contracts';
import { Download, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Table, Th } from '@/components/ui/table';

/** Usuarios y contraseñas recién creados. La plataforma no los guarda: aquí se ven por única vez. */
export function CredentialsList({ people }: { people: Credentials[] }) {
  const [person] = people;
  return (
    <>
      {people.length === 1 && person ? <OnePerson person={person} /> : <ManyPeople people={people} />}
      <PrintedCards people={people} />
    </>
  );
}

const print = () => window.print();

function OnePerson({ person }: { person: Credentials }) {
  const { username, password } = person;
  return (
    <div className="max-w-160 rounded-[14px] border border-line bg-card px-5 py-4">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5">
        <dt className="text-muted">Usuario</dt>
        <dd className="font-mono text-lg wrap-anywhere">{username}</dd>
        <dt className="text-muted">Contraseña</dt>
        <dd className="font-mono text-lg wrap-anywhere">{password}</dd>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2.5">
        <CopyButton
          text={() => `${window.location.origin}\nUsuario: ${username}\nContraseña: ${password}`}
          label="Copiar todo"
        />
        <Button onClick={print} size="sm">
          <Printer aria-hidden className="size-4.5" />
          Imprimir tarjeta
        </Button>
      </div>
    </div>
  );
}

function ManyPeople({ people }: { people: Credentials[] }) {
  const { slug, event } = useOrg();
  const withTeams = event.mode === 'teams' && people.some((person) => person.team);
  const download = () => {
    const rows = [
      ['Nombre', 'Usuario', 'Contraseña', ...(withTeams ? ['Equipo'] : [])],
      ...people.map(({ name, username, password, team }) => [
        name,
        username,
        password,
        ...(withTeams ? [team ?? ''] : []),
      ]),
    ];
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `contrasenas-${slug}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2.5">
        <Button look="primary" onClick={download}>
          <Download aria-hidden className="size-4.5" />
          Descargar la lista
        </Button>
        <Button onClick={print}>
          <Printer aria-hidden className="size-4.5" />
          Imprimir tarjetas
        </Button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto rounded-[18px]">
        <Table
          caption="Usuarios y contraseñas"
          head={
            <>
              <Th>Nombre</Th>
              <Th>Usuario</Th>
              <Th>Contraseña</Th>
              {withTeams && <Th className="max-sm:hidden">Equipo</Th>}
            </>
          }
        >
          {people.map((person) => (
            <tr key={person.id}>
              <th scope="row" className="font-semibold wrap-break-word">
                {person.name}
              </th>
              <td className="font-mono">{person.username}</td>
              <td className="whitespace-nowrap font-mono">{person.password}</td>
              {withTeams && <td className="wrap-break-word max-sm:hidden">{person.team ?? '–'}</td>}
            </tr>
          ))}
        </Table>
      </div>
    </>
  );
}

/** Una tarjeta por persona, para recortar y repartir. Solo sale en papel. */
function PrintedCards({ people }: { people: Credentials[] }) {
  const { name } = useOrg();
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => setAddress(window.location.host), []);
  if (!address) return null;
  return createPortal(
    <div data-print>
      {people.map((person) => (
        <section key={person.id}>
          <p>{name}</p>
          <h2>{person.name}</h2>
          {person.team && <p>Equipo: {person.team}</p>}
          <dl>
            <dt>Entra en</dt>
            <dd>{address}</dd>
            <dt>Usuario</dt>
            <dd>{person.username}</dd>
            <dt>Contraseña</dt>
            <dd>{person.password}</dd>
          </dl>
        </section>
      ))}
    </div>,
    document.body,
  );
}

/** Con `;` y la marca de UTF-8, una hoja de cálculo en español lo abre bien con doble clic. */
function toCsv(rows: string[][]): string {
  const cell = (text: string) => {
    // Un nombre que empieza como una fórmula se abre como texto.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[;"\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\uFEFF${rows.map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
}
