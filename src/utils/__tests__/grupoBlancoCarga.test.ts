// Grupo Blanco / Timberland (16-dic-2026, gax): factura, remito y nota de crédito en foto, nota de pedido en Excel y
// carga en Shopify. Datos armados a mano con la forma de los papeles reales (los reales no van al repositorio).
// Shopify simulado: sin escrituras reales.
import { describe, it, expect, vi } from 'vitest';
import {
  colorDeDetalle, costoGrupoBlanco, curvaRenglon, facturaGrupoBlancoDeFoto, notaCreditoGrupoBlancoDeFoto, numeroGrupoBlanco,
  precioGrupoBlanco, remitoGrupoBlancoDeFoto, type ComprobanteGB, type RenglonGB,
} from '../grupoBlancoPapel';
import { analizarFacturas, aplicarNotasCredito, facturadoMasCaro, lineasNotaCredito, mensajePagos, type Factura } from '../controlFacturas';
import { esPedidoGrupoBlanco, leerPedidoAuto, leerPedidoGrupoBlanco, notaSinTallesGB } from '../lectoresFacturas';
import { planCargaGrupoBlanco, tipoGrupoBlanco, tituloGrupoBlanco, TABLA_TIMBERLAND_HOMBRE } from '../cargaGrupoBlanco';
import { ejecutarCargaFamily } from './fotosPrueba';
import type { AltaFamily, ReposicionFamily } from '../cargaFamily';
import type { EstadoCargaId, ProductoId } from '../cargaId';

const ren = (producto: string, codigo: string, curvas: number, precio: number, detalle: string, descripcion = 'EURO SPRINT'): RenglonGB => ({
  producto, codigo, descripcion, detalle, curvas, unidadesPorCurva: 6, precio, bonificacion: 20,
  importe: Math.round(curvas * 6 * precio * 0.8 * 100) / 100,
});
const comp = (tipo: ComprobanteGB['tipo'], renglones: RenglonGB[], extra: Partial<ComprobanteGB> = {}): ComprobanteGB => {
  const subtotal = Math.round(renglones.reduce((s, r) => s + r.importe, 0) * 100) / 100;
  const iva = Math.round(subtotal * 0.21 * 100) / 100;
  return {
    tipo, numero: 'A 0023-00099001', fecha: '2026-12-04', remito: '0024-00099002', aplicadaA: '', renglones,
    totalCurvas: renglones.reduce((s, r) => s + r.curvas, 0), totalUnidades: renglones.reduce((s, r) => s + r.curvas * 6, 0),
    subtotal, iva, percepciones: 0, total: Math.round((subtotal + iva) * 100) / 100, dudas: [], ...extra,
  };
};
const D10 = 'Timberland / CUERO / DK GREEN NUBUCK / 39/45-1 2 2 1';
const D20 = 'Timberland / CUERO / DK GREEN NUBUCK / 39/45-2 2 1 1';
const FACTURA = comp('factura', [
  ren('100000000010', 'TB0AAAA1AAA', 2, 150000, D10), ren('100000000020', 'TB0AAAA1AAA', 2, 150000, D20),
]);

