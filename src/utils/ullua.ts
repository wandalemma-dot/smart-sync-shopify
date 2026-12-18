// ============================================================================
// ULLUA (Thrasher, Spitfire, DTS, Good, Pizza) — 19-nov-2026, pedido de gax
// ----------------------------------------------------------------------------
// Marketplace, como Family: la mercadería es de Ullua y el stock se carga en su
// sucursal «🟢ULLUA (Thrasher - Spitfire - DTS)». Cada entrega trae un REMITO o una
// FACTURA (en papel, se lee la foto):
//   · REMITO: el precio INCLUYE IVA (484.000 = 400.000 × 1,21): se divide por 1,21.
//   · FACTURA: el precio es SIN IVA (el 21% se suma en el pie).
// El precio de cada renglón es el de la CURVA entera (código terminado en C): se
// divide por las unidades de la curva, que viene escrita en la descripción
// («CURVA S1 M2 L3 XL2» = 8 u.). Mujer suele ser S2 M2 L2 XL2. El papel corta la
// descripción, así que una curva cortada se completa con la curva conocida que
// coincide con lo que se lee (y se avisa); si no hay una sola, no se adivina.
// Precio c/u sin IVA = precio de la curva (÷ 1,21 si es remito) ÷ unidades.
// Costo = precio c/u sin IVA − 15% (gax lo confirmó el 19-nov-2026: así están
// todos los Ullua en Shopify: remera 22.500 → 19.125, buzo 50.000 → 42.500).
// Precio de venta de los nuevos = c/u × 2 al 999 más cercano (45.000 → 44.999),
// como los cargados a mano; se puede cambiar en la vista previa.
// SKU = código sin la C final ni guiones + talle (580580C → 580580S, 3419-A30C →
// 3419A30S); etiqueta = el código tal cual (580580C).
//
// COLORES ESCRITOS A MANO (18-dic-2026, gax, remito 0001-00007728): a veces un
// renglón (DTS MUSCULOSA LISA 7654, 140 u.) trae todos los colores con el mismo
// código, y gax escribe a mano en el remito los colores y las curvas, por
// bloque (DAMA / HOMBRE). La foto lee esas notas y el renglón se reparte en un
// renglón por color: código «7654-NEGRO» (hombre) o «7654-NEGRO-MUJER», cada uno
// un producto aparte con SKU «7654-NEGRO-MUJER-S». Si los colores no suman lo
// que dice el papel, no se reparte (y la ropa sin talles no se carga).
// ============================================================================
import { fmt } from './controlFacturas';
import type { EntregaFamily, RenglonFamily } from './controlFamily';
import { talleFamily } from './controlFamily';
import { costoFamily, talleAlta, type Marketplace, type OpcionCarga } from './cargaFamily';

export const SUCURSAL_ULLUA = 'ULLUA (Thrasher - Spitfire - DTS)';
export const IVA = 1.21;

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const alnum = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const cent = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------------
// CURVAS
// ---------------------------------------------------------------------------
export interface TalleCurva { talle: string; cantidad: number }
const ORDEN = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const curva = (s: string): TalleCurva[] => s.split(' ').map((t) => { const m = /^([A-Z]+)(\d+)$/.exec(t)!; return { talle: m[1], cantidad: Number(m[2]) }; });
/** Curvas que usa Ullua (de sus listas STOCK DISPONIBLE, DTS y GOOD, y de los remitos). La primera es la de siempre. */
export const CURVAS_CONOCIDAS: TalleCurva[][] = [
  curva('S1 M2 L3 XL2'), // remeras, buzos, manga larga (8)
  curva('S2 M2 L2 XL2'), // mujer (8)
  curva('S1 M2 L2 XL1'), // Good, board shorts (6)
  curva('S1 M3 L3 XL2'), // boxer (9)
  curva('S2 M2 L2 XL1 XXL1'), // jogging (8)
];
export const unidadesCurva = (c: TalleCurva[]) => c.reduce((s, t) => s + t.cantidad, 0);
export const textoCurva = (c: TalleCurva[]) => c.map((t) => `${t.talle}${t.cantidad}`).join(' ');
export const esMujer = (descripcion: string) => /\b(WOMAN|WOMEN|WMNS|MUJER|GIRL)\b/.test(norm(descripcion));

const RE_TALLE_N = /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL)(\d{1,2})$/;
const RE_N_TALLE = /^(\d)(S|M|L|XL)$/; // «2M», «3L», «2XL» de la planilla (cantidad adelante)
const RE_TALLE_SOLO = /^(X{0,3}S|M|L|X{1,3}L|X|XX|XXX|2XL|3XL)$/;

export interface LecturaCurva {
  /** La curva elegida (vacía si no se sabe). */
  talles: TalleCurva[];
  /** Cómo salió: leída entera, completada (cortada en el papel), supuesta (no figura) o desconocida. */
  como: 'leida' | 'completada' | 'supuesta' | 'desconocida';
  /** Lo que se leyó (para los avisos). */
  leido: string;
}

/**
 * La curva de la descripción. «CURVA S1 M2 L3 XL2» → leída; «CURVA S1 M2 L3 XL» (cortada) → completada con la
 * curva conocida que empieza igual; sin curva escrita → la de siempre (mujer: S2 M2 L2 XL2), «supuesta».
 * Si lo que se lee no coincide con ninguna curva conocida y está cortado, «desconocida» (no se adivina).
 */
