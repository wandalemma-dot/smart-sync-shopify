// AVISO DE CARGA A ADMINISTRACIÓN Y COMENTARIO EN TRELLO (16-nov-2026, gax: «que la app cargue la carga
// en Trello y avise a administración; tiene que ser un mail a administración»). Con los mismos datos
// que la planilla «CONTROL INGRESO MERCADERIA»: fecha, proveedor, N° factura, N° remito, monto,
// observaciones y fecha de carga de stock, más lo que se cargó. La app no envía el mail: lo abre
// escrito y la persona lo manda. El destinatario se guarda en la base (cf:config), nunca en el código.
import { pesos } from './avisoPrecio';
import type { CargaFamily, ResultadoCarga } from './cargaFamily';
import { claveCodigo, diferenciasInformativas, lineasNotaCredito, lineasPendienteNota, motivoInformativo, type ResultadoFactura } from './controlFacturas';
import type { ResultadoFamily } from './controlFamily';

/** 2026-11-10 → 10/11/26, como la planilla. */
export const fechaCorta = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : iso || '';
};

/** Día en Argentina (UTC−3) de un momento ISO: 2026-11-19T02:00:00Z → 2026-11-18. */
export const diaArgentina = (iso?: string): string => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? new Date(t - 3 * 3600_000).toISOString().slice(0, 10) : '';
};

/**
 * Día que entró la mercadería (21-nov-2026, gax: «la primera fecha tiene que ser la fecha de entrega, la última la
 * fecha en la que lo estás haciendo»; la factura puede ser de días antes). Orden: el escrito a mano; si no, el
 * primer día en que se subió la factura o el remito a la app; si no hay registro (entregas viejas), el de la
 * última vez que se guardó el remito; y recién al final la fecha impresa del papel.
 */
export function fechaIngreso(doc: { ingreso?: string; subida?: string; fecha: string }, remito?: { subida?: string; actualizado?: string } | null):
  { fecha: string; origen: 'escrita' | 'subida' | 'papel' } {
  if (/^\d{4}-\d{2}-\d{2}$/.test(doc.ingreso || '')) return { fecha: doc.ingreso!, origen: 'escrita' };
  const subidas = [doc.subida, remito?.subida].map(diaArgentina).filter(Boolean).sort();
  if (subidas.length) return { fecha: subidas[0], origen: 'subida' };
  const vieja = diaArgentina(remito?.actualizado);
  if (vieja) return { fecha: vieja, origen: 'subida' };
  return { fecha: doc.fecha, origen: 'papel' };
}

/** Proveedor como en la planilla: DISTRINANDO, ID CONVERSE, ID LE COQ (o los dos). */
export function proveedorPlanilla(prov: 'id' | 'distrinando' | 'target' | 'grupoblanco', titulos: string[], emisor?: string): string {
  if (prov === 'distrinando') return 'DISTRINANDO';
  if (prov === 'grupoblanco') return 'GRUPO BLANCO';
  // Target factura con cuatro empresas del grupo (19-nov-2026): se aclara cuál, salvo la propia Target.
  if (prov === 'target') return emisor && emisor.toUpperCase() !== 'TARGET' ? `TARGET (${emisor.toUpperCase()})` : 'TARGET';
  const converse = titulos.some((t) => /converse/i.test(t)), lecoq = titulos.some((t) => /le\s*coq/i.test(t));
  if (converse && lecoq) return 'ID CONVERSE / LE COQ';
  if (lecoq) return 'ID LE COQ';
  return 'ID CONVERSE';
}

/**
 * Lo interno del control, que no es una diferencia con el proveedor (25-nov-2026, planilla de ingreso: «FALTANTE:
 * CTO0226101 (pedido 8, facturado 6…)» salía en naranja): a qué nota corresponde cada artículo, lo que todavía
 * falta entregar de la nota y los adelantos. No va a la planilla ni al mail a administración.
 */
