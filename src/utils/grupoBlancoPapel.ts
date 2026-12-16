// ============================================================================
// GRUPO BLANCO / Calzados Blanco SA — Timberland (16-dic-2026, pedido de gax)
// ----------------------------------------------------------------------------
// La factura, el remito y la nota de crédito llegan en PAPEL: se sacan fotos y se transcriben
// (api/leer-remito, tipo «grupoblanco»). Cada modelo viene en dos renglones:
//   · producto …0010 = la fila de los talles CHICOS de la curva,
//   · producto …0020 = la fila de los talles GRANDES.
// Cada renglón dice cuántas curvas («cv») y cuántos pares trae cada una («Un.x Cv.», 6), y debajo el detalle
// «Timberland / CUERO / DK GREEN NUBUCK W CAMO / 39/45-1 2 2 1»: el rango de talles y los pares de esa fila.
// Curva de hombre (gax: «siempre va a entrar así»): 39×1 40×2 41×2 42×3 43×2 44×1 45×1. Fila 0010 = 39×1 40×2
// 41×2 42×1; fila 0020 = 42×2 43×2 44×1 45×1 (el 42 se reparte entre las dos filas).
// Precio = lista de la factura (antes de la bonificación del 20%). gax: «el margen es antes, se calcula antes
// de la bonificación»: venta = lista × 1,90 (≈ 49% de margen), costo = lista × 0,80 con centavos.
// ============================================================================
import type { Factura, NotaCredito, Remito, RenglonFactura, RenglonNotaCredito, RenglonRemito, TalleCantidad } from './controlFacturas';
import { claveCodigo } from './controlFacturas';
import { redondear2 } from './syncLogic';

/** Un renglón tal como lo devuelve la lectura de la foto (server/remito.js, normalizarGrupoBlanco). */
export interface RenglonGB {
  producto: string;
  codigo: string;
  descripcion: string;
  detalle: string;
  curvas: number;
  unidadesPorCurva: number;
  precio: number;
  bonificacion: number;
  importe: number;
}
export interface ComprobanteGB {
  tipo: 'factura' | 'remito' | 'nota de credito';
  numero: string;
  fecha: string;
  remito: string;
  aplicadaA: string;
  renglones: RenglonGB[];
  totalCurvas: number;
  totalUnidades: number;
  subtotal: number;
  iva: number;
  percepciones: number;
  total: number;
  dudas: string[];
}

/** Markup de Grupo Blanco sobre la lista (antes de la bonificación). */
export const MARKUP_GB = 1.9;
export const BONIF_GB = 20;
/** Venta = lista × 1,90, al terminado en 900 más cercano (152.631,05 → 289.900). */
export const precioGrupoBlanco = (lista: number) => Math.max(900, Math.round(lista * MARKUP_GB / 1000) * 1000 - 100);
/** Costo = lista − la bonificación de la factura (20% si no la trae), con centavos. */
export const costoGrupoBlanco = (lista: number, bonificacion = BONIF_GB) => redondear2(lista * (1 - (bonificacion || 0) / 100));

/** Las dos filas de la curva de hombre (juntas: 39×1 40×2 41×2 42×3 43×2 44×1 45×1, siempre la misma). */
const CURVA_FILA: Record<string, TalleCantidad[]> = {
  '0010': [{ talle: '39', cantidad: 1 }, { talle: '40', cantidad: 2 }, { talle: '41', cantidad: 2 }, { talle: '42', cantidad: 1 }],
  '0020': [{ talle: '42', cantidad: 2 }, { talle: '43', cantidad: 2 }, { talle: '44', cantidad: 1 }, { talle: '45', cantidad: 1 }],
};

/** «0010» o «0020»: las cuatro últimas cifras del producto interno. */
export const filaDe = (producto: string) => String(producto || '').replace(/\D/g, '').slice(-4);

