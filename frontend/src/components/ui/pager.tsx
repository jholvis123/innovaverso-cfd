import { formatNumber } from '@innovaverso/contracts';
import { ButtonLink } from './button';

/** Páginas de una lista larga. `href` recibe el número de página. */
export function Pager(props: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
}) {
  const { page, pageSize, total, href } = props;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  return (
    <nav aria-label="Páginas" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <span className="text-muted">
        Página {formatNumber(page)} de {formatNumber(pages)}
      </span>
      <span className="flex gap-2.5">
        {page > 1 && (
          <ButtonLink size="sm" href={href(page - 1)}>
            Anterior
          </ButtonLink>
        )}
        {page < pages && (
          <ButtonLink size="sm" href={href(page + 1)}>
            Siguiente
          </ButtonLink>
        )}
      </span>
    </nav>
  );
}
