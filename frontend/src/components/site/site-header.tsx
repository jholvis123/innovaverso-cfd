'use client';

import { type Announcement, isStaff } from '@innovaverso/contracts';
import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DropdownMenu } from 'radix-ui';
import { useEffect, useState } from 'react';
import { Logo } from '@/components/brand/logo';
import { ThemeToggle } from '@/components/brand/theme';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import { ButtonLink } from '@/components/ui/button';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';

export function SiteHeader() {
  const org = useOrg();
  const { viewer, event } = org;
  const isMember = !!viewer?.role;
  const links = [
    ...(isMember ? [{ href: '/retos', label: 'Retos' }] : []),
    ...(isMember || event.publicScoreboard ? [{ href: '/marcador', label: 'Marcador' }] : []),
    ...(isMember && event.mode === 'teams' ? [{ href: '/equipos', label: 'Equipos' }] : []),
    ...(isMember ? [{ href: '/usuarios', label: 'Usuarios' }] : []),
    ...(isMember ? [{ href: '/avisos', label: 'Avisos' }] : []),
  ];
  return (
    <header className="border-line border-b bg-bg">
      <div className="wrap flex flex-wrap items-center gap-x-5 max-xl:gap-x-2.5 max-xl:pt-2.5 xl:min-h-18">
        <Link href="/" className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
          <OrgMark />
        </Link>
        {links.length > 0 && (
          <nav
            aria-label="Secciones"
            className="site-nav flex min-w-0 gap-2 overflow-x-auto max-xl:order-1 max-xl:w-full max-xl:justify-between sm:gap-5 xl:mr-auto"
          >
            {links.map(({ href, label }) => (
              <NavLink key={href} href={href}>
                {label}
                {href === '/avisos' && <UnreadDot />}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-2.5">
          <ThemeToggle />
          {viewer ? <AccountMenu /> : <SignInLink />}
        </div>
      </div>
    </header>
  );
}

/**
 * Logotipo de la organización; sin uno propio, su nombre junto al de INNOVA VERSO.
 * Con `stacked`, el nombre va siempre debajo.
 */
export function OrgMark({ stacked = false }: { stacked?: boolean }) {
  const { logoUrl, name } = useOrg();
  if (!logoUrl)
    return (
      <span
        className={cn(
          'flex min-w-0 gap-x-3.5 gap-y-1',
          stacked ? 'flex-col' : 'items-center max-sm:flex-col max-sm:items-start',
        )}
      >
        <Logo className={cn('h-auto flex-none', stacked ? 'w-37' : 'w-24 sm:w-37')} />
        <span
          className={cn(
            'min-w-0 max-w-full font-bold leading-tight',
            stacked ? 'line-clamp-2' : 'max-sm:truncate sm:line-clamp-2 sm:border-line sm:border-l sm:pl-3.5',
          )}
        >
          {name}
        </span>
      </span>
    );
  return (
    <span className={cn('flex min-w-0 gap-3', stacked ? 'flex-col' : 'items-center')}>
      {/* biome-ignore lint/performance/noImgElement: lo sirve la API ya con el tamaño y la caché que necesita */}
      <img src={logoUrl} alt="" className="h-10 w-auto max-w-32 flex-none self-start object-contain" />
      <span className="line-clamp-2 min-w-0 font-bold leading-tight">{name}</span>
    </span>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className="relative flex h-11.5 items-center whitespace-nowrap px-1 font-medium max-sm:text-note hover:text-accent aria-[current=page]:font-bold aria-[current=page]:text-ink aria-[current=page]:after:absolute aria-[current=page]:after:inset-x-0 aria-[current=page]:after:bottom-0 aria-[current=page]:after:h-[3px] aria-[current=page]:after:bg-accent xl:h-18"
    >
      {children}
    </Link>
  );
}

const seenKey = 'avisos-vistos';

/** Punto junto a «Avisos» mientras haya alguno que esta persona no abrió en este navegador. */
function UnreadDot() {
  const { slug, event, viewer } = useOrg();
  const key = `${seenKey}:${event.id}:${viewer?.userId}`;
  const pathname = usePathname();
  const [announcements, reload] = useLiveData<Announcement[]>(`/o/${slug}/announcements`, none, [
    'announcement',
  ]);
  const [seen, setSeen] = useState<string | null>(null);
  const latest = announcements[0]?.id;

  useEffect(() => {
    try {
      setSeen(localStorage.getItem(key) ?? '');
    } catch {
      setSeen('');
    }
    reload();
  }, [key, reload]);
  useEffect(() => {
    if (pathname !== '/avisos' || !latest) return;
    try {
      localStorage.setItem(key, latest);
    } catch {
      // En navegación restringida solo se conserva en memoria.
    }
    setSeen(latest);
  }, [pathname, latest, key]);

  if (seen === null || !latest || latest === seen) return null;
  return (
    <span className="ml-1.5 size-2 rounded-full bg-good">
      <span className="sr-only">(hay avisos sin leer)</span>
    </span>
  );
}
const none: Announcement[] = [];

function SignInLink() {
  const pathname = usePathname();
  if (pathname === '/entrar') return null;
  return (
    <ButtonLink href="/entrar" size="sm" look="primary">
      Entrar
    </ButtonLink>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => [...word][0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Con `full`, muestra siempre el nombre y ocupa el ancho que tenga. */
export function AccountMenu({ full = false }: { full?: boolean }) {
  const { viewer, event } = useOrg();
  if (!viewer) return null;
  const label = (event.mode === 'teams' && viewer.team?.name) || viewer.name;
  const staff = isStaff(viewer.role);
  const signOut = async () => {
    await api.delete('/session').catch(() => null);
    // Recarga completa: no debe quedar en memoria nada de la sesión anterior.
    window.location.assign('/');
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={cn(
          'flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-panel px-4 font-semibold hover:border-accent',
          full && 'min-w-0 flex-1',
        )}
      >
        <span className={cn('truncate', full ? 'flex-1 text-left' : 'max-w-44 max-sm:sr-only')}>{label}</span>
        {!full && (
          <span aria-hidden className="sm:hidden">
            {initials(label)}
          </span>
        )}
        <ChevronDown aria-hidden className="size-4 flex-none" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="animate-appear z-30 min-w-56 rounded-[14px] border border-line bg-panel p-1.5 shadow-[0_16px_50px_rgb(0_0_0/.35)]"
        >
          <div className="px-3.5 py-2.5 text-note leading-snug">
            <div className="font-bold">{viewer.name}</div>
            <div className="wrap-anywhere text-muted">{viewer.login}</div>
          </div>
          <DropdownMenu.Separator className="mx-1.5 my-1 h-px bg-line" />
          {staff && <MenuLink href="/admin">Administrar</MenuLink>}
          {viewer.role === 'player' && (
            <MenuLink href="/equipo">{event.mode === 'teams' ? 'Mi equipo' : 'Mis resultados'}</MenuLink>
          )}
          <MenuLink href="/cuenta">Mi cuenta</MenuLink>
          <DropdownMenu.Item className={menuItem} onSelect={signOut}>
            Salir
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const menuItem =
  'flex min-h-11 cursor-pointer items-center rounded-[10px] px-3.5 font-semibold outline-none data-highlighted:bg-soft';

const MenuLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <DropdownMenu.Item asChild>
    <Link href={href} className={menuItem}>
      {children}
    </Link>
  </DropdownMenu.Item>
);