export function leerCurva(descripcion: string, conCurva = true): LecturaCurva {
  const d = norm(descripcion);
  const i = d.search(/\bCURVA\b/);
  const resto = i >= 0 ? d.slice(i + 5) : '';
  const tokens = resto.replace(/[,;]/g, ' ').split(' ').map((t) => t.trim()).filter(Boolean);
  const leidos: TalleCurva[] = [];
  let cortada = i >= 0 && !tokens.length;
  for (const [k, t] of tokens.entries()) {
    let m = RE_TALLE_N.exec(t);
    if (m) { leidos.push({ talle: talleFamily(m[1]), cantidad: Number(m[2]) }); continue; }
    m = RE_N_TALLE.exec(t);
    if (m) { leidos.push({ talle: m[2], cantidad: Number(m[1]) }); continue; }
    // Lo último sin número («XL», «S») es la curva cortada por el ancho de la columna.
    if (k === tokens.length - 1 && RE_TALLE_SOLO.test(t)) { cortada = true; break; }
    if (leidos.length) { cortada = true; break; }
    cortada = true; break;
  }
  const leido = textoCurva(leidos);
  const defecto = esMujer(descripcion) ? CURVAS_CONOCIDAS[1] : CURVAS_CONOCIDAS[0];
  // Sin curva escrita se supone la de siempre solo en remeras, buzos y parecidos (no en medias, ojotas, accesorios).
  const tipo = tipoUllua(descripcion);
  const deRopa = !tipo || ['Remeras', 'Buzos', 'Musculosas', 'Camisas'].includes(tipo.productType);
  if (i < 0) return conCurva && deRopa ? { talles: defecto, como: 'supuesta', leido } : { talles: [], como: 'desconocida', leido };
  const empieza = CURVAS_CONOCIDAS.filter((c) => leidos.every((t, k) => c[k]?.talle === t.talle && c[k].cantidad === t.cantidad));
  if (leidos.length && !cortada) {
    const repetido = leidos.some((t, k) => leidos.findIndex((x) => x.talle === t.talle) !== k);
    if (repetido) return { talles: [], como: 'desconocida', leido };
    // «CURVA S1 M2 L3» justo cortada entre talles: es el principio de una curva conocida, no una curva entera.
    const igual = empieza.some((c) => c.length === leidos.length);
    if (igual || !empieza.length) return { talles: leidos, como: 'leida', leido };
  }
  // Cortada: las curvas conocidas que empiezan con lo que se leyó.
  if (empieza.includes(defecto)) return { talles: defecto, como: 'completada', leido };
  if (empieza.length === 1) return { talles: empieza[0], como: 'completada', leido };
  return { talles: [], como: 'desconocida', leido };
}

/** La descripción sin la curva: «SP HOODIE OG CLASSIC MELANGE CURVA S1 M2 L3» → «SP HOODIE OG CLASSIC MELANGE». */
export const sinCurva = (descripcion: string) => String(descripcion ?? '').replace(/\s*\bCURVA\b.*$/i, '').replace(/\s+/g, ' ').trim();

/** El código es de una curva (termina en C después de un número: 364480C, 5108-A23C). */
export const esCodigoCurva = (codigo: string) => /\dC$/.test(alnum(codigo));

// ---------------------------------------------------------------------------
// DOCUMENTO (remito o factura leído de la foto) → ENTREGA
// ---------------------------------------------------------------------------
/** Un bloque de colores escrito a mano (DAMA / HOMBRE): la curva, el total del bloque y los colores con sus curvas. */
export interface GrupoColoresUllua { grupo: 'mujer' | 'hombre' | ''; curva: string; total: number; colores: { color: string; curvas: number }[] }
export interface RenglonDocUllua { codigo: string; descripcion: string; cantidad: number; precio: number; total: number; grupos?: GrupoColoresUllua[] }
export interface DocumentoUllua {
  tipo: 'remito' | 'factura';
  numero: string;
  fecha: string;
  /** Factura: el remito al que corresponde («REMITO: 7680»). */
  remito: string;
  renglones: RenglonDocUllua[];
  subtotal: number;
  iva: number;
  total: number;
  dudas: string[];
}

const fmtCurva = (c: TalleCurva[]) => `${textoCurva(c)} (${unidadesCurva(c)} u.)`;
const casi = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol;

/**
 * Código de solo números con una O leída en lugar de un cero (18-dic-2026, remito 0001-00007732: «58008OXL» por
 * 580080XL): la O pasa a 0. Se deja el talle o la C del final. Códigos con otras letras (5126-A80M) no se tocan.
 */
export function ceroUllua(codigo: string): string {
  const m = /^([0-9O]*\d[0-9O]*)(XXL|XL|XS|S|M|L|C)?$/.exec(codigo);
  return m && m[1].includes('O') ? `${m[1].replace(/O/g, '0')}${m[2] ?? ''}` : codigo;
}

// ---------------------------------------------------------------------------
// UNIDADES SUELTAS: el talle pegado al código (18-dic-2026)
// ---------------------------------------------------------------------------
// Los remitos traen también unidades sueltas: el código de la curva sin la C y con el talle al final
// (711110S, 5126-A80M, 5104-A80XL) o, en las ojotas, con el talle numérico (91008035 = 910080 + 35,
// 91008038/39 = 910080 + 38/39). Se pasan a la curva (711110C, 5126-A80C, 910080C) con ese talle, así se
// reconocen como el resto de los productos de Ullua y los talles del mismo artículo se juntan en un renglón.
const TALLE_DESC: [RegExp, string][] = [
  [/\b(EXTRA\s*L\w*|XXL|2XL)$/, 'XL'], [/\bXL$/, 'XL'], [/\b(LARG\w*|L)$/, 'L'], [/\b(MEDI\w*|M)$/, 'M'], [/\b(SMAL\w*|S)$/, 'S'],
];
/** El talle escrito al final de la descripción (SMALL, Medium, EXTRA LA…, 38/39); null si no trae. */
function talleDeDescripcion(descripcion: string): string | null {
  const d = norm(descripcion).replace(/[!.:;,]+$/, '').trim();
  const num = /\b(\d{2})(?:\s*\/\s*(\d{2}))?$/.exec(d);
  if (num) return num[2] ? `${num[1]}/${num[2]}` : num[1];
  if (/\bEXTRA\s*L\w*$/.test(d)) return 'XL';
  for (const [re, t] of TALLE_DESC) if (re.test(d)) return t;
  return null;
}
const RE_SUELTA = /^(.*\d)(XXL|XL|XS|S|M|L)$/;
/**
 * Unidad suelta: el código de su curva y el talle. «711110S» → { curva: '711110C', talle: 'S' };
 * «91008038/39» + «… NEGRA 38/39» → { curva: '910080C', talle: '38/39' }. Si la descripción dice otro talle, null.
 */
