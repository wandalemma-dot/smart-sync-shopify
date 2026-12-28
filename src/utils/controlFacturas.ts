// ============================================================================
// CONTROL DE FACTURAS CONTRA PEDIDOS (10-nov-2026, pedido de gax)
// ----------------------------------------------------------------------------
// Motor de cuentas, independiente del formato de los archivos. Los lectores de
// cada proveedor (Excel de pedidos, PDF de facturas, remitos) arman estos tipos.
//
// Reglas:
// - El código de artículo (modelo + color) se compara EXACTO. El mismo modelo en
//   otro color tiene otro código y el mismo precio: nunca son equivalentes.
// - Lo facturado se acumula entre TODAS las facturas, en orden de fecha. Cada
//   factura se descuenta de las notas que mejor la explican (elegirNotas: la que
//   más artículos de la factura tiene y, si falta algo, las siguientes), nunca
//   de la más vieja por ser vieja. Lo que supera lo pedido en todas las notas es
//   FACTURADO SIN PEDIR (alerta roja).
// - Si una factura toma unidades de un pedido posterior al suyo, es un ADELANTO;
//   si después se vuelven a facturar, se marca como posible DOBLE COBRO.
// - El precio se controla contra la lista del Excel DEL PEDIDO al que se asignó
//   cada unidad, nunca contra una lista más nueva.
// - Las facturas no traen talles: si un código del pedido quedó facturado
//   completo, los talles se deducen; si es parcial, «talle a confirmar».
// - Montos en centavos para comparar. SOLO LECTURA.
//
// 11-nov-2026, método de gax («cómo se controla una factura contra la nota de
// pedido») y carga obligatoria de las TRES partes: factura, remito y nota de
// pedido. Sin remito, o sin ninguna nota que cubra la factura, queda
// «incompleta». Renglones de otra nota y faltantes son
// observaciones; facturado sin pedir y precio mayor al del pedido, reclamo.
// El remito se compara con la factura (cantidades por código) y sus talles con
// los del pedido.
//
// 12-nov-2026, gax: «lo que está en verde ya entró». En la planilla de la nota
// (Trello) el depósito pinta en verde lo que llegó. Esas unidades no están
// disponibles para una factura posterior al día en que se vio el verde: así la
// factura nueva va a la nota que todavía tiene el artículo pendiente. El verde
// pintado desde la fecha de la factura puede ser de esa misma factura (la
// planilla que devuelve la app): no se descuenta dos veces (consumido()).
// ============================================================================

export const IVA = 0.21;
export const PERCEPCION_CABA = 0.05;
export const PERCEPCION_BSAS = 0.06;
/** Tolerancias de redondeo, en centavos. El proveedor calcula los packs con el
 *  precio por pack y lo imprime por par redondeado: unos centavos por renglón. */
const TOL_PRECIO = 2; // $0,02 por unidad (método de gax, 11-nov-2026)
const tolRenglon = (cantidad: number) => 5 + Math.ceil(Math.abs(cantidad));
const TOL_TOTAL = 50; // $0,50 por redondeo en subtotal, IVA y percepciones
const TOL_TOTAL_FINAL = 100; // $1 en el total de la factura

export interface LineaPedido {
  sku: string;              // SKU completo (modelo + talle)
  codigo: string;           // código de artículo (Modelo color), sin talle
  descripcion: string;
  talle: string;
  unidadesPorUdm: number;   // 1, o 12 si la UDM es «Pack de 12 Unidades»
  precioLista: number;      // Mayorista, por UDM
  descuento: number;        // %, ej. 40
  cantidad: number;         // pedida, en UDM
  /** Celda de la cantidad en la planilla (A1), para devolverla marcada en verde. */
  celda?: string;
  /** Celda «Total» de la fila (iD), se pinta cuando llegó la fila entera. */
  celdaTotal?: string;
  /**
   * Unidades marcadas en VERDE en la planilla de Trello: ya entraron (12-nov-2026, gax).
   * entregadoDesde = fecha de la primera copia de la planilla donde se vio en verde.
   */
  entregado?: number;
  entregadoDesde?: string;
}

/** Una copia de la planilla en Trello (la original o la que se subió marcada). */
export interface CopiaPlanilla { tarjeta: string; adjunto: string; fecha: string; nombre?: string }

export interface Pedido {
  id: string;
  nombre: string;
  fecha: string;            // AAAA-MM-DD, la del día que se mandó
  lineas: LineaPedido[];
  nroProveedor?: string;    // N° de nota de pedido del proveedor, si lo trae
  /**
   * La tarjeta de Trello de la nota salió de las listas de pedidos pendientes (11-nov-2026):
   * desde esta fecha la nota no se elige sola para una factura (sí si se tilda a mano).
   * NUNCA_PENDIENTE = nunca estuvo en esas listas. Sin el campo, la nota está pendiente.
   */
  cerradaDesde?: string;
  /**
   * La tarjeta de Trello de la nota está archivada o borrada (16-nov-2026, gax: «esta tarjeta yo la archivé»):
   * no se elige sola para ninguna entrega abierta, aunque la factura sea de antes. Las cargadas y cerradas no cambian.
   */
  archivada?: boolean;
  /**
   * Pedido especial de iD («VISUAL STOCK», 24-dic-2026): iD lo manda en varias entregas, así que lo que falta
   * sigue pendiente (no se da por «no entró» como en una nota común).
   */
  especial?: boolean;
  /** Copias de la planilla en Trello (la original y las que se subieron marcadas), la más nueva al final. */
  copias?: CopiaPlanilla[];
  /** Versión del lector con que se leyó (5 = ya lee el verde). */
  lector?: number;
}
/** cerradaDesde de una nota cuya tarjeta nunca estuvo en las listas de pedidos pendientes. */
export const NUNCA_PENDIENTE = '0000-00-00';
/** La nota se puede elegir sola para una factura de esta fecha (`abierta`: la entrega no está cargada y cerrada). */
export const notaDisponible = (p: Pedido, fechaFactura: string, abierta = false) =>
  !(abierta && p.archivada) && (!p.cerradaDesde || (p.cerradaDesde !== NUNCA_PENDIENTE && (!fechaFactura || fechaFactura <= p.cerradaDesde)));

/**
 * `retirado`: lo que el depósito marcó a mano en el remito con «-1», «-2»… (12-nov-2026, gax):
 * llegó, pero salió enseguida para órdenes ya vendidas y no se carga. La cantidad sigue siendo la impresa.
 */
export interface TalleCantidad { talle: string; cantidad: number; retirado?: number }
export interface RenglonRemito {
  codigo: string;
  cantidad: number;           // total del código (suma de talles, o el total si no hay talles), tal como está impreso
  talles: TalleCantidad[];
  retirado?: number;          // marca a mano del artículo entero, solo si no detalla talles
}

/** Unidades del renglón que salieron para órdenes (marcas «-n» a mano). */
export const retiradoDe = (x: RenglonRemito): number =>
  x.talles.length ? x.talles.reduce((s, t) => s + (Number(t.retirado) || 0), 0) : Number(x.retirado) || 0;
/** Lo que llegó según el remito de la entrega (foto leída o escrito a mano). */
export interface Remito {
  numero: string;
  fecha: string;
  renglones: RenglonRemito[];
  origen?: 'foto' | 'manual';
  dudas?: string[];           // lo que no se leyó bien de la foto
  actualizado?: string;
  /** Cuándo se subió por primera vez (ISO, lo pone el servidor). */
  subida?: string;
}

export interface RenglonFactura {
  codigo: string;
  descripcion: string;
  precioUnitario: number;
  bonificacion: number;     // %
  cantidad: number;         // en la misma UDM que el pedido
  total: number;            // impreso
}

export interface Factura {
  id: string;
  numero: string;
  fecha: string;            // AAAA-MM-DD
  remito?: string;
  pedidoProveedor?: string;
  condicionVenta?: string;
  vencimiento?: string;
  renglones: RenglonFactura[];
  subtotal: number;
  iva: number;
  percepcionCaba: number;
  percepcionBsAs: number;
  total: number;
  /** Target (19-nov-2026): empresa del grupo que emite la factura (Target, Tendence, Bag Company, All Brands). */
  emisor?: string;
  /**
   * Target: el precio se compara por el NETO (lista − bonificación). La nota trae el precio ya con la promoción y la
   * factura la lista con la bonificación en el pie: más barato que la nota no se marca; más caro, sí.
   */
  soloNeto?: boolean;
  /** Cuándo se subió por primera vez (ISO, lo pone el servidor) y el día que entró la mercadería, escrito a mano. */
  subida?: string;
  ingreso?: string;
  /**
   * Grupo Blanco (16-dic-2026): notas de crédito aplicadas a esta factura (por ejemplo, una curva que no vino).
   * El control descuenta sus renglones de la factura y del remito (`aplicarNotasCredito`).
   */
  notasCredito?: NotaCredito[];
  /** Puesto por `aplicarNotasCredito`: lo que decía la factura antes de descontar las notas de crédito. */
  sinNotas?: { subtotal: number; iva: number; total: number };
  /**
   * iD (27-dic-2026, gax: «que tome solo con el remito… el precio del pedido que está cargado en Trello»): entrega
   * subida sin factura. Se guarda sin renglones: el control los arma con el remito y el precio de la nota.
   */
  soloRemito?: boolean;
  /** La factura llegó después de cargar solo con el remito: precio de la nota con el que se cargó cada artículo. */
  preciosNota?: { codigo: string; precioUnitario: number; bonificacion: number }[];
}

/** Renglón de una nota de crédito: como el de la factura, con los talles si se saben (curva de la fila). */
export interface RenglonNotaCredito extends RenglonFactura { talles?: TalleCantidad[] }
export interface NotaCredito {
  numero: string;
  fecha: string;
  /** Número de la factura a la que se aplica, tal como lo dice la nota. */
  aplicadaA: string;
  renglones: RenglonNotaCredito[];
  subtotal: number;
  iva: number;
  percepciones: number;
  total: number;
}

export interface Asignacion {
  pedidoId: string;
  cantidad: number;
  adelanto: boolean;        // pedido posterior al principal de la factura
}

export interface ControlRenglon {
  codigo: string;
  descripcion: string;
  cantidad: number;
  asignaciones: Asignacion[];
  sinPedir: number;                 // unidades facturadas que superan lo pedido
  posibleDobleCobro: boolean;       // el código ya tuvo un adelanto antes
  /** El código no figura en NINGÚN pedido cargado: ¿falta cargar un pedido? */
  noEstaEnPedidos: boolean;
  /** Facturas anteriores que ya cubrieron este código (detalle del doble cobro). */
  facturasPrevias: { factura: string; cantidad: number; adelanto: boolean; fecha?: string }[];
  netoSinPedir: number;             // $ neto de lo facturado sin pedir
  conImpuestosSinPedir: number;     // con IVA y percepciones
  difPrecio: DiferenciaPrecio[];
  totalCalculado: number;
  totalImpreso: number;
  totalOk: boolean;
  /** Cuánto se pidió de este código en los pedidos de donde sale (null = en ningún pedido). */
  pedidoCantidad: number | null;
  /** De lo pedido, cuánto ya habían facturado facturas anteriores. */
  yaFacturadoAntes: number;
  precioPedido: number | null;
  bonifPedido: number | null;
  /** Lo que sigue pendiente de este código en esos pedidos después de esta factura. */
  faltante: number;
  /** Pedidos anteriores al principal de donde sale este renglón («pedido en otra nota»). */
  otraNota: string[];
  /** Unidades de este código en el remito (null = sin remito cargado). */
  remito: number | null;
}

export interface DiferenciaPrecio {
  pedidoId: string;
  cantidad: number;
  precioPedido: number;
  descuentoPedido: number;
  precioFactura: number;
  bonificacionFactura: number;
  diferencia: number;               // $ neto: (factura - pedido) × cantidad; + = cobran de más
}

export interface ControlAritmetico {
  subtotalCalculado: number;
  ivaCalculado: number;
  caba: number;
  bsas: number;
  totalCalculado: number;
  errores: string[];
}

