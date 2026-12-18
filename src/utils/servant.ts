// ============================================================================
// SERVANT (COMERCIALIZADORA HINDISTRI S.R.L.) — 4-dic-2026, pedido de gax
// ----------------------------------------------------------------------------
// Marketplace como Ullua y Reef: la mercadería es de Hindistri y el stock se carga
// en su sucursal «🟢HINDISTRI S.R.L (SERVANT)». Cada entrega trae un REMITO escrito
// a mano con solo CANTIDAD y «código + modelo + color» (SV0200 BONES BLACK WHITE):
// sin talles ni precios. gax: «que mi empleado directamente elija él los talles que
// entraron… que pueda editar completamente». Por eso la entrega se guarda sin talles
// y en la pantalla el empleado escribe cuántas entraron de cada talle (y puede cambiar
// la cantidad, el código, el modelo o agregar artículos). Sin talles no se carga.
//   · Productos de la tienda (31-oct-2026): SKU y código de barras = lo que lee el escáner,
//     código + «%» + talle (SV0603%41). La Näck Black lleva «$» (SV0700$41), a pedido de gax.
//   · Costo = precio de lista de la nota de pedido − 15%. Venta de los nuevos = el precio
//     terminado en 990 más bajo que deja al menos 49% de margen descontando el IVA
//     (lista 63.200 → costo 53.720 → venta 127.990, 49,21%). Se puede cambiar en la vista previa.
//   · Los precios de lo que ya existe no se tocan (como Family, Ullua y Reef).
// ============================================================================
import type { EntregaFamily, RenglonFamily } from './controlFamily';
import { costoFamily, talleAlta, type Marketplace, type OpcionCarga } from './cargaFamily';

export const SUCURSAL_SERVANT = 'HINDISTRI S.R.L (SERVANT)';
export const VENDOR_SERVANT = 'Servant';
/** Curva con la que vienen los modelos (31-oct-2026): 39×1 40×2 41×2 42×2 43×2 44×1. Solo para mostrar. */
export const CURVA_SERVANT = ['39', '40', '41', '42', '43', '44'];
/** Talles que se ofrecen siempre en la pantalla (además de los que tenga el producto en Shopify). */
export const TALLES_SERVANT = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'];
export const MARGEN_SERVANT = 49;

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const alnum = (s: unknown) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Código como está en la tienda: «SV» + 4 cifras. En el remito a mano la V se lee como J, U, / o 1
 * («SJ0200», «S/0601», «SU 0701»): se normaliza solo si no queda duda (S + una letra/signo + 3 o 4 cifras).
 * Otro código queda tal cual (puede ser un modelo nuevo con otro formato).
 */
export function codigoServant(s: string): string {
  const t = String(s ?? '').toUpperCase().replace(/\s+/g, '');
  const m = /^S[VJUI1/|\\]?(\d{3,4})$/.exec(t);
  if (m) return `SV${m[1].padStart(4, '0')}`;
  return alnum(t);
}

/** El SKU es de ese código: el código solo, o seguido de un separador (SV0603%41, SV0700$41, SV0603-41). SV060 no es de SV0603. */
export function skuEsDeServant(sku: string, codigo: string): boolean {
  const c = alnum(codigo);
  const s = String(sku ?? '').trim().toUpperCase();
  if (!c || !s.startsWith(c)) return false;
  return s.length === c.length || /^[^A-Z0-9]/.test(s.slice(c.length));
}
export const etiquetaEsDeServant = (etiquetas: string[] | undefined, codigo: string) => (etiquetas ?? []).some((t) => alnum(t) === alnum(codigo));
export const busquedaServant = (codigos: string[]) => codigos.map((c) => `sku:${alnum(c)}* OR tag:"${alnum(c)}"`).join(' OR ');

