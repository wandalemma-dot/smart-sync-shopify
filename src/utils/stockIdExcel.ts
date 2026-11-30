// ============================================================================
// STOCK DE iD DESDE EL EXCEL (30-nov-2026, gax: «ya no tengo más token ID…
// yo subo el Excel para que la app lo tome de ahí, no de Shopify»).
// ----------------------------------------------------------------------------
// El stock de la sucursal iD en Shopify ya no se actualiza solo. En Reposición
// se sube la PlantillaPedido de iD del momento (una por marca) y la columna
// «Stock iD» sale de ese Excel, no de Shopify.
//
// - Se lee con parsePlantillaPedido (talles por NOMBRE de columna, «+50» = 50,
//   «-» = no lo tiene). Converse queda en US (055 → 5.5), Le Coq sin ceros (040 → 40).
// - Se cruza por el código del producto (etiqueta) y el talle de iD que ya
//   calcula Reposición (la misma conversión de siempre). O y 0 cuentan igual.
// - Código que no está en el Excel = iD no lo tiene (0, con aviso).
//   Talle que no está o con «-» = 0. Talle de iD desconocido («a revisar») o
//   producto sin código: no se adivina, queda sin dato.
// SOLO LECTURA: no escribe nada en Shopify.
// ============================================================================
import * as XLSX from 'xlsx';
import { esPlantillaPedido, parsePlantillaPedido, type FilaPedido } from './plantillaPedido';
import { claveCodigo } from './controlFacturas';
import type { MarcaId, ModeloReposicion, VarianteReposicion } from './reposicionVentas';

export interface StockIdExcel {
  marca: MarcaId;
  archivo: string;
  /** Fecha del archivo (ISO), para mostrar de cuándo es el stock. */
  fecha: string;
  /** Artículos por código normalizado (claveCodigo). */
  items: Map<string, FilaPedido>;
  productos: number;
  unidades: number;
  conTope: number;
}

/** Marca por los códigos: Le Coq = L + 2 letras + números (LFN9924029); el resto, Converse. */
export function marcaDeCodigos(codigos: string[]): MarcaId | null {
  const lecoq = codigos.filter(c => /^L[A-Z]{2}\d/i.test(c)).length;
  const otros = codigos.length - lecoq;
  if (!codigos.length || lecoq === otros) return null;
  return lecoq > otros ? 'lecoq' : 'converse';
}

/** Lee las filas de una hoja ya convertida (sheet_to_json header:1). */
export function stockIdDeFilas(rows: unknown[][], archivo: string, fecha: string): StockIdExcel {
  if (!esPlantillaPedido(rows as any[][])) throw new Error(`«${archivo}» no parece la plantilla de iD (no encontré Artículo / Precio / Unidades).`);
  // La marca se decide por los códigos, antes de normalizar los talles (Converse y Le Coq los leen distinto).
  const previo = parsePlantillaPedido(rows as any[][], 'lecoq');
  const marca = marcaDeCodigos(Object.keys(previo.items));
  if (!marca) throw new Error(`No pude saber si «${archivo}» es de Converse o de Le Coq.`);
  const p = marca === 'lecoq' ? previo : parsePlantillaPedido(rows as any[][], 'converse');
  const items = new Map<string, FilaPedido>();
  for (const f of Object.values(p.items)) {
    const k = claveCodigo(f.codigo);
    const prev = items.get(k);
    if (!prev) { items.set(k, { ...f, sizes: { ...f.sizes } }); continue; }
    for (const [t, q] of Object.entries(f.sizes)) prev.sizes[t] = (prev.sizes[t] || 0) + q;
  }
  return { marca, archivo, fecha, items, productos: p.productos, unidades: p.unidades, conTope: p.conTope };
}

/** Lee el Excel de iD: la primera hoja que tenga el formato de la plantilla. */
export function leerStockIdExcel(data: ArrayBuffer | Uint8Array, archivo: string, fecha: string): StockIdExcel {
  const wb = XLSX.read(data, { type: 'array' });
  for (const n of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: '' });
    if (esPlantillaPedido(rows as any[][])) return stockIdDeFilas(rows, archivo, fecha);
  }
  throw new Error(`«${archivo}» no parece la plantilla de iD (no encontré Artículo / Precio / Unidades).`);
}

/** Talle para comparar: números sin ceros ni coma (055 = 55, 8,5 = 8.5), letras en mayúsculas. */
const claveTalle = (t: string) => {
  const s = String(t || '').trim().toUpperCase().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(s) ? String(Number(s)) : s;
};

export type StockTalle = { cantidad: number; motivo?: string } | { cantidad: null; motivo: string };

/** Stock de iD del Excel para un código y un talle de iD (el que muestra Reposición). */
export function stockIdDe(x: StockIdExcel, codigo: string | null, tallePedido: string | null): StockTalle {
  if (!codigo) return { cantidad: null, motivo: 'El producto no tiene el código en las etiquetas: no se puede buscar en el Excel de iD.' };
  const item = x.items.get(claveCodigo(codigo));
  if (!item) return { cantidad: 0, motivo: 'Este código no está en el Excel de iD: iD no lo tiene.' };
  if (!tallePedido) return { cantidad: null, motivo: 'No se sabe el talle de iD (a revisar): no se busca en el Excel.' };
  const k = claveTalle(tallePedido);
  let total = 0;
  for (const [t, q] of Object.entries(item.sizes)) if (claveTalle(t) === k) total += q;
  return { cantidad: total };
}

/** Los modelos con el «Stock iD» tomado del Excel en lugar de Shopify. */
export function conStockExcel(modelos: ModeloReposicion[], x: StockIdExcel): ModeloReposicion[] {
  return modelos.map(m => {
    const variantes: VarianteReposicion[] = m.variantes.map(v => {
      const s = stockIdDe(x, m.codigo, v.tallePedido);
      return { ...v, idStock: s.cantidad, motivoId: s.motivo };
    });
    const ausente = !!m.codigo && !x.items.has(claveCodigo(m.codigo));
    const aviso = [m.aviso, ausente ? 'No está en el Excel de iD.' : ''].filter(Boolean).join(' ') || undefined;
    return { ...m, variantes, idStock: variantes.reduce((s, v) => s + Math.max(0, v.idStock ?? 0), 0), aviso };
  });
}
