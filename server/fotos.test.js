import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/foto-producto.js';
import { COOKIE, makeSession } from './access.js';
import { destinoValido, esImagen, nombreFoto, subirFotoProducto, validarFoto } from './fotos.js';

const origin = 'https://smart-sync-shopify.vercel.app';
const botKey = 'bot-test-only-'.padEnd(48, 'b');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]).toString('base64');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]).toString('base64');
const TARGET = { url: 'https://shopify-staged-uploads.storage.googleapis.com/', resourceUrl: 'https://shopify-staged-uploads.storage.googleapis.com/tmp/1/foto.jpg', parameters: [{ name: 'key', value: 'tmp/1/foto.jpg' }, { name: 'policy', value: 'p' }] };

function response() {
  return { statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(s) { this.statusCode = s; return this; },
    json(b) { this.body = b; return this; } };
}
function shopify({ staged = { data: { stagedUploadsCreate: { stagedTargets: [TARGET], userErrors: [] } } }, subida = 204 } = {}) {
  const llamadas = [];
  const f = vi.fn(async (url, init) => {
    llamadas.push({ url, init });
    if (String(url).includes('/graphql.json')) return { ok: true, json: async () => staged };
    return { ok: subida < 300, status: subida };
  });
  return { f, llamadas };
}

describe('validar la foto', () => {
  it('acepta JPG/PNG de verdad y rechaza lo que no es foto', () => {
    expect(validarFoto({ media: 'image/jpeg', datos: JPG, nombre: 'Remera Bones.jpeg' })).toMatchObject({ media: 'image/jpeg', nombre: 'Remera-Bones.jpg' });
    expect(validarFoto({ media: 'image/png', datos: PNG }).nombre).toBe('producto.png');
    expect(() => validarFoto({ media: 'image/png', datos: JPG })).toThrow(/no es una foto/);
    expect(() => validarFoto({ media: 'application/pdf', datos: JPG })).toThrow(/JPG, PNG o WEBP/);
    expect(() => validarFoto({ media: 'image/jpeg', datos: 'no es base64 !' })).toThrow(/vacía o dañada/);
    expect(() => validarFoto({ media: 'image/jpeg', datos: 'A'.repeat(4_000_004) })).toThrow(/pesa demasiado/);
    expect(esImagen(Buffer.from('RIFF0000WEBPxxxx'), 'image/webp')).toBe(true);
    expect(nombreFoto('../../ñandú á.png', 'image/png')).toBe('nandu-a.png');
    expect(destinoValido('http://x.com/a')).toBe(false);
    expect(destinoValido('https://user:pw@x.com/a')).toBe(false);
    expect(destinoValido('https://x.com:8443/a')).toBe(false);
  });
});

describe('subir la foto a Shopify', () => {
  it('pide un lugar temporal de imagen (POST) y sube los campos de Shopify en orden y el archivo al final', async () => {
    const { f, llamadas } = shopify();
    const r = await subirFotoProducto({ media: 'image/jpeg', datos: JPG, nombre: 'remera' }, { token: 'tok', fetch: f });
    expect(r).toEqual({ url: TARGET.resourceUrl, nombre: 'remera.jpg' });
    const q = JSON.parse(llamadas[0].init.body);
    expect(llamadas[0].url).toContain('/admin/api/2026-07/graphql.json');
    expect(q.variables.input[0]).toMatchObject({ filename: 'remera.jpg', mimeType: 'image/jpeg', resource: 'IMAGE', httpMethod: 'POST' });
    expect(llamadas[1].url).toBe(TARGET.url);
    expect([...llamadas[1].init.body.keys()]).toEqual(['key', 'policy', 'file']);
  });

  it('errores con mensajes fijos: sin permiso, sin lugar o subida fallida', async () => {
    const sinPermiso = shopify({ staged: { errors: [{ message: 'Access denied for stagedUploadsCreate field. Required access: `write_files`' }] } });
    await expect(subirFotoProducto({ media: 'image/jpeg', datos: JPG }, { token: 't', fetch: sinPermiso.f })).rejects.toThrow(/write_files/);
    const raro = shopify({ staged: { data: { stagedUploadsCreate: { stagedTargets: [{ ...TARGET, url: 'http://evil/' }], userErrors: [] } } } });
    await expect(subirFotoProducto({ media: 'image/jpeg', datos: JPG }, { token: 't', fetch: raro.f })).rejects.toThrow(/no dio lugar/);
    const falla = shopify({ subida: 403 });
    await expect(subirFotoProducto({ media: 'image/jpeg', datos: JPG }, { token: 't', fetch: falla.f })).rejects.toThrow(/No se pudo subir/);
  });
});

describe('api/foto-producto: solo sesión humana y mismo origen', () => {
  beforeEach(() => {
    vi.stubEnv('APP_ACCESS_KEY', 'user-test-only-'.padEnd(48, 'a'));
    vi.stubEnv('AUTOMATION_READ_TOKEN', botKey);
    vi.stubEnv('APP_ORIGIN', origin);
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const run = async (headers, body = { media: 'image/jpeg', datos: JPG }) => {
    const res = response();
    await handler({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body }, res);
    return res;
  };
  it('rechaza al bot, sin sesión y de otro origen sin llamar a Shopify', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    expect((await run({ origin, authorization: `Bearer ${botKey}` })).statusCode).toBe(401);
    expect((await run({ origin })).statusCode).toBe(401);
    expect((await run({ origin: 'https://otro.example', cookie: `${COOKIE}=${makeSession()}` })).statusCode).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });
  it('con sesión: valida y devuelve la dirección temporal', async () => {
    vi.stubEnv('SHOPIFY_CLIENT_ID', ''); vi.stubEnv('SHOPIFY_CLIENT_SECRET', ''); vi.stubEnv('SHOPIFY_ADMIN_TOKEN', 'shpat_prueba_' + 'x'.repeat(20));
    const { f } = shopify(); vi.stubGlobal('fetch', f);
    const ok = await run({ origin, cookie: `${COOKIE}=${makeSession()}` });
    expect(ok.statusCode).toBe(200);
    expect(ok.body.url).toBe(TARGET.resourceUrl);
    const mala = await run({ origin, cookie: `${COOKIE}=${makeSession()}` }, { media: 'image/jpeg', datos: PNG });
    expect(mala.statusCode).toBe(400);
  });
});
