import { describe, it, expect } from 'vitest';
import { analizarFacturas, compararRecepcion, conImpuestos, conNoLlego, fmt, huellaPedido, mailPagos, mensajePagos, mismoTalle, reporteReclamo, resumenPedidos } from '../controlFacturas';
import type { Factura, Pedido, RenglonFactura } from '../controlFacturas';
import { numero, leerFacturaId, leerPedidoExcel, leerPedidoAuto, leerPedidoId, leerTextoRemito, textoRemito } from '../lectoresFacturas';

const linea = (codigo: string, talle: string, cantidad: number, precio = 100000, dto = 40) =>
  ({ sku: `${codigo}-${talle}`, codigo, descripcion: `Modelo ${codigo} ${talle}`, talle, unidadesPorUdm: 1, precioLista: precio, descuento: dto, cantidad });
const ren = (codigo: string, cantidad: number, precio = 100000, bonif = 40): RenglonFactura =>
  ({ codigo, descripcion: codigo, precioUnitario: precio, bonificacion: bonif, cantidad, total: Math.round(precio * (1 - bonif / 100) * cantidad * 100) / 100 });
function factura(id: string, fecha: string, renglones: RenglonFactura[]): Factura {
  const subtotal = Math.round(renglones.reduce((s, r) => s + r.total, 0) * 100) / 100;
  const iva = Math.round(subtotal * 21) / 100, caba = Math.round(subtotal * 5) / 100, bsas = Math.round(subtotal * 6) / 100;
  return { id, numero: `0001-0000000${id}`, fecha, renglones, subtotal, iva, percepcionCaba: caba, percepcionBsAs: bsas, total: Math.round((subtotal + iva + caba + bsas) * 100) / 100, vencimiento: '2026-12-10' };
}
const pA: Pedido = { id: 'A', nombre: 'Pedido A', fecha: '2026-10-01', lineas: [linea('X1', '40', 2), linea('X1', '41', 3), linea('ROJO', '40', 2)] };
const pB: Pedido = { id: 'B', nombre: 'Pedido B', fecha: '2026-10-20', lineas: [linea('X1', '42', 4), linea('Y9', '38', 1, 50000)] };

