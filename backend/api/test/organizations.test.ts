import type { OrgProfile } from '@innovaverso/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Api, errorOf, newOrganization, ok, startApi } from './support/api.js';

let api: Api;
beforeAll(async () => {
  api = await startApi();
});
afterAll(() => api.close());

describe('crear una página', () => {
  it('crea la organización, su propietario, el evento y las divisiones', async () => {
    const org = await api.createOrganization({
      event: { ...newOrganization().event, divisions: ['4.º A', '4.º B'] },
    });
    const profile = ok<OrgProfile>(await org.owner.get(org.path()));
    expect(profile).toMatchObject({
      slug: org.slug,
      kind: 'school',
      logoUrl: null,
      viewer: { role: 'owner', enrolled: false },
    });
    expect(profile.event).toMatchObject({ phase: 'running', mode: 'individual', registration: 'code' });
    expect(profile.event.divisions.map((division) => division.name)).toEqual(['4.º A', '4.º B']);
  });

  it('el paquete de inicio deja 15 retos publicados y con sus archivos', async () => {
    const org = await api.createOrganization({ pack: 'starter' });
    const challenges = ok(await org.owner.get(org.path('/admin/challenges')));
    expect(challenges).toHaveLength(15);
    expect(challenges.every((challenge: { state: string }) => challenge.state === 'visible')).toBe(true);
    const capture = challenges.find((challenge: { name: string }) => challenge.name === 'Captura de red');
    const { files } = ok(await org.owner.get(org.path(`/challenges/${capture.id}`)));
    const download = await org.owner.fetch('GET', files[0].url.replace('/api/v1', ''));
    expect(download.headers.get('content-disposition')).toContain('attachment');
    expect(Buffer.from(await download.arrayBuffer()).readUInt32LE(0)).toBe(0xa1b2c3d4);
  });

  it('la lista pública del paquete no adelanta enunciados, pistas ni respuestas', async () => {
    const items = ok<object[]>(await api.browser().get('/starter-pack'));
    expect(items).toHaveLength(15);
    for (const item of items)
      expect(Object.keys(item).sort()).toEqual(['category', 'difficulty', 'name', 'points']);
  });

  it('con la sesión abierta no pide otra cuenta', async () => {
    const first = await api.createOrganization();
    const second = newOrganization({ account: undefined });
    ok(await first.owner.post('/organizations', second));
    const session = ok(await first.owner.get('/session'));
    expect(session.organizations.map((item: { slug: string }) => item.slug).sort()).toEqual(
      [first.slug, second.slug].sort(),
    );
  });

  it('sin sesión ni cuenta, no crea nada', async () => {
    const reply = await api.browser().post('/organizations', newOrganization({ account: undefined }));
    expect(errorOf(reply)).toMatchObject({ status: 400, fields: { 'account.email': expect.any(String) } });
  });

  it('si la dirección ya existe, no deja una cuenta suelta', async () => {
    const taken = await api.createOrganization();
    const input = newOrganization({ slug: taken.slug });
    expect(errorOf(await api.browser().post('/organizations', input))).toMatchObject({
      status: 409,
      code: 'slug_taken',
    });
    ok(await api.browser().post('/organizations', { ...input, slug: newOrganization().slug }));
  });

  it('explica cada dato que falta por corregir, en español', async () => {
    const reply = await api
      .browser()
      .post('/organizations', { ...newOrganization(), slug: 'Mi Colegio', name: 'A' });
    expect(errorOf(reply)).toEqual({
      status: 400,
      code: 'invalid',
      message: 'Hay 2 datos por corregir.',
      fields: {
        name: 'Escribe al menos 3 caracteres',
        slug: 'Usa letras minúsculas sin tildes, números y guiones sueltos',
      },
    });
  });

  it('propone una dirección parecida cuando no se puede usar la que se pide', async () => {
    const { slug } = await api.createOrganization();
    const ask = async (text: string) => ok(await api.browser().get(`/slugs/${encodeURIComponent(text)}`));
    expect(await ask(`${slug}-libre`)).toEqual({ available: true, reason: null, suggestion: null });
    expect(await ask(slug)).toEqual({
      available: false,
      reason: 'Esa dirección ya está en uso.',
      suggestion: `${slug}-2`,
    });
    expect(await ask('admin')).toMatchObject({ available: false, suggestion: 'admin-2' });
    expect(await ask('Unidad Educativa Ñandú')).toMatchObject({
      available: false,
      suggestion: 'unidad-educativa-nandu',
    });
  });
});

describe('página de una organización', () => {
  it('cualquiera ve el perfil, sin datos internos', async () => {
    const org = await api.createOrganization();
    const profile = ok<OrgProfile>(await api.browser().get(org.path()));
    expect(profile.viewer).toBeNull();
    expect(JSON.stringify(profile)).not.toContain('joinCode');
    expect((await api.browser().get('/o/no-existe')).status).toBe(404);
  });

  it('cambia la marca y se ve al momento', async () => {
    const org = await api.createOrganization();
    const brand = {
      name: 'Instituto Andino',
      accent: 'garnet',
      theme: 'light',
      timeZone: 'America/Lima',
      welcome: 'Hola',
    };
    ok(await org.owner.put(org.path('/admin/brand'), brand));
    expect(ok(await api.browser().get(org.path()))).toMatchObject(brand);
  });

  it('acepta un logotipo PNG y rechaza lo que solo dice serlo', async () => {
    const org = await api.createOrganization();
    const send = (content: Uint8Array, name: string) => {
      const form = new FormData();
      form.set('file', new Blob([content as never], { type: 'image/png' }), name);
      return org.owner.post(org.path('/admin/logo'), form);
    };
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    expect(errorOf(await send(svg, 'logo.png'))).toMatchObject({
      status: 400,
      fields: { file: 'Usa una imagen PNG, JPG o WebP.' },
    });
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    ok(await send(png, 'logo.png'));
    const { logoUrl } = ok<OrgProfile>(await api.browser().get(org.path()));
    const logo = await api.browser().fetch('GET', logoUrl!.replace('/api/v1', ''));
    expect(logo.headers.get('content-type')).toBe('image/png');
    expect(logo.headers.get('content-security-policy')).toContain('sandbox');
    expect(Buffer.from(await logo.arrayBuffer()).equals(png)).toBe(true);
    ok(await org.owner.delete(org.path('/admin/logo')));
    expect(ok<OrgProfile>(await api.browser().get(org.path())).logoUrl).toBeNull();
  });
});
