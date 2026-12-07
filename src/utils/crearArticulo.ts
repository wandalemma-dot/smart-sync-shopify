// ============================================================================
// CREAR ARTÍCULO (7-dic-2026, gax: «Armemos esta parte de recuperar, cambiémoslo por crear artículo… que ponga las
// fotos del producto y que aparezcan qué variantes va a tener… si es un producto único, tipo gorra, que aparezca
// accesorio… que el producto esté como ya categorizado… así puedo sacarle los accesos al stock al equipo y que solamente
// se pueda arreglar por app»).
// ----------------------------------------------------------------------------
// - Un producto nuevo a mano: tipo, marca, modelo, para quién, color, talles con su stock, precio, costo (centavos),
//   peso, sucursal y foto obligatoria. Se crea ACTIVO, publicado en Point of Sale, con «PENDIENTE DE FOTOS».
// - El TÍTULO arma las colecciones: medido el 7-dic-2026, casi todas las colecciones automáticas de la tienda miran
//   palabras del título («Zapatillas», «Buzo», «Mujer», «Niño», la marca…), algunas una etiqueta o la marca (vendor).
//   Por eso el título sale siempre igual: «Tipo Marca Modelo [Mujer|Niño|Niña] Color».
// - La app lee las reglas de las colecciones automáticas y muestra en cuáles va a entrar ANTES de crear. Las manuales
//   (sin reglas) se eligen con una casilla y se agregan al crear (productSet, campo `collections`).
// ============================================================================

import { shopifyGraphQL } from './shopify';
import { archivosDeFotos, conPendienteDeFotos } from './fotosProducto';
import { margenPct } from './margen';

export type Para = 'Hombre' | 'Mujer' | 'Niño' | 'Niña' | 'Unisex';
export const PARAS: Para[] = ['Hombre', 'Mujer', 'Niño', 'Niña', 'Unisex'];

export type GrupoTalles = 'calzado' | 'ropa' | 'pantalon' | 'ninos' | 'unico';
export const GRUPOS: { id: GrupoTalles; nombre: string; talles: string[] }[] = [
  { id: 'calzado', nombre: 'Calzado (34 a 46)', talles: ['34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46'] },
  { id: 'ropa', nombre: 'Ropa (XS a XXXL)', talles: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] },
  { id: 'pantalon', nombre: 'Pantalón (cintura 26 a 44)', talles: ['26', '28', '30', '32', '34', '36', '38', '40', '42', '44'] },
  { id: 'ninos', nombre: 'Niños (2 a 16)', talles: ['2', '4', '6', '8', '10', '12', '14', '16'] },
  { id: 'unico', nombre: 'Talle único (sin variantes)', talles: [] },
];

export interface TipoArticulo {
  /** Primera palabra del título, como están los productos de la tienda. */
  palabra: string;
  /** Tipo de producto de Shopify. */
  productType: string;
  grupo: GrupoTalles;
  /** Peso de envío sugerido, en gramos. */
  peso: number;
  /** Accesorio: un solo producto sin talles (gorra, mochila…). */
  accesorio?: boolean;
}