/** Color escrito en el detalle («Timberland / CUERO / DK GREEN NUBUCK W CAMO / 39/45-1 2 2 1»). */
export function colorDeDetalle(detalle: string): string {
  const partes = String(detalle || '').split('/').map((x) => x.trim()).filter(Boolean);
  // El rango «39/45-1 2 2 1» también tiene una barra: se descartan las partes que son números.
  const texto = partes.filter((x) => !/^\d/.test(x));
  return texto.length >= 3 ? texto[texto.length - 1] : '';
}

/**
 * Talles de UNA curva de ese renglón. Lee el detalle «39/45-1 2 2 1»: fila 0010 desde el talle más chico del rango,
 * fila 0020 hasta el más grande. Si no se entiende y es la curva de hombre de 6 pares, usa la fila conocida (con aviso).
 */
export function curvaRenglon(r: RenglonGB): { talles: TalleCantidad[]; aviso?: string } | null {
  const fila = filaDe(r.producto);
  const m = /(\d{2})\s*\/\s*(\d{2})\s*-\s*([\d\s]+)$/.exec(String(r.detalle || '').trim());
  if (m) {
    const lo = Number(m[1]), hi = Number(m[2]);
    const cantidades = m[3].trim().split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n >= 0);
    const n = cantidades.length;
    const suma = cantidades.reduce((s, x) => s + x, 0);
    const porCv = r.unidadesPorCurva || suma;
    // Hombre 39/45 (16-dic-2026, gax: «es 1 en 39, 2 en 40, 2 en 41, 3 en 42, 2 en 43, 1 en 44 y 1 en 45. Siempre así»):
    // la curva es fija. Los números del detalle no se usan (leídos así daban 43×3 y 42×1).
    // El rango impreso por fila no siempre es «39/45» (o la foto lo lee distinto): cualquier rango de hombre (desde 39 o
    // hasta 44 o más) va con la curva fija. Mujer (35/40) sigue saliendo del detalle.
    if ((lo >= 39 || hi >= 44) && (fila === '0010' || fila === '0020') && (r.unidadesPorCurva === 6 || !r.unidadesPorCurva)) {
      return { talles: CURVA_FILA[fila].map((t) => ({ ...t })) };
    }
    if (n && lo < hi && n <= hi - lo + 1 && suma === porCv && (fila === '0010' || fila === '0020')) {
      const desde = fila === '0010' ? lo : hi - n + 1;
      const talles = cantidades.map((q, i) => ({ talle: String(desde + i), cantidad: q })).filter((t) => t.cantidad > 0);
      const hombre = lo === 39 && hi === 45;
      return hombre ? { talles } : { talles, aviso: `${r.codigo}: talles ${lo} a ${hi} (no es la curva de hombre): deducidos del detalle, revisalos.` };
    }
  }
  if ((fila === '0010' || fila === '0020') && (r.unidadesPorCurva === 6 || !r.unidadesPorCurva)) {
    return { talles: CURVA_FILA[fila].map((t) => ({ ...t })), aviso: `${r.codigo}: no se leyó el detalle de talles de la fila ${fila}; se usa la curva de hombre (${CURVA_FILA[fila].map((t) => `${t.talle}×${t.cantidad}`).join(' ')}).` };
  }
  return null;
}