// ---------------------------------------------------------------------------
// PRECIOS
// ---------------------------------------------------------------------------
export const costoServant = costoFamily;
/** Margen (%) descontando el IVA de la venta: (precio / 1,21 − costo) / (precio / 1,21). */
export const margenServant = (precio: number, costo: number) => (precio > 0 ? Math.round(((precio / 1.21 - costo) / (precio / 1.21)) * 10000) / 100 : 0);
/** Precio terminado en 990 (pasos de 1.000) más bajo que deja al menos 49% de margen: 63.200 → 127.990; 64.200 → 129.990. */
export function precioServant(lista: number): number {
  const costo = costoServant(lista);
  if (!(costo > 0)) return 0;
  // precio / 1,21 × 0,51 ≥ costo  →  precio ≥ costo × 1,21 / 0,51 (en centavos para no errar por redondeo).
  const minimo = Math.ceil((Math.round(costo * 100) * 121) / (100 - MARGEN_SERVANT)) / 100;
  let p = Math.ceil((minimo + 10) / 1000) * 1000 - 10;
  while (margenServant(p, costo) < MARGEN_SERVANT) p += 1000;
  return p;
}

// ---------------------------------------------------------------------------
// TÍTULO DE LOS NUEVOS: «Zapatillas Servant Bones Black White Negro Blanco», como los de la tienda.
// ---------------------------------------------------------------------------
const MODELOS: [RegExp, string][] = [[/^NACK$|^NAK$/, 'Näck'], [/^BONES$/, 'Bones'], [/^LOITERS?$/, 'Loiters']];
const COLORES: [RegExp, string][] = [
  [/\bOFF WHITE\b/, 'Beige'], [/\bBLACK\b/, 'Negro'], [/\bWHITE\b/, 'Blanco'], [/\bGR[AE]Y\b/, 'Gris'], [/\bNAVY\b/, 'Azul Marino'],
  [/\bBLUE\b/, 'Azul'], [/\bBROWN\b/, 'Marrón'], [/\bRED\b/, 'Rojo'], [/\bGREEN\b/, 'Verde'], [/\bBEIGE\b/, 'Beige'], [/\bCREAM\b/, 'Crema'],
  [/\bPINK\b/, 'Rosa'], [/\bOLIVE\b/, 'Oliva'],
];
const capital = (w: string) => (/\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase());

export function tituloServant(descripcion: string): string {
  let d = norm(descripcion).replace(/[/\-.,]+/g, ' ').replace(/\bSERVANT\b|\bZAPATILLAS?\b/g, ' ').replace(/\s+/g, ' ').trim();
  d = d.replace(/^SV ?\d{3,4}\s*/, '');
  const palabras = d.split(' ').filter(Boolean).map((w) => MODELOS.find(([re]) => re.test(w))?.[1] ?? capital(w));
  const castellano: string[] = [];
  // «OFF WHITE» es Beige: no cuenta también como Blanco.
  const sinOff = d.replace(/\bOFF WHITE\b/g, 'OFFWHITE');
  for (const [re, x] of COLORES) if ((re.test(sinOff) || (x === 'Beige' && /OFFWHITE/.test(sinOff))) && !castellano.includes(x)) castellano.push(x);
  const extra = castellano.filter((c) => !palabras.some((p) => norm(p) === norm(c)));
  return ['Zapatillas', VENDOR_SERVANT, ...palabras, ...extra].join(' ').replace(/\s+/g, ' ').trim();
}

/** SKU (y código de barras) de un talle nuevo: como lo lee el escáner, código + «%» + talle. */
export const skuServant = (codigo: string, talle: string) => `${alnum(codigo)}%${talleAlta(talle)}`;

export const SIN_TALLES_SERVANT = 'Faltan los talles: escribí cuántas entraron de cada talle en «👟 Talles que entraron».';