export const TIPOS: TipoArticulo[] = [
  { palabra: 'Zapatillas', productType: 'Calzado', grupo: 'calzado', peso: 900 },
  { palabra: 'Ojotas', productType: 'Ojotas', grupo: 'calzado', peso: 400 },
  { palabra: 'Borcegos', productType: 'Botas', grupo: 'calzado', peso: 1200 },
  { palabra: 'Remera', productType: 'Remera', grupo: 'ropa', peso: 250 },
  { palabra: 'Musculosa', productType: 'Musculosa', grupo: 'ropa', peso: 200 },
  { palabra: 'Camisa', productType: 'Camisa', grupo: 'ropa', peso: 300 },
  { palabra: 'Chomba', productType: 'Chomba', grupo: 'ropa', peso: 300 },
  { palabra: 'Buzo', productType: 'Buzo', grupo: 'ropa', peso: 700 },
  { palabra: 'Sweater', productType: 'Sweater', grupo: 'ropa', peso: 400 },
  { palabra: 'Campera', productType: 'Campera', grupo: 'ropa', peso: 900 },
  { palabra: 'Pantalón', productType: 'Pantalón', grupo: 'pantalon', peso: 500 },
  { palabra: 'Jean', productType: 'Jean', grupo: 'pantalon', peso: 500 },
  { palabra: 'Jogging', productType: 'Jogging', grupo: 'ropa', peso: 500 },
  { palabra: 'Bermuda', productType: 'Bermuda', grupo: 'pantalon', peso: 300 },
  { palabra: 'Short', productType: 'Short', grupo: 'ropa', peso: 300 },
  { palabra: 'Malla', productType: 'Malla', grupo: 'ropa', peso: 300 },
  { palabra: 'Bikini', productType: 'Bikinis', grupo: 'ropa', peso: 200 },
  { palabra: 'Lycra', productType: 'Lycra', grupo: 'ropa', peso: 250 },
  { palabra: 'Vestido', productType: 'Indumentaria', grupo: 'ropa', peso: 350 },
  { palabra: 'Calza', productType: 'Calza', grupo: 'ropa', peso: 250 },
  { palabra: 'Boxer', productType: 'Boxer', grupo: 'ropa', peso: 100 },
  { palabra: 'Medias', productType: 'Medias', grupo: 'unico', peso: 100, accesorio: true },
  { palabra: 'Gorra', productType: 'Gorra', grupo: 'unico', peso: 150, accesorio: true },
  { palabra: 'Gorro', productType: 'Gorro', grupo: 'unico', peso: 120, accesorio: true },
  { palabra: 'Piluso', productType: 'Piluso', grupo: 'unico', peso: 150, accesorio: true },
  { palabra: 'Mochila', productType: 'Mochila', grupo: 'unico', peso: 700, accesorio: true },
  { palabra: 'Riñonera', productType: 'Riñonera', grupo: 'unico', peso: 300, accesorio: true },
  { palabra: 'Morral', productType: 'Morral', grupo: 'unico', peso: 400, accesorio: true },
  { palabra: 'Bolso', productType: 'Bolso', grupo: 'unico', peso: 500, accesorio: true },
  { palabra: 'Billetera', productType: 'Billetera', grupo: 'unico', peso: 150, accesorio: true },
  { palabra: 'Cinto', productType: 'Cinturon', grupo: 'unico', peso: 200, accesorio: true },
  { palabra: 'Guantes', productType: 'Guantes', grupo: 'unico', peso: 150, accesorio: true },
  { palabra: 'Accesorio', productType: 'accesorio', grupo: 'unico', peso: 200, accesorio: true },
];

export const tipoDe = (palabra: string) => TIPOS.find((t) => t.palabra === palabra);

export interface TalleArticulo { talle: string; cantidad: number }

export interface BorradorArticulo {
  tipo: string;
  marca: string;
  modelo: string;
  para: Para;
  color: string;
  /** Título escrito a mano; vacío = el armado. */
  titulo?: string;
  /** Código del proveedor o del modelo: va en el SKU y en las etiquetas. */
  codigo: string;
  grupo: GrupoTalles;
  /** Con talle único, una sola fila con talle ''. */
  talles: TalleArticulo[];
  precio: number;
  costo: number;
  peso: number;
  etiquetas: string[];
}

const limpio = (s: string) => s.replace(/\s+/g, ' ').trim();
const norm = (s: string) => limpio(s).toLowerCase();
const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** «Tipo Marca Modelo [Mujer|Niño|Niña] Color», sin repetir la marca si el modelo ya la trae. */
export function armarTitulo(b: Pick<BorradorArticulo, 'tipo' | 'marca' | 'modelo' | 'para' | 'color'>): string {
  const marca = limpio(b.marca);
  let modelo = limpio(b.modelo);
  if (marca && norm(modelo).startsWith(norm(marca) + ' ')) modelo = modelo.slice(marca.length).trim();
  else if (marca && norm(modelo) === norm(marca)) modelo = '';
  const para = b.para === 'Mujer' || b.para === 'Niño' || b.para === 'Niña' ? b.para : '';
  return limpio([b.tipo, marca, modelo, para, b.color].filter(Boolean).join(' '));
}

export const tituloFinal = (b: BorradorArticulo) => limpio(b.titulo ?? '') || armarTitulo(b);

