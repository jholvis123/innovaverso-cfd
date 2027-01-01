'use client';

import {
  type CopyEventInput,
  copyEventSchema,
  type EventListItem,
  eventModeLabels,
  formatNumber,
  formErrors,
  plural,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Checkbox, Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatDay, formatShort, fromLocalInput, toLocalInput, zoneName } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';

export function EventsView({ events }: { events: EventListItem[] }) {
  const { event: current, timeZone } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <AdminHeading
        title="Todos los eventos"
        intro="Tu página muestra un evento a la vez. Los demás se conservan con sus retos y resultados."
      >
        <Button look="primary" onClick={() => setCreating(true)}>
          Crear otro evento
        </Button>
      </AdminHeading>
      <Table
        caption="Eventos de la organización"
        className="sm:min-w-[760px]"
        head={
          <>
            <Th>Evento</Th>
            <Th className="max-sm:hidden">Fecha</Th>
            <Th className="text-right max-sm:hidden">Retos</Th>
            <Th className="text-right max-sm:hidden">Inscritos</Th>
            <Th>
              <span className="sr-only">Acciones</span>
            </Th>
          </>
        }
      >
        {events.map((event) => (
          <tr key={event.id}>
            <th scope="row" className="min-w-36 font-normal">
              <span className="font-bold wrap-anywhere">{event.name}</span>
              <span className="block text-muted text-note">{eventModeLabels[event.mode]}</span>
              <span className="block text-note sm:hidden">
                {formatDay(event.startsAt, timeZone)}, {plural(event.challenges, 'reto', 'retos')}
              </span>
            </th>
            <td className="whitespace-nowrap max-sm:hidden">
              {formatDay(event.startsAt, timeZone)}
              <span className="block text-muted text-note">
                {formatShort(event.startsAt, timeZone)} a {formatShort(event.endsAt, timeZone)}
              </span>
            </td>
            <td className="text-right max-sm:hidden">{formatNumber(event.challenges)}</td>
            <td className="whitespace-nowrap text-right max-sm:hidden">
              {plural(event.people, 'persona', 'personas')}
              {event.mode === 'teams' && (
                <span className="block text-muted text-note">{plural(event.teams, 'equipo', 'equipos')}</span>
              )}
            </td>
            <td className="text-right">
              {event.isCurrent ? (
                <span className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap font-semibold">
                  <span aria-hidden className="size-2.5 rounded-full bg-good" />
                  En tu página
                </span>
              ) : (
                <ConfirmButton
                  danger={false}
                  title={`¿Mostrar «${event.name}»?`}
                  description={`Tu página pasa a mostrar este evento, con sus retos, sus equipos y su marcador, en lugar de «${current.name}». No se borra nada: puedes volver cuando quieras.`}
                  confirm="Mostrarlo"
                  onConfirm={async () => {
                    await api.post(`${path}/admin/events/${event.id}/activate`);
                    toast(`Tu página ya muestra «${event.name}»`);
                    router.refresh();
                  }}
                >
                  Mostrar en mi página
                </ConfirmButton>
              )}
            </td>
          </tr>
        ))}
      </Table>
      {creating && (
        <NewEvent current={events.find((event) => event.isCurrent)} onClose={() => setCreating(false)} />
      )}
    </>
  );
}

const week = 7 * 86_400_000;

function NewEvent({ current, onClose }: { current: EventListItem | undefined; onClose: () => void }) {
  const { challenges = 0, people = 0, teams = 0 } = current ?? {};
  const { event, timeZone, now } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState('');
  // Dentro de una semana, a las mismas horas que el evento actual.
  const [startsAt, setStartsAt] = useState(() => {
    const date = toLocalInput(new Date(Date.parse(now) + week), timeZone).slice(0, 10);
    return date + toLocalInput(event.startsAt, timeZone).slice(10);
  });
  const [endsAt, setEndsAt] = useState(() => {
    const length = Date.parse(event.endsAt) - Date.parse(event.startsAt);
    return toLocalInput(new Date(Date.parse(fromLocalInput(startsAt, timeZone)) + length), timeZone);
  });
  const [copyChallenges, setCopyChallenges] = useState(challenges > 0);
  const [copyPeople, setCopyPeople] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useSubmit(async (input: CopyEventInput) => {
    await api.post(`${path}/admin/events`, input);
    toast(`«${input.name}» ya está en tu página`);
    router.push('/admin/ajustes');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = {
      name,
      startsAt: fromLocalInput(startsAt, timeZone),
      endsAt: fromLocalInput(endsAt, timeZone),
      copyChallenges,
      copyPeople,
    };
    const found = formErrors(copyEventSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) create.run(input);
  };
  return (
    <Dialog open onClose={onClose} title="Crear otro evento">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <p className="text-muted">
          Empieza con las reglas y divisiones de «{event.name}» y con otro código. Pasa a ser el que muestra
          tu página; el actual se conserva en esta lista con sus resultados.
        </p>
        <Field label="Nombre" error={errors.name}>
          <Input value={name} onChange={(input) => setName(input.target.value)} />
        </Field>
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <Field label="Empieza" error={errors.startsAt}>
            <Input
              type="datetime-local"
              value={startsAt}
              onChange={(input) => setStartsAt(input.target.value)}
            />
          </Field>
          <Field label="Termina" error={errors.endsAt}>
            <Input type="datetime-local" value={endsAt} onChange={(input) => setEndsAt(input.target.value)} />
          </Field>
        </div>
        <p className="-mt-3 text-muted text-note">Hora de {zoneName(timeZone)}.</p>
        {challenges + people > 0 && (
          <div>
            {challenges > 0 && (
              <Checkbox
                checked={copyChallenges}
                onChange={(input) => setCopyChallenges(input.target.checked)}
              >
                Copiar {challenges === 1 ? 'su reto' : `sus ${formatNumber(challenges)} retos`}
              </Checkbox>
            )}
            {people > 0 && (
              <Checkbox checked={copyPeople} onChange={(input) => setCopyPeople(input.target.checked)}>
                Inscribir a{' '}
                {people === 1 ? 'la misma persona' : `las mismas ${formatNumber(people)} personas`}
                {event.mode === 'teams' && teams > 0 && ', con sus equipos'}
              </Checkbox>
            )}
          </div>
        )}
        {create.error && <Notice tone="bad">{create.error.message}</Notice>}
        <div className="flex justify-end gap-2.5">
          <Button disabled={create.pending} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" look="primary" pending={create.pending}>
            Crear evento
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