export function altaServant(r: RenglonFamily): OpcionCarga {
  const titulo = tituloServant(r.descripcion);
  const avisos: string[] = [];
  const base = { clave: 'alta', etiqueta: `Crear producto nuevo «${titulo}»`, avisos };
  if (!r.talles.length) return { ...base, accion: null, bloqueo: SIN_TALLES_SERVANT };
  if (!(r.precioMayor > 0)) return { ...base, accion: null, bloqueo: 'Falta el precio de lista de la nota de pedido (de ahí sale el costo): escribilo en «👟 Talles que entraron».' };
  const variantes = r.talles.map((t) => ({ talle: talleAlta(t.talle), sku: skuServant(r.codigo, t.talle), barcode: skuServant(r.codigo, t.talle), cantidad: t.cantidad }));
  const repetidos = variantes.filter((v, i) => variantes.findIndex((x) => x.talle === v.talle) !== i).map((v) => v.talle);
  if (repetidos.length) return { ...base, accion: null, bloqueo: `El talle ${[...new Set(repetidos)].join(', ')} está dos veces.` };
  if (!/^SV\d{4}$/.test(r.codigo)) avisos.push(`El código «${r.codigo}» no tiene la forma de los de Servant (SV0200): revisalo.`);
  avisos.push(`SKU y código de barras como los lee el escáner (${variantes[0].sku}). Si la etiqueta de la caja trae otro signo (por ejemplo $), cambialo en Shopify.`);
  const costo = costoServant(r.precioMayor);
  return {
    ...base,
    accion: {
      tipo: 'alta', titulo, productType: 'Calzado', etiquetas: [alnum(r.codigo), 'Calzado', 'Zapatillas', 'servant'],
      gramos: 900, precio: precioServant(r.precioMayor), costo, vendor: VENDOR_SERVANT, variantes,
      precioEditable: true, origenPrecio: `lista ${r.precioMayor.toLocaleString('es-AR')} − 15% = costo; venta terminada en 990 con ${MARGEN_SERVANT}% de margen`,
    },
  };
}

export const SERVANT: Marketplace = {
  id: 'servant', nombre: 'Servant', sucursal: SUCURSAL_SERVANT, consultaNombre: null,
  busqueda: busquedaServant,
  esDelCodigo: (sku, etiquetas, codigo) => skuEsDeServant(sku, codigo) || etiquetaEsDeServant(etiquetas, codigo),
  alta: altaServant,
  costoEsperado: (r) => (r.precioMayor > 0 ? costoServant(r.precioMayor) : null),
  precioEsperado: (r) => (r.precioMayor > 0 ? precioServant(r.precioMayor) : null),
  sinTalles: SIN_TALLES_SERVANT,
};

// ---------------------------------------------------------------------------
// REMITO (leído de la foto) → ENTREGA, SIN TALLES
// ---------------------------------------------------------------------------
export interface RenglonRemitoServant { codigo: string; descripcion: string; cantidad: number }
export interface RemitoServant { numero: string; fecha: string; renglones: RenglonRemitoServant[]; dudas: string[] }

export function entregaDeRemitoServant(doc: RemitoServant, hoy: string): { entrega: Omit<EntregaFamily, 'id'>; avisos: string[] } {
  const dudas = [...(doc.dudas ?? [])];
  const avisos: string[] = [];
  const porCodigo = new Map<string, RenglonFamily>();
  for (const r of doc.renglones ?? []) {
    const codigo = codigoServant(r.codigo);
    if (!codigo) continue;
    const cantidad = Math.round(Number(r.cantidad) || 0);
    if (!(cantidad > 0)) { dudas.push(`${codigo}: no tiene cantidad.`); continue; }
    if (!/^SV\d{4}$/.test(codigo)) dudas.push(`«${r.codigo}» no parece un código de Servant (SV0200): revisalo.`);
    const descripcion = String(r.descripcion ?? '').replace(/\s+/g, ' ').trim();
    const ya = porCodigo.get(codigo);
    if (ya) { ya.cantidad += cantidad; ya.cantidadRemito = (ya.cantidadRemito ?? 0) + cantidad; avisos.push(`${codigo} está dos veces en el remito: se sumaron las cantidades.`); continue; }
    porCodigo.set(codigo, { codigo, descripcion, precioMayor: 0, precioPublico: 0, cantidad, cantidadRemito: cantidad, talles: [] });
  }
  if (!porCodigo.size) throw new Error('No encontré artículos en el remito.');
  if (!doc.fecha) avisos.push('El remito no trae la fecha (o no se leyó): se usó la de hoy (se puede corregir).');
  avisos.push('El remito de Servant no trae talles: abrí la entrega y escribí en «👟 Talles que entraron» cuántas llegaron de cada talle.');
  const numero = String(doc.numero ?? '').trim();
  return {
    entrega: {
      nombre: `Remito ${numero}`.trim(), fecha: doc.fecha || hoy, origen: 'foto', renglones: [...porCodigo.values()], dudas,
      documento: { tipo: 'remito', numero, remito: numero, total: 0 },
    },
    avisos,
  };
}