/** Código para SKU y etiqueta: mayúsculas, sin espacios. */
export const codigoLimpio = (c: string) => c.trim().toUpperCase().replace(/\s+/g, '');

export function skuDe(codigo: string, talle: string): string {
  const c = codigoLimpio(codigo);
  const t = talle.trim().toUpperCase().replace(/\s+/g, '');
  return t ? `${c}-${t}` : c;
}

/** Las etiquetas del producto: código, tipo, marca, las elegidas y «PENDIENTE DE FOTOS» al final, sin repetir. */
export function etiquetasDe(b: BorradorArticulo): string[] {
  const out: string[] = [];
  const vistos = new Set<string>();
  for (const t of [codigoLimpio(b.codigo), b.tipo, limpio(b.marca), ...b.etiquetas.map(limpio)]) {
    if (!t || vistos.has(norm(t))) continue;
    vistos.add(norm(t));
    out.push(t);
  }
  return conPendienteDeFotos(out);
}

/** Lo que falta o está mal antes de crear (vacío = se puede crear). */
export function problemasArticulo(b: BorradorArticulo, fotos: number): string[] {
  const p: string[] = [];
  if (!tipoDe(b.tipo)) p.push('Elegí el tipo de artículo.');
  if (!limpio(b.marca)) p.push('Falta la marca.');
  if (!limpio(b.modelo) && !limpio(b.titulo ?? '')) p.push('Falta el modelo.');
  const c = codigoLimpio(b.codigo);
  if (!c) p.push('Falta el código del artículo (va en el SKU).');
  else if (!/^[A-Z0-9][A-Z0-9._/-]*$/.test(c)) p.push('El código solo puede tener letras, números, punto, guion o barra.');
  if (b.grupo !== 'unico') {
    if (!b.talles.length) p.push('Elegí al menos un talle.');
    const repetidos = b.talles.map((t) => t.talle.trim().toUpperCase()).filter((t, i, a) => a.indexOf(t) !== i);
    if (repetidos.length) p.push(`Talle repetido: ${[...new Set(repetidos)].join(', ')}.`);
    if (b.talles.some((t) => !t.talle.trim())) p.push('Hay un talle vacío.');
  }
  if (b.talles.some((t) => !Number.isInteger(t.cantidad) || t.cantidad < 0)) p.push('Las cantidades tienen que ser números enteros (0 o más).');
  if (!(b.precio > 0)) p.push('Falta el precio de venta.');
  if (!(b.costo > 0)) p.push('Falta el costo.');
  if (!(b.peso > 0)) p.push('Falta el peso.');
  if (!fotos) p.push('Falta la foto: sin foto no se crea.');
  return p;
}

/** Margen como en el resto de la app (precio con IVA, costo neto). */
export const margenArticulo = (b: BorradorArticulo) => margenPct(b.precio, b.costo);

// ---------------------------------------------------------------------------
// COLECCIONES
// ---------------------------------------------------------------------------

export interface ReglaColeccion { column: string; relation: string; condition: string }
export interface Coleccion {
  id: string;
  titulo: string;
  handle: string;
  /** null = colección manual (sin reglas). */
  reglas: { cualquiera: boolean; reglas: ReglaColeccion[] } | null;
}

/** Lo que miran las reglas: el producto tal como se va a crear. */
export interface ProductoParaReglas {
  titulo: string;
  tipo: string;
  vendor: string;
  etiquetas: string[];
  precio: number;
  /** Talle de cada variante ('Default Title' si no tiene) y su stock. */
  variantes: { titulo: string; stock: number }[];
}

export function productoParaReglas(b: BorradorArticulo): ProductoParaReglas {
  const t = tipoDe(b.tipo);
  return {
    titulo: tituloFinal(b),
    tipo: t?.productType ?? '',
    vendor: limpio(b.marca),
    etiquetas: etiquetasDe(b),
    precio: b.precio,
    variantes: b.grupo === 'unico'
      ? [{ titulo: 'Default Title', stock: b.talles.reduce((s, x) => s + x.cantidad, 0) }]
      : b.talles.map((x) => ({ titulo: limpio(x.talle), stock: x.cantidad })),
  };
}