describe('control de facturas contra pedidos', () => {
  it('factura completa de un pedido: OK, talles deducidos y cuentas bien', () => {
    const r = analizarFacturas([pA, pB], [factura('1', '2026-10-05', [ren('X1', 5), ren('ROJO', 2)])]);
    const f = r.facturas[0];
    expect(f.estado).toBe('ok');
    expect(f.pedidoPrincipal).toBe('A');
    expect(f.checklist[0].talles).toEqual([{ talle: '40', cantidad: 2 }, { talle: '41', cantidad: 3 }]);
    expect(r.pendientes.filter((x) => x.pedidoId === 'A').every((x) => x.pendiente === 0)).toBe(true);
  });

  it('entrega parcial: talle a confirmar y pendiente sin talle', () => {
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 3)])]);
    expect(r.facturas[0].checklist[0].talles).toBeNull();
    expect(r.facturas[0].checklist[0].nota).toMatch(/confirmar/);
    expect(r.pendientes.find((x) => x.codigo === 'X1')!.pendiente).toBeNull();
    expect(r.pendientes.find((x) => x.codigo === 'ROJO')!.pendiente).toBe(2);
  });

  it('facturado sin pedir, acumulado entre facturas y valorizado con impuestos', () => {
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('ROJO', 1)]), factura('2', '2026-10-09', [ren('ROJO', 3)])]);
    const f2 = r.facturas[1];
    expect(f2.renglones[0].sinPedir).toBe(2);
    expect(f2.totalSinPedirNeto).toBe(120000);
    expect(f2.totalSinPedirConImpuestos).toBe(Math.round(120000 * 1.32 * 100) / 100);
    expect(f2.estado).toBe('revisar');
    expect(reporteReclamo(f2)).toMatch(/sin pedido 2 unidades/);
  });

  it('otro color con el mismo precio NO cubre lo pedido', () => {
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('AZUL', 2)])]);
    expect(r.facturas[0].renglones[0].sinPedir).toBe(2);
    expect(r.facturas[0].checklist[0].nota).toMatch(/otro color/);
  });

  it('una factura que cubre dos pedidos y adelanta del posterior; refacturar es doble cobro', () => {
    const r = analizarFacturas([pA, pB], [
      factura('1', '2026-10-21', [ren('X1', 9)]),
      factura('2', '2026-10-25', [ren('X1', 4)]),
    ]);
    const f1 = r.facturas[0];
    expect(f1.renglones[0].asignaciones).toEqual([{ pedidoId: 'A', cantidad: 5, adelanto: false }, { pedidoId: 'B', cantidad: 4, adelanto: true }]);
    expect(f1.motivos.join(' ')).toMatch(/ADELANTO/);
    const f2 = r.facturas[1];
    expect(f2.renglones[0].sinPedir).toBe(4);
    expect(f2.renglones[0].posibleDobleCobro).toBe(true);
  });

  it('dos facturas del mismo día que se pasan de la nota: dice qué mirar, no acusa doble cobro sin más', () => {
    const r = analizarFacturas([pA, pB], [
      factura('1', '2026-10-21', [ren('X1', 9)]),
      factura('2', '2026-10-21', [ren('X1', 4)]),
    ]);
    const f2 = r.facturas[1];
    expect(f2.renglones[0].posibleDobleCobro).toBe(true);
    const m = f2.motivos.find((x) => x.startsWith('DOBLE COBRO:'))!;
    expect(m).toMatch(/también se facturó el mismo día en 0001-00000001 \(9\)/);
    expect(m).toMatch(/si llegó con los dos remitos, mandaron 4 u\. de más/);
    expect(m).not.toMatch(/como adelanto/);
  });

  it('precio contra la lista DEL PEDIDO asignado, en ambos sentidos', () => {
    const r = analizarFacturas([pA, pB], [factura('1', '2026-10-21', [ren('Y9', 1, 55000), ren('ROJO', 2, 100000, 45)])]);
    const [y9, rojo] = r.facturas[0].renglones;
    expect(y9.difPrecio[0].diferencia).toBe(3000);
    expect(rojo.difPrecio[0].diferencia).toBe(-10000);
  });

  it('iD (26-nov-2026): lo facturado más caro que la nota es una observación, no un reclamo', () => {
    const facts = [factura('1', '2026-10-05', [ren('X1', 5, 110000), ren('ROJO', 2)])];
    const otro = analizarFacturas([pA], facts).facturas[0];
    expect(otro.semaforo).toBe('reclamar');
    expect(otro.reclamo.neto).toBe(30000);
    const id = analizarFacturas([pA], facts, {}, undefined, undefined, { precioInforma: true }).facturas[0];
    expect(id.semaforo).toBe('observaciones');
    expect(id.precioInformativo).toBe(true);
    expect(id.reclamo.neto).toBe(0);
    expect(id.renglones[0].difPrecio[0].diferencia).toBe(30000);
    expect(id.motivos.join(' ')).toMatch(/PRECIO: 1 artículo\(s\) facturados más caros que en la nota de pedido: .*solo se informa a administración, no se reclama\./);
    expect(id.motivos.join(' ')).not.toMatch(/nota de crédito/);
    // Igual que la nota: nada cambia.
    expect(analizarFacturas([pA], [factura('2', '2026-10-05', [ren('X1', 5)])], {}, undefined, undefined, { precioInforma: true }).facturas[0].precioInformativo).toBe(false);
  });

  it('control aritmético detecta IVA y total mal', () => {
    const f = factura('1', '2026-10-05', [ren('X1', 5)]);
    f.iva += 10; f.total += 10;
    const r = analizarFacturas([pA], [f]);
    expect(r.facturas[0].aritmetica.errores.some((e) => /IVA/.test(e))).toBe(true);
  });

  it('formato argentino y mensaje de pagos', () => {
    expect(fmt(1234567.891)).toBe('$ 1.234.567,89');
    expect(numero('63,982.40')).toBe(63982.4);
    expect(numero('8.837.577,37')).toBe(8837577.37);
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 5), ren('ROJO', 2)])]);
    expect(mensajePagos(r.facturas[0])).toMatch(/Factura 0001-00000001 del 05\/10\/2026: total .*\nPedido A: 7 u\., entrega completa\.\n✅ Coincide con la nota de pedido: OK\./);
  });

  it('mensaje a administración: informa las diferencias, sin pedir reclamos, y primero lo que no se pidió', () => {
    // Más caro que en el pedido + un código que no está en ninguna nota.
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 5, 110000), ren('ZZ9', 1)])]);
    const m = mensajePagos(r.facturas[0]);
    expect(r.facturas[0].semaforo).toBe('reclamar');
    expect(m).toMatch(/⚠️ Diferencias con la nota de pedido:\nVino algo que no se pidió:\n- FACTURADO SIN PEDIR: ZZ9 \(1\)/);
    expect(m).not.toMatch(/RECLAMAR|nota de crédito|revisar|¿/i);
    expect(m).toMatch(/- ZZ9 no figura en ninguna nota de pedido\./);
    expect(m).toMatch(/Precio distinto al del pedido:\n- X1 X1: facturado a \$ 110\.000,00 con 40%; en el pedido, \$ 100\.000,00 con 40% \(5 u\.\): \$ 30\.000,00 neto de más\./);
    expect(m).toMatch(/Facturado de más por precio: \$ 30\.000,00 neto \+ IVA \$ 6\.300,00/);
    expect(m.indexOf('no se pidió')).toBeLessThan(m.indexOf('Precio distinto'));
  });

  it('lo que falta de la nota se cuenta con TODAS las facturas, no solo las de antes (16-dic-2026, nota 00002779)', () => {
    // La ropa llega primero; el calzado de la misma nota, con otra factura controlada después: ya no falta nada.
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('ROJO', 2)]), factura('2', '2026-10-06', [ren('X1', 5)])]);
    expect(r.facturas[0].pendientePedidos).toEqual([]);
    expect(mailPagos(r.facturas[0], 'ID').cuerpo).not.toContain('todavía falta entregar');
    expect(mailPagos(r.facturas[0], 'ID').asunto).toBe('Fac. OK ID - 0001-00000001');
    // Una nota que ya salió de pendientes en Trello no espera nada más.
    const cerrada = analizarFacturas([{ ...pA, cerradaDesde: '2026-10-10' }], [factura('1', '2026-10-05', [ren('ROJO', 2)])]);
    expect(cerrada.facturas[0].pendientePedidos).toEqual([]);
    // Sin otra factura, sigue diciendo lo que falta, sin el número de la columna Color.
    const parcial = analizarFacturas([{ ...pA, lineas: pA.lineas.map((l) => ({ ...l, descripcion: 'VELOCE · 1' })) }], [factura('1', '2026-10-05', [ren('ROJO', 2)])]);
    expect(mailPagos(parcial.facturas[0], 'ID').cuerpo).toMatch(/- X1 VELOCE: faltan 5 u\./);
  });

  it('mail a administración: lo interno (otra nota, faltante, adelanto) no va; con eso solo, es OK', () => {
    // X1: 9 u. toma 5 de A y adelanta 4 de B (OTRA NOTA / ADELANTO): para administración no es una diferencia.
    const r = analizarFacturas([pA, pB], [factura('1', '2026-10-21', [ren('X1', 9)])]);
    expect(r.facturas[0].motivos.some((x) => /^(OTRA NOTA|ADELANTO|FALTANTE)/.test(x))).toBe(true);
    const { asunto, cuerpo } = mailPagos(r.facturas[0], 'ID');
    // Lo que falta entregar de la nota (ROJO de A) sí va (14-dic-2026, gax): es entrega parcial.
    expect(asunto).toBe('Fac. OK ID - 0001-00000001 (entrega parcial)');
    expect(cuerpo).toMatch(/^Hola,\n\nFactura 0001-00000001 del 21\/10\/2026: total/);
    expect(cuerpo).toContain('✅ Lo facturado coincide con la nota de pedido.');
    expect(cuerpo).toMatch(/⏳ De la nota A todavía falta entregar 2 u\. en 1 artículo\(s\):\n- ROJO .*: faltan 2 u\./);
    expect(cuerpo).not.toMatch(/OTRA NOTA|ADELANTO|FALTANTE/);
    // Si llegó todo lo de la nota, sigue siendo «OK» a secas.
    const todo = analizarFacturas([pA], [factura('2', '2026-10-05', [ren('X1', 5), ren('ROJO', 2)])]);
    expect(mailPagos(todo.facturas[0], 'ID').asunto).toBe('Fac. OK ID - 0001-00000002');
    expect(mailPagos(todo.facturas[0], 'ID').cuerpo).toContain('✅ Coincide con la nota de pedido: OK.');
    expect(mailPagos(todo.facturas[0], 'ID').cuerpo).not.toContain('todavía falta entregar');
    const conDif = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('ZZ9', 1)])]);
    expect(mailPagos(conDif.facturas[0], 'Distrinando').asunto).toMatch(/^Fac\. Distrinando - 0001-00000001 \((con diferencias|control incompleto)\)$/);
    // El día que entró la mercadería (21-nov-2026, gax), debajo de la factura.
    expect(mailPagos(r.facturas[0], 'ID', '', (id) => id, '2026-10-23').cuerpo).toMatch(/: total .*\nLa mercadería entró el 23\/10\/2026\.\n/);
  });

  it('no llegó (14-dic-2026, Distrinando 0039-00283913): facturado y remitido pero sacado de la carga → lo informa, no dice OK', () => {
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 5), ren('ROJO', 2)])]).facturas[0];
    expect(r.semaforo).toBe('ok');
    expect(conNoLlego(r, [])).toBe(r);
    expect(conNoLlego(r, ['OTRO'])).toBe(r);
    const n = conNoLlego(r, ['ROJO']);
    expect(n.semaforo).toBe('observaciones');
    expect(n.noLlegaron).toEqual([{ codigo: 'ROJO', descripcion: 'ROJO', cantidad: 2, neto: 120000 }]);
    expect(n.motivos[0]).toBe('NO LLEGÓ: ROJO ROJO: 2 u. facturadas que no llegaron: el depósito lo sacó de la carga ($ 120.000,00 neto).');
    const m = mensajePagos(n);
    expect(m).not.toContain('✅ Coincide');
    expect(m).toContain('- NO LLEGÓ: ROJO ROJO: 2 u.');
    expect(mailPagos(n, 'Distrinando').asunto).toBe('Fac. Distrinando - 0001-00000001 (con diferencias)');
  });

  it('llegó una parte (14-dic-2026, gax: «cuando uno pone las cantidades ahí escriba»): se cargó menos que el remito → lo informa', () => {
    const r = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 5), ren('ROJO', 2)])]).facturas[0];
    const n = conNoLlego(r, [], [{ codigo: 'ROJO', faltan: { talles: [{ talle: 'XL', cantidad: 1 }], unidades: 1 } }]);
    expect(n.semaforo).toBe('observaciones');
    expect(n.noLlegaron).toEqual([{ codigo: 'ROJO', descripcion: 'ROJO', cantidad: 1, neto: 60000, talles: 'XL ×1' }]);
    expect(n.motivos[0]).toBe('NO LLEGÓ: ROJO ROJO: 1 u. no llegaron (XL ×1): el depósito cargó menos de lo que dice el remito ($ 60.000,00 neto).');
    expect(mensajePagos(n)).toContain('- NO LLEGÓ: ROJO ROJO: 1 u.');
    // Packs de iD: la factura cuenta packs (2 de 6 = 12 u.), la carga unidades.
    const p = conNoLlego(r, [], [{ codigo: 'ROJO', faltan: { talles: [{ talle: '1', cantidad: 3 }], unidades: 3, pack: 6 } }]);
    expect(p.noLlegaron?.[0].neto).toBe(30000);
    // Sacado de la carga manda sobre la parte; lo ya informado no se repite.
    expect(conNoLlego(r, ['ROJO'], [{ codigo: 'ROJO', faltan: { talles: [{ talle: 'XL', cantidad: 1 }], unidades: 1 } }]).noLlegaron?.[0].cantidad).toBe(2);
    expect(conNoLlego(n, [], [{ codigo: 'ROJO', faltan: { talles: [{ talle: 'XL', cantidad: 1 }], unidades: 1 } }])).toBe(n);
    expect(conNoLlego(r, [], [{ codigo: 'ROJO', faltan: { talles: [], unidades: 0 } }])).toBe(r);
  });

  it('nota faltante (24-nov-2026, factura 0016-00006439): casi nada sale de las notas → avisa que falta la nota, no nombra la nota como «el pedido»', () => {
    // Una nota con dos artículos de la factura; los otros cuatro no están en ninguna nota.
    const nota: Pedido = { id: 'N', nombre: 'N', nroProveedor: '00002654', fecha: '2026-11-18', lineas: [linea('X1', '40', 1), linea('Y9', '38', 2)] };
    const f = factura('1', '2026-11-19', [ren('X1', 1), ren('P1', 7), ren('P2', 4), ren('P3', 2), ren('P4', 2), ren('Y9', 2)]);
    const r = analizarFacturas([nota], [f]).facturas[0];
    expect(r.notaFaltante).toBe(true);
    expect(r.unidadesSinNota).toBe(15);
    expect(r.motivos[0]).toMatch(/^NOTA FALTANTE: 15 de 18 u\. \(4 de 6 artículos\) no salen de ninguna nota de pedido cargada/);
    const m = mensajePagos(r, '', (id) => (id === 'N' ? 'N° 00002654' : id));
    expect(m).toContain('18 u.: 15 u. no están en ninguna nota de pedido cargada; solo 3 u. salen de N° 00002654.');
    expect(m).not.toMatch(/Pedido N° 00002654: 18 u\./);
    expect(m).toContain('⚠️ No encontramos la nota de pedido de esta factura');
    expect(m).not.toContain('NOTA FALTANTE');
    expect(m).toMatch(/FACTURADO SIN PEDIR: P1 \(7\)/);
    expect(mailPagos(r, 'ID').asunto).toBe('Fac. ID - 0001-00000001 (sin nota de pedido)');
    // Uno o dos renglones de más siguen siendo «facturado sin pedir», no una nota faltante.
    const pocos = analizarFacturas([pA], [factura('1', '2026-10-05', [ren('X1', 5), ren('ZZ9', 1), ren('ZZ8', 9)])]).facturas[0];
    expect(pocos.notaFaltante).toBe(false);
    expect(mailPagos(pocos, 'ID').asunto).toMatch(/\(con diferencias\)$/);
  });

  it('pedido Excel: packs pasan a pares con precio por par', () => {
    const filas = [
      ['SKU', 'Modelo color', 'Descripción del artículo', 'UDM', 'Mayorista', 'Descuento', 'Mayorista con descuento', 'Pedido'],
      ['RBK1-10', 'RBK1', 'NANO - 43', 'Pares', 63982.4, 40, 1, 2],
      ['RBK2---M12 4/7.5 (1)', 'RBK2', 'NANO COURT - M12', 'Pack de 12 Unidades', 991729.14, 40, 1, 3],
      ['RBK3-10', 'RBK3', 'NANO - 44', 'Pares', 63982.4, 40, 1, null],
    ];
    const { pedido } = leerPedidoExcel(filas, 'p', 'pedido', '2026-11-05');
    expect(pedido.lineas).toHaveLength(2);
    expect(pedido.lineas[0].talle).toBe('43');
    expect(pedido.lineas[1].cantidad).toBe(36);
    expect(pedido.lineas[1].precioLista).toBeCloseTo(82644.095, 3);
  });

  it('pedido Excel con «Mayorista Unitario» (lista Reebok del 04-12, 12-dic-2026): usa esa columna, no «+ PP»', () => {
    const filas = [
      [null, null, null, '2026 - DICIEMBRE', null, 'DISPONIBLE', 'TOTAL PARES', null, null, null, 'Pedido'],
      ['Imagen', 'SKU', 'Modelo Color', 'Descripción del artículo', 'UDM', 'DISPONIBLE', 'TOTAL PARES', 'Mayorista unit. + PP', 'Mayorista Unitario', 'Público', 'Pedido', 'Valorizado', 'Descuento', 'Mayorista con descuento'],
      [null, 'RBK1100033511-11', 'RBK1100033511', 'IE6693 - NANO X3 - COLD GREY 2/FTWR WHITE UK 10', 'Pares', 53, 53, 70000, 63982.4, 119999, 12, 537452.16, 30, 44787.68],
    ];
    const r = leerPedidoAuto(filas, 'p', 'pedido', '2026-12-04');
    expect(r.proveedor).toBe('distrinando');
    expect(r.pedido.lineas).toHaveLength(1);
    expect(r.pedido.lineas[0]).toMatchObject({ codigo: 'RBK1100033511', cantidad: 12, precioLista: 63982.4, descuento: 30 });
  });
});