const INTERNO = /^(OTRA NOTA|FALTANTE|FALTA DEL PEDIDO|ADELANTO|INCOMPLETA|SIN FACTURA|PRECIO DE LA NOTA|COSTO):/;
/** Lo que se le dice al proveedor como diferencia (se lo pide antes de pagar). */
const GRAVE = /^(REMITO: facturaron |DOBLE COBRO:)/;

/**
 * Con lo que ya se cargó (25-nov-2026, factura 0011-00140160: la foto del remito se salteó el primer renglón,
 * 10027339A03, y la planilla anotó «facturaron más de lo que dice el remito» aunque el depósito lo tenía en la mano
 * y lo cargó): un artículo que la foto del remito no trae completo pero se cargó en Shopify por lo menos con lo
 * facturado sí llegó. Se saca de esa diferencia; lo que no se cargó sigue.
 */
export function conLoCargado(r: ResultadoFactura, resultados: ResultadoCarga[]): ResultadoFactura {
  const cargado = new Map<string, number>();
  for (const x of resultados) {
    if (x.estado !== 'cargada' && x.estado !== 'parcial') continue;
    const u = (x.detalle?.sumados ?? []).reduce((s, t) => s + (Number(t.suma) || 0), 0);
    cargado.set(claveCodigo(x.codigo), (cargado.get(claveCodigo(x.codigo)) ?? 0) + u);
  }
  const llego = (d: { codigo: string; factura: number }) => (cargado.get(claveCodigo(d.codigo)) ?? 0) >= d.factura;
  const faltan = (r.difRemito ?? []).filter((d) => d.remito < d.factura);
  if (!faltan.some(llego)) return r;
  const quedan = faltan.filter((d) => !llego(d));
  const motivos = r.motivos.flatMap((m) => {
    if (!/^REMITO: facturaron más de lo que dice el remito:/.test(m)) return [m];
    return quedan.length ? [`REMITO: facturaron más de lo que dice el remito: ${quedan.map((d) => `${d.codigo} (factura ${d.factura}, remito ${d.remito})`).join(', ')}.`] : [];
  });
  return { ...r, motivos, difRemito: (r.difRemito ?? []).filter((d) => !(d.remito < d.factura && llego(d))) };
}

/** Las diferencias que se le informan a administración, sin lo interno del control. */
export const motivosParaAdmin = (r: ResultadoFactura) => r.motivos.filter((m) => !INTERNO.test(m) && !/^REMITO: el remito cargado es el /.test(m));

/** Observaciones: «ok», «Facturado más caro ($ …)», o la diferencia encontrada (solo informa). */
export function observacionesPlanilla(r: ResultadoFactura): string {
  const partes: string[] = [];
  // 14-dic-2026 (gax): facturado y remitido pero no llegó.
  if (r.noLlegaron?.length) partes.push(`No llegó: ${r.noLlegaron.map((n) => `${n.codigo}${n.talles && n.talles !== `×${n.cantidad}` ? ` ${n.talles}` : ''} (${n.cantidad} u.)`).join(', ')}`);
  if (r.notaFaltante) partes.push(`Sin nota de pedido (${r.unidadesSinNota} de ${r.unidades} u.)`);
  if (r.totalDifPrecio > 0) partes.push(r.precioInformativo
    ? `Con observaciones (diferencias de precio contra nota de pedido: ${pesos(r.totalDifPrecio)} de más)`
    : `Facturado más caro (${pesos(r.totalDifPrecio)} de más)`);
  if (r.factura.soloRemito && r.unidadesSinNota > 0 && !r.notaFaltante) partes.push(`Llegó sin pedir (${r.unidadesSinNota} u.)`);
  else if (r.totalSinPedirNeto > 0 && !r.factura.soloRemito) partes.push(`Facturado sin pedir (${pesos(r.totalSinPedirNeto)} neto)`);
  if (!partes.length) partes.push(...r.motivos.filter((m) => GRAVE.test(m)).slice(0, 2).map(motivoInformativo));
  return partes.length ? partes.join(' · ') : 'ok';
}