function texto(valor: string, rel: string, cond: string): boolean | null {
  const v = valor.toLowerCase(), c = cond.toLowerCase();
  switch (rel) {
    case 'EQUALS': return v === c;
    case 'NOT_EQUALS': return v !== c;
    case 'CONTAINS': return v.includes(c);
    case 'NOT_CONTAINS': return !v.includes(c);
    case 'STARTS_WITH': return v.startsWith(c);
    case 'ENDS_WITH': return v.endsWith(c);
    case 'IS_SET': return v.length > 0;
    case 'IS_NOT_SET': return v.length === 0;
    default: return null;
  }
}

function numero(valor: number | null, rel: string, cond: string): boolean | null {
  const c = Number(cond);
  if (rel === 'IS_SET') return valor !== null;
  if (rel === 'IS_NOT_SET') return valor === null;
  if (valor === null) return false;
  if (!Number.isFinite(c)) return null;
  switch (rel) {
    case 'GREATER_THAN': return valor > c;
    case 'LESS_THAN': return valor < c;
    case 'EQUALS': return valor === c;
    case 'NOT_EQUALS': return valor !== c;
    default: return null;
  }
}

/** true / false, o null si la regla mira algo que la app no puede revisar (categoría, metacampos, peso…). */
export function cumpleRegla(p: ProductoParaReglas, r: ReglaColeccion): boolean | null {
  switch (r.column) {
    case 'TITLE': return texto(p.titulo, r.relation, r.condition);
    case 'TYPE': return texto(p.tipo, r.relation, r.condition);
    case 'VENDOR': return texto(p.vendor, r.relation, r.condition);
    case 'TAG': {
      const tiene = p.etiquetas.some((t) => t.toLowerCase() === r.condition.toLowerCase());
      if (r.relation === 'EQUALS') return tiene;
      if (r.relation === 'NOT_EQUALS') return !tiene;
      return null;
    }
    case 'VARIANT_PRICE': return numero(p.precio, r.relation, r.condition);
    case 'VARIANT_COMPARE_AT_PRICE': return numero(null, r.relation, r.condition);
    case 'IS_PRICE_REDUCED': return r.condition.toLowerCase() === 'false' ? true : false;
    case 'VARIANT_INVENTORY': {
      const rs = p.variantes.map((v) => numero(v.stock, r.relation, r.condition));
      return rs.some((x) => x === true) ? true : rs.some((x) => x === null) ? null : false;
    }
    case 'VARIANT_TITLE': {
      const rs = p.variantes.map((v) => texto(v.titulo, r.relation, r.condition));
      return rs.some((x) => x === true) ? true : rs.some((x) => x === null) ? null : false;
    }
    default: return null;
  }
}

/** ¿El producto entra en la colección automática? null = depende de algo que la app no puede revisar. */
export function entraEnColeccion(p: ProductoParaReglas, c: Coleccion): boolean | null {
  if (!c.reglas || !c.reglas.reglas.length) return null;
  const rs = c.reglas.reglas.map((r) => cumpleRegla(p, r));
  if (c.reglas.cualquiera) return rs.some((x) => x === true) ? true : rs.some((x) => x === null) ? null : false;
  return rs.some((x) => x === false) ? false : rs.some((x) => x === null) ? null : true;
}

export interface ColeccionesDelArticulo {
  /** Automáticas en las que va a entrar. */
  entra: Coleccion[];
  /** Automáticas que dependen de algo que la app no puede revisar. */
  quizas: Coleccion[];
  /** Manuales sugeridas por el tipo y para quién es; `marcar` = se tildan solas. */
  manualesSugeridas: { coleccion: Coleccion; marcar: boolean }[];
  /** Etiquetas que harían entrar el producto en otra automática del mismo tipo o marca. */
  etiquetasSugeridas: { etiqueta: string; coleccion: string }[];
}

