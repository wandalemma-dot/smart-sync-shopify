// ============================================================================
// FAMILY (Familyarg) — control de entregas SIN factura (11-nov-2026, pedido de gax)
// ----------------------------------------------------------------------------
// Family es marketplace y no factura. Cada entrega trae:
//   · la planilla «ENTREGA MERCADERIA» (código, artículo, modelo, corte, color,
//     PRECIOXMAYOR, PRECIO PUBLICO, cantidades por talle S…3XL y TOTAL), y
//   · el remito (código y total por artículo, sin precios).
// A veces trae productos NUEVOS y a veces REPOSICIÓN: se distingue buscando el
// código en el SKU de Shopify (los SKU de Family empiezan con el código:
// HPRST01S, RMCGA01.NEG.S, WORPT01) o en las etiquetas (hay Family sin SKU que
// llevan el código como etiqueta). Si Family cambió un precio, se AVISA
// (contra Shopify y contra la entrega anterior del mismo código).
// Los precios NUNCA se cambian desde acá. Este archivo solo LEE Shopify; la carga
// (con confirmación) está en cargaFamily.ts.
// ============================================================================
import { fmt, type Remito, type TalleCantidad } from './controlFacturas';
import { numero, tablaPdf, type ItemPdf } from './lectoresFacturas';

export interface RenglonFamily {
  codigo: string;
  descripcion: string;
  precioMayor: number;
  precioPublico: number;
  cantidad: number;          // suma de talles (o el total si no hay talles)
  talles: TalleCantidad[];
  totalImpreso?: number;     // columna TOTAL de la planilla, para controlar la suma
  /** Servant (4-dic-2026): lo que decía el remito, antes de que el empleado escriba los talles que entraron. */
  cantidadRemito?: number;
}
/** Un producto de Shopify que corresponde al código de Family. */
export interface ProductoFamily { titulo: string; vendor: string; precios: number[]; costos: number[]; talles: string[] }
/** Lo que había en Shopify cuando se controló la entrega (queda guardado con la entrega). */
export interface ConsultaShopify { fecha: string; error?: string; codigos: Record<string, ProductoFamily[]> }
export interface EntregaFamily {
  id: string;
  nombre: string;
  fecha: string;             // AAAA-MM-DD
  origen?: 'excel' | 'foto' | 'manual';
  renglones: RenglonFamily[];
  dudas?: string[];
  shopify?: ConsultaShopify | null;
  actualizado?: string;
  /** Ullua (19-nov-2026): el papel de la entrega (remito con IVA o factura sin IVA), número y total. */
  documento?: { tipo: 'remito' | 'factura'; numero: string; remito: string; total: number };
  /** Cuándo se subió por primera vez (ISO, lo pone el servidor) y el día que entró la mercadería, escrito a mano. */
  subida?: string;
  ingreso?: string;
  /**
   * Family sin planilla (19-dic-2026, gax: «que si cargás solamente los remitos, que igual te deje cargar»): la
   * entrega se armó con el remito solo. No trae nombre ni precios: la reposición suma stock y deja precio y costo
   * como están; los nuevos se cargan después de escribir nombre y precios en «✏️ Ver o corregir».
   */
  soloRemito?: boolean;
}
/** Cómo reconoce un marketplace sus productos en Shopify (Family por defecto; Ullua en ullua.ts). */
export interface BuscadorShopify {
  busqueda: (codigos: string[]) => string;
  esDelCodigo: (sku: string, etiquetas: string[] | undefined, codigo: string) => boolean;
}

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const centavos = (n: number) => Math.round((Number(n) || 0) * 100);
const RE_TALLE_COL = /^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|TU|U|\d{1,2})$/;
const RE_CODIGO = /^[A-Z0-9][A-Z0-9._/-]{2,}$/;
const MESES: Record<string, number> = { JAN: 1, ENE: 1, FEB: 2, MAR: 3, APR: 4, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, AGO: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DEC: 12, DIC: 12 };

