// ============================================================================
// FAMILY — CARGAR UNA ENTREGA EN SHOPIFY (11-nov-2026, pedido de gax)
// ----------------------------------------------------------------------------
// Copia cómo se cargaban a mano los Family en la tienda:
//   · NUEVOS: título «Tipo Familyarg Modelo Color», vendor Familyarg, opción
//     Talle, precio = PRECIO PUBLICO de la planilla, costo = por mayor − 15%
//     (el 42,5% del público, con centavos), SKU código.talle, etiqueta con el
//     código, stock en 🟢FAMILYARG, activos y publicados SOLO en Point of Sale
//     (las fotos y los demás canales se agregan a mano).
//   · REPOSICIÓN: SUMA lo entregado al stock de FAMILYARG, sin pisar lo que hay.
//     Va con changeFromQuantity = lo que había al armar la carga: si cambió en
//     el medio (una venta), Shopify rechaza y no se suma nada.
//   · Los PRECIOS de los productos que ya existen NUNCA se tocan: solo se avisa.
// Antes de crear se busca el producto por SKU, por etiqueta y por NOMBRE (hay
// Family sin SKU): si aparece uno parecido, la usuaria elige si es ese o si se
// crea nuevo. Nada se escribe sin la vista previa y su confirmación.
// Cada artículo de cada entrega se carga UNA sola vez: la marca se pone en la
// base ANTES de escribir. Una respuesta incompleta de Shopify queda «dudosa»
// y no se reintenta sola: hay que mirar Shopify y liberarla a mano.
// ============================================================================
import { fmt } from './controlFacturas';
import {
  BUSCADOR_FAMILY, codigoBuscable, etiquetaEsDelCodigo, talleFamily,
  type BuscadorShopify, type FilaFamily, type RenglonFamily, type ResultadoFamily,
} from './controlFamily';
import { mismaSucursal } from './shopify';
import { confirmarCantidades } from './confirmarStock';
import { ordenarTalles } from './ordenTalles.js';
import { archivosDeFotos, claveColorFoto, conPendienteDeFotos, type FotoProducto } from './fotosProducto';

export const SUCURSAL_FAMILY = 'FAMILYARG';
export const VENDOR_FAMILY = 'Familyarg';
/** Costo = precio por mayor − 15% (en la tienda: 42,5% del público). */
export const DESCUENTO_FAMILY = 15;

type Gql = (query: string, variables?: Record<string, unknown>) => Promise<unknown>;

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------------------
// TÍTULO, TIPO, TALLES Y COSTO DE LOS NUEVOS (como están cargados hoy los Family)
// ---------------------------------------------------------------------------
export interface TipoFamily { prefijo: string; productType: string; etiquetas: string[]; gramos: number }
const ROPA = ['Indumentaria', 'Ropa'];
const PANTALONES = ['Indumentaria', 'Pantalones', 'Ropa'];
const TIPOS: [RegExp, TipoFamily][] = [
  [/^SHORTS?$/, { prefijo: 'Bermuda Short', productType: 'Bermudas', etiquetas: PANTALONES, gramos: 750 }],
  [/^BERMUDAS?$/, { prefijo: 'Bermuda', productType: 'Bermudas', etiquetas: PANTALONES, gramos: 750 }],
  [/^PANTALON(ES)?$/, { prefijo: 'Pantalon', productType: 'Pantalon', etiquetas: PANTALONES, gramos: 750 }],
  [/^REMERAS?$/, { prefijo: 'Remera', productType: 'Remera', etiquetas: ROPA, gramos: 400 }],
  [/^BUZOS?$/, { prefijo: 'Buzo', productType: 'Buzos', etiquetas: ROPA, gramos: 400 }],
  [/^CAMPERAS?$/, { prefijo: 'Campera', productType: 'Camperas', etiquetas: ROPA, gramos: 900 }],
  [/^MALLAS?$/, { prefijo: 'Malla', productType: 'Malla', etiquetas: ROPA, gramos: 150 }],
  [/^MEDIAS?$/, { prefijo: 'Medias', productType: 'Medias', etiquetas: ['Accesorios', 'Medias', 'NO TIENE CAMBIO NI DEVOLUCION'], gramos: 100 }],
  [/^GORRAS?$/, { prefijo: 'Gorra', productType: 'Gorras', etiquetas: ['Accesorios'], gramos: 150 }],
];

const capital = (w: string) => (/\d/.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());

/** «BRAND & CO», «X BRAND AND CO», «BRAND&CO» dentro de la descripción. */
const FRASE_BRAND_CO = /(?:^|\s)(?:X\s+)?BRAND\s*(?:&|AND|Y)?\s*CO\.?(?=\s|$)/gi;

/**
 * Línea «Family x Brand & Co» (pedido de gax, 11-nov-2026: «Family tiene un apartado
 * que es por Brand and Co.»). En la tienda se titulan «Remera Familyarg x Brand & Co
 * Duncan Supersized Negro» y TODOS tienen código que empieza con BF (BFRMCSD01,
 * BFHDU01, BFRDU01…; revisado en Shopify el 11-nov: 43 de 43). Ningún Family sin BF
 * lleva Brand & Co. También vale si la planilla lo escribe en la descripción.
 */
