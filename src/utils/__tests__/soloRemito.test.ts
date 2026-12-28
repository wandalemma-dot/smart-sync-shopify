// iD solo con el remito (27-dic-2026, gax: «que tome solo con el remito», «que tome el precio del pedido que está
// cargado en Trello»).
import { describe, expect, it } from 'vitest';
import { analizarFacturas, mailPagos, reporteReclamo, type Factura, type Pedido, type Remito, type RenglonFactura } from '../controlFacturas';
import { entregaDeFactura, entregaDelRemito, entregaSoloRemito, fechaDeRemito, mismoRemito, sumarFactura } from '../soloRemito';
import { entregaArchivada, estadoCargaFactura, planCargaId, type EstadoCargaId } from '../cargaId';
import { diaDeCarga, filaPlanilla, observacionesPlanilla, textoAvisoAdmin } from '../avisoAdmin';
import type { CargaFamily } from '../cargaFamily';

const nota = (id: string, fecha: string, lineas: [string, string, number, number, number?][], extra: Partial<Pedido> = {}): Pedido => ({
  id, nombre: `Nota ${id}`, nroProveedor: `0000${id}`, fecha,
  lineas: lineas.map(([codigo, talle, cantidad, precioLista, descuento = 10]) => ({ sku: '', codigo, descripcion: `Modelo ${codigo}`, talle, unidadesPorUdm: 1, precioLista, descuento, cantidad })), ...extra,
});
const remito = (renglones: [string, [string, number][]][], numero = '0013-00125783'): Remito => ({
  numero, fecha: '2026-12-26',
  renglones: renglones.map(([codigo, ts]) => ({ codigo, cantidad: ts.reduce((s, t) => s + t[1], 0), talles: ts.map(([talle, cantidad]) => ({ talle, cantidad })) })),
});
const sola = (r: Remito) => entregaSoloRemito(r, '2026-12-28', 'abc');
const ren = (codigo: string, cantidad: number, precioUnitario: number, bonificacion = 10): RenglonFactura => ({ codigo, descripcion: codigo, precioUnitario, bonificacion, cantidad, total: Math.round(precioUnitario * (100 - bonificacion) * cantidad) / 100 });
const factura = (renglones: RenglonFactura[], extra: Partial<Factura> = {}): Factura => {
  const subtotal = Math.round(renglones.reduce((s, r) => s + r.total, 0) * 100) / 100, iva = Math.round(subtotal * 21) / 100;
  return { id: 'F-1', numero: '0011-00140600', fecha: '2026-12-27', remito: '00125783', renglones, subtotal, iva, percepcionCaba: 0, percepcionBsAs: 0, total: Math.round((subtotal + iva) * 100) / 100, ...extra };
};
const A = nota('1', '2026-12-10', [['CTO0325003', 'S', 2, 25000], ['CTO0325003', 'M', 1, 25000], ['CTO0225001', 'L', 2, 30000]]);
const analizar = (notas: Pedido[], fs: Factura[], rems: Record<string, Remito>, manual = {}, codigosCargados?: string[]) =>
  analizarFacturas(notas, fs, manual, rems, undefined, { precioInforma: true, codigosCargados });

