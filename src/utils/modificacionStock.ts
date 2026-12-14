// ============================================================================
// MODIFICACIÓN DE STOCK (14-dic-2026, gax: «vos escaneás el producto y ya te detecta qué producto es… si es subir o
// bajar… y poner el motivo»). Pestaña src/ModificacionStock.tsx.
//
// Se escanea el código de barras (el lector escribe el código y da Enter) o se escribe el SKU. La app busca la
// variante con ESE código exacto (código de barras o SKU, mayúsculas no importan) y muestra el stock por sucursal.
// Lo que no coincide exacto no se toma: nunca se adivina el producto.
// ============================================================================
import type { Gql } from './confirmarStock';

export interface NivelStock {
  locationId: string;
  sucursal: string;
  /** null = la variante no está dada de alta en esa sucursal (no es cero). */
  disponible: number | null;
  comprometido: number | null;
}

export interface VarianteEncontrada {
  variantId: string;
  inventoryItemId: string;
  productoId: string;
  titulo: string;
  estado: string;
  talle: string;
  sku: string;
  barcode: string;
  foto: string | null;
  /** false = Shopify no lleva el stock de esta variante. */
  conStock: boolean;
  /** Por qué coincidió: el código escaneado es su código de barras o su SKU. */
  porCodigo: 'barras' | 'sku';
  niveles: NivelStock[];
}

/** El código escaneado, sin espacios. Vacío si trae caracteres que no son de un código (comillas, barras invertidas). */
export function limpiarCodigo(texto: string): string {
  const c = String(texto ?? '').replace(/\s+/g, '');
  return /^[A-Za-z0-9._\-%$#/+*]{1,60}$/.test(c) ? c : '';
}

const Q_BUSCAR = `query BuscarCodigo($q: String!) {
  productVariants(first: 20, query: $q) {
    nodes {
      id sku barcode title
      product { id title status media(first: 1) { nodes { preview { image { url } } } } }
      inventoryItem { id tracked inventoryLevels(first: 50) { nodes { location { id name isActive } quantities(names: ["available", "committed"]) { name quantity } } } }
    }
  }
}`;

interface NodoBuscar {
  id: string; sku: string | null; barcode: string | null; title: string;
  product: { id: string; title: string; status: string; media?: { nodes?: { preview?: { image?: { url?: string } | null } | null }[] } } | null;
  inventoryItem: { id: string; tracked: boolean; inventoryLevels: { nodes: { location: { id: string; name: string; isActive?: boolean }; quantities: { name: string; quantity: number }[] }[] } } | null;
}

const igual = (a: string | null | undefined, b: string) => !!a && a.trim().toUpperCase() === b.toUpperCase();

/** Variantes cuyo código de barras o SKU es EXACTAMENTE el código escaneado. */
export async function buscarPorCodigo(texto: string, gql: Gql): Promise<VarianteEncontrada[]> {
  const codigo = limpiarCodigo(texto);
  if (!codigo) return [];
  const d = (await gql(Q_BUSCAR, { q: `barcode:"${codigo}" OR sku:"${codigo}"` })) as { productVariants?: { nodes?: NodoBuscar[] } } | null;
  const out: VarianteEncontrada[] = [];
  for (const n of d?.productVariants?.nodes ?? []) {
    const porBarras = igual(n.barcode, codigo), porSku = igual(n.sku, codigo);
    if ((!porBarras && !porSku) || !n.product || !n.inventoryItem) continue;
    out.push({
      variantId: n.id,
      inventoryItemId: n.inventoryItem.id,
      productoId: n.product.id,
      titulo: n.product.title,
      estado: n.product.status,
      talle: !n.title || n.title === 'Default Title' ? 'Talle único' : n.title,
      sku: n.sku ?? '',
      barcode: n.barcode ?? '',
      foto: n.product.media?.nodes?.[0]?.preview?.image?.url ?? null,
      conStock: n.inventoryItem.tracked !== false,
      porCodigo: porBarras ? 'barras' : 'sku',
      niveles: (n.inventoryItem.inventoryLevels?.nodes ?? [])
        .filter((l) => l.location.isActive !== false)
        .map((l) => {
          const q = (nombre: string) => { const v = l.quantities.find((x) => x.name === nombre)?.quantity; return Number.isInteger(v) ? v! : null; };
          return { locationId: l.location.id, sucursal: l.location.name, disponible: q('available'), comprometido: q('committed') };
        }),
    });
  }
  return out;
}

export type Sentido = 'subir' | 'bajar';

/** Cómo queda el disponible: antes → después. null si no se puede calcular. */
export function stockDespues(antes: number | null, sentido: Sentido, cantidad: number): number | null {
  if (antes === null || !Number.isInteger(cantidad) || cantidad <= 0) return null;
  return sentido === 'subir' ? antes + cantidad : antes - cantidad;
}
