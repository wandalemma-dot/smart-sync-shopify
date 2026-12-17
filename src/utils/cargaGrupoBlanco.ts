// ============================================================================
// GRUPO BLANCO (TIMBERLAND) — CARGAR UNA ENTREGA EN SHOPIFY (16-dic-2026, pedido de gax)
// ----------------------------------------------------------------------------
// Lo que llegó (el remito, con la nota de crédito ya descontada) se SUMA en DEPOSITO MARTINEZ, como en iD,
// Distrinando y Target. Los talles ya vienen en talle argentino (39–45): salen de la curva de cada fila del papel.
//   · Precio: lista de la factura (ANTES de la bonificación del 20%) × 1,90, terminado en 900. gax: «el margen es
//     antes, se calcula antes de la bonificación». Un producto que ya está y no llega a lista × 1,90 obliga a
//     poner el precio a toda la curva (nunca se baja un precio que ya llega).
//   · Costo: lista − la bonificación (20%), con centavos; promedio ponderado si el talle ya tenía stock.
//   · SKU: gax lo pone A MANO (el EAN de la caja). Hay un casillero por talle para escanearlo; si queda vacío, el
//     talle nuevo se crea sin SKU y se avisa para completarlo en Shopify. El SKU de lo que ya existe no se toca
//     salvo que se escanee otro.
//   · Productos que no están: se crean (vendor Timberland, Zapatillas o Botas, etiquetas código + Calzado,
//     1,5 kg), con foto obligatoria como toda alta.
//   · Tabla de talle (17-dic-2026, gax): las altas de hombre guardan en «Size Conversion» (custom.size_conversion)
//     la tabla que pasó gax (TABLA_TIMBERLAND_HOMBRE, 39 a 46 con US, EU y cm), como TEXTO en ese orden: un objeto de
//     JavaScript pondría el 40.5 y el 42.5 después del 46. Solo si TODOS los talles que se crean
//     están en esa tabla; si no (mujer, otro talle), no se guarda nada y se avisa. Los productos que ya existen no se tocan.
// Ejecución, marca «una sola vez» y vista previa: las de iD/Family (cargaFamily.ts).
// ============================================================================
import { claveCodigo, type ResultadoFactura } from './controlFacturas';
import { textoCarga, type AltaFamily, type CargaFamily, type ItemCarga, type LineaReposicion, type OpcionCarga, type PlanCarga, type ReposicionFamily } from './cargaFamily';
import { ajusteDe, etiquetaDelCodigo, formasCodigo, SUCURSAL_CARGA_ID, type EstadoCargaId, type ProductoId } from './cargaId';
import { esEan, leerDestino, leerSku } from './cargaDistrinando';
import { mismoTalle } from './talleDistrinando';
import { costoGrupoBlanco, precioGrupoBlanco, BONIF_GB } from './grupoBlancoPapel';
import { niceTitle } from './syncLogic';

export const VENDOR_GB = 'Timberland';
const GRAMOS_GB = 1500;
export const REGLA_GB = 'lista × 1,90';
const norm = (s: unknown) => String(s ?? '').trim().toUpperCase();
/** Tabla de talle de Timberland hombre (gax, 17-dic-2026): [AR, US, EU, cm], en el orden en que se muestra. */
const FILAS_TIMBERLAND_HOMBRE: readonly (readonly [string, string, string, string])[] = [
  ['39', '7', '40', '25'], ['40', '7.5', '41', '25.5'], ['40.5', '8', '41.5', '26'], ['41', '8.5', '42', '26.5'],
  ['42', '9', '43', '27'], ['42.5', '9.5', '43.5', '27.5'], ['43', '10', '44', '28'], ['44', '11', '45', '29'],
  ['45', '12', '46', '30'], ['46', '13', '47.5', '31'],
];
/** El JSON tal como lo pasó gax, para «Size Conversion» (custom.size_conversion). */
export const TABLA_TIMBERLAND_HOMBRE = `{${FILAS_TIMBERLAND_HOMBRE.map(([arg, us, eu, cm]) => `"${arg}":${JSON.stringify({ arg, us, eu, cm })}`).join(',')}}`;
const enTablaHombre = (talle: string) => FILAS_TIMBERLAND_HOMBRE.some(([k]) => mismoTalle(k, talle));

/** Cantidades, talles de Shopify y SKU escritos a mano: código → talle AR que llegó → valor. */
export type PorTalleGB<T> = ReadonlyMap<string, Readonly<Record<string, T>>>;

