'use client';

import type { OrgProfile } from '@innovaverso/contracts';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { ClockContext } from '@/lib/use-now';

const OrgContext = createContext<OrgProfile | null>(null);

/** Organización, evento y persona que visita la página. */
export function useOrg(): OrgProfile {
  const org = useContext(OrgContext);
  if (!org) throw new Error('Falta OrgProvider');
  return org;
}

/** Ruta de la API de esta organización. */
export const useOrgPath = () => `/o/${useOrg().slug}`;

export function OrgProvider({ org, children }: { org: OrgProfile; children: ReactNode }) {
  // El reloj del servidor manda: el de cada equipo puede estar mal puesto.
  const [offset] = useState(() => (typeof window === 'undefined' ? 0 : Date.parse(org.now) - Date.now()));
  return (
    <OrgContext value={org}>
      <ClockContext value={offset}>{children}</ClockContext>
    </OrgContext>
  );
}