export function talleSueltoUllua(codigo: string, descripcion: string): { curva: string; talle: string } | null {
  const c = String(codigo ?? '').toUpperCase().replace(/\s+/g, '');
  if (!c || esCodigoCurva(c) || colorDeCodigoUllua(c)) return null;
  const desc = talleDeDescripcion(descripcion);
  const letras = RE_SUELTA.exec(c);
  if (letras) {
    if (desc && desc !== letras[2] && !(letras[2] === 'XXL' && desc === 'XL')) return null;
    return { curva: `${letras[1]}C`, talle: letras[2] };
  }
  // Ojotas: el talle numérico de la descripción tiene que estar al final del código (91008038/39, 91008035).
  if (!desc || !/^\d/.test(desc) || tipoUllua(descripcion)?.productType !== 'Ojotas') return null;
  const t = desc.replace('/', '');
  const n = c.replace('/', '');
  if (!/^\d+$/.test(n) || !n.endsWith(t)) return null;
  const base = n.slice(0, -t.length);
  return base.length >= 4 ? { curva: `${base}C`, talle: desc } : null;
}
/** La descripción sin el talle del final: «TH BOARD SHORT SKATEMAG AMARILLO SMALL» → «… AMARILLO». */
const sinTalleDesc = (descripcion: string) => String(descripcion ?? '')
  .replace(/[!.:;,]+\s*$/, '').replace(/\s+(EXTRA\s*L\w*|SMAL\w*|MEDI\w*|LARG\w*|XXL|XL|S|M|L|\d{2}(\s*\/\s*\d{2})?)\s*$/i, '').trim();

// ---------------------------------------------------------------------------
// COLORES ESCRITOS A MANO
// ---------------------------------------------------------------------------
/** «Verde militar» → «VERDE-MILITAR»; «Azul (celeste» → «AZUL-CELESTE». */
export const slugColorUllua = (color: string) => norm(color).replace(/[^A-Z]+/g, '-').replace(/^-+|-+$/g, '');
const RE_CODIGO_COLOR = /^([A-Z0-9]*\d[A-Z0-9]*)-((?:[A-Z]+-)*[A-Z]{2,})$/;
/** El código de un color repartido a mano: «7654-NEGRO-MUJER» → { base: '7654', color: 'NEGRO', mujer: true }. */
export function colorDeCodigoUllua(codigo: string): { base: string; color: string; mujer: boolean } | null {
  const m = RE_CODIGO_COLOR.exec(String(codigo ?? '').toUpperCase().trim());
  if (!m) return null;
  const mujer = /(^|-)MUJER$/.test(m[2]);
  const color = mujer ? m[2].replace(/-?MUJER$/, '') : m[2];
  return color ? { base: m[1], color, mujer } : null;
}
/** Código de un color: «7654» + «Negro» (+ mujer) → «7654-NEGRO-MUJER». */
export const codigoColorUllua = (codigo: string, color: string, mujer: boolean) => `${codigo.toUpperCase().replace(/\s+/g, '')}-${slugColorUllua(color)}${mujer ? '-MUJER' : ''}`;

/** «S1 M2 L2 XL1» (o «1S 2M…») → la curva; vacío si no se entiende. */
function curvaEscrita(texto: string): TalleCurva[] {
  const tokens = norm(texto).replace(/[,;]/g, ' ').split(' ').filter(Boolean);
  const out: TalleCurva[] = [];
  for (const t of tokens) {
    let m = RE_TALLE_N.exec(t);
    if (m) { out.push({ talle: talleFamily(m[1]), cantidad: Number(m[2]) }); continue; }
    m = RE_N_TALLE.exec(t);
    if (m) { out.push({ talle: m[2], cantidad: Number(m[1]) }); continue; }
    return [];
  }
  if (out.some((t, k) => out.findIndex((x) => x.talle === t.talle) !== k)) return [];
  return out.filter((t) => t.cantidad > 0);
}

/**
 * Reparte un renglón por los colores escritos a mano. Devuelve los renglones de cada color, o null (con el motivo en
 * «dudas») si no se puede: curva que no se entiende, colores sin número que no se pueden deducir, o colores que no
 * suman lo que dice el papel. Un color sin número cuenta 1 curva solo si así da justo el total escrito del bloque
 * (o, sin total, si así da justo lo del papel).
 */