describe('pedido de iD (talles en columnas)', () => {
  it('lee código, talles por nombre de columna, precio y bonificación', () => {
    const filas = [
      ['Pedido N° 00002538'],
      [],
      ['Código', 'Descripción', 'Color', '075', '080', '035', 'S', 'Total', 'Precio unit.', 'Bonif. %'],
      ['A15621C', 'CHUCK 70', 'NEGRO', 2, '', 1, '', 3, 53422.46, 10],
      ['10025', 'TEE', 'BLANCO', '', '', '', 4, 4, 20000, 10],
      ['A1', 'X', 'Y', '', '', '', '', 0, 1000, 10],
    ];
    const r = leerPedidoAuto(filas, 'p', 'pedido', '2026-11-01');
    expect(r.proveedor).toBe('id');
    expect(r.nroProveedor).toBe('00002538');
    expect(r.pedido.lineas.map((l) => `${l.codigo} ${l.talle} ${l.cantidad}`)).toEqual(['A15621C 075 2', 'A15621C 035 1', '10025 S 4']);
    expect(r.pedido.lineas[0].descuento).toBe(10);
    expect(r.avisos).toEqual([]);
  });

  it('avisa si los talles no suman el total', () => {
    const filas = [['Código', 'Color', '075', 'Total', 'Precio unit.'], ['A1', 'N', 2, 5, 100]];
    expect(leerPedidoId(filas, 'p', 'pedido', '2026-11-01').avisos.join(' ')).toMatch(/suman 2/);
  });
});

describe('semáforo, estado de pedidos y recepción', () => {
  it('semáforo, pedidos completos y diferencias del depósito', () => {
    const ped = { id: 'P1', nombre: 'P1', fecha: '2026-10-01', lineas: [
      { sku: 'A-40', codigo: 'A', descripcion: 'a', talle: '40', unidadesPorUdm: 1, precioLista: 100, descuento: 10, cantidad: 2 },
      { sku: 'A-41', codigo: 'A', descripcion: 'a', talle: '41', unidadesPorUdm: 1, precioLista: 100, descuento: 10, cantidad: 1 },
    ] };
    const fac = { id: 'F1', numero: '1', fecha: '2026-10-05', renglones: [{ codigo: 'A', descripcion: 'a', precioUnitario: 100, bonificacion: 10, cantidad: 3, total: 270 }],
      subtotal: 270, iva: 56.7, percepcionCaba: 13.5, percepcionBsAs: 16.2, total: 356.4 };
    const r = analizarFacturas([ped], [fac]);
    expect(r.facturas[0].semaforo).toBe('ok');
    expect(r.facturas[0].pedidosCompletos).toBe(true);
    expect(mensajePagos(r.facturas[0], 'contado 7% desc')).toMatch(/total \$ 356,40, sin vencimiento\.\nPedido P1: 3 u\., entrega completa\.\n✅ Coincide con la nota de pedido: OK\.\nRecordar: contado 7% desc\./);
    expect(resumenPedidos([ped], r)[0].estado).toBe('completo');
    const rec = compararRecepcion(r.facturas[0].checklist, { recibido: { 'A|40': 2, 'A|41': 0 }, extras: [{ codigo: 'B', talle: '41', cantidad: 1 }] });
    expect(rec.ok).toBe(false);
    expect(rec.filas.filter((f) => f.diferencia).map((f) => `${f.codigo} ${f.talle} ${f.diferencia}`)).toEqual(['A 41 -1', 'B 41 1']);
  });

  it('código que no está en ningún pedido sugiere cargar pedido y va a reclamar', () => {
    const fac = { id: 'F1', numero: '1', fecha: '2026-10-05', renglones: [{ codigo: 'Z', descripcion: 'z', precioUnitario: 100, bonificacion: 0, cantidad: 1, total: 100 }],
      subtotal: 100, iva: 21, percepcionCaba: 0, percepcionBsAs: 0, total: 121 };
    const r = analizarFacturas([], [fac]);
    expect(r.facturas[0].semaforo).toBe('reclamar');
    expect(r.facturas[0].motivos.join(' ')).toMatch(/falta cargar un pedido/);
  });
});