const unidadesRenglon = (r: RenglonGB) => Math.round((r.curvas || 0) * (r.unidadesPorCurva || 0));
const fmt = (n: number) => `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const c = (n: number) => Math.round(n * 100);

/** Suma talles (multiplicados por las curvas) en un mapa por talle. */
function sumarTalles(dest: Map<string, number>, talles: TalleCantidad[], curvas: number) {
  for (const t of talles) dest.set(t.talle, (dest.get(t.talle) ?? 0) + Math.round(t.cantidad * curvas));
}
const tallesDe = (m: Map<string, number>): TalleCantidad[] =>
  [...m].filter(([, q]) => q > 0).sort((a, b) => Number(a[0]) - Number(b[0])).map(([talle, cantidad]) => ({ talle, cantidad }));

/** Descripción del modelo con su color: «EURO SPRINT · DK GREEN NUBUCK W CAMO». */
const descripcionDe = (r: RenglonGB) => [r.descripcion, colorDeDetalle(r.detalle)].filter(Boolean).join(' · ');

/** Revisa cada renglón: curvas × pares × precio − bonificación = importe. */
function controlarRenglones(renglones: RenglonGB[], avisos: string[]) {
  let neto = 0;
  for (const r of renglones) {
    const u = unidadesRenglon(r);
    if (!(u > 0)) avisos.push(`${r.codigo} (fila ${filaDe(r.producto) || '?'}): no se leyeron las curvas o los pares por curva. Revisá la foto.`);
    if (r.precio > 0 && r.importe > 0) {
      const calc = u * r.precio * (1 - (r.bonificacion || 0) / 100);
      if (Math.abs(c(calc) - c(r.importe)) > 100) avisos.push(`${r.codigo}: ${r.curvas} cv × ${r.unidadesPorCurva} × ${fmt(r.precio)} − ${r.bonificacion}% da ${fmt(calc)} y el papel dice ${fmt(r.importe)}. Revisá la foto.`);
    }
    neto += r.importe || 0;
  }
  return neto;
}

/** Agrupa los renglones por código (las dos filas del mismo modelo), con el mismo precio y bonificación. */
function agrupar(renglones: RenglonGB[]): { codigo: string; descripcion: string; precio: number; bonificacion: number; unidades: number; importe: number; talles: Map<string, number>; sinTalles: boolean }[] {
  const out: ReturnType<typeof agrupar> = [];
  for (const r of renglones) {
    const k = claveCodigo(r.codigo);
    let g = out.find((x) => claveCodigo(x.codigo) === k && Math.abs(x.precio - r.precio) < 0.01 && x.bonificacion === r.bonificacion);
    if (!g) {
      g = { codigo: r.codigo, descripcion: descripcionDe(r), precio: r.precio, bonificacion: r.bonificacion || BONIF_GB, unidades: 0, importe: 0, talles: new Map(), sinTalles: false };
      out.push(g);
    }
    g.unidades += unidadesRenglon(r);
    g.importe += r.importe || 0;
    const cur = curvaRenglon(r);
    if (cur) sumarTalles(g.talles, cur.talles, r.curvas || 0);
    else g.sinTalles = true;
  }
  return out;
}

const sumarDias = (iso: string, dias: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

/** Número «0023-00067567» (el papel a veces trae «A 0023-00067567» o sin guion). */
export function numeroGrupoBlanco(s: string): string {
  // La nota de crédito lo escribe con ceros de más: «Fac A 0023 000000067626».
  const m = /(\d{4})\s*-?\s*(\d{8,12})(?!\d)/.exec(String(s || ''));
  if (!m) return String(s || '').trim();
  const resto = m[2].length > 8 && /^0+$/.test(m[2].slice(0, m[2].length - 8)) ? m[2].slice(-8) : m[2];
  return `${m[1]}-${resto}`;
}

/** Avisos comunes de la foto: dudas, y la cuenta de pares y curvas contra los totales impresos. */
function avisosComunes(comp: ComprobanteGB, avisos: string[]) {
  avisos.push(...(comp.dudas ?? []).map((d) => `Duda al leer la foto: ${d}`));
  const unidades = comp.renglones.reduce((s, r) => s + unidadesRenglon(r), 0);
  const curvas = comp.renglones.reduce((s, r) => s + (r.curvas || 0), 0);
  if (comp.totalUnidades && comp.totalUnidades !== unidades) avisos.push(`Los renglones suman ${unidades} pares y el papel dice ${comp.totalUnidades}: puede faltar un renglón o haber un número mal leído.`);
  if (comp.totalCurvas && Math.abs(comp.totalCurvas - curvas) > 0.01) avisos.push(`Los renglones suman ${curvas} curvas y el papel dice ${comp.totalCurvas}.`);
  if (!numeroGrupoBlanco(comp.numero)) avisos.push('No se leyó el número: escribilo a mano.');
}

/** Factura en foto → factura del control. Un renglón por modelo (las dos filas juntas). */
export function facturaGrupoBlancoDeFoto(comp: ComprobanteGB): { factura: Factura; avisos: string[] } {
  const avisos: string[] = [];
  avisosComunes(comp, avisos);
  const neto = controlarRenglones(comp.renglones, avisos);
  if (comp.subtotal && Math.abs(c(neto) - c(comp.subtotal)) > 100) avisos.push(`Los renglones suman ${fmt(neto)} y el subtotal impreso es ${fmt(comp.subtotal)}.`);
  if (!comp.fecha) avisos.push('No se leyó la fecha de la factura.');
  const renglones: RenglonFactura[] = agrupar(comp.renglones).map((g) => ({
    codigo: g.codigo, descripcion: g.descripcion, cantidad: g.unidades, precioUnitario: g.precio, bonificacion: g.bonificacion,
    total: redondear2(g.importe),
  }));
  return {
    factura: {
      id: '', numero: numeroGrupoBlanco(comp.numero), fecha: comp.fecha, remito: numeroGrupoBlanco(comp.remito),
      pedidoProveedor: '', condicionVenta: '30 días', vencimiento: sumarDias(comp.fecha, 30),
      renglones, subtotal: comp.subtotal || redondear2(neto), iva: comp.iva, percepcionCaba: 0, percepcionBsAs: comp.percepciones, total: comp.total,
      emisor: 'Grupo Blanco',
    },
    avisos,
  };
}

/** Remito en foto → remito de la entrega, con los talles de cada fila × sus curvas. */
export function remitoGrupoBlancoDeFoto(comp: ComprobanteGB): { remito: Remito; avisos: string[] } {
  const avisos: string[] = [];
  avisosComunes(comp, avisos);
  const renglones: RenglonRemito[] = [];
  for (const g of agrupar(comp.renglones)) {
    const talles = g.sinTalles ? [] : tallesDe(g.talles);
    if (g.sinTalles) avisos.push(`${g.codigo}: no sé qué talles trae; escribilos en «✏️ Ver o corregir».`);
    renglones.push({ codigo: g.codigo, cantidad: g.unidades, talles });
  }
  for (const r of comp.renglones) { const cur = curvaRenglon(r); if (cur?.aviso) avisos.push(cur.aviso); }
  return {
    remito: { numero: numeroGrupoBlanco(comp.numero), fecha: comp.fecha, renglones, origen: 'foto', dudas: [...new Set(avisos)] },
    avisos: [...new Set(avisos)],
  };
}

/** Nota de crédito en foto → nota de crédito de la factura, con los talles de la fila que se descuenta. */
export function notaCreditoGrupoBlancoDeFoto(comp: ComprobanteGB): { nota: NotaCredito; avisos: string[] } {
  const avisos: string[] = [];
  avisosComunes(comp, avisos);
  const neto = controlarRenglones(comp.renglones, avisos);
  if (comp.subtotal && Math.abs(c(neto) - c(comp.subtotal)) > 100) avisos.push(`Los renglones de la nota de crédito suman ${fmt(neto)} y el subtotal impreso es ${fmt(comp.subtotal)}.`);
  const renglones: RenglonNotaCredito[] = agrupar(comp.renglones).map((g) => ({
    codigo: g.codigo, descripcion: g.descripcion, cantidad: g.unidades, precioUnitario: g.precio, bonificacion: g.bonificacion,
    total: redondear2(g.importe), ...(g.sinTalles ? {} : { talles: tallesDe(g.talles) }),
  }));
  return {
    nota: {
      numero: numeroGrupoBlanco(comp.numero), fecha: comp.fecha, aplicadaA: numeroGrupoBlanco(comp.aplicadaA), renglones,
      subtotal: comp.subtotal || redondear2(neto), iva: comp.iva, percepciones: comp.percepciones, total: comp.total,
    },
    avisos,
  };
}