const PARA_PALABRAS: Record<Para, string[]> = {
  Hombre: ['hombre', 'hombres'],
  Mujer: ['mujer', 'mujeres'],
  'Niño': ['nino', 'ninos'],
  'Niña': ['nina', 'ninas'],
  Unisex: [],
};
const TODAS_PARA = new Set(Object.values(PARA_PALABRAS).flat());
const RELLENO = new Set(['de', 'y', 'para', 'la', 'el', 'los', 'las', '/', '-', '|']);
const palabras = (s: string) => sinTildes(s.toLowerCase()).split(/[^a-z0-9]+/).filter((w) => w && !RELLENO.has(w));
const raiz = (w: string) => sinTildes(w.toLowerCase()).replace(/(es|s)$/, '');
// Promociones y temporadas: no se sugieren como etiqueta (las maneja quien arma la promo).
const PROMO = /sale|black|cyber|promo|hot|outlet|20\d\d|avada/i;

export function coleccionesDelArticulo(b: BorradorArticulo, colecciones: Coleccion[]): ColeccionesDelArticulo {
  const p = productoParaReglas(b);
  const entra: Coleccion[] = [];
  const quizas: Coleccion[] = [];
  const etiquetasSugeridas: { etiqueta: string; coleccion: string }[] = [];
  const tipo = tipoDe(b.tipo);
  const raizTipo = raiz(tipo?.palabra ?? b.tipo);
  const paraMias = new Set(PARA_PALABRAS[b.para]);

  for (const c of colecciones) {
    if (!c.reglas) continue;
    const r = entraEnColeccion(p, c);
    if (r === true) { entra.push(c); continue; }
    if (r === null) { quizas.push(c); continue; }
    // ¿Le falta solo una etiqueta? Se sugiere si la colección también mira el título, el tipo o la marca y eso ya
    // coincide (así no se sugieren etiquetas de otras prendas ni de promociones).
    if (c.reglas.cualquiera || PROMO.test(c.titulo)) continue;
    const etiquetas = c.reglas.reglas.filter((x) => x.column === 'TAG' && x.relation === 'EQUALS').map((x) => x.condition);
    const otras = c.reglas.reglas.filter((x) => x.column !== 'TAG');
    if (!etiquetas.length || etiquetas.some((e) => PROMO.test(e))) continue;
    if (!otras.some((x) => ['TITLE', 'TYPE', 'VENDOR'].includes(x.column) && cumpleRegla(p, x) === true)) continue;
    const conEtiquetas = { ...p, etiquetas: [...p.etiquetas, ...etiquetas] };
    if (entraEnColeccion(conEtiquetas, c) === true) {
      for (const e of etiquetas) if (!p.etiquetas.some((t) => t.toLowerCase() === e.toLowerCase())) etiquetasSugeridas.push({ etiqueta: e, coleccion: c.titulo });
    }
  }

  const manualesSugeridas: { coleccion: Coleccion; marcar: boolean }[] = [];
  for (const c of colecciones) {
    if (c.reglas) continue;
    const ws = palabras(c.titulo);
    if (!ws.length) continue;
    const esTipo = (w: string) => !!raizTipo && (raiz(w) === raizTipo || (tipo?.accesorio && raiz(w) === 'accesorio'));
    const conTipo = ws.some(esTipo);
    const paraCol = ws.filter((w) => TODAS_PARA.has(w));
    const paraOk = paraCol.length === 0 || paraCol.every((w) => paraMias.has(w));
    const ropaGeneral = tipo && !tipo.accesorio && tipo.grupo !== 'calzado' && ws.some((w) => w === 'ropa' || w === 'indumentaria');
    if (conTipo && paraOk) {
      // Se tilda sola solo si la colección es «Tipo» o «Tipo Para» (Buzos Hombre, Medias, Ojotas Mujer).
      const marcar = ws.every((w) => esTipo(w) || paraMias.has(w));
      manualesSugeridas.push({ coleccion: c, marcar });
    } else if ((ropaGeneral || (!conTipo && paraCol.length && ws.length === paraCol.length)) && paraCol.length && paraOk) {
      manualesSugeridas.push({ coleccion: c, marcar: false });
    }
  }
  manualesSugeridas.sort((a, b2) => Number(b2.marcar) - Number(a.marcar) || a.coleccion.titulo.localeCompare(b2.coleccion.titulo));

  const vistas = new Set<string>();
  return {
    entra: entra.sort((a, b2) => a.titulo.localeCompare(b2.titulo)),
    quizas: quizas.sort((a, b2) => a.titulo.localeCompare(b2.titulo)),
    manualesSugeridas,
    etiquetasSugeridas: etiquetasSugeridas.filter((e) => (vistas.has(e.etiqueta.toLowerCase()) ? false : (vistas.add(e.etiqueta.toLowerCase()), true))),
  };
}