describe('factura PDF de iD (FA 0011)', () => {
  // Misma disposición que la factura real: filas por altura, columnas por x. Datos de ejemplo.
  const fila = (y: number, celdas: [number, string][]) => celdas.map(([x, str]) => ({ str, transform: [1, 0, 0, 1, x, y] }));
  const items = [
    ...fila(800, [[279, 'A'], [447, 'Factura de Venta A']]),
    ...fila(790, [[249, 'Código Nº 01'], [451, '0011-00000001']]),
    ...fila(780, [[418, 'Fecha:'], [469, '05-11-26']]),
    ...fila(770, [[84, 'Inscripto'], [299, '30000000000'], [514, '30 DIAS']]),
    ...fila(700, [[38, 'Código'], [134, 'Descripción'], [362, 'Cantidad'], [452, 'Precio'], [537, 'Importe']]),
    ...fila(690, [[36, 'A1C'.padEnd(7, '0')], [129, 'CHUCK TAYLOR'], [394, '5'], [449, '63.903,74'], [507, '10%'], [533, '287.566,83']]),
    ...fila(680, [[35, 'A12975C'], [129, 'LIFT DOUBLE STACK'], [390, '17'], [449, '82.834,22'], [507, '10%'], [530, '1.267.363,5']]),
    ...fila(300, [[504, '$'], [519, '1.554.930,40']]),
    ...fila(290, [[33, 'Despachos:'], [101, '1'], [214, 'Comprobante Ref:'], [287, '00000002']]),
    ...fila(280, [[406, 'I.V.A Inscripto'], [505, '$'], [525, '326.535,38']]),
    ...fila(270, [[33, 'Cantidad total:'], [116, '22']]),
    ...fila(260, [[405, 'Perc. IIBB CABA'], [504, '$'], [532, '77.746,52']]),
    ...fila(250, [[400, 'Perc. IIBB BS.AS.'], [504, '$'], [533, '93.295,82']]),
    ...fila(240, [[504, '$']]),
    ...fila(230, [[505, '$'], [523, '2.052.508,12']]),
  ];

  it('lee renglones, totales, vencimiento y corrige importes cortados', () => {
    const { factura, avisos } = leerFacturaId([items], 'f');
    expect(avisos).toEqual([]);
    expect(factura.numero).toBe('0011-00000001');
    expect(factura.fecha).toBe('2026-11-05');
    expect(factura.vencimiento).toBe('2026-12-05');
    expect(factura.remito).toBe('00000002');
    expect(factura.renglones.map((r) => `${r.codigo} ${r.cantidad} ${r.precioUnitario} ${r.bonificacion} ${r.total}`))
      .toEqual(['A1C0000 5 63903.74 10 287566.83', 'A12975C 17 82834.22 10 1267363.57']);
    expect([factura.subtotal, factura.iva, factura.percepcionCaba, factura.percepcionBsAs, factura.total])
      .toEqual([1554930.4, 326535.38, 77746.52, 93295.82, 2052508.12]);
    const r = analizarFacturas([], [factura]);
    expect(r.facturas[0].aritmetica.errores).toEqual([]);
  });

  it('lista nueva sobre pedido viejo: avisa el aumento contra el precio del pedido', () => {
    const { factura } = leerFacturaId([items], 'f');
    const filas = [
      ['Pedido N° 00002538'],
      ['Imagen', 'Código', 'Descripción', 'Color', '055', '060', 'Total', 'Precio unit.', 'Subtotal', 'Bonif. %'],
      [null, 'A1C0000', 'CHUCK', '1', 2, 3, 5, 63903.74, 0, 10],
      [null, 'A12975C', 'LIFT', '1', 10, 7, 17, 80000, 0, 10],
      [null, null, 'TOTAL', null, 12, 10, 22],
    ];
    const { pedido } = leerPedidoAuto(filas, 'P', 'pedido', '2026-10-01');
    const r = analizarFacturas([pedido], [factura]);
    const f = r.facturas[0];
    expect(f.semaforo).toBe('reclamar');
    expect(f.renglones[1].difPrecio[0].diferencia).toBe(43363.57);
    expect(f.pedidosCompletos).toBe(true);
    expect(f.checklist[0].talles).toEqual([{ talle: '055', cantidad: 2 }, { talle: '060', cantidad: 3 }]);
  });
});

