// ============================================================================
// FOTOS DE LOS PRODUCTOS NUEVOS (4-dic-2026, gax: «cuando detecte que es un producto completamente nuevo, exija sí o
// sí agregar fotos… esa foto se agrega a Shopify y que no deje terminar la carga si no se agregan esas fotos»).
// ----------------------------------------------------------------------------
// - El navegador achica la foto (2048 px, JPG) y la sube con api/foto-producto.js a un lugar temporal de Shopify.
//   Lo que queda guardado en la pantalla es esa dirección temporal (url).
// - Al crear el producto, productSet recibe las fotos en `files` (originalSource = url). Sin al menos una foto,
//   un producto nuevo no se crea.
// - Un talle nuevo de un producto que ya existe no pide foto: el producto ya tiene la suya.
// ============================================================================

export interface FotoProducto {
  /** Dirección temporal de Shopify (resourceUrl) que se usa al crear el producto. */
  url: string;
  nombre: string;
  /** Miniatura para la pantalla (solo en este navegador). */
  vista?: string;
}

/** Máximo de fotos por producto nuevo. */
export const MAX_FOTOS_PRODUCTO = 6;

/**
 * Etiqueta de los productos que la app crea nuevos (7-dic-2026, gax: «que la app lo etiquete como producto
 * pendiente de fotos… así yo puedo crear un modo y que esto nos avise por mail»). La foto que pide la carga es
 * la del depósito; las fotos definitivas se cargan después y quien las cargue saca la etiqueta a mano.
 */
export const ETIQUETA_PENDIENTE_FOTOS = 'PENDIENTE DE FOTOS';

/** Las etiquetas de un producto nuevo con «PENDIENTE DE FOTOS» al final, sin repetirla. */
export function conPendienteDeFotos(etiquetas: readonly string[] | undefined): string[] {
  const base = (etiquetas ?? []).filter((t) => t.trim().toUpperCase() !== ETIQUETA_PENDIENTE_FOTOS);
  return [...base, ETIQUETA_PENDIENTE_FOTOS];
}

/** Las fotos para productSet (campo `files`). */
export function archivosDeFotos(urls: string[] | undefined, alt: string): { originalSource: string; contentType: 'IMAGE'; alt: string }[] {
  return (urls ?? []).filter(Boolean).slice(0, MAX_FOTOS_PRODUCTO).map((u) => ({ originalSource: u, contentType: 'IMAGE', alt: alt.slice(0, 500) }));
}

/** Achica la foto (2048 px, JPG) para subirla. */
async function achicar(file: File): Promise<{ media: string; datos: string }> {
  if (file.type && !file.type.startsWith('image/')) throw new Error(`${file.name} no es una foto.`);
  const bmp = await createImageBitmap(file).catch(() => { throw new Error(`No pude abrir ${file.name}: subí la foto en JPG o PNG.`); });
  const escala = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * escala);
  canvas.height = Math.round(bmp.height * escala);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return { media: 'image/jpeg', datos: canvas.toDataURL('image/jpeg', 0.85).split(',')[1] };
}

/** Sube una foto a Shopify (lugar temporal). Devuelve la foto con su dirección y una miniatura. */
export async function subirFotoProducto(file: File, nombre: string): Promise<FotoProducto> {
  const f = await achicar(file);
  const r = await fetch('/api/foto-producto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, nombre }) });
  let d: { url?: string; nombre?: string; error?: string } = {};
  try { d = await r.json(); } catch { /* respuesta vacía */ }
  if (!r.ok || !d.url) throw new Error(d.error || 'No se pudo subir la foto. Probá de nuevo.');
  let vista: string | undefined;
  try { vista = URL.createObjectURL(file); } catch { /* sin miniatura */ }
  return { url: d.url, nombre: d.nombre || file.name, vista };
}

/** Clave del color para guardar sus fotos (sin tildes, mayúsculas, espacios simples). */
export const claveColorFoto = (c: string) => c.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
