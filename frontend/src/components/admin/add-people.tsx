'use client';

import {
  type Credentials,
  type FieldValues,
  formErrors,
  type NewPersonInput,
  newPeopleSchema,
  plural,
} from '@innovaverso/contracts';
import { type FormEvent, useId, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input, Segments } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { CredentialsList } from './credentials';
import { DivisionSelect } from './division-select';
import { FormError } from './form-error';
import { PeopleImport } from './people-import';

/** Cuentas que crea la organización, de una en una o con una lista, y las contraseñas para repartir. */
export function AddPeople({ teams }: { teams: string[] }) {
  const { event } = useOrg();
  const [mode, setMode] = useState<'one' | 'list'>('one');
  const [created, setCreated] = useState<Credentials[] | null>(null);
  const back = { href: '/admin/personas', label: 'Cuentas' };
  const show = (people: Credentials[]) => {
    setCreated(people);
    // El botón está al final de la página, y las contraseñas, al principio.
    window.scrollTo({ top: 0 });
  };
  if (created)
    return (
      <>
        <AdminHeading
          back={back}
          title={created.length === 1 ? 'Cuenta creada' : `${created.length} cuentas creadas`}
          intro={
            created.length === 1
              ? `${created[0]!.name} ya puede entrar y está en ${event.name}.`
              : `Ya pueden entrar y están en ${event.name}.`
          }
        />
        <Notice className="mb-5">
          <strong className="font-bold">Guarda o reparte las contraseñas ahora.</strong> Por seguridad, no se
          vuelven a mostrar. Si alguien pierde la suya, puedes crearle otra desde Cuentas.
        </Notice>
        <CredentialsList people={created} />
        <div className="mt-5 flex flex-wrap gap-2.5">
          <ButtonLink href="/admin/personas">Ver las cuentas</ButtonLink>
          <Button onClick={() => setCreated(null)}>Añadir más</Button>
        </div>
      </>
    );
  return (
    <>
      <AdminHeading
        back={back}
        title="Añadir personas"
        intro="Crea cuentas con usuario y contraseña, sin pedir correos. Quedan inscritas en el evento."
      />
      <Segments
        label="Cómo añadirlas"
        value={mode}
        onChange={setMode}
        className="mb-5 w-max"
        options={[
          { value: 'one', label: 'Una persona' },
          { value: 'list', label: 'Una lista de Excel' },
        ]}
      />
      {mode === 'one' ? (
        <OnePerson teams={teams} onCreated={show} />
      ) : (
        <PeopleImport teams={teams} onCreated={show} />
      )}
    </>
  );
}

const empty = { displayName: '', username: '', password: '', team: '', divisionId: '' };

function OnePerson({ teams, onCreated }: { teams: string[]; onCreated: (people: Credentials[]) => void }) {
  const { event, fields } = useOrg();
  const path = useOrgPath();
  const listId = useId();
  const [values, setValues] = useState(empty);
  const [details, setDetails] = useState<FieldValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useSubmit(async (person: NewPersonInput) =>
    onCreated(await api.post<Credentials[]>(`${path}/admin/people`, { people: [person] })),
  );
  const change = (name: keyof typeof empty) => (input: { target: { value: string } }) =>
    setValues((old) => ({ ...old, [name]: input.target.value }));
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const { displayName, ...optional } = values;
    const person: NewPersonInput = {
      displayName,
      ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value.trim())),
      details: Object.fromEntries(Object.entries(details).filter(([, value]) => value.trim())),
    };
    const found = ownErrors(formErrors(newPeopleSchema, { people: [person] }));
    setErrors(found);
    if (Object.keys(found).length === 0) create.run(person);
  };
  const problems = { ...errors, ...ownErrors(create.error?.fields ?? {}) };
  return (
    <Panel className="max-w-160">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field
          label="Nombre"
          hint="Es el que verán los demás. Puede cambiarse después."
          error={problems.displayName}
        >
          <Input value={values.displayName} onChange={change('displayName')} autoComplete="off" />
        </Field>
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <Field label="Usuario (opcional)" hint="Vacío: se crea con su nombre." error={problems.username}>
            <Input
              value={values.username}
              onChange={change('username')}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
          <Field
            label="Contraseña (opcional)"
            hint="Vacía: se crea una fácil de escribir."
            error={problems.password}
          >
            <Input
              value={values.password}
              onChange={change('password')}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        </div>
        {event.mode === 'teams' && (
          <Field
            label="Equipo (opcional)"
            hint={`Elige uno o escribe un nombre nuevo para crearlo. Hasta ${plural(event.maxTeamSize, 'persona', 'personas')} en cada uno.`}
            error={problems.team}
          >
            <Input value={values.team} onChange={change('team')} list={listId} autoComplete="off" />
          </Field>
        )}
        <datalist id={listId}>
          {teams.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {(event.mode === 'individual' || values.team.trim()) && (
          <DivisionSelect
            value={values.divisionId}
            onChange={(divisionId) => setValues((old) => ({ ...old, divisionId }))}
            hint={event.mode === 'teams' ? 'Vale si el equipo es nuevo.' : undefined}
            error={problems.divisionId}
          />
        )}
        <FieldInputs
          fields={fields.person}
          values={details}
          onChange={setDetails}
          errors={problems}
          lenient
        />
        {fields.person.some((field) => field.required) && (
          <p className="text-muted text-note">
            Lo que dejes vacío se le pedirá a la persona antes de ver los retos.
          </p>
        )}
        <FormError
          error={create.error}
          shown={[
            'displayName',
            'username',
            'password',
            'team',
            'divisionId',
            ...fields.person.map(({ id }) => `details.${id}`),
          ].map((name) => `people.0.${name}`)}
        />
        <Button type="submit" look="primary" className="self-start" pending={create.pending}>
          Crear la cuenta
        </Button>
      </form>
    </Panel>
  );
}

/** Los errores llegan con el lugar en la lista: `people.0.username` → `username`. */
const ownErrors = (errors: Record<string, string>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(errors).map(([name, message]) => [name.replace(/^people\.0\./, ''), message]),
  );