export function esBrandCo(codigo: string, descripcion = ''): boolean {
  return /^BF[A-Z0-9]/.test(norm(codigo)) || new RegExp(FRASE_BRAND_CO.source, 'i').test(norm(String(descripcion ?? '').replace(/\//g, ' ')));
}

/** Separa la descripción de la planilla (ARTICULO MODELO CORTE COLOR) en el tipo y el resto. */
export function partesFamily(descripcion: string, codigo = ''): { articulo: string; resto: string[]; tipo: TipoFamily | null; brandCo: boolean } {
  const brandCo = esBrandCo(codigo, descripcion);
  // «Brand & Co» va una sola vez, en su lugar del título: se saca de la descripción.
  // La barra separa palabras («NEGRO/MULTI», «NEGRO/BRAND & CO»): se cambia por espacio ANTES de sacar la frase.
  const palabras = String(descripcion ?? '').replace(/\//g, ' ').replace(FRASE_BRAND_CO, ' ').split(/\s+/).filter(Boolean);
  const [primera = '', ...resto] = palabras;
  const tipo = TIPOS.find(([re]) => re.test(norm(primera)))?.[1] ?? null;
  return { articulo: primera, resto: resto.filter((w) => !/^FAMILY(ARG)?$/.test(norm(w))), tipo, brandCo };
}

/**
 * «SHORT SPECTRUM BASKET NEGRO/MULTI» → «Bermuda Short Familyarg Spectrum Basket Negro Multi».
 * Brand & Co: «REMERA DUNCAN SUPERSIZED NEGRO» (BFRMCSD01) → «Remera Familyarg x Brand & Co Duncan Supersized Negro».
 */
export function tituloFamily(descripcion: string, codigo = ''): string {
  const { articulo, resto, tipo, brandCo } = partesFamily(descripcion, codigo);
  return [tipo?.prefijo ?? capital(articulo), VENDOR_FAMILY, ...(brandCo ? ['x Brand & Co'] : []), ...resto.map(capital)].filter(Boolean).join(' ');
}

/** Talle con el que se crea la variante (como en la tienda): 2XL = XXL, 3XL = XXXL. */
export function talleAlta(t: string): string {
  const s = String(t ?? '').toUpperCase().replace(/\s+/g, '');
  return ({ '2XL': 'XXL', '3XL': 'XXXL', '4XL': 'XXXXL' } as Record<string, string>)[s] ?? s;
}

/** Costo con centavos: por mayor − 15%. 34.500 → 29.325. */
export const costoFamily = (precioMayor: number) => Math.round(precioMayor * (100 - DESCUENTO_FAMILY)) / 100;

/** Lo que identifica la mercadería cargada: fecha, código, total y talles. */
export function firmaCarga(fecha: string, r: Pick<RenglonFamily, 'codigo' | 'cantidad' | 'talles'>): string {
  const talles = r.talles.map((t) => `${talleFamily(t.talle)}:${t.cantidad}`).sort().join(',');
  return `${fecha}|${r.codigo}|${r.cantidad}|${talles}`;
}

// ---------------------------------------------------------------------------
// LO QUE HAY EN SHOPIFY (solo lectura)
// ---------------------------------------------------------------------------
export interface VarianteCarga {
  id: string; talle: string; sku: string; inventoryItemId: string; seguimiento: boolean; disponible: number | null;
  /** Precio y costo de hoy (null = no se sabe) y disponible en Martínez (null = sin alta o no se sabe). */
  precio?: number | null; costo?: number | null; martinez?: number | null;
  /** Precio tachado (compareAtPrice): el producto está en promo. */
  tachado?: number | null;
}
export interface ProductoCarga { id: string; titulo: string; estado: string; etiquetas: string[]; variantes: VarianteCarga[]; tipoProducto?: string }
export interface ProductoLista { id: string; titulo: string; estado: string; etiquetas: string[] }
export interface EstadoCarga {
  locationId: string;
  posId: string | null;
  /** código → productos que lo llevan en el SKU o en una etiqueta. */
  porCodigo: Record<string, string[]>;
  /** Todos los productos Familyarg (para buscar por nombre los que no tienen SKU). */
  familia: ProductoLista[];
  /** Variantes y stock en FAMILYARG de los productos que pueden recibir stock. */
  productos: Record<string, ProductoCarga>;
  /**
   * Family con el remito solo (21-dic-2026): código nuevo → productos del mismo modelo en otro color (mismo código
   * cambiando los dos números del final), de donde se toman precio y costo.
   */
  hermanos?: Record<string, { id: string; codigo: string }[]>;
}
/**
 * Lo que llegó de menos (14-dic-2026, gax: «que no se cancele todo el producto, sino que cuando uno pone las cantidades
 * ahí escriba»): en la carga se escribió menos de lo que dice el remito. `talles` = talle → unidades que faltaron;
 * `unidades` = cuánto falta en total (lo de menos menos lo que llegó de más en otro talle); `pack` = iD, unidades por
 * pack (las cantidades ya son unidades).
 */
export interface FaltaCarga { talles: { talle: string; cantidad: number }[]; unidades: number; pack?: number }

/** Lo que llegó de menos de un artículo de la carga, según lo escrito contra el remito (null = llegó todo). */
export function faltaDeItem(it: Pick<ItemCarga, 'talles' | 'pack'> | undefined): FaltaCarga | null {
  const ts = it?.talles ?? [];
  const unidades = ts.reduce((s, t) => s + (t.original - t.cantidad), 0);
  const talles = ts.filter((t) => t.cantidad < t.original).map((t) => ({ talle: t.talle, cantidad: t.original - t.cantidad }));
  if (unidades <= 0 || !talles.length) return null;
  const pack = it?.pack && !it.pack.error && it.pack.unidades > 1 ? { pack: it.pack.unidades } : {};
  return { talles, unidades, ...pack };
}

/** Marca guardada en la base por entrega y artículo. */
export interface CargaFamily {
  estado: 'en curso' | 'cargada' | 'parcial' | 'dudosa';
  fecha: string;
  firma: string;
  detalle?: { accion?: 'alta' | 'reposicion'; productoId?: string; titulo?: string; unidades?: number; mensaje?: string; talles?: { talle: string; cantidad: number }[]; pasadas?: VentaPasada[]; faltan?: FaltaCarga;
    /** La carga anotó lo que faltó contra el remito (14-dic-2026): `faltan` vacío = llegó todo. */
    controlada?: boolean };
  /** Ya quedó anotada en el registro de cargas. */
  registrado?: boolean;
}

/**
 * Aviso antes de liberar una marca (26-nov-2026, factura 0011-00140179: la Box Star quedó «parcial» con el L sumado,
 * se liberó, se volvió a cargar todo y el L se sumó dos veces). Dice qué talles ya se sumaron.
 */
export function avisoLiberar(codigo: string, c: CargaFamily, texto: string, resta = false): string {
  if (c.estado === 'cargada') {
    return resta
      ? `${codigo} figura como cargado en Shopify. Si liberás la marca, al volver a armar la carga la app deja restado lo que ya se sumó (y lo podés cambiar a mano). ¿Seguro?`
      : `${codigo} figura como cargado en Shopify. Si liberás la marca, la app lo deja cargar OTRA VEZ (sumaría el stock dos veces). ¿Seguro?`;
  }
  const ya = (c.detalle?.talles ?? []).filter((t) => t.cantidad > 0);
  const lista = ya.map((t) => `${t.talle === 'TU' ? '' : `${t.talle} `}×${t.cantidad}`).join(', ');
  // 5-dic-2026: en iD y Distrinando la app lo resta sola al volver a armar la carga (el aviso solo no alcanzó).
  const sumado = c.estado === 'parcial' && ya.length
    ? resta
      ? `\n\nYa se sumó ${lista}. Al volver a armar la carga, eso queda bloqueado: no se puede cargar otra vez.`
      : `\n\nOJO: ya se sumó ${lista}. Si volvés a armar la carga, poné 0 en ${ya.length === 1 ? 'ese talle' : 'esos talles'} (o sacalos con «Sacar de la carga»), si no se suman otra vez.`
    : '';
  return `${codigo}: ${texto}${sumado}\n\nAntes de liberar, mirá en Shopify si quedó cargado y corregilo a mano si hace falta. Si liberás, la app lo deja cargar de nuevo. ¿Liberar?`;
}

/** Lo que ya se había sumado en Shopify cuando se liberó a mano la marca de un artículo («{entrega}|{código}»). */
export interface YaSumado { fecha?: string; estado?: CargaFamily['estado']; talles: { talle: string; cantidad: number }[]; pasadas?: VentaPasada[] }

/** Una orden de iD que pasó a Martínez con artículos de una entrega. */
export interface OrdenPasada { orden: string; articulos: { codigo: string; titulo?: string; talle: string; cantidad: number }[]; unidades: number }

/**
 * Listado de las ventas de iD que pasaron a Martínez con una entrega (10-dic-2026, gax: «que cada pedido termine y deje
 * el listado de las ventas y que no se borre»). Sale de lo guardado en la base (marcas de carga y lo guardado al
 * liberar una marca), no de la pantalla: sigue ahí después de recargar. Agrupado por orden, la más vieja primero.
 */
export function ventasPasadasEntrega(entregaId: string, cargas: Record<string, CargaFamily>, ya?: Record<string, YaSumado>): OrdenPasada[] {
  const porOrden = new Map<string, OrdenPasada>();
  const sumar = (codigo: string, titulo: string | undefined, vs: VentaPasada[] | undefined) => {
    for (const v of vs ?? []) {
      if (!v || !(v.cantidad > 0) || !v.orden) continue;
      const o = porOrden.get(v.orden) ?? { orden: v.orden, articulos: [], unidades: 0 };
      const a = o.articulos.find((x) => x.codigo === codigo && x.talle === v.talle);
      if (a) a.cantidad += v.cantidad;
      else o.articulos.push({ codigo, ...(titulo ? { titulo } : {}), talle: v.talle, cantidad: v.cantidad });
      o.unidades += v.cantidad;
      porOrden.set(v.orden, o);
    }
  };
  const pre = `${entregaId}|`;
  for (const [k, c] of Object.entries(cargas)) if (k.startsWith(pre)) sumar(k.slice(pre.length), c.detalle?.titulo, c.detalle?.pasadas);
  // Lo de una marca liberada que todavía no se volvió a cargar.
  for (const [k, y] of Object.entries(ya ?? {})) if (k.startsWith(pre) && !cargas[k]) sumar(k.slice(pre.length), undefined, y.pasadas);
  const num = (o: string) => Number(String(o).replace(/\D/g, '')) || 0;
  return [...porOrden.values()].sort((a, b) => num(a.orden) - num(b.orden) || a.orden.localeCompare(b.orden));
}

/** El listado como texto, para copiarlo. */
export function textoVentasPasadas(ordenes: OrdenPasada[], sucursal: string): string {
  const u = ordenes.reduce((s, o) => s + o.unidades, 0);
  return [`Ventas de iD pasadas a ${sucursal}: ${ordenes.length} ${ordenes.length === 1 ? 'orden' : 'órdenes'}, ${u} u.`,
    ...ordenes.map((o) => `${o.orden}: ${o.articulos.map((a) => `${a.codigo}${a.titulo ? ` ${a.titulo}` : ''} talle ${a.talle} ×${a.cantidad}`).join(' · ')}`)].join('\n');
}

/** Un talle que ya se cargó antes de liberar la marca: queda bloqueado (5-dic-2026, gax). */
export interface TalleBloqueado { cargado: number; queda: number; cuando: string; dudosa: boolean }

/**
 * Al volver a armar una carga después de liberar a mano una marca (5-dic-2026, gax: «¿se cargó dos veces? ¿cómo
 * hacemos para que no pase?»; factura iD 0016-00006539: el short 2510692 quedó «parcial» con el XL ×2 sumado y el L
 * sin cargar, se liberó, se volvió a cargar todo y el XL se sumó otra vez). Lo que ya se sumó queda BLOQUEADO: no se
 * puede volver a cargar ni editar su cantidad (gax: «no quiero que se pueda cargar la variante porque ya se cargó… ni
 * que te deje editar las cantidades»). Se compara por el talle de Shopify (el que guardó la carga anterior).
 * Devuelve, por artículo y talle del remito, lo que se cargó y lo que queda (fijo), y los avisos.
 */
export function restarYaSumado(plan: PlanCarga, ya: Record<string, YaSumado> | undefined): {
  cantidades: Map<string, Record<string, number>>; bloqueos: Map<string, Record<string, TalleBloqueado>>; avisos: string[];
} {
  const cantidades = new Map<string, Record<string, number>>();
  const bloqueos = new Map<string, Record<string, TalleBloqueado>>();
  const avisos: string[] = [];
  const norm = (t: string) => String(t ?? '').trim().toUpperCase();
  for (const it of plan.items) {
    const y = ya?.[`${plan.entregaId}|${it.codigo}`];
    if (!y || it.estado === 'cargado' || !it.talles?.length) continue;
    const resta = new Map<string, number>();
    for (const t of y.talles) if (t.cantidad > 0) resta.set(norm(t.talle), (resta.get(norm(t.talle)) ?? 0) + t.cantidad);
    if (!resta.size) continue;
    // Día de Argentina (UTC-3), dd/mm.
    const dia = y.fecha && Number.isFinite(Date.parse(y.fecha)) ? new Date(Date.parse(y.fecha) - 3 * 3600e3) : null;
    const fecha = dia ? `${String(dia.getUTCDate()).padStart(2, '0')}/${String(dia.getUTCMonth() + 1).padStart(2, '0')}` : '';
    const cuando = fecha ? ` el ${fecha}` : '';
    const dudosa = y.estado === 'dudosa';
    const escritas: Record<string, number> = {};
    const fijos: Record<string, TalleBloqueado> = {};
    const hechas: string[] = [];
    for (const t of it.talles) {
      const k = norm(t.destino || t.talle);
      const r = resta.get(k) ?? 0;
      if (!r || t.original <= 0) continue;
      const n = Math.min(r, t.original);
      resta.set(k, r - n);
      escritas[t.talle] = t.original - n;
      fijos[t.talle] = { cargado: n, queda: t.original - n, cuando: fecha, dudosa };
      hechas.push(`${t.destino && norm(t.destino) !== norm(t.talle) ? `${t.talle} (en Shopify ${t.destino})` : t.talle} ×${n}`);
    }
    const sobra = [...resta].filter(([, n]) => n > 0).map(([t, n]) => `${t} ×${n}`);
    if (hechas.length) {
      cantidades.set(it.codigo, escritas);
      bloqueos.set(it.codigo, fijos);
      avisos.push(dudosa
        ? `${it.codigo}: en la carga anterior${cuando} no se supo si se sumó ${hechas.join(', ')}. Queda bloqueado: la app no lo vuelve a cargar. Mirá en Shopify y, si NO quedó, cargalo a mano en Shopify.`
        : `${it.codigo}: ${hechas.join(', ')} ya se cargó${cuando}. Queda bloqueado: no se puede volver a cargar.`);
    }
    if (sobra.length) avisos.push(`${it.codigo}: la carga anterior${cuando} sumó ${sobra.join(', ')} en talles que no están en esta carga. Revisalo en Shopify.`);
  }
  return { cantidades, bloqueos, avisos };
}

/**
 * Marca en la vista previa los talles ya cargados (no se editan) y, si ya se cargó todo lo que llegó del artículo,
 * lo deja como cargado (sin casilla: no se puede volver a cargar).
 */
export function bloquearYaSumado(plan: PlanCarga, bloqueos: Map<string, Record<string, TalleBloqueado>>): PlanCarga {
  if (!bloqueos.size) return plan;
  return {
    ...plan,
    items: plan.items.map((it) => {
      const b = bloqueos.get(it.codigo);
      if (!b || !it.talles?.length) return it;
      const talles = it.talles.map((t) => b[t.talle] ? { ...t, cantidad: b[t.talle].queda, yaCargado: b[t.talle] } : t);
      const todo = it.estado !== 'cargado' && talles.every((t) => t.yaCargado ? t.yaCargado.queda === 0 : t.original <= 0);
      if (!todo) return { ...it, talles };
      const lista = talles.filter((t) => t.yaCargado).map((t) => `${t.talle} ×${t.yaCargado!.cargado}`).join(', ');
      const cuando = talles.find((t) => t.yaCargado?.cuando)?.yaCargado?.cuando;
      return { ...it, talles, estado: 'cargado', opciones: [],
        motivo: `Ya se cargó todo lo que llegó (${lista}${cuando ? `, el ${cuando}` : ''}): no se puede volver a cargar.` };
    }),
  };
}

/** Productos parecidos por nombre (Family sin SKU ni etiqueta con el código). */
export function candidatosPorNombre(descripcion: string, familia: ProductoLista[]): (ProductoLista & { motivo: string })[] {
  const { resto, tipo } = partesFamily(descripcion);
  const clave = resto.map(norm).flatMap((w) => w.split(/[^A-Z0-9]+/)).filter((w) => w.length > 1 || /\d/.test(w));
  if (!clave.length) return [];
  const primeraDelTipo = norm(tipo?.prefijo.split(' ')[0] ?? '');
  const fuertes: (ProductoLista & { motivo: string })[] = [];
  const debiles: (ProductoLista & { motivo: string })[] = [];
  for (const p of familia) {
    const palabras = new Set(norm(p.titulo).split(/[^A-Z0-9]+/).filter(Boolean));
    const primera = norm(p.titulo).split(/\s+/)[0] ?? '';
    if (clave.every((w) => palabras.has(w))) fuertes.push({ ...p, motivo: 'tiene todas las palabras del modelo y el color' });
    else if ((!primeraDelTipo || primera === primeraDelTipo) && palabras.has(clave[0])) {
      // Mismo tipo y modelo, y el color (última palabra) o casi todas las palabras: «Negro Multi» ≈ «Negro».
      const tiene = clave.filter((w) => palabras.has(w)).length;
      if (palabras.has(clave[clave.length - 1]) || tiene / clave.length >= 0.75) debiles.push({ ...p, motivo: 'mismo tipo y modelo, nombre parecido' });
    }
  }
  return [...fuertes, ...debiles];
}

const Q_SUCURSALES = `query { locations(first: 100) { nodes { id name } } }`;
const Q_CANALES = `query { publications(first: 50) { nodes { id name } } }`;
const Q_VARIANTES = `query($q: String!, $cursor: String) {
  productVariants(first: 100, after: $cursor, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes { sku product { id tags } }
  }
}`;
// La búsqueda va escrita en la consulta (es una constante del marketplace, «vendor:Familyarg»).
const Q_FAMILY = (q: string) => `query($cursor: String) {
  products(first: 100, after: $cursor, query: ${JSON.stringify(q)}) {
    pageInfo { hasNextPage endCursor }
    nodes { id title status tags }
  }
}`;
// Precio, costo y stock de Martínez: para actualizar precio y costo al cargar (18-dic-2026, gax).
const Q_PRODUCTO = `query($id: ID!, $loc: ID!, $mar: ID!) {
  product(id: $id) {
    id title status tags productType
    variants(first: 100) { nodes { id title sku price compareAtPrice inventoryItem { id tracked unitCost { amount }
      inventoryLevel(locationId: $loc) { quantities(names: ["available"]) { name quantity } }
      martinez: inventoryLevel(locationId: $mar) { quantities(names: ["available"]) { name quantity } } } } }
  }
}`;

interface Pagina<T> { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: T[] }
type NodoVariante = { sku: string | null; product: { id: string; tags?: string[] } };
type NodoProducto = {
  id: string; title: string; status: string; tags?: string[]; productType?: string | null;
  variants: { nodes: { id: string; title: string; sku: string | null; price?: string | null; compareAtPrice?: string | null; inventoryItem: {
    id: string; tracked: boolean; unitCost?: { amount: string | number } | null;
    inventoryLevel: { quantities: { name: string; quantity: number }[] } | null;
    martinez?: { quantities: { name: string; quantity: number }[] } | null;
  } | null }[] };
};

/** Productos que llevan el código en el SKU o en una etiqueta (lectura). */
export async function productosDelCodigo(codigos: string[], gql: Gql, m: BuscadorShopify = BUSCADOR_FAMILY): Promise<Record<string, string[]>> {
  const out: Record<string, Set<string>> = {};
  const validos = [...new Set(codigos)].filter(codigoBuscable);
  for (const c of validos) out[c] = new Set();
  for (let i = 0; i < validos.length; i += 10) {
    const lote = validos.slice(i, i + 10);
    let cursor: string | null = null;
    for (let pagina = 0; pagina < 30; pagina++) {
      const d = (await gql(Q_VARIANTES, { q: m.busqueda(lote), cursor })) as { productVariants: Pagina<NodoVariante> };
      for (const n of d.productVariants.nodes) {
        for (const c of lote) if (m.esDelCodigo(n.sku || '', n.product.tags, c)) out[c].add(n.product.id);
      }
      if (!d.productVariants.pageInfo.hasNextPage) break;
      cursor = d.productVariants.pageInfo.endCursor;
    }
  }
  return Object.fromEntries(Object.entries(out).map(([c, s]) => [c, [...s]]));
}

/** Lee todo lo que hace falta para armar la carga. Solo lectura; si algo falla, no se arma nada. */
export async function leerEstadoCarga(renglones: RenglonFamily[], gql: Gql, m: Marketplace = FAMILY): Promise<EstadoCarga> {
  const suc = (await gql(Q_SUCURSALES)) as { locations: { nodes: { id: string; name: string }[] } };
  const loc = suc.locations.nodes.find((l) => mismaSucursal(l.name, m.sucursal));
  if (!loc) throw new Error(`No encontré la sucursal ${m.sucursal} en Shopify. No se cargó nada.`);
  const mar = suc.locations.nodes.find((l) => mismaSucursal(l.name, 'DEPOSITO MARTINEZ'));
  const can = (await gql(Q_CANALES)) as { publications: { nodes: { id: string; name: string }[] } };
  const pos = can.publications.nodes.find((p) => {
    const n = String(p.name || '').toLowerCase();
    return n.includes('point of sale') || n.includes('punto de venta') || n === 'pos';
  });

  const porCodigo = await productosDelCodigo(renglones.map((r) => r.codigo), gql, m);
  const familia: ProductoLista[] = [];
  // Por nombre solo Family (hay Family sin SKU); Ullua siempre tiene SKU o etiqueta con el código.
  const sinProducto = m.consultaNombre ? renglones.filter((r) => codigoBuscable(r.codigo) && !porCodigo[r.codigo]?.length) : [];
  if (sinProducto.length && m.consultaNombre) {
    let cursor: string | null = null;
    for (let pagina = 0; pagina < 30; pagina++) {
      const d = (await gql(Q_FAMILY(m.consultaNombre), { cursor })) as { products: Pagina<{ id: string; title: string; status: string; tags?: string[] }> };
      for (const p of d.products.nodes) familia.push({ id: p.id, titulo: p.title, estado: p.status, etiquetas: p.tags ?? [] });
      if (!d.products.pageInfo.hasNextPage) break;
      cursor = d.products.pageInfo.endCursor;
    }
  }
  const ids = new Set<string>(Object.values(porCodigo).flat());
  for (const r of sinProducto) for (const c of candidatosPorNombre(r.descripcion, familia).slice(0, 4)) ids.add(c.id);
  // Family con el remito solo (21-dic-2026, gax): sin nombre ni precios, se busca el mismo modelo en otro color.
  const hermanos: Record<string, { id: string; codigo: string }[]> = {};
  if (m.id === 'family') {
    for (const r of sinProducto.filter((x) => !x.descripcion.trim())) {
      const hs = await hermanosDelCodigo(r.codigo, familia, gql);
      if (!hs.length) continue;
      hermanos[r.codigo] = hs;
      for (const h of hs) ids.add(h.id);
    }
  }
  const productos: Record<string, ProductoCarga> = {};
  for (const id of ids) {
    const d = (await gql(Q_PRODUCTO, { id, loc: loc.id, mar: mar?.id ?? loc.id })) as { product: NodoProducto | null };
    const p = d.product;
    if (!p) continue;
    productos[id] = {
      id: p.id, titulo: p.title, estado: p.status, etiquetas: p.tags ?? [], ...(p.productType ? { tipoProducto: p.productType } : {}),
      variantes: p.variants.nodes.map((v) => {
        const nivel = v.inventoryItem?.inventoryLevel;
        const q = nivel?.quantities.find((x) => x.name === 'available');
        const qm = v.inventoryItem?.martinez?.quantities.find((x) => x.name === 'available');
        const num = (x: unknown) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
        return {
          id: v.id, talle: v.title, sku: v.sku || '', inventoryItemId: v.inventoryItem?.id || '', seguimiento: !!v.inventoryItem?.tracked,
          // Sin nivel = la variante no está dada de alta en FAMILYARG (no es cero).
          disponible: nivel ? (Number.isFinite(Number(q?.quantity)) ? Number(q!.quantity) : null) : null,
          precio: num(v.price), costo: num(v.inventoryItem?.unitCost?.amount), tachado: num(v.compareAtPrice),
          // Sin la sucursal Martínez no se sabe: se toma como desconocido (el servidor igual protege el costo).
          martinez: mar && v.inventoryItem?.martinez ? num(qm?.quantity) : null,
        };
      }),
    };
  }
  return { locationId: loc.id, posId: pos?.id ?? null, porCodigo, familia, productos, ...(Object.keys(hermanos).length ? { hermanos } : {}) };
}

/**
 * Family (21-dic-2026, gax: «hay una remera Fired Adams ya cargada… que tome algo de referencia»): el mismo modelo en
 * otro color tiene el mismo código cambiando los dos números del final (BFRMCFA02 → BFRMCFA01). Devuelve la parte que
 * se repite («BFRMCFA»), o null si el código no termina así.
 */
export function prefijoModelo(codigo: string): string | null {
  const m = /^([A-Z0-9]*[A-Z])(\d{2})$/.exec(String(codigo ?? '').trim().toUpperCase());
  return m && m[1].length >= 4 ? m[1] : null;
}
/** El código de otro color del mismo modelo que lleva un SKU o una etiqueta (null = no es del modelo, o es el mismo código). */
export function codigoHermano(valor: string, codigo: string, esSku: boolean): string | null {
  const pre = prefijoModelo(codigo);
  if (!pre) return null;
  const v = String(valor ?? '').trim().toUpperCase();
  const m = new RegExp(`^${pre}(\\d{2})(.*)$`).exec(v);
  if (!m) return null;
  const otro = `${pre}${m[1]}`;
  if (otro === codigo.toUpperCase()) return null;
  if (!esSku) return m[2] ? null : otro;
  return !m[2] || /^[.\-_/ ]/.test(m[2]) || /^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|TU|U)$/.test(m[2]) ? otro : null;
}
const Q_HERMANOS = `query($q: String!) { productVariants(first: 100, query: $q) { nodes { sku product { id } } } }`;
async function hermanosDelCodigo(codigo: string, familia: ProductoLista[], gql: Gql): Promise<{ id: string; codigo: string }[]> {
  const pre = prefijoModelo(codigo);
  if (!pre) return [];
  const out = new Map<string, string>();
  const d = (await gql(Q_HERMANOS, { q: `sku:${pre}*` })) as { productVariants: { nodes: { sku: string | null; product: { id: string } }[] } };
  for (const n of d.productVariants.nodes) {
    const c = codigoHermano(n.sku || '', codigo, true);
    if (c && !out.has(n.product.id)) out.set(n.product.id, c);
  }
  for (const p of familia) for (const t of p.etiquetas) {
    const c = codigoHermano(t, codigo, false);
    if (c && !out.has(p.id)) out.set(p.id, c);
  }
  return [...out].map(([id, c]) => ({ id, codigo: c })).slice(0, 4);
}

// ---------------------------------------------------------------------------
// PLAN (vista previa): qué se va a hacer con cada artículo
// ---------------------------------------------------------------------------
export interface AltaFamily {
  tipo: 'alta';
  titulo: string;
  productType: string;
  etiquetas: string[];
  gramos: number;
  precio: number;
  costo: number;
  /** Distrinando: `barcode` cuando el SKU es un EAN (escaneado a mano). */
  variantes: { talle: string; sku: string; cantidad: number; barcode?: string }[];
  /** Distrinando: vendor del producto (Family por defecto). */
  vendor?: string;
  /** Distrinando: tabla de talle elegida, se guarda en custom.size_conversion. Un texto (Grupo Blanco) va tal cual. */
  tabla?: { nombre: string; json: unknown };
  /** Target: nombre de la opción ('Title' = producto sin talles, variante «Default Title»). Por defecto 'Talle'. */
  opcion?: string;
  /** Target: precio de lista y descuento de la factura, para mostrar el margen que deja (19-nov-2026, gax). */
  lista?: number;
  bonificacion?: number;
  /** Ullua (19-nov-2026): el precio de venta es una sugerencia (c/u sin IVA × 2) y se puede cambiar en la vista previa. */
  precioEditable?: boolean;
  /** Ullua: precio c/u sin IVA (para mostrar de dónde sale el precio y el costo). */
  precioBase?: number;
  /** Reef (26-nov-2026): de dónde sale el precio sugerido («PVP de la lista»). */
  origenPrecio?: string;
  /**
   * Family con el remito solo (21-dic-2026, gax): precio y costo tomados del mismo modelo en otro color. El remito no
   * dice el color: `base` es el nombre sin el color y hay que escribirlo (si el nombre queda igual a `base` o al del
   * otro color, no se crea). El costo se puede cambiar; NaN = no se pudo tomar y hay que escribirlo.
   */
  referencia?: { titulo: string; codigo: string; base: string };
  /**
   * Fotos del producto (4-dic-2026, gax: «que exija sí o sí agregar fotos»): direcciones temporales de Shopify
   * (api/foto-producto.js). Sin ninguna, el producto nuevo no se crea.
   */
  fotos?: string[];
  /** iD (10-dic-2026): otras sucursales donde el producto nuevo queda dado de alta en 0 (la de iD). */
  ceroEn?: string[];
}
export interface LineaReposicion { talle: string; inventoryItemId: string; actual: number | null; suma: number }
/**
 * iD (12-nov-2026, gax): lo que llegó y ya está vendido en iD (ventas sin preparar asignadas a la
 * sucursal de iD) se SEPARA para esas órdenes y no se suma a Martínez.
 */
export interface SepararId { talle: string; cantidad: number; ordenes: { nombre: string; cantidad: number; fo?: LineaFOId }[] }
/** La línea de la preparación de iD (para pasar la venta a Martínez). abierta: OPEN (en preparación no se puede mover). */
export interface LineaFOId { id: string; lineaId: string; abierta: boolean }
/**
 * Qué hacer con lo que llegó y ya está vendido en iD: separarlo (por defecto), cargarlo igual
 * (ya se separó antes) o cargarlo y pasar la venta a Martínez (12-nov-2026, gax: la orden espera
 * otro artículo que todavía no llegó, así que no se prepara desde iD).
 */
export type ModoVenta = 'separar' | 'igual' | 'pasar';
/** Un artículo que una orden espera de iD (preparación abierta o en curso). */
export interface LineaOrdenId { lineaId: string; titulo: string; talle: string; cantidad: number }
/**
 * Lo pedido a iD que no entró y ya no va a entrar (17-nov-2026, gax): las ventas de iD que lo esperan hay que
 * solucionarlas con atención al cliente. `talle` = talle de iD (vacío si no se sabe).
 */
export interface NoEntroCarga {
  codigo: string; descripcion: string; talle: string; unidades: number; nota: string;
  producto?: string; talleShopify?: string;
  ordenes: { nombre: string; cantidad: number; talle?: string; motivo?: string }[];
  aviso?: string;
}
/** Unidades de esta entrega que se lleva una orden de iD: separadas, pasadas a Martínez o ya retiradas («-1»). */
export interface CubiertaOrden {
  orden: string; lineaId: string; cantidad: number; como: 'separar' | 'pasar' | 'retirado';
  /** Código y talle como vienen en el remito («A16405C US 3.5»), para encontrarlo al separar (10-dic-2026). */
  remito?: string;
}
/** Una venta de iD que pasa a prepararse desde Martínez después de sumar el stock. */
export interface MoverVenta { talle: string; orden: string; cantidad: number; foId: string; lineaId: string; /** Para dejar iD como estaba (gax, 12-nov-2026). */ inventoryItemId?: string }
export interface ReposicionFamily {
  tipo: 'reposicion'; productoId: string; titulo: string; lineas: LineaReposicion[]; etiquetar: boolean; ajuste?: AjustePrecio;
  /** iD: vendido en iD que llegó en esta entrega. Con `separarAplicado` ya está descontado de `lineas`. */
  separar?: SepararId[]; separarAplicado?: boolean;
  /** iD, modo «pasar»: ventas que se mueven de iD a Martínez después de sumar el stock. */
  mover?: MoverVenta[];
  /**
   * Distrinando (13-nov-2026, gax): talles que no existen en el producto y se crean con su stock,
   * el precio de la curva y el costo de la factura. `sku` = SKU del proveedor.
   */
  crear?: { talle: string; sku: string; suma: number; /** SKU escaneado a mano (va en vez del del proveedor). */ skuShopify?: string; barcode?: string }[];
  /**
   * Distrinando (13-nov-2026, gax: «que yo pueda escanear uno nuevo»): SKU nuevo de talles que ya existen.
   * Se cambia después de sumar el stock; si es un EAN, también el código de barras.
   */
  cambiarSku?: { id: string; talle: string; antes: string; sku: string; barcode?: string }[];
  /**
   * Distrinando (13-nov-2026, gax: «el SKU manténelo, pero el talle que está en Shopify hoy lo convertís al talle que
   * yo te voy a escribir»): talles que se renombran ANTES de tocar precio y stock. Misma variante: SKU, stock, precio y
   * costo no cambian. `talle` es el nombre de hoy y `sku` el que tiene (se revisan en vivo antes de renombrar).
   */
  renombrar?: { id: string; talle: string; nuevo: string; sku: string }[];
  /** Etiquetas que se agregan. Distrinando: código, tabla de talle elegida, SKU del proveedor de los talles nuevos. iD: la tabla de talle elegida (Converse sin etiqueta, 17-nov-2026). */
  etiquetas?: string[];
  /** Distrinando: etiquetas de tabla que se reemplazan por la elegida. */
  quitarEtiquetas?: string[];
  /** iD (13-nov-2026): el proveedor factura packs de estas unidades; `lineas` y el costo ya van por unidad. */
  pack?: number;
  /** iD (10-dic-2026): sucursales donde los talles nuevos (`crear`) quedan dados de alta en 0 (la de iD). */
  ceroEn?: string[];
}
/**
 * iD (12-nov-2026): antes de sumar el stock en Martínez, el costo nuevo de la factura y, si el
 * margen no llega al 50%, el precio nuevo de TODA la curva (ver cargaId.ts).
 */
export interface AjustePrecio {
  costoNuevo: number;
  /** Precio común de la curva; null si los talles tienen precios distintos. */
  precioActual: number | null;
  precios: number[];
  /** Margen con el precio actual y el costo nuevo (null si no se puede calcular). */
  margen: number | null;
  /** El margen llega al 50%: verde, el precio no se toca. */
  ok: boolean;
  /** Básico: precio impuesto (sugerido del proveedor); la alerta se muestra pero no obliga. */
  basico: boolean;
  /** Precio que propone la app (la fórmula de iD). */
  sugerido: number;
  /** Clásico de iD con precio protegido (gax, 3-dic-2026): la carga nunca cambia su precio. */
  protegido?: boolean;
  /** Todas las variantes del producto (el precio va a la curva entera). */
  variantes: { id: string; talle: string }[];
  /** Variantes a las que se les pone el costo nuevo (las que llegan y las que están en 0 en Martínez). */
  costos: { id: string; talle: string; actual: number | null }[];
  /** Talles que llegan y ya tenían stock en Martínez: promedio ponderado (gax, 12-nov-2026). */
  ponderados: { id: string; talle: string; stock: number; suma: number; actual: number; costo: number }[];
  /** Variantes con stock en Martínez que conservan su costo (no llegan, o su costo es desconocido). */
  conservan: { talle: string; stock: number; costo: number | null; motivo?: string }[];
  /** Precio elegido por la usuaria (si hace falta cambiarlo). */
  precio?: number;
  /**
   * Target (19-nov-2026, gax): 'x2' = el precio llega si es al menos `sugerido` = lista × 2, subida al 50% de margen si no llega.
   * Marketplaces (18-dic-2026, gax): 'auto' = la carga ya decidió el precio (`precio`, solo para subirlo) y el costo; no se elige nada.
   */
  regla?: 'x2' | 'auto';
  /** Target: la lista × 2 sola, para mostrar si el mínimo se subió al 50%. */
  listaX2?: number;
  /** Con regla 'x2': cómo se llama la regla en pantalla (Grupo Blanco: «lista × 1,90»). Sin esto, «lista × 2». */
  reglaTexto?: string;
}
/** Distrinando: la tabla de talle del modelo (se elige en la vista previa y va a las etiquetas). */
export interface TablaItem {
  /** '' = ninguna. */
  elegida: string;
  opciones: { clave: string; etiqueta: string; bloqueo?: string }[];
  /** La que tiene hoy el producto en las etiquetas (null = ninguna con nombre). */
  actual: string | null;
  /** Hay talles que solo se pueden ubicar con la tabla. */
  hace: boolean;
  /** Avisos de la tabla (el producto no tiene, o su etiqueta no coincide con sus talles). */
  avisos: string[];
  /** La única tabla que coincide con los talles escritos a mano (viene elegida). */
  recomendada?: string;
}
/** El precio da 50% o más de margen con este costo (en centavos, como precioExistente). */
export const llegaAl50 = (precio: number, costo: number) => precio > 0 && costo > 0 && Math.round(costo * 100) * 242 <= Math.round(precio * 100) * 100;
/**
 * Precio que se va a escribir en toda la curva: null = no se cambia; NaN = falta un precio válido
 * (ese artículo no se carga). Margen menor al 50% o talles con precios distintos obligan a poner uno;
 * los básicos tienen precio impuesto: la alerta se muestra pero no obliga.
 */
export function precioAEscribir(a: AjustePrecio, elegido?: number): number | null {
  if (a.regla === 'auto') return a.precio ?? null;
  // Clásico protegido (gax, 3-dic-2026): nunca baja; si está debajo del sugerido (lista × 1,87) sube solo al sugerido.
  if (a.protegido) return a.sugerido > 0 && (a.precioActual === null || a.precioActual < a.sugerido) ? a.sugerido : null;
  const p = elegido ?? a.precio;
  if (p === undefined || p === a.precioActual) {
    if (a.precioActual === null) return NaN;
    return a.ok || a.basico ? null : NaN;
  }
  if (!Number.isInteger(p) || p <= 0) return NaN;
  // 3-dic-2026 (gax): si el precio actual ya llega al margen, nunca se baja.
  if (bajaConMargen(a, p)) return NaN;
  if (a.regla === 'x2' ? p < a.sugerido : !a.basico && !llegaAl50(p, a.costoNuevo)) return NaN;
  return p;
}
/**
 * 3-dic-2026, gax: un empleado bajó precios de Converse (157002C 168.000 → 159.500, A15206C 168.000 → 94.900)
 * tocando el precio que proponía la carga, aunque el precio actual ya llegaba al margen. Con el precio actual
 * en el margen (50%, o lista × 2 en Target) la app no propone ni acepta un precio MÁS BAJO. Subirlo se puede.
 */
export function bajaConMargen(a: AjustePrecio, p: number): boolean {
  return a.ok && a.precioActual !== null && p < a.precioActual;
}
/** El botón «usar …» solo aparece si el sugerido no baja el precio actual. */
export function sugeridoBaja(a: AjustePrecio): boolean {
  return a.precioActual !== null && a.sugerido < a.precioActual;
}
/** «84.900», «$84900» o «84900» → 84900. Lo que no es un número entero queda NaN. */
export function leerPrecio(s: string): number | undefined {
  const t = s.replace(/[$\s.]/g, '').replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export interface OpcionCarga {
  clave: string; etiqueta: string; accion: AltaFamily | ReposicionFamily | null; bloqueo?: string; avisos: string[];
  /** Marketplaces (18-dic-2026): lo que la carga cambia de precio y costo (informativo, no es un aviso). */
  cambios?: string[];
  separar?: SepararId[]; separarAplicado?: boolean; modoVenta?: ModoVenta;
  /** Unidades vendidas en iD que se pueden pasar a Martínez (preparación abierta, no en curso). */
  movibles?: number;
  /** Qué orden de iD se lleva cada unidad que llegó (para decir cuáles ya pueden salir). */
  cubiertas?: CubiertaOrden[];
  /**
   * Target (20-nov-2026, gax): un producto por color. Cada parte se crea o se suma por separado, con una sola marca
   * «una sola vez» para el código. `accion` es la primera parte. `tituloBase` = título sin el color (editable).
   */
  partes?: { color: string; accion: AltaFamily | ReposicionFamily }[];
  tituloBase?: string;
  /** Target por colores: los productos que ya tenían ese código al armar la carga (no cuentan como «apareció otro»). */
  conocidos?: string[];
}
export interface ItemCarga {
  codigo: string;
  descripcion: string;
  unidades: number;
  firma: string;
  /** listo: hay una sola cosa para hacer · elegir: la usuaria elige · bloqueado / cargado: no se hace nada. */
  estado: 'listo' | 'elegir' | 'bloqueado' | 'cargado';
  motivo: string;
  /** La primera es la elegida por defecto (en «elegir», «No cargar»). */
  opciones: OpcionCarga[];
  carga?: CargaFamily;
  /**
   * iD (12-nov-2026, gax: «que se coloque automáticamente pero que yo pueda escribir»): lo que llega por talle,
   * editable antes de confirmar. `original` es lo del remito (menos las marcas «-1»).
   */
  talles?: {
    talle: string; cantidad: number; original: number;
    /** Distrinando: talle de Shopify donde entra ('' = no se sabe), si se escribió a mano y si se crea. */
    destino?: string; destinoManual?: boolean; nuevo?: boolean;
    /** Distrinando: SKU que tiene hoy ese talle en Shopify ('' = sin SKU); si se crea, el que va a llevar. */
    sku?: string;
    /** Distrinando: el SKU se escribió (o escaneó) a mano. */
    skuManual?: boolean;
    /** Distrinando: el talle que tiene hoy en Shopify esa variante, que se renombra a `destino`. */
    renombra?: string;
    /**
     * iD (19-nov-2026, gax: «editar el talle… que muestre qué talles tienen en Shopify hoy»): los talles que tiene hoy
     * el producto en Shopify, para elegir en cuál entra. `destino` es el elegido (o el automático si existe).
     */
    enShopify?: string[];
    /** iD: por qué el talle automático no sirve (no existe en Shopify, no está en la tabla…). */
    problema?: string;
    /** Ya se cargó antes de liberar la marca (5-dic-2026): bloqueado, la cantidad no se edita. */
    yaCargado?: TalleBloqueado;
  }[];
  /** Distrinando: tabla de talle del modelo. */
  tabla?: TablaItem;
  /**
   * Target (20-nov-2026, gax: «esta gorra va a estar en blanco, en negro, en verde»): colores escritos a mano, cada uno
   * un producto aparte. `producto` = el que ya está en Shopify con ese color (SKU código-COLOR); si no, `nuevo`.
   */
  colores?: { color: string; cantidad: number; sku: string; producto?: string; nuevo: boolean }[];
  /** Target: se pueden escribir colores. Los colores de los productos de ese código que ya están en Shopify. */
  coloresPosibles?: string[];
  /** Target: el nombre del producto sin el color (para mostrarlo aunque los colores todavía no cierren). */
  tituloBase?: string;
  /**
   * iD (13-nov-2026, gax: «la factura dice por 6, es porque son 6 bandas»): el proveedor factura el pack entero y la
   * tienda vende por unidad. Las cantidades de `talles` ya están en unidades.
   */
  pack?: PackCarga;
}
/** iD: cuántas unidades trae cada pack de un artículo y de dónde salió el dato. */
export interface PackCarga {
  /** Unidades por pack (1 = no viene en pack). */
  unidades: number;
  /** De dónde salió: la factura, el nombre en Shopify o lo escrito a mano. */
  fuente: string;
  manual?: boolean;
  /** Precio de lista del pack en la factura, su bonificación y el costo por unidad que resulta. */
  lista?: number; bonificacion?: number; costo?: number;
  /** No se sabe cuántas unidades trae (los datos no coinciden): hay que escribirlo. */
  error?: string;
}
export interface PlanCarga {
  entregaId: string; locationId: string; posId: string | null; items: ItemCarga[]; avisos: string[]; /** Para los mensajes (iD carga en Martínez). */ sucursal?: string;
  /** Distrinando: artículos que se sacaron de la carga porque no llegaron (no se cargan; entran en el mail). */
  quitados?: string[];
  /** iD: todo lo que esperan de iD las órdenes que se llevan algo de esta entrega. */
  ordenesId?: Record<string, LineaOrdenId[]>;
  /** iD: la sucursal del proveedor (para que pasar una venta a Martínez no libere stock ahí). */
  idLocationId?: string;
  /** iD: lo pedido en las notas de esta entrega que no entró, con las ventas que lo esperan. */
  noEntraron?: NoEntroCarga[];
}

const NO_CARGAR: OpcionCarga = { clave: 'no', etiqueta: 'No cargar este artículo', accion: null, avisos: [] };
const fechaAr = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };

export function textoCarga(c: CargaFamily): string {
  const cuando = fechaAr(c.fecha);
  const que = c.detalle?.titulo ? ` en «${c.detalle.titulo}»` : '';
  if (c.estado === 'cargada') return `✔ Cargado en Shopify el ${cuando}${que}${c.detalle?.unidades ? ` (${c.detalle.unidades} u.)` : ''}.`;
  if (c.estado === 'parcial') return `⚠️ Cargado en parte el ${cuando}${que}: ${c.detalle?.mensaje || 'revisá en Shopify'}.`;
  if (c.estado === 'dudosa') return `❓ No sé si se cargó (${cuando})${que}: ${c.detalle?.mensaje || 'revisá en Shopify'}.`;
  return `⏳ Se empezó a cargar el ${cuando}${que} y no terminó: revisá en Shopify.`;
}

/** Las marcas de una entrega, por código (en la base se guardan como «entregaId|código»). */
export function cargasDeEntrega(cargas: Record<string, CargaFamily>, entregaId: string): Record<string, CargaFamily> {
  const pre = `${entregaId}|`;
  return Object.fromEntries(Object.entries(cargas).filter(([k]) => k.startsWith(pre)).map(([k, v]) => [k.slice(pre.length), v]));
}

/**
 * Cuánto de la entrega ya está en Shopify (pedido de gax, 11-nov-2026: las
 * cargadas van abajo, las pendientes arriba en amarillo). «completa» = todos sus
 * artículos con la marca «cargada»; dudosa, parcial o sin terminar sigue pendiente.
 */
export function estadoShopifyEntrega(codigos: string[], cargas: Record<string, CargaFamily>): { cargados: number; total: number; completa: boolean } {
  const unicos = [...new Set(codigos)];
  const cargados = unicos.filter((c) => cargas[c]?.estado === 'cargada').length;
  return { cargados, total: unicos.length, completa: unicos.length > 0 && cargados === unicos.length };
}

function opcionAlta(r: RenglonFamily): OpcionCarga {
  const { articulo, tipo } = partesFamily(r.descripcion, r.codigo);
  const titulo = tituloFamily(r.descripcion, r.codigo);
  const avisos: string[] = [];
  const base = { clave: 'alta', etiqueta: `Crear producto nuevo «${titulo}»`, avisos };
  if (!r.talles.length) return { ...base, accion: null, bloqueo: 'La planilla no trae talles: no sé qué variantes crear. Cargalo a mano.' };
  if (!r.descripcion.trim()) return { ...base, accion: null, bloqueo: 'No hay planilla (se cargó solo el remito): no sé el nombre ni los precios. Escribilos en «✏️ Ver o corregir» de la planilla o subí la planilla, y armá la carga de nuevo.' };
  if (!(r.precioPublico > 0)) return { ...base, accion: null, bloqueo: 'Falta el precio público en la planilla (es el precio de venta).' };
  if (!(r.precioMayor > 0)) return { ...base, accion: null, bloqueo: 'Falta el precio por mayor en la planilla (de ahí sale el costo).' };
  const variantes = r.talles.map((t) => ({ talle: talleAlta(t.talle), sku: `${r.codigo}.${talleAlta(t.talle)}`, cantidad: t.cantidad }));
  const repetidos = variantes.filter((v, i) => variantes.findIndex((x) => x.talle === v.talle) !== i).map((v) => v.talle);
  if (repetidos.length) return { ...base, accion: null, bloqueo: `El talle ${[...new Set(repetidos)].join(', ')} está dos veces en la planilla.` };
  if (!tipo) avisos.push(`No conozco el tipo «${articulo}»: revisá el título antes de crear.`);
  if (Math.abs(r.precioMayor * 2 - r.precioPublico) > 1) {
    avisos.push(`El por mayor (${fmt(r.precioMayor)}) no es la mitad del público (${fmt(r.precioPublico)}): el costo sale igual del por mayor − 15%.`);
  }
  return {
    ...base,
    accion: {
      tipo: 'alta', titulo, productType: tipo?.productType ?? capital(articulo), etiquetas: [r.codigo, ...(tipo?.etiquetas ?? ROPA)],
      gramos: tipo?.gramos ?? 400, precio: r.precioPublico, costo: costoFamily(r.precioMayor), variantes,
    },
  };
}

/** Palabras de color al final de un título de Family («Fired Adams Negro», «Skate Short Verde Militar»). */
const COLORES_TITULO = new Set(['NEGRO', 'NEGRA', 'BLANCO', 'BLANCA', 'GRIS', 'VERDE', 'AZUL', 'ROJO', 'ROJA', 'BEIGE', 'MARRON', 'ROSA', 'CELESTE',
  'AMARILLO', 'NARANJA', 'VIOLETA', 'LILA', 'FUCSIA', 'BORDO', 'CREMA', 'HUESO', 'NATURAL', 'ARENA', 'TOSTADO', 'MOSTAZA', 'OLIVA', 'CHOCOLATE',
  'MILITAR', 'PINO', 'OSCURO', 'OSCURA', 'CLARO', 'CLARA', 'MELANGE', 'MULTI', 'TOTAL', 'MARINO', 'ARBOLEDA', 'TIZA', 'CAMEL', 'KHAKI', 'CAQUI', 'TOPO', 'PETROLEO', 'VISON']);
/** El título sin las palabras de color del final (si todas son de color, queda igual). */
export function sinColorFinal(titulo: string): string {
  const ps = String(titulo ?? '').trim().split(/\s+/);
  let i = ps.length;
  while (i > 1 && COLORES_TITULO.has(norm(ps[i - 1]))) i--;
  return i === ps.length || i < 2 ? ps.join(' ') : ps.slice(0, i).join(' ');
}
/** Un mismo número en todas las variantes que lo tienen (null = ninguna o distintos). */
const unico = (xs: (number | null | undefined)[]): number | null => {
  const v = xs.filter((x): x is number => typeof x === 'number' && x > 0);
  return v.length && new Set(v.map((x) => Math.round(x * 100))).size === 1 ? v[0] : null;
};

/**
 * Family con el remito solo (21-dic-2026, gax: «este producto no tiene precio, porque me pasó solo el remito, pero hay
 * una remera Fired Adams ya cargada… que tome el precio»): se crea con el precio y el costo que tiene hoy el mismo
 * modelo en otro color. Si ese está en promo (precio tachado), se toma el precio normal y el costo hay que escribirlo
 * (en las promos también se baja el costo). El color se escribe en el nombre.
 */
function opcionHermano(r: RenglonFamily, p: ProductoCarga | undefined, codigoOtro: string): OpcionCarga | null {
  if (!p) return null;
  const avisos: string[] = [];
  const base = sinColorFinal(p.titulo);
  const etiqueta = `Crear producto nuevo con el precio y el costo de «${p.titulo}» (${codigoOtro})`;
  const tachado = unico(p.variantes.map((v) => (v.tachado && v.precio && v.tachado > v.precio ? v.tachado : null)));
  const enPromo = p.variantes.some((v) => v.tachado && v.precio && v.tachado > v.precio);
  const precio = enPromo ? tachado : unico(p.variantes.map((v) => v.precio));
  if (!precio) return { clave: `hermano:${p.id}`, etiqueta, accion: null, avisos, bloqueo: `sus talles tienen precios distintos o no tienen precio: no sé cuál tomar. Escribí el precio en «✏️ Ver o corregir» de la planilla.` };
  let costo = enPromo ? NaN : unico(p.variantes.map((v) => v.costo)) ?? NaN;
  if (enPromo) avisos.push(`«${p.titulo}» está en promo: tomo el precio normal (${fmt(precio)}), y el costo lo tenés que escribir (en las promos también se baja el costo).`);
  else if (Number.isNaN(costo)) avisos.push(`Los talles de «${p.titulo}» tienen costos distintos o no tienen costo: escribí el costo.`);
  if (Number.isFinite(costo) && costo >= precio) { avisos.push(`El costo de «${p.titulo}» (${fmt(costo)}) no es menor que el precio: escribí el costo.`); costo = NaN; }
  const { tipo } = partesFamily(p.titulo);
  const variantes = r.talles.map((t) => ({ talle: talleAlta(t.talle), sku: `${r.codigo}.${talleAlta(t.talle)}`, cantidad: t.cantidad }));
  const repetidos = variantes.filter((v, i) => variantes.findIndex((x) => x.talle === v.talle) !== i).map((v) => v.talle);
  if (repetidos.length) return { clave: `hermano:${p.id}`, etiqueta, accion: null, avisos, bloqueo: `el talle ${[...new Set(repetidos)].join(', ')} está dos veces en el remito.` };
  return {
    clave: `hermano:${p.id}`, etiqueta, avisos,
    accion: {
      tipo: 'alta', titulo: base, productType: tipo?.productType ?? p.tipoProducto ?? 'Indumentaria', etiquetas: [r.codigo, ...(tipo?.etiquetas ?? ROPA)],
      gramos: tipo?.gramos ?? 400, precio, costo, variantes, precioEditable: true, origenPrecio: `el de «${p.titulo}»`,
      referencia: { titulo: p.titulo, codigo: codigoOtro, base },
    },
  };
}

/** Falta escribir el color (Family con el remito solo): el nombre quedó igual al de referencia o al del otro color. */
export function faltaColor(a: AltaFamily, titulo?: string): boolean {
  if (!a.referencia) return false;
  const t = norm(String(titulo ?? a.titulo).replace(/\s+/g, ' ').trim());
  return !t || t === norm(a.referencia.base) || t === norm(a.referencia.titulo);
}
/** El costo que se va a usar: el escrito en la vista previa o el tomado; NaN = falta. */
export function costoAlta(a: AltaFamily, escrito?: number): number {
  if (a.referencia && escrito !== undefined && Number.isFinite(escrito) && escrito > 0) return Math.round(escrito * 100) / 100;
  return a.costo;
}

/** La única variante cuyo SKU es justo el código (sin guiones ni signos: 5126-A80M = 5126'a80m); null si no hay una sola. */
export function varianteDelCodigo(variantes: VarianteCarga[], codigo: string): VarianteCarga | null {
  // La O y el 0 cuentan igual (la foto lee «58008OXL» por 580080XL).
  const clave = (x: unknown) => String(x ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0');
  const c = clave(codigo);
  const vs = c ? variantes.filter((v) => clave(v.sku) === c) : [];
  return vs.length === 1 ? vs[0] : null;
}

function opcionReposicion(r: RenglonFamily, p: ProductoCarga | undefined, _fila: FilaFamily | undefined, porNombre: string | null, m: Marketplace = FAMILY): OpcionCarga {
  if (!p) return { clave: 'falta', etiqueta: 'Producto que no pude leer', accion: null, bloqueo: 'No pude leer ese producto en Shopify.', avisos: [] };
  const avisos: string[] = [];
  const base = { clave: `repo:${p.id}`, etiqueta: `Sumar el stock en «${p.titulo}»${porNombre ? ` (${porNombre})` : ''}`, avisos };
  const lineas: LineaReposicion[] = [];
  const faltan: string[] = [], dobles: string[] = [], sinControl: string[] = [];
  // Ullua (18-dic-2026, gax: «la remera sí existe»): el remito trae la unidad suelta con el talle pegado al código
  // (5126-A80M) y sin talles; si una sola variante tiene justo ese código como SKU (5126'a80m), es ese talle.
  const delSku = !r.talles.length && p.variantes.length > 1 && m.talleDelSku ? varianteDelCodigo(p.variantes, r.codigo) : null;
  if (delSku) avisos.push(`El papel no trae el talle, pero el código ${r.codigo} es el SKU del talle ${delSku.talle} (${delSku.sku}): se suma ahí.`);
  const pares = r.talles.length ? r.talles : p.variantes.length === 1 ? [{ talle: p.variantes[0].talle, cantidad: r.cantidad }]
    : delSku ? [{ talle: delSku.talle, cantidad: r.cantidad }] : null;
  if (!pares) return { ...base, accion: null, bloqueo: m.sinTalles ?? 'La planilla no trae talles y el producto tiene varios: cargalo a mano.' };
  for (const t of pares) {
    const vs = r.talles.length || delSku ? p.variantes.filter((v) => talleFamily(v.talle) === talleFamily(t.talle)) : p.variantes;
    if (!vs.length) { faltan.push(t.talle); continue; }
    if (vs.length > 1) { dobles.push(t.talle); continue; }
    if (!vs[0].seguimiento || !vs[0].inventoryItemId) { sinControl.push(t.talle); continue; }
    lineas.push({ talle: vs[0].talle, inventoryItemId: vs[0].inventoryItemId, actual: vs[0].disponible, suma: t.cantidad });
  }
  if (faltan.length) return { ...base, accion: null, bloqueo: `En «${p.titulo}» no existe el talle ${faltan.join(', ')}: crealo en Shopify y armá la carga de nuevo.` };
  if (dobles.length) return { ...base, accion: null, bloqueo: `«${p.titulo}» tiene dos variantes del talle ${dobles.join(', ')}: cargalo a mano.` };
  if (sinControl.length) return { ...base, accion: null, bloqueo: `En «${p.titulo}» el talle ${sinControl.join(', ')} no lleva control de stock: cargalo a mano.` };
  for (const l of lineas) if (l.actual === null) avisos.push(`Talle ${l.talle}: no está dado de alta en ${m.sucursal}; se da de alta con ${l.suma}.`);
  if (p.estado !== 'ACTIVE') avisos.push(`El producto está ${p.estado === 'DRAFT' ? 'en borrador' : 'archivado'} en Shopify: se le suma igual el stock.`);
  const cambios: string[] = [];
  const ajuste = ajusteMarketplace(r, p, m, avisos, cambios);
  const etiquetar = !!porNombre && !etiquetaEsDelCodigo(p.etiquetas, r.codigo);
  if (etiquetar) avisos.push(`Se le agrega la etiqueta ${r.codigo} para reconocerlo en las próximas entregas.`);
  return { ...base, ...(cambios.length ? { cambios } : {}), accion: { tipo: 'reposicion', productoId: p.id, titulo: p.titulo, lineas, etiquetar, ...(ajuste ? { ajuste } : {}) } };
}

const cent = (x: number) => Math.round(x * 100);
/**
 * Marketplaces (18-dic-2026, gax: «tiene que actualizarlo la app, no a mano… al ser marketplace tiene que cambiar el
 * costo todo entero»): al sumar el stock, el costo del papel va a TODOS los talles del producto (sin promediar) y el
 * precio de venta que da el papel (Family público, Ullua c/u × 2, Reef PVP, Servant lista) va a los talles que están
 * más baratos. Nunca se baja un precio: se avisa. Un talle con stock en Martínez conserva su costo (está protegido).
 * Devuelve null si no hay nada para cambiar. Los avisos dicen qué cambia.
 */
function ajusteMarketplace(r: RenglonFamily, p: ProductoCarga, m: Marketplace, avisos: string[], cambios: string[]): AjustePrecio | null {
  const costoNuevo = m.costoEsperado?.(r) ?? null;
  const sugerido = m.precioEsperado?.(r) ?? null;
  const vs = p.variantes;
  const precios = vs.map((v) => v.precio).filter((x): x is number => typeof x === 'number' && x > 0);
  const unicos = [...new Set(precios.map(cent))];
  const precioActual = unicos.length === 1 && precios.length === vs.length ? precios[0] : null;
  const costos: AjustePrecio['costos'] = [], conservan: AjustePrecio['conservan'] = [];
  if (costoNuevo !== null && costoNuevo > 0) {
    for (const v of vs) {
      // undefined = no se leyó (no se toca); null = no tiene costo cargado (se pone).
      if (v.costo === undefined || (v.costo !== null && cent(v.costo) === cent(costoNuevo))) continue;
      if ((v.martinez ?? 0) > 0) { conservan.push({ talle: v.talle, stock: v.martinez!, costo: v.costo ?? null, motivo: 'tiene stock en Martínez' }); continue; }
      costos.push({ id: v.id, talle: v.talle, actual: v.costo ?? null });
    }
  }
  // Un talle sin precio leído no se toca; precio 0 sí se sube.
  const baratos = sugerido !== null && sugerido > 0 ? vs.filter((v) => typeof v.precio === 'number' && cent(v.precio) < cent(sugerido)) : [];
  const caros = sugerido !== null && sugerido > 0 ? vs.filter((v) => typeof v.precio === 'number' && cent(v.precio) > cent(sugerido)) : [];
  const nombre = m.nombre;
  if (baratos.length) {
    const antes = [...new Set(baratos.map((v) => (v.precio! > 0 ? fmt(v.precio!) : 'sin precio')))].join(' / ');
    const todos = baratos.length === vs.length;
    cambios.push(`Precio: ${nombre} da ${fmt(sugerido!)} y en Shopify está a ${antes}: se sube a ${fmt(sugerido!)}${todos ? ' en toda la curva' : ` en ${baratos.map((v) => v.talle).join(', ')}`}.`);
  }
  if (caros.length) {
    const hoy = [...new Set(caros.map((v) => fmt(v.precio!)))].join(' / ');
    avisos.push(`Precio: ${nombre} da ${fmt(sugerido!)} y en Shopify está a ${hoy}${caros.length === vs.length ? '' : ` (${caros.map((v) => v.talle).join(', ')})`}: no se baja.`);
  }
  if (costos.length) {
    const antes = [...new Set(costos.map((c) => (c.actual === null ? 'sin costo' : fmt(c.actual))))].join(' / ');
    cambios.push(`Costo: ${antes} → ${fmt(costoNuevo!)} en ${costos.length === vs.length ? 'todos los talles' : costos.map((c) => c.talle).join(', ')}.`);
  }
  if (conservan.length) avisos.push(`Talle ${conservan.map((c) => c.talle).join(', ')}: tiene stock en Martínez, así que su costo no se cambia (está protegido). Cambialo a mano si corresponde.`);
  if (!baratos.length && !costos.length) return null;
  return {
    costoNuevo: costoNuevo ?? 0, precioActual, precios: [...new Set(precios)], margen: null, ok: true, basico: false,
    sugerido: sugerido ?? 0, variantes: baratos.map((v) => ({ id: v.id, talle: v.talle })), costos, ponderados: [], conservan,
    ...(baratos.length ? { precio: sugerido! } : {}), regla: 'auto',
  };
}

/**
 * Un marketplace que deja su mercadería en una sucursal propia (Family; Ullua desde el 19-nov-2026, en ullua.ts):
 * cómo se reconocen sus productos, en qué sucursal se suma el stock y cómo se crea un producto nuevo.
 */
export interface Marketplace extends BuscadorShopify {
  id: 'family' | 'ullua' | 'reef' | 'servant';
  /** Para los mensajes. */
  nombre: string;
  sucursal: string;
  /** Búsqueda de Shopify de todos sus productos, para encontrar por nombre los que no tienen el código (null = no se busca). */
  consultaNombre: string | null;
  alta: (r: RenglonFamily) => OpcionCarga;
  /** El costo que tiene que tener en Shopify un artículo de la entrega: la carga lo pone en todos los talles. */
  costoEsperado?: (r: RenglonFamily) => number | null;
  /** El precio de venta que da el papel: la carga sube a ese precio los talles más baratos (nunca baja). */
  precioEsperado?: (r: RenglonFamily) => number | null;
  /** Ullua: sin talles en el papel, el talle sale de la variante cuyo SKU es el código (5126-A80M → talle M). */
  talleDelSku?: boolean;
  /** Servant: qué decir cuando el artículo no tiene talles y el producto tiene varios. */
  sinTalles?: string;
}
export const FAMILY: Marketplace = {
  id: 'family', nombre: 'Family', sucursal: SUCURSAL_FAMILY, consultaNombre: `vendor:${VENDOR_FAMILY}`,
  ...BUSCADOR_FAMILY, alta: opcionAlta,
  costoEsperado: (r) => (r.precioMayor > 0 ? costoFamily(r.precioMayor) : null),
  precioEsperado: (r) => (r.precioPublico > 0 ? Math.round(r.precioPublico) : null),
};

/**
 * Arma la vista previa de la carga de una entrega. No escribe nada.
 * `cargas` son las marcas guardadas (de todas las entregas), leídas recién de la base.
 */
export function planCargaFamily(r: ResultadoFamily, estado: EstadoCarga, cargas: Record<string, CargaFamily>, m: Marketplace = FAMILY,
  cantidades: Record<string, Record<string, number>> = {}): PlanCarga {
  const e = r.entrega;
  const avisos: string[] = [];
  if (!estado.posId) avisos.push('No encontré el canal «Point of Sale»: los nuevos se crean activos, pero sin publicar en ningún canal.');
  const items = e.renglones.map((ren0): ItemCarga => {
    const fila = r.filas.find((f) => f.codigo === ren0.codigo);
    // La firma «una sola vez» es la del remito/planilla, no lo escrito a mano.
    const firma = firmaCarga(e.fecha, ren0);
    const escritas = cantidades[ren0.codigo];
    const ren = conCantidadesEscritas(ren0, escritas);
    const talles = tallesEditables(ren0, escritas);
    const base = { codigo: ren.codigo, descripcion: ren.descripcion, unidades: ren.cantidad, firma };
    const bloqueado = (motivo: string): ItemCarga => ({ ...base, estado: 'bloqueado', motivo, opciones: [] });
    const carga = cargas[`${e.id}|${ren.codigo}`];
    if (carga) return { ...base, estado: 'cargado', motivo: textoCarga(carga), opciones: [], carga };
    const otra = Object.entries(cargas).find(([k, c]) => !k.startsWith(`${e.id}|`) && c.firma === firma);
    if (otra) return bloqueado(`Esta misma mercadería (mismo día, código y talles) ya se cargó desde otra entrega (${textoCarga(otra[1])}). Si de verdad es otra entrega, cargala a mano.`);
    if (!(ren0.cantidad > 0)) return bloqueado('No tiene cantidades.');
    // Todo en 0 a mano: no se carga, pero el casillero sigue para corregirlo.
    if (!(ren.cantidad > 0)) return { ...bloqueado('Escribiste 0 en todo: no se carga. Si no llegó, usá «Sacar de la carga (no llegó)».'), talles };
    if (fila?.sumaMal) return bloqueado('Los talles no suman el TOTAL de la planilla: corregí la planilla primero.');
    if (!codigoBuscable(ren.codigo)) return bloqueado('El código tiene caracteres que no puedo buscar en Shopify: cargalo a mano.');

    const ids = estado.porCodigo[ren.codigo] ?? [];
    if (ids.length) {
      const opciones = ids.map((id) => opcionReposicion(ren, estado.productos[id], fila, null, m));
      if (ids.length === 1) return opciones[0].bloqueo ? bloqueado(opciones[0].bloqueo) : { ...base, estado: 'listo', motivo: '', opciones, talles };
      return { ...base, estado: 'elegir', motivo: `El código está en ${ids.length} productos de Shopify: elegí en cuál sumar el stock.`, opciones: [NO_CARGAR, ...opciones], talles };
    }
    const hermanos = m.id === 'family' && !ren.descripcion.trim() ? estado.hermanos?.[ren.codigo] ?? [] : [];
    if (hermanos.length && ren.talles.length) {
      const ops = hermanos.map((h) => opcionHermano(ren, estado.productos[h.id], h.codigo)).filter((o): o is OpcionCarga => !!o);
      const sirven = ops.filter((o) => !o.bloqueo);
      // Varios colores con el mismo precio y costo: da lo mismo de cuál se toma.
      const valores = new Set(sirven.map((o) => (o.accion?.tipo === 'alta' ? `${o.accion.precio}|${o.accion.costo}` : '')));
      if (sirven.length > 1 && valores.size === 1) ops.splice(0, ops.length, sirven[0]);
      if (sirven.length >= 1 && ops.length === 1) {
        return { ...base, estado: 'listo', motivo: 'No hay planilla: el precio y el costo salen del mismo modelo en otro color. Escribí el color en el nombre (el remito no lo dice).', opciones: ops, talles };
      }
      if (sirven.length) {
        return { ...base, estado: 'elegir', motivo: `No hay planilla y este código es nuevo. Hay ${ops.length} colores del mismo modelo con precios distintos: elegí de cuál tomar el precio y el costo.`, opciones: [NO_CARGAR, ...ops], talles };
      }
      if (ops.length) return bloqueado(ops.map((o) => `${o.etiqueta}: ${o.bloqueo}`).join(' · '));
    }
    const alta = m.alta(ren);
    const parecidos = m.consultaNombre ? candidatosPorNombre(ren.descripcion, estado.familia).slice(0, 4) : [];
    if (parecidos.length) {
      return {
        ...base, estado: 'elegir',
        motivo: `No hay ningún producto con este código, pero ${parecidos.length === 1 ? 'hay uno parecido' : `hay ${parecidos.length} parecidos`} (puede ser el mismo, cargado sin SKU). Elegí si es ese o si se crea nuevo.`,
        opciones: [NO_CARGAR, ...parecidos.map((c) => opcionReposicion(ren, estado.productos[c.id], fila, c.motivo, m)), alta], talles,
      };
    }
    return alta.bloqueo ? bloqueado(alta.bloqueo) : { ...base, estado: 'listo', motivo: '', opciones: [alta], talles };
  });
  return { entregaId: e.id, locationId: estado.locationId, posId: estado.posId, items, avisos, sucursal: m.sucursal };
}

/** Sin talles en el papel: el casillero de la carga va como «u.» (como en el mail de lo que no llegó). */
export const SIN_TALLE = 'u.';

/**
 * Marketplaces (14-dic-2026, gax: «si no se carga lo mismo que dice el remito, quiere decir que entró menos
 * mercadería»): lo escrito a mano en la carga reemplaza lo del remito/planilla. Los talles en 0 no se cargan.
 */
export function conCantidadesEscritas(ren: RenglonFamily, escritas?: Record<string, number>): RenglonFamily {
  if (!escritas) return ren;
  if (!ren.talles.length) {
    const n = escritas[SIN_TALLE];
    return n === undefined ? ren : { ...ren, cantidad: n };
  }
  const talles = ren.talles.map((t) => ({ ...t, cantidad: escritas[t.talle] ?? t.cantidad })).filter((t) => t.cantidad > 0);
  return { ...ren, talles, cantidad: talles.reduce((s, t) => s + t.cantidad, 0) };
}

/** Casilleros de la carga: por talle (o «u.» sin talles), con lo del remito/planilla como `original`. */
function tallesEditables(ren: RenglonFamily, escritas?: Record<string, number>): NonNullable<ItemCarga['talles']> {
  const pares = ren.talles.length ? ren.talles : [{ talle: SIN_TALLE, cantidad: ren.cantidad }];
  return pares.map((t) => ({ talle: t.talle, original: t.cantidad, cantidad: escritas?.[t.talle] ?? t.cantidad }));
}

/**
 * Elección de la usuaria por artículo: qué opción y, si se crea, con qué título y precio. `fotos`: las del producto
 * nuevo; `fotosColor`: Target por colores, las de cada color nuevo (por claveColorFoto).
 */
export type EleccionesCarga = Record<string, { clave: string; titulo?: string; precio?: number; costo?: number; fotos?: FotoProducto[]; fotosColor?: Record<string, FotoProducto[]> }>;

const urlsFotos = (xs?: FotoProducto[]) => (xs ?? []).map((f) => f.url).filter(Boolean);

/**
 * Qué productos nuevos del artículo todavía no tienen foto, con la opción elegida (4-dic-2026). `null` = el producto
 * (un solo producto nuevo); un texto = ese color (Target). Vacío = no falta ninguna (o no se crea nada).
 */
export function fotosFaltantes(it: ItemCarga, eleccion?: EleccionesCarga[string]): (string | null)[] {
  const op = it.opciones.find((o) => o.clave === (eleccion?.clave ?? it.opciones[0]?.clave));
  if (!op?.accion || op.bloqueo) return [];
  if (op.partes?.length) {
    return op.partes.filter((pt) => pt.accion.tipo === 'alta' && !urlsFotos(eleccion?.fotosColor?.[claveColorFoto(pt.color)]).length).map((pt) => pt.color);
  }
  return op.accion.tipo === 'alta' && !urlsFotos(eleccion?.fotos).length ? [null] : [];
}

/** Lo que se va a hacer, con las elecciones aplicadas (solo opciones sin bloqueo). */
export function accionesElegidas(plan: PlanCarga, elecciones: EleccionesCarga): { codigo: string; firma: string; accion: AltaFamily | ReposicionFamily; color?: string }[] {
  const out: { codigo: string; firma: string; accion: AltaFamily | ReposicionFamily; color?: string }[] = [];
  for (const it of plan.items) {
    if (it.estado !== 'listo' && it.estado !== 'elegir') continue;
    const clave = elecciones[it.codigo]?.clave ?? it.opciones[0]?.clave;
    const op = it.opciones.find((o) => o.clave === clave);
    if (!op?.accion || op.bloqueo) continue;
    if (op.partes?.length) {
      // Target, un producto por color: todas las partes juntas (si una no puede, no se carga ninguna).
      const base = (elecciones[it.codigo]?.titulo ?? op.tituloBase ?? '').replace(/\s+/g, ' ').trim();
      const partes: typeof out = [];
      for (const pt of op.partes) {
        let a = pt.accion;
        if (a.tipo === 'alta') {
          // Sin foto ese color nuevo no se crea, y como van juntos, no se carga ninguno.
          const fotos = urlsFotos(elecciones[it.codigo]?.fotosColor?.[claveColorFoto(pt.color)]);
          if (!fotos.length) { partes.length = 0; break; }
          a = { ...a, titulo: base ? `${base} ${pt.color}` : a.titulo, fotos };
        }
        else if (a.ajuste) {
          const precio = precioAEscribir(a.ajuste);
          if (Number.isNaN(precio)) { partes.length = 0; break; }
          a = { ...a, ajuste: { ...a.ajuste, precio: precio ?? undefined } };
        }
        partes.push({ codigo: it.codigo, firma: it.firma, accion: a, color: pt.color });
      }
      if (partes.length === op.partes.length) out.push(...partes);
      continue;
    }
    let accion = op.accion;
    if (accion.tipo === 'reposicion' && accion.ajuste) {
      // iD: sin un precio que llegue al 50% (salvo los básicos) ese artículo no se carga.
      const precio = precioAEscribir(accion.ajuste, elecciones[it.codigo]?.precio);
      if (Number.isNaN(precio)) continue;
      accion = { ...accion, ajuste: { ...accion.ajuste, precio: precio ?? undefined } };
    }
    if (accion.tipo === 'alta') {
      const titulo = (elecciones[it.codigo]?.titulo ?? accion.titulo).replace(/\s+/g, ' ').trim();
      // Ullua: el precio escrito en la vista previa (entero y mayor a cero) reemplaza al sugerido.
      const precio = elecciones[it.codigo]?.precio;
      const elegido = accion.precioEditable && precio !== undefined && Number.isFinite(precio) && precio > 0 ? Math.round(precio) : accion.precio;
      // Sin foto, un producto nuevo no se crea (4-dic-2026, gax).
      const fotos = urlsFotos(elecciones[it.codigo]?.fotos);
      if (!fotos.length) continue;
      // Family con el remito solo: sin el color en el nombre o sin costo, no se crea.
      if (faltaColor(accion, titulo)) continue;
      const costo = costoAlta(accion, elecciones[it.codigo]?.costo);
      if (!(costo > 0) || costo >= elegido) continue;
      accion = { ...accion, titulo: titulo || accion.titulo, precio: elegido, costo, fotos };
    }
    out.push({ codigo: it.codigo, firma: it.firma, accion });
  }
  return out;
}

// ---------------------------------------------------------------------------
// EJECUCIÓN (después de la confirmación)
// ---------------------------------------------------------------------------
const CREAR = `mutation CrearFamily($input: ProductSetInput!) {
  productSet(input: $input, synchronous: true) { product { id title } userErrors { field message } }
}`;
const PUBLICAR = `mutation PublicarFamily($id: ID!, $input: [PublicationInput!]!) {
  publishablePublish(id: $id, input: $input) { userErrors { field message } }
}`;
const SUMAR = `mutation SumarFamily($input: InventorySetQuantitiesInput!, $key: String!) {
  inventorySetQuantities(input: $input) @idempotent(key: $key) { inventoryAdjustmentGroup { createdAt } userErrors { code field message } }
}`;
const ACTIVAR = `mutation ActivarFamily($inventoryItemId: ID!, $locationId: ID!, $available: Int, $key: String!) {
  inventoryActivate(inventoryItemId: $inventoryItemId, locationId: $locationId, available: $available) @idempotent(key: $key) { inventoryLevel { id } userErrors { field message } }
}`;
// iD (12-nov-2026, gax: «si está en cero, que quede en cero»): el disponible de iD de lo que se pasa a Martínez.
const DISPONIBLE_ID = `query DisponibleId($ids: [ID!]!, $loc: ID!) {
  nodes(ids: $ids) { ... on InventoryItem { id inventoryLevel(locationId: $loc) { quantities(names: ["available"]) { name quantity } } } }
}`;
// iD (12-nov-2026, gax): pasa a Martínez la venta que estaba asignada a iD (la orden espera otro artículo).
// Necesita el permiso write_merchant_managed_fulfillment_orders en la app de Shopify.
const PASAR_VENTA = `mutation PasarVentaId($id: ID!, $loc: ID!, $items: [FulfillmentOrderLineItemInput!]) {
  fulfillmentOrderMove(id: $id, newLocationId: $loc, fulfillmentOrderLineItems: $items) { movedFulfillmentOrder { id status } userErrors { field message } }
}`;
const ETIQUETAR = `mutation EtiquetarFamily($id: ID!, $tags: [String!]!) {
  tagsAdd(id: $id, tags: $tags) { node { id } userErrors { message } }
}`;
// Distrinando (13-nov-2026): la tabla elegida reemplaza a la anterior («SIN IDENTIFICAR», «REEBOK 2»…).
const QUITAR_ETIQUETAS = `mutation QuitarTabla($id: ID!, $tags: [String!]!) {
  tagsRemove(id: $id, tags: $tags) { node { id } userErrors { message } }
}`;
const TABLA_JSON = `mutation GuardarTablaCarga($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { metafields { key } userErrors { field message } }
}`;
// Distrinando: talles que faltan en un producto que ya existe. Se relee el producto antes.
const LEER_TALLES = `query TallesCarga($id: ID!) { product(id: $id) { id options { name values } variants(first: 100) { nodes { id title sku } } } }`;
// Distrinando (13-nov-2026, gax): talle corrido → el talle correcto, en la misma variante (SKU y stock no cambian).
const RENOMBRAR_TALLES = `mutation RenombrarTallesCarga($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
  productVariantsBulkUpdate(productId: $productId, variants: $variants) { productVariants { id title } userErrors { field message } }
}`;
const CREAR_TALLES = `mutation CrearTallesCarga($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
  productVariantsBulkCreate(productId: $productId, variants: $variants) { productVariants { id title } userErrors { field message } }
}`;
const CAMBIAR_SKU = `mutation CambiarSkuCarga($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
  productVariantsBulkUpdate(productId: $productId, variants: $variants) { productVariants { id } userErrors { field message } }
}`;
const Q_SKU_LIBRE = `query SkuLibre($q: String!) { productVariants(first: 5, query: $q) { nodes { sku } } }`;
const ORDENAR_TALLES = `mutation OrdenarTallesCarga($productId: ID!, $options: [OptionReorderInput!]!) {
  productOptionsReorder(productId: $productId, options: $options) { userErrors { field message } }
}`;

export interface DepsCarga {
  gql: Gql;
  /** Pone la marca «en curso» (solo si no existe). ok:false = ya estaba cargado o cargándose. */
  reservar: (codigo: string, firma: string, detalle: CargaFamily['detalle']) => Promise<{ ok: boolean; existente?: CargaFamily | null }>;
  terminar: (codigo: string, estado: 'cargada' | 'parcial' | 'dudosa', detalle: CargaFamily['detalle']) => Promise<void>;
  liberar: (codigo: string) => Promise<void>;
  /** Clave de idempotencia nueva para cada escritura de stock. */
  clave: () => string;
  onProgreso?: (hechos: number, total: number) => void;
  /** iD: precio y costo antes de sumar el stock. Si falla, el stock no se suma. */
  antes?: (codigo: string, accion: ReposicionFamily) => Promise<{ estado: 'ok'; mensaje: string } | { estado: 'error' | 'dudosa'; mensaje: string }>;
  /** Ullua: cómo se reconocen sus productos (para revisar antes de crear). Family por defecto. */
  buscador?: BuscadorShopify;
}
/** Un talle que Shopify confirmó: antes null = se dio de alta en la sucursal; nuevo = talle (o producto) creado. */
export interface TalleSumado { talle: string; antes: number | null; suma: number; nuevo?: boolean }
/** Venta de iD que quedó en Martínez. */
export interface VentaPasada { talle: string; cantidad: number; orden: string }
/**
 * Lo que quedó hecho, para mostrarlo ordenado (16-nov-2026, gax: «que se vean las unidades que realmente se
 * cargaron y se pasaron de sucursal»). Solo lo que Shopify confirmó; lo demás va en `notas`.
 */
export interface DetalleResultado {
  titulo?: string;
  sumados: TalleSumado[];
  precio?: { antes: number | null; nuevo: number };
  costos: string[];
  pasadas: VentaPasada[];
  notas: string[];
}
export interface ResultadoCarga { codigo: string; estado: 'cargada' | 'parcial' | 'dudosa' | 'error' | 'saltado'; mensaje: string; productoId?: string; detalle?: DetalleResultado; /** Llegó de menos (lo escrito contra el remito). */ faltan?: FaltaCarga }
/** talles: lo mandado a Shopify por talle, sin lo que Shopify rechazó (para el registro de cargas). */
type Paso = { estado: 'cargada' | 'parcial' | 'dudosa' | 'error'; mensaje: string; productoId?: string; titulo?: string; unidades?: number; talles?: { talle: string; cantidad: number }[]; sumados?: TalleSumado[]; extra?: string };

const errores = (ue: { message?: string }[]) => ue.map((x) => x.message).filter(Boolean).join('; ') || 'error de Shopify';
const NO_SE_SABE = 'la respuesta de Shopify no llegó completa. Revisá en Shopify antes de volver a intentar';
/**
 * Fallas en las que Shopify seguro NO ejecutó la escritura: la app la rechazó antes de mandarla
 * (sesión, origen, operación no permitida) o Shopify la rechazó sin ejecutarla (consulta inválida,
 * límite de velocidad, permiso). Cualquier otra (corte, timeout, 502) queda «dudosa».
 */
export function noSeEjecuto(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? '');
  return /Error de conexión con Shopify \((400|401|403|405|413|415)\)/.test(m)
    || /^Shopify error: .*(THROTTLED|ACCESS_DENIED|undefinedField|argumentNotAccepted|missingRequiredArguments|variableMismatch|doesn't exist on type|Parse error)/s.test(m);
}
const motivo = (e: unknown) => (e instanceof Error ? e.message : 'error').slice(0, 200);

async function crearAlta(codigo: string, a: AltaFamily, plan: PlanCarga, deps: DepsCarga, permitidos?: ReadonlySet<string>): Promise<Paso> {
  if (!a.fotos?.length) return { estado: 'error', mensaje: `«${a.titulo}» no tiene foto: un producto nuevo no se crea sin foto. Agregale una y cargalo de nuevo.` };
  // Revisión fresca: si mientras tanto alguien lo creó con este código, no se duplica. Target por colores: los
  // productos de los otros colores (los que ya estaban y los recién creados) sí pueden estar.
  try {
    const ya = await productosDelCodigo([codigo], deps.gql, deps.buscador);
    const otros = (ya[codigo] ?? []).filter((id) => !permitidos?.has(id));
    if (otros.length) return { estado: 'error', mensaje: `Mientras tanto apareció en Shopify un producto con este código: no se creó «${a.titulo}». Armá la carga de nuevo.` };
    // El SKU de ese color tiene que estar libre.
    const sku = a.variantes.length === 1 ? a.variantes[0].sku : '';
    if (permitidos && sku) {
      const d = (await deps.gql(Q_SKU_LIBRE, { q: `sku:'${sku.replace(/'/g, '')}'` })) as { productVariants?: { nodes?: { sku?: string | null }[] } } | null;
      if ((d?.productVariants?.nodes ?? []).some((n) => String(n.sku ?? '').toUpperCase() === sku.toUpperCase())) return { estado: 'error', mensaje: `Ya hay en Shopify un producto con el SKU ${sku}: no se creó «${a.titulo}». Armá la carga de nuevo.` };
    }
  } catch (e) {
    return { estado: 'error', mensaje: `No pude revisar Shopify antes de crear (${motivo(e)}): no se creó nada.` };
  }
  const input = {
    title: a.titulo,
    vendor: a.vendor ?? VENDOR_FAMILY,
    status: 'ACTIVE',
    productType: a.productType,
    tags: conPendienteDeFotos(a.etiquetas),
    productOptions: [{ name: a.opcion ?? 'Talle', values: a.variantes.map((v) => ({ name: v.talle })) }],
    variants: a.variantes.map((v) => ({
      optionValues: [{ optionName: a.opcion ?? 'Talle', name: v.talle }],
      price: String(a.precio),
      inventoryItem: { ...(v.sku ? { sku: v.sku } : {}), cost: String(a.costo), tracked: true, measurement: { weight: { value: a.gramos, unit: 'GRAMS' } } },
      ...(v.barcode ? { barcode: v.barcode } : {}),
      inventoryQuantities: [{ locationId: plan.locationId, name: 'available', quantity: v.cantidad }, ...(a.ceroEn ?? []).filter((l) => l !== plan.locationId).map((locationId) => ({ locationId, name: 'available', quantity: 0 }))],
    })),
    files: archivosDeFotos(a.fotos, a.titulo),
  };
  const unidades = a.variantes.reduce((s, v) => s + v.cantidad, 0);
  const verT = (t: string) => (t === 'Default Title' ? 'TU' : t);
  const talles = a.variantes.map((v) => ({ talle: verT(v.talle), cantidad: v.cantidad }));
  let data: { productSet?: { product?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
  try { data = (await deps.gql(CREAR, { input })) as typeof data; }
  catch (e) {
    if (noSeEjecuto(e)) return { estado: 'error', mensaje: `Shopify no creó «${a.titulo}» (${motivo(e)}).` };
    return { estado: 'dudosa', mensaje: `No sé si se creó «${a.titulo}»: ${NO_SE_SABE}.`, titulo: a.titulo, talles };
  }
  const ue = data?.productSet?.userErrors;
  if (!Array.isArray(ue)) return { estado: 'dudosa', mensaje: `No sé si se creó «${a.titulo}»: ${NO_SE_SABE}.`, titulo: a.titulo, talles };
  if (ue.length) return { estado: 'error', mensaje: `Shopify no creó «${a.titulo}»: ${errores(ue)}.` };
  const pid = data?.productSet?.product?.id;
  if (!pid) return { estado: 'dudosa', mensaje: `No sé si se creó «${a.titulo}»: ${NO_SE_SABE}.`, titulo: a.titulo, talles };
  let publicado = '';
  if (plan.posId) {
    try {
      const p = (await deps.gql(PUBLICAR, { id: pid, input: [{ publicationId: plan.posId }] })) as { publishablePublish?: { userErrors?: { message?: string }[] } } | null;
      const pe = p?.publishablePublish?.userErrors;
      if (!Array.isArray(pe) || pe.length) publicado = ' No pude publicarlo en Point of Sale: publicalo a mano.';
    } catch { publicado = ' No pude publicarlo en Point of Sale: publicalo a mano.'; }
  }
  let tabla = '';
  if (a.tabla) {
    try {
      const m = (await deps.gql(TABLA_JSON, { metafields: [{ ownerId: pid, namespace: 'custom', key: 'size_conversion', type: 'json', value: typeof a.tabla.json === 'string' ? a.tabla.json : JSON.stringify(a.tabla.json) }] })) as
        { metafieldsSet?: { userErrors?: { message?: string }[] } } | null;
      const me = m?.metafieldsSet?.userErrors;
      if (!Array.isArray(me) || me.length) tabla = ` No pude guardar la tabla ${a.tabla.nombre} en «Size Conversion»: completala a mano (no lo vuelvas a crear).`;
    } catch { tabla = ` No pude guardar la tabla ${a.tabla.nombre} en «Size Conversion»: completala a mano (no lo vuelvas a crear).`; }
  }
  return { estado: 'cargada', productoId: pid, titulo: a.titulo, unidades, talles, sumados: a.variantes.map((v) => ({ talle: verT(v.talle), antes: null, suma: v.cantidad, nuevo: true })), extra: `${publicado}${tabla}`.trim(), mensaje: `Creado «${a.titulo}» con ${unidades} u. en ${plan.sucursal ?? SUCURSAL_FAMILY} (${a.variantes.map((v) => `${verT(v.talle)}:${v.cantidad}`).join(' ')}) y ${a.fotos.length} foto(s).${publicado}${tabla}` };
}

async function sumarStock(codigo: string, rep: ReposicionFamily, plan: PlanCarga, deps: DepsCarga): Promise<Paso> {
  // iD: todo lo que llegó estaba vendido en iD; solo se cambiaron precio y costo (antes de este paso).
  if (!rep.lineas.length && !rep.crear?.length) return { estado: 'cargada', mensaje: 'No se sumó stock: todo lo que llegó está vendido en iD.', productoId: rep.productoId, titulo: rep.titulo, unidades: 0, talles: [], sumados: [], extra: 'No se sumó stock: todo lo que llegó está vendido en iD.' };
  // Distrinando: primero las etiquetas (código, tabla, SKU de los talles nuevos). Sin ellas no se crean talles.
  const etiquetas = await etiquetasDistrinando(rep, deps);
  const activas = rep.lineas.filter((l) => l.actual !== null);
  const sinAlta = rep.lineas.filter((l) => l.actual === null);
  const hechas: string[] = [];
  const sumados: TalleSumado[] = [];
  let unidades = 0;
  const talles = (ls: LineaReposicion[]) => ls.map((l) => ({ talle: l.talle, cantidad: l.suma }));
  if (activas.length) {
    const input = {
      name: 'available',
      reason: 'received',
      // Suma: lo que había + lo entregado. Si cambió desde la vista previa, Shopify rechaza todo el lote.
      quantities: activas.map((l) => ({ inventoryItemId: l.inventoryItemId, locationId: plan.locationId, quantity: l.actual! + l.suma, changeFromQuantity: l.actual })),
    };
    let data: { inventorySetQuantities?: { inventoryAdjustmentGroup?: unknown; userErrors?: { code?: string; message?: string }[] } } | null;
    try { data = (await deps.gql(SUMAR, { input, key: deps.clave() })) as typeof data; }
    catch (e) {
      if (noSeEjecuto(e)) return { estado: 'error', mensaje: `Shopify no sumó el stock en «${rep.titulo}» (${motivo(e)}). No se sumó nada.` };
      return { estado: 'dudosa', mensaje: `No sé si se sumó el stock en «${rep.titulo}»: ${NO_SE_SABE}.`, productoId: rep.productoId, titulo: rep.titulo, talles: talles(activas) };
    }
    const ue = data?.inventorySetQuantities?.userErrors;
    if (!Array.isArray(ue)) return { estado: 'dudosa', mensaje: `No sé si se sumó el stock en «${rep.titulo}»: ${NO_SE_SABE}.`, productoId: rep.productoId, titulo: rep.titulo, talles: talles(activas) };
    if (ue.length) {
      const cambio = ue.some((x) => /CHANGE_FROM_QUANTITY_STALE|COMPARE_QUANTITY_STALE/.test(String(x.code)));
      return { estado: 'error', mensaje: cambio
        ? `El stock de «${rep.titulo}» en ${plan.sucursal ?? SUCURSAL_FAMILY} cambió desde que armaste la carga (por ejemplo, una venta). No se sumó nada: armá la carga de nuevo.`
        : `Shopify no sumó el stock en «${rep.titulo}»: ${errores(ue)}. No se sumó nada.` };
    }
    // Sin inventoryAdjustmentGroup (Shopify, 18-nov-2026): se relee; solo vale si TODOS quedaron en lo que había + lo que llegó.
    if (!data?.inventorySetQuantities?.inventoryAdjustmentGroup
      && (await confirmarCantidades(activas.map((l) => ({ inventoryItemId: l.inventoryItemId, quantity: l.actual! + l.suma })), plan.locationId, deps.gql)).size !== activas.length) return { estado: 'dudosa', mensaje: `No sé si se sumó el stock en «${rep.titulo}»: ${NO_SE_SABE}.`, productoId: rep.productoId, titulo: rep.titulo, talles: talles(activas) };
    for (const l of activas) { hechas.push(`${l.talle} ${l.actual}→${l.actual! + l.suma}`); sumados.push({ talle: l.talle, antes: l.actual, suma: l.suma }); unidades += l.suma; }
  }
  const fallas: string[] = [], dudas: string[] = [], avisosCrear: string[] = [];
  const enviadas: LineaReposicion[] = [...activas];
  if (rep.crear?.length) {
    if (etiquetas.ok) {
      const c = await crearTalles(rep, plan, deps);
      hechas.push(...c.hechas); fallas.push(...c.fallas); dudas.push(...c.dudas); unidades += c.unidades; sumados.push(...c.sumados); avisosCrear.push(...c.avisos);
      enviadas.push(...c.enviadas);
    } else fallas.push(...rep.crear.map((x) => `${x.talle} (no se creó: sin las etiquetas del proveedor)`));
  }
  for (const l of sinAlta) {
    try {
      const d = (await deps.gql(ACTIVAR, { inventoryItemId: l.inventoryItemId, locationId: plan.locationId, available: l.suma, key: deps.clave() })) as
        { inventoryActivate?: { inventoryLevel?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
      const ue = d?.inventoryActivate?.userErrors;
      if (!Array.isArray(ue) || (!ue.length && !d?.inventoryActivate?.inventoryLevel?.id)) { dudas.push(l.talle); enviadas.push(l); }
      else if (ue.length && ue.some((x) => /already active/i.test(String(x.message)))) {
        // Ya estaba dado de alta (26-nov-2026, factura 0011-00140179: se dio de alta entre la vista previa y la carga).
        // Se suma sobre lo que tiene ahora; antes quedaba «parcial» y, al volver a cargar, se sumaba dos veces lo que sí entró.
        const r = await sumarYaActiva(l, plan.locationId, deps);
        if (r.estado === 'ok') { hechas.push(`${l.talle} ${r.antes}→${r.antes + l.suma}`); sumados.push({ talle: l.talle, antes: r.antes, suma: l.suma }); unidades += l.suma; enviadas.push(l); }
        else if (r.estado === 'duda') { dudas.push(l.talle); enviadas.push(l); }
        else fallas.push(`${l.talle} (${r.motivo})`);
      }
      else if (ue.length) fallas.push(`${l.talle} (${errores(ue)})`);
      else { hechas.push(`${l.talle} alta con ${l.suma}`); sumados.push({ talle: l.talle, antes: null, suma: l.suma }); unidades += l.suma; enviadas.push(l); }
    } catch (e) { if (noSeEjecuto(e)) fallas.push(`${l.talle} (${motivo(e)})`); else { dudas.push(l.talle); enviadas.push(l); } }
  }
  let etiqueta = etiquetas.mensaje + avisosCrear.map((a) => ` ${a}`).join('');
  if (rep.etiquetar && hechas.length) {
    try {
      const t = (await deps.gql(ETIQUETAR, { id: rep.productoId, tags: [codigo] })) as { tagsAdd?: { node?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
      if (!t?.tagsAdd?.node?.id || t.tagsAdd.userErrors?.length) etiqueta = ` No pude agregarle la etiqueta ${codigo}: agregala a mano.`;
    } catch { etiqueta = ` No pude agregarle la etiqueta ${codigo}: agregala a mano.`; }
  }
  // SKU escaneado a mano: solo si se sumó algo (si no, se arma la carga de nuevo con todo).
  if (rep.cambiarSku?.length && (hechas.length || dudas.length)) etiqueta += await cambiarSkus(rep, deps);
  const comun = { productoId: rep.productoId, titulo: rep.titulo, unidades, talles: talles(enviadas), sumados };
  if (!hechas.length && !dudas.length) return { estado: 'error', mensaje: `Shopify no dio de alta el stock en «${rep.titulo}»: ${fallas.join(', ')}. No se sumó nada.${etiqueta}` };
  const resumen = hechas.length ? `Sumado en «${rep.titulo}»: ${hechas.join(', ')}.` : '';
  if (dudas.length) {
    const extra = `No sé si se dio de alta el talle ${dudas.join(', ')}: ${NO_SE_SABE}.${fallas.length ? ` Falló: ${fallas.join(', ')}.` : ''}${etiqueta}`;
    return { ...comun, estado: 'dudosa', mensaje: `${resumen} ${extra}`.trim(), extra: extra.trim() };
  }
  if (fallas.length) {
    const extra = `No se pudo dar de alta: ${fallas.join(', ')}; cargalo a mano.${etiqueta}`;
    return { ...comun, estado: 'parcial', mensaje: `${resumen} ${extra}`.trim(), extra: extra.trim() };
  }
  return { ...comun, estado: 'cargada', mensaje: `${resumen}${etiqueta}`, extra: etiqueta.trim() };
}

/**
 * Talle que la vista previa vio sin alta en la sucursal pero que Shopify ya tiene dado de alta: lee lo que tiene
 * ahora y suma lo que llegó (changeFromQuantity = lo leído). No reintenta: si algo no se sabe, queda «dudosa».
 */
async function sumarYaActiva(l: LineaReposicion, loc: string, deps: DepsCarga): Promise<{ estado: 'ok'; antes: number } | { estado: 'duda' } | { estado: 'falla'; motivo: string }> {
  let antes: number;
  try {
    const d = (await deps.gql(DISPONIBLE_ID, { ids: [l.inventoryItemId], loc })) as { nodes?: ({ inventoryLevel?: { quantities?: { name: string; quantity: number }[] } | null } | null)[] } | null;
    const q = d?.nodes?.[0]?.inventoryLevel?.quantities?.find((x) => x.name === 'available')?.quantity;
    if (!Number.isFinite(Number(q)) || q === null || q === undefined) return { estado: 'falla', motivo: 'ya estaba dado de alta y no pude leer su stock; cargalo a mano' };
    antes = Number(q);
  } catch { return { estado: 'falla', motivo: 'ya estaba dado de alta y no pude leer su stock; cargalo a mano' }; }
  const input = { name: 'available', reason: 'received', quantities: [{ inventoryItemId: l.inventoryItemId, locationId: loc, quantity: antes + l.suma, changeFromQuantity: antes }] };
  let data: { inventorySetQuantities?: { inventoryAdjustmentGroup?: unknown; userErrors?: { code?: string; message?: string }[] } } | null;
  try { data = (await deps.gql(SUMAR, { input, key: deps.clave() })) as typeof data; }
  catch (e) { return noSeEjecuto(e) ? { estado: 'falla', motivo: motivo(e) } : { estado: 'duda' }; }
  const ue = data?.inventorySetQuantities?.userErrors;
  if (!Array.isArray(ue)) return { estado: 'duda' };
  if (ue.length) return { estado: 'falla', motivo: errores(ue) };
  if (!data?.inventorySetQuantities?.inventoryAdjustmentGroup
    && (await confirmarCantidades([{ inventoryItemId: l.inventoryItemId, quantity: antes + l.suma }], loc, deps.gql)).size !== 1) return { estado: 'duda' };
  return { estado: 'ok', antes };
}

/** Distrinando: el SKU nuevo de los talles que ya existían (y el código de barras si es un EAN). Devuelve el texto para el mensaje. */
async function cambiarSkus(rep: ReposicionFamily, deps: DepsCarga): Promise<string> {
  const xs = rep.cambiarSku ?? [];
  const lista = xs.map((x) => `${x.talle} ${x.sku}`).join(', ');
  const variants = xs.map((x) => ({ id: x.id, inventoryItem: { sku: x.sku }, ...(x.barcode ? { barcode: x.barcode } : {}) }));
  try {
    const d = (await deps.gql(CAMBIAR_SKU, { productId: rep.productoId, variants })) as { productVariantsBulkUpdate?: { productVariants?: unknown[] | null; userErrors?: { message?: string }[] } } | null;
    const ue = d?.productVariantsBulkUpdate?.userErrors;
    if (!Array.isArray(ue)) return ` No sé si se cambió el SKU (${lista}): revisalo en Shopify.`;
    if (ue.length) return ` No se cambió el SKU (${lista}): ${errores(ue)}. Cambialo a mano.`;
    return ` SKU cambiado: ${xs.map((x) => `${x.talle} ${x.antes || 'sin SKU'} → ${x.sku}${x.barcode ? ' (también código de barras)' : ''}`).join(', ')}.`;
  } catch (e) {
    return noSeEjecuto(e) ? ` No se cambió el SKU (${lista}): ${motivo(e)}. Cambialo a mano.` : ` No sé si se cambió el SKU (${lista}): revisalo en Shopify.`;
  }
}

/**
 * Distrinando (13-nov-2026, gax): renombra los talles corridos, en la misma variante (SKU, stock, precio y costo no
 * cambian). Antes relee el producto: si algo cambió desde la vista previa, no toca nada. Por tandas: Shopify no deja
 * dos talles iguales, así que cada tanda solo usa nombres libres (el 46 → 44 espera a que el 44 pase a 43); un
 * intercambio (44 ↔ 43) pasa primero por un nombre provisorio. ok:false = no se sigue con precio ni stock.
 */
async function renombrarTalles(rep: ReposicionFamily, deps: DepsCarga): Promise<{ ok: boolean; mensaje: string }> {
  const rs = rep.renombrar ?? [];
  if (!rs.length) return { ok: true, mensaje: '' };
  const hechos = new Map<string, string>();
  const fallo = (m: string) => ({
    ok: false,
    mensaje: `${hechos.size ? `Ya renombré ${[...hechos.values()].join(', ')}. ` : ''}${m} No se cambió el precio ni se sumó stock en «${rep.titulo}»: revisá sus talles en Shopify y armá la carga de nuevo.`,
  });
  let opcion = '';
  let live: { id: string; title: string; sku: string | null }[] = [];
  try {
    const d = (await deps.gql(LEER_TALLES, { id: rep.productoId })) as { product?: { options?: { name: string }[]; variants?: { nodes?: { id: string; title: string; sku: string | null }[] } } | null } | null;
    const p = d?.product;
    if (!p?.options || p.options.length !== 1 || !Array.isArray(p.variants?.nodes)) return fallo('No pude releer el producto antes de renombrar los talles.');
    opcion = p.options[0].name;
    live = p.variants!.nodes!;
  } catch (e) { return fallo(`No pude releer el producto antes de renombrar los talles (${motivo(e)}).`); }
  if (live.length >= 100) return fallo('El producto tiene 100 talles o más: renombralos a mano.');
  const igual = (a: string, b: string) => { const A = a.trim().replace(',', '.'), B = b.trim().replace(',', '.'); return A.toUpperCase() === B.toUpperCase() || (/^\d+(\.\d+)?$/.test(A) && /^\d+(\.\d+)?$/.test(B) && Number(A) === Number(B)); };
  const mismoSku = (a: string | null, b: string) => (a ?? '').trim().toUpperCase() === b.trim().toUpperCase();
  for (const r of rs) {
    const v = live.find((x) => x.id === r.id);
    if (!v || !igual(v.title, r.talle) || !mismoSku(v.sku, r.sku)) return fallo(`El talle ${r.talle} (SKU ${r.sku || 'vacío'}) cambió desde que armaste la carga: no renombré nada.`);
  }
  const finales = live.map((x) => rs.find((r) => r.id === x.id)?.nuevo ?? x.title);
  const repetido = finales.find((n, i) => finales.findIndex((m) => igual(m, n)) !== i);
  if (repetido) return fallo(`Después de renombrar quedarían dos talles ${repetido}: no renombré nada.`);
  const nombre = new Map(live.map((x) => [x.id, x.title]));
  const libre = (n: string, id: string) => ![...nombre].some(([otro, t]) => otro !== id && igual(t, n));
  let pendientes = rs.slice();
  for (let vuelta = 0; pendientes.length; vuelta++) {
    if (vuelta > rs.length * 2 + 2) return fallo('No pude ordenar los cambios de talle.');
    let tanda = pendientes.filter((r) => libre(r.nuevo, r.id)).map((r) => ({ r, a: r.nuevo }));
    if (!tanda.length) {
      // Intercambio: uno pasa a un nombre provisorio y libera el suyo.
      const r = pendientes[0];
      let prov = `${nombre.get(r.id)} (cambiando)`;
      while (!libre(prov, r.id)) prov += '*';
      tanda = [{ r, a: prov }];
    }
    const texto = tanda.map(({ r, a }) => `${nombre.get(r.id)} → ${a}`).join(', ');
    const variants = tanda.map(({ r, a }) => ({ id: r.id, optionValues: [{ optionName: opcion, name: a }] }));
    let data: { productVariantsBulkUpdate?: { productVariants?: { id: string; title: string }[] | null; userErrors?: { message?: string }[] } } | null;
    try { data = (await deps.gql(RENOMBRAR_TALLES, { productId: rep.productoId, variants })) as typeof data; }
    catch (e) { return fallo(noSeEjecuto(e) ? `Shopify no renombró ${texto} (${motivo(e)}).` : `No sé si se renombró ${texto}: ${NO_SE_SABE}.`); }
    const ue = data?.productVariantsBulkUpdate?.userErrors;
    const vs = data?.productVariantsBulkUpdate?.productVariants;
    if (Array.isArray(ue) && ue.length) return fallo(`Shopify no renombró ${texto}: ${errores(ue)}.`);
    if (!Array.isArray(ue) || !Array.isArray(vs) || tanda.some(({ r, a }) => !vs.some((x) => x.id === r.id && igual(String(x.title ?? ''), a)))) {
      return fallo(`No sé si se renombró ${texto}: ${NO_SE_SABE}.`);
    }
    for (const { r, a } of tanda) { nombre.set(r.id, a); hechos.set(r.id, `${r.talle} → ${a}`); }
    pendientes = pendientes.filter((r) => !igual(nombre.get(r.id) ?? '', r.nuevo));
  }
  // Que queden en su lugar (43, 44, 45…). Si no se puede, igual quedaron renombrados.
  let orden = '';
  const valores = ordenarTalles([...nombre.values()]);
  if (valores) {
    try {
      const r = (await deps.gql(ORDENAR_TALLES, { productId: rep.productoId, options: [{ name: opcion, values: valores.map((name) => ({ name })) }] })) as { productOptionsReorder?: { userErrors?: unknown[] } } | null;
      if (!r?.productOptionsReorder || r.productOptionsReorder.userErrors?.length) orden = ' (no pude ordenar los talles)';
    } catch { orden = ' (no pude ordenar los talles)'; }
  }
  return { ok: true, mensaje: `Talles renombrados (mismo SKU y stock): ${[...hechos.values()].join(', ')}.${orden}` };
}

/** Distrinando: agrega las etiquetas (y saca las de otra tabla). ok:false = no se pudieron agregar. */
async function etiquetasDistrinando(rep: ReposicionFamily, deps: DepsCarga): Promise<{ ok: boolean; mensaje: string }> {
  if (!rep.etiquetas?.length) return { ok: true, mensaje: '' };
  try {
    const t = (await deps.gql(ETIQUETAR, { id: rep.productoId, tags: rep.etiquetas })) as { tagsAdd?: { node?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
    if (!t?.tagsAdd?.node?.id || t.tagsAdd.userErrors?.length) return { ok: false, mensaje: ` No pude agregarle las etiquetas ${rep.etiquetas.join(', ')}: agregalas a mano.` };
  } catch { return { ok: false, mensaje: ` No pude agregarle las etiquetas ${rep.etiquetas.join(', ')}: agregalas a mano.` }; }
  let mensaje = ` Etiquetas agregadas: ${rep.etiquetas.join(', ')}.`;
  if (rep.quitarEtiquetas?.length) {
    try {
      const q = (await deps.gql(QUITAR_ETIQUETAS, { id: rep.productoId, tags: rep.quitarEtiquetas })) as { tagsRemove?: { node?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
      if (!q?.tagsRemove?.node?.id || q.tagsRemove.userErrors?.length) mensaje += ` No pude sacarle ${rep.quitarEtiquetas.join(', ')}: sacala a mano.`;
      else mensaje += ` Saqué ${rep.quitarEtiquetas.join(', ')}.`;
    } catch { mensaje += ` No pude sacarle ${rep.quitarEtiquetas.join(', ')}: sacala a mano.`; }
  }
  return { ok: true, mensaje };
}

/**
 * Distrinando e iD (10-dic-2026): crea los talles que faltan, con su stock en la sucursal, el precio de la curva y el costo de
 * la factura. Antes relee el producto: si el talle o el SKU ya aparecieron, no se crea nada (se arma de nuevo).
 */
async function crearTalles(rep: ReposicionFamily, plan: PlanCarga, deps: DepsCarga): Promise<{ hechas: string[]; fallas: string[]; dudas: string[]; unidades: number; enviadas: LineaReposicion[]; sumados: TalleSumado[]; avisos: string[] }> {
  const crear = rep.crear ?? [];
  const out = { hechas: [] as string[], fallas: [] as string[], dudas: [] as string[], unidades: 0, enviadas: [] as LineaReposicion[], sumados: [] as TalleSumado[], avisos: [] as string[] };
  const todos = (m: string) => { out.fallas.push(...crear.map((x) => `${x.talle} (${m})`)); return out; };
  const precio = rep.ajuste ? rep.ajuste.precio ?? rep.ajuste.precioActual : null;
  if (!rep.ajuste || precio === null || !(precio > 0)) return todos('sin precio para el talle nuevo');
  let opcion = '', live: { title: string; sku: string | null }[] = [];
  try {
    const d = (await deps.gql(LEER_TALLES, { id: rep.productoId })) as { product?: { options?: { name: string }[]; variants?: { nodes?: { title: string; sku: string | null }[] } } | null } | null;
    const p = d?.product;
    if (!p?.options || p.options.length !== 1 || !p.variants?.nodes) return todos('no pude releer el producto: armá la carga de nuevo');
    opcion = p.options[0].name;
    live = p.variants.nodes;
  } catch (e) { return todos(`no pude releer el producto: ${motivo(e)}`); }
  if (live.length + crear.length > 100) return todos('el producto llegaría a más de 100 talles');
  const igual = (a: string, b: string) => { const A = a.trim().replace(',', '.'), B = b.trim().replace(',', '.'); return A.toUpperCase() === B.toUpperCase() || (/^\d+(\.\d+)?$/.test(A) && /^\d+(\.\d+)?$/.test(B) && Number(A) === Number(B)); };
  const ya = crear.filter((x) => live.some((v) => igual(v.title, x.talle) || (!!v.sku && [x.sku, x.skuShopify ?? x.sku].some((k) => v.sku!.trim().toUpperCase() === k.toUpperCase()))));
  if (ya.length) return todos(`ya existe ${ya.map((x) => x.talle).join(', ')} en Shopify: armá la carga de nuevo`);
  const variants = crear.map((x) => ({
    optionValues: [{ optionName: opcion, name: x.talle }],
    price: String(precio),
    // Grupo Blanco (16-dic-2026): el SKU se escanea a mano; sin escanear, el talle se crea sin SKU.
    inventoryItem: { ...((x.skuShopify ?? x.sku) ? { sku: x.skuShopify ?? x.sku } : {}), cost: rep.ajuste!.costoNuevo.toFixed(2), tracked: true },
    ...(x.barcode ? { barcode: x.barcode } : {}),
    inventoryQuantities: [{ locationId: plan.locationId, availableQuantity: x.suma }, ...(rep.ceroEn ?? []).filter((l) => l !== plan.locationId).map((locationId) => ({ locationId, availableQuantity: 0 }))],
  }));
  const lineas = crear.map((x) => ({ talle: x.talle, inventoryItemId: '', actual: null, suma: x.suma }));
  let data: { productVariantsBulkCreate?: { productVariants?: { id: string }[] | null; userErrors?: { message?: string }[] } } | null;
  try { data = (await deps.gql(CREAR_TALLES, { productId: rep.productoId, variants })) as typeof data; }
  catch (e) {
    if (noSeEjecuto(e)) return todos(motivo(e));
    out.dudas.push(...crear.map((x) => `${x.talle} (talle nuevo)`)); out.enviadas.push(...lineas); return out;
  }
  const ue = data?.productVariantsBulkCreate?.userErrors;
  const creadas = data?.productVariantsBulkCreate?.productVariants;
  if (!Array.isArray(ue)) { out.dudas.push(...crear.map((x) => `${x.talle} (talle nuevo)`)); out.enviadas.push(...lineas); return out; }
  if (ue.length) return todos(errores(ue));
  if (!Array.isArray(creadas) || creadas.length !== crear.length) { out.dudas.push(...crear.map((x) => `${x.talle} (talle nuevo)`)); out.enviadas.push(...lineas); return out; }
  for (const x of crear) { out.hechas.push(`${x.talle} nuevo con ${x.suma}`); out.sumados.push({ talle: x.talle, antes: null, suma: x.suma, nuevo: true }); out.unidades += x.suma; }
  out.enviadas.push(...lineas);
  // Que queden en su lugar (35, 36.5, 37…). Si no se puede, igual quedaron creados.
  const orden = ordenarTalles([...live.map((v) => v.title), ...crear.map((x) => x.talle)]);
  if (orden) {
    try {
      const r = (await deps.gql(ORDENAR_TALLES, { productId: rep.productoId, options: [{ name: opcion, values: orden.map((name) => ({ name })) }] })) as { productOptionsReorder?: { userErrors?: unknown[] } } | null;
      if (!r?.productOptionsReorder || r.productOptionsReorder.userErrors?.length) out.avisos.push('No pude ordenar los talles nuevos: quedan al final.');
    } catch { out.avisos.push('No pude ordenar los talles nuevos: quedan al final.'); }
  }
  return out;
}

const soloNota = (titulo: string, nota: string): DetalleResultado => ({ titulo, sumados: [], costos: [], pasadas: [], notas: [nota] });

/**
 * Carga en Shopify lo elegido, artículo por artículo. Cada uno se marca en la base
 * ANTES de escribir; si Shopify lo rechaza (no se escribió nada) se libera la marca;
 * si la respuesta no llega completa queda «dudosa» y no se reintenta sola.
 */
type Elegida = ReturnType<typeof accionesElegidas>[number];

/** Crea o suma una acción (sin la marca «una sola vez»). */
async function ejecutarAccion(codigo: string, accion: AltaFamily | ReposicionFamily, plan: PlanCarga, deps: DepsCarga, permitidos?: ReadonlySet<string>): Promise<{ paso: Paso; renombrado: string; precioOk: boolean }> {
  let paso: Paso;
  let renombrado = '';
  let precioOk = false;
  try {
    if (accion.tipo === 'alta') paso = await crearAlta(codigo, accion, plan, deps, permitidos);
    else {
      // Distrinando: primero los talles renombrados. Si no se pudo, no se toca precio ni stock.
      const renombre = await renombrarTalles(accion, deps);
      if (!renombre.ok) paso = { estado: 'error', mensaje: renombre.mensaje };
      else {
        const previo = deps.antes ? await deps.antes(codigo, accion) : null;
        if (previo && previo.estado !== 'ok') paso = { estado: previo.estado, mensaje: `${previo.mensaje} No se sumó el stock.`, productoId: accion.productoId, titulo: accion.titulo };
        else {
          precioOk = !!previo?.mensaje;
          paso = await sumarStock(codigo, accion, plan, deps);
          if (previo?.mensaje) paso = { ...paso, mensaje: `${previo.mensaje} ${paso.mensaje}`.trim() };
        }
        if (renombre.mensaje) { renombrado = renombre.mensaje; paso = { ...paso, mensaje: `${renombre.mensaje} ${paso.mensaje}`.trim() }; }
      }
    }
  }
  catch (e) { paso = { estado: 'dudosa', mensaje: `Algo falló a mitad de camino (${e instanceof Error ? e.message : 'error'}): revisá en Shopify.` }; }
  return { paso, renombrado, precioOk };
}

/** Lo que quedó hecho, para la tabla de resultados. */
function detalleDe(accion: AltaFamily | ReposicionFamily, paso: Paso, renombrado: string, precioOk: boolean): DetalleResultado {
  const hecho: DetalleResultado = { titulo: paso.titulo ?? accion.titulo, sumados: paso.sumados ?? [], costos: [], pasadas: [], notas: [] };
  if (renombrado) hecho.notas.push(renombrado);
  if (precioOk && accion.tipo === 'reposicion' && accion.ajuste) {
    const a = accion.ajuste;
    if (a.precio !== undefined && a.precio !== a.precioActual) hecho.precio = { antes: a.precioActual, nuevo: a.precio };
    if (a.costos.length) hecho.costos.push(`${fmt(a.costoNuevo)} en ${a.costos.map((c) => c.talle).join(', ')}`);
    for (const c of a.ponderados) hecho.costos.push(`${c.talle} ${fmt(c.costo)} (promedio)`);
  }
  if (paso.extra) hecho.notas.push(paso.extra);
  else if (paso.estado !== 'cargada') hecho.notas.push((renombrado ? paso.mensaje.replace(renombrado, '') : paso.mensaje).trim());
  if (accion.tipo === 'alta' && paso.estado !== 'error') { hecho.precio = { antes: null, nuevo: accion.precio }; hecho.costos.push(fmt(accion.costo)); }
  return hecho;
}

export async function ejecutarCargaFamily(plan: PlanCarga, elecciones: EleccionesCarga, deps: DepsCarga): Promise<ResultadoCarga[]> {
  const acciones = accionesElegidas(plan, elecciones);
  // Target por colores (20-nov-2026): las partes del mismo código van juntas, con una sola marca.
  const grupos: Elegida[][] = [];
  for (const x of acciones) {
    const g = grupos[grupos.length - 1];
    if (g && g[0].codigo === x.codigo && x.color !== undefined && g[0].color !== undefined) g.push(x); else grupos.push([x]);
  }
  const out: ResultadoCarga[] = [];
  const mover: { codigo: string; ventas: MoverVenta[] }[] = [];
  let hechos = 0;
  for (const grupo of grupos) {
    const { codigo, firma } = grupo[0];
    const colores = grupo.length > 1 || grupo[0].color !== undefined;
    const opColores = colores ? plan.items.find((it) => it.codigo === codigo)?.opciones.find((o) => o.partes?.length) : undefined;
    const baseGrupo = (elecciones[codigo]?.titulo ?? opColores?.tituloBase ?? '').replace(/\s+/g, ' ').trim();
    const tituloGrupo = colores ? `${baseGrupo || codigo} (${grupo.map((x) => x.color).join(', ')})` : grupo[0].accion.titulo;
    const tipoGrupo = grupo.some((x) => x.accion.tipo === 'alta') ? 'alta' : 'reposicion';
    const detalle = { accion: tipoGrupo, titulo: tituloGrupo, ...(!colores && grupo[0].accion.tipo === 'reposicion' ? { productoId: grupo[0].accion.productoId } : {}) } as CargaFamily['detalle'];
    let reserva: { ok: boolean; existente?: CargaFamily | null };
    try { reserva = await deps.reservar(codigo, firma, detalle); }
    catch (e) {
      const m = `No pude anotar la carga en la base (${e instanceof Error ? e.message : 'error'}): no se cargó nada.`;
      out.push({ codigo, estado: 'error', mensaje: m, detalle: soloNota(tituloGrupo, m) });
      hechos += grupo.length; deps.onProgreso?.(hechos, acciones.length); continue;
    }
    if (!reserva.ok) {
      const m = reserva.existente ? `No se cargó otra vez. ${textoCarga(reserva.existente)}` : 'Ya estaba cargado (o se está cargando en otra pantalla): no se cargó otra vez.';
      out.push({ codigo, estado: 'saltado', mensaje: m, detalle: soloNota(tituloGrupo, m) });
      hechos += grupo.length; deps.onProgreso?.(hechos, acciones.length);
      continue;
    }
    if (colores) {
      // Cada color es un producto: los que ya estaban (y los que se van creando) pueden aparecer al revisar el código.
      const permitidos = new Set<string>([...(opColores?.conocidos ?? []), ...grupo.flatMap((x) => (x.accion.tipo === 'reposicion' ? [x.accion.productoId] : []))]);
      const pasos: { x: Elegida; paso: Paso; hecho: DetalleResultado }[] = [];
      for (const x of grupo) {
        const { paso, renombrado, precioOk } = await ejecutarAccion(codigo, x.accion, plan, deps, permitidos);
        if (paso.productoId) permitidos.add(paso.productoId);
        pasos.push({ x, paso, hecho: detalleDe(x.accion, paso, renombrado, precioOk) });
        hechos++; deps.onProgreso?.(hechos, acciones.length);
      }
      const hechas = pasos.filter((p) => p.paso.estado !== 'error');
      let nota = '';
      if (!hechas.length) {
        try { await deps.liberar(codigo); } catch { nota = ' (No pude liberar la marca: liberala a mano después de revisar.)'; }
      } else {
        const estado: 'cargada' | 'parcial' | 'dudosa' = hechas.some((p) => p.paso.estado === 'dudosa') ? 'dudosa'
          : hechas.length < pasos.length || hechas.some((p) => p.paso.estado === 'parcial') ? 'parcial' : 'cargada';
        const mensaje = pasos.map((p) => `${p.x.color}: ${p.paso.mensaje}`).join(' ').slice(0, 600);
        const talles = hechas.map((p) => ({ talle: p.x.color ?? '', cantidad: p.paso.unidades ?? (p.paso.talles ?? []).reduce((s, t) => s + t.cantidad, 0) }));
        const falta = faltaDeItem(plan.items.find((it) => it.codigo === codigo));
        try { await deps.terminar(codigo, estado, { accion: tipoGrupo, titulo: tituloGrupo, unidades: talles.reduce((s, t) => s + t.cantidad, 0), mensaje, talles, controlada: true, ...(falta ? { faltan: falta } : {}) } as CargaFamily['detalle']); }
        catch { nota = ' (No pude anotar el resultado en la base: NO lo vuelvas a cargar.)'; }
        if (hechas.length < pasos.length) nota += ' Algún color no se cargó y la marca quedó puesta: cargá a mano los que faltan.';
      }
      for (const p of pasos) {
        if (nota) p.hecho.notas.push(nota.trim());
        const falta = hechas.length ? faltaDeItem(plan.items.find((it) => it.codigo === codigo)) : null;
        out.push({ codigo, estado: p.paso.estado, mensaje: `${p.x.color}: ${p.paso.mensaje}${nota}`, ...(p.paso.productoId ? { productoId: p.paso.productoId } : {}), detalle: p.hecho, ...(falta && p === pasos[0] ? { faltan: falta } : {}) });
      }
      continue;
    }
    const { accion } = grupo[0];
    const { paso, renombrado, precioOk } = await ejecutarAccion(codigo, accion, plan, deps);
    let mensaje = paso.mensaje;
    const falta = paso.estado === 'error' ? null : faltaDeItem(plan.items.find((it) => it.codigo === codigo));
    if (paso.estado === 'error') {
      // Shopify no escribió nada: se libera la marca para poder volver a armar la carga.
      try { await deps.liberar(codigo); } catch { mensaje += ' (No pude liberar la marca: liberala a mano después de revisar.)'; }
    } else {
      try { await deps.terminar(codigo, paso.estado, { accion: accion.tipo, productoId: paso.productoId, titulo: paso.titulo ?? accion.titulo, unidades: paso.unidades, mensaje: paso.mensaje.slice(0, 600), ...(paso.talles ? { talles: paso.talles } : {}), controlada: true, ...(falta ? { faltan: falta } : {}) }); }
      catch { mensaje += ' (No pude anotar el resultado en la base: NO lo vuelvas a cargar.)'; }
    }
    const hecho = detalleDe(accion, paso, renombrado, precioOk);
    if (mensaje !== paso.mensaje) hecho.notas.push(mensaje.slice(paso.mensaje.length).trim());
    out.push({ codigo, estado: paso.estado, mensaje, ...(paso.productoId ? { productoId: paso.productoId } : {}), detalle: hecho, ...(falta ? { faltan: falta } : {}) });
    if (accion.tipo === 'reposicion' && accion.mover?.length) {
      if (paso.estado === 'cargada') mover.push({ codigo, ventas: accion.mover });
      else if (paso.estado !== 'error') {
        const m = `No pasé a Martínez la venta de ${accion.mover.map((m) => m.orden).join(', ')} porque la carga no terminó bien: revisala y pasala a mano en la orden.`;
        out[out.length - 1].mensaje += ` ${m}`;
        hecho.notas.push(m);
      }
    }
    hechos++; deps.onProgreso?.(hechos, acciones.length);
  }
  // Al final, con todo el stock ya sumado: una preparación de iD puede tener artículos de varios códigos.
  if (mover.length) {
    const textos = await pasarVentas(mover, plan, deps);
    for (const r of out) {
      const t = textos[r.codigo];
      if (!t) continue;
      if (t.texto) r.mensaje = `${r.mensaje} ${t.texto}`.trim();
      if (r.detalle) { r.detalle.pasadas.push(...t.pasadas); r.detalle.notas.push(...t.avisos); }
    }
    // Las ventas pasadas quedan anotadas en la marca (26-nov-2026, factura 0011-00140179: el mail de la segunda carga
    // no mostraba las ventas que pasó la primera). Solo se mueve lo que quedó «cargada».
    for (const [codigo, t] of Object.entries(textos)) {
      if (!t.pasadas.length) continue;
      try { await deps.terminar(codigo, 'cargada', { pasadas: t.pasadas }); } catch { /* el mail de esta carga igual las muestra */ }
    }
  }
  return out;
}

const DUDA = ' (no sé si se pasó: la respuesta de Shopify no llegó completa; mirá la orden antes de hacerlo a mano)';
const ACCESO = /ACCESS_DENIED|access denied|write_merchant_managed_fulfillment_orders|Error de conexión con Shopify \(403\)/i;
/**
 * Pasa a Martínez las ventas de iD elegidas (fulfillmentOrderMove), una llamada por preparación con todas
 * sus líneas: después de mover, Shopify puede cerrar esa preparación y crear otra. No se reintenta sola.
 * Devuelve el texto para cada código.
 */
/** Disponible en iD de cada artículo (null si no se pudo leer o no está dado de alta). */
async function disponiblesId(ids: string[], loc: string, gql: DepsCarga['gql']): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>(ids.map((id) => [id, null]));
  if (!ids.length) return out;
  try {
    const d = (await gql(DISPONIBLE_ID, { ids, loc })) as { nodes?: ({ id?: string; inventoryLevel?: { quantities?: { name?: string; quantity?: number }[] } | null } | null)[] } | null;
    for (const n of d?.nodes ?? []) {
      const q = n?.inventoryLevel?.quantities?.find((x) => x.name === 'available');
      if (n?.id && out.has(n.id) && Number.isInteger(q?.quantity)) out.set(n.id, q!.quantity!);
    }
  } catch { /* queda null: se avisa */ }
  return out;
}

/**
 * Al pasar una venta de iD a Martínez, Shopify libera esa unidad en iD (el disponible sube). Pero el disponible de
 * iD es lo que el proveedor tiene, sincronizado: si estaba en 0, el proveedor no tiene más y esa unidad no existe.
 * Se deja iD como estaba antes de mover (gax, 12-nov-2026), con control de cambio: si el número no es el esperado,
 * no se toca y se avisa.
 */
async function dejarIdComoEstaba(antes: Map<string, number | null>, loc: string, deps: Pick<DepsCarga, 'gql' | 'clave'>): Promise<{ ok: string[]; mal: string[] }> {
  const ids = [...antes.keys()];
  const despues = await disponiblesId(ids, loc, deps.gql);
  const ok: string[] = [], mal: string[] = [];
  const quantities: { inventoryItemId: string; locationId: string; quantity: number; changeFromQuantity: number }[] = [];
  for (const id of ids) {
    const a = antes.get(id), d = despues.get(id);
    if (a == null || d == null) { mal.push(id); continue; }
    if (d > a) quantities.push({ inventoryItemId: id, locationId: loc, quantity: a, changeFromQuantity: d });
    else ok.push(id);
  }
  if (!quantities.length) return { ok, mal };
  try {
    const r = (await deps.gql(SUMAR, { input: { name: 'available', reason: 'correction', quantities }, key: deps.clave() })) as
      { inventorySetQuantities?: { inventoryAdjustmentGroup?: unknown; userErrors?: unknown[] } } | null;
    const ue = r?.inventorySetQuantities?.userErrors;
    if (Array.isArray(ue) && !ue.length && r?.inventorySetQuantities?.inventoryAdjustmentGroup) ok.push(...quantities.map((q) => q.inventoryItemId));
    else if (Array.isArray(ue) && !ue.length) {
      // Sin inventoryAdjustmentGroup: se relee y cuenta lo que quedó como antes.
      const bien = await confirmarCantidades(quantities, loc, deps.gql);
      for (const q of quantities) (bien.has(q.inventoryItemId) ? ok : mal).push(q.inventoryItemId);
    } else mal.push(...quantities.map((q) => q.inventoryItemId));
  } catch { mal.push(...quantities.map((q) => q.inventoryItemId)); }
  return { ok, mal };
}

export async function pasarVentas(xs: { codigo: string; ventas: MoverVenta[] }[], plan: PlanCarga, deps: Pick<DepsCarga, 'gql' | 'clave'>): Promise<Record<string, { texto: string; pasadas: VentaPasada[]; avisos: string[] }>> {
  const porFO = new Map<string, { codigo: string; v: MoverVenta }[]>();
  for (const x of xs) for (const v of x.ventas) {
    const g = porFO.get(v.foId) ?? [];
    g.push({ codigo: x.codigo, v });
    porFO.set(v.foId, g);
  }
  const bien: Record<string, string[]> = {}, mal: Record<string, string[]> = {}, revisar: Record<string, string[]> = {};
  const pasadas: Record<string, VentaPasada[]> = {};
  const loc = plan.idLocationId;
  const anotar = (destino: Record<string, string[]>, g: { codigo: string; v: MoverVenta }[], extra = '') => {
    for (const { codigo, v } of g) (destino[codigo] ??= []).push(`${v.talle} ${v.orden}${extra}`);
  };
  for (const [foId, g] of porFO) {
    const items = [...new Map(g.map(({ v }) => [v.lineaId, 0])).keys()].map((id) => ({ id, quantity: g.filter(({ v }) => v.lineaId === id).reduce((t, { v }) => t + v.cantidad, 0) }));
    const articulos = [...new Set(g.map(({ v }) => v.inventoryItemId).filter((x): x is string => !!x))];
    const antes = loc ? await disponiblesId(articulos, loc, deps.gql) : new Map<string, number | null>();
    try {
      const d = (await deps.gql(PASAR_VENTA, { id: foId, loc: plan.locationId, items })) as
        { fulfillmentOrderMove?: { movedFulfillmentOrder?: { id?: string } | null; userErrors?: { message?: string }[] } } | null;
      const ue = d?.fulfillmentOrderMove?.userErrors;
      if (!Array.isArray(ue)) anotar(mal, g, DUDA);
      else if (ue.length) anotar(mal, g, ` (${errores(ue)})`);
      else if (!d?.fulfillmentOrderMove?.movedFulfillmentOrder?.id) anotar(mal, g, DUDA);
      else {
        anotar(bien, g);
        for (const { codigo, v } of g) (pasadas[codigo] ??= []).push({ talle: v.talle, cantidad: v.cantidad, orden: v.orden });
        const r = loc ? await dejarIdComoEstaba(antes, loc, deps) : { ok: [], mal: articulos };
        for (const x of g) if (!x.v.inventoryItemId || r.mal.includes(x.v.inventoryItemId)) (revisar[x.codigo] ??= []).push(x.v.talle);
      }
    } catch (e) {
      anotar(mal, g, ACCESO.test(motivo(e))
        ? ' (a la app le falta el permiso write_merchant_managed_fulfillment_orders en Shopify)'
        : noSeEjecuto(e) ? ` (${motivo(e)})` : DUDA);
    }
  }
  const out: Record<string, { texto: string; pasadas: VentaPasada[]; avisos: string[] }> = {};
  for (const codigo of new Set(xs.map((x) => x.codigo))) {
    const avisos: string[] = [];
    if (revisar[codigo]) avisos.push(`⚠️ Revisá el stock de iD de ${[...new Set(revisar[codigo])].join(', ')}: al pasar la venta, Shopify pudo dejar una unidad libre en iD y no la pude volver a dejar como estaba. Si el proveedor no la tiene, ponela a mano como estaba.`);
    if (mal[codigo]) avisos.push(`⚠️ No pude pasar la venta a ${plan.sucursal ?? 'Martínez'}: ${mal[codigo].join(', ')}. El stock ya quedó sumado: pasala a mano en la orden («⋯» → «Cambiar ubicación»).`);
    const t = [...(bien[codigo] ? [`🔀 Venta pasada de iD a ${plan.sucursal ?? 'Martínez'}: ${bien[codigo].join(', ')}.`] : []), ...avisos];
    out[codigo] = { texto: t.join(' '), pasadas: pasadas[codigo] ?? [], avisos };
  }
  return out;
}

/** Resumen para la confirmación. */
export function resumenCarga(plan: PlanCarga, elecciones: EleccionesCarga): { altas: number; reposiciones: number; unidades: number; lineas: string[] } {
  const acciones = accionesElegidas(plan, elecciones);
  const lineas: string[] = [];
  let altas = 0, reposiciones = 0, unidades = 0;
  for (const { codigo, accion } of acciones) {
    if (accion.tipo === 'alta') {
      altas++;
      const u = accion.variantes.reduce((s, v) => s + v.cantidad, 0);
      unidades += u;
      lineas.push(`• ${codigo}: crear «${accion.titulo}» a ${fmt(accion.precio)} (costo ${fmt(accion.costo)}) con ${u} u.`);
    } else {
      reposiciones++;
      const u = accion.lineas.reduce((s, l) => s + l.suma, 0) + (accion.crear ?? []).reduce((s, c) => s + c.suma, 0);
      unidades += u;
      const a = accion.ajuste;
      const extra = a ? [
        a.precio !== undefined ? `precio de toda la curva ${fmt(a.precioActual ?? 0)} → ${fmt(a.precio)}` : '',
        a.costos.length ? `costo ${fmt(a.costoNuevo)} en ${a.costos.map((c) => c.talle).join(', ')}` : '',
        a.ponderados.length ? `costo promedio en ${a.ponderados.map((c) => `${c.talle} ${fmt(c.costo)}`).join(', ')}` : '',
      ].filter(Boolean) : [];
      if (accion.renombrar?.length) extra.unshift(`renombrar talle ${accion.renombrar.map((r) => `${r.talle} → ${r.nuevo}`).join(', ')} (mismo SKU y stock)`);
      if (accion.crear?.length) extra.push(`crear talle ${accion.crear.map((c) => `${c.talle} (${c.suma} u.)`).join(', ')}`);
      if (accion.etiquetas?.length) extra.push(`etiquetas ${accion.etiquetas.join(', ')}${accion.quitarEtiquetas?.length ? ` (saco ${accion.quitarEtiquetas.join(', ')})` : ''}`);
      if (accion.separar?.length && accion.separarAplicado) extra.push(`separar para órdenes de iD ${textoSeparar(accion.separar)} (no se suman)`);
      if (accion.mover?.length) extra.push(`después pasar la venta de iD a ${plan.sucursal ?? 'Martínez'}: ${accion.mover.map((m) => `${m.talle} ×${m.cantidad} (${m.orden})`).join(', ')}`);
      const pack = accion.pack && accion.pack > 1 ? ` (vienen en packs de ${accion.pack})` : '';
      lineas.push(`• ${codigo}: ${u ? `sumar ${u} u.${pack} en` : 'no se suma stock (vendido en iD), solo precio y costo de'} «${accion.titulo}»${extra.length ? ` · ${extra.join(' · ')}` : ''}`);
    }
  }
  return { altas, reposiciones, unidades, lineas };
}

/** «S ×1 (#210776) · M ×2 (#210782 ×2)». */
export function textoSeparar(xs: SepararId[]): string {
  return xs.map((x) => `${x.talle} ×${x.cantidad} (${x.ordenes.map((o) => (o.cantidad > 1 ? `${o.nombre} ×${o.cantidad}` : o.nombre)).join(', ')})`).join(' · ');
}
