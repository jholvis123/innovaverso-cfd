import {
  CHALLENGE_KINDS,
  type ChallengeKind,
  challengeKindLabels,
  difficultyLabels,
  webTemplates,
} from '@innovaverso/contracts';
import { Choices, Field, Input } from '@/components/ui/field';
import { type ChallengeValues, type ChangeChallenge, chooseKind } from './challenge-values';
import { SiteUpload } from './site-upload';

export interface SectionProps {
  values: ChallengeValues;
  change: ChangeChallenge;
  errors: Record<string, string>;
}

const kindDetails: Record<ChallengeKind, string> = {
  question: 'Escribes el enunciado y la respuesta. Puedes añadir archivos para descargar.',
  template:
    'Eliges un sitio con un fallo de seguridad, ya hecho. Cada equipo recibe su copia, con una respuesta distinta.',
  site: 'Subes un .zip con tu página en HTML o PHP y cada equipo abre su propia copia. No hacen falta servidores, puertos ni Docker.',
  server: 'Ya tienes el reto funcionando en otro lugar: pegas su dirección y se abre desde aquí.',
};

export function KindChoices({ values, change }: SectionProps) {
  return (
    <Choices
      legend="Qué tipo de reto es"
      stacked
      value={values.kind}
      onChange={(kind) => change(chooseKind(values, kind))}
      options={CHALLENGE_KINDS.map((value) => ({
        value,
        label: challengeKindLabels[value],
        detail: kindDetails[value],
      }))}
    />
  );
}

/** Lo que hace falta según el tipo de reto. */
export function KindFields(props: SectionProps) {
  const { values, change, errors } = props;
  if (values.kind === 'template') return <TemplateFields {...props} />;
  if (values.kind === 'site')
    return <SiteUpload site={values.site} error={errors.siteId} onUploaded={(site) => change({ site })} />;
  if (values.kind === 'server') return <ServerField {...props} />;
  return null;
}

function TemplateFields({ values, change, errors }: SectionProps) {
  return (
    <>
      <Choices
        legend="Qué sitio quieres usar"
        stacked
        value={values.template}
        onChange={(template) => change(chooseKind(values, 'template', template))}
        options={webTemplates.map(({ id, name, summary, difficulty }) => ({
          value: id,
          label: name,
          detail: `${summary} Dificultad ${difficultyLabels[difficulty].toLowerCase()}.`,
        }))}
      />
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <Field
          label="Nombre del sitio"
          hint="Es inventado: se ve en la cabecera del sitio."
          error={errors['templateConfig.siteName']}
        >
          <Input value={values.siteName} onChange={(event) => change({ siteName: event.target.value })} />
        </Field>
        <Field label="Texto de bienvenida del sitio" error={errors['templateConfig.intro']}>
          <Input value={values.intro} onChange={(event) => change({ intro: event.target.value })} />
        </Field>
      </div>
    </>
  );
}

const ServerField = ({ values, change, errors }: SectionProps) => (
  <Field
    label="Dirección de la página"
    hint="También puede ser un comando, como nc retos.miorganizacion.com 9001, o unas instrucciones cortas."
    error={errors.connectionInfo}
  >
    <Input
      value={values.connectionInfo}
      onChange={(event) => change({ connectionInfo: event.target.value })}
      placeholder="https://retos.miorganizacion.com"
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      className="font-mono"
    />
  </Field>
);