export interface ResultadoFactura {
  factura: Factura;
  pedidoPrincipal: string | null;
  pedidosCubiertos: string[];
  renglones: ControlRenglon[];
  aritmetica: ControlAritmetico;
  totalSinPedirNeto: number;
  totalSinPedirConImpuestos: number;
  totalDifPrecio: number;
  estado: 'ok' | 'revisar';
  /** ✅ todo coincide · ⚠️ con observaciones · ❌ no coincide (reclamar). */
  semaforo: Semaforo;
  motivos: string[];
  checklist: FilaChecklist[];
  /** Pares/unidades facturados y si los pedidos que toca quedaron completos. */
  unidades: number;
  pedidosCompletos: boolean;
  /** Las tres partes de la entrega: falta el remito / ninguna nota de pedido cubre la factura. */
  faltaRemito: boolean;
  faltaNota: boolean;
  /** Códigos facturados que no están en ninguna nota cargada (¿falta subir una nota?). */
  codigosSinNota: string[];
  /**
   * Más de la mitad de lo facturado no sale de ninguna nota (24-nov-2026, factura 0016-00006439: 38 de 41 u.):
   * falta subir la nota de ese pedido o el proveedor facturó algo que no es nuestro. No es «diferencias con la nota».
   */
  notaFaltante: boolean;
  /** Unidades facturadas que no salen de ninguna nota (lo facturado sin pedir). */
  unidadesSinNota: number;
  remito: Remito | null;
  /** Códigos donde el remito y la factura no dicen la misma cantidad. */
  difRemito: { codigo: string; factura: number; remito: number }[];
  /** Talles del remito que no estaban pedidos (o llegaron más de los pedidos). */
  tallesNoPedidos: { codigo: string; talle: string; llegaron: number; pedidos: number }[];
  /** Marcas «-n» a mano en el remito: llegaron y salieron para órdenes, no se cargan (talle '' = artículo entero). */
  retirados: { codigo: string; talle: string; cantidad: number }[];
  /** Lo que queda pendiente de los pedidos de esta factura (iD factura calzado y ropa por separado). */
  pendientePedidos: { pedidoId: string; codigo: string; descripcion: string; pendiente: number }[];
  /** Lo que se reclama (precio de más + sin pedir): la nota de crédito se pide por el neto. */
  reclamo: Impuestos;
  /**
   * iD (26-nov-2026, gax: «se factura al día de la fecha… es solamente para que sepa administración»): lo facturado
   * más caro que la nota es una observación (amarillo), no un reclamo. true si hay algo más caro y es iD.
   */
  precioInformativo?: boolean;
  /**
   * Facturado (y remitido) pero no llegó (14-dic-2026, gax, Distrinando 0039-00283913): lo que el depósito sacó de la
   * carga con «Sacar de la carga (no llegó)». Lo pone `conNoLlego`; el mail a administración y la planilla lo informan.
   */
  noLlegaron?: { codigo: string; descripcion: string; cantidad: number; neto: number; /** Llegó una parte: los talles que faltaron («XL ×1»). */ talles?: string }[];
}

export interface Impuestos { neto: number; iva: number; percepciones: number; total: number }

/** ✅ ok · ⚠️ observaciones · ❌ reclamar · ⏳ incompleta (falta el remito o la nota de pedido). */
export type Semaforo = 'ok' | 'observaciones' | 'reclamar' | 'incompleta';

export interface PendienteTalle {
  pedidoId: string;
  codigo: string;
  descripcion: string;
  talle: string;
  pedido: number;
  /** null = el código está facturado en parte: el talle lo confirma el depósito. */
  facturado: number | null;
  pendiente: number | null;
}

export interface FilaChecklist {
  codigo: string;
  descripcion: string;
  cantidad: number;           // facturado
  /** Por talle, lo que hay que CARGAR (lo del remito menos lo que salió para órdenes). null = a confirmar. */
  talles: { talle: string; cantidad: number; retirado?: number }[] | null;
  nota: string;
  /** Unidades que salieron para órdenes (marcas «-n» del remito): no se cargan. */
  retirado?: number;
}

export interface ResultadoGeneral {
  facturas: ResultadoFactura[];
  pendientes: PendienteTalle[];
  /** Por nota: unidades ya entregadas (facturadas o marcadas en verde en la planilla). */
  consumidoPorPedido?: Record<string, number>;
  estado: 'ok' | 'revisar';
}

export const normCodigo = (s: string) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, '');
/** Clave para comparar códigos entre documentos: la O y el 0 cuentan igual. */
export const claveCodigo = (s: string) => normCodigo(s).replace(/O/g, '0');

/**
 * Huella de una nota de pedido: las mismas líneas y cantidades dan la misma huella aunque
 * vengan en otro archivo o en otra tarjeta. Se guarda al borrar una nota de Trello, para que
 * una copia de esa misma nota no vuelva a cargarse sola.
 */
export function huellaPedido(lineas: { sku: string; cantidad: number }[]): string {
  const s = lineas.map((l) => `${l.sku}:${l.cantidad}`).sort().join('|');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
const c = (n: number) => Math.round((Number(n) || 0) * 100);
const p = (cent: number) => cent / 100;
const neto = (precio: number, bonif: number) => precio * (1 - (Number(bonif) || 0) / 100);

interface LineaCodigo {
  pedido: Pedido;
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioLista: number;
  descuento: number;
  porTalle: { talle: string; cantidad: number; entregado: number }[];
  facturado: number;
  /** Lo marcado en verde en la planilla, por fecha de la copia donde apareció. */
  verdes: { fecha: string; unidades: number }[];
  /** Lo que tomaron las facturas ya controladas, por fecha de factura. */
  facturas: { fecha: string; unidades: number }[];
}

/** Fecha «después de todo»: para el saldo final, todo lo marcado en verde ya entró. */
const FIN = '9999-12-31';

/**
 * Unidades de la nota que ya no están disponibles para una factura de esta fecha (12-nov-2026, gax:
 * «lo que está en verde ya entró»). Cuentan las facturas ya controladas y, además, lo marcado en
 * verde ANTES de esa fecha que ninguna de esas facturas explica (lo que llegó antes de usar la app,
 * o con una factura que no se cargó). Lo pintado en verde desde la fecha de la factura puede ser
 * de esa misma factura (la planilla marcada que devuelve la app): no se descuenta dos veces.
 */
function consumido(g: LineaCodigo, fecha: string): number {
  const f = fecha || FIN;
  const previas = g.facturas.reduce((s, x) => s + x.unidades, 0);
  const viejas = g.verdes.filter((v) => v.fecha < f).sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!viejas.length) return Math.min(g.cantidad, previas);
  // Cada factura puede explicar verde pintado desde su fecha en adelante.
  const pool = [...g.facturas].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((x) => ({ ...x }));
  let sinExplicar = 0;
  for (const v of viejas) {
    let resta = v.unidades;
    for (const x of pool) {
      if (resta <= 0) break;
      if (x.fecha > v.fecha || x.unidades <= 0) continue;
      const t = Math.min(resta, x.unidades);
      x.unidades -= t;
      resta -= t;
    }
    sinExplicar += resta;
  }
  return Math.min(g.cantidad, previas + sinExplicar);
}
/** Unidades de la nota que todavía puede tomar una factura de esta fecha. */
const libreDe = (g: LineaCodigo, fecha: string) => Math.max(0, g.cantidad - consumido(g, fecha));

function ordenarPorFecha<T extends { fecha: string }>(xs: T[]): T[] {
  return xs.map((x, i) => ({ x, i }))
    .sort((a, b) => (a.x.fecha || '').localeCompare(b.x.fecha || '') || a.i - b.i)
    .map(({ x }) => x);
}

/** Agrupa las líneas de cada pedido por código (suma talles). Avisa precios distintos dentro de un código. */
function porCodigo(pedidos: Pedido[]): Map<string, LineaCodigo[]> {
  const mapa = new Map<string, LineaCodigo[]>();
  for (const pedido of ordenarPorFecha(pedidos)) {
    const propio = new Map<string, LineaCodigo>();
    for (const l of pedido.lineas) {
      if (!(l.cantidad > 0)) continue;
      const cod = normCodigo(l.codigo);
      let g = propio.get(cod);
      if (!g) {
        g = { pedido, codigo: cod, descripcion: l.descripcion, cantidad: 0, precioLista: l.precioLista, descuento: l.descuento, porTalle: [], facturado: 0, verdes: [], facturas: [] };
        propio.set(cod, g);
      }
      g.cantidad += l.cantidad;
      const entregado = Math.min(l.cantidad, Math.max(0, Number(l.entregado) || 0));
      g.porTalle.push({ talle: l.talle, cantidad: l.cantidad, entregado });
      if (entregado > 0) {
        const fecha = l.entregadoDesde || pedido.fecha || '';
        const v = g.verdes.find((x) => x.fecha === fecha);
        if (v) v.unidades += entregado; else g.verdes.push({ fecha, unidades: entregado });
      }
    }
    for (const [cod, g] of propio) {
      if (!mapa.has(cod)) mapa.set(cod, []);
      mapa.get(cod)!.push(g);
    }
  }
  return mapa;
}

/**
 * Notas de pedido de una factura, en el orden en que se descuenta de ellas.
 * 11-nov-2026, gax («trajo todas, tiene que matchear exactas las que sí son»): antes se
 * descontaba de la nota más vieja con saldo, y las tarjetas viejas de Trello que nunca se
 * marcaron como recibidas se quedaban con la factura (0011-00139953 quedó repartida en 11 notas).
 * Ahora, como en el método de gax («¿existe el código en el pedido? NO → buscarlo en los otros»):
 * primero las notas que eligió la usuaria; después, de a una, la que mejor explica lo que falta:
 *   1. notas de hasta la fecha de la factura antes que las posteriores (una nota de después
 *      solo si ninguna anterior tiene saldo: así una nota nueva no se queda con una factura vieja);
 *   2. la que cubre COMPLETOS más artículos de lo que falta (un resto de 1 unidad no cuenta como el artículo);
 *   3. la que cubre más unidades; 4. la que cubre más artículos aunque sea en parte;
 *   5. la que tiene más artículos de la factura con saldo; 6. la que tiene más artículos al mismo precio de la factura;
 *   7. la más vieja (el proveedor entrega primero lo más viejo).
 * Se sigue hasta cubrir todo o hasta que ninguna nota tenga saldo de lo que falta. Las demás notas no se tocan.
 */
/**
 * Un pedido especial de iD (25% o 30%, 24-dic-2026) solo se descuenta de renglones facturados con ese descuento: las
 * facturas comunes (10%) traen a veces el mismo artículo de otra nota y se comerían las unidades del especial.
 */
const otroDescuento = (g: LineaCodigo, bonificacion: number, f?: Factura) => !f?.soloRemito && !!g.pedido.especial && Math.abs((g.descuento || 0) - (bonificacion || 0)) > 0.5;