export interface DatosAvisoAdmin {
  prov: 'id' | 'distrinando' | 'target' | 'grupoblanco';
  r: ResultadoFactura;
  resultados: ResultadoCarga[];
  sucursal: string;
  /** Fecha de la carga (AAAA-MM-DD, Argentina). */
  hoy: string;
  /** Día que entró la mercadería (AAAA-MM-DD); sin dato, la fecha de la factura. */
  ingreso?: string;
  /** Nombre de cada nota de pedido («N° 00002754»), para decir qué falta entregar. */
  nombrePedido?: (id: string) => string;
}

function lineasCarga(resultados: ResultadoCarga[], sucursal: string): { lineas: string[]; sumadas: number; pasadas: number; revisar: string[] } {
  const lineas: string[] = [];
  const revisar: string[] = [];
  let sumadas = 0, pasadas = 0;
  for (const x of resultados) {
    const d = x.detalle;
    const u = (d?.sumados ?? []).reduce((s, t) => s + t.suma, 0);
    const p = (d?.pasadas ?? []).reduce((s, v) => s + v.cantidad, 0);
    sumadas += u; pasadas += p;
    if (u || p) {
      const talles = (d?.sumados ?? []).map((t) => `${t.talle} ${t.suma}`).join(', ');
      lineas.push(`• ${x.codigo}${d?.titulo ? ` ${d.titulo}` : ''}: ${u} u.${talles ? ` (${talles})` : ''}${p ? ` · ${p} u. para ventas de iD pasadas a ${sucursal}` : ''}`);
    }
    if (x.estado !== 'cargada') revisar.push(`• ${x.codigo}: ${(d?.notas.filter(Boolean).join(' ') || x.mensaje).slice(0, 200)}`);
  }
  return { lineas, sumadas, pasadas, revisar };
}

const MAX_CUERPO = 1800;

