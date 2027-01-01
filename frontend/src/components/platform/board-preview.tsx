'use client';

import type { Accent, BoardView, OrgProfile, PackItem, Theme } from '@innovaverso/contracts';
import { useMemo } from 'react';
import { BrandProvider } from '@/components/brand/theme';
import { ChallengeBoard } from '@/components/challenges/challenge-board';
import { OrgProvider } from '@/components/org-context';
import { OrgMark } from '@/components/site/site-header';
import { cn } from '@/lib/cn';

export interface PreviewBrand {
  name: string;
  accent: Accent;
  theme: Theme;
  logoUrl: string | null;
  eventName: string;
}

const sections = ['Retos', 'Marcador', 'Equipos', 'Usuarios', 'Avisos'];
const solvedInPreview = 6;

/** La página de retos de verdad, en pequeño y sin poder tocarla, con la marca que se está eligiendo. */
export function BoardPreview(props: {
  brand: PreviewBrand;
  address: string;
  challenges: PackItem[];
  /** Hora del servidor. */
  now: string;
  className?: string;
}) {
  const { brand, address, challenges, now, className } = props;
  const { name, accent, theme, logoUrl, eventName } = brand;
  const org = useMemo(
    () => previewOrg({ name, accent, theme, logoUrl, eventName }, now),
    [name, accent, theme, logoUrl, eventName, now],
  );
  const board = useMemo(() => previewBoard(challenges), [challenges]);
  return (
    <figure className={cn('min-w-0 overflow-hidden rounded-[18px] border border-line bg-panel', className)}>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 border-line border-b px-4.5 py-3">
        <span className="min-w-0 font-semibold wrap-anywhere">{address}</span>
        <span className="text-muted text-note">Vista previa, con un avance de ejemplo</span>
      </figcaption>
      <div className="relative h-130 overflow-hidden sm:h-180">
        <BrandProvider key={`${accent}-${theme}`} accent={accent} theme={theme}>
          <OrgProvider org={org}>
            <div
              inert
              data-theme={theme}
              data-accent={accent}
              className="absolute top-0 left-0 h-[200%] w-[200%] origin-top-left scale-50 bg-bg text-ink"
            >
              <div className="border-line border-b">
                <div className="wrap flex h-18 items-center gap-8.5">
                  <OrgMark />
                  <span className="flex gap-7.5 font-medium">
                    {sections.map((section, index) => (
                      <span
                        key={section}
                        className={cn(
                          'flex h-18 items-center border-transparent border-b-[3px] px-1',
                          index === 0 && 'border-accent font-bold',
                        )}
                      >
                        {section}
                      </span>
                    ))}
                  </span>
                </div>
              </div>
              <ChallengeBoard initial={board} />
            </div>
          </OrgProvider>
        </BrandProvider>
      </div>
    </figure>
  );
}

const hour = 3_600_000;
const teamName = 'Tu equipo';

function previewOrg(brand: PreviewBrand, now: string): OrgProfile {
  const time = Date.parse(now);
  return {
    slug: 'vista-previa',
    name: brand.name.trim() || 'Tu organización',
    kind: 'school',
    accent: brand.accent,
    theme: brand.theme,
    timeZone: 'UTC',
    welcome: '',
    logoUrl: brand.logoUrl,
    event: {
      id: 'vista-previa',
      name: brand.eventName.trim() || 'Tu evento',
      description: '',
      mode: 'teams',
      registration: 'code',
      maxTeamSize: 4,
      emailDomains: [],
      teamCreation: true,
      nameChanges: true,
      startsAt: new Date(time - 2 * hour).toISOString(),
      endsAt: new Date(time + 5.7 * hour).toISOString(),
      freezeAt: null,
      phase: 'running',
      showSubmissions: false,
      retryMinutes: null,
      ratings: 'off',
      answerPrefix: 'flag',
      publicScoreboard: false,
      divisions: [],
    },
    full: false,
    fields: { person: [], team: [] },
    viewer: {
      userId: '',
      name: teamName,
      login: '',
      role: 'player',
      blocked: false,
      enrolled: true,
      team: { id: '', name: teamName, isCaptain: true },
      incomplete: false,
    },
    now,
  };
}

function previewBoard(items: PackItem[]): BoardView {
  const challenges = items.map((challenge, index) => ({
    ...challenge,
    id: challenge.name,
    moduleId: null,
    tags: [],
    // Uno de cada dos o tres: así todas las constelaciones tienen estrellas encendidas y apagadas.
    solved: [0, 1, 5, 6, 8, 13].slice(0, solvedInPreview).includes(index),
    solveCount: Math.max(1, 14 - index),
    locked: false,
  }));
  const points = challenges.reduce((sum, card) => sum + (card.solved ? card.points : 0), 0);
  return {
    challenges,
    modules: [],
    ordered: false,
    nextAt: null,
    team: items.length > 0 ? { points, position: 3, totalTeams: 24 } : null,
  };
}
