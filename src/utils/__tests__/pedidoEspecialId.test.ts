// Pedidos especiales de iD («VISUAL STOCK», 24-dic-2026, gax: «todos los pedidos están ahí por separado»): los
// Excel de la tarjeta «ID» traen SKU + D.talle en vez de «Código» y la app decía «falta la nota de pedido».
import { describe, it, expect } from 'vitest';
import { leerPedidoAuto } from '../lectoresFacturas';
import { analizarFacturas, type Factura, type Remito } from '../controlFacturas';
import { consejoNota, marcasDeNota } from '../marcasPlanilla';

const ACC = [
  ['CONVERSE - VISUAL STOCK ACC'], [],
  ['', '', '', '', '', '', '', '', '', '', 'CURVA', 'TU', '1', '2'],
  ['', '', '', '', '', 'TOTAL', '', '', 'TOTAL', 28, 0, 69, 0, 0],
  ['FOTO', 'SKU', 'DESCRIPCION', 'SEASON', 'CATEGORY', 'GENDER', 'FRANCQUICIA', 'Columna2', 'Columna3', 'TOTAL', 'TOTAL DISPONIBLE', 'D.TU', 'D.1', 'D.2', 'TOTAL RESERVADO', 'COMENTARIOS', '$WLS', '$RP', 'ELEVE'],
  ['', '10026020A01', 'PAINT CAMO CONS UTILITY BACKPA', '', '', '', '', '', '', 10, '', 57, 0, 0, 60, '', 53422.4599, 99900, 37395.72193],
  ['', 'P1608701', 'SPLAT BIPACK OX SOCK X 6', '', '', '', '', '', '', 18, '', 12, 0, 0, 0, '', 25347.5936, 0, 17743.31552],
];
const FTW = [
  ['LE COQ - VISUAL STOCK FTW'],
  ['FOTO', 'SKU', 'DESCRIPCION', 'TOTAL', 'TOTAL DISPONIBLE', 'D.042', 'D.043', 'D.044', 'TOTAL RESERVADO', 'PRECIO WSL', 'PRECIO RETAIL', 'ELEVE'],
  ['', 'LFO0125084', 'R850', '#REF!', 23, 0, 0, 3, '#REF!', 53422.4599, 99900, 40066.844925],
];
const factura = (renglones: [string, number, number, number][]): Factura => ({
  id: 'F1', numero: '0011-1', fecha: '2026-12-22', remito: '', renglones: renglones.map(([codigo, cantidad, precioUnitario, bonificacion]) => ({
    codigo, descripcion: codigo, cantidad, precioUnitario, bonificacion, total: Math.round(cantidad * precioUnitario * (100 - bonificacion)) / 100 })),
} as unknown as Factura);

describe('pedido especial de iD (VISUAL STOCK)', () => {
  it('accesorios: lo pedido es TOTAL (D.TU es stock de iD, oculto), con el descuento de ELEVE', () => {
    const r = leerPedidoAuto(ACC, 'p', 'ID - acc converse', '2026-12-18');
    expect(r.proveedor).toBe('id');
    expect(r.avisos).toEqual([]);
    expect(r.pedido.especial).toBe(true);
    expect(r.pedido.lineas.map((l) => [l.sku, l.cantidad, l.precioLista, l.descuento])).toEqual([
      ['10026020A01-TU', 10, 53422.46, 30], ['P1608701-TU', 18, 25347.59, 30]]);
  });
  it('calzado: talle como en las notas de iD (044), 25% y filas con #REF!', () => {
    const r = leerPedidoAuto(FTW, 'p', 'le coq', '2026-12-18');
    expect(r.pedido.lineas).toMatchObject([{ codigo: 'LFO0125084', talle: '044', cantidad: 3, descuento: 25, celda: 'H3' }]);
  });
  it('la factura con el 30% coincide y lo que falta queda pendiente, no como «no entró»', () => {
    const nota = leerPedidoAuto(ACC, 'p', 'acc', '2026-12-18').pedido;
    const remito = { numero: '1', fecha: '2026-12-22', renglones: [{ codigo: '10026020A01', cantidad: 6, talles: [{ talle: 'TU', cantidad: 6 }] }] } as Remito;
    const res = analizarFacturas([nota], [factura([['10026020A01', 6, 53422.46, 30]])], {}, { F1: remito });
    const motivos = res.facturas[0].motivos.join(' ');
    expect(motivos).not.toMatch(/PRECIO|FACTURADO SIN PEDIR|NOTA FALTANTE/);
    const c = consejoNota(marcasDeNota(res, null, [nota], 'p'), { completoPorTipo: true });
    expect(c.tipo).toBe('parcial');
    expect(c.noEntro).toBeUndefined();
  });
  it('una factura común (10%) no se come lo del pedido especial, y avisa si no está en otra nota', () => {
    const nota = leerPedidoAuto(ACC, 'p', 'ID - acc', '2026-12-18').pedido;
    const comun = { ...factura([['10026020A01', 2, 53422.46, 10]]), id: 'F0', fecha: '2026-12-21' };
    const res = analizarFacturas([nota], [comun, factura([['10026020A01', 10, 53422.46, 30]])]);
    expect(res.facturas[0].renglones[0].sinPedir).toBe(2);
    expect(res.facturas[0].motivos.join(' ')).toMatch(/pedido especial «ID - acc» con 30% y lo facturaron con 10%/);
    expect(res.facturas[1].renglones[0]).toMatchObject({ sinPedir: 0, difPrecio: [] });
  });
  it('si mandan más de lo pedido, lo de más sale sin pedir (0011-00140559: 57 mochilas, pedidas 10)', () => {
    const nota = leerPedidoAuto(ACC, 'p', 'ID - acc', '2026-12-18').pedido;
    const res = analizarFacturas([nota], [factura([['10026020A01', 57, 53422.46, 30]])]);
    expect(res.facturas[0].renglones[0].sinPedir).toBe(47);
  });
});
