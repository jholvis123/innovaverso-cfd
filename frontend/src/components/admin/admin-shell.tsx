'use client';

import { type EventMode, eventPhaseLabels, hasRole, type Role } from '@innovaverso/contracts';
import {
  CalendarDays,
  ChartColumn,
  ClipboardList,
  ExternalLink,
  Flag,
  History,
  LayoutDashboard,
  Link2,
  type LucideIcon,
  Megaphone,
  Menu,
  Palette,
  Send,
  SlidersHorizontal,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Dialog } from 'radix-ui';
import { type ReactNode, useEffect, useState } from 'react';
import { ThemeToggle } from '@/components/brand/theme';
import { useOrg } from '@/components/org-context';
import { AccountMenu, OrgMark } from '@/components/site/site-header';
import { IconButton } from '@/components/ui/button';
import { cn } from '@/lib/cn';

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  minimum?: Role;
}

const sections = (mode: EventMode): { title: string; items: Item[] }[] => [
  {
    title: 'Evento',
    items: [
      { href: '/admin', label: 'Resumen', icon: LayoutDashboard },
      { href: '/admin/retos', label: 'Retos', icon: Flag },
      { href: '/admin/envios', label: 'Envíos', icon: Send },
      { href: '/admin/informe', label: 'Informe', icon: ChartColumn },
      { href: '/admin/ajustes', label: 'Ajustes', icon: SlidersHorizontal, minimum: 'admin' },
    ],
  },
  {
    title: 'Personas',
    items: [
      {
        href: '/admin/equipos',
        label: mode === 'teams' ? 'Equipos' : 'Participantes',
        icon: UsersRound,
        minimum: 'admin',
      },
      { href: '/admin/personas', label: 'Cuentas', icon: UserRound, minimum: 'admin' },
      { href: '/admin/invitaciones', label: 'Invitaciones', icon: Link2, minimum: 'admin' },
      { href: '/admin/formulario', label: 'Formulario', icon: ClipboardList, minimum: 'admin' },
      { href: '/admin/avisos', label: 'Avisos', icon: Megaphone, minimum: 'admin' },
    ],
  },
  {
    title: 'Tu página',
    items: [
      { href: '/admin/marca', label: 'Marca', icon: Palette, minimum: 'admin' },
      { href: '/admin/eventos', label: 'Todos los eventos', icon: CalendarDays, minimum: 'admin' },
      { href: '/admin/actividad', label: 'Actividad', icon: History, minimum: 'admin' },
    ],
  },
];

/** Menú lateral y contenido de la administración. En pantallas pequeñas, el menú se abre con un botón. */
export function AdminShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = matchMedia('(min-width: 64rem)');
    const close = () => setOpen(false);
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, [open]);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside className="sticky top-0 h-dvh overflow-y-auto border-line border-r bg-panel max-lg:hidden">
        <AdminMenu />
      </aside>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-line border-b bg-panel px-4 lg:hidden">
          <Link href="/" className="min-w-0 rounded-lg">
            <OrgMark />
          </Link>
          <Dialog.Trigger className="flex min-h-11 flex-none items-center gap-2 rounded-[10px] border border-line px-3.5 font-semibold hover:border-accent">
            <Menu aria-hidden className="size-5" />
            Menú
          </Dialog.Trigger>
        </header>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[rgb(5_4_17/.8)] lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="admin-drawer fixed inset-y-0 left-0 z-40 w-[min(300px,88vw)] overflow-y-auto border-line border-r bg-panel outline-none lg:hidden"
          >
            <Dialog.Title className="sr-only">Menú de administración</Dialog.Title>
            <AdminMenu
              onNavigate={() => setOpen(false)}
              close={
                <Dialog.Close asChild>
                  <IconButton label="Cerrar el menú">
                    <X aria-hidden className="size-5" />
                  </IconButton>
                </Dialog.Close>
              }
            />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <main
        id="contenido"
        tabIndex={-1}
        className="admin-content mx-auto w-full min-w-0 max-w-[1280px] px-4 pt-6 pb-14 sm:px-8 sm:pt-8"
      >
        {children}
      </main>
    </div>
  );
}

function AdminMenu({ onNavigate, close }: { onNavigate?: () => void; close?: ReactNode }) {
  const { event, viewer } = useOrg();
  return (
    <div className="flex min-h-full flex-col px-3.5 pt-4.5 pb-4">
      <div className="flex items-center justify-between gap-2 px-1.5">
        <Link href="/" className="min-w-0 rounded-lg">
          <OrgMark stacked />
        </Link>
        {close}
      </div>
      <div className="event-card mt-4.5 rounded-[14px] border border-line bg-glow px-4 py-3">
        <div className="font-bold leading-snug wrap-anywhere">{event.name}</div>
        <div className="mt-0.5 flex items-center gap-2 text-muted text-note">
          <span
            aria-hidden
            className={cn(
              'size-2 flex-none rounded-full',
              event.phase === 'running' ? 'bg-good' : event.phase === 'paused' ? 'bg-bad' : 'bg-field',
            )}
          />
          {eventPhaseLabels[event.phase]}
        </div>
        <Link
          href="/"
          className="-mb-1.5 flex min-h-11 items-center gap-2 font-semibold underline decoration-field underline-offset-[5px] hover:decoration-accent"
        >
          Ver la página
          <ExternalLink aria-hidden className="size-4" />
        </Link>
      </div>
      <nav aria-label="Administración" className="admin-nav mt-1 flex-1">
        {sections(event.mode).map(({ title, items }) => {
          const allowed = items.filter((item) => hasRole(viewer?.role, item.minimum ?? 'author'));
          if (allowed.length === 0) return null;
          return (
            <div key={title} className="mt-4">
              <div className="px-3.5 pb-1 font-semibold text-muted text-sm">{title}</div>
              {allowed.map((item) => (
                <MenuLink key={item.href} {...item} onNavigate={onNavigate} />
              ))}
            </div>
          );
        })}
      </nav>
      <div className="sticky bottom-0 z-10 -mx-3.5 mt-4 flex items-center justify-between gap-2 border-line border-t bg-panel px-3.5 py-3">
        <AccountMenu full />
        <ThemeToggle />
      </div>
    </div>
  );
}

function MenuLink(props: Item & { onNavigate: (() => void) | undefined }) {
  const { href, label, icon: Icon, onNavigate } = props;
  const pathname = usePathname();
  const active = pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      prefetch={false}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className="flex min-h-11 items-center gap-3 rounded-[10px] px-3.5 font-medium lg:min-h-10 hover:text-accent aria-[current=page]:bg-soft aria-[current=page]:font-bold aria-[current=page]:text-ink"
    >
      <Icon aria-hidden className="size-4.75 flex-none" />
      {label}
    </Link>
  );
}