export function repartirColoresUllua(r: RenglonDocUllua, precioSinIva: number, dudas: string[]): RenglonFamily[] | null {
  const codigo = String(r.codigo ?? '').toUpperCase().replace(/\s+/g, '');
  const grupos = (r.grupos ?? []).filter((g) => g.colores?.length);
  if (!grupos.length) return null;
  const deCurva = esCodigoCurva(codigo);
  const base = sinCurva(r.descripcion).replace(/\b(WOMAN|WOMEN|WMNS|MUJER|DAMA|HOMBRE|MEN|MAN)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const leido = grupos.map((g) => `${g.grupo === 'mujer' ? 'Mujer' : g.grupo === 'hombre' ? 'Hombre' : 'Sin título'}${g.curva ? ` (${g.curva})` : ''}${g.total ? ` ${g.total}` : ''}: ${g.colores.map((c) => `${c.color} ${c.curvas || '?'}`).join(', ')}`).join(' · ');
  const falla = (motivo: string) => { dudas.push(`${codigo}: no pude repartir los colores escritos a mano (${leido}): ${motivo} Escribí un renglón por color en «✏️ Ver o corregir» (por ejemplo ${codigo}-NEGRO-MUJER S/3 M/6 L/6 XL/3).`); return null; };
  const sinNumero: { g: number; c: number }[] = [];
  const curvasDe: TalleCurva[][] = [];
  let unidades = 0, curvasTotal = 0;
  for (const [k, g] of grupos.entries()) {
    const c = curvaEscrita(g.curva);
    if (!c.length) return falla(`no entiendo la curva${g.curva ? ` «${g.curva}»` : ''} del bloque ${g.grupo || k + 1}.`);
    curvasDe.push(c);
    const u = unidadesCurva(c);
    const conocidas = g.colores.reduce((s, x) => s + (x.curvas || 0), 0);
    const faltan = g.colores.map((x, i) => ({ g: k, c: i, n: x.curvas })).filter((x) => !x.n);
    if (faltan.length && g.total) {
      if (g.total !== (conocidas + faltan.length) * u) return falla(`${faltan.map((x) => g.colores[x.c].color).join(', ')} no tiene(n) número y con 1 curva cada uno no da el total escrito (${g.total}).`);
    }
    if (!faltan.length && g.total && g.total !== conocidas * u) return falla(`el bloque ${g.grupo || k + 1} suma ${conocidas * u} u. y dice ${g.total}.`);
    sinNumero.push(...faltan);
    unidades += (conocidas + faltan.length) * u;
    curvasTotal += conocidas + faltan.length;
  }
  const delPapel = Math.round(Number(r.cantidad) || 0);
  if (deCurva ? curvasTotal !== delPapel : unidades !== delPapel) return falla(`los colores suman ${deCurva ? `${curvasTotal} curvas` : `${unidades} u.`} y el papel dice ${delPapel}.`);
  const porCodigo = new Map<string, RenglonFamily>();
  for (const [k, g] of grupos.entries()) {
    const mujer = g.grupo === 'mujer';
    const c = curvasDe[k];
    const u = unidadesCurva(c);
    const precioMayor = precioSinIva > 0 ? cent(deCurva ? precioSinIva / u : precioSinIva) : 0;
    for (const x of g.colores) {
      const slug = slugColorUllua(x.color);
      if (!slug) return falla(`no entiendo el color «${x.color}».`);
      const n = x.curvas || 1;
      const cod = codigoColorUllua(codigo, x.color, mujer);
      const ya = porCodigo.get(cod);
      const talles = c.map((t) => ({ talle: t.talle, cantidad: t.cantidad * n }));
      if (ya) {
        for (const t of talles) { const y = ya.talles.find((z) => z.talle === t.talle); if (y) y.cantidad += t.cantidad; else ya.talles.push(t); }
        ya.cantidad += n * u;
        dudas.push(`${cod}: el color está dos veces en lo escrito a mano; se sumaron.`);
        continue;
      }
      porCodigo.set(cod, { codigo: cod, descripcion: `${base}${mujer ? ' MUJER' : ''} ${slug.replace(/-/g, ' ')}`, precioMayor, precioPublico: 0, cantidad: n * u, talles });
    }
  }
  const sinN = sinNumero.map((x) => grupos[x.g].colores[x.c].color);
  dudas.push(`${codigo}: lo repartí por los colores escritos a mano, un producto por color (${leido}).${sinN.length ? ` ${sinN.join(', ')} no tiene(n) número: puse 1 curva cada uno.` : ''} Revisalo antes de cargar.`);
  return [...porCodigo.values()];
}

/**
 * Pasa el remito o la factura a la entrega: talles = curva × cantidad de curvas, precio c/u sin IVA en
 * «precioMayor» (de ahí sale el costo, − 15%). Controla las cuentas del papel y avisa lo que no cierra.
 */
export function entregaDeDocumentoUllua(doc: DocumentoUllua, hoy: string): { entrega: Omit<EntregaFamily, 'id'>; avisos: string[] } {
  const dudas = [...(doc.dudas ?? [])];
  const avisos: string[] = [];
  const conIva = doc.tipo === 'remito';
  const porCodigo = new Map<string, RenglonFamily>();
  const sueltas = new Map<string, string[]>();
  for (const r of doc.renglones) {
    const leido = String(r.codigo ?? '').toUpperCase().replace(/\s+/g, '');
    if (!leido) continue;
    const codigoPapel = ceroUllua(leido);
    if (codigoPapel !== leido) avisos.push(`Leí «${leido}»: tomé la O como cero (${codigoPapel}).`);
    const suelta = r.grupos?.length ? null : talleSueltoUllua(codigoPapel, r.descripcion);
    const codigo = suelta?.curva ?? codigoPapel;
    if (suelta) sueltas.set(codigo, [...(sueltas.get(codigo) ?? []), codigoPapel]);
    const curvas = Number(r.cantidad) || 0;
    if (!(curvas > 0)) { dudas.push(`${codigo}: no tiene cantidad.`); continue; }
    if (!Number.isInteger(curvas)) dudas.push(`${codigo}: la cantidad ${curvas} no es entera.`);
    if (r.precio > 0 && r.total > 0 && !casi(r.precio * curvas, r.total)) dudas.push(`${codigo}: ${curvas} × ${fmt(r.precio)} no da el total del renglón (${fmt(r.total)}).`);
    const precioSinIva = conIva ? r.precio / IVA : r.precio;
    const deCurva = !suelta && esCodigoCurva(codigo);
    const lc = deCurva ? leerCurva(r.descripcion) : { talles: [], como: 'desconocida' as const, leido: '' };
    const unidadesPorCurva = deCurva ? unidadesCurva(lc.talles) : 1;
    if (deCurva && lc.como === 'completada') dudas.push(`${codigo}: la curva está cortada en el papel (se lee «${lc.leido || 'CURVA'}…»): usé ${fmtCurva(lc.talles)}. Revisala.`);
    if (deCurva && lc.como === 'supuesta') dudas.push(`${codigo}: la descripción no trae la curva: usé la de siempre${esMujer(r.descripcion) ? ' de mujer' : ''}, ${fmtCurva(lc.talles)}. Revisala.`);
    if (deCurva && lc.como === 'desconocida') dudas.push(`${codigo}: no pude saber la curva (se lee «${lc.leido || '?'}»). Escribí los talles y el precio c/u sin IVA (la curva sin IVA sale ${fmt(cent(precioSinIva))}, dividila por las unidades) en «✏️ Ver o corregir».`);
    const talles = suelta ? [{ talle: suelta.talle, cantidad: Math.round(curvas) }]
      : deCurva ? lc.talles.map((t) => ({ talle: t.talle, cantidad: t.cantidad * Math.round(curvas) })) : [];
    const cantidad = suelta ? Math.round(curvas) : deCurva ? (talles.length ? talles.reduce((s, t) => s + t.cantidad, 0) : 0) : Math.round(curvas);
    const precioMayor = suelta ? (precioSinIva > 0 ? cent(precioSinIva) : 0)
      : precioSinIva > 0 && unidadesPorCurva > 0 ? cent(precioSinIva / unidadesPorCurva) : 0;
    if (!(precioSinIva > 0)) dudas.push(`${codigo}: sin precio.`);
    const colores = r.grupos?.length ? repartirColoresUllua(r, precioSinIva, dudas) : null;
    if (colores) {
      for (const c of colores) {
        if (porCodigo.has(c.codigo)) { dudas.push(`${c.codigo} está dos veces: revisalo en «✏️ Ver o corregir».`); continue; }
        porCodigo.set(c.codigo, c);
      }
      continue;
    }
    const renglon: RenglonFamily = { codigo, descripcion: suelta ? sinTalleDesc(r.descripcion) : sinCurva(r.descripcion), precioMayor, precioPublico: 0, cantidad, talles };
    const ya = porCodigo.get(codigo);
    if (ya) {
      if (ya.precioMayor > 0 && precioMayor > 0 && !casi(ya.precioMayor, precioMayor)) dudas.push(`${codigo}: los talles tienen precios c/u distintos (${fmt(ya.precioMayor)} y ${fmt(precioMayor)}): usé ${fmt(ya.precioMayor)}. Revisalo.`);
      const repetido = talles.some((t) => ya.talles.some((y) => talleFamily(y.talle) === talleFamily(t.talle)));
      if (!suelta || repetido) avisos.push(`${codigo} está dos veces en ${doc.tipo === 'remito' ? 'el remito' : 'la factura'}: se sumaron las cantidades.`);
      for (const t of talles) {
        const x = ya.talles.find((y) => talleFamily(y.talle) === talleFamily(t.talle));
        if (x) x.cantidad += t.cantidad; else ya.talles.push({ ...t });
      }
      ya.cantidad += cantidad;
      continue;
    }
    porCodigo.set(codigo, renglon);
  }
  for (const [codigo, papel] of sueltas) {
    avisos.push(`${[...new Set(papel)].join(', ')}: ${papel.length > 1 ? 'son talles sueltos' : 'es un talle suelto'} de ${codigo} (el talle va pegado al código): se carga${papel.length > 1 ? 'n' : ''} en ese artículo.`);
  }
  const suma = doc.renglones.reduce((s, r) => s + (Number(r.total) || 0), 0);
  if (doc.tipo === 'factura') {
    if (doc.subtotal > 0 && !casi(suma, doc.subtotal, 2)) dudas.push(`Los renglones suman ${fmt(suma)} y el subtotal de la factura dice ${fmt(doc.subtotal)}.`);
    if (doc.subtotal > 0 && doc.iva > 0 && !casi(doc.subtotal * 0.21, doc.iva, 2)) dudas.push(`El IVA (${fmt(doc.iva)}) no es el 21% del subtotal (${fmt(cent(doc.subtotal * 0.21))}).`);
    if (doc.subtotal > 0 && doc.total > 0 && doc.iva > 0 && !casi(doc.subtotal + doc.iva, doc.total, 2)) dudas.push(`Subtotal + IVA (${fmt(doc.subtotal + doc.iva)}) no da el total (${fmt(doc.total)}): puede tener percepciones.`);
  } else if (doc.total > 0 && !casi(suma, doc.total, 2)) dudas.push(`Los renglones suman ${fmt(suma)} y el total del remito dice ${fmt(doc.total)}.`);
  if (!porCodigo.size) throw new Error(`No encontré artículos en ${doc.tipo === 'remito' ? 'el remito' : 'la factura'}.`);
  if (!doc.fecha) avisos.push('El papel no trae la fecha (o no se leyó): se usó la de hoy (se puede corregir).');
  const nombre = doc.tipo === 'remito' ? `Remito ${doc.numero || ''}`.trim() : `Factura ${doc.numero || ''}`.trim();
  avisos.push(conIva
    ? 'Es un remito: los precios traen IVA, así que los dividí por 1,21.'
    : 'Es una factura: los precios ya vienen sin IVA.');
  return {
    entrega: {
      nombre, fecha: doc.fecha || hoy, origen: 'foto', renglones: [...porCodigo.values()], dudas,
      documento: { tipo: doc.tipo, numero: doc.numero, remito: doc.tipo === 'remito' ? doc.numero : doc.remito, total: doc.total || 0 },
    },
    avisos,
  };
}

// ---------------------------------------------------------------------------
// SHOPIFY: reconocer los productos del código
// ---------------------------------------------------------------------------
/** El código sin la C de la curva ni guiones: 580580C → 580580, 5101-A80C → 5101A80, 251451 → 251451. */
export function baseUllua(codigo: string): string {
  const c = alnum(codigo);
  if (colorDeCodigoUllua(codigo)) return c;
  return esCodigoCurva(codigo) ? c.slice(0, -1) : c;
}
const RE_TALLE_SKU = /^(XXS|XS|S|M|L|XL|XXL|XXXL|2XL|3XL|TU|U)$/;

/**
 * El SKU es de ese código: el código sin la C y el talle (580580S, 5101a80s, 5104'A80S, 3362!01!S), el código solo,
 * o el código con la C y un separador (910280C.NEG.36.37). 5101 no es de 510101S.
 */
export function skuEsDeUllua(sku: string, codigo: string): boolean {
  // La O y el 0 son iguales (la foto lee «58008OXL» por 580080XL).
  const base = baseUllua(codigo).replace(/O/g, '0');
  const n = alnum(sku).replace(/O/g, '0');
  if (!base || !n.startsWith(base)) return false;
  const resto = n.slice(base.length);
  if (!resto || RE_TALLE_SKU.test(resto)) return true;
  if (!resto.startsWith('C')) return false;
  if (resto === 'C') return true;
  // «910280C.NEG…»: después de la C viene un separador en el SKU original.
  const up = String(sku).toUpperCase();
  let vistos = 0;
  for (let i = 0; i < up.length; i++) {
    if (/[A-Z0-9]/.test(up[i])) vistos++;
    if (vistos === base.length + 1) return i + 1 < up.length && !/[A-Z0-9]/.test(up[i + 1]);
  }
  return false;
}

/** La etiqueta del código (580580C, 5162a01c para 5162-A01C). */
export function etiquetaEsDeUllua(etiquetas: string[] | undefined, codigo: string): boolean {
  const c = alnum(codigo);
  const base = baseUllua(codigo);
  return !!c && (etiquetas ?? []).some((t) => { const x = alnum(t); return x === c || (esCodigoCurva(codigo) && x === base); });
}

/** Búsqueda de Shopify: SKU que empieza con los números del código o etiqueta igual al código. */
export function busquedaUllua(codigos: string[]): string {
  return codigos.map((c) => {
    if (colorDeCodigoUllua(c)) return `sku:${c.toUpperCase()}* OR tag:"${c.toUpperCase()}"`;
    const numeros = /^\d+/.exec(alnum(c))?.[0] || baseUllua(c);
    const tags = [...new Set([c.toUpperCase(), `${baseUllua(c)}${esCodigoCurva(c) ? 'C' : ''}`])];
    return [`sku:${numeros}*`, ...tags.map((t) => `tag:"${t}"`)].join(' OR ');
  }).join(' OR ');
}

// ---------------------------------------------------------------------------
// ALTAS: título, marca, tipo, precio
// ---------------------------------------------------------------------------
interface Marca { vendor: string; nombre: string; etiqueta: string }
const MARCAS: [RegExp, Marca][] = [
  [/^(TH|THRASHER)\b/, { vendor: 'THRASHER', nombre: 'Thrasher', etiqueta: 'thrasher' }],
  [/^(SP|SPITFIRE)\b/, { vendor: 'Spitfire', nombre: 'Spitfire', etiqueta: 'spitfire' }],
  [/^GOODD? GOD\b|^GOOD\b/, { vendor: 'Good', nombre: 'Good', etiqueta: 'good' }],
  [/^DTS\b/, { vendor: 'DTS', nombre: 'DTS', etiqueta: 'dts' }],
  [/^PIZZA\b/, { vendor: 'Pizza', nombre: 'Pizza', etiqueta: 'pizza' }],
];
interface Tipo { re: RegExp; prefijo: string; productType: string; etiquetas: string[]; gramos: number }
const ROPA = ['Indumentaria', 'Ropa'];
const TIPOS: Tipo[] = [
  { re: /\b(HOODIE|CANGURO)\b/, prefijo: 'Buzo', productType: 'Buzos', etiquetas: [...ROPA, 'Buzos', 'buzo canguro'], gramos: 600 },
  { re: /\b(CREW|CREWNECK|CUELLO REDONDO|BUZO|SWEAT)\b/, prefijo: 'Buzo', productType: 'Buzos', etiquetas: [...ROPA, 'Buzos'], gramos: 600 },
  { re: /\bLONG SLEEVE\b|\bMANGA LARGA\b/, prefijo: 'Remera Manga Larga', productType: 'Remeras', etiquetas: [...ROPA, 'remeras'], gramos: 300 },
  { re: /\b(T-?SHIRT|TEE|REMMERA|REMERA)\b/, prefijo: 'Remera', productType: 'Remeras', etiquetas: [...ROPA, 'remeras'], gramos: 300 },
  { re: /\bMUSCULOSA\b|\bTANK\b/, prefijo: 'Musculosa', productType: 'Musculosas', etiquetas: ROPA, gramos: 250 },
  { re: /\bCAMISA\b/, prefijo: 'Camisa', productType: 'Camisas', etiquetas: ROPA, gramos: 350 },
  { re: /\bBOARD\b/, prefijo: 'Malla', productType: 'Bermudas', etiquetas: ROPA, gramos: 400 },
  { re: /\bJOGG(ING|ER)?\b/, prefijo: 'Pantalón Jogging', productType: 'Pantalones', etiquetas: [...ROPA, 'Pantalones'], gramos: 600 },
  { re: /\bSHORT\b/, prefijo: 'Short', productType: 'Short', etiquetas: ROPA, gramos: 400 },
  { re: /\bBOXER\b/, prefijo: 'Boxer', productType: 'Boxer', etiquetas: ROPA, gramos: 150 },
  { re: /\b(MEDIAS?|MEEDIAS|SOQUETES?|SOCKS)\b/, prefijo: 'Medias', productType: 'Medias', etiquetas: ['Accesorios', 'Medias'], gramos: 100 },
  { re: /\bSLIDER(E)?S\b|\bOJOTAS?\b/, prefijo: 'Ojota', productType: 'Ojotas', etiquetas: ['Calzado', 'Ojotas'], gramos: 500 },
  { re: /\bRI(N|Ñ)ONERA\b/, prefijo: 'Riñonera', productType: 'Riñoneras', etiquetas: ['Accesorios'], gramos: 300 },
  { re: /\bBANDANA\b/, prefijo: 'Bandana', productType: 'Bandanas', etiquetas: ['Accesorios'], gramos: 100 },
  { re: /\bCINTURON\b/, prefijo: 'Cinturón', productType: 'Cinturones', etiquetas: ['Accesorios'], gramos: 200 },
  { re: /\bBILLETERA\b/, prefijo: 'Billetera', productType: 'Billeteras', etiquetas: ['Accesorios'], gramos: 150 },
];
// Palabras del tipo que no van en el título (ya están en el prefijo) y ruido del papel.
const QUITAR = /\b(TH|THRASHER|SP|SPITFIRE|GOODD?|GOD|DTS|PIZZA|HOODIE|HOODIES|T-?SHIRT|TEE|REMMERA|REMERA|LONG SLEEVE|MEN|MAN|HOMBRE|WOMAN|WOMEN|WMNS|MUJER|MUSCULOSA|CAMISA|BOARD|JOGG(ING|ER)?|SHORT|BOXER|MEDIAS?|MEEDIAS|SOQUETES?|SOCKS|SLIDER(E)?S|OJOTAS?|RI(N|Ñ)ONERA|BANDANA|CINTURON|BILLETERA|CUELLO REDONDO|PACK)\b/g;
const COLORES: [RegExp, string][] = [
  [/\bMELANGE OSCURO\b/, 'GRIS OSCURO'], [/\bGRIS MELANGE\b/, 'GRIS MELANGE'], [/\bMELANGE\b/, 'GRIS MELANGE'],
  [/\bMARINO\b/, 'AZUL MARINO'], [/\bBLANCA\b/, 'BLANCO'], [/\bNEGRA\b/, 'NEGRO'], [/\bROJA\b/, 'ROJO'], [/\bAMARILLA\b/, 'AMARILLO'],
];
const capital = (w: string) => (/^(OG|BBQ|LSD|DTS|BTH|II|III)$/.test(w) ? w : /\d/.test(w) ? w.toUpperCase() : w.charAt(0) + w.slice(1).toLowerCase());

export function marcaUllua(descripcion: string): Marca | null {
  const d = norm(descripcion).replace(/^(\w+)-/, '$1 ');
  return MARCAS.find(([re]) => re.test(d))?.[1] ?? null;
}
export function tipoUllua(descripcion: string): Tipo | null {
  const d = norm(descripcion).replace(/^(\w+)-/, '$1 ');
  return TIPOS.find((t) => t.re.test(d)) ?? null;
}

/**
 * Título como los cargados a mano: «Tipo Marca Modelo [Mujer] Color».
 * «SP HOODIE OG CLASSIC MELANGE» → «Buzo Spitfire OG Classic Gris Melange»;
 * «TH T-SHIRT WOMEN SKATEMAG NEGRO» → «Remera Thrasher Skatemag Mujer Negro».
 */
export function tituloUllua(descripcion: string): string {
  let d = norm(sinCurva(descripcion)).replace(/^(\w+)-/, '$1 ');
  const marca = marcaUllua(d);
  const tipo = tipoUllua(d);
  const mujer = esMujer(d);
  const crew = /\bCREW(NECK)?\b|\bCUELLO REDONDO\b/.test(d) && !/\bHOODIE\b/.test(d);
  for (const [re, x] of COLORES) d = d.replace(re, x);
  const palabras = d.replace(QUITAR, ' ').replace(/\bCREW(NECK)?\b/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  // El color va al final (después de «Mujer»): las palabras de color del final.
  const COLOR = /^(NEGRO|BLANCO|GRIS|MELANGE|OSCURO|AZUL|MARINO|AMARILLO|ROJO|VERDE|ROSA|NARANJA|VIOLETA|CELESTE|BEIGE|MARRON|BORDO|TURQUESA|FRANCIA|CAMUFLADO|MILITAR|LILA|FUCSIA|CHOCOLATE|CRUDO|NATURAL)$/;
  let k = palabras.length;
  while (k > 0 && COLOR.test(palabras[k - 1])) k--;
  const modelo = palabras.slice(0, k).map(capital), color = palabras.slice(k).map(capital);
  return [tipo?.prefijo ?? '', marca?.nombre ?? '', ...(crew ? ['Crew'] : []), ...modelo, ...(mujer ? ['Mujer'] : []), ...color].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

/** Precio de venta sugerido: c/u sin IVA × 2 al 999 más cercano (22.500 → 44.999; 50.000 → 99.999). */
export function precioUllua(precioSinIva: number): number {
  if (!(precioSinIva > 0)) return 0;
  return Math.max(999, Math.round((precioSinIva * 2) / 1000) * 1000 - 1);
}
/** Costo = c/u sin IVA − 15%, con centavos (22.500 → 19.125). Igual que Family. */
export const costoUllua = costoFamily;

/** SKU de una variante nueva: código sin la C ni guiones + talle (580580C, M → 580580M). */
export const skuUllua = (codigo: string, talle: string) => {
  const t = talle === 'Default Title' ? '' : talleAlta(talle).replace(/[^A-Z0-9]/g, '');
  // Color repartido a mano: «7654-NEGRO-MUJER» + S → «7654-NEGRO-MUJER-S» (gax, 18-dic-2026).
  if (colorDeCodigoUllua(codigo)) return `${codigo.toUpperCase()}${t ? `-${t}` : ''}`;
  return `${baseUllua(codigo)}${t}`;
};

/** Ropa que va por talles: sin talles no se carga (sería un producto de talle único con todo). */
const CON_TALLES = ['Buzos', 'Remeras', 'Musculosas', 'Camisas', 'Bermudas', 'Pantalones', 'Short', 'Boxer'];

/** Título de un color repartido a mano: «Musculosa DTS Lisa Mujer» + «Verde Militar». */
export function tituloColorUllua(descripcion: string, codigo: string): string {
  const cc = colorDeCodigoUllua(codigo);
  if (!cc) return tituloUllua(descripcion);
  const color = cc.color.replace(/-/g, ' ');
  let d = norm(sinCurva(descripcion));
  if (d.endsWith(` ${color}`)) d = d.slice(0, -color.length - 1);
  if (cc.mujer && !esMujer(d)) d += ' MUJER';
  return `${tituloUllua(d)} ${color.split(' ').map(capital).join(' ')}`.trim();
}

/** Opción «crear producto nuevo» de un artículo de Ullua. */
export function altaUllua(r: RenglonFamily): OpcionCarga {
  const cc = colorDeCodigoUllua(r.codigo);
  const titulo = tituloColorUllua(r.descripcion, r.codigo);
  const avisos: string[] = [];
  const base = { clave: 'alta', etiqueta: `Crear producto nuevo «${titulo}»`, avisos };
  if (esCodigoCurva(r.codigo) && !r.talles.length) return { ...base, accion: null, bloqueo: 'No sé la curva (los talles) ni, por eso, el precio c/u: escribí los talles y el precio c/u sin IVA en «✏️ Ver o corregir».' };
  if (!(r.precioMayor > 0)) return { ...base, accion: null, bloqueo: 'Falta el precio: no puedo calcular el costo ni el precio de venta. Corregilo en «✏️ Ver o corregir».' };
  const tipoRopa = tipoUllua(r.descripcion);
  if (!r.talles.length && tipoRopa && CON_TALLES.includes(tipoRopa.productType)) return { ...base, accion: null, bloqueo: `Es ${tipoRopa.prefijo.toLowerCase()} y no tiene talles: escribí los talles${esCodigoCurva(r.codigo) ? '' : ' (o un renglón por color, por ejemplo ' + r.codigo + '-NEGRO S/1 M/2 L/3 XL/2)'} en «✏️ Ver o corregir».` };
  const variantes = r.talles.length
    ? r.talles.map((t) => ({ talle: talleAlta(t.talle), sku: skuUllua(r.codigo, t.talle), cantidad: t.cantidad }))
    : [{ talle: 'Default Title', sku: baseUllua(r.codigo), cantidad: r.cantidad }];
  const repetidos = variantes.filter((v, i) => variantes.findIndex((x) => x.talle === v.talle) !== i).map((v) => v.talle);
  if (repetidos.length) return { ...base, accion: null, bloqueo: `El talle ${[...new Set(repetidos)].join(', ')} está dos veces.` };
  const marca = marcaUllua(r.descripcion);
  const tipo = tipoUllua(r.descripcion);
  if (!marca) avisos.push(`No reconozco la marca en «${r.descripcion}»: se crea con la marca «Ullua». Cambiala en Shopify si corresponde.`);
  if (!tipo) avisos.push(`No conozco el tipo de producto de «${r.descripcion}»: revisá el título y el tipo.`);
  const ordenados = variantes.slice().sort((a, b) => ORDEN.indexOf(a.talle) - ORDEN.indexOf(b.talle));
  return {
    ...base,
    accion: {
      tipo: 'alta', titulo, productType: tipo?.productType ?? 'Indumentaria',
      etiquetas: [r.codigo, ...(cc ? [cc.base] : []), ...(tipo?.etiquetas ?? ROPA), ...(marca ? [marca.etiqueta] : [])],
      gramos: tipo?.gramos ?? 400, precio: precioUllua(r.precioMayor), costo: costoUllua(r.precioMayor), vendor: marca?.vendor ?? 'Ullua',
      variantes: ordenados, ...(r.talles.length ? {} : { opcion: 'Title' }), precioEditable: true, precioBase: r.precioMayor,
    },
  };
}

export const ULLUA: Marketplace = {
  id: 'ullua', nombre: 'Ullua', sucursal: SUCURSAL_ULLUA, consultaNombre: null,
  busqueda: busquedaUllua,
  esDelCodigo: (sku, etiquetas, codigo) => skuEsDeUllua(sku, codigo) || etiquetaEsDeUllua(etiquetas, codigo),
  alta: altaUllua,
  costoEsperado: (r) => (r.precioMayor > 0 ? costoUllua(r.precioMayor) : null),
  precioEsperado: (r) => (r.precioMayor > 0 ? precioUllua(r.precioMayor) : null),
  talleDelSku: true,
};