describe('entrega de iD solo con el remito', () => {
  const rem = remito([['CTO0325003', [['S', 2], ['M', 1]]]]);
  const f = sola(rem);

  it('los artículos salen del remito y el precio, el descuento y el nombre, de la nota', () => {
    expect(f).toMatchObject({ id: 'R-0013-00125783', numero: '', soloRemito: true, renglones: [], fecha: '2026-12-26' });
    const r = analizar([A], [f], { [f.id]: rem }).facturas[0];
    expect(r.factura.renglones).toEqual([{ codigo: 'CTO0325003', descripcion: 'Modelo CTO0325003', precioUnitario: 25000, bonificacion: 10, cantidad: 3, total: 67500 }]);
    expect(r.factura.subtotal).toBe(67500);
    expect(r.renglones[0]).toMatchObject({ sinPedir: 0, difPrecio: [], asignaciones: [{ pedidoId: '1', cantidad: 3 }] });
    expect(r.checklist[0].talles).toEqual([{ talle: 'S', cantidad: 2 }, { talle: 'M', cantidad: 1 }]);
    expect(r.semaforo).toBe('observaciones');
    expect(r.motivos[0]).toMatch(/^SIN FACTURA:/);
    expect(r.motivos.some((m) => /CUENTAS|REMITO:/.test(m))).toBe(false);
    expect(reporteReclamo(r)).toBeNull();
    // La nota queda descontada: lo pendiente es solo lo que no llegó.
    expect(r.pendientePedidos).toEqual([expect.objectContaining({ codigo: 'CTO0225001', pendiente: 2 })]);
  });

  it('usa el código como está en la nota aunque la foto confunda la O con el 0', () => {
    const mal = remito([['CT00325003', [['S', 2]]]]);
    expect(analizar([A], [f], { [f.id]: mal }).facturas[0].renglones[0].codigo).toBe('CTO0325003');
  });

  it('lo que no está en ninguna nota no se carga; lo que está sí, con el costo de la nota', () => {
    const r2 = remito([['CTO0325003', [['S', 2]]], ['CTO9999999', [['M', 1]]]]);
    const r = analizar([A], [f], { [f.id]: r2 }).facturas[0];
    expect(r.semaforo).toBe('reclamar');
    expect(r.motivos.some((m) => /^LLEGÓ SIN PEDIR: CTO9999999 \(1\)/.test(m))).toBe(true);
    expect(r.motivos.join()).not.toMatch(/FACTURADO SIN PEDIR/);
    const v = (talle: string) => ({ id: `v${talle}`, talle, sku: `CTO0325003-${talle}`, inventoryItemId: `i${talle}`, seguimiento: true, disponible: 0, precio: 59900, costo: 20000 });
    const est: EstadoCargaId = { locationId: 'loc', porCodigo: { CTO0325003: ['p1'] }, productos: { p1: { id: 'p1', titulo: 'Remera Converse', vendor: 'Converse', estado: 'ACTIVE', etiquetas: ['CTO0325003'], variantes: [v('S'), v('M')] } } };
    const plan = planCargaId(r, est, {});
    expect(plan.avisos.join()).toMatch(/Sin factura/);
    const [ok, frenado] = plan.items;
    expect(ok.estado).toBe('listo');
    expect(ok.opciones[0].accion).toMatchObject({ ajuste: { costoNuevo: 22500 } });
    expect(frenado).toMatchObject({ estado: 'bloqueado', motivo: expect.stringMatching(/No está en ninguna nota de pedido/) });
  });

  it('ninguna nota: incompleta; remito sin artículos: incompleta', () => {
    const r = analizar([], [f], { [f.id]: rem }).facturas[0];
    expect(r).toMatchObject({ semaforo: 'incompleta', faltaNota: true });
    expect(analizar([A], [f], {}).facturas[0].semaforo).toBe('incompleta');
  });

  it('el artículo está en dos notas con precio distinto: avisa, y manda la tildada a mano', () => {
    const B = nota('2', '2026-12-15', [['CTO0325003', 'S', 5, 28000]]);
    const r = analizar([A, B], [f], { [f.id]: rem }).facturas[0];
    expect(r.motivos.some((m) => /^PRECIO DE LA NOTA: CTO0325003/.test(m))).toBe(true);
    expect(analizar([A, B], [f], { [f.id]: rem }, { [f.id]: ['2'] }).facturas[0].factura.renglones[0].precioUnitario).toBe(28000);
    // Otra nota al mismo precio no avisa.
    const C = nota('3', '2026-12-15', [['CTO0325003', 'S', 5, 25000]]);
    expect(analizar([A, C], [f], { [f.id]: rem }).facturas[0].motivos.join()).not.toMatch(/PRECIO DE LA NOTA/);
  });

  it('un pedido especial (25% o 30%) también vale: su descuento sale de esa nota', () => {
    const E = nota('9', '2026-12-18', [['CTO0325003', 'S', 3, 25000, 30]], { especial: true });
    expect(analizar([E], [f], { [f.id]: rem }).facturas[0].factura.renglones[0]).toMatchObject({ bonificacion: 30, total: 52500 });
  });

  it('mail: dice que falta la factura y no habla de facturado; se cierra sola al terminar la carga', () => {
    const r = analizar([A], [f], { [f.id]: rem }).facturas[0];
    const m = mailPagos(r, 'ID');
    expect(m.asunto).toBe('Ingreso ID - Remito 0013-00125783 (sin factura)');
    expect(m.cuerpo).toMatch(/la factura todavía no llegó/);
    expect(m.cuerpo).toMatch(/Lo que llegó coincide con la nota de pedido/);
    expect(observacionesPlanilla(r)).toBe('ok');
    const a = textoAvisoAdmin({ prov: 'id', r, resultados: [], sucursal: 'DEPOSITO MARTINEZ', hoy: '2026-12-28' });
    expect(a.asunto).toBe('Ingreso ID - Remito 0013-00125783 (sin factura)');
    expect(a.cuerpo).toMatch(/los precios y costos son los de la nota de pedido/);
    const cargas = { [`${f.id}|CTO0325003`]: { estado: 'cargada', fecha: '2026-12-28T12:00:00Z', firma: 'x' } as CargaFamily };
    expect(entregaArchivada(r, estadoCargaFactura(r, cargas), undefined, true)).toBe(true);
  });
});