// ---------------------------------------------------------------------------
// 11-nov-2026: método de gax, remito y carga obligatoria de las tres partes.
// ---------------------------------------------------------------------------
describe('método de gax: otra nota, faltantes, precio y tolerancias', () => {
  const remitoDe = (f: Factura) => ({ numero: '', fecha: '', renglones: f.renglones.map((r) => ({ codigo: r.codigo, cantidad: r.cantidad, talles: [] })) });

  it('la fecha de la nota de iD sale de la fila 1', () => {
    const filas = [
      [null, 'Pedido N° 00002576', '2059 — ELEVE SAS', '27/10/2026'],
      ['Código', 'Color', '075', 'Total', 'Precio unit.'], ['A1', 'N', 2, 2, 100],
    ];
    const r = leerPedidoAuto(filas, 'p', 'pedido', '2026-11-11');
    expect(r.fechaArchivo).toBe('2026-10-27');
    expect(r.pedido.fecha).toBe('2026-10-27');
    expect(leerPedidoId([['Pedido N° 0001'], ['Código', '075', 'Total', 'Precio unit.'], ['A1', 1, 1, 100]], 'p', 'x', '2026-11-11').pedido.fecha).toBe('2026-11-11');
  });
  it('pedido iD: lee las columnas de talle de un dígito (medias talle 1 y 2)', () => {
    const r = leerPedidoId([['Pedido N° 00002616'], ['Código', 'Descripción', '1', '2', 'S', 'Total', 'Precio unit.'], ['LAN0122018P', 'TRIPACK X 6', 1, '', '', 1, 100], ['LTN1', 'TEE', '', '', 2, 2, 50]], 'p', 'x', '2026-11-11');
    expect(r.pedido.lineas.map((l) => [l.sku, l.cantidad])).toEqual([['LAN0122018P-1', 1], ['LTN1-S', 2]]);
  });

  it('renglón de una nota anterior = OTRA NOTA (observaciones); menos que lo pedido = FALTA DEL PEDIDO (solo informa)', () => {
    const p471: Pedido = { id: '471', nroProveedor: '471', nombre: 'n', fecha: '2026-10-09', lineas: [linea('LFO0225061', '040', 2)] };
    // CASO 4 de gax: LFO0225061 no está en el 497 → se busca en las otras notas y está en el 471.
    const p497: Pedido = { id: '497', nroProveedor: '497', nombre: 'n', fecha: '2026-10-30', lineas: [linea('LFO0125084', '040', 9)] };
    const f = factura('1', '2026-11-05', [ren('LFO0225061', 2), ren('LFO0125084', 6)]);
    const r = analizarFacturas([p471, p497], [f], {}, { 1: remitoDe(f) }).facturas[0];
    expect(r.pedidoPrincipal).toBe('497');
    expect(r.renglones[0].otraNota).toEqual(['471']);
    expect(r.renglones[1].faltante).toBe(3);
    expect(r.renglones[1].pedidoCantidad).toBe(9);
    expect(r.motivos.join(' ')).toMatch(/OTRA NOTA: LFO0225061 \(2\) corresponde al pedido N° 471 del 09\/10\/2026, no al N° 497/);
    expect(r.motivos.join(' ')).toMatch(/FALTA DEL PEDIDO: LFO0125084 \(pedido 9, facturado 6, quedan 3 por entregar\)/);
    expect(r.semaforo).toBe('observaciones');
    // 15-dic-2026, gax: lo que queda por entregar de la nota sola no es una observación de la entrega.
    const sola = analizarFacturas([p497], [factura('2', '2026-11-05', [ren('LFO0125084', 6)])], {}, { 2: remitoDe(factura('2', '2026-11-05', [ren('LFO0125084', 6)])) }).facturas[0];
    expect(sola.semaforo).toBe('ok');
    expect(sola.motivos.join(' ')).toMatch(/FALTA DEL PEDIDO: LFO0125084/);
    expect(r.pendientePedidos.map((x) => `${x.pedidoId} ${x.codigo} ${x.pendiente}`).sort()).toEqual(['497 LFO0125084 3']);
  });

  it('precio mayor: reclamo con IVA 21% y percepciones 11% (×1,32), nota de crédito por el neto', () => {
    const ped: Pedido = { id: 'P', nombre: 'P', fecha: '2026-10-27', lineas: [linea('571818C', '050', 9, 69251.34, 10)] };
    const f = factura('1', '2026-11-04', [ren('571818C', 8, 74598.93, 10)]);
    const r = analizarFacturas([ped], [f], {}, { 1: remitoDe(f) }).facturas[0];
    expect(r.semaforo).toBe('reclamar');
    expect(r.totalDifPrecio).toBe(38502.65);
    expect(r.reclamo).toEqual({ neto: 38502.65, iva: 8085.56, percepciones: 4235.29, total: 50823.5 });
    expect(conImpuestos(94812.8, f).total).toBe(125152.9); // caso real 2576: neto $94.812,80 → $125.152,90
    expect(reporteReclamo(r, () => 'N° 2576')).toMatch(/en el pedido N° 2576[\s\S]*nota de crédito por \$ 38\.502,65 neto/);
  });

  it('precio más barato o diferencia de 2 centavos: no es reclamo', () => {
    const ped: Pedido = { id: 'P', nombre: 'P', fecha: '2026-10-27', lineas: [linea('A', '40', 1, 1000, 10), linea('B', '40', 1, 1000, 10)] };
    const f = factura('1', '2026-11-04', [ren('A', 1, 1000.02, 10), ren('B', 1, 900, 10)]);
    const r = analizarFacturas([ped], [f], {}, { 1: remitoDe(f) }).facturas[0];
    expect(r.renglones[0].difPrecio).toEqual([]);
    expect(r.renglones[1].difPrecio[0].diferencia).toBe(-90);
    expect(r.semaforo).toBe('observaciones');
    expect(r.reclamo.neto).toBe(0);
  });

  it('total con tolerancia de $1', () => {
    const f = factura('1', '2026-10-05', [ren('X1', 5)]);
    f.total += 0.8;
    expect(analizarFacturas([pA], [f]).facturas[0].aritmetica.errores).toEqual([]);
    f.total += 0.5;
    expect(analizarFacturas([pA], [f]).facturas[0].aritmetica.errores.join(' ')).toMatch(/Total/);
  });
});

