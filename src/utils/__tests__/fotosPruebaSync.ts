// Pruebas de Sincronización: desde el 4-dic-2026 un producto nuevo no se crea sin foto. Las pruebas que no son sobre
// las fotos crean con una foto de prueba en cada producto, como si la persona la hubiera agregado.
import { createProducts as real } from '../createProducts';
import type { SyncConfig, SyncResult } from '../syncLogic';

export const FOTO_PRUEBA_URL = 'https://shopify-staged-uploads.storage.googleapis.com/tmp/prueba.jpg';
export const createProducts = (result: SyncResult, config: SyncConfig, tables: Record<string, number> = {}, soloEstos?: string[], limit?: number, onProgress?: (d: number, t: number) => void) =>
  real(result, config, tables, soloEstos, limit, onProgress, Object.fromEntries(result.missingProducts.map((p) => [p.coditm, [FOTO_PRUEBA_URL]])));
