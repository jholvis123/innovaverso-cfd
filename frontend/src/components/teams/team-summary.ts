import { type Division, formatNumber, plural, type TeamDetail } from '@innovaverso/contracts';
import type { Figure } from '@/components/ui/panel';

// Fuera de los componentes del navegador, porque también lo usan páginas que se arman en el servidor.

export const teamFigures = (
  team: Pick<TeamDetail, 'position' | 'points' | 'solves' | 'otherSolves'>,
): Figure[] => [
  { label: 'Puesto', value: team.position ? `${team.position}.º` : 'Sin puntos' },
  { label: 'Puntos', value: formatNumber(team.points) },
  { label: 'Resueltos', value: formatNumber(team.solves.length + team.otherSolves) },
];

export const divisionText = (division: Division | null, members: number): string =>
  [division?.name, plural(members, 'persona', 'personas')].filter(Boolean).join(' · ');
