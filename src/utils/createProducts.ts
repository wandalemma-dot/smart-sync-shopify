// ============================================================================
// CREAR PRODUCTOS NUEVOS EN SHOPIFY (directo por API, como BORRADOR)
// ----------------------------------------------------------------------------
// Usa la misma matriz que ya arma el CSV, pero en vez de descargar, crea los
// productos con productSet. Se crean como DRAFT (borrador) para que no se
// publiquen solos: vos los revisás y publicás en Shopify.
// ============================================================================

import { shopifyGraphQL, mismaSucursal } from './shopify';
import { STOCK_LOCATION, buildMatrixProducts } from './syncLogic';
import { archivosDeFotos, conPendienteDeFotos } from './fotosProducto';
import type { SyncResult, SyncConfig, MatrixProduct } from './syncLogic';

const LOCATIONS_QUERY = `query { locations(first: 50) { edges { node { id name } } } }`;

const PUBLICATIONS_QUERY = `query { publications(first: 30) { edges { node { id name } } } }`;

const PRODUCT_SET = `
  mutation CrearProducto($input: ProductSetInput!) {
    productSet(input: $input, synchronous: true) {
      product { id title }
      userErrors { field message }
    }
  }
`;

const SET_SIZE_CONVERSION = `mutation GuardarTabla($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { metafields { key namespace value } userErrors { field message } }
}`;

const PUBLISH = `
  mutation Publicar($id: ID!, $input: [PublicationInput!]!) {
    publishablePublish(id: $id, input: $input) {
      userErrors { field message }
    }
  }
`;

// Busca la publicación (canal de venta) "Point of Sale".
async function getPosPublicationId(): Promise<string | null> {
  const data = await shopifyGraphQL<any>(PUBLICATIONS_QUERY);
  const edges: any[] = data?.publications?.edges || [];
  const pos = edges.find((e) => {
    const n = String(e.node.name || '').toLowerCase();
    return n.includes('point of sale') || n.includes('punto de venta') || n === 'pos';
  });
  return pos ? pos.node.id : null;
}

export interface CreateResult {
  created: number;
  failed: number;
  errors: string[];
}

async function getLocationId(name: string): Promise<string | null> {
  const data = await shopifyGraphQL<any>(LOCATIONS_QUERY);
  const edges: any[] = data?.locations?.edges || [];
  const loc = edges.find((e) => mismaSucursal(e.node.name, name));
  return loc ? loc.node.id : null;
}

function buildProductSetInput(p: MatrixProduct, locationId: string | null, fotos: string[] = []): any {
  const variants = p.variants.map((v) => {
    const variant: any = {
      price: String(v.price),
      ...(v.barcode ? { barcode: v.barcode } : {}),
      inventoryItem: {
        sku: v.sku,
        cost: String(v.cost),
        tracked: true,
        measurement: { weight: { value: p.weightGrams, unit: 'GRAMS' } },
      },
    };
    // La variante SIEMPRE necesita optionValues (aunque sea producto sin talle:
    // ahí usamos la opción por defecto "Title / Default Title").
    variant.optionValues = p.hasSizes
      ? [{ optionName: 'Talle', name: v.optionValue }]
      : [{ optionName: 'Title', name: 'Default Title' }];
    // Cargamos el stock (de la columna CANTIDAD del archivo) en la sucursal de la
    // marca. Lo hacemos siempre, aunque sea 0, para activar el inventario ahí.
    if (locationId) {
      variant.inventoryQuantities = [{ locationId, name: 'available', quantity: v.qty }];
    }
    return variant;
  });

  const input: any = {
    title: p.title,
    vendor: p.vendor,
    status: 'ACTIVE', // se crean activos
    variants,
    productOptions: p.hasSizes
      ? [{ name: 'Talle', values: [...new Set(p.variants.map((v) => v.optionValue))].map((name) => ({ name })) }]
      : [{ name: 'Title', values: [{ name: 'Default Title' }] }],
  };
  if (p.productType) input.productType = p.productType;
  input.tags = conPendienteDeFotos(p.tags);
  if (p.handle) input.handle = p.handle;
  // Foto obligatoria (4-dic-2026, gax): las fotos subidas en la pantalla van con el producto.
  if (fotos.length) input.files = archivosDeFotos(fotos, p.title);

  return input;
}