describe('notas exactas de cada factura (11-nov-2026: «matchear exactas las que sí son»)', () => {
  const nota = (id: string, fecha: string, lineas: ReturnType<typeof linea>[]): Pedido => ({ id, nroProveedor: id, nombre: id, fecha, lineas });
  const cubiertas = (r: { pedidosCubiertos: string[] }) => [...r.pedidosCubiertos].sort();

  it('factura 0011-00139953: con muchas notas viejas en Trello usa solo la nota que la explica y la que tiene lo que falta', () => {
    // La nota del 1/11 tiene 7 de los 8 artículos; la del 9/9 («entra la indu») tiene 3, incluido el 8.º;
    // las tarjetas viejas que nunca se archivaron tienen sueltos los mismos artículos, con saldo.
    const real = nota('N1101', '2026-11-01', ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'].map((cod) => linea(cod, 'M', 4)));
    const indu = nota('N0909', '2026-09-09', [linea('C6', 'M', 2), linea('C7', 'M', 2), linea('C8', 'L', 9)]);
    const n1005 = nota('N1005', '2026-10-05', [linea('C8', 'L', 9), linea('C1', 'S', 3)]);
    const viejas = [
      nota('N0716', '2026-07-16', [linea('C1', 'S', 5), linea('C2', 'S', 5)]),
      nota('N0812', '2026-08-12', [linea('C3', 'S', 5)]),
      nota('N0904', '2026-09-04', [linea('C4', 'S', 5), linea('C5', 'S', 5)]),
      nota('N0907', '2026-09-07', [linea('C8', 'S', 9)]),
    ];
    const f = factura('1', '2026-11-06', [...['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'].map((cod) => ren(cod, 4)), ren('C8', 9)]);
    const r = analizarFacturas([...viejas, indu, n1005, real], [f]).facturas[0];
    expect(r.pedidoPrincipal).toBe('N1101');
    expect(cubiertas(r)).toEqual(['N0909', 'N1101']);
    expect(r.renglones.every((x) => x.sinPedir === 0)).toBe(true);
    expect(r.renglones[7].otraNota).toEqual(['N0909']);
    expect(r.renglones.slice(0, 7).every((x) => x.asignaciones.length === 1 && x.asignaciones[0].pedidoId === 'N1101')).toBe(true);
    // Elegida a mano: se usa primero; lo demás sigue por la nota que más artículos tiene.
    const m = analizarFacturas([...viejas, indu, n1005, real], [f], { 1: ['N0907'] }).facturas[0];
    expect(m.pedidoPrincipal).toBe('N0907');
    expect(cubiertas(m)).toEqual(['N0907', 'N1101']);
  });

  it('el código que está en la nota principal se descuenta de ella, aunque una nota más vieja también lo tenga', () => {
    const p471 = nota('471', '2026-10-09', [linea('LFO0225061', '040', 2)]);
    const p497 = nota('497', '2026-10-30', [linea('LFO0125084', '040', 9), linea('LFO0225061', '041', 2)]);
    const res = analizarFacturas([p471, p497], [factura('1', '2026-11-05', [ren('LFO0225061', 2), ren('LFO0125084', 6)])]);
    const r = res.facturas[0];
    expect(r.pedidoPrincipal).toBe('497');
    expect(cubiertas(r)).toEqual(['497']);
    expect(r.renglones[0].otraNota).toEqual([]);
    expect(res.pendientes.find((x) => x.pedidoId === '471')!.pendiente).toBe(2);
  });

  it('lo que la nota principal no alcanza sale de otra nota anterior a la factura (la más vieja), nunca de una posterior', () => {
    const real = nota('REAL', '2026-11-01', [linea('X', '40', 2), linea('Y', '40', 1)]);
    const vieja = nota('VIEJA', '2026-07-16', [linea('X', '41', 1)]);
    const cercana = nota('CERCANA', '2026-10-20', [linea('X', '42', 1)]);
    const posterior = nota('POSTERIOR', '2026-11-20', [linea('X', '43', 5), linea('Y', '43', 5)]);
    const r = analizarFacturas([posterior, cercana, real, vieja], [factura('1', '2026-11-06', [ren('X', 3), ren('Y', 1)])]).facturas[0];
    expect(r.pedidoPrincipal).toBe('REAL');
    expect(r.renglones[0].asignaciones).toEqual([{ pedidoId: 'REAL', cantidad: 2, adelanto: false }, { pedidoId: 'VIEJA', cantidad: 1, adelanto: false }]);
    expect(r.renglones[0].otraNota).toEqual(['VIEJA']);
    // Una nota posterior a la factura se usa solo si ninguna anterior tiene saldo.
    const sola = analizarFacturas([vieja, posterior], [factura('1', '2026-11-06', [ren('X', 2)])]).facturas[0];
    expect(sola.renglones[0].asignaciones.map((a) => a.pedidoId)).toEqual(['VIEJA', 'POSTERIOR']);
  });

  it('una nota nueva (posterior a la factura) no se queda con una factura ya controlada', () => {
    const r = nota('R', '2026-11-01', [linea('A', 'M', 4), linea('B', 'M', 4)]);
    const o = nota('O', '2026-10-01', [linea('C', 'M', 1)]);
    const n = nota('N', '2026-11-20', [linea('A', 'M', 6), linea('B', 'M', 6), linea('C', 'M', 6)]);
    const f1 = factura('1', '2026-11-06', [ren('A', 4), ren('B', 4), ren('C', 1)]);
    const res = analizarFacturas([r, o, n], [f1, factura('2', '2026-11-25', [ren('A', 6), ren('B', 6), ren('C', 6)])]);
    expect(res.facturas[0].pedidoPrincipal).toBe('R');
    expect(cubiertas(res.facturas[0])).toEqual(['O', 'R']);
    expect(cubiertas(res.facturas[1])).toEqual(['N']);
    expect(res.facturas[1].motivos.join(' ')).not.toMatch(/OTRA NOTA/);
  });

  it('un resto de 1 unidad por artículo en una nota vieja no le gana a la nota que trae los artículos completos', () => {
    const cods = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'];
    const resto = nota('RESTO', '2026-07-16', [...cods, 'C8'].map((cod) => linea(cod, 'S', 1)));
    const indu = nota('INDU', '2026-09-09', [linea('C8', 'L', 9)]);
    const real = nota('REAL', '2026-11-01', cods.map((cod) => linea(cod, 'M', 4)));
    const r = analizarFacturas([resto, indu, real], [factura('1', '2026-11-06', [...cods.map((cod) => ren(cod, 4)), ren('C8', 9)])]).facturas[0];
    expect(r.pedidoPrincipal).toBe('REAL');
    expect(cubiertas(r)).toEqual(['INDU', 'REAL']);
    expect(r.renglones.some((x) => x.asignaciones.some((a) => a.adelanto))).toBe(false);
  });

  it('dos notas iguales seguidas: va a la del mismo precio que la factura (y si no, a la más vieja)', () => {
    const n1 = nota('N1', '2026-10-01', [linea('A', 'M', 2, 100000), linea('B', 'M', 2, 100000)]);
    const n2 = nota('N2', '2026-10-05', [linea('A', 'M', 2, 110000), linea('B', 'M', 2, 110000)]);
    const res = analizarFacturas([n1, n2], [
      factura('1', '2026-10-07', [ren('A', 2, 110000), ren('B', 2, 110000)]),
      factura('2', '2026-10-09', [ren('A', 2, 100000), ren('B', 2, 100000)]),
    ]);
    expect(res.facturas.map((f) => f.pedidosCubiertos)).toEqual([['N2'], ['N1']]);
    expect(res.facturas.every((f) => f.renglones.every((x) => x.difPrecio.length === 0))).toBe(true);
    const igual = analizarFacturas([n2, n1], [factura('1', '2026-10-07', [ren('A', 2, 90000), ren('B', 2, 90000)])]).facturas[0];
    expect(igual.pedidoPrincipal).toBe('N1');
  });
});

describe('tres partes obligatorias y remito', () => {
  const ped: Pedido = { id: 'P', nombre: 'P', nroProveedor: '2576', fecha: '2026-10-27', lineas: [
    linea('571818C', '050', 1), linea('571818C', '060', 2), linea('571818C', '075', 3),
    linea('A12744C', '100', 2), linea('A12744C', '110', 2),
  ] };
  const f = factura('1', '2026-11-04', [ren('571818C', 6), ren('A12744C', 4)]);
  f.remito = '00125246';
  const rem = (texto: string) => ({ ...leerTextoRemito(texto).remito, origen: 'manual' as const });

  it('sin remito o sin ninguna nota: incompleta, no se paga', () => {
    const sinRemito = analizarFacturas([ped], [f], {}, {}).facturas[0];
    expect(sinRemito.semaforo).toBe('incompleta');
    expect(sinRemito.faltaRemito).toBe(true);
    expect(mensajePagos(sinRemito)).toMatch(/⏳ Control incompleto: falta el remito o la nota de pedido\./);
    const sinNota = analizarFacturas([], [f], {}, { 1: rem('571818C 6\nA12744C 4') }).facturas[0];
    expect(sinNota.semaforo).toBe('incompleta');
    expect(sinNota.faltaNota).toBe(true);
    expect(sinNota.motivos.join(' ')).toMatch(/falta la nota de pedido/);
    expect(sinNota.motivos.join(' ')).not.toMatch(/SIN PEDIR/);
    // Sin pasar remitos (compatibilidad): no se exige.
    expect(analizarFacturas([ped], [f]).facturas[0].semaforo).toBe('ok');
  });

  it('remito que coincide: OK, y el checklist del depósito usa sus talles', () => {
    const r = analizarFacturas([ped], [f], {}, { 1: rem('Remito 0016-00125246\n571818C 5.0/1 6.0/2 7.5/3\nA12744C 10.0/2 11.0/2') }).facturas[0];
    expect(r.semaforo).toBe('ok');
    expect(r.renglones.map((x) => x.remito)).toEqual([6, 4]);
    expect(r.checklist[0].talles).toEqual([{ talle: '5.0', cantidad: 1 }, { talle: '6.0', cantidad: 2 }, { talle: '7.5', cantidad: 3 }]);
  });

  it('la O y el 0 cuentan igual entre factura, nota y remito (factura 0011-00139953: CTN0225003O / CTN02250030)', () => {
    const pedO: Pedido = { id: 'P2', nombre: 'P2', fecha: '2026-11-01', lineas: [linea('CTN02250030', 'S', 2), linea('CTN02250030', 'M', 2), linea('CTO0226101', 'L', 1)] };
    const fO = factura('9', '2026-11-06', [ren('CTN0225003O', 4), ren('CTO0226101', 1)]);
    fO.remito = '00125274';
    const r = analizarFacturas([pedO], [fO], {}, { 9: rem('Remito 0013-00125274\nCTN02250030 4\nCT00226101 1') }).facturas[0];
    expect(r.renglones.map((x) => [x.codigo, x.sinPedir, x.remito])).toEqual([['CTN0225003O', 0, 4], ['CTO0226101', 0, 1]]);
    expect(r.difRemito).toEqual([]);
    expect(r.semaforo).toBe('ok');
  });

  it('remito con menos que la factura es reclamo; con más, observación; otro número, observación', () => {
    const menos = analizarFacturas([ped], [f], {}, { 1: rem('571818C 5.0/1 6.0/2 7.5/2\nA12744C 4') }).facturas[0];
    expect(menos.semaforo).toBe('reclamar');
    expect(menos.difRemito).toEqual([{ codigo: '571818C', factura: 6, remito: 5 }]);
    expect(reporteReclamo(menos)).toMatch(/571818C: facturaron 6 y el remito trae 5/);
    const mas = analizarFacturas([ped], [f], {}, { 1: rem('Remito 0016-00999999\n571818C 6\nA12744C 4\nZZZ999 1') }).facturas[0];
    expect(mas.semaforo).toBe('observaciones');
    expect(mas.motivos.join(' ')).toMatch(/llegó más de lo facturado: ZZZ999/);
    expect(mas.motivos.join(' ')).toMatch(/remito cargado es el 0016-00999999 y la factura dice 00125246/);
  });

  it('talle que no se pidió: observación', () => {
    const r = analizarFacturas([ped], [f], {}, { 1: rem('571818C 5.0/1 6.0/2 7.5/3\nA12744C 10.0/3 11.0/1') }).facturas[0];
    expect(r.tallesNoPedidos).toEqual([{ codigo: 'A12744C', talle: '10.0', llegaron: 3, pedidos: 2 }]);
    expect(r.semaforo).toBe('observaciones');
  });

  it('Le Coq: talle con la cantidad pegada por la foto («39/1») no es un talle que no se pidió (9-dic-2026, factura 0016-00006545)', () => {
    const nota: Pedido = { id: 'LC', nombre: '[Le Coq Sportif] ID Argentina, Pedido: 00002680', fecha: '2026-11-20',
      lineas: [linea('2210739', '039', 1), linea('2210739', '044', 2), linea('LFO0125174', '042', 7)] };
    const fac = factura('9', '2026-12-04', [ren('2210739', 3), ren('LFO0125174', 7)]);
    const foto = { numero: '0018-00008543', fecha: '2026-12-04', origen: 'foto' as const, renglones: [
      { codigo: '2210739', cantidad: 3, talles: [{ talle: '39/1', cantidad: 1 }, { talle: '44/2', cantidad: 2 }] },
      { codigo: 'LFO0125174', cantidad: 7, talles: [{ talle: '42/7', cantidad: 7 }] },
    ] };
    const r = analizarFacturas([nota], [fac], {}, { 9: foto }).facturas[0];
    expect(r.tallesNoPedidos).toEqual([]);
    expect(r.motivos.join(' ')).not.toMatch(/TALLES/);
    expect(r.checklist.find((c) => c.codigo === '2210739')?.talles?.map((t) => t.talle).sort()).toEqual(['39', '44']);
    // Converse no cambia: «7/1» sigue siendo lo que dice el remito.
    const conv: Pedido = { id: 'CV', nombre: '[Converse] ID Argentina, Pedido: 00002690', fecha: '2026-11-20', lineas: [linea('A10548C', '070', 1)] };
    const fc = factura('8', '2026-12-04', [ren('A10548C', 1)]);
    const rc = analizarFacturas([conv], [fc], {}, { 8: { numero: '1', fecha: '2026-12-04', origen: 'foto' as const,
      renglones: [{ codigo: 'A10548C', cantidad: 1, talles: [{ talle: '7/1', cantidad: 1 }] }] } }).facturas[0];
    expect(rc.tallesNoPedidos.map((t) => t.talle)).toEqual(['7/1']);
  });

  it('mismo talle escrito distinto (Converse US×10 y Le Coq)', () => {
    expect(mismoTalle('055', '5.5')).toBe(true);
    expect(mismoTalle('100', '10.0')).toBe(true);
    expect(mismoTalle('040', '40')).toBe(true);
    expect(mismoTalle('xl', 'XL')).toBe(true);
    expect(mismoTalle('055', '5')).toBe(false);
    expect(mismoTalle('S', 'M')).toBe(false);
  });

  it('remito en texto: talles, total sin talles, repetidos y errores', () => {
    const { remito, errores } = leerTextoRemito('Remito N° 0016-00125246\nFecha 04/11/2026\n571818C 5.0/1, 6.0 / 2\n571818C 5.0x1\nCAMP01 XLx2 2XL/1\nA10520C 3\nhola\nB123 7.5-2');
    expect(remito.numero).toBe('0016-00125246');
    expect(remito.fecha).toBe('2026-11-04');
    expect(remito.renglones).toEqual([
      { codigo: '571818C', cantidad: 4, talles: [{ talle: '5.0', cantidad: 2 }, { talle: '6.0', cantidad: 2 }] },
      { codigo: 'CAMP01', cantidad: 3, talles: [{ talle: 'XL', cantidad: 2 }, { talle: '2XL', cantidad: 1 }] },
      { codigo: 'A10520C', cantidad: 3, talles: [] },
      { codigo: 'B123', cantidad: 0, talles: [] },
    ]);
    expect(errores).toHaveLength(2);
    expect(textoRemito(remito).split('\n').slice(0, 3)).toEqual(['Remito 0016-00125246', 'Fecha 04/11/2026', '571818C 5.0/2 6.0/2']);
  });
});

describe('huellaPedido (notas de Trello borradas a mano, 11-nov-2026)', () => {
  it('la misma nota en otro orden da la misma huella; otra cantidad, otra huella', () => {
    const a = [{ sku: 'A13438C-055', cantidad: 4 }, { sku: 'CTO0325003-S', cantidad: 2 }];
    const b = [{ sku: 'CTO0325003-S', cantidad: 2 }, { sku: 'A13438C-055', cantidad: 4 }];
    expect(huellaPedido(a)).toBe(huellaPedido(b));
    expect(huellaPedido(a)).toMatch(/^[a-z0-9]{1,16}$/);
    expect(huellaPedido([{ sku: 'A13438C-055', cantidad: 5 }, { sku: 'CTO0325003-S', cantidad: 2 }])).not.toBe(huellaPedido(a));
  });
});

// ---------------------------------------------------------------------------
// Remito de Distrinando 0085-00206200 (12-nov-2026): hoja 2 con el código partido en dos
// columnas, talles en US y packs contados en packs. Antes daba «el remito trae 0».
describe('remito escrito como lo imprime Distrinando', () => {
  const lin = (codigo: string, us: string, ar: string, cantidad: number, porUdm = 1) =>
    ({ sku: `${codigo}-${us}`, codigo, descripcion: `NANOFLEX ${ar}`, talle: porUdm > 1 ? `Pack x${porUdm} (M12U 5/7,5 (3441))` : ar, unidadesPorUdm: porUdm, precioLista: 63982.4, descuento: 40, cantidad });
  const nota: Pedido = { id: 'D', nombre: 'DISTRINANDO', fecha: '2026-11-05', lineas: [
    lin('RBKLIP15-RBKGY2120', '8', 'AR 40', 3), lin('RBKLIP15-RBKGY2120', '8.5', 'AR 41', 5), lin('RBKLIP15-RBKGY2120', '9', 'AR 41.5', 5),
    lin('RBKLTH41-RBKHQ1099', '9.5', 'AR 42', 4), lin('RBKLTH41-RBKHQ1099', '10', 'AR 43', 2),
    lin('RBK1100225417', 'X', '', 24, 12),
    lin('RBK110S236046', '11', 'AR 44', 4),
  ] };
  const f = factura('9', '2026-11-10', [ren('RBKLIP15-RBKGY2120', 13, 63982.4), ren('RBKLTH41-RBKHQ1099', 4, 63982.4), { ...ren('RBK1100225417', 24, 63982.4), descripcion: '5/7,5 (3441) · NANO COURT - BLACK/GREY 5 - M12U 5/7,5 (3441)' }, ren('RBK110S236046', 4, 63982.4)]);
  const remito = { numero: '0085-00206200', fecha: '2026-11-10', renglones: [
    { codigo: 'RBK110S236046', cantidad: 4, talles: [{ talle: '11', cantidad: 4 }] },
    { codigo: 'RBKLIP15 RBKGY2120', cantidad: 13, talles: [{ talle: '8', cantidad: 3 }, { talle: '8.5', cantidad: 5 }, { talle: '9', cantidad: 5 }] },
    { codigo: 'RBKLTH41', cantidad: 4, talles: [{ talle: '9.5', cantidad: 4 }] },
    { codigo: 'RBK1100225417---M12U 5/7,5 (3441)', cantidad: 2, talles: [] },
  ] };

  it('cruza código partido, código con «---», packs y talles US', () => {
    const r = analizarFacturas([nota], [f], {}, { 9: remito }).facturas[0];
    expect(r.renglones.map((x) => [x.codigo, x.remito])).toEqual([['RBKLIP15-RBKGY2120', 13], ['RBKLTH41-RBKHQ1099', 4], ['RBK1100225417', 24], ['RBK110S236046', 4]]);
    expect(r.difRemito).toEqual([]);
    expect(r.tallesNoPedidos).toEqual([]);
    expect(r.remito!.renglones[1].talles.map((t) => t.talle)).toEqual(['AR 40', 'AR 41', 'AR 41.5']);
    expect(r.checklist.find((c) => c.codigo === 'RBKLTH41-RBKHQ1099')?.talles).toEqual([{ talle: 'AR 42', cantidad: 4 }]);
    expect(r.motivos.join(' ')).not.toMatch(/REMITO|TALLES/);
  });

  it('no adivina: un pack que no da justo, o un modelo que está en dos códigos, queda como está', () => {
    const otra = { ...remito, renglones: [{ codigo: 'RBK1100225417', cantidad: 3, talles: [] }] };
    expect(analizarFacturas([nota], [f], {}, { 9: otra }).facturas[0].renglones[2].remito).toBe(3);
    const dos = factura('8', '2026-11-10', [ren('RBKLIP15-RBKGY2120', 13), ren('RBKLIP15-RBKGY9999', 1)]);
    const r = analizarFacturas([nota], [dos], {}, { 8: { ...remito, renglones: [{ codigo: 'RBKLIP15', cantidad: 13, talles: [] }] } }).facturas[0];
    expect(r.renglones.map((x) => x.remito)).toEqual([0, 0]);
    expect(r.difRemito.map((d) => d.codigo)).toContain('RBKLIP15');
  });

  it('«AR 43» de la nota y «43» del remito son el mismo talle', () => {
    expect(mismoTalle('AR 43', '43')).toBe(true);
    expect(mismoTalle('AR 43.5', '43')).toBe(false);
  });
});

describe('marcas «-1» a mano en el remito: salieron para órdenes y no se cargan', () => {
  const nota: Pedido = { id: 'N', nombre: 'Nota iD', fecha: '2026-11-01', lineas: [
    linea('CTO0325003', 'L', 3), linea('CTO0325003', 'XL', 3), linea('D1533801', 'L', 3), linea('A10520C', '40', 2),
  ] };
  const f = factura('7', '2026-11-10', [ren('CTO0325003', 6), ren('D1533801', 3), ren('A10520C', 2)]);
  const { remito, errores } = leerTextoRemito('Remito 0013-00125274\nCTO0325003 L/3 XL/3-1\nD1533801 L/3 -1\nA10520C 2-1');

  it('el texto «XL/3-1» guarda lo impreso y lo que salió, y se vuelve a escribir igual', () => {
    expect(errores).toEqual([]);
    expect(remito.renglones[0]).toEqual({ codigo: 'CTO0325003', cantidad: 6, talles: [{ talle: 'L', cantidad: 3 }, { talle: 'XL', cantidad: 3, retirado: 1 }] });
    expect(remito.renglones[1].talles).toEqual([{ talle: 'L', cantidad: 3, retirado: 1 }]);
    expect(remito.renglones[2]).toMatchObject({ cantidad: 2, retirado: 1 });
    expect(textoRemito(remito)).toBe('Remito 0013-00125274\nCTO0325003 L/3 XL/3-1\nD1533801 L/3-1\nA10520C 2-1');
    expect(leerTextoRemito('A10520C 40/1-2').errores[0]).toMatch(/no pueden salir 2/);
  });

  it('remito contra factura usa lo impreso; el depósito carga lo impreso menos lo que salió', () => {
    const r = analizarFacturas([nota], [f], {}, { 7: remito }).facturas[0];
    expect(r.difRemito).toEqual([]);
    expect(r.motivos.join(' ')).not.toMatch(/REMITO/);
    expect(r.retirados).toEqual([
      { codigo: 'CTO0325003', talle: 'XL', cantidad: 1 }, { codigo: 'D1533801', talle: 'L', cantidad: 1 }, { codigo: 'A10520C', talle: '', cantidad: 1 },
    ]);
    const cto = r.checklist.find((c) => c.codigo === 'CTO0325003')!;
    expect(cto.talles).toEqual([{ talle: 'L', cantidad: 3 }, { talle: 'XL', cantidad: 2, retirado: 1 }]);
    expect(cto.retirado).toBe(1);
    expect(cto.nota).toMatch(/Salieron 1 para órdenes/);
    // Sin talle en el remito: no se sabe qué talle cargar, se cuenta el total (2 − 1).
    const a = r.checklist.find((c) => c.codigo === 'A10520C')!;
    expect(a.talles).toBeNull();
    const rec = { recibido: { 'CTO0325003|L': 3, 'CTO0325003|XL': 2, 'D1533801|L': 2, 'A10520C|40': 1 }, extras: [] };
    expect(compararRecepcion(r.checklist, rec).ok).toBe(true);
  });
});

describe('«VISUAL STOCK» de iD (18-dic-2026)', () => {
  const enc = ['FOTO', 'SKU', 'DESCRIPCION', 'GENDER', 'TOTAL', 'TOTAL DISPONIBLE', 'D.040', 'D.041', 'D.042', 'TOTAL RESERVADO', 'COMENTARIOS', 'PRECIO WSL', 'PRECIO RETAIL', 'ELEVE'];
  const filas = [
    ['LE COQ - VISUAL STOCK FTW'], [],
    [null, null, null, null, null, 'CURVA', '040', '041', '042'],
    [null, null, null, 'TOTAL', '#REF!', '#REF!', 3, 2, 1],
    enc,
    [null, 1234567, 'MODELO UNO', 'UNISEX', '#REF!', 300, 2, 1, null, '#REF!', null, 40000, 79900, 30000],
    [null, 'LFX0000001', 'MODELO DOS', 'WMN', '#REF!', 50, 1, 1, 1, '#REF!', 'cba', 50000, 99900, 37500],
    [null, 'LFX0000002', 'SIN PEDIDO', 'WMN', '#REF!', 10, null, null, null, '#REF!', null, 50000, 99900, 37500],
  ];
  it('lee los talles «D.xxx» como lo pedido, con la bonificación de ELEVE', () => {
    const r = leerPedidoAuto(filas, 'p', 'le coq', '2026-12-18');
    expect(r.proveedor).toBe('id');
    expect(r.pedido.lineas.map((l) => `${l.codigo}:${l.talle}:${l.cantidad}`)).toEqual(['1234567:040:2', '1234567:041:1', 'LFX0000001:040:1', 'LFX0000001:041:1', 'LFX0000001:042:1']);
    expect(r.pedido.lineas[0]).toMatchObject({ precioLista: 40000, descuento: 25, sku: '1234567-040' });
    expect(r.pedido.lineas.reduce((s, l) => s + l.cantidad, 0)).toBe(6);
    expect(r.avisos).toEqual([]);
  });
  it('accesorios: talles ocultos (stock) → lo pedido es TOTAL, talle TU', () => {
    const acc = [
      ['CONVERSE - VISUAL STOCK ACC'],
      ['FOTO', 'SKU', 'DESCRIPCION', 'CATEGORY', 'TOTAL', 'TOTAL DISPONIBLE', 'D.TU', 'D.1', 'TOTAL RESERVADO', '$WLS', '$RP', 'ELEVE'],
      [null, '10000001A01', 'BUCKET HAT', 'CAP', 3, null, 456, 0, 0, 20000, 39900, 14000],
      [null, '10000002A01', 'BACKPACK', 'BAG', 10, null, 59, 0, 0, 40000, 79900, 28000],
    ];
    const conOcultas = leerPedidoAuto(acc, 'p', 'acc', '2026-12-18', { verdes: new Set(), fecha: '2026-12-18', ocultas: new Set([6, 7]) });
    expect(conOcultas.pedido.lineas.map((l) => `${l.codigo}:${l.talle}:${l.cantidad}:${l.descuento}`)).toEqual(['10000001A01:TU:3:30', '10000002A01:TU:10:30']);
    // Sin saber qué está oculto (Excel grande bajado sin estilos): «TOTAL DISPONIBLE» vacío → igual.
    expect(leerPedidoAuto(acc, 'p', 'acc', '2026-12-18').pedido.lineas.map((l) => l.cantidad)).toEqual([3, 10]);
  });
  it('una columna de talle oculta no cuenta', () => {
    const r = leerPedidoAuto(filas, 'p', 'le coq', '2026-12-18', { verdes: new Set(), fecha: '2026-12-18', ocultas: new Set([8]) });
    expect(r.pedido.lineas.some((l) => l.talle === '042')).toBe(false);
  });
});