/** Artículos de la entrega que todavía no tienen talles. */
export const sinTalles = (e: Pick<EntregaFamily, 'renglones'>) => e.renglones.filter((r) => !r.talles.length).map((r) => r.codigo);

// ---------------------------------------------------------------------------
// «👟 TALLES QUE ENTRARON»: lo que escribe el empleado → renglones de la entrega
// ---------------------------------------------------------------------------
/** Una fila del editor: lo que escribe el empleado (cantidades como texto, vacío = 0). */
export interface FilaTalles {
  codigo: string;
  descripcion: string;
  /** Precio de lista de la nota de pedido (texto; vacío = no se sabe). */
  lista: string;
  cantidades: Record<string, string>;
  /** Lo que decía el remito (no se edita). */
  remito?: number;
}

export const filaDeRenglon = (r: RenglonFamily): FilaTalles => ({
  codigo: r.codigo, descripcion: r.descripcion, lista: r.precioMayor > 0 ? String(r.precioMayor) : '',
  cantidades: Object.fromEntries(r.talles.map((t) => [talleAlta(t.talle), String(t.cantidad)])),
  ...(r.cantidadRemito !== undefined ? { remito: r.cantidadRemito } : r.talles.length ? {} : { remito: r.cantidad }),
});

const entero = (s: string) => (/^\s*\d{1,4}\s*$/.test(s) ? Number(s) : NaN);
const pesos = (s: string) => {
  const t = String(s ?? '').replace(/[$\s]/g, '');
  if (!t) return 0;
  const n = Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,](?=\d{3}\b)/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
};

/**
 * Pasa lo escrito a los renglones de la entrega. Talles en 0 o vacíos no van; la cantidad es la suma de los talles.
 * Un artículo sin ningún talle queda con la cantidad del remito (y sin talles: no se carga hasta escribirlos).
 * Devuelve errores (código vacío o repetido, cantidad o precio inválidos) en lugar de guardar algo dudoso.
 */
export function renglonesDeTalles(filas: FilaTalles[]): { renglones: RenglonFamily[]; errores: string[]; avisos: string[] } {
  const errores: string[] = [], avisos: string[] = [];
  const renglones: RenglonFamily[] = [];
  const vistos = new Set<string>();
  for (const [i, f] of filas.entries()) {
    const codigo = codigoServant(f.codigo);
    const quien = codigo || `Fila ${i + 1}`;
    if (!codigo) { errores.push(`Fila ${i + 1}: falta el código.`); continue; }
    if (vistos.has(codigo)) { errores.push(`${codigo} está dos veces: juntalo en una sola fila.`); continue; }
    vistos.add(codigo);
    const talles: { talle: string; cantidad: number }[] = [];
    for (const [t, v] of Object.entries(f.cantidades)) {
      if (!String(v ?? '').trim()) continue;
      const n = entero(v);
      if (!Number.isFinite(n)) { errores.push(`${quien}, talle ${t}: «${v}» no es una cantidad.`); continue; }
      if (n > 0) talles.push({ talle: talleAlta(t), cantidad: n });
    }
    talles.sort((a, b) => (Number(a.talle) || 0) - (Number(b.talle) || 0) || a.talle.localeCompare(b.talle));
    const lista = pesos(f.lista);
    if (Number.isNaN(lista)) errores.push(`${quien}: el precio de lista «${f.lista}» no es un número.`);
    const suma = talles.reduce((s, t) => s + t.cantidad, 0);
    const cantidad = talles.length ? suma : f.remito ?? 0;
    if (talles.length && f.remito !== undefined && suma !== f.remito) avisos.push(`${codigo}: el remito dice ${f.remito} y escribiste ${suma}. Se carga lo que escribiste.`);
    if (!talles.length && !(cantidad > 0)) { errores.push(`${codigo}: escribí al menos un talle con su cantidad (o quitá la fila).`); continue; }
    renglones.push({
      codigo, descripcion: f.descripcion.replace(/\s+/g, ' ').trim(), precioMayor: Number.isNaN(lista) ? 0 : lista, precioPublico: 0,
      cantidad, talles, ...(f.remito !== undefined ? { cantidadRemito: f.remito } : {}),
    });
  }
  if (!renglones.length && !errores.length) errores.push('No queda ningún artículo.');
  return { renglones, errores, avisos };
}
