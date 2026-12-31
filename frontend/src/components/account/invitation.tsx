'use client';

import { type InvitationInfo, isStaff, roleDescriptions, roleLabels } from '@innovaverso/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useOrg } from '@/components/org-context';
import { FormPage } from '@/components/site/form-page';
import { ButtonLink } from '@/components/ui/button';
import { ApiError, api } from '@/lib/api';
import { useLinkHash } from '@/lib/use-link-hash';
import { JoinForm } from './join-form';

const storageKey = 'invitacion';

/**
 * El enlace lleva la clave después de `#`: esa parte no llega al servidor ni queda en sus registros.
 * Se guarda en esta pestaña para no perderla si la persona pasa antes por «Entrar».
 */
export function Invitation() {
  const { slug, name, event, viewer } = useOrg();
  const [state, setState] = useState<{ token: string; info: InvitationInfo } | { error: string } | null>(
    null,
  );

  const received = useLinkHash({ secret: true });

  useEffect(() => {
    if (received === null) return;
    let token = received;
    try {
      if (received) sessionStorage.setItem(storageKey, received);
      else token = sessionStorage.getItem(storageKey) ?? '';
    } catch {
      // Aun con el almacenamiento bloqueado se puede abrir el enlace original.
    }
    if (!token)
      return setState({ error: 'Al enlace le falta una parte. Cópialo completo y vuelve a abrirlo.' });
    let active = true;
    setState(null);
    api
      .get<InvitationInfo>(`/o/${slug}/invitations/${encodeURIComponent(token)}`)
      .then((info) => {
        if (active) setState({ token, info });
      })
      .catch((error) => {
        if (active) setState({ error: error instanceof ApiError ? error.message : 'No se pudo abrir.' });
      });
    return () => {
      active = false;
    };
  }, [slug, received]);

  if (!state)
    return (
      <FormPage title="Invitación">
        <p role="status">Comprobando la invitación…</p>
      </FormPage>
    );
  if ('error' in state)
    return (
      <FormPage title="Invitación">
        <p>{state.error}</p>
        <ButtonLink href="/" className="mt-5">
          Ir al inicio
        </ButtonLink>
      </FormPage>
    );
  const { role } = state.info;
  return (
    <FormPage
      title={isStaff(role) ? 'Únete a la organización' : 'Te invitaron a participar'}
      intro={
        isStaff(role)
          ? `${name} te invita como ${roleLabels[role].toLowerCase()}. ${roleDescriptions[role]}`
          : `En ${event.name}, de ${name}.`
      }
      below={
        !viewer && (
          <p className="text-muted">
            ¿Ya tienes cuenta?{' '}
            <Link
              href="/entrar?volver=/invitacion"
              className="font-semibold text-ink underline underline-offset-4"
            >
              Entra
            </Link>{' '}
            y vuelve aquí para aceptar.
          </p>
        )
      }
    >
      <JoinForm
        invitation={state}
        onJoined={() => {
          try {
            if (sessionStorage.getItem(storageKey) === state.token) sessionStorage.removeItem(storageKey);
          } catch {
            // La inscripción ya se completó.
          }
        }}
      />
    </FormPage>
  );
}