// ---------------------------------------------------------------------------
// SHOPIFY
// ---------------------------------------------------------------------------

type Gql = <T = unknown>(q: string, v?: Record<string, unknown>) => Promise<T>;

const COLECCIONES = `query Colecciones($after: String) {
  collections(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { id title handle ruleSet { appliedDisjunctively rules { column relation condition } } }
  }
}`;

/** Todas las colecciones con sus reglas (las manuales vienen sin reglas). Solo lectura. */
export async function leerColecciones(gql: Gql = shopifyGraphQL): Promise<Coleccion[]> {
  const out: Coleccion[] = [];
  let after: string | null = null;
  for (let i = 0; i < 60; i++) {
    const d: any = await gql(COLECCIONES, { after });
    const con = d?.collections;
    if (!con) throw new Error('No pude leer las colecciones de Shopify.');
    for (const n of con.nodes ?? []) {
      const rs = n.ruleSet;
      out.push({
        id: String(n.id), titulo: String(n.title ?? ''), handle: String(n.handle ?? ''),
        reglas: rs ? { cualquiera: !!rs.appliedDisjunctively, reglas: (rs.rules ?? []).map((r: any) => ({ column: String(r.column), relation: String(r.relation), condition: String(r.condition ?? '') })) } : null,
      });
    }
    if (!con.pageInfo?.hasNextPage) return out;
    after = con.pageInfo.endCursor;
  }
  throw new Error('Demasiadas colecciones para leer.');
}

const DATOS = `query DatosAlta { locations(first: 50) { nodes { id name } } shop { productVendors(first: 250) { edges { node } } } }`;

export interface DatosAlta { sucursales: { id: string; nombre: string }[]; marcas: string[] }