describe('papeles de Grupo Blanco', () => {
  it('precio = lista × 1,90 al 900; costo = lista − 20% con centavos', () => {
    expect(precioGrupoBlanco(152631.0526)).toBe(289900);
    expect(costoGrupoBlanco(152631.0526)).toBe(122104.84);
    expect(costoGrupoBlanco(100000, 30)).toBe(70000);
  });

  it('talles de cada fila según el detalle: 0010 desde el 39, 0020 hasta el 45', () => {
    expect(curvaRenglon(FACTURA.renglones[0])!.talles).toEqual([
      { talle: '39', cantidad: 1 }, { talle: '40', cantidad: 2 }, { talle: '41', cantidad: 2 }, { talle: '42', cantidad: 1 }]);
    expect(curvaRenglon(FACTURA.renglones[1])!.talles).toEqual([
      { talle: '42', cantidad: 2 }, { talle: '43', cantidad: 2 }, { talle: '44', cantidad: 1 }, { talle: '45', cantidad: 1 }]);
    expect(colorDeDetalle(D10)).toBe('DK GREEN NUBUCK');
    const sinDetalle = curvaRenglon({ ...FACTURA.renglones[1], detalle: '' })!;
    expect(sinDetalle.talles.map((t) => t.talle)).toEqual(['42', '43', '44', '45']);
    expect(sinDetalle.aviso).toMatch(/curva de hombre/);
    expect(curvaRenglon({ ...FACTURA.renglones[0], producto: '1', detalle: '', unidadesPorCurva: 8 })).toBeNull();
  });

  // 16-dic-2026, gax: «es 1 en 39, 2 en 40, 2 en 41, 3 en 42, 2 en 43, 1 en 44 y 1 en 45. Siempre así» (la foto leía
  // «39/45-3 2 1» en la fila 0020 y daba 42×1 43×3).
  it('hombre 39/45: siempre la curva 1 2 2 3 2 1 1, diga lo que diga el detalle', () => {
    const remito = remitoGrupoBlancoDeFoto(comp('remito', [
      ren('100000000010', 'TB0A2JVE754', 1, 150000, 'Timberland / CUERO / WHEAT NUBUCK / 39/45-1 2 2 1'),
      ren('100000000020', 'TB0A2JVE754', 1, 150000, 'Timberland / CUERO / WHEAT NUBUCK / 39/45-3 2 1'),
    ])).remito;
    expect(remito.renglones[0].talles).toEqual([
      { talle: '39', cantidad: 1 }, { talle: '40', cantidad: 2 }, { talle: '41', cantidad: 2 }, { talle: '42', cantidad: 3 },
      { talle: '43', cantidad: 2 }, { talle: '44', cantidad: 1 }, { talle: '45', cantidad: 1 }]);
    // Rango de la fila leído distinto («42/45-3 2 1», «39/42-1 2 2 1»): igual la curva de hombre.
    const otroRango = remitoGrupoBlancoDeFoto(comp('remito', [
      ren('100000000010', 'TB0A2JVE754', 1, 150000, 'Timberland / CUERO / WHEAT NUBUCK / 39/42-1 2 2 1'),
      ren('100000000020', 'TB0A2JVE754', 1, 150000, 'Timberland / CUERO / WHEAT NUBUCK / 42/45-3 2 1'),
    ])).remito;
    expect(otroRango.renglones[0].talles).toEqual(remito.renglones[0].talles);
    // Otro rango (mujer) sigue saliendo del detalle.
    expect(curvaRenglon({ ...FACTURA.renglones[1], detalle: 'Timberland / X / 35/40-3 2 1' })!.talles.map((t) => t.talle)).toEqual(['38', '39', '40']);
  });

  it('la factura junta las dos filas del modelo y controla las cuentas', () => {
    const { factura, avisos } = facturaGrupoBlancoDeFoto(FACTURA);
    expect(avisos).toEqual([]);
    expect(factura).toMatchObject({ numero: '0023-00099001', remito: '0024-00099002', vencimiento: '2027-01-03', emisor: 'Grupo Blanco' });
    expect(factura.renglones).toEqual([expect.objectContaining({ codigo: 'TB0AAAA1AAA', cantidad: 24, precioUnitario: 150000, bonificacion: 20, total: 2880000 })]);
    expect(numeroGrupoBlanco('0023 00067567')).toBe('0023-00067567');
    expect(numeroGrupoBlanco('Fac A 0023 000000067626')).toBe('0023-00067626');
    const mal = facturaGrupoBlancoDeFoto({ ...FACTURA, renglones: [{ ...FACTURA.renglones[0], importe: 1 }, FACTURA.renglones[1]] });
    expect(mal.avisos.join(' ')).toMatch(/Revisá la foto/);
  });

  it('el remito trae los talles de las dos filas × las curvas', () => {
    const { remito } = remitoGrupoBlancoDeFoto(comp('remito', FACTURA.renglones));
    expect(remito.renglones).toEqual([{ codigo: 'TB0AAAA1AAA', cantidad: 24, talles: [
      { talle: '39', cantidad: 2 }, { talle: '40', cantidad: 4 }, { talle: '41', cantidad: 4 }, { talle: '42', cantidad: 6 },
      { talle: '43', cantidad: 4 }, { talle: '44', cantidad: 2 }, { talle: '45', cantidad: 2 }] }]);
  });
});