function elegirNotas(f: Factura, mapa: Map<string, LineaCodigo[]>, manual: string[], fechaPedido: Map<string, string>, abierta = false): string[] {
  const falta = new Map<string, number>();
  const precio = new Map<string, RenglonFactura>();
  for (const r of f.renglones) {
    const k = normCodigo(r.codigo);
    falta.set(k, (falta.get(k) ?? 0) + Math.max(0, r.cantidad));
    if (!precio.has(k)) precio.set(k, r);
  }
  const saldo = new Map<string, Map<string, number>>(); // nota → código de la factura → unidades libres
  const especiales = new Set<string>(); // pedidos especiales con el descuento de la factura: van antes que las notas comunes
  const mismoPrecio = new Map<string, number>(); // nota → artículos con la lista y bonificación de la factura
  for (const cod of falta.keys()) {
    for (const g of mapa.get(cod) ?? []) {
      const libre = libreDe(g, f.fecha);
      if (libre <= 0 || !(manual.includes(g.pedido.id) || (notaDisponible(g.pedido, f.fecha, abierta) && !otroDescuento(g, precio.get(cod)!.bonificacion, f)))) continue;
      if (g.pedido.especial && !f.soloRemito) especiales.add(g.pedido.id);
      if (!saldo.has(g.pedido.id)) saldo.set(g.pedido.id, new Map());
      const m = saldo.get(g.pedido.id)!;
      m.set(cod, (m.get(cod) ?? 0) + libre);
      const r = precio.get(cod)!;
      if (f.soloNeto ? c(neto(r.precioUnitario, r.bonificacion)) <= c(neto(g.precioLista, g.descuento)) + TOL_PRECIO
        : Math.abs(c(r.precioUnitario) - c(g.precioLista)) <= TOL_PRECIO && Math.abs((r.bonificacion || 0) - (g.descuento || 0)) <= 0.001) {
        mismoPrecio.set(g.pedido.id, (mismoPrecio.get(g.pedido.id) ?? 0) + 1);
      }
    }
  }
  const orden: string[] = [];
  const tomar = (id: string) => {
    orden.push(id);
    for (const [cod, libre] of saldo.get(id) ?? []) falta.set(cod, Math.max(0, (falta.get(cod) ?? 0) - libre));
  };
  for (const id of manual) if (!orden.includes(id)) tomar(id);
  type Candidata = { id: string; especial: boolean; antes: boolean; completos: number; unidades: number; codigos: number; afinidad: number; precio: number; fecha: string };
  const mejorQue = (x: Candidata, y: Candidata) => (Number(x.antes) - Number(y.antes) || Number(x.especial) - Number(y.especial) || x.completos - y.completos || x.unidades - y.unidades
    || x.codigos - y.codigos || x.afinidad - y.afinidad || x.precio - y.precio || y.fecha.localeCompare(x.fecha) || y.id.localeCompare(x.id)) > 0;
  for (;;) {
    let mejor: Candidata | null = null;
    for (const [id, m] of saldo) {
      if (orden.includes(id)) continue;
      let codigos = 0, completos = 0, unidades = 0;
      for (const [cod, libre] of m) {
        const necesita = falta.get(cod) ?? 0;
        const u = Math.min(libre, necesita);
        if (u > 0) { codigos++; unidades += u; if (u === necesita) completos++; }
      }
      if (!codigos) continue;
      const fecha = fechaPedido.get(id) ?? '';
      const x: Candidata = { id, especial: especiales.has(id), antes: !f.fecha || fecha <= f.fecha, completos, unidades, codigos, afinidad: m.size, precio: mismoPrecio.get(id) ?? 0, fecha };
      if (!mejor || mejorQue(x, mejor)) mejor = x;
    }
    if (!mejor) break;
    tomar(mejor.id);
  }
  return orden;
}