/** Asunto y texto del mail a administración. */
export function textoAvisoAdmin(entrada: DatosAvisoAdmin): { asunto: string; cuerpo: string; filas: [string, string][] } {
  const o = { ...entrada, r: conLoCargado(entrada.r, entrada.resultados) };
  const f = o.r.factura;
  const proveedor = proveedorPlanilla(o.prov, o.resultados.map((x) => x.detalle?.titulo ?? ''), o.r.factura.emisor);
  const filas: [string, string][] = [
    ['FECHA', fechaCorta(o.ingreso || f.fecha)],
    ['PROVEEDOR', proveedor],
    ['N° FACTURA', f.soloRemito ? 'todavía no llegó' : f.numero],
    ['N° REMITO', o.r.remito?.numero || f.remito || '—'],
    ['MONTO', (f.sinNotas?.total ?? f.total) ? pesos(f.sinNotas?.total ?? f.total) : '—'],
    ['OBSERVACIONES', observacionesPlanilla(o.r)],
    ['CARGA STOCK', fechaCorta(o.hoy)],
  ];
  const c = lineasCarga(o.resultados, o.sucursal);
  // Como el mail que mandaba el depósito («Fac. OK ID»), pero escrito: solo informa (gax, 16-nov-2026).
  // Las dos fechas (21-nov-2026, gax): el día que entró la mercadería y el día que se cargó en stock.
  const ok = observacionesPlanilla(o.r) === 'ok';
  const corto = o.prov === 'distrinando' ? 'Distrinando' : o.prov === 'target' ? 'Target' : o.prov === 'grupoblanco' ? 'Grupo Blanco' : 'ID';
  // Grupo Blanco (16-dic-2026): la nota de crédito va como «Atención», con lo que queda a pagar.
  const nc = lineasNotaCredito(f);
  // Lo que falta entregar de la nota (14-dic-2026, gax: «no marca la diferencia de entrega»): solo informa.
  const pendiente = lineasPendienteNota(o.r, o.nombrePedido);
  const asunto = f.soloRemito
    ? `Ingreso ${corto} - Remito ${o.r.remito?.numero || f.remito || '(sin número)'} (sin factura${ok ? '' : o.r.notaFaltante ? ', sin nota de pedido' : ', con diferencias'})`
    : `Fac. ${ok ? 'OK ' : ''}${corto} - ${f.numero}${ok ? pendiente.length ? ' (entrega parcial)' : '' : o.r.notaFaltante ? ' (sin nota de pedido)' : ' (con diferencias)'}${nc.length ? ' (con nota de crédito)' : ''}`;
  const remito = o.r.remito?.numero || f.remito;
  const total = f.sinNotas?.total ?? f.total;
  const datos = [`de ${proveedor}`, `del ${fechaCorta(f.fecha)}`, total ? `por ${pesos(total)}` : '', remito ? `(remito ${remito})` : ''].filter(Boolean).join(' ');
  const entro = o.ingreso || '';
  const cuando = !entro ? [] : [entro === o.hoy ? `Entró hoy, ${fechaCorta(entro)}, y se cargó en stock en el día.`
    : `Entró el ${fechaCorta(entro)} y se cargó en stock el ${fechaCorta(o.hoy)}.`];
  const cargado = `Se cargaron ${c.sumadas} u. en ${o.sucursal}${c.pasadas ? `, ${c.pasadas} de ellas para ventas de iD que pasaron a ${o.sucursal}` : ''}.`;
  const papel = f.soloRemito ? 'El remito' : 'La factura';
  const cabeza = ['Hola,', '',
    // Sin factura (27-dic-2026, iD): se carga con el remito y el precio de la nota; la factura se informa cuando llega.
    ...(f.soloRemito
      ? [`Les informo que llegó y se cargó en stock la mercadería de ${proveedor}${remito ? ` del remito ${remito}` : ''}. La factura todavía no llegó: los precios y costos son los de la nota de pedido.`]
      : [`Les informo que llegó y se cargó en stock la mercadería de la factura ${f.numero} ${datos}.`]), ...cuando, '',
    ...(nc.length ? [...nc, ''] : []),
    ...(ok ? [`${papel} coincide con la nota de pedido${pendiente.length ? '.' : ': OK.'}`]
      : o.r.notaFaltante
        ? [`No encontramos la nota de pedido de ${f.soloRemito ? 'este remito' : 'esta factura'}: ${o.r.unidadesSinNota} de ${o.r.unidades} u. no están en ninguna nota cargada. Puede faltar cargarla o puede ser un pedido que no es nuestro; lo estamos revisando.`,
          ...diferenciasInformativas(motivosParaAdmin(o.r).filter((m) => !/^NOTA FALTANTE:/.test(m)))]
        : [`${papel} no coincide con la nota de pedido. Esto es lo que se encontró:`, ...diferenciasInformativas(motivosParaAdmin(o.r))]),
    ...(pendiente.length ? ['', ...pendiente] : []),
    '', cargado];
  const pie = c.revisar.length ? ['', 'Para revisar:', ...c.revisar] : [];
  // Los enlaces de mail tienen un largo máximo: el detalle por artículo se corta con aviso.
  const usadas: string[] = [];
  let largo = [...cabeza, ...pie].join('\n').length;
  for (const l of c.lineas) {
    if (largo + l.length + 1 > MAX_CUERPO) break;
    usadas.push(l); largo += l.length + 1;
  }
  if (usadas.length < c.lineas.length) usadas.push(`… y ${c.lineas.length - usadas.length} artículo(s) más.`);
  const cuerpo = [...cabeza, ...(usadas.length ? ['', 'Detalle:', ...usadas] : []), ...pie, '', 'Saludos.'].join('\n');
  return { asunto, cuerpo, filas };
}

/**
 * Lo cargado en Shopify de una entrega, tal como quedó guardado en la base (`{facturaId}|{código}`), para armar
 * de nuevo su fila de la planilla después (25-nov-2026, gax: «que se corrija»). Solo lo que quedó cargado o
 * cargado en parte; las unidades salen de los talles guardados.
 */