describe('nota de crédito', () => {
  const nc = notaCreditoGrupoBlancoDeFoto(comp('nota de credito', [ren('100000000020', 'TB0AAAA1AAA', 1, 150000, D20)],
    { numero: '0023-00099003', aplicadaA: 'Fac A 0023 000000099001', fecha: '2026-12-10' })).nota;

  it('se descuenta de la factura y del remito que trae de más; el mail avisa «Atención»', () => {
    const f: Factura = { ...facturaGrupoBlancoDeFoto(FACTURA).factura, id: 'F-GB-1', notasCredito: [nc] };
    expect(nc.aplicadaA).toBe('0023-00099001');
    const rem = remitoGrupoBlancoDeFoto(comp('remito', FACTURA.renglones)).remito;
    const { facturas, remitos } = aplicarNotasCredito([f], { 'F-GB-1': rem });
    expect(facturas[0].renglones[0]).toMatchObject({ cantidad: 18, total: 2160000 });
    expect(facturas[0].total).toBeCloseTo(FACTURA.total - nc.total, 2);
    expect(facturas[0].sinNotas?.total).toBe(FACTURA.total);
    const r = remitos!['F-GB-1']!.renglones[0];
    expect(r.cantidad).toBe(18);
    expect(r.talles.find((t) => t.talle === '42')!.cantidad).toBe(4);
    expect(r.talles.find((t) => t.talle === '45')!.cantidad).toBe(1);

    const res = analizarFacturas([], [f], {}, { 'F-GB-1': rem }).facturas[0];
    expect(res.aritmetica.errores).toEqual([]);
    expect(res.difRemito).toEqual([]);
    const lineas = lineasNotaCredito(res.factura);
    expect(lineas[0]).toMatch(/⚠️ Atención: nota de crédito 0023-00099003 del 10\/12\/2026 .* \(6 u\. de TB0AAAA1AAA\)/);
    expect(lineas[1]).toMatch(/a pagar/);
    expect(mensajePagos(res)).toMatch(/Atención: nota de crédito/);
  });
});

describe('nota de pedido (Excel «CODIGO ART»)', () => {
  const filas = [
    ['Cliente', 'X'],
    ['CODIGO ART', 'DESCRIPCION', 'COLOR', 'GENERO', 'PARES X MOD', 'PEDIDO', 'TOTAL PARES', '$MAYORISTA'],
    ['TB0AAAA1AAA', 'EURO SPRINT', 'DK GREEN', 'MEN', 12, 2, 24, 150000],
    ['TB0BBBB1BBB', 'OTRA', 'NEGRO', 'WOMEN', 6, 1, 6, 90000],
    ['TB0CCCC1CCC', 'SIN PEDIR', 'AZUL', 'MEN', 12, '', '', 80000],
  ];
  it('la nota pide módulos: cada modelo va sin talles (se compara el total)', () => {
    expect(esPedidoGrupoBlanco(filas)).toBe(true);
    const { pedido } = leerPedidoGrupoBlanco(filas, 'P1', 'nota', '2026-11-20');
    expect(pedido.lineas.find((l) => l.codigo === 'TB0AAAA1AAA')).toMatchObject({ talle: '', cantidad: 24, precioLista: 150000, descuento: 20 });
    expect(pedido.lineas.filter((l) => l.codigo === 'TB0AAAA1AAA')).toHaveLength(1);
    expect(pedido.lineas.find((l) => l.codigo === 'TB0BBBB1BBB')).toMatchObject({ talle: '', cantidad: 6 });
    expect(pedido.lineas.some((l) => l.codigo === 'TB0CCCC1CCC')).toBe(false);
    expect(leerPedidoAuto(filas, 'P1', 'nota', '2026-11-20').proveedor).toBe('grupoblanco');
  });

  // 16-dic-2026, gax: «me aparecen que estas no están pedidas y sí están pedidas» (factura 0023-00067567): el remito
  // traía otra curva que la de gax y el control decía «llegaron talles que no se pidieron».
  it('otra curva en el remito no es «talles que no se pidieron»; la nota vieja por talle se junta', () => {
    const otra = comp('factura', [
      ren('100000000010', 'TB0AAAA1AAA', 2, 150000, D10), ren('100000000020', 'TB0AAAA1AAA', 2, 150000, 'Timberland / CUERO / X / 39/45-1 3 1 1'),
    ]);
    const factura: Factura = { ...facturaGrupoBlancoDeFoto(otra).factura, id: 'F-GB-2' };
    const remito = remitoGrupoBlancoDeFoto(comp('remito', otra.renglones)).remito;
    const { pedido } = leerPedidoGrupoBlanco(filas, 'P1', 'nota', '2026-11-20');
    const vieja = { ...pedido, lineas: [3, 2, 1].map((n, i) => ({ ...pedido.lineas[0], sku: `TB0AAAA1AAA-${40 + i}`, talle: String(40 + i), cantidad: n * 4, ...(i === 0 ? { entregado: 12, entregadoDesde: '2026-12-01' } : {}) })) };
    const junta = notaSinTallesGB(vieja);
    expect(junta.lineas).toHaveLength(1);
    expect(junta.lineas[0]).toMatchObject({ codigo: 'TB0AAAA1AAA', talle: '', cantidad: 24, entregado: 12, entregadoDesde: '2026-12-01' });
    for (const nota of [pedido, junta]) {
      const r = analizarFacturas([{ ...nota, lineas: nota.lineas.filter((l) => l.codigo === 'TB0AAAA1AAA').map(({ entregado: _e, entregadoDesde: _d, ...l }) => l) }], [factura], {}, { 'F-GB-2': remito }).facturas[0];
      expect(r.motivos.join(' ')).not.toMatch(/TALLES|SIN PEDIR|NO PEDIDO/);
    }
  });
});