/** Sucursales y marcas que ya existen (para elegir). Solo lectura. */
export async function leerDatosAlta(gql: Gql = shopifyGraphQL): Promise<DatosAlta> {
  const d: any = await gql(DATOS);
  return {
    sucursales: (d?.locations?.nodes ?? []).map((n: any) => ({ id: String(n.id), nombre: String(n.name ?? '') })),
    marcas: [...new Set<string>((d?.shop?.productVendors?.edges ?? []).map((e: any) => String(e.node ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
  };
}

const BUSCAR = `query Existe($q: String!) { products(first: 5, query: $q) { nodes { id title } } }`;
const comillas = (s: string) => `"${s.replace(/["\\]/g, '')}"`;

/** Productos que ya tienen alguno de estos SKU o el código como etiqueta. */
export async function yaExiste(b: BorradorArticulo, gql: Gql = shopifyGraphQL): Promise<{ id: string; titulo: string }[]> {
  const skus = b.grupo === 'unico' ? [skuDe(b.codigo, '')] : b.talles.map((t) => skuDe(b.codigo, t.talle));
  const q = [...skus.map((s) => `sku:${comillas(s)}`), `tag:${comillas(codigoLimpio(b.codigo))}`].join(' OR ');
  const d: any = await gql(BUSCAR, { q });
  return (d?.products?.nodes ?? []).map((n: any) => ({ id: String(n.id), titulo: String(n.title ?? '') }));
}

/** Lo que se manda a productSet. */
export function inputArticulo(b: BorradorArticulo, sucursalId: string, fotos: string[], colecciones: string[]): Record<string, unknown> {
  const titulo = tituloFinal(b);
  const unico = b.grupo === 'unico';
  const filas = unico ? [{ talle: '', cantidad: b.talles.reduce((s, x) => s + x.cantidad, 0) }] : b.talles.map((t) => ({ talle: limpio(t.talle), cantidad: t.cantidad }));
  const variants = filas.map((f) => ({
    price: String(Math.round(b.precio)),
    optionValues: unico ? [{ optionName: 'Title', name: 'Default Title' }] : [{ optionName: 'Talle', name: f.talle }],
    inventoryItem: {
      sku: skuDe(b.codigo, f.talle),
      cost: (Math.round(b.costo * 100) / 100).toFixed(2),
      tracked: true,
      measurement: { weight: { value: Math.round(b.peso), unit: 'GRAMS' } },
    },
    inventoryQuantities: [{ locationId: sucursalId, name: 'available', quantity: f.cantidad }],
  }));
  const input: Record<string, unknown> = {
    title: titulo,
    vendor: limpio(b.marca),
    productType: tipoDe(b.tipo)?.productType ?? b.tipo,
    status: 'ACTIVE',
    tags: etiquetasDe(b),
    productOptions: unico
      ? [{ name: 'Title', values: [{ name: 'Default Title' }] }]
      : [{ name: 'Talle', values: filas.map((f) => ({ name: f.talle })) }],
    variants,
    files: archivosDeFotos(fotos, titulo),
  };
  if (colecciones.length) input.collections = colecciones;
  return input;
}

const PRODUCT_SET = `mutation CrearArticulo($input: ProductSetInput!) {
  productSet(input: $input, synchronous: true) { product { id title handle } userErrors { field message } }
}`;
const PUBLICACIONES = `query { publications(first: 30) { nodes { id name } } }`;
const PUBLICAR = `mutation Publicar($id: ID!, $input: [PublicationInput!]!) { publishablePublish(id: $id, input: $input) { userErrors { field message } } }`;

export interface ResultadoArticulo { id: string; titulo: string; avisos: string[] }

/**
 * Crea el producto (con confirmación de la persona antes). Revisa otra vez que no exista; si Shopify no confirma,
 * no reintenta. Lo publica solo en Point of Sale, como el resto de las altas.
 */
export async function crearArticulo(
  b: BorradorArticulo, sucursalId: string, fotos: string[], colecciones: string[], gql: Gql = shopifyGraphQL,
): Promise<ResultadoArticulo> {
  const prob = problemasArticulo(b, fotos.length);
  if (prob.length) throw new Error(prob.join(' '));
  if (!sucursalId) throw new Error('Elegí la sucursal del stock.');
  const existe = await yaExiste(b, gql);
  if (existe.length) throw new Error(`Ya existe en Shopify: ${existe.map((e) => e.titulo).join(', ')}. No se creó nada.`);
  const d: any = await gql(PRODUCT_SET, { input: inputArticulo(b, sucursalId, fotos, colecciones) });
  const ue = d?.productSet?.userErrors ?? [];
  if (ue.length) throw new Error(`Shopify no lo creó: ${ue.map((e: any) => e.message).join('; ')}`);
  const prod = d?.productSet?.product;
  if (!prod?.id) throw new Error('Shopify no confirmó la creación. Antes de volver a intentar, buscá el producto en Shopify.');
  const avisos: string[] = [];
  try {
    const pubs: any = await gql(PUBLICACIONES);
    const pos = (pubs?.publications?.nodes ?? []).find((n: any) => /point of sale|punto de venta|^pos$/i.test(String(n.name ?? '')));
    if (!pos) avisos.push('No encontré el canal Point of Sale: publicalo a mano.');
    else {
      const r: any = await gql(PUBLICAR, { id: prod.id, input: [{ publicationId: pos.id }] });
      if (r?.publishablePublish?.userErrors?.length) avisos.push('No se pudo publicar en Point of Sale: publicalo a mano.');
    }
  } catch {
    avisos.push('No se pudo publicar en Point of Sale: publicalo a mano.');
  }
  return { id: String(prod.id), titulo: String(prod.title ?? tituloFinal(b)), avisos };
}

/**
 * «12.345,67», «$ 12345,67», «12345.67» o «84.900» → número. Con coma, la coma es el decimal; sin coma, un punto
 * seguido de 1 o 2 cifras al final es decimal y los demás puntos son de miles. Vacío = undefined, inválido = NaN.
 */
export function leerMonto(s: string): number | undefined {
  let t = s.replace(/[$\s]/g, '');
  if (!t) return undefined;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (!/^\d+\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) && /^\d+(\.\d+)?$/.test(t) ? n : NaN;
}

/** Enlace al producto en el admin de Shopify. */
export const enlaceAdmin = (id: string) => `https://admin.shopify.com/store/indy-com-ar/products/${id.split('/').pop()}`;
