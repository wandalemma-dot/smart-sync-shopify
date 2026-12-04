// ============================================================================
// FOTO DE UN PRODUCTO NUEVO (4-dic-2026, gax: «cuando detecte que es un producto completamente nuevo, exija sí o sí
// agregar fotos… esa foto se agrega a Shopify y que no deje terminar la carga si no se agregan»).
// ----------------------------------------------------------------------------
// El navegador achica la foto y la manda acá. El servidor le pide a Shopify un lugar temporal para subirla
// (stagedUploadsCreate), la sube y devuelve la dirección temporal (resourceUrl). Con esa dirección, la carga crea el
// producto con la foto (productSet, campo `files`). Si nadie crea el producto, Shopify borra sola la subida temporal.
// - Solo sesión humana y mismo origen (lo controla api/foto-producto.js). El bot no entra.
// - Solo JPG, PNG o WEBP de verdad (se miran los primeros bytes, no solo lo que dice el navegador), hasta ~3 MB.
// - No guarda nada, no toca productos. Los errores vuelven con mensajes fijos, nunca el error crudo.
// ============================================================================
const SHOP = 'indy-com-ar.myshopify.com';
const API = `https://${SHOP}/admin/api/2026-07/graphql.json`;
export const MEDIOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_BASE64_FOTO = 4_000_000; // ~3 MB de foto
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const STAGED = `mutation FotoProductoTemporal($input: [StagedUploadInput!]!) {
  stagedUploadsCreate(input: $input) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } }
}`;

export class FallaFoto extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.propio = true; this.status = status; }
}

/** ¿Los primeros bytes son de verdad de ese tipo de imagen? */
export function esImagen(buf, media) {
  if (!buf || buf.length < 12) return false;
  if (media === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (media === 'image/png') return buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG';
  if (media === 'image/webp') return buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP';
  return false;
}

/** Nombre de archivo limpio (letras, números, guiones), con la extensión del tipo. */
export function nombreFoto(nombre, media) {
  const base = String(nombre ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'producto';
  return `${base}.${EXT[media]}`;
}

/** Valida lo que mandó el navegador. Devuelve la foto lista para subir. */
export function validarFoto(body) {
  const media = body?.media;
  const datos = body?.datos;
  if (!MEDIOS_FOTO.includes(media)) throw new FallaFoto('La foto tiene que ser JPG, PNG o WEBP.');
  if (typeof datos !== 'string' || !datos || !/^[A-Za-z0-9+/]+={0,2}$/.test(datos)) throw new FallaFoto('La foto llegó vacía o dañada.');
  if (datos.length > MAX_BASE64_FOTO) throw new FallaFoto('La foto pesa demasiado (máximo 3 MB).');
  const buf = Buffer.from(datos, 'base64');
  if (!esImagen(buf, media)) throw new FallaFoto('El archivo no es una foto JPG, PNG o WEBP.');
  return { media, buf, nombre: nombreFoto(body?.nombre, media) };
}

/** El lugar temporal que da Shopify tiene que ser una dirección https común (sin usuario ni puerto raro). */
export function destinoValido(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && (!u.port || u.port === '443');
  } catch { return false; }
}

/**
 * Sube la foto a Shopify (lugar temporal) y devuelve { url } para usar en productSet (files.originalSource).
 * deps: { token, fetch } para poder probarlo sin Shopify.
 */
export async function subirFotoProducto(body, deps) {
  const foto = validarFoto(body);
  const f = deps.fetch;
  let target;
  try {
    const r = await f(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': deps.token },
      body: JSON.stringify({ query: STAGED, variables: { input: [{ filename: foto.nombre, mimeType: foto.media, resource: 'IMAGE', httpMethod: 'POST', fileSize: String(foto.buf.length) }] } }),
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    });
    if (!r.ok) throw new Error('http');
    const d = await r.json();
    const errs = d?.data?.stagedUploadsCreate?.userErrors;
    if (Array.isArray(d?.errors) && d.errors.some((e) => /access|scope|permission/i.test(String(e?.message ?? '')))) {
      throw new FallaFoto('La app de Shopify no tiene permiso para subir fotos: hay que agregarle el permiso write_files.', 503);
    }
    if (!Array.isArray(errs) || errs.length) throw new Error('userErrors');
    target = d.data.stagedUploadsCreate.stagedTargets?.[0];
  } catch (e) {
    if (e instanceof FallaFoto) throw e;
    throw new FallaFoto('Shopify no dio lugar para subir la foto. Probá de nuevo.', 502);
  }
  if (!target || !destinoValido(target.url) || typeof target.resourceUrl !== 'string' || !destinoValido(target.resourceUrl) || !Array.isArray(target.parameters)) {
    throw new FallaFoto('Shopify no dio lugar para subir la foto. Probá de nuevo.', 502);
  }
  // Primero los campos que dio Shopify, en el mismo orden, y el archivo al final (como pide Shopify).
  const form = new FormData();
  for (const p of target.parameters) form.append(String(p?.name ?? ''), String(p?.value ?? ''));
  form.append('file', new Blob([foto.buf], { type: foto.media }), foto.nombre);
  try {
    const up = await f(target.url, { method: 'POST', body: form, signal: AbortSignal.timeout(60000), redirect: 'error' });
    if (!up.ok) throw new Error('http');
  } catch {
    throw new FallaFoto('No se pudo subir la foto a Shopify. Probá de nuevo.', 502);
  }
  return { url: target.resourceUrl, nombre: foto.nombre };
}