// 16-dic-2026, gax: «el precio de pedido está más caro… no se puede proceder con la carga… hay que reclamarle al proveedor».
describe('facturado más caro que la nota', () => {
  it('sin precioInforma es reclamo y facturadoMasCaro da lo de más', () => {
    const factura: Factura = { ...facturaGrupoBlancoDeFoto(FACTURA).factura, id: 'F-GB-3' };
    const remito = remitoGrupoBlancoDeFoto(comp('remito', FACTURA.renglones)).remito;
    const nota = { id: 'P', nombre: 'nota', fecha: '2026-11-20', lineas: [{ codigo: 'TB0AAAA1AAA', sku: 'TB0AAAA1AAA', talle: '', cantidad: 24, descripcion: '', unidadesPorUdm: 1, precioLista: 145000, descuento: 20 }] };
    const r = analizarFacturas([nota], [factura], {}, { 'F-GB-3': remito }).facturas[0];
    expect(facturadoMasCaro(r)).toBe(96000); // (150.000 − 145.000) × 0,8 × 24
    expect(r.motivos.join(' ')).toMatch(/PRECIO: 1 artículo\(s\) más caros que en el pedido.*Pedir nota de crédito/);
    expect(r.reclamo.neto).toBe(96000);
    const informa = analizarFacturas([nota], [factura], {}, { 'F-GB-3': remito }, undefined, { precioInforma: true }).facturas[0];
    expect(informa.reclamo.neto).toBe(0);
    const igual = analizarFacturas([{ ...nota, lineas: [{ ...nota.lineas[0], precioLista: 150000 }] }], [factura], {}, { 'F-GB-3': remito }).facturas[0];
    expect(facturadoMasCaro(igual)).toBe(0);
  });

  // gax eligió que la carga se destrabe «solo cuando llegue la nota de crédito».
  it('la nota de crédito por la diferencia baja el precio, no devuelve pares, y destraba', () => {
    const nc = { numero: '0023-00032999', fecha: '2026-12-18', aplicadaA: '0023-00099001', subtotal: 96000, iva: 20160, percepciones: 0, total: 116160,
      renglones: [{ codigo: 'TB0AAAA1AAA', descripcion: 'DIF. PRECIO', precioUnitario: 5000, bonificacion: 20, cantidad: 24, total: 96000 }] };
    const factura: Factura = { ...facturaGrupoBlancoDeFoto(FACTURA).factura, id: 'F-GB-3', notasCredito: [nc] };
    const remito = remitoGrupoBlancoDeFoto(comp('remito', FACTURA.renglones)).remito;
    const nota = { id: 'P', nombre: 'nota', fecha: '2026-11-20', lineas: [{ codigo: 'TB0AAAA1AAA', sku: 'TB0AAAA1AAA', talle: '', cantidad: 24, descripcion: '', unidadesPorUdm: 1, precioLista: 145000, descuento: 20 }] };
    const r = analizarFacturas([nota], [factura], {}, { 'F-GB-3': remito }).facturas[0];
    expect(facturadoMasCaro(r)).toBe(0);
    expect(r.factura.renglones[0]).toMatchObject({ cantidad: 24, precioUnitario: 145000 });
    expect(r.remito!.renglones.reduce((t, x) => t + x.cantidad, 0)).toBe(24);
    expect(r.reclamo.neto).toBe(0);
    expect(lineasNotaCredito(r.factura)[0]).toMatch(/diferencia de precio de TB0AAAA1AAA/);
  });
});