/** Firma de lo que llegó (la del remito, no lo escrito a mano): la misma mercadería no se carga dos veces. */
export function firmaGrupoBlanco(fecha: string, remito: string, codigo: string, llegan: { talle: string; cantidad: number }[], pares: number): string {
  const talles = llegan.filter((t) => t.cantidad > 0).map((t) => `${t.talle}:${t.cantidad}`).sort().join(',');
  return `${fecha}|${codigo}|${pares}|${talles}|${String(remito || '').replace(/\|/g, '')}`;
}

/** «EURO SPRINT · DK GREEN NUBUCK W CAMO» → «Zapatillas Timberland Euro Sprint Dk Green Nubuck W Camo» (editable). */
export function tituloGrupoBlanco(descripcion: string): string {
  const d = String(descripcion ?? '').replace(/·/g, ' ').replace(/\bTIMBERLAND\b/gi, '').replace(/\s+/g, ' ').trim();
  return niceTitle(`${tipoGrupoBlanco(d)} Timberland ${d}`).replace(/\s+/g, ' ').trim();
}
/** Botas si el nombre lo dice; si no, Zapatillas. */
export const tipoGrupoBlanco = (descripcion: string) => (/\b(BOOTS?|BOTAS?|HIKER|CHUKKA)\b/i.test(descripcion) ? 'Botas' : 'Zapatillas');

interface Llega { talle: string; cantidad: number; original: number; destino?: string; sku?: string }

const NO_CARGAR: OpcionCarga = { clave: 'no', etiqueta: 'No cargar este artículo', accion: null, avisos: [] };