/** Cuentas de una nota de crédito (renglones, IVA, total) y que sea de esta factura. */
export function cuentasNotaCredito(n: NotaCredito, f: Pick<Factura, 'numero'>): string[] {
  const errores: string[] = [];
  const nro = `Nota de crédito ${n.numero || '(sin número)'}`;
  const sub = n.renglones.reduce((s, r) => s + c(r.total), 0);
  if (Math.abs(sub - c(n.subtotal)) > TOL_TOTAL) errores.push(`${nro}: la suma de los renglones da ${fmt(p(sub))} y figura ${fmt(n.subtotal)}.`);
  const iva = Math.round(c(n.subtotal) * IVA);
  if (Math.abs(iva - c(n.iva)) > TOL_TOTAL) errores.push(`${nro}: IVA 21% corresponde ${fmt(p(iva))}, impreso ${fmt(n.iva)}.`);
  const total = c(n.subtotal) + c(n.iva) + c(n.percepciones);
  if (Math.abs(total - c(n.total)) > TOL_TOTAL_FINAL) errores.push(`${nro}: subtotal + impuestos da ${fmt(p(total))}, impreso ${fmt(n.total)}.`);
  const solo = (x: string) => String(x ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if (n.aplicadaA && f.numero && solo(n.aplicadaA) !== solo(f.numero)) errores.push(`${nro} dice que se aplica a la factura ${n.aplicadaA}, no a esta (${f.numero}).`);
  return errores;
}

/**
 * Descuenta las notas de crédito de cada factura (16-dic-2026, Grupo Blanco: «2 cv → 1, N/C x 1 módulo»).
 * La factura queda con lo que se cobra de verdad (renglones, subtotal, IVA y total menos la nota; las percepciones
 * no cambian) y el remito, si trae MÁS de lo que queda facturado, pierde lo de la nota (la curva que no vino).
 * Los talles se restan con los de la nota; sin talles, del total del artículo.
 */
/** Un renglón de nota de crédito que corrige el PRECIO (menos de la mitad del precio facturado), no que devuelve pares. */
const esRenglonDePrecio = (x: { precioUnitario: number }, r: { precioUnitario: number }) =>
  x.precioUnitario > 0 && r.precioUnitario > 0 && x.precioUnitario < r.precioUnitario * 0.5;

export function aplicarNotasCredito(facturas: Factura[], remitos?: Record<string, Remito | undefined>): { facturas: Factura[]; remitos?: Record<string, Remito | undefined> } {
  const remOut = remitos ? { ...remitos } : undefined;
  const out = facturas.map((f) => {
    const notas = f.notasCredito ?? [];
    if (!notas.length) return f;
    const renglones = f.renglones.map((r) => ({ ...r }));
    for (const n of notas) {
      for (const x of n.renglones) {
        const k = claveCodigo(x.codigo);
        const r = renglones.find((y) => claveCodigo(y.codigo) === k);
        if (!r) continue;
        r.total = p(c(r.total) - c(x.total));
        // Nota de crédito por DIFERENCIA DE PRECIO (16-dic-2026, gax: la carga se destraba «solo cuando llegue la nota
        // de crédito»): su precio es mucho menor que el de la factura. No devuelve pares: baja el precio por par.
        if (esRenglonDePrecio(x, r)) r.precioUnitario = Math.round(Math.max(0, r.precioUnitario - x.precioUnitario * x.cantidad / Math.max(1, r.cantidad)) * 10000) / 10000;
        else r.cantidad = Math.max(0, r.cantidad - x.cantidad);
      }
    }
    const sumar = (campo: 'subtotal' | 'iva' | 'total') => notas.reduce((s, n) => s + c(n[campo]), 0);
    const g: Factura = {
      ...f, renglones: renglones.filter((r) => r.cantidad > 0 || c(r.total) !== 0),
      subtotal: p(c(f.subtotal) - sumar('subtotal')), iva: p(c(f.iva) - sumar('iva')), total: p(c(f.total) - sumar('total')),
      sinNotas: { subtotal: f.subtotal, iva: f.iva, total: f.total },
    };
    const rem = remOut?.[f.id];
    if (rem && remOut) {
      const renR = rem.renglones.map((x) => ({ ...x, talles: x.talles.map((t) => ({ ...t })) }));
      for (const n of notas) {
        for (const nr of n.renglones) {
          const k = claveCodigo(nr.codigo);
          const x = renR.find((y) => claveCodigo(y.codigo) === k);
          if (!x) continue;
          const fr = f.renglones.find((y) => claveCodigo(y.codigo) === k);
          if (fr && esRenglonDePrecio(nr, fr)) continue; // la de precio no devuelve pares
          const facturado = renglones.filter((y) => claveCodigo(y.codigo) === k).reduce((s, y) => s + y.cantidad, 0);
          let sobra = Math.min(nr.cantidad, x.cantidad - facturado);
          if (sobra <= 0) continue;
          if (x.talles.length && nr.talles?.length) {
            for (const tn of nr.talles) {
              const t = x.talles.find((y) => mismoTalle(y.talle, tn.talle));
              if (!t) continue;
              const q = Math.min(tn.cantidad, t.cantidad, sobra);
              t.cantidad -= q; sobra -= q; x.cantidad -= q;
            }
            x.talles = x.talles.filter((t) => t.cantidad > 0);
          } else if (!x.talles.length) x.cantidad -= sobra;
        }
      }
      remOut[f.id] = { ...rem, renglones: renR.filter((x) => x.cantidad > 0) };
    }
    return g;
  });
  return { facturas: out, remitos: remOut };
}

export function controlAritmetico(f: Factura): ControlAritmetico {
  const errores: string[] = [];
  const sub = f.renglones.reduce((s, r) => s + c(r.total), 0);
  const subtotal = c(f.subtotal);
  if (Math.abs(sub - subtotal) > TOL_TOTAL) errores.push(`Subtotal: la suma de los renglones da ${fmt(p(sub))} y figura ${fmt(f.subtotal)}.`);
  const iva = Math.round(subtotal * IVA);
  // Con notas de crédito descontadas, las percepciones siguen siendo las de la factura entera.
  const baseP = f.sinNotas ? c(f.sinNotas.subtotal) : subtotal;
  const caba = Math.round(baseP * PERCEPCION_CABA);
  const bsas = Math.round(baseP * PERCEPCION_BSAS);
  for (const n of f.sinNotas ? f.notasCredito ?? [] : []) errores.push(...cuentasNotaCredito(n, f));
  if (Math.abs(iva - c(f.iva)) > TOL_TOTAL) errores.push(`IVA 21%: corresponde ${fmt(p(iva))}, impreso ${fmt(f.iva)}.`);
  if (f.percepcionCaba && Math.abs(caba - c(f.percepcionCaba)) > TOL_TOTAL) errores.push(`Percepción IIBB CABA 5%: corresponde ${fmt(p(caba))}, impreso ${fmt(f.percepcionCaba)}.`);
  if (f.percepcionBsAs && Math.abs(bsas - c(f.percepcionBsAs)) > TOL_TOTAL) errores.push(`Percepción IIBB Bs.As. 6%: corresponde ${fmt(p(bsas))}, impreso ${fmt(f.percepcionBsAs)}.`);
  const total = subtotal + c(f.iva) + c(f.percepcionCaba) + c(f.percepcionBsAs);
  if (Math.abs(total - c(f.total)) > TOL_TOTAL_FINAL) errores.push(`Total: subtotal + impuestos da ${fmt(p(total))}, impreso ${fmt(f.total)}.`);
  return { subtotalCalculado: p(sub), ivaCalculado: p(iva), caba: p(caba), bsas: p(bsas), totalCalculado: p(total), errores };
}

/** Cuánto suman IVA y percepciones sobre el neto, según lo que cobra esa factura. */
function factorImpuestos(f: Factura): number {
  return 1 + IVA + (f.percepcionCaba ? PERCEPCION_CABA : 0) + (f.percepcionBsAs ? PERCEPCION_BSAS : 0);
}

/** Neto + IVA 21% + percepciones (las que cobra esa factura), cada parte redondeada a centavos. */
export function conImpuestos(neto: number, f: Pick<Factura, 'percepcionCaba' | 'percepcionBsAs'>): Impuestos {
  const n = c(neto);
  const iva = Math.round(n * IVA);
  const perc = Math.round(n * ((f.percepcionCaba ? PERCEPCION_CABA : 0) + (f.percepcionBsAs ? PERCEPCION_BSAS : 0)));
  return { neto: p(n), iva: p(iva), percepciones: p(perc), total: p(n + iva + perc) };
}

// «AR 43» de la nota de Distrinando es el 43 del remito.
const normTalle = (s: string) => String(s ?? '').trim().toUpperCase().replace(',', '.').replace(/\s+/g, '').replace(/^AR(?=\d)/, '');
function valoresTalle(s: string): number[] {
  if (!/^\d+(\.\d+)?$/.test(s)) return [];
  const n = Number(s);
  // «055» de la planilla de iD es el US 5.5 de Converse; «040» de Le Coq es el 40.
  return /^\d{3}$/.test(s) ? [n, n / 10] : [n];
}
/** Mismo talle escrito distinto: «5.5» = «055», «10.0» = «100», «40» = «040», «xl» = «XL». */
export function mismoTalle(a: string, b: string): boolean {
  const A = normTalle(a), B = normTalle(b);
  if (A === B) return true;
  const vb = valoresTalle(B);
  return valoresTalle(A).some((x) => vb.includes(x));
}

// ---------------------------------------------------------------------------
// REMITO ESCRITO COMO LO IMPRIME EL PROVEEDOR (12-nov-2026, Distrinando 0085-00206200).
// La hoja 2 del remito de Distrinando trae el código partido en dos columnas
// (RBKLIP15 | RBKGY2120) y la factura lo une (RBKLIP15-RBKGY2120); los packs vienen
// en packs (2) y la factura en pares (24); los talles de Reebok vienen en US (8, 8.5…)
// y la nota en AR (AR 40, 41…), con el US al final del SKU (RBKLIP15-RBKGY2120-8.5).
// Se llevan a lo de la factura y la nota sin adivinar:
// - código: el mismo sin separadores, sin lo que va después de «---», o la parte del
//   modelo o del color de UN solo código de la factura;
// - packs: solo si el remito por el tamaño del pack da justo lo facturado;
// - talles: si el talle del remito no está en la nota, el de la única línea de la nota
//   cuyo SKU termina en ese talle (no se usan tablas: el SKU es del proveedor).
// ---------------------------------------------------------------------------
const plano = (s: string) => claveCodigo(s).replace(/[^A-Z0-9]/g, '');
const sinCurva = (s: string) => claveCodigo(s).split('---')[0].replace(/-+$/, '');

/** Código de la factura que corresponde a un código del remito ('' si no se sabe). */
export function codigoEnFactura(cod: string, deFactura: string[]): string {
  const k = claveCodigo(cod);
  const unico = (xs: string[]) => (new Set(xs).size === 1 ? xs[0] : '');
  const exacto = deFactura.find((c) => claveCodigo(c) === k);
  if (exacto) return exacto;
  const base = sinCurva(cod);
  const r = unico(deFactura.filter((c) => sinCurva(c) === base || plano(sinCurva(c)) === plano(base)));
  if (r) return r;
  if (base.length < 5) return '';
  // Solo el modelo o solo el color (de un código «MODELO-COLOR»).
  return unico(deFactura.filter((c) => sinCurva(c).split('-').some((parte) => parte === base)));
}

/** El talle que trae el SKU del proveedor al final (RBKLIP15-RBKGY2120-8.5 → 8.5), '' si no trae. */
function talleDelSku(l: LineaPedido): string {
  const sku = normCodigo(l.sku), cod = normCodigo(l.codigo);
  return sku.startsWith(`${cod}-`) ? sku.slice(cod.length + 1) : '';
}

/**
 * Talle con la cantidad pegada por la foto del remito («39/4» con 4 unidades → «39»), '' si no es eso.
 * Lo usan la carga y el control de Le Coq (9-dic-2026, gax, factura iD 0016-00006545).
 */
export function talleSinCantidadPegada(t: { talle: string; cantidad: number; retirado?: number }): string {
  const m = /^(\d{1,3}(?:[.,]\d)?|XXS|XS|S|M|L|XL|XXL|XXXL|\dXL|TU)\s*\/\s*(\d{1,4})$/i.exec(String(t.talle ?? '').trim());
  const n = m ? Number(m[2]) : NaN;
  return m && (n === t.cantidad || n === t.cantidad + (t.retirado ?? 0)) ? m[1].toUpperCase().replace(',', '.') : '';
}
/** Código de Le Coq: «L» + 2 letras + números (LFN9924059, LAN0122018P) o 7 números (2210739); o está en una nota de Le Coq. */
const codigoLeCoq = (cod: string, notas: Pedido[]) =>
  /^(L[A-Z0]{2}\d{5,}P?|\d{7})$/.test(claveCodigo(cod)) || notas.some((p) => /le\s*coq/i.test(p.nombre || ''));

/** El remito con los códigos de la factura, los packs en pares y los talles de la nota. */
export function ajustarRemito(rem: Remito, f: Factura, pedidos: Pedido[]): Remito {
  const deFactura = [...new Set(f.renglones.map((r) => r.codigo))];
  const lineas = new Map<string, LineaPedido[]>();
  for (const p of pedidos) for (const l of p.lineas) {
    if (!(l.cantidad > 0)) continue;
    const k = claveCodigo(l.codigo);
    lineas.set(k, [...(lineas.get(k) ?? []), l]);
  }
  const renglones = rem.renglones.map((x) => {
    const cod = codigoEnFactura(x.codigo, deFactura) || x.codigo;
    let talles = x.talles;
    // Talle del remito que no está en la nota: el de la línea cuyo SKU termina en ese talle (US en Reebok).
    const deNota = (lineas.get(claveCodigo(cod)) ?? []).filter((l) => l.unidadesPorUdm <= 1);
    // Le Coq (9-dic-2026, gax, factura iD 0016-00006545): la foto devolvió «39/1», «44/2» (talle/cantidad pegados) y el
    // control y el mail decían «llegaron talles que no se pidieron». Solo Le Coq, como en la carga.
    const notasDelCodigo = pedidos.filter((p) => p.lineas.some((l) => claveCodigo(l.codigo) === claveCodigo(cod)));
    if (codigoLeCoq(cod, notasDelCodigo)) talles = talles.map((t) => { const s = talleSinCantidadPegada(t); return s ? { ...t, talle: s } : t; });
    talles = talles.map((t) => {
      if (deNota.some((l) => mismoTalle(t.talle, l.talle))) return t;
      const porSku = [...new Set(deNota.filter((l) => { const ts = talleDelSku(l); return !!ts && mismoTalle(t.talle, ts); }).map((l) => l.talle))];
      return porSku.length === 1 ? { ...t, talle: porSku[0] } : t;
    });
    return { ...x, codigo: cod, talles };
  });
  // Packs: el remito cuenta packs y la factura pares.
  for (const cod of new Set(renglones.map((x) => x.codigo))) {
    const rs = renglones.filter((x) => x.codigo === cod);
    if (rs.some((x) => x.talles.some((t) => t.cantidad > 0))) continue;
    const facturado = f.renglones.filter((r) => r.codigo === cod).reduce((t, r) => t + r.cantidad, 0);
    const llegaron = rs.reduce((t, x) => t + (Number(x.cantidad) || 0), 0);
    const desc = f.renglones.find((r) => r.codigo === cod)?.descripcion ?? '';
    const dePedido = Math.max(0, ...(lineas.get(claveCodigo(cod)) ?? []).map((l) => l.unidadesPorUdm || 0));
    const pack = dePedido > 1 ? dePedido : Number(/\bpack\s*x\s*(\d{1,3})\b/i.exec(desc)?.[1] || /\bM(\d{1,2})U?\s+\d/.exec(desc)?.[1] || 0);
    if (pack > 1 && llegaron > 0 && llegaron !== facturado && llegaron * pack === facturado) {
      for (const x of rs) {
        x.cantidad = (Number(x.cantidad) || 0) * pack;
        if (x.retirado) x.retirado *= pack;
      }
    }
  }
  return { ...rem, renglones };
}

/** El remito impreso y el de la factura son el mismo aunque uno lleve punto de venta y ceros. */
function mismoNumero(a: string, b: string): boolean {
  const n = (s: string) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');
  const A = n(a), B = n(b);
  return !A || !B || A.endsWith(B) || B.endsWith(A);
}

/** Los artículos de una entrega sin factura: lo que dice el remito, sumado por código (el precio lo pone la nota). */
function renglonesDeRemito(rem: Remito | null): RenglonFactura[] {
  const por = new Map<string, RenglonFactura>();
  for (const x of rem?.renglones ?? []) {
    const cantidad = Number(x.cantidad) || 0;
    if (!(cantidad > 0)) continue;
    const codigo = normCodigo(x.codigo);
    const r = por.get(codigo) ?? { codigo, descripcion: '', precioUnitario: 0, bonificacion: 0, cantidad: 0, total: 0 };
    r.cantidad += cantidad;
    por.set(codigo, r);
  }
  return [...por.values()];
}

/** «Factura 0011-…» o, si se cargó solo con el remito, «Remito 0013-… (sin factura)». */
export const nombreEntrega = (f: Pick<Factura, 'numero' | 'remito' | 'soloRemito'>): string =>
  f.soloRemito ? `Remito ${f.remito || '(sin número)'} (sin factura)` : `Factura ${f.numero}`;

const etiqueta = (x?: Pedido) => (x ? (x.nroProveedor ? `N° ${x.nroProveedor}` : x.nombre) : '');

/**
 * Analiza todas las facturas en orden de fecha contra todos los pedidos.
 * `asignacionManual` (factura id → pedidos) fija a qué pedidos se imputa primero.
 * `remitos` (factura id → remito): si se pasa, una factura sin remito queda «incompleta».
 */
export function analizarFacturas(
  pedidosIn: Pedido[],
  facturasIn: Factura[],
  asignacionManual: Record<string, string[]> = {},
  remitosIn?: Record<string, Remito | undefined>,
  /** Entregas abiertas (no cargadas y cerradas): para ellas no cuentan las notas de tarjetas archivadas. */
  abiertas: Set<string> = new Set(),
  /** precioInforma: iD factura al precio del día; lo más caro que la nota solo se informa (observación, sin reclamo). */
  opciones: { precioInforma?: boolean; /** Códigos ya cargados de entregas sin factura: su escritura no cambia (las cargas se buscan por código). */ codigosCargados?: string[] } = {},
): ResultadoGeneral {
  // La O y el 0 se confunden (en el PDF, en la foto del remito o al tipear: CTN0225003O / CTN02250030).
  // Se comparan como iguales y se muestra la escritura de la factura (o, si no está, la del pedido).
  const escritura = new Map<string, string>();
  const anotar = (s: string) => { const k = claveCodigo(s); if (!escritura.has(k)) escritura.set(k, normCodigo(s)); };
  for (const x of opciones.codigosCargados ?? []) anotar(x);
  for (const f of facturasIn) for (const r of f.renglones) anotar(r.codigo);
  for (const x of pedidosIn) for (const l of x.lineas) anotar(l.codigo);
  // Sin factura manda la escritura de la nota; la del remito (leída de una foto), solo si no está en ninguna.
  for (const f of facturasIn) if (f.soloRemito) for (const x of remitosIn?.[f.id]?.renglones ?? []) anotar(x.codigo);
  const canon = (s: string) => escritura.get(claveCodigo(s)) ?? normCodigo(s);
  // Notas de crédito (Grupo Blanco): la factura y el remito quedan con lo que de verdad se cobra y llegó.
  ({ facturas: facturasIn, remitos: remitosIn } = aplicarNotasCredito(facturasIn, remitosIn));
  const pedidos = pedidosIn.map((x) => ({ ...x, lineas: x.lineas.map((l) => ({ ...l, codigo: canon(l.codigo) })) }));
  const facturas = facturasIn.map((f) => ({ ...f, renglones: f.renglones.map((r) => ({ ...r, codigo: canon(r.codigo) })) }));
  const remitos = remitosIn && Object.fromEntries(Object.entries(remitosIn).map(([k, r]) => [k, r && { ...r, renglones: r.renglones.map((x) => ({ ...x, codigo: canon(x.codigo) })) }]));
  const mapa = porCodigo(pedidos);
  const porId = new Map(pedidos.map((x) => [x.id, x]));
  const fechaPedido = new Map(pedidos.map((x) => [x.id, x.fecha]));
  const adelantados = new Set<string>(); // códigos con unidades adelantadas
  const historial = new Map<string, { factura: string; cantidad: number; adelanto: boolean; fecha?: string }[]>();
  // Talles pedidos que todavía no llegaron según los remitos (código → talle del pedido → unidades).
  const tallesLibres = new Map<string, Map<string, number>>();
  for (const [cod, grupos] of mapa) {
    const m = new Map<string, number>();
    for (const g of grupos) for (const t of g.porTalle) m.set(t.talle, (m.get(t.talle) ?? 0) + t.cantidad);
    tallesLibres.set(cod, m);
  }
  const resultados: ResultadoFactura[] = [];

  for (const guardada of ordenarPorFecha(facturas)) {
    const solo = !!guardada.soloRemito;
    const rem = remitos && remitos[guardada.id] ? ajustarRemito(remitos[guardada.id]!, guardada, pedidos) : null;
    // Sin factura: los renglones salen del remito; precio, bonificación y nombre se completan abajo con la nota.
    const f: Factura = solo ? { ...guardada, remito: rem?.numero || guardada.remito, renglones: renglonesDeRemito(rem) } : guardada;
    const dosPrecios: string[] = []; // sin factura: artículos que están en dos notas con precio distinto
    // 1. Notas de esta factura: las que eligió la usuaria y, después, las que mejor la explican
    //    (elegirNotas). El pedido principal es la primera.
    const manual = asignacionManual[f.id] ?? [];
    const abierta = abiertas.has(f.id);
    const orden = elegirNotas(f, mapa, manual, fechaPedido, abierta);
    const principal = manual[0] ?? orden[0] ?? null;
    const fechaPrincipal = principal ? fechaPedido.get(principal) ?? '' : '';
    const factor = factorImpuestos(f);
    const tocados = new Set<LineaCodigo>(); // grupos de los que tomó esta factura (sin adelantos)
    const tocadosCodigo = new Map<string, Set<LineaCodigo>>();

    const renglones: ControlRenglon[] = f.renglones.map((r) => {
      const cod = normCodigo(r.codigo);
      // Primero las notas elegidas, en su orden; las demás (sin saldo que haga falta) al final.
      // Las notas cuya tarjeta salió de las listas de pendientes no cuentan (salvo tildadas a mano).
      const pos = (id: string) => { const i = orden.indexOf(id); return i < 0 ? orden.length : i; };
      const grupos = (mapa.get(cod) ?? []).filter((g) => manual.includes(g.pedido.id) || (notaDisponible(g.pedido, f.fecha, abierta) && !otroDescuento(g, r.bonificacion, f))).sort((a, b) =>
        pos(a.pedido.id) - pos(b.pedido.id) || a.pedido.fecha.localeCompare(b.pedido.fecha));
      const antes = new Map(grupos.map((g) => [g, g.facturado]));
      let resto = r.cantidad;
      const asignaciones: Asignacion[] = [];
      const difPrecio: DiferenciaPrecio[] = [];
      const usados: LineaCodigo[] = [];
      const otraNota: string[] = [];
      const yaAdelantado = adelantados.has(cod);
      for (const g of grupos) {
        if (resto <= 0) break;
        const libre = libreDe(g, f.fecha);
        if (libre <= 0) continue;
        const toma = Math.min(libre, resto);
        g.facturado += toma;
        g.facturas.push({ fecha: f.fecha || '', unidades: toma });
        resto -= toma;
        usados.push(g);
        const elegido = manual.includes(g.pedido.id);
        const adelanto = !!principal && g.pedido.id !== principal && !elegido && g.pedido.fecha > fechaPrincipal;
        if (adelanto) adelantados.add(cod);
        else {
          tocados.add(g);
          if (!tocadosCodigo.has(cod)) tocadosCodigo.set(cod, new Set());
          tocadosCodigo.get(cod)!.add(g);
          if (principal && g.pedido.id !== principal && !elegido && !otraNota.includes(g.pedido.id)) otraNota.push(g.pedido.id);
        }
        asignaciones.push({ pedidoId: g.pedido.id, cantidad: toma, adelanto });
        if (solo) continue; // el precio ES el de la nota: no hay con qué compararlo
        // Target (soloNeto): solo cuenta si el neto de la factura es MÁS CARO que el de la nota.
        if (f.soloNeto ? c(neto(r.precioUnitario, r.bonificacion)) > c(neto(g.precioLista, g.descuento)) + TOL_PRECIO
          : Math.abs(c(r.precioUnitario) - c(g.precioLista)) > TOL_PRECIO || Math.abs((r.bonificacion || 0) - (g.descuento || 0)) > 0.001) {
          // dif_neta = (precio factura neto − precio pedido neto) × cantidad, redondeada una sola vez.
          const dif = Math.round((neto(r.precioUnitario, r.bonificacion) - neto(g.precioLista, g.descuento)) * toma * 100);
          difPrecio.push({ pedidoId: g.pedido.id, cantidad: toma, precioPedido: g.precioLista, descuentoPedido: g.descuento, precioFactura: r.precioUnitario, bonificacionFactura: r.bonificacion, diferencia: p(dif) });
        }
      }
      const sinPedir = resto;
      const deNota = usados[0] ?? grupos[grupos.length - 1];
      if (solo && deNota) {
        r.precioUnitario = deNota.precioLista;
        r.bonificacion = deNota.descuento || 0;
        r.descripcion = sinColorNumero(deNota.descripcion).replace(/\s·\s/g, ' ');
        r.total = p(c(neto(r.precioUnitario, r.bonificacion) * r.cantidad));
        const conSaldo = grupos.filter((g) => usados.includes(g) || g.cantidad > (antes.get(g) ?? 0) && libreDe(g, f.fecha) > 0);
        if (conSaldo.some((g) => Math.abs(c(neto(g.precioLista, g.descuento)) - c(neto(r.precioUnitario, r.bonificacion))) > TOL_PRECIO)) {
          dosPrecios.push(`${cod} (${etiqueta(deNota.pedido)}: ${fmt(r.precioUnitario)} con ${r.bonificacion}%)`);
        }
      }
      const facturasPrevias = [...(historial.get(cod) ?? [])];
      if (!historial.has(cod)) historial.set(cod, []);
      historial.get(cod)!.push({ factura: f.numero || (f.remito ? `remito ${f.remito}` : f.id), cantidad: r.cantidad, adelanto: asignaciones.some((a) => a.adelanto), fecha: f.fecha || '' });
      const netoSinPedir = c(neto(r.precioUnitario, r.bonificacion) * sinPedir);
      const totalCalc = c(neto(r.precioUnitario, r.bonificacion) * r.cantidad);
      const referencia = usados.length ? usados : grupos;
      return {
        codigo: cod,
        descripcion: r.descripcion,
        cantidad: r.cantidad,
        asignaciones,
        sinPedir,
        posibleDobleCobro: !solo && sinPedir > 0 && yaAdelantado,
        noEstaEnPedidos: grupos.length === 0,
        facturasPrevias,
        netoSinPedir: p(netoSinPedir),
        conImpuestosSinPedir: p(Math.round(netoSinPedir * factor)),
        difPrecio,
        totalCalculado: p(totalCalc),
        totalImpreso: r.total,
        totalOk: Math.abs(totalCalc - c(r.total)) <= tolRenglon(r.cantidad),
        pedidoCantidad: referencia.length ? referencia.reduce((s, g) => s + g.cantidad, 0) : null,
        yaFacturadoAntes: referencia.reduce((s, g) => s + (antes.get(g) ?? 0), 0),
        precioPedido: (solo ? deNota : referencia[0])?.precioLista ?? null,
        bonifPedido: (solo ? deNota : referencia[0])?.descuento ?? null,
        faltante: 0,
        otraNota,
        remito: null,
      };
    });

    if (solo) f.subtotal = p(f.renglones.reduce((s, r) => s + c(r.total), 0)); // lo que daría con el precio de la nota

    // 2. Faltantes: lo que sigue pendiente, en los pedidos de donde salió, de cada código facturado.
    const faltantes: { codigo: string; pedido: number; facturado: number; faltan: number }[] = [];
    for (const [cod, gs] of tocadosCodigo) {
      const pedido = [...gs].reduce((s, g) => s + g.cantidad, 0);
      const faltan = [...gs].reduce((s, g) => s + libreDe(g, f.fecha), 0);
      for (const r of renglones) if (r.codigo === cod) r.faltante = faltan;
      if (faltan > 0) faltantes.push({ codigo: cod, pedido, facturado: pedido - faltan, faltan });
    }

    // 3. Remito: cantidades por código contra la factura, y talles contra lo pedido.
    const difRemito: ResultadoFactura['difRemito'] = [];
    const tallesNoPedidos: ResultadoFactura['tallesNoPedidos'] = [];
    if (rem) {
      const fact = new Map<string, number>();
      for (const r of renglones) fact.set(r.codigo, (fact.get(r.codigo) ?? 0) + r.cantidad);
      const llego = new Map<string, number>();
      for (const x of rem.renglones) {
        const cod = normCodigo(x.codigo);
        llego.set(cod, (llego.get(cod) ?? 0) + (Number(x.cantidad) || 0));
        const libres = tallesLibres.get(cod);
        if (!libres) continue; // código sin pedir: ya lo marca la factura
        for (const t of x.talles) {
          if (!(t.cantidad > 0)) continue;
          // Una nota sin talles (talle '') acepta cualquier talle: se controla el total del artículo.
          const claves = [...[...libres.keys()].filter((k) => k && mismoTalle(k, t.talle)), ...(libres.has('') ? [''] : [])];
          let resta = t.cantidad;
          for (const k of claves) {
            const toma = Math.min(resta, libres.get(k) ?? 0);
            libres.set(k, (libres.get(k) ?? 0) - toma);
            resta -= toma;
          }
          if (resta > 0) tallesNoPedidos.push({ codigo: cod, talle: t.talle, llegaron: t.cantidad, pedidos: t.cantidad - resta });
        }
      }
      for (const r of renglones) r.remito = llego.get(r.codigo) ?? 0;
      for (const cod of new Set([...fact.keys(), ...llego.keys()])) {
        const a = fact.get(cod) ?? 0, b = llego.get(cod) ?? 0;
        if (a !== b) difRemito.push({ codigo: cod, factura: a, remito: b });
      }
    }

    const aritmetica: ControlAritmetico = solo ? { ...controlAritmetico(f), errores: [] } : controlAritmetico(f);
    const totalSinPedirNeto = p(renglones.reduce((s, r) => s + c(r.netoSinPedir), 0));
    const totalSinPedirConImpuestos = p(renglones.reduce((s, r) => s + c(r.conImpuestosSinPedir), 0));
    const difs = renglones.flatMap((r) => r.difPrecio);
    const totalDifPrecio = p(difs.reduce((t, d) => t + c(d.diferencia), 0));
    const difMas = p(difs.filter((d) => d.diferencia > 0).reduce((t, d) => t + c(d.diferencia), 0));
    const difMenos = p(difs.filter((d) => d.diferencia < 0).reduce((t, d) => t + c(d.diferencia), 0));
    const codigosSinNota = [...new Set(renglones.filter((r) => r.noEstaEnPedidos).map((r) => r.codigo))];
    const faltaNota = !!remitos && renglones.length > 0 && renglones.every((r) => r.noEstaEnPedidos);
    const faltaRemito = !!remitos && !rem || solo && !renglones.length;
    const unidadesFactura = renglones.reduce((s, r) => s + r.cantidad, 0);
    const unidadesSinNota = renglones.reduce((s, r) => s + r.sinPedir, 0);
    const articulosSinNota = renglones.filter((r) => r.sinPedir > 0).length;
    // Varios artículos y más de la mitad de las unidades: uno o dos renglones de más siguen siendo «facturado sin pedir».
    const notaFaltante = !faltaNota && articulosSinNota >= 3 && unidadesSinNota * 2 > unidadesFactura;

    const motivos: string[] = [];
    let criticas = 0, medias = 0;
    if (solo && renglones.length) {
      medias++;
      motivos.push('SIN FACTURA: la entrega está solo con el remito; precio y descuento salen de la nota de pedido. Cuando llegue la factura, sumala acá para controlar el precio.');
    }
    if (dosPrecios.length) {
      medias++;
      motivos.push(`PRECIO DE LA NOTA: ${dosPrecios.join(', ')} también ${dosPrecios.length > 1 ? 'están' : 'está'} en otra nota con otro precio. Si no es esa, tildá la nota correcta antes de cargar.`);
    }
    if (!solo && f.preciosNota?.length) {
      const distintos = f.preciosNota.flatMap((x) => {
        const r = f.renglones.find((y) => claveCodigo(y.codigo) === claveCodigo(x.codigo));
        const a = neto(x.precioUnitario, x.bonificacion), b = r ? neto(r.precioUnitario, r.bonificacion) : a;
        return r && Math.abs(c(a) - c(b)) > TOL_PRECIO ? [`${r.codigo} (cargado a ${fmt(a)}, factura ${fmt(b)})`] : [];
      });
      if (distintos.length) {
        medias++;
        motivos.push(`COSTO: se cargó con el precio de la nota y la factura trae otro: ${distintos.join(', ')}. El costo en Shopify no cambia solo: corregilo a mano.`);
      }
    }
    if (faltaRemito) motivos.push('INCOMPLETA: falta subir la foto del remito.');
    if (notaFaltante) {
      motivos.push(`NOTA FALTANTE: ${unidadesSinNota} de ${unidadesFactura} u. (${articulosSinNota} de ${renglones.length} artículos) no salen de ninguna nota de pedido cargada. Falta subir la nota de este pedido, o el proveedor ${solo ? 'mandó' : 'facturó'} un pedido que no es nuestro: revisar antes de reclamar.`);
    }
    if (faltaNota) motivos.push(`INCOMPLETA: falta la nota de pedido. Ningún artículo ${solo ? 'del remito' : 'de la factura'} está en las notas pendientes (las de las listas de pendientes de Trello o subidas a mano): subila o tildala a mano.`);
    // 1. Primer control (gax, 12-nov-2026): el remito tiene que traer lo mismo que la factura.
    const faltanRemito = difRemito.filter((d) => d.remito < d.factura);
    if (faltanRemito.length) {
      criticas++;
      motivos.push(`REMITO: facturaron más de lo que dice el remito: ${faltanRemito.map((d) => `${d.codigo} (factura ${d.factura}, remito ${d.remito})`).join(', ')}.`);
    }
    const sobranRemito = difRemito.filter((d) => d.remito > d.factura);
    if (sobranRemito.length) {
      medias++;
      motivos.push(`REMITO: llegó más de lo facturado: ${sobranRemito.map((d) => `${d.codigo} (remito ${d.remito}, factura ${d.factura})`).join(', ')}.`);
    }
    if (!solo && rem && f.remito && rem.numero && !mismoNumero(rem.numero, f.remito)) {
      medias++;
      motivos.push(`REMITO: el remito cargado es el ${rem.numero} y la factura dice ${f.remito}: ¿es el remito correcto?`);
    }
    // 2. Después, la nota de pedido contra lo facturado y lo que llegó.
    const sinPedir = renglones.filter((r) => r.sinPedir > 0);
    if (sinPedir.length && !faltaNota) {
      criticas++;
      if (solo) motivos.push(`LLEGÓ SIN PEDIR: ${sinPedir.map((r) => `${r.codigo} (${r.sinPedir})`).join(', ')}: el remito trae más de lo que queda en las notas de pedido.`);
      else motivos.push(`FACTURADO SIN PEDIR: ${sinPedir.map((r) => `${r.codigo} (${r.sinPedir})`).join(', ')}: ${fmt(totalSinPedirNeto)} neto, ${fmt(totalSinPedirConImpuestos)} con impuestos.`);
      if (codigosSinNota.length) motivos.push(`${codigosSinNota.join(', ')} no figura en ninguna nota de pedido pendiente: ¿falta cargar un pedido?`);
    }
    // Está en un pedido especial, pero lo facturaron con otro descuento: se avisa, no se descuenta solo.
    if (!solo) for (const r of sinPedir) {
      const bonif = f.renglones.find((x) => normCodigo(x.codigo) === r.codigo)?.bonificacion ?? 0;
      const g = (mapa.get(r.codigo) ?? []).find((x) => otroDescuento(x, bonif) && notaDisponible(x.pedido, f.fecha, abierta) && libreDe(x, f.fecha) > 0);
      if (g) motivos.push(`DESCUENTO: ${r.codigo} está en el pedido especial «${g.pedido.nombre}» con ${g.descuento}% y lo facturaron con ${bonif}%. Si es de ese pedido, tildá la nota a mano.`);
    }
    const dobles = renglones.filter((r) => r.posibleDobleCobro);
    if (dobles.length) {
      criticas++;
      for (const r of dobles) {
        const adelantos = r.facturasPrevias.filter((x) => x.adelanto);
        const previas = adelantos.map((x) => `${x.factura} (${x.cantidad})`).join(', ');
        // Dos facturas del mismo día: no se sabe cuál «adelantó»; se dice lo que pasó y qué mirar.
        if (adelantos.length && f.fecha && adelantos.every((x) => x.fecha === f.fecha)) {
          motivos.push(`DOBLE COBRO: ${r.codigo} también se facturó el mismo día en ${previas} y la nota no alcanza para las dos: si llegó con los dos remitos, mandaron ${r.sinPedir} u. de más (o falta una nota); si llegó una sola vez, lo cobraron dos veces.`);
        } else {
          motivos.push(`DOBLE COBRO: ${r.codigo} ya había sido facturado como adelanto en ${previas || 'una factura anterior'}.`);
        }
      }
    }
    if (difMas > 0 && opciones.precioInforma) {
      medias++;
      const n = renglones.filter((r) => r.difPrecio.some((d) => d.diferencia > 0)).length;
      const x = conImpuestos(difMas, f);
      motivos.push(`PRECIO: ${n} artículo(s) facturados más caros que en la nota de pedido: ${fmt(x.neto)} neto + IVA ${fmt(x.iva)} + percepciones ${fmt(x.percepciones)} = ${fmt(x.total)}. iD factura al precio del día: solo se informa a administración, no se reclama.`);
    } else if (difMas > 0) {
      criticas++;
      const n = renglones.filter((r) => r.difPrecio.some((d) => d.diferencia > 0)).length;
      const x = conImpuestos(difMas, f);
      motivos.push(`PRECIO: ${n} artículo(s) más caros que en el pedido: ${fmt(x.neto)} neto + IVA ${fmt(x.iva)} + percepciones ${fmt(x.percepciones)} = ${fmt(x.total)}. Pedir nota de crédito por ${fmt(x.neto)} neto más impuestos.`);
    }
    if (difMenos < 0) {
      medias++;
      const n = renglones.filter((r) => r.difPrecio.some((d) => d.diferencia < 0)).length;
      motivos.push(`PRECIO: ${n} artículo(s) más baratos o con otra bonificación que en el pedido (${fmt(-difMenos)} neto a favor): revisar.`);
    }
    if (difs.some((d) => d.diferencia === 0)) {
      medias++;
      motivos.push('PRECIO: hay artículos con otra lista y otra bonificación que dan el mismo neto: revisar.');
    }
    if (tallesNoPedidos.length) {
      medias++;
      motivos.push(`TALLES: llegaron talles que no se pidieron: ${tallesNoPedidos.map((t) => `${t.codigo} talle ${t.talle} (llegaron ${t.llegaron}, pedidos ${t.pedidos})`).join(', ')}.`);
    }
    const deOtra = new Map<string, string[]>();
    for (const r of renglones) for (const id of r.otraNota) deOtra.set(id, [...(deOtra.get(id) ?? []), `${r.codigo} (${r.asignaciones.filter((a) => a.pedidoId === id).reduce((s, a) => s + a.cantidad, 0)})`]);
    if (deOtra.size) {
      medias++;
      for (const [id, cods] of deOtra) {
        const x = porId.get(id);
        motivos.push(`OTRA NOTA: ${cods.join(', ')} ${cods.length > 1 ? 'corresponden' : 'corresponde'} al pedido ${etiqueta(x)} del ${fechaAr(x?.fecha || '')}, no al ${etiqueta(porId.get(principal!))}.`);
      }
    }
    if (faltantes.length) {
      // 15-dic-2026, gax: lo que queda por entregar de la nota no es una diferencia de esta entrega: no la marca ⚠️.
      motivos.push(`FALTA DEL PEDIDO: ${faltantes.map((x) => `${x.codigo} (pedido ${x.pedido}, ${solo ? 'entregado' : 'facturado'} ${x.facturado}, quedan ${x.faltan} por entregar)`).join(', ')}. No es un faltante de la entrega: es lo que todavía no ${solo ? 'mandaron' : 'facturaron'} de la nota.`);
    }
    const malSumados = renglones.filter((r) => !r.totalOk);
    if (malSumados.length) { medias++; motivos.push(`CUENTAS: ${malSumados.length} renglón(es) mal calculados.`); }
    if (aritmetica.errores.length) { medias++; motivos.push(...aritmetica.errores.map((e) => `CUENTAS: ${e}`)); }
    if (renglones.some((r) => r.asignaciones.some((a) => a.adelanto))) {
      medias++;
      motivos.push('ADELANTO: toma unidades de un pedido posterior; no deben volver a facturarse.');
    }
    const pedidosCubiertos = [...new Set(renglones.flatMap((r) => r.asignaciones.map((a) => a.pedidoId)))];
    const propios = new Set([...tocados].map((g) => g.pedido.id));
    const pendientePedidos = [...mapa.values()].flat()
      .filter((g) => propios.has(g.pedido.id) && libreDe(g, f.fecha) > 0)
      .map((g) => ({ pedidoId: g.pedido.id, codigo: g.codigo, descripcion: g.descripcion, pendiente: libreDe(g, f.fecha) }));
    const reclamo = conImpuestos(solo ? 0 : p((opciones.precioInforma ? 0 : c(difMas)) + c(totalSinPedirNeto)), f);
    const incompleta = faltaRemito || faltaNota;
    resultados.push({
      factura: f,
      pedidoPrincipal: principal,
      pedidosCubiertos,
      renglones,
      aritmetica,
      totalSinPedirNeto,
      totalSinPedirConImpuestos,
      totalDifPrecio,
      estado: criticas || medias || incompleta ? 'revisar' : 'ok',
      semaforo: incompleta ? 'incompleta' : criticas ? 'reclamar' : medias ? 'observaciones' : 'ok',
      motivos,
      checklist: [],
      unidades: renglones.reduce((s, r) => s + r.cantidad, 0),
      pedidosCompletos: pedidosCubiertos.length > 0 && pedidosCubiertos.every((id) =>
        [...mapa.values()].every((gs) => gs.every((g) => g.pedido.id !== id || libreDe(g, f.fecha) <= 0))),
      faltaRemito,
      faltaNota,
      codigosSinNota,
      notaFaltante,
      unidadesSinNota,
      remito: rem,
      difRemito,
      tallesNoPedidos,
      retirados: (rem?.renglones ?? []).flatMap((x) => x.talles.length
        ? x.talles.filter((t) => (Number(t.retirado) || 0) > 0).map((t) => ({ codigo: normCodigo(x.codigo), talle: t.talle, cantidad: Number(t.retirado) }))
        : (Number(x.retirado) || 0) > 0 ? [{ codigo: normCodigo(x.codigo), talle: '', cantidad: Number(x.retirado) }] : []),
      pendientePedidos,
      reclamo,
      precioInformativo: !!opciones.precioInforma && difMas > 0,
    });
  }

  // Pendientes por pedido y talle, con el estado final de todas las facturas.
  // Lo marcado en verde en la planilla cuenta como entregado (el talle se sabe por la celda).
  const pendientes: PendienteTalle[] = [];
  const consumidoPorPedido: Record<string, number> = {};
  for (const grupos of mapa.values()) {
    for (const g of grupos) {
      const usado = consumido(g, FIN);
      consumidoPorPedido[g.pedido.id] = (consumidoPorPedido[g.pedido.id] ?? 0) + usado;
      const lleno = usado >= g.cantidad;
      const verde = g.porTalle.reduce((s, t) => s + t.entregado, 0);
      for (const t of g.porTalle) {
        const facturado = lleno ? t.cantidad
          : t.entregado >= t.cantidad ? t.cantidad
          : usado <= verde ? t.entregado // solo lo pintado en verde: se sabe qué talle
          : null;
        pendientes.push({
          pedidoId: g.pedido.id, codigo: g.codigo, descripcion: g.descripcion, talle: t.talle, pedido: t.cantidad,
          facturado, pendiente: facturado === null ? null : t.cantidad - facturado,
        });
      }
    }
  }

  // Lo que falta entregar de la nota, con TODAS las facturas (16-dic-2026, gax: «siento que todo eso ya entró»; factura
  // iD 0016-00006581, ropa del 14/12: la nota 00002779 decía 634 u. pendientes porque el calzado llegó con otra factura
  // controlada después). Una nota cuya tarjeta salió de pendientes o se archivó ya no espera nada.
  for (const res of resultados) {
    res.pendientePedidos = res.pendientePedidos
      .filter((x) => { const p = porId.get(x.pedidoId); return !p?.archivada && !p?.cerradaDesde; })
      .map((x) => {
        const g = (mapa.get(x.codigo) ?? []).find((y) => y.pedido.id === x.pedidoId);
        return { ...x, pendiente: g ? libreDe(g, FIN) : x.pendiente };
      })
      .filter((x) => x.pendiente > 0);
    if (!res.pendientePedidos.length && res.pedidosCubiertos.length) res.pedidosCompletos = true;
  }

  // Checklist de depósito: los talles del remito; sin remito, los del pedido solo si la factura completa el código.
  const tallesDe = (pedidoId: string, codigo: string) =>
    ((mapa.get(codigo) ?? []).find((g) => g.pedido.id === pedidoId)?.porTalle ?? []).map((t) => ({ talle: t.talle, cantidad: t.cantidad }));
  for (const res of resultados) {
    const delRemito = new Map<string, TalleCantidad[]>();
    const retiradoCodigo = new Map<string, number>(); // marcas a mano del artículo entero (sin talles)
    for (const x of res.remito?.renglones ?? []) {
      const cod = normCodigo(x.codigo);
      if (x.talles.length) delRemito.set(cod, [...(delRemito.get(cod) ?? []), ...x.talles.filter((t) => t.cantidad > 0)]);
      else if ((Number(x.retirado) || 0) > 0) retiradoCodigo.set(cod, (retiradoCodigo.get(cod) ?? 0) + Number(x.retirado));
    }
    const notaRetirado = (n: number) => (n > 0 ? `Salieron ${n} para órdenes (marcado a mano en el remito): no se cargan` : '');
    const unir = (...xs: string[]) => xs.filter(Boolean).join(' · ');
    res.checklist = res.renglones.map((r) => {
      const remitoTalles = delRemito.get(r.codigo);
      if (remitoTalles?.length) {
        // Se carga lo del remito menos lo que salió para órdenes.
        const talles = sumarTalles(remitoTalles);
        const retirado = talles.reduce((s, t) => s + (t.retirado ?? 0), 0);
        return {
          codigo: r.codigo, descripcion: r.descripcion, cantidad: r.cantidad,
          talles: talles.map((t) => (t.retirado ? { talle: t.talle, cantidad: Math.max(0, t.cantidad - t.retirado), retirado: t.retirado } : { talle: t.talle, cantidad: t.cantidad })),
          nota: unir(r.sinPedir > 0 ? `${r.sinPedir} sin pedir: controlar que no sea otro color` : '', notaRetirado(retirado)),
          ...(retirado ? { retirado } : {}),
        };
      }
      const retirado = retiradoCodigo.get(r.codigo) ?? 0;
      const partes = r.asignaciones.map((a) => {
        const g = (mapa.get(r.codigo) ?? []).find((x) => x.pedido.id === a.pedidoId);
        if (!g) return null;
        if (a.cantidad === g.cantidad) return tallesDe(a.pedidoId, r.codigo);
        // Facturaron justo lo que no estaba en verde: son esos talles.
        const sinVerde = g.porTalle.filter((t) => t.entregado < t.cantidad).map((t) => ({ talle: t.talle, cantidad: t.cantidad - t.entregado }));
        const nVerde = g.porTalle.reduce((s, t) => s + t.entregado, 0);
        return nVerde > 0 && g.facturado === a.cantidad && a.cantidad === sinVerde.reduce((s, t) => s + t.cantidad, 0) ? sinVerde : null;
      });
      // Si salió algo para órdenes sin decir de qué talle, no se sabe qué talle cargar: se cuenta el total.
      const deducibles = r.sinPedir === 0 && !retirado && partes.length > 0 && partes.every((x) => x !== null);
      return {
        codigo: r.codigo,
        descripcion: r.descripcion,
        cantidad: r.cantidad,
        talles: deducibles ? sumarTalles(partes.flat() as { talle: string; cantidad: number }[]) : null,
        nota: unir(r.sinPedir > 0 ? `${r.sinPedir} sin pedir: controlar que no sea otro color` : deducibles ? '' : 'Talle a confirmar por depósito', notaRetirado(retirado)),
        ...(retirado ? { retirado } : {}),
      };
    });
  }

  return { facturas: resultados, pendientes, consumidoPorPedido, estado: resultados.some((r) => r.estado === 'revisar') ? 'revisar' : 'ok' };
}

function sumarTalles(xs: { talle: string; cantidad: number; retirado?: number }[]) {
  const m = new Map<string, { cantidad: number; retirado: number }>();
  for (const x of xs) {
    const v = m.get(x.talle) ?? { cantidad: 0, retirado: 0 };
    v.cantidad += x.cantidad;
    v.retirado += Number(x.retirado) || 0;
    m.set(x.talle, v);
  }
  return [...m.entries()].map(([talle, v]) => (v.retirado ? { talle, cantidad: v.cantidad, retirado: v.retirado } : { talle, cantidad: v.cantidad }));
}

/** $ 1.234.567,89 */
export function fmt(n: number): string {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const s = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '-' : ''}$ ${s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${s[1]}`;
}

/** Mensaje corto para el grupo de pagos: «Factura X ✅ OK: pedido Y, N pares, total $Z, vence DD/MM, completa». */
/** Lo que se encontró, sin indicaciones de qué hacer (gax, 16-nov-2026: el mensaje a administración solo informa la diferencia). */
export function motivoInformativo(m: string): string {
  return m
    .replace(/ Pedir nota de crédito por .*$/, '')
    .replace(/: revisar\.$/, '.')
    .replace(/ no figura en ninguna nota de pedido pendiente: ¿falta cargar un pedido\?$/, ' no figura en ninguna nota de pedido.')
    .replace(/: ¿es el remito correcto\?$/, '.')
    .replace(/: subila o tildala a mano\.$/, '.')
    .replace(/: revisar antes de reclamar\.$/, '.')
    .replace(/ iD factura al precio del día: solo se informa a administración, no se reclama\.$/, '');
}

/** Lo que vino sin pedirse: lo único que no tiene que pasar (va primero en el mensaje). */
const esNoPedido = (m: string) => /^(FACTURADO SIN PEDIR|LLEGÓ SIN PEDIR|DOBLE COBRO|TALLES):/.test(m) || / no figura en ninguna nota de pedido/.test(m);

/** Las diferencias encontradas, como información: primero lo que vino sin pedirse. */
export function diferenciasInformativas(motivos: string[]): string[] {
  const noPedido = motivos.filter(esNoPedido), resto = motivos.filter((m) => !esNoPedido(m));
  const out: string[] = [];
  if (noPedido.length) out.push('Vino algo que no se pidió:', ...noPedido.map((m) => `- ${motivoInformativo(m)}`));
  if (resto.length) out.push(noPedido.length ? 'Otras diferencias encontradas:' : 'Diferencias encontradas:', ...resto.map((m) => `- ${motivoInformativo(m)}`));
  return out;
}

/**
 * Lo que le importa a administración (16-nov-2026, gax: «tocar el botón y que se abra solo»; «solamente tiene que
 * informar la diferencia… que no manden algo que no se pidió»). Afuera lo interno del control: a qué nota
 * corresponde cada artículo (OTRA NOTA), lo que falta entregar, adelantos y avisos de carga.
 */
const PARA_ADMIN = /^(NO LLEGÓ:|NOTA FALTANTE:|FACTURADO SIN PEDIR:|LLEGÓ SIN PEDIR:|DOBLE COBRO:|TALLES:|REMITO: facturaron |REMITO: llegó |CUENTAS:)| no figura en ninguna nota de pedido/;

function lineasPrecio(r: ResultadoFactura): string[] {
  const out: string[] = [];
  for (const x of r.renglones) for (const d of x.difPrecio) {
    if (!d.diferencia) continue;
    out.push(`- ${x.codigo} ${x.descripcion}: facturado a ${fmt(d.precioFactura)} con ${d.bonificacionFactura}%; en el pedido, ${fmt(d.precioPedido)} con ${d.descuentoPedido}% (${d.cantidad} u.): ${fmt(Math.abs(d.diferencia))} neto ${d.diferencia > 0 ? 'de más' : 'de menos'}.`);
  }
  const mas = Math.round(r.renglones.flatMap((x) => x.difPrecio).reduce((t, d) => t + (d.diferencia > 0 ? Math.round(d.diferencia * 100) : 0), 0)) / 100;
  if (mas > 0) {
    const x = conImpuestos(mas, r.factura);
    out.push(`  Facturado de más por precio: ${fmt(x.neto)} neto + IVA ${fmt(x.iva)} + percepciones ${fmt(x.percepciones)} = ${fmt(x.total)}.`);
  }
  return out;
}

/**
 * Lo que todavía falta entregar de las notas de esta factura (14-dic-2026, gax: «el mail me lo sigue armando como que
 * está todo bien y no marca la diferencia de entrega»; para todos los que tienen nota de pedido). No es un error
 * (entrega parcial): solo informa. Se corta en `max` artículos.
 */
/** La nota de iD trae a veces un número en la columna Color («VELOCE · 1»): no dice nada, no se muestra. */
export const sinColorNumero = (d: string) => d.replace(/\s·\s\d{1,3}$/, '');

export function lineasPendienteNota(r: ResultadoFactura, nombrePedido: (id: string) => string = (id) => id, max = 25): string[] {
  const xs = (r.pendientePedidos ?? []).filter((x) => x.pendiente > 0);
  if (!xs.length) return [];
  const total = xs.reduce((t, x) => t + x.pendiente, 0);
  const notas = [...new Set(xs.map((x) => x.pedidoId))];
  const varias = notas.length > 1;
  const lineas = xs.slice(0, max).map((x) => `- ${varias ? `${nombrePedido(x.pedidoId)} · ` : ''}${x.codigo} ${sinColorNumero(x.descripcion)}: faltan ${x.pendiente} u.`);
  if (xs.length > max) lineas.push(`- … y ${xs.length - max} artículo(s) más.`);
  return [`⏳ De la nota ${notas.map(nombrePedido).join(' + ')} todavía falta entregar ${total} u. en ${xs.length} artículo(s):`, ...lineas];
}

/** Texto para administración: la factura, el remito y si coincide con la nota de pedido. Solo informa. */
/**
 * Grupo Blanco (16-dic-2026, gax: «avisar como atención en el mail»): las notas de crédito aplicadas a la factura,
 * con lo que queda a pagar. Vacío si no tiene.
 */
export function lineasNotaCredito(f: Factura): string[] {
  const ncs = f.notasCredito ?? [];
  if (!ncs.length) return [];
  const out = ncs.map((n) => {
    const dePrecio = (x: RenglonFactura) => { const r = f.renglones.find((y) => claveCodigo(y.codigo) === claveCodigo(x.codigo)); return !!r && esRenglonDePrecio(x, r); };
    const pares = n.renglones.filter((x) => !dePrecio(x)), precio = n.renglones.filter(dePrecio);
    const u = pares.reduce((s, x) => s + x.cantidad, 0);
    const que = [
      ...(pares.length ? [`${u} u. de ${[...new Set(pares.map((x) => x.codigo))].join(', ')}`] : []),
      ...(precio.length ? [`diferencia de precio de ${[...new Set(precio.map((x) => x.codigo))].join(', ')}`] : []),
    ].join('; ');
    return `⚠️ Atención: nota de crédito ${n.numero}${n.fecha ? ` del ${fechaAr(n.fecha)}` : ''} por ${fmt(n.total)}${que ? ` (${que})` : ''}, aplicada a esta factura.`;
  });
  out.push(`Total de la factura ${fmt(f.sinNotas?.total ?? f.total)} menos la nota de crédito: a pagar ${fmt(f.total)}.`);
  return out;
}

export function mensajePagos(r: ResultadoFactura, condicionesPago = '', nombrePedido: (id: string) => string = (id) => id, ingreso = ''): string {
  const f = r.factura;
  const remito = r.remito?.numero || f.remito;
  const vence = f.vencimiento ? `vence ${fechaAr(f.vencimiento).slice(0, 5)}` : f.condicionVenta ? f.condicionVenta : 'sin vencimiento';
  const lineas = [
    f.soloRemito
      ? `Remito ${remito || '(sin número)'}: la factura todavía no llegó. Según la nota de pedido, ${fmt(f.subtotal)} neto (sin IVA).`
      : `Factura ${f.numero} del ${fechaAr(f.fecha)}${remito ? `, remito ${remito}` : ''}: total ${fmt(f.sinNotas?.total ?? f.total)}, ${vence}.`,
    ...lineasNotaCredito(f),
    // El día que entró la mercadería (21-nov-2026, gax: «si al mail le podemos poner qué día entró»).
    ...(ingreso ? [`La mercadería entró el ${fechaAr(ingreso)}.`] : []),
    // Si casi nada sale de las notas, no se nombran como «el pedido» (24-nov-2026, factura 0016-00006439).
    r.notaFaltante
      ? `${r.unidades} u.: ${r.unidadesSinNota} u. no están en ninguna nota de pedido cargada${r.pedidosCubiertos.length ? `; solo ${r.unidades - r.unidadesSinNota} u. salen de ${r.pedidosCubiertos.map(nombrePedido).join(' + ')}` : ''}.`
      : r.pedidosCubiertos.length
        ? `Pedido ${r.pedidosCubiertos.map(nombrePedido).join(' + ')}: ${r.unidades} u., entrega ${r.pedidosCompletos ? 'completa' : 'parcial'}.`
        : `${r.unidades} u., sin pedido asociado.`,
  ];
  const motivos = r.motivos.filter((m) => PARA_ADMIN.test(m));
  const precio = lineasPrecio(r);
  if (r.semaforo === 'incompleta') lineas.push('⏳ Control incompleto: falta el remito o la nota de pedido.');
  else if (r.notaFaltante) {
    lineas.push(`⚠️ No encontramos la nota de pedido de ${f.soloRemito ? 'este remito' : 'esta factura'}: puede faltar cargarla o puede ser un pedido que no es nuestro. Lo estamos revisando.`);
    lineas.push(...diferenciasInformativas(motivos.filter((m) => !/^NOTA FALTANTE:/.test(m))));
    if (precio.length) lineas.push('Precio distinto al del pedido:', ...precio);
  }
  else if (!motivos.length && !precio.length) lineas.push(r.pendientePedidos.some((x) => x.pendiente > 0) ? `✅ Lo ${f.soloRemito ? 'que llegó' : 'facturado'} coincide con la nota de pedido.` : '✅ Coincide con la nota de pedido: OK.');
  else {
    lineas.push('⚠️ Diferencias con la nota de pedido:');
    lineas.push(...diferenciasInformativas(motivos));
    if (precio.length) lineas.push('Precio distinto al del pedido:', ...precio);
  }
  if (r.semaforo !== 'incompleta') lineas.push(...lineasPendienteNota(r, nombrePedido));
  if (condicionesPago.trim()) lineas.push(`Recordar: ${condicionesPago.trim()}.`);
  return lineas.join('\n');
}

/**
 * Lo facturado que el depósito marcó «no llegó» (14-dic-2026, gax: «facturaron y remitieron y no llegó… el mail no
 * debería ser así»). Solo cuenta lo sacado de la carga y no cargado. Suma un motivo «NO LLEGÓ» (va en el mail a
 * administración y en la planilla) y, si estaba todo OK, pasa a ⚠️ observaciones (no a reclamo: la entrega se sigue
 * cerrando sola).
 */
export function conNoLlego(r: ResultadoFactura, codigos: Iterable<string>, parciales: { codigo: string; faltan: { talles: { talle: string; cantidad: number }[]; unidades: number; pack?: number } }[] = []): ResultadoFactura {
  const set = new Set([...codigos].map(claveCodigo));
  // Llegó una parte (14-dic-2026, gax: «que no se cancele todo el producto, sino que cuando uno pone las cantidades ahí
  // escriba»): en la carga se escribió menos de lo que dice el remito. Lo ya informado no se repite.
  const ya = new Set((r.noLlegaron ?? []).map((n) => claveCodigo(n.codigo)));
  const parte = new Map(parciales.filter((p) => p.faltan.unidades > 0 && !set.has(claveCodigo(p.codigo))).map((p) => [claveCodigo(p.codigo), p]));
  for (const k of ya) { set.delete(k); parte.delete(k); }
  if (!set.size && !parte.size) return r;
  const por = new Map<string, { codigo: string; descripcion: string; cantidad: number; neto: number; talles?: string }>();
  const motivos: string[] = [];
  for (const x of r.factura.renglones) {
    const k = claveCodigo(x.codigo);
    if (!set.has(k) && !parte.has(k)) continue;
    const a = por.get(k) ?? { codigo: x.codigo, descripcion: x.descripcion, cantidad: 0, neto: 0 };
    a.cantidad += x.cantidad; a.neto = Math.round((a.neto + (Number(x.total) || 0)) * 100) / 100;
    por.set(k, a);
  }
  const noLlegaron: NonNullable<ResultadoFactura['noLlegaron']> = [];
  for (const [k, a] of por) {
    const p = parte.get(k);
    if (!p) {
      noLlegaron.push(a);
      motivos.push(`NO LLEGÓ: ${a.codigo} ${a.descripcion}: ${a.cantidad} u. ${r.factura.soloRemito ? 'del remito' : 'facturadas'} que no llegaron: el depósito lo sacó de la carga (${fmt(a.neto)} neto).`);
      continue;
    }
    // Las cantidades de la carga van en unidades; en los packs de iD la factura cuenta packs.
    const facturadas = a.cantidad * (p.faltan.pack ?? 1);
    const neto = facturadas > 0 ? Math.round((a.neto / facturadas) * p.faltan.unidades * 100) / 100 : 0;
    const talles = p.faltan.talles.map((t) => `${t.talle === 'u.' ? '' : `${t.talle} `}×${t.cantidad}`).join(', ');
    noLlegaron.push({ codigo: a.codigo, descripcion: a.descripcion, cantidad: p.faltan.unidades, neto, talles });
    motivos.push(`NO LLEGÓ: ${a.codigo} ${a.descripcion}: ${p.faltan.unidades} u. no llegaron${talles ? ` (${talles})` : ''}: el depósito cargó menos de lo que dice el remito${neto ? ` (${fmt(neto)} neto)` : ''}.`);
  }
  if (!noLlegaron.length) return r;
  return { ...r, noLlegaron: [...(r.noLlegaron ?? []), ...noLlegaron], motivos: [...motivos, ...r.motivos], semaforo: r.semaforo === 'ok' ? 'observaciones' : r.semaforo };
}

/** El mail a administración, listo para abrir en Gmail con un toque. */
export function mailPagos(r: ResultadoFactura, proveedor: string, condicionesPago = '', nombrePedido: (id: string) => string = (id) => id, ingreso = ''): { asunto: string; cuerpo: string } {
  const texto = mensajePagos(r, condicionesPago, nombrePedido, ingreso);
  const ok = /✅ (Coincide|Lo (facturado|que llegó) coincide)/.test(texto);
  const parcial = ok && texto.includes('todavía falta entregar');
  const asunto = r.factura.soloRemito
    ? `Ingreso ${proveedor} - Remito ${r.remito?.numero || r.factura.remito || '(sin número)'} (sin factura${ok ? '' : r.semaforo === 'incompleta' ? ', control incompleto' : r.notaFaltante ? ', sin nota de pedido' : ', con diferencias'})`
    : `Fac. ${ok ? 'OK ' : ''}${proveedor} - ${r.factura.numero}${ok ? parcial ? ' (entrega parcial)' : '' : r.semaforo === 'incompleta' ? ' (control incompleto)' : r.notaFaltante ? ' (sin nota de pedido)' : ' (con diferencias)'}`;
  return { asunto, cuerpo: ['Hola,', '', texto, '', 'Saludos.'].join('\n') };
}

export interface ResumenPedido {
  pedidoId: string;
  pedido: number;
  facturado: number;
  pendiente: number;
  estado: 'sin facturar' | 'parcial' | 'completo';
}

/** Estado de cada pedido con todas las facturas cargadas. */
export function resumenPedidos(pedidos: Pedido[], res: ResultadoGeneral): ResumenPedido[] {
  const fact = new Map<string, number>();
  for (const f of res.facturas) for (const r of f.renglones) for (const a of r.asignaciones) fact.set(a.pedidoId, (fact.get(a.pedidoId) ?? 0) + a.cantidad);
  return pedidos.map((p) => {
    const pedido = p.lineas.reduce((s, l) => s + (l.cantidad > 0 ? l.cantidad : 0), 0);
    // Con lo marcado en verde: lo que ya entró aunque no tenga factura cargada.
    const facturado = Math.max(fact.get(p.id) ?? 0, res.consumidoPorPedido?.[p.id] ?? 0);
    return {
      pedidoId: p.id, pedido, facturado, pendiente: Math.max(0, pedido - facturado),
      estado: facturado <= 0 ? 'sin facturar' : facturado >= pedido ? 'completo' : 'parcial',
    };
  });
}

export interface Recepcion {
  /** clave codigo|talle (talle '' si se cuenta el modelo completo) → recibido */
  recibido: Record<string, number>;
  /** Códigos recibidos que no están en la factura (otro color, cambios). */
  extras: { codigo: string; talle: string; cantidad: number }[];
}

export interface DiferenciaRecepcion {
  codigo: string;
  talle: string;
  esperado: number | null;   // null = talle a confirmar (solo se conoce el total del modelo)
  recibido: number;
  diferencia: number | null; // recibido − esperado
}

export const claveRecepcion = (codigo: string, talle: string) => `${normCodigo(codigo)}|${talle}`;

/** Compara lo que contó el depósito contra el checklist de la factura. */
export function compararRecepcion(checklist: FilaChecklist[], rec: Recepcion): { filas: DiferenciaRecepcion[]; ok: boolean } {
  const filas: DiferenciaRecepcion[] = [];
  for (const c of checklist) {
    if (c.talles) {
      for (const t of c.talles) {
        const recibido = rec.recibido[claveRecepcion(c.codigo, t.talle)] ?? 0;
        filas.push({ codigo: c.codigo, talle: t.talle, esperado: t.cantidad, recibido, diferencia: recibido - t.cantidad });
      }
    } else {
      // Talles a confirmar: se cuentan por talle y se compara el total del modelo.
      const pref = `${normCodigo(c.codigo)}|`;
      const porTalle = Object.entries(rec.recibido).filter(([k]) => k.startsWith(pref));
      const total = porTalle.reduce((s, [, v]) => s + (Number(v) || 0), 0);
      for (const [k, v] of porTalle) filas.push({ codigo: c.codigo, talle: k.slice(pref.length) || '(sin talle)', esperado: null, recibido: Number(v) || 0, diferencia: null });
      const esperado = Math.max(0, c.cantidad - (c.retirado ?? 0)); // lo que salió para órdenes no se carga
      filas.push({ codigo: c.codigo, talle: 'TOTAL', esperado, recibido: total, diferencia: total - esperado });
    }
  }
  for (const e of rec.extras) filas.push({ codigo: normCodigo(e.codigo), talle: e.talle, esperado: 0, recibido: e.cantidad, diferencia: e.cantidad });
  return { filas, ok: filas.every((f) => f.diferencia === null || f.diferencia === 0) };
}

/** Reporte de reclamo al proveedor, solo si hay diferencias. */
export function reporteReclamo(r: ResultadoFactura, nombrePedido: (id: string) => string = (id) => id): string | null {
  const f = r.factura;
  if (f.soloRemito) return null; // sin factura no hay nada para reclamar todavía
  const lineas: string[] = [];
  for (const x of r.renglones) {
    if (x.sinPedir > 0) lineas.push(`- ${x.codigo} ${x.descripcion}: facturaron ${x.cantidad}, sin pedido ${x.sinPedir} unidades (${fmt(x.netoSinPedir)} neto + impuestos = ${fmt(x.conImpuestosSinPedir)}).${x.posibleDobleCobro ? ' Ya habían sido facturadas como adelanto.' : ''}`);
    for (const d of x.difPrecio) {
      lineas.push(`- ${x.codigo} ${x.descripcion}: precio ${fmt(d.precioFactura)} con ${d.bonificacionFactura}% de bonificación; en el pedido ${nombrePedido(d.pedidoId)} era ${fmt(d.precioPedido)} con ${d.descuentoPedido}%. Diferencia ${fmt(d.diferencia)} neto en ${d.cantidad} unidades.`);
    }
    if (!x.totalOk) lineas.push(`- ${x.codigo}: el renglón da ${fmt(x.totalCalculado)} y figura ${fmt(x.totalImpreso)}.`);
  }
  for (const d of r.difRemito) if (d.remito < d.factura) lineas.push(`- ${d.codigo}: facturaron ${d.factura} y el remito trae ${d.remito}.`);
  for (const e of r.aritmetica.errores) lineas.push(`- ${e}`);
  if (!lineas.length) return null;
  const pie: string[] = [];
  if (r.reclamo.neto > 0) {
    const x = r.reclamo;
    pie.push('', `Diferencia a reclamar: ${fmt(x.neto)} neto + IVA 21% ${fmt(x.iva)} + percepciones ${fmt(x.percepciones)} = ${fmt(x.total)}.`,
      `Les pedimos una nota de crédito por ${fmt(x.neto)} neto, más sus impuestos.`);
  }
  return [`Reclamo factura ${f.numero} del ${fechaAr(f.fecha)}${f.remito ? `, remito ${f.remito}` : ''}:`, ...lineas, ...pie].join('\n');
}

function fechaAr(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || '';
}

/** Lo facturado más caro que la nota de pedido, neto (positivo). Grupo Blanco traba la carga hasta reclamarlo. */
export function facturadoMasCaro(r: ResultadoFactura): number {
  return Math.round(r.renglones.reduce((t, x) => t + x.difPrecio.reduce((u, d) => u + Math.max(0, d.diferencia), 0), 0) * 100) / 100;
}