describe('carga de una entrega de Grupo Blanco', () => {
  const factura = (): Factura => ({ ...facturaGrupoBlancoDeFoto(FACTURA).factura, id: 'F-GB-1' });
  const resultado = () => analizarFacturas([], [factura()], {}, { 'F-GB-1': remitoGrupoBlancoDeFoto(comp('remito', FACTURA.renglones)).remito }).facturas[0];
  const vacio = (): EstadoCargaId => ({ locationId: 'gid://shopify/Location/martinez', posId: 'gid://shopify/Publication/pos', porCodigo: {}, productos: {} });

  it('modelo nuevo: alta Timberland, lista × 1,90 editable, costo − 20%, sin SKU con aviso', () => {
    const it0 = planCargaGrupoBlanco(resultado(), vacio(), {}).items[0];
    expect(it0.estado).toBe('listo');
    const op = it0.opciones[0];
    const a = op.accion as AltaFamily;
    expect(a).toMatchObject({ tipo: 'alta', vendor: 'Timberland', productType: 'Zapatillas', precio: 284900, costo: 120000, precioEditable: true, etiquetas: ['TB0AAAA1AAA', 'Calzado'] });
    expect(a.variantes.map((v) => `${v.talle}×${v.cantidad}`)).toEqual(['39×2', '40×4', '41×4', '42×6', '43×4', '44×2', '45×2']);
    expect(a.variantes.every((v) => v.sku === '')).toBe(true);
    expect(op.avisos.join(' ')).toMatch(/sin SKU: escaneá/);
  });

  it('alta de hombre: guarda la tabla de talle de Timberland en Size Conversion; mujer no', () => {
    const op = planCargaGrupoBlanco(resultado(), vacio(), {}).items[0].opciones[0];
    const a = op.accion as AltaFamily;
    expect(a.tabla?.nombre).toBe('TIMBERLAND HOMBRE');
    // El texto que pasó gax, en su orden (40.5 entre 40 y 41).
    expect(a.tabla?.json).toBe('{"39":{"arg":"39","us":"7","eu":"40","cm":"25"},"40":{"arg":"40","us":"7.5","eu":"41","cm":"25.5"},"40.5":{"arg":"40.5","us":"8","eu":"41.5","cm":"26"},"41":{"arg":"41","us":"8.5","eu":"42","cm":"26.5"},"42":{"arg":"42","us":"9","eu":"43","cm":"27"},"42.5":{"arg":"42.5","us":"9.5","eu":"43.5","cm":"27.5"},"43":{"arg":"43","us":"10","eu":"44","cm":"28"},"44":{"arg":"44","us":"11","eu":"45","cm":"29"},"45":{"arg":"45","us":"12","eu":"46","cm":"30"},"46":{"arg":"46","us":"13","eu":"47.5","cm":"31"}}');
    expect(op.avisos.join(' ')).toMatch(/Size Conversion/);
    const mujer = planCargaGrupoBlanco(resultado(), vacio(), {}, new Map(), new Map([['TB0AAAA1AAA', { '39': '36' }]])).items[0].opciones[0];
    expect((mujer.accion as AltaFamily).tabla).toBeUndefined();
    expect(mujer.avisos.join(' ')).toMatch(/Talle 36 no está en la tabla/);
  });

  it('al crear, «Size Conversion» se guarda con el texto tal cual', async () => {
    const plan = planCargaGrupoBlanco(resultado(), vacio(), {});
    const llamadas: { q: string; v: Record<string, unknown> }[] = [];
    const gql = vi.fn(async (q: string, v: Record<string, unknown> = {}) => {
      llamadas.push({ q, v });
      if (q.includes('productSet')) return { productSet: { product: { id: 'gid://shopify/Product/nuevo' }, userErrors: [] } };
      if (q.includes('publishablePublish')) return { publishablePublish: { userErrors: [] } };
      if (q.includes('metafieldsSet')) return { metafieldsSet: { metafields: [{ key: 'size_conversion' }], userErrors: [] } };
      if (q.includes('productVariants')) return { productVariants: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } };
      throw new Error('inesperada');
    });
    const res = await ejecutarCargaFamily(plan, { TB0AAAA1AAA: { clave: 'alta' } }, { gql: gql as never, reservar: async () => ({ ok: true }), terminar: async () => {}, liberar: async () => {}, clave: () => 'k' });
    expect(res[0].estado).toBe('cargada');
    const m = (llamadas.find((l) => l.q.includes('metafieldsSet'))!.v.metafields as Record<string, unknown>[])[0];
    expect(m).toMatchObject({ ownerId: 'gid://shopify/Product/nuevo', namespace: 'custom', key: 'size_conversion', type: 'json' });
    expect(m.value).toBe(TABLA_TIMBERLAND_HOMBRE);
    expect(JSON.parse(m.value as string)['40.5']).toEqual({ arg: '40.5', us: '8', eu: '41.5', cm: '26' });
  });

  it('SKU escaneado va al talle (EAN también como código de barras)', () => {
    const a = planCargaGrupoBlanco(resultado(), vacio(), {}, new Map(), new Map(), new Map([['TB0AAAA1AAA', { '42': '0196011234567' }]])).items[0].opciones[0].accion as AltaFamily;
    expect(a.variantes.find((v) => v.talle === '42')).toMatchObject({ sku: '0196011234567', barcode: '0196011234567' });
  });

  it('reposición: suma en Martínez, crea el talle que falta y exige lista × 1,90', () => {
    const p: ProductoId = {
      id: 'gid://shopify/Product/1', titulo: 'Zapatillas Timberland Euro Sprint', vendor: 'Timberland', estado: 'ACTIVE', etiquetas: ['TB0AAAA1AAA'], opciones: ['Talle'],
      variantes: ['39', '40', '41', '42', '43', '44'].map((t, i) => ({ id: `gid://shopify/ProductVariant/${i}`, talle: t, sku: `S${t}`, inventoryItemId: `gid://shopify/InventoryItem/${i}`, seguimiento: true, disponible: 0, precio: 250000, costo: 120000 })),
    };
    const e = { ...vacio(), porCodigo: { TB0AAAA1AAA: [p.id] }, productos: { [p.id]: p } };
    const acc = planCargaGrupoBlanco(resultado(), e, {}).items[0].opciones[0].accion as ReposicionFamily;
    expect(acc.lineas.map((l) => `${l.talle}+${l.suma}`)).toEqual(['39+2', '40+4', '41+4', '42+6', '43+4', '44+2']);
    expect(acc.crear).toEqual([{ talle: '45', sku: '', suma: 2 }]);
    expect(acc.ajuste).toMatchObject({ sugerido: 284900, ok: false, reglaTexto: 'lista × 1,90' });
  });

  it('título y tipo', () => {
    expect(tipoGrupoBlanco('6 IN PREMIUM BOOT')).toBe('Botas');
    expect(tituloGrupoBlanco('EURO SPRINT · DK GREEN NUBUCK')).toMatch(/Timberland/);
  });
});

