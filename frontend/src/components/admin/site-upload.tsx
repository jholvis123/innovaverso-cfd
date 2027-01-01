import { ANSWER_MARK, formatSize, plural, type UploadedSite } from '@innovaverso/contracts';
import { Download, FolderUp } from 'lucide-react';
import { useOrgPath } from '@/components/org-context';
import { ButtonAnchor } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { FieldError } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Sube la página de un reto. Se revisa al momento, antes de guardar el reto. */
export function SiteUpload(props: {
  site: UploadedSite | null;
  error: string | undefined;
  onUploaded: (site: UploadedSite) => void;
}) {
  const { site, error, onUploaded } = props;
  const path = useOrgPath();
  const upload = useSubmit(async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    onUploaded(await api.post<UploadedSite>(`${path}/admin/sites`, form));
  });
  const action = site ? 'Cambiarla por otra' : 'Subir tu página';
  return (
    <div>
      <div className="mb-2 font-bold">Tu página</div>
      {site && <Uploaded site={site} />}
      <FilePicker
        icon={<FolderUp aria-hidden className="size-5 flex-none" />}
        accept=".zip,.html,.htm,.php"
        disabled={upload.pending}
        onPick={upload.run}
        hint="Un .zip con tu página, o un solo archivo .html o .php. Hasta 20 MB."
      >
        {upload.pending ? 'Subiendo y revisando la página…' : action}
      </FilePicker>
      <FieldError>{upload.error?.message ?? error}</FieldError>
      <Details summary="Cómo preparar la página" className="mt-2">
        <ul className="mt-1 mb-4 flex list-disc flex-col gap-2 pl-5">
          <li>
            La página de inicio se llama <code>index.html</code> o <code>index.php</code>. Comprime la carpeta
            en un .zip y súbela.
          </li>
          <li>
            Escribe <code>{ANSWER_MARK}</code> donde esté escondida la respuesta: en el texto, en el código o
            en la base de datos. Cada equipo encontrará ahí una distinta. Si no lo pones, escribes aquí una
            sola respuesta para todos.
          </li>
          <li>
            Funciona con HTML, JavaScript y PHP 8.4, con sesiones, formularios y SQLite. Lo que un equipo
            rompa o guarde en su copia no lo ven los demás.
          </li>
          <li>
            Si hay archivos que nadie debe descargar, pon la página en una carpeta llamada <code>public</code>{' '}
            y déjalos fuera de ella.
          </li>
          <li>
            MySQL, Python, Node.js y las órdenes del sistema no funcionan aquí. Una página así tiene que estar
            en otro servidor.
          </li>
        </ul>
        <ButtonAnchor size="sm" href={`/api/v1${path}/admin/sites/example`} download>
          <Download aria-hidden className="size-4.5" />
          Descargar una página de ejemplo
        </ButtonAnchor>
      </Details>
    </div>
  );
}

/** Lo que se encontró al revisarla. */
function Uploaded({ site }: { site: UploadedSite }) {
  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line px-4 py-3">
        <div className="min-w-0 flex-1 basis-60">
          <div className="font-mono text-note wrap-anywhere">{site.name}</div>
          <div className="text-muted text-note">
            {plural(site.files, 'archivo', 'archivos')}, {formatSize(site.size)}. Empieza en{' '}
            <span className="wrap-anywhere">{site.start}</span>.
          </div>
        </div>
        <ButtonAnchor size="sm" href={site.url} download aria-label={`Descargar ${site.name}`}>
          <Download aria-hidden className="size-4.5" />
          Descargar
        </ButtonAnchor>
      </div>
      <p className="mt-2.5">
        {site.personal
          ? `Lleva ${ANSWER_MARK}: cada equipo encontrará una respuesta distinta, así que no tienes que escribirla.`
          : 'Todos los equipos tendrán la misma respuesta: escríbela más abajo.'}
      </p>
      {site.warnings.map((warning) => (
        <Notice key={warning} tone="bad" className="mt-2.5">
          {warning}
        </Notice>
      ))}
    </div>
  );
}