const iso = (a: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 && a >= 2000 && a < 2100
  ? `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '');

/** Fecha de una celda: número de Excel, «30-Oct-26», «30/10/2026» o «2026-10-30». '' si no hay. */
export function fechaFamily(v: unknown): string {
  if (typeof v === 'number') return v > 40000 && v < 60000 ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : '';
  const s = norm(v);
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})[-/ ]([A-Z]{3})[A-Z]*\.?[-/ ](\d{2}|\d{4})\b/.exec(s);
  if (m && MESES[m[2]]) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], MESES[m[2]], +m[1]);
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(s);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return '';
}

/** Talle para comparar con Shopify: 2XL = XXL, 3XL = XXXL. */
export function talleFamily(t: string): string {
  const s = norm(t).replace(/\s+/g, '');
  const eq: Record<string, string> = { '2XL': 'XXL', '3XL': 'XXXL', '4XL': 'XXXXL', U: 'TU', UNICO: 'TU' };
  // Talles dobles (Reef, 26-nov-2026): «39 / 40» de Shopify = «39-40» de la lista = «39/40».
  const doble = /^(\d{1,3})[-/](\d{1,3})$/.exec(s);
  if (doble) return `${Number(doble[1])}/${Number(doble[2])}`;
  return eq[s] ?? s;
}

function agregarRenglon(porCodigo: Map<string, RenglonFamily>, r: RenglonFamily, avisos: string[], donde: string) {
  const ya = porCodigo.get(r.codigo);
  if (!ya) { porCodigo.set(r.codigo, r); return; }
  // El mismo código dos veces: se suman las cantidades y se avisa (no debería pasar).
  avisos.push(`${donde}: ${r.codigo} aparece dos veces; se sumaron las cantidades.`);
  for (const t of r.talles) {
    const x = ya.talles.find((y) => talleFamily(y.talle) === talleFamily(t.talle));
    if (x) x.cantidad += t.cantidad; else ya.talles.push({ ...t });
  }
  ya.cantidad += r.cantidad;
  if (ya.totalImpreso !== undefined || r.totalImpreso !== undefined) ya.totalImpreso = (ya.totalImpreso ?? 0) + (r.totalImpreso ?? 0);
  if (centavos(ya.precioMayor) !== centavos(r.precioMayor) || centavos(ya.precioPublico) !== centavos(r.precioPublico)) {
    avisos.push(`${donde}: ${r.codigo} trae dos precios distintos; se usa el primero.`);
  }
}

/**
 * Lee la planilla «ENTREGA MERCADERIA» de Family (Excel). Columnas por NOMBRE:
 * CODIGO, ARTICULO, MODELO, CORTE, COLOR, PRECIOXMAYOR, PRECIO PUBLICO, talles y TOTAL.
 * La fecha sale de las filas de arriba del encabezado (ej. «30-Oct-26»).
 */
export function leerEntregaFamily(filas: unknown[][], nombre: string, fechaPorDefecto: string): { entrega: Omit<EntregaFamily, 'id'>; avisos: string[] } {
  const avisos: string[] = [];
  const h = filas.findIndex((f) => (f ?? []).some((c) => norm(c) === 'CODIGO') && (f ?? []).some((c) => /PUBLICO/.test(norm(c))));
  if (h < 0) throw new Error('No encontré el encabezado de la planilla de Family (CODIGO … PRECIO PUBLICO … TOTAL).');
  const enc = (filas[h] ?? []).map(norm);
  const col = (re: RegExp) => enc.findIndex((c) => re.test(c));
  const cCodigo = enc.indexOf('CODIGO');
  const cArt = col(/^ARTICULO$/), cModelo = col(/^MODELO$/), cCorte = col(/^CORTE$/), cColor = col(/^COLOR$/);
  const cMayorLista = col(/MAYOR/), cPublico = col(/PUBLICO/), cTotal = enc.indexOf('TOTAL');
  // Black Friday (27-nov-2026, gax): la planilla trae DESC 35% y PRECIO C/DESC. El por mayor que se
  // paga es el precio con descuento, y de ahí sale el costo (− 15%), no del PRECIOXMAYOR de lista.
  const cConDesc = col(/^PRECIO (C\/ ?|CON )DESC/);
  const cMayor = cConDesc >= 0 ? cConDesc : cMayorLista;
  if (cConDesc >= 0) avisos.push('La planilla trae PRECIO C/DESC: el precio por mayor (y el costo, − 15%) sale de esa columna, no de PRECIOXMAYOR.');
  const otras = [cCodigo, cArt, cModelo, cCorte, cColor, cMayorLista, cConDesc, cPublico, cTotal];
  const talles = enc.map((c, i) => ({ c, i })).filter(({ c, i }) => RE_TALLE_COL.test(c.replace(/\s+/g, '')) && !otras.includes(i));
  if (!talles.length && cTotal < 0) throw new Error('La planilla de Family no tiene columnas de talles ni TOTAL.');
  if (cMayor < 0) avisos.push('La planilla no tiene la columna PRECIOXMAYOR: no se controla ese precio.');
  if (cPublico < 0) avisos.push('La planilla no tiene la columna PRECIO PUBLICO: no se controla ese precio.');

  let fecha = '';
  for (let i = 0; i <= h && !fecha; i++) for (const c of filas[i] ?? []) { fecha = fechaFamily(c); if (fecha) break; }

  const porCodigo = new Map<string, RenglonFamily>();
  for (let i = h + 1; i < filas.length; i++) {
    const f = filas[i] ?? [];
    const codigo = norm(f[cCodigo]).replace(/\s+/g, '');
    if (!codigo) continue;
    if (/^TOTAL/.test(codigo)) continue;
    if (!RE_CODIGO.test(codigo)) { avisos.push(`Fila ${i + 1}: no reconozco el código «${f[cCodigo]}»; no se cargó.`); continue; }
    const ts: TalleCantidad[] = [];
    for (const { c, i: j } of talles) {
      const n = numero(f[j]);
      if (Number.isFinite(n) && n > 0) ts.push({ talle: c.replace(/\s+/g, ''), cantidad: Math.round(n) });
    }
    const suma = ts.reduce((s, t) => s + t.cantidad, 0);
    const total = cTotal >= 0 ? numero(f[cTotal]) : NaN;
    const cantidad = ts.length ? suma : Number.isFinite(total) ? Math.round(total) : 0;
    if (!cantidad) { avisos.push(`Fila ${i + 1}: ${codigo} no tiene cantidades; no se cargó.`); continue; }
    if (ts.length && Number.isFinite(total) && Math.round(total) !== suma) avisos.push(`${codigo}: la suma de talles (${suma}) no coincide con el TOTAL de la planilla (${Math.round(total)}).`);
    const precio = (j: number, que: string) => {
      if (j < 0) return 0;
      const n = numero(f[j]);
      if (!Number.isFinite(n) || n <= 0) { avisos.push(`${codigo}: sin ${que}.`); return 0; }
      return Math.round(n * 100) / 100;
    };
    const descripcion = [cArt, cModelo, cCorte, cColor].filter((j) => j >= 0).map((j) => String(f[j] ?? '').trim()).filter(Boolean).join(' ');
    agregarRenglon(porCodigo, {
      codigo, descripcion, precioMayor: precio(cMayor, cConDesc >= 0 ? 'precio con descuento' : 'precio por mayor'), precioPublico: precio(cPublico, 'precio público'),
      cantidad, talles: ts, ...(Number.isFinite(total) ? { totalImpreso: Math.round(total) } : {}),
    }, avisos, 'Planilla');
  }
  if (!porCodigo.size) throw new Error('La planilla de Family no tiene artículos con cantidades.');
  if (!fecha) avisos.push('La planilla no trae la fecha: se usó la de hoy (se puede corregir).');
  return { entrega: { nombre, fecha: fecha || fechaPorDefecto, origen: 'excel', renglones: [...porCodigo.values()] }, avisos };
}

/**
 * Planilla de entrega en PDF hecho desde Excel (19-dic-2026, gax: «estos los tengo así digitales»): se lee el texto
 * del PDF (sin IA ni costo) y se arma la misma tabla que el Excel. null si el PDF no trae el encabezado como texto
 * (escaneado): entonces se lee como foto.
 */
export function leerEntregaFamilyPdf(paginas: ItemPdf[][], nombre: string, fechaPorDefecto: string): { entrega: Omit<EntregaFamily, 'id'>; avisos: string[] } | null {
  const tabla = tablaPdf(paginas, (t) => t.some((c) => norm(c) === 'CODIGO') && t.some((c) => /PUBLICO/.test(norm(c))));
  return tabla ? leerEntregaFamily(tabla, nombre, fechaPorDefecto) : null;
}

// ---------------------------------------------------------------------------
// FORMATO DE TEXTO (para escribir o corregir la planilla a mano)
//   Fecha 30/10/2026
//   SHBSPEC S/2 M/4 L/4 XL/6 2XL/4 $34500 $69000 Short Spectrum Basket Negro/Multi
// El primer $ es el precio por mayor y el segundo el público. Lo demás es la descripción.
// ---------------------------------------------------------------------------
export function leerTextoEntregaFamily(texto: string): { fecha: string; renglones: RenglonFamily[]; errores: string[] } {
  const errores: string[] = [];
  let fecha = '';
  const porCodigo = new Map<string, RenglonFamily>();
  String(texto ?? '').split(/\r?\n/).forEach((cruda, i) => {
    const linea = cruda.trim();
    if (!linea || linea.startsWith('#')) return;
    if (/^fecha\b/i.test(linea)) { fecha = fechaFamily(linea.replace(/^fecha\s*:?\s*/i, '')) || fecha; return; }
    const tokens = linea.replace(/\s*([/×:=])\s*/g, '$1').split(/[\s;]+/).filter(Boolean);
    const codigo = tokens[0].toUpperCase();
    if (!RE_CODIGO.test(codigo)) { errores.push(`Línea ${i + 1}: no reconozco el código «${tokens[0]}».`); return; }
    const r: RenglonFamily = { codigo, descripcion: '', precioMayor: 0, precioPublico: 0, cantidad: 0, talles: [] };
    const precios: number[] = [];
    const desc: string[] = [];
    let total = 0;
    for (const t of tokens.slice(1)) {
      if (t.startsWith('$')) {
        const n = numero(t);
        if (!Number.isFinite(n) || n <= 0) { errores.push(`Línea ${i + 1}: no entiendo el precio «${t}».`); continue; }
        precios.push(Math.round(n * 100) / 100);
        continue;
      }
      const m = /^([A-Z0-9.]+?(?:-\d{1,3})?)[/×:=](\d+)$/i.exec(t);
      if (m) { r.talles.push({ talle: m[1].toUpperCase(), cantidad: Number(m[2]) }); continue; }
      if (/^\d+$/.test(t)) { total += Number(t); continue; }
      if (/\d/.test(t) && !/\//.test(t)) { errores.push(`Línea ${i + 1}: no entiendo «${t}» (talle/cantidad, por ejemplo XL/6).`); continue; }
      desc.push(t);
    }
    if (precios.length > 2) errores.push(`Línea ${i + 1}: hay más de dos precios (van el por mayor y el público).`);
    [r.precioMayor = 0, r.precioPublico = 0] = precios;
    r.descripcion = desc.join(' ');
    const suma = r.talles.reduce((s, t) => s + t.cantidad, 0);
    r.cantidad = r.talles.length ? suma : total;
    if (r.talles.length && total) { r.totalImpreso = total; if (total !== suma) errores.push(`Línea ${i + 1}: ${codigo} suma ${suma} por talle y dice total ${total}.`); }
    if (!r.cantidad) { errores.push(`Línea ${i + 1}: ${codigo} no tiene cantidades.`); return; }
    agregarRenglon(porCodigo, r, errores, `Línea ${i + 1}`);
  });
  return { fecha, renglones: [...porCodigo.values()], errores };
}

const precioTexto = (n: number) => (n ? `$${Number.isInteger(n) ? n : n.toFixed(2)}` : '');
export function textoEntregaFamily(e: Pick<EntregaFamily, 'fecha' | 'renglones'>): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.fecha || '');
  const lineas = m ? [`Fecha ${m[3]}/${m[2]}/${m[1]}`] : [];
  for (const r of e.renglones) {
    lineas.push([r.codigo, ...(r.talles.length ? r.talles.map((t) => `${t.talle}/${t.cantidad}`) : [String(r.cantidad)]),
      precioTexto(r.precioMayor), precioTexto(r.precioPublico), r.descripcion].filter(Boolean).join(' '));
  }
  return lineas.join('\n');
}

// ---------------------------------------------------------------------------
// SHOPIFY (solo lectura): ¿el código ya existe? → reposición; si no → nuevo.
// ---------------------------------------------------------------------------
const RE_TALLE_PEGADO = /^(XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL|TU|U)$/;
/** El SKU es de ese código: igual, o el código seguido de separador o de un talle en letras (HPRST01XXL). */
export function skuEsDelCodigo(sku: string, codigo: string): boolean {
  const s = String(sku ?? '').trim().toUpperCase(), c = String(codigo ?? '').trim().toUpperCase();
  if (!s || !c || !s.startsWith(c)) return false;
  const resto = s.slice(c.length);
  return !resto || /^[.\-_/ ]/.test(resto) || RE_TALLE_PEGADO.test(resto);
}

export interface VarianteShopify { sku: string; talle: string; precio: number; costo: number | null; producto: string; vendor: string; etiquetas?: string[] }

/** El producto lleva el código como etiqueta (Family sin SKU: «Remera Familyarg + Vagoart Home Negro», etiqueta RMCH01). */
export function etiquetaEsDelCodigo(etiquetas: string[] | undefined, codigo: string): boolean {
  const c = String(codigo ?? '').trim().toUpperCase();
  return !!c && (etiquetas ?? []).some((t) => String(t).trim().toUpperCase() === c);
}

/** Agrupa las variantes de Shopify por código de Family y por producto (por SKU o por etiqueta). */
export function agruparShopify(codigos: string[], variantes: VarianteShopify[], b: BuscadorShopify = BUSCADOR_FAMILY): Record<string, ProductoFamily[]> {
  const out: Record<string, ProductoFamily[]> = {};
  for (const codigo of codigos) {
    const porProducto = new Map<string, ProductoFamily>();
    for (const v of variantes) {
      if (!b.esDelCodigo(v.sku, v.etiquetas, codigo)) continue;
      const k = `${v.producto}|${v.vendor}`;
      const p = porProducto.get(k) ?? { titulo: v.producto, vendor: v.vendor, precios: [], costos: [], talles: [] };
      if (!p.precios.some((x) => centavos(x) === centavos(v.precio))) p.precios.push(v.precio);
      if (v.costo !== null && !p.costos.some((x) => centavos(x) === centavos(v.costo!))) p.costos.push(v.costo);
      if (v.talle && !p.talles.includes(v.talle)) p.talles.push(v.talle);
      porProducto.set(k, p);
    }
    out[codigo] = [...porProducto.values()];
  }
  return out;
}

type Gql = (query: string, variables: Record<string, unknown>) => Promise<unknown>;
const QUERY_VARIANTES = `query($q: String!, $cursor: String) {
  productVariants(first: 100, after: $cursor, query: $q) {
    pageInfo { hasNextPage endCursor }
    nodes { sku title price inventoryItem { unitCost { amount } } product { title vendor tags } }
  }
}`;
interface PaginaVariantes {
  productVariants: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: { sku: string | null; title: string; price: string; inventoryItem?: { unitCost?: { amount: string } | null } | null; product: { title: string; vendor: string; tags?: string[] } }[];
  };
}

/** Consulta de variantes por código: prefijo de SKU o etiqueta igual al código. */
export const busquedaCodigos = (codigos: string[]) => codigos.map((c) => `sku:${c}* OR tag:${c}`).join(' OR ');
export const codigoBuscable = (c: string) => /^[A-Z0-9._-]+$/.test(c);
export const BUSCADOR_FAMILY: BuscadorShopify = {
  busqueda: busquedaCodigos,
  esDelCodigo: (sku, etiquetas, codigo) => skuEsDelCodigo(sku, codigo) || etiquetaEsDelCodigo(etiquetas, codigo),
};

/** Busca en Shopify los códigos de la entrega (por prefijo de SKU o etiqueta). Solo lectura. */
export async function consultarShopifyFamily(codigos: string[], gql: Gql, b: BuscadorShopify = BUSCADOR_FAMILY): Promise<ConsultaShopify> {
  const fecha = new Date().toISOString();
  const validos = [...new Set(codigos.map((c) => c.toUpperCase()))].filter(codigoBuscable);
  const variantes: VarianteShopify[] = [];
  try {
    for (let i = 0; i < validos.length; i += 20) {
      const q = b.busqueda(validos.slice(i, i + 20));
      let cursor: string | null = null;
      for (let pagina = 0; pagina < 30; pagina++) {
        const d = (await gql(QUERY_VARIANTES, { q, cursor })) as PaginaVariantes;
        for (const n of d.productVariants.nodes) {
          const costo = n.inventoryItem?.unitCost?.amount;
          variantes.push({ sku: n.sku || '', talle: n.title, precio: Number(n.price) || 0, costo: costo == null ? null : Number(costo), producto: n.product.title, vendor: n.product.vendor, etiquetas: n.product.tags ?? [] });
        }
        if (!d.productVariants.pageInfo.hasNextPage) break;
        cursor = d.productVariants.pageInfo.endCursor;
      }
    }
  } catch (e) {
    return { fecha, error: e instanceof Error ? e.message.slice(0, 200) : 'No se pudo consultar Shopify.', codigos: {} };
  }
  return { fecha, codigos: agruparShopify(validos, variantes, b) };
}

// ---------------------------------------------------------------------------
// CONTROL
// ---------------------------------------------------------------------------
export type SemaforoFamily = 'ok' | 'observaciones' | 'revisar' | 'incompleta';
export interface FilaFamily {
  codigo: string;
  descripcion: string;
  entrega: number;
  remito: number | null;
  tipo: 'nuevo' | 'reposicion' | 'sin-consultar';
  productos: ProductoFamily[];
  precioMayor: number;
  precioPublico: number;
  /** Última entrega anterior con el mismo código. */
  anterior: { fecha: string; precioMayor: number; precioPublico: number } | null;
  cambiosPrecio: string[];
  tallesNuevos: string[];
  sumaMal: boolean;
}
export interface ResultadoFamily {
  entrega: EntregaFamily;
  remito: Remito | null;
  filas: FilaFamily[];
  extrasRemito: { codigo: string; cantidad: number }[];
  semaforo: SemaforoFamily;
  motivos: string[];
  unidades: number;
  nuevos: number;
  reposiciones: number;
}

const fechaAr = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };
const antesQue = (a: EntregaFamily, b: EntregaFamily) => a.fecha < b.fecha || (a.fecha === b.fecha && a.id < b.id);

/**
 * Controla una entrega de Family: planilla contra remito, nuevo o reposición
 * (según lo que había en Shopify al controlarla) y cambios de precio.
 * `todas` son todas las entregas guardadas (para comparar con la anterior).
 */
export interface OpcionesControl {
  /** Nombre del proveedor en los mensajes (Family por defecto). */
  nombre?: string;
  /** Cómo se llama el precio de donde sale el costo («por mayor» en Family, «c/u sin IVA» en Ullua). */
  mayor?: string;
  /** Ullua: el papel de la entrega ya es el remito (o la factura): no se espera otro. */
  sinRemito?: boolean;
  /** El costo que tiene que tener en Shopify (se avisa si es otro; la carga lo actualiza). */
  costoEsperado?: (r: RenglonFamily) => number | null;
  /** El precio de venta que da el papel (Family: el público). La carga sube los más baratos; nunca baja. */
  precioEsperado?: (r: RenglonFamily) => number | null;
}

export function controlarEntregaFamily(e: EntregaFamily, remito: Remito | null | undefined, todas: EntregaFamily[], o: OpcionesControl = {}): ResultadoFamily {
  const nombre = o.nombre ?? 'Family', mayor = o.mayor ?? 'por mayor';
  const rem = remito ?? null;
  const enRemito = new Map<string, number>();
  for (const r of rem?.renglones ?? []) {
    const c = r.codigo.toUpperCase().replace(/\s+/g, '');
    enRemito.set(c, (enRemito.get(c) ?? 0) + r.cantidad);
  }
  const previas = todas.filter((x) => x.id !== e.id && antesQue(x, e)).sort((a, b) => (antesQue(a, b) ? 1 : -1));
  const consulta = e.shopify ?? null;
  const filas: FilaFamily[] = e.renglones.map((r) => {
    const productos = consulta && !consulta.error ? consulta.codigos[r.codigo] : undefined;
    const tipo: FilaFamily['tipo'] = productos === undefined ? 'sin-consultar' : productos.length ? 'reposicion' : 'nuevo';
    const cambiosPrecio: string[] = [];
    const precioPapel = o.precioEsperado ? o.precioEsperado(r) : r.precioPublico > 0 ? r.precioPublico : null;
    if (tipo === 'reposicion' && precioPapel !== null && precioPapel > 0) {
      const precios = productos!.flatMap((p) => p.precios);
      if (precios.some((p) => centavos(p) !== centavos(precioPapel))) {
        // 18-dic-2026 (gax): la carga sube los más baratos; uno más caro no se baja.
        const baja = precios.every((p) => centavos(p) >= centavos(precioPapel));
        cambiosPrecio.push(`Precio: ${nombre} da ${fmt(precioPapel)} y en Shopify está a ${[...new Set(precios.map(fmt))].join(' / ')}${baja ? ' (la carga no lo baja)' : ' (la carga lo sube)'}.`);
      }
    }
    const esperado = tipo === 'reposicion' && o.costoEsperado ? o.costoEsperado(r) : null;
    if (esperado !== null && esperado > 0) {
      const costos = productos!.flatMap((p) => p.costos);
      if (costos.some((c) => centavos(c) !== centavos(esperado))) {
        cambiosPrecio.push(`Costo: con este precio da ${fmt(esperado)} y en Shopify está a ${[...new Set(costos.map(fmt))].join(' / ')} (la carga lo actualiza).`);
      }
    }
    const prev = previas.find((x) => x.renglones.some((y) => y.codigo === r.codigo));
    const pr = prev?.renglones.find((y) => y.codigo === r.codigo);
    const anterior = prev && pr ? { fecha: prev.fecha, precioMayor: pr.precioMayor, precioPublico: pr.precioPublico } : null;
    if (anterior) {
      const partes: string[] = [];
      if (anterior.precioMayor > 0 && r.precioMayor > 0 && centavos(anterior.precioMayor) !== centavos(r.precioMayor)) partes.push(`${mayor} ${fmt(anterior.precioMayor)} → ${fmt(r.precioMayor)}`);
      if (anterior.precioPublico > 0 && r.precioPublico > 0 && centavos(anterior.precioPublico) !== centavos(r.precioPublico)) partes.push(`público ${fmt(anterior.precioPublico)} → ${fmt(r.precioPublico)}`);
      if (partes.length) cambiosPrecio.push(`${nombre} cambió el precio desde la entrega del ${fechaAr(anterior.fecha)}: ${partes.join(', ')}.`);
    }
    const existentes = new Set((productos ?? []).flatMap((p) => p.talles.map(talleFamily)));
    const tallesNuevos = tipo === 'reposicion' ? r.talles.filter((t) => !existentes.has(talleFamily(t.talle))).map((t) => t.talle) : [];
    const suma = r.talles.reduce((s, t) => s + t.cantidad, 0);
    return {
      codigo: r.codigo, descripcion: r.descripcion, entrega: r.cantidad, remito: rem ? enRemito.get(r.codigo) ?? 0 : null,
      tipo, productos: productos ?? [], precioMayor: r.precioMayor, precioPublico: r.precioPublico, anterior, cambiosPrecio, tallesNuevos,
      sumaMal: !!r.talles.length && r.totalImpreso !== undefined && r.totalImpreso > 0 && r.totalImpreso !== suma,
    };
  });
  const codigos = new Set(e.renglones.map((r) => r.codigo));
  const extrasRemito = [...enRemito].filter(([c]) => !codigos.has(c)).map(([codigo, cantidad]) => ({ codigo, cantidad }));

  const rojos: string[] = [], amarillos: string[] = [], info: string[] = [];
  if (!rem && !o.sinRemito) rojos.push('⏳ Falta el remito: subí la foto o escribilo.');
  for (const f of filas) {
    if (f.remito !== null && f.remito !== f.entrega) rojos.push(`❌ ${f.codigo}: la planilla dice ${f.entrega} y el remito ${f.remito}.`);
  }
  for (const x of extrasRemito) rojos.push(`❌ ${x.codigo}: está en el remito (${x.cantidad}) pero no en la planilla de entrega.`);
  for (const f of filas) for (const c of f.cambiosPrecio) amarillos.push(`⚠️ ${f.codigo}: ${c}`);
  for (const f of filas) if (f.sumaMal) amarillos.push(`⚠️ ${f.codigo}: la suma de talles no coincide con el TOTAL de la planilla.`);
  for (const f of filas) if (f.tallesNuevos.length) amarillos.push(`⚠️ ${f.codigo}: el talle ${f.tallesNuevos.join(', ')} todavía no existe en Shopify.`);
  if (consulta?.error) amarillos.push(`⚠️ No pude consultar Shopify (${consulta.error}): no sé cuáles son nuevos. Probá «Consultar Shopify de nuevo».`);
  else if (!consulta) amarillos.push('⚠️ Falta consultar Shopify para saber cuáles son nuevos.');
  const nuevos = filas.filter((f) => f.tipo === 'nuevo');
  const repos = filas.filter((f) => f.tipo === 'reposicion');
  if (e.soloRemito) {
    const sinPrecio = filas.filter((f) => !(f.precioPublico > 0) || !(f.precioMayor > 0));
    info.unshift(`📄 Sin planilla de entrega (se cargó solo el remito): en la reposición se suma el stock y el precio y el costo de Shopify quedan como están.${sinPrecio.some((f) => f.tipo === 'nuevo') ? ' Los nuevos: si en la tienda está el mismo modelo en otro color, la carga toma su precio y costo y vos escribís el color; si no, necesitan nombre, precio público y por mayor: escribilos en «✏️ Ver o corregir» de la planilla, o subí la planilla.' : ''}`);
  }
  if (nuevos.length) info.push(`🆕 ${nuevos.length} artículo(s) nuevo(s), hay que darlos de alta: ${nuevos.map((f) => f.codigo).join(', ')}.`);
  if (repos.length) info.push(`🔁 ${repos.length} de reposición: ${repos.map((f) => f.codigo).join(', ')}.`);

  const semaforo: SemaforoFamily = !rem && !o.sinRemito ? 'incompleta' : rojos.length ? 'revisar' : amarillos.length ? 'observaciones' : 'ok';
  return {
    entrega: e, remito: rem, filas, extrasRemito, semaforo, motivos: [...rojos, ...amarillos, ...info],
    unidades: filas.reduce((s, f) => s + f.entrega, 0), nuevos: nuevos.length, reposiciones: repos.length,
  };
}

/** Resumen para copiar (a quien carga en Shopify, o a Family si algo no coincide). */
export function resumenFamily(r: ResultadoFamily, nombre = 'Family', mayor = 'por mayor'): string {
  const e = r.entrega;
  const papel = e.documento ? ` — ${e.documento.tipo} ${e.documento.numero}` : r.remito?.numero ? ` — remito ${r.remito.numero}` : '';
  const lineas = [`${nombre} — entrega del ${fechaAr(e.fecha)}${papel} — ${r.unidades} u.`];
  const grupo = (titulo: string, filas: FilaFamily[]) => {
    if (!filas.length) return;
    lineas.push('', titulo);
    for (const f of filas) {
      const talles = e.renglones.find((x) => x.codigo === f.codigo)?.talles.map((t) => `${t.talle}:${t.cantidad}`).join(' ') || '';
      lineas.push(`• ${f.codigo} ${f.descripcion} — ${f.entrega} u.${talles ? ` (${talles})` : ''}${f.precioMayor ? ` — ${mayor} ${fmt(f.precioMayor)}` : ''}${f.precioPublico ? ` — público ${fmt(f.precioPublico)}` : ''}`);
    }
  };
  grupo('NUEVOS (dar de alta):', r.filas.filter((f) => f.tipo === 'nuevo'));
  grupo('REPOSICIÓN:', r.filas.filter((f) => f.tipo === 'reposicion'));
  grupo('SIN CONSULTAR EN SHOPIFY:', r.filas.filter((f) => f.tipo === 'sin-consultar'));
  const avisos = r.motivos.filter((m) => /^(❌|⚠️|⏳)/.test(m));
  if (avisos.length) lineas.push('', 'AVISOS:', ...avisos);
  return lineas.join('\n');
}

/**
 * Family sin planilla (19-dic-2026, gax): arma la entrega con el remito solo. Mismos códigos, talles y cantidades que
 * el remito (así el control da OK), sin nombre ni precios. Las marcas «-1» las sigue teniendo el remito.
 */
export function entregaDeRemitoFamily(remito: Remito, hoyIso: string): { fecha: string; renglones: RenglonFamily[]; avisos: string[] } {
  const renglones: RenglonFamily[] = [];
  const avisos: string[] = [];
  for (const x of remito.renglones) {
    const codigo = x.codigo.toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    const ya = renglones.find((r) => r.codigo === codigo);
    if (ya) {
      // El mismo código en dos renglones del remito: se juntan (sumando talle por talle).
      for (const t of x.talles) {
        const igual = ya.talles.find((y) => talleFamily(y.talle) === talleFamily(t.talle));
        if (igual) igual.cantidad += t.cantidad; else ya.talles.push({ talle: t.talle, cantidad: t.cantidad });
      }
      ya.cantidad += x.cantidad;
      continue;
    }
    renglones.push({ codigo, descripcion: '', precioMayor: 0, precioPublico: 0, cantidad: x.cantidad, talles: x.talles.map((t) => ({ talle: t.talle, cantidad: t.cantidad })) });
  }
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(remito.fecha) ? remito.fecha : hoyIso;
  if (fecha !== remito.fecha) avisos.push('El remito no tiene fecha legible: se usó la de hoy (cambiala en «✏️ Ver o corregir» si hace falta).');
  avisos.push('Sin planilla: la reposición suma el stock y no cambia precio ni costo. Para dar de alta los nuevos escribí nombre y precios en «✏️ Ver o corregir».');
  return { fecha, renglones, avisos };
}