function opcionReposicion(codigo: string, p: ProductoId | undefined, llegan: Llega[], lista: number, bonif: number, ren: Parameters<typeof ajusteDe>[1] | undefined): OpcionCarga {
  if (!p) return { clave: 'falta', etiqueta: 'Producto que no pude leer', accion: null, bloqueo: 'No pude leer ese producto en Shopify.', avisos: [] };
  const avisos: string[] = [];
  const base = { clave: `repo:${p.id}`, etiqueta: `Sumar el stock en «${p.titulo}»`, avisos };
  const lineas: LineaReposicion[] = [];
  const crear: NonNullable<ReposicionFamily['crear']> = [];
  const cambiarSku: NonNullable<ReposicionFamily['cambiarSku']> = [];
  const problemas: string[] = [];
  const skuOcupado = (sku: string, salvo?: string) => {
    const v = p.variantes.find((x) => x.id !== salvo && norm(x.sku) === norm(sku));
    if (v) return `el SKU ${sku} ya lo tiene el talle ${v.talle}`;
    return llegan.filter((x) => x.cantidad > 0 && x.sku && norm(x.sku) === norm(sku)).length > 1 ? `el SKU ${sku} está escrito en dos talles` : '';
  };
  for (const l of llegan) {
    if (!(l.cantidad > 0)) continue;
    const talle = l.destino ?? l.talle;
    const vs = p.variantes.filter((v) => mismoTalle(v.talle, talle));
    if (vs.length > 1) { problemas.push(`hay dos variantes del talle ${talle}`); continue; }
    if (!vs.length) {
      if (crear.some((x) => mismoTalle(x.talle, talle))) { problemas.push(`dos talles van al ${talle}`); continue; }
      if (l.sku) { const o = skuOcupado(l.sku); if (o) { problemas.push(`talle ${l.talle}: ${o}`); continue; } }
      crear.push({ talle, sku: l.sku ?? '', suma: l.cantidad, ...(l.sku && esEan(l.sku) ? { barcode: l.sku } : {}) });
      continue;
    }
    const v = vs[0];
    if (l.sku && norm(l.sku) !== norm(v.sku)) {
      const o = skuOcupado(l.sku, v.id);
      if (o) { problemas.push(`talle ${l.talle}: ${o}`); continue; }
      cambiarSku.push({ id: v.id, talle: v.talle, antes: v.sku ?? '', sku: l.sku, ...(esEan(l.sku) ? { barcode: l.sku } : {}) });
    }
    if (!v.seguimiento || !v.inventoryItemId) { problemas.push(`el talle ${v.talle} no lleva control de stock`); continue; }
    if (lineas.some((x) => x.inventoryItemId === v.inventoryItemId)) { problemas.push(`el talle ${v.talle} recibe dos talles del remito`); continue; }
    lineas.push({ talle: v.talle, inventoryItemId: v.inventoryItemId, actual: v.disponible, suma: l.cantidad });
  }
  if (crear.length && (p.opciones?.length ?? 1) !== 1) problemas.push(`hay que crear el talle ${crear.map((x) => x.talle).join(', ')} y el producto tiene más de una opción: crealo a mano`);
  if (crear.length && p.variantes.length + crear.length > 100) problemas.push('el producto llegaría a más de 100 talles');
  if (problemas.length) return { ...base, accion: null, bloqueo: `En «${p.titulo}»: ${problemas.join('; ')}. Corregilo en Shopify (o el remito) y armá la carga de nuevo.` };
  if (!lineas.length && !crear.length) return { ...base, accion: null, bloqueo: 'No hay unidades para cargar.' };
  const ajuste = ren && lista > 0 ? ajusteDe(p, { ...ren, bonificacion: bonif }, lineas, { sugerido: precioGrupoBlanco(lista), basico: false }) : null;
  if (crear.length && !ajuste) return { ...base, accion: null, bloqueo: 'La factura no trae el precio de lista: no puedo poner precio ni costo a los talles nuevos. Cargalo a mano.' };
  if (ajuste) {
    // Regla de Grupo Blanco: el precio llega si es al menos lista × 1,90 (el margen se calcula antes de la bonificación).
    ajuste.regla = 'x2';
    ajuste.reglaTexto = REGLA_GB;
    ajuste.ok = ajuste.precioActual !== null && ajuste.precioActual >= ajuste.sugerido;
    for (const c of ajuste.conservan) if (c.motivo) avisos.push(`Talle ${c.talle}: ya tenía ${c.stock} en Martínez y ${c.motivo}. Conserva su costo: revisalo a mano.`);
  } else avisos.push('La factura no trae el precio de lista de este artículo: no reviso el precio ni el costo.');
  for (const l of lineas) if (l.actual === null) avisos.push(`Talle ${l.talle}: no está dado de alta en ${SUCURSAL_CARGA_ID}; se da de alta con ${l.suma}.`);
  for (const x of cambiarSku) avisos.push(`Talle ${x.talle}: el SKU pasa de ${x.antes || 'vacío'} a ${x.sku}${x.barcode ? ' (también como código de barras)' : ''}.`);
  if (crear.length) avisos.push(`Se crea${crear.length > 1 ? 'n' : ''} el talle ${crear.map((x) => `${x.talle}${x.sku ? ` (SKU ${x.sku})` : ''}`).join(', ')} con el precio de la curva y el costo de la factura.`);
  const sinSku = crear.filter((x) => !x.sku);
  if (sinSku.length) avisos.push(`Talle ${sinSku.map((x) => x.talle).join(', ')} sin SKU: escaneá el código de la caja en la columna SKU, o completalo después en Shopify.`);
  if (p.estado !== 'ACTIVE') avisos.push(`El producto está ${p.estado === 'DRAFT' ? 'en borrador' : 'archivado'} en Shopify: se le suma igual el stock.`);
  const etiquetas = etiquetaDelCodigo(p.etiquetas, codigo) ? [] : [codigo];
  return {
    ...base, accion: {
      tipo: 'reposicion', productoId: p.id, titulo: p.titulo, lineas, etiquetar: false, ...(ajuste ? { ajuste } : {}),
      ...(crear.length ? { crear } : {}), ...(cambiarSku.length ? { cambiarSku } : {}), ...(etiquetas.length ? { etiquetas } : {}),
    },
  };
}