export function resultadosGuardados(facturaId: string, cargas: Record<string, CargaFamily>): ResultadoCarga[] {
  const pre = `${facturaId}|`;
  return Object.entries(cargas).filter(([k, c]) => k.startsWith(pre) && (c.estado === 'cargada' || c.estado === 'parcial')).map(([k, c]) => {
    const talles = c.detalle?.talles ?? [];
    const sumados = talles.length ? talles.map((t) => ({ talle: t.talle, antes: null, suma: Number(t.cantidad) || 0 }))
      : (c.detalle?.unidades ?? 0) > 0 ? [{ talle: '', antes: null, suma: Number(c.detalle!.unidades) }] : [];
    return { codigo: k.slice(pre.length), estado: c.estado as 'cargada' | 'parcial', mensaje: c.detalle?.mensaje ?? '',
      detalle: { titulo: c.detalle?.titulo, sumados, costos: [], pasadas: c.detalle?.pasadas ?? [], notas: [] },
      ...((c.detalle?.faltan?.unidades ?? 0) > 0 ? { faltan: c.detalle!.faltan } : {}) };
  });
}

/**
 * Lo cargado en esta carga más lo de las cargas anteriores de la misma factura (26-nov-2026, gax: el mail de la
 * factura 0011-00140179 solo mostraba la segunda carga). Lo de esta carga manda para sus códigos.
 */
export function conCargasAnteriores(facturaId: string, resultados: ResultadoCarga[], cargas: Record<string, CargaFamily>): ResultadoCarga[] {
  const ahora = new Set(resultados.map((x) => x.codigo));
  return [...resultadosGuardados(facturaId, cargas).filter((x) => !ahora.has(x.codigo)), ...resultados];
}

/** Día (Argentina) de la última carga de una entrega; '' si no tiene ninguna. */
export function diaDeCarga(facturaId: string, cargas: Record<string, CargaFamily>): string {
  return Object.entries(cargas).filter(([k, c]) => k.startsWith(`${facturaId}|`) && (c.estado === 'cargada' || c.estado === 'parcial'))
    .map(([, c]) => diaArgentina(c.fecha)).filter(Boolean).sort().pop() ?? '';
}

/** Fila para la planilla «CONTROL INGRESO MERCADERIA» (la agrega el Apps Script de la planilla). */
export interface FilaPlanilla {
  fecha: string; proveedor: string; numero: string; factura: string; remito: string;
  monto: number | null; observaciones: string; ok: boolean; carga: string;
  /** Solo una diferencia de precio de iD (26-nov-2026): el script pinta OBSERVACIONES en amarillo, no en naranja. */
  aviso?: boolean;
}

/** Lo único observado es lo facturado más caro de iD (no se reclama). */
const soloPrecio = (r: ResultadoFactura) => !!r.precioInformativo && !r.notaFaltante && !(r.totalSinPedirNeto > 0);

/** Como las filas que ya están: «FAC.OK - 0011-…» si está todo bien, «FAC. - …» si hay algo; observaciones «APP - …». */
export function filaPlanilla(datos: DatosAvisoAdmin): FilaPlanilla {
  const o = { ...datos, r: conLoCargado(datos.r, datos.resultados) };
  const f = o.r.factura;
  const obs = observacionesPlanilla(o.r);
  // Nota de crédito (Grupo Blanco, 16-dic-2026): se anota y la celda va en amarillo («Atención»), no en naranja.
  const ncs = f.notasCredito ?? [];
  const ok = obs === 'ok' && !ncs.length;
  const remito = o.r.remito?.numero || f.remito || '';
  const textoNc = ncs.length ? ` · Nota de crédito ${ncs.map((n) => `${n.numero} (${pesos(n.total)})`).join(', ')}` : '';
  return {
    fecha: fechaCorta(o.ingreso || f.fecha),
    proveedor: proveedorPlanilla(o.prov, o.resultados.map((x) => x.detalle?.titulo ?? ''), o.r.factura.emisor),
    numero: f.numero,
    factura: `${ok ? 'FAC.OK' : 'FAC.'} - ${f.numero}`,
    remito,
    monto: (f.sinNotas?.total ?? f.total) || null,
    observaciones: `APP - ${obs}${textoNc}`.slice(0, 290),
    ok,
    carga: fechaCorta(o.hoy),
    ...(!ok && (soloPrecio(o.r) || obs === 'ok') ? { aviso: true } : {}),
  };
}

