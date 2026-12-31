import { isStaff, roleLabels, type SessionInfo } from '@innovaverso/contracts';
import { AppWindow, Globe, KeyRound, Trophy } from 'lucide-react';
import { Sky } from '@/components/brand/sky';
import { StarShow } from '@/components/effects/star-show';
import { BoardPreview } from '@/components/platform/board-preview';
import { EnterPage } from '@/components/platform/enter-page';
import { ButtonLink } from '@/components/ui/button';
import { domain, orgUrl } from '@/lib/org';
import { fetchApi, starterPack } from '@/lib/server-api';

export { landing as metadata } from '@/lib/seo';

const features = [
  {
    icon: Globe,
    title: 'Tu dirección y tu marca',
    text: 'Cada organización tiene su propia página, con su logotipo y su color. Nadie de otra organización ve sus datos.',
  },
  {
    icon: AppWindow,
    title: 'Retos web sin configurar servidores',
    text: 'Eliges una plantilla y cada equipo recibe su propia copia del sitio, con una respuesta distinta.',
  },
  {
    icon: Trophy,
    title: 'Marcador en vivo',
    text: 'Los puntos cambian al momento. Se puede proyectar en el salón y congelar para el final.',
  },
  {
    icon: KeyRound,
    title: 'Participar sin dar el correo',
    text: 'Para entrar basta un código y un usuario. Los datos de estudiantes menores se quedan fuera.',
  },
];

export default async function LandingPage() {
  const [{ user, organizations }, packItems] = await Promise.all([
    fetchApi<SessionInfo>('/session'),
    starterPack(),
  ]);
  const categories = new Set(packItems.map((item) => item.category));
  return (
    <>
      <section className="showcase relative overflow-hidden">
        <Sky backgroundOnly />
        <div className="wrap relative pt-10 pb-12 sm:pt-16">
          <div className="hero-stage">
            <div className="hero-copy">
              <h1 className="display max-w-[760px] text-[40px] leading-[1.05] sm:text-[64px]">
                Crea la página de <span>retos CTF</span> de tu organización
              </h1>
              <p className="mt-5 max-w-[640px] text-lg">
                Para empresas, institutos, colegios y universidades. Elige tu dirección, pon tu marca y abre
                tu evento con {packItems.length} retos listos en {categories.size} categorías.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <ButtonLink href="/crear" look="primary">
                  Crear mi página
                </ButtonLink>
                {!user && <ButtonLink href="/entrar">Entrar a mis páginas</ButtonLink>}
              </div>
            </div>
            <StarShow />
          </div>
          {user && <MyPages name={user.name} organizations={organizations} />}
          <BoardPreview
            brand={{
              name: 'Tu organización',
              accent: 'violet',
              theme: 'dark',
              logoUrl: null,
              eventName: 'Tu evento',
            }}
            address={`tu-pagina.${domain}`}
            challenges={packItems}
            now={new Date().toISOString()}
            className="mt-12"
          />
        </div>
      </section>
      <section aria-label="Lo que incluye" className="wrap pb-16">
        <ul className="landing-features grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {features.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="grid size-11 flex-none place-items-center rounded-full bg-soft text-accent">
                <Icon aria-hidden className="size-5.5" />
              </span>
              <div className="min-w-0">
                <h2 className="display text-[22px] leading-[1.2]">{title}</h2>
                <p className="mt-1.5 text-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function MyPages({ name, organizations }: { name: string; organizations: SessionInfo['organizations'] }) {
  return (
    <section aria-label="Tus páginas" className="mt-10 max-w-[760px]">
      <h2 className="display text-2xl">Tus páginas</h2>
      {organizations.length === 0 ? (
        <p className="mt-2 text-muted">{name}, tu cuenta todavía no tiene ninguna página.</p>
      ) : (
        <ul className="mt-3 rounded-[18px] border border-line bg-panel">
          {organizations.map((org) => (
            <li
              key={org.slug}
              className="flex flex-wrap items-center gap-x-4 gap-y-3 border-line border-t px-5 py-4 first:border-t-0"
            >
              <div className="min-w-0 flex-1 basis-52">
                <div className="font-bold wrap-anywhere">{org.name}</div>
                <div className="text-muted text-note wrap-anywhere">
                  {org.slug}.{domain}, {roleLabels[org.role].toLowerCase()}
                </div>
              </div>
              <EnterPage url={orgUrl(org.slug)}>Abrir</EnterPage>
              {isStaff(org.role) && (
                <EnterPage url={orgUrl(org.slug)} path="/admin" look="primary">
                  Administrar
                </EnterPage>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
