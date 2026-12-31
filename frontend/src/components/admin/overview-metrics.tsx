import { formatNumber, type Overview, plural } from '@innovaverso/contracts';
import { ArrowUpRight, Flag, Send, Target, UsersRound } from 'lucide-react';
import Link from 'next/link';

export function OverviewMetrics({
  data,
  teamsMode,
  admin,
}: {
  data: Overview;
  teamsMode: boolean;
  admin: boolean;
}) {
  const { teams, people, submissions, solves, visibleChallenges } = data;
  const metrics = [
    {
      icon: UsersRound,
      title: teamsMode ? 'Equipos' : 'Participantes',
      value: teams,
      note: teamsMode ? plural(people, 'persona inscrita', 'personas inscritas') : 'en el evento',
      href: admin ? '/admin/equipos' : '/admin/informe',
    },
    { icon: Send, title: 'Envíos', value: submissions, note: 'respuestas recibidas', href: '/admin/envios' },
    {
      icon: Target,
      title: 'Aciertos',
      value: solves,
      note: submissions ? `${Math.round((100 * solves) / submissions)} % de los envíos` : 'Sin envíos',
      href: '/admin/informe',
    },
    { icon: Flag, title: 'Retos', value: visibleChallenges, note: 'publicados', href: '/admin/retos' },
  ];
  return (
    <nav aria-label="Cifras del evento" className="metrics grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {metrics.map(({ icon: Icon, title, value, note, href }) => (
        <Link
          key={title}
          href={href}
          prefetch={false}
          className="metric min-w-0 rounded-[18px] border border-line bg-card p-4 sm:p-5"
        >
          <span className="flex flex-wrap items-center gap-2 font-semibold text-sm">
            <Icon aria-hidden className="size-5 text-accent" />
            {title}
            <ArrowUpRight aria-hidden className="ml-auto size-4 text-muted max-sm:hidden" />
          </span>
          <strong className="display tnum mt-2 block text-3xl wrap-anywhere sm:text-4xl">
            {formatNumber(value)}
          </strong>
          <span className="text-muted text-note">{note}</span>
        </Link>
      ))}
    </nav>
  );
}