/**
 * Fila de una carga de Family (16-nov-2026, gax, con captura de la planilla): Family no factura, así que va
 * como las que se anotaban a mano: FECHA del día que entró (21-nov-2026; antes, la de la planilla de entrega), «Familyarg», sin N° de factura ni monto,
 * el N° de remito y CARGA STOCK hoy. Solo se carga si la planilla coincide con el remito: «APP - ok».
 */
export function filaPlanillaFamily(o: { fecha: string; remito: string; hoy: string; proveedor?: string; factura?: string; monto?: number | null; noLlego?: NoLlegoFamily[] }): FilaPlanilla {
  const remito = o.remito.trim();
  // Ullua (19-nov-2026): a veces trae factura en lugar del remito; va con su número y su total.
  const factura = (o.factura ?? '').trim();
  // 14-dic-2026 (gax: «si no se carga lo mismo que dice el remito, quiere decir que entró menos mercadería»).
  const ok = !o.noLlego?.length;
  return {
    fecha: fechaCorta(o.fecha), proveedor: o.proveedor ?? 'Familyarg', numero: factura || remito, factura: factura ? `${ok ? 'FAC.OK' : 'FAC.'} - ${factura}` : '', remito,
    monto: o.monto && o.monto > 0 ? o.monto : null, ok, carga: fechaCorta(o.hoy),
    observaciones: ok ? 'APP - ok' : `APP - No llegó: ${o.noLlego!.map((n) => `${n.codigo}${n.talles ? ` ${n.talles}` : ''} (${n.unidades} u.)`).join(', ')}`.slice(0, 480),
  };
}

/** Lo que entró de menos en una entrega de marketplace: un renglón por artículo. */
export interface NoLlegoFamily { codigo: string; descripcion: string; unidades: number; talles: string }

/**
 * Marketplaces (14-dic-2026, gax: «puede estar bien la factura y el remito, pero puede venir menos mercadería…
 * cada proveedor puede llegar a poder pasar lo mismo»). Por artículo cargado: lo que se escribió de menos en la
 * carga (`faltan`) y, en Servant, lo que el remito dice de más contra los talles que se escribieron.
 */
export function noLlegoFamily(r: ResultadoFamily, resultados: ResultadoCarga[]): NoLlegoFamily[] {
  const out: NoLlegoFamily[] = [];
  for (const ren of r.entrega.renglones) {
    const xs = resultados.filter((x) => x.codigo === ren.codigo && (x.estado === 'cargada' || x.estado === 'parcial'));
    if (!xs.length) continue;
    const f = xs.find((x) => (x.faltan?.unidades ?? 0) > 0)?.faltan;
    const delRemito = ren.cantidadRemito && ren.cantidadRemito > ren.cantidad ? ren.cantidadRemito - ren.cantidad : 0;
    const unidades = (f?.unidades ?? 0) + delRemito;
    if (unidades <= 0) continue;
    const talles = (f?.talles ?? []).filter((t) => t.talle !== 'u.').map((t) => `${t.talle} ×${t.cantidad}`).join(', ');
    out.push({ codigo: ren.codigo, descripcion: ren.descripcion, unidades, talles });
  }
  return out;
}

/**
 * Mail a administración de una entrega de marketplace (Family, Ullua, Reef, Servant) (4-dic-2026, gax: «con
 * Servant no apareció… el mail de la carga realizada; eso tiene que estar para todos los proveedores por igual»).
 * Como el de iD/Distrinando/Target, pero sin factura contra nota: el papel de la entrega (remito o factura),
 * el día que entró y el que se cargó, lo cargado y lo que quedó para revisar. La app no lo envía.
 */