function opcionAlta(codigo: string, llegan: Llega[], lista: number, bonif: number, descripcion: string): OpcionCarga {
  const avisos: string[] = [];
  const base = { clave: 'alta', etiqueta: 'Crear el producto', avisos };
  if (!(lista > 0)) return { ...base, accion: null, bloqueo: 'La factura no trae el precio de lista: no puedo calcular precio ni costo. Corregí la factura o crealo a mano.' };
  const variantes: AltaFamily['variantes'] = [];
  const problemas: string[] = [];
  for (const l of llegan) {
    if (!(l.cantidad > 0)) continue;
    const talle = l.destino ?? l.talle;
    if (variantes.some((v) => mismoTalle(v.talle, talle))) { problemas.push(`dos talles van al ${talle}`); continue; }
    if (l.sku && llegan.filter((x) => x.cantidad > 0 && x.sku && norm(x.sku) === norm(l.sku)).length > 1) { problemas.push(`el SKU ${l.sku} está escrito en dos talles`); continue; }
    variantes.push({ talle, sku: l.sku ?? '', cantidad: l.cantidad, ...(l.sku && esEan(l.sku) ? { barcode: l.sku } : {}) });
  }
  if (problemas.length) return { ...base, accion: null, bloqueo: `${problemas.join('; ')}.` };
  if (!variantes.length) return { ...base, accion: null, bloqueo: 'No hay unidades para cargar.' };
  variantes.sort((a, b) => Number(a.talle) - Number(b.talle));
  const sinSku = variantes.filter((v) => !v.sku);
  if (sinSku.length) avisos.push(`Talle ${sinSku.map((v) => v.talle).join(', ')} sin SKU: escaneá el código de la caja en la columna SKU, o completalo después en Shopify.`);
  const precio = precioGrupoBlanco(lista);
  const fuera = variantes.filter((v) => !enTablaHombre(v.talle)).map((v) => v.talle);
  if (fuera.length) avisos.push(`Talle ${fuera.join(', ')} no está en la tabla de talle de Timberland hombre: no se guarda «Size Conversion». Completala a mano en Shopify.`);
  else avisos.push('Se guarda la tabla de talle de Timberland hombre en «Size Conversion».');
  return {
    ...base, accion: {
      tipo: 'alta', titulo: tituloGrupoBlanco(descripcion), productType: tipoGrupoBlanco(descripcion), etiquetas: [codigo, 'Calzado'], gramos: GRAMOS_GB,
      precio, costo: costoGrupoBlanco(lista, bonif), variantes, vendor: VENDOR_GB,
      ...(fuera.length ? {} : { tabla: { nombre: 'TIMBERLAND HOMBRE', json: TABLA_TIMBERLAND_HOMBRE } }),
      precioEditable: true, origenPrecio: `lista ${Math.round(lista).toLocaleString('es-AR')} × 1,90`,
    },
  };
}

/**
 * Vista previa de la carga de una entrega de Grupo Blanco. No escribe nada.
 * `cantidades`, `destinos`, `skus`: lo escrito a mano por código y talle que llegó.
 */
