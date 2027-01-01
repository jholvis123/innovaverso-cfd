import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { appendFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { expect, test } from '@playwright/test';
import { newPerson, orgUrl, quickPage, send } from './support';

const megabyte = 1024 * 1024;
const hashOf = async (path: string) => {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
};

test('un archivo de 100 MB llega completo y uno mayor se rechaza', async ({ browser }, info) => {
  const organizer = await newPerson(browser);
  const org = await quickPage(organizer);
  const { id } = await send<{ id: string }>(organizer, 'POST', `/o/${org.slug}/admin/challenges`, {
    name: 'Disco completo',
    category: 'Forense',
    difficulty: 'hard',
    description: 'Revisa la imagen del disco.',
    state: 'visible',
    scoring: 'static',
    points: 100,
    minPoints: 100,
    decay: 20,
    maxAttempts: null,
    kind: 'question',
    siteId: null,
    connectionInfo: '',
    template: null,
    templateConfig: null,
    answers: [{ kind: 'exact', value: 'flag{ok}', tolerant: false }],
    hints: [],
    requires: [],
  });
  const file = info.outputPath('imagen del disco (ñ).bin');
  const block = randomBytes(megabyte);
  for (let part = 0; part < 100; part++) await appendFile(file, block);

  await organizer.goto(orgUrl(org.slug, `/admin/retos/${id}`));
  await organizer.getByLabel('Añadir un archivo').setInputFiles(file);
  const row = organizer.getByRole('listitem').filter({ hasText: 'imagen del disco (ñ).bin' });
  await expect(row.getByText('100 MB')).toBeVisible({ timeout: 40_000 });

  await organizer.goto(orgUrl(org.slug, '/retos'));
  await organizer.getByRole('button', { name: /Disco completo/ }).click();
  const downloading = organizer.waitForEvent('download');
  await organizer.getByRole('link', { name: 'Descargar imagen del disco (ñ).bin' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('imagen del disco (ñ).bin');
  expect(await hashOf(await download.path())).toBe(await hashOf(file));

  await appendFile(file, 'x');
  await organizer.goto(orgUrl(org.slug, `/admin/retos/${id}`));
  await organizer.getByLabel('Añadir un archivo').setInputFiles(file);
  await expect(organizer.getByText('Ese archivo pesa más de 100 MB.')).toBeVisible();
  // Aunque alguien se salte la página, la API también lo rechaza.
  const status = await organizer.evaluate(async (path) => {
    const body = new FormData();
    body.append('file', new Blob([new Uint8Array(100 * 1024 * 1024 + 1)]), 'enorme.bin');
    return (await fetch(path, { method: 'POST', body })).status;
  }, `/api/v1/o/${org.slug}/admin/challenges/${id}/files`);
  expect(status).toBe(413);
});
