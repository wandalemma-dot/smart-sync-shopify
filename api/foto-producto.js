// Sube a Shopify la foto de un producto nuevo (4-dic-2026). Solo sesión humana y mismo origen; nunca el bot.
// No crea ni cambia productos: devuelve la dirección temporal que usa la carga al crear el producto.
import { allowedOrigin, identity, noStore } from '../server/access.js';
import { subirFotoProducto } from '../server/fotos.js';
import { obtenerToken } from '../server/shopify-token.js';

export const maxDuration = 90;

export default async function handler(req, res) {
  noStore(res);
  if (identity(req) !== 'user') return res.status(401).json({ error: 'Iniciá sesión en la app.' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!allowedOrigin(req)) return res.status(403).json({ error: 'Origen no permitido.' });
  if (!String(req.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    return res.status(415).json({ error: 'Se requiere JSON.' });
  }
  let token;
  try { token = await obtenerToken(); }
  catch { return res.status(503).json({ error: 'No se pudo conectar con Shopify. Revisá la configuración del servidor.' }); }
  try {
    return res.status(200).json(await subirFotoProducto(req.body, { token, fetch: globalThis.fetch }));
  } catch (e) {
    if (e && typeof e === 'object' && 'propio' in e) return res.status(e.status || 400).json({ error: e.message });
    return res.status(502).json({ error: 'No se pudo subir la foto. Probá de nuevo.' });
  }
}