export function planCargaGrupoBlanco(r: ResultadoFactura, estado: EstadoCargaId, cargas: Record<string, CargaFamily>,
  cantidades: PorTalleGB<number> = new Map(), destinos: PorTalleGB<string> = new Map(), skus: PorTalleGB<string> = new Map()): PlanCarga {
  const f = r.factura;
  const avisos: string[] = [];
  const remito = r.remito?.numero || f.remito || '';
  const enFactura = new Set(r.checklist.map((c) => claveCodigo(c.codigo)));
  const fuera = (r.remito?.renglones ?? []).filter((x) => !enFactura.has(claveCodigo(x.codigo))).map((x) => x.codigo);
  if (fuera.length) avisos.push(`En el remito y no en la factura: ${[...new Set(fuera)].join(', ')}. No se cargan desde acá: revisalo y cargalo a mano.`);
  if (r.difRemito.length) avisos.push('El remito y la factura no coinciden en algún artículo: se carga lo del remito (lo que llegó).');
  if (f.notasCredito?.length) avisos.push(`Con nota de crédito ${f.notasCredito.map((n) => n.numero).join(', ')}: lo que acredita ya está descontado de lo que se carga.`);
  const items = r.checklist.map((c): ItemCarga => {
    const ren = f.renglones.find((x) => claveCodigo(x.codigo) === claveCodigo(c.codigo));
    const descripcion = ren?.descripcion || c.descripcion;
    const delRemito = (r.remito?.renglones ?? []).filter((x) => claveCodigo(x.codigo) === claveCodigo(c.codigo));
    const pares = delRemito.length ? delRemito.reduce((s, x) => s + (Number(x.cantidad) || 0) - (Number(x.retirado) || 0), 0) : c.cantidad;
    const remitoTalles: Llega[] = (c.talles ?? []).filter((t) => t.talle).map((t) => ({ talle: String(t.talle), cantidad: t.cantidad, original: t.cantidad }));
    const firma = firmaGrupoBlanco(f.fecha, remito, c.codigo, remitoTalles, pares);
    const bloqueado = (motivo: string, extra: Partial<ItemCarga> = {}): ItemCarga => ({ codigo: c.codigo, descripcion, unidades: pares, firma, estado: 'bloqueado', motivo, opciones: [], ...extra });
    const carga = cargas[`${f.id}|${c.codigo}`];
    if (carga) return { codigo: c.codigo, descripcion, unidades: pares, firma, estado: 'cargado', motivo: textoCarga(carga), opciones: [], carga };
    const otra = Object.entries(cargas).find(([k, x]) => !k.startsWith(`${f.id}|`) && x.firma === firma);
    if (otra) return bloqueado(`Esta misma mercadería (mismo día, remito, código y talles) ya se cargó desde otra entrega (${textoCarga(otra[1])}).`);
    if (!remitoTalles.length) return bloqueado('No sé qué talles llegaron: escribí el remito con los talles («✏️ Ver o corregir») y armá la carga de nuevo.');
    const escritas = cantidades.get(c.codigo) ?? {};
    const aMano = destinos.get(c.codigo) ?? {};
    const skusAMano = skus.get(c.codigo) ?? {};
    // Talles agregados a mano que no están en el remito.
    const agregados: Llega[] = Object.keys(escritas)
      .filter((k) => leerDestino(k) && !remitoTalles.some((l) => mismoTalle(l.talle, k)))
      .map((k) => ({ talle: leerDestino(k)!, cantidad: 0, original: 0 }));
    const llegan: Llega[] = [...remitoTalles, ...agregados].map((l) => {
      const n = escritas[l.talle];
      const d = aMano[l.talle] ? leerDestino(aMano[l.talle]) : null;
      const k = skusAMano[l.talle] ? leerSku(skusAMano[l.talle]) : null;
      return { ...l, ...(n !== undefined ? { cantidad: n } : {}), ...(d && !mismoTalle(d, l.talle) ? { destino: d } : {}), ...(k ? { sku: k } : {}) };
    }).sort((a, b) => Number(a.talle) - Number(b.talle));
    const unidades = llegan.reduce((s, l) => s + l.cantidad, 0);
    const cambiadas = llegan.filter((l) => l.cantidad !== l.original);
    if (!unidades) return bloqueado(cambiadas.length ? 'Pusiste 0 en todos los talles: no hay nada para cargar.' : 'No tiene cantidades.');
    if (!formasCodigo(c.codigo).length) return bloqueado('El código tiene caracteres que no puedo buscar en Shopify: cargalo a mano.');
    const ids = estado.porCodigo[c.codigo.toUpperCase()] ?? [];
    const p0 = ids.length ? estado.productos[ids[0]] : undefined;
    const talles = llegan.map((l) => {
      const destino = l.destino ?? l.talle;
      const v = p0?.variantes.find((x) => mismoTalle(x.talle, destino));
      const auto = v ? v.sku ?? '' : '';
      return {
        talle: l.talle, cantidad: l.cantidad, original: l.original, destino, sku: l.sku ?? auto,
        ...(l.destino ? { destinoManual: true } : {}), ...(!v ? { nuevo: true } : {}), ...(l.sku && norm(l.sku) !== norm(auto) ? { skuManual: true } : {}),
      };
    });
    const lista = Number(ren?.precioUnitario) || 0, bonif = Number(ren?.bonificacion) || BONIF_GB;
    const opciones = ids.length
      ? ids.map((id) => opcionReposicion(c.codigo, estado.productos[id], llegan, lista, bonif, ren))
      : [opcionAlta(c.codigo, llegan, lista, bonif, descripcion)];
    if (cambiadas.length) for (const o of opciones) o.avisos.push(`Distinto del remito: ${cambiadas.map((l) => (l.original ? `${l.talle}: ${l.original}→${l.cantidad}` : `${l.talle}: +${l.cantidad} (no está en el remito)`)).join(' · ')}. Al terminar te armo el mail para avisar.`);
    const base = { codigo: c.codigo, descripcion, unidades, firma, talles };
    if (opciones.length === 1) return opciones[0].bloqueo ? { ...base, estado: 'bloqueado', motivo: opciones[0].bloqueo, opciones: [] } : { ...base, estado: 'listo', motivo: '', opciones };
    return { ...base, estado: 'elegir', motivo: `El código está en ${ids.length} productos de Shopify: elegí en cuál sumar el stock.`, opciones: [NO_CARGAR, ...opciones] };
  });
  return { entregaId: f.id, locationId: estado.locationId, posId: estado.posId ?? null, items, avisos, sucursal: SUCURSAL_CARGA_ID };
}
