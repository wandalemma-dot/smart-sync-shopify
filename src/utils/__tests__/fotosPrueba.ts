// Pruebas: desde el 4-dic-2026 un producto nuevo no se crea sin foto. Las pruebas que no son sobre las fotos cargan
// con una foto de prueba en cada producto (y en cada color), como si la persona la hubiera agregado.
import * as real from '../cargaFamily';
import type { EleccionesCarga, PlanCarga, DepsCarga } from '../cargaFamily';
import type { FotoProducto } from '../fotosProducto';

export const FOTO_PRUEBA: FotoProducto = { url: 'https://shopify-staged-uploads.storage.googleapis.com/tmp/prueba.jpg', nombre: 'prueba.jpg' };

/** Las elecciones con una foto de prueba en todos los artículos y colores. */
export function conFotos(e: EleccionesCarga = {}): EleccionesCarga {
  const porColor = new Proxy({} as Record<string, FotoProducto[]>, { get: () => [FOTO_PRUEBA] });
  return new Proxy(e, {
    get: (t, k) => (typeof k === 'string' ? { ...(t[k] ?? {}), fotos: t[k]?.fotos ?? [FOTO_PRUEBA], fotosColor: t[k]?.fotosColor ?? porColor } : undefined),
  }) as EleccionesCarga;
}
export const accionesElegidas = (p: PlanCarga, e: EleccionesCarga) => real.accionesElegidas(p, conFotos(e));
export const resumenCarga = (p: PlanCarga, e: EleccionesCarga) => real.resumenCarga(p, conFotos(e));
export const ejecutarCargaFamily = (p: PlanCarga, e: EleccionesCarga, d: DepsCarga) => real.ejecutarCargaFamily(p, conFotos(e), d);