describe('la factura llega después', () => {
  const rem = remito([['CTO0325003', [['S', 2], ['M', 1]]]]);
  const f = sola(rem);
  const rems = { [f.id]: rem };

  it('se reconoce por el N° de remito, o por los mismos artículos; si no es claro, se pregunta', () => {
    expect(mismoRemito('0013-00125783', '00125783')).toBe(true);
    expect(mismoRemito('', '00125783')).toBe(false);
    expect(mismoRemito('0013-00125784', '00125783')).toBe(false);
    expect(entregaDeFactura(factura([ren('CTO0325003', 3, 25000)]), [f], rems)).toMatchObject({ segura: true, entrega: { id: f.id } });
    expect(entregaDeFactura(factura([ren('CTO0325003', 3, 25000)], { remito: '' }), [f], rems)?.segura).toBe(true);
    expect(entregaDeFactura(factura([ren('CTO0325003', 3, 25000)], { remito: '00999999' }), [f], rems)?.segura).toBe(false);
    expect(entregaDeFactura(factura([ren('CTO0325003', 2, 25000)], { remito: '' }), [f], rems)?.segura).toBe(false);
    expect(entregaDeFactura(factura([ren('OTRO', 2, 25000)], { remito: '' }), [f], rems)).toBeNull();
    // Una entrega que ya tiene factura no recibe otra.
    expect(entregaDeFactura(factura([ren('CTO0325003', 3, 25000)]), [{ ...f, soloRemito: undefined }], rems)).toBeNull();
    expect(entregaDelRemito('00125783', [f], rems)?.id).toBe(f.id);
  });

  it('queda en la misma entrega, controla el precio y avisa que el costo cargado es otro', () => {
    const control = analizar([A], [f], rems).facturas[0];
    const nueva = sumarFactura(factura([ren('CT00325003', 3, 27000)]), control.factura, ['CTO0325003']);
    expect(nueva).toMatchObject({ id: f.id, numero: '0011-00140600', preciosNota: [{ codigo: 'CTO0325003', precioUnitario: 25000, bonificacion: 10 }] });
    expect(nueva.soloRemito).toBeUndefined();
    expect(nueva.renglones[0].codigo).toBe('CTO0325003');
    const r = analizar([A], [nueva], rems).facturas[0];
    expect(r.semaforo).toBe('observaciones');
    expect(r.motivos.some((m) => /^COSTO: .*CTO0325003 \(cargado a \$ 22\.500,00, factura \$ 24\.300,00\)/.test(m))).toBe(true);
    expect(r.motivos.some((m) => /^PRECIO: 1 artículo/.test(m))).toBe(true);
    // Mismo precio: sin avisos. Sin nada cargado: no hay costo que corregir.
    expect(analizar([A], [sumarFactura(factura([ren('CTO0325003', 3, 25000)]), control.factura, ['CTO0325003'])], rems).facturas[0].semaforo).toBe('ok');
    expect(sumarFactura(factura([ren('CTO0325003', 3, 27000)]), control.factura).preciosNota).toBeUndefined();
    // Volver a subir la misma factura conserva con qué se cargó.
    expect(sumarFactura(factura([ren('CTO0325003', 3, 27000)]), nueva, ['CTO0325003']).preciosNota).toEqual(nueva.preciosNota);
  });

  it('la fila de la planilla lleva el N° de factura, el monto y el día en que se cargó', () => {
    const control = analizar([A], [f], rems).facturas[0];
    const cargas = { [`${f.id}|CTO0325003`]: { estado: 'cargada', fecha: '2026-12-28T12:00:00Z', firma: 'x' } as CargaFamily };
    const r = analizar([A], [sumarFactura(factura([ren('CTO0325003', 3, 25000)]), control.factura, ['CTO0325003'])], rems).facturas[0];
    expect(filaPlanilla({ prov: 'id', r, resultados: [], sucursal: 'DEPOSITO MARTINEZ', hoy: diaDeCarga(f.id, cargas) }))
      .toMatchObject({ factura: 'FAC.OK - 0011-00140600', carga: '28/12/26', monto: 81675, ok: true });
  });

  it('subida aparte por error, avisa que esa mercadería ya entró con el remito', () => {
    const r = analizar([A], [f, factura([ren('CTO0325003', 3, 25000)])], { ...rems, 'F-1': rem }).facturas[1];
    expect(r.motivos.some((m) => /^FACTURADO SIN PEDIR: CTO0325003 \(3\)/.test(m))).toBe(true);
  });

  it('un código ya cargado no cambia de escritura por otra factura', () => {
    const otra = factura([ren('CT00325003', 1, 25000)], { id: 'F-2', remito: '' });
    expect(analizar([A], [otra, f], rems, {}, ['CTO0325003']).facturas.find((x) => x.factura.id === f.id)!.renglones[0].codigo).toBe('CTO0325003');
  });
});

it('fecha del remito: la leída si es razonable; si no, hoy. Sin número, un id propio', () => {
  expect(fechaDeRemito('2026-12-20', '2026-12-28')).toBe('2026-12-20');
  expect(fechaDeRemito('2027-01-20', '2026-12-28')).toBe('2026-12-28');
  expect(fechaDeRemito('2025-12-20', '2026-12-28')).toBe('2026-12-28');
  expect(fechaDeRemito('', '2026-12-28')).toBe('2026-12-28');
  expect(sola(remito([], '')).id).toBe('R-2026-12-28-abc');
});