export function textoAvisoAdminFamily(o: {
  r: ResultadoFamily; resultados: ResultadoCarga[]; nombre: string; sucursal: string; hoy: string; ingreso?: string;
}): { asunto: string; cuerpo: string } {
  const e = o.r.entrega;
  const doc = e.documento;
  const factura = doc?.tipo === 'factura' ? doc.numero.trim() : '';
  const remito = ((doc ? doc.remito : o.r.remito?.numero) ?? '').trim();
  const papel = factura ? `la factura ${factura}${remito ? ` (remito ${remito})` : ''}` : remito ? `el remito ${remito}` : `la entrega del ${fechaCorta(e.fecha)}`;
  const total = doc?.total && doc.total > 0 ? ` por ${pesos(doc.total)}` : '';
  const c = lineasCarga(o.resultados, o.sucursal);
  const menos = noLlegoFamily(o.r, o.resultados);
  const ok = o.r.semaforo === 'ok' && !menos.length;
  const avisos = o.r.motivos.filter((m) => !/^(🆕|🔁|✔|⏳|👟)/u.test(m)).slice(0, 6);
  const noLlego = !menos.length ? [] : ['Entró menos mercadería de la que dice el remito:',
    ...menos.map((n) => `• ${n.codigo} ${n.descripcion}: no llegaron ${n.unidades} u.${n.talles ? ` (${n.talles})` : ''}.`), ''];
  const entro = o.ingreso || '';
  const cuando = !entro ? [] : [entro === o.hoy ? `Entró hoy, ${fechaCorta(entro)}, y se cargó en stock en el día.`
    : `Entró el ${fechaCorta(entro)} y se cargó en stock el ${fechaCorta(o.hoy)}.`];
  const asunto = `Ingreso ${o.nombre}${ok ? ' OK' : ''} - ${factura ? `Factura ${factura}` : remito ? `Remito ${remito}` : fechaCorta(e.fecha)}${ok ? '' : ' (con observaciones)'}`;
  const cabeza = ['Hola,', '',
    `Les informo que llegó y se cargó en stock la mercadería de ${o.nombre}: ${papel}${total}.`, ...cuando, '',
    ...noLlego,
    ...(ok ? ['Coincide con lo que llegó: OK.'] : avisos.length ? ['Observaciones del control:', ...avisos.map((m) => `• ${motivoInformativo(m)}`)] : []),
    ...(ok || avisos.length ? [''] : []),
    `Se cargaron ${c.sumadas} u. en ${o.sucursal}.`];
  const pie = c.revisar.length ? ['', 'Para revisar:', ...c.revisar] : [];
  const usadas: string[] = [];
  let largo = [...cabeza, ...pie].join('\n').length;
  for (const l of c.lineas) {
    if (largo + l.length + 1 > MAX_CUERPO) break;
    usadas.push(l); largo += l.length + 1;
  }
  if (usadas.length < c.lineas.length) usadas.push(`… y ${c.lineas.length - usadas.length} artículo(s) más.`);
  return { asunto, cuerpo: [...cabeza, ...(usadas.length ? ['', 'Detalle:', ...usadas] : []), ...pie, '', 'Saludos.'].join('\n') };
}

/** Comentario para la tarjeta de Trello (sin saludo; Trello admite textos largos). */
export function comentarioTrello(o: DatosAvisoAdmin): string {
  const c = lineasCarga(o.resultados, o.sucursal);
  const fil = textoAvisoAdmin(o).filas;
  const lineas = [
    `**Cargado en Shopify el ${fechaCorta(o.hoy)}**: ${c.sumadas} u. en ${o.sucursal}${c.pasadas ? ` (${c.pasadas} u. para ventas de iD pasadas a ${o.sucursal})` : ''}.`,
    fil.filter(([k]) => k !== 'CARGA STOCK').map(([k, v]) => `${k === 'FECHA' ? 'ENTRÓ' : k}: ${v}`).join(' · '),
    '', ...c.lineas,
    ...(c.revisar.length ? ['', 'Para revisar:', ...c.revisar] : []),
  ];
  const texto = lineas.join('\n');
  return texto.length > 8000 ? `${texto.slice(0, 7990)}…` : texto;
}