// Crea los productos. Si `limit` se pasa, crea solo los primeros N (para probar).
export async function createProducts(
  result: SyncResult,
  config: SyncConfig,
  tableSelections: Record<string, number> = {},
  // Códigos que Wanda eligió crear. Si viene vacío o sin definir, se crean
  // todos (comportamiento de antes). Sirve para dejar afuera cosas que no
  // quiere publicar, como los cordones o las medias sueltas.
  soloEstos?: string[],
  limit?: number,
  onProgress?: (done: number, total: number) => void,
  // Fotos por código (direcciones temporales de Shopify). Desde el 4-dic-2026 un producto sin foto no se crea.
  fotos: Record<string, string[]> = {},
): Promise<CreateResult> {
  const elegidos = soloEstos && soloEstos.length ? new Set(soloEstos) : null;
  const base = elegidos
    ? { ...result, missingProducts: result.missingProducts.filter((p) => elegidos.has(p.coditm)) }
    : result;
  let products = buildMatrixProducts(base, config, tableSelections);
  const sinFoto = products.filter((p) => !(fotos[p.coditm ?? '']?.length));
  products = products.filter((p) => fotos[p.coditm ?? '']?.length);
  if (limit && limit > 0) products = products.slice(0, limit);

  const locId = await getLocationId(STOCK_LOCATION[config.brand]);
  if ((config.brand === 'reebok' || config.brand === 'kappa' || config.brand === 'crocs') && !locId) throw new Error(`No encontré la sucursal ${STOCK_LOCATION[config.brand]}. No se crearon productos.`);
  const posId = await getPosPublicationId();

  let created = 0;
  let failed = 0;
  const errors: string[] = [];
  if (sinFoto.length && !limit) errors.push(`Sin foto, no se crearon: ${sinFoto.map((p) => p.title).join(', ')}.`);

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    try {
      const data = await shopifyGraphQL<any>(PRODUCT_SET, { input: buildProductSetInput(p, locId, fotos[p.coditm ?? '']) });
      const ue = data?.productSet?.userErrors || [];
      if (ue.length) { failed++; errors.push(`${p.title}: ${ue.map((e: any) => e.message).join('; ')}`); }
      else {
        created++;
        // Publicar SOLO en Point of Sale (no en la tienda online).
        const productId = data?.productSet?.product?.id;
        if (p.sizeConversion) {
          try {
            if (!productId) throw new Error('Shopify no devolvió el identificador del producto');
            const meta = await shopifyGraphQL<any>(SET_SIZE_CONVERSION, { metafields: [{
              ownerId: productId, namespace: 'custom', key: 'size_conversion', type: 'json', value: JSON.stringify(p.sizeConversion),
            }] });
            const metaErrors = meta?.metafieldsSet?.userErrors;
            if (!meta?.metafieldsSet || metaErrors?.length) throw new Error(metaErrors?.map((e: any) => e.message).join('; ') || 'Sin respuesta de Shopify');
          } catch (e: any) {
            errors.push(`${p.title}: producto creado (${productId}), pero falta guardar Size Conversion: ${e.message}. Completar manualmente; no volver a crearlo.`);
          }
        }
        if (productId && posId) {
          try {
            await shopifyGraphQL<any>(PUBLISH, { id: productId, input: [{ publicationId: posId }] });
          } catch { /* si falla la publicación, el producto igual quedó creado */ }
        }
      }
    } catch (e: any) {
      failed++;
      errors.push(`${p.title}: ${e?.message || 'error'}`);
    }
    onProgress?.(i + 1, products.length);
  }

  return { created, failed, errors };
}