describe('mail a administración y planilla con nota de crédito', () => {
  it('asunto «con nota de crédito», monto impreso y celda en amarillo', async () => {
    const { textoAvisoAdmin, filaPlanilla } = await import('../avisoAdmin');
    const nc = notaCreditoGrupoBlancoDeFoto(comp('nota de credito', [ren('100000000020', 'TB0AAAA1AAA', 1, 150000, D20)],
      { numero: '0023-00099003', aplicadaA: '0023-00099001' })).nota;
    const f: Factura = { ...facturaGrupoBlancoDeFoto(FACTURA).factura, id: 'F-GB-1', notasCredito: [nc] };
    const r = analizarFacturas([], [f], {}, {}).facturas[0];
    const datos = { prov: 'grupoblanco' as const, r, resultados: [], sucursal: 'DEPOSITO MARTINEZ', hoy: '2026-12-16' };
    const { asunto, cuerpo } = textoAvisoAdmin(datos);
    expect(asunto).toMatch(/Grupo Blanco/);
    expect(asunto).toMatch(/con nota de crédito/);
    expect(cuerpo).toMatch(/⚠️ Atención: nota de crédito 0023-00099003/);
    const fila = filaPlanilla(datos);
    expect(fila.proveedor).toBe('GRUPO BLANCO');
    expect(fila.monto).toBe(FACTURA.total);
    expect(fila.observaciones).toMatch(/Nota de crédito 0023-00099003/);
    expect(fila.ok).toBe(false);
  });
});
