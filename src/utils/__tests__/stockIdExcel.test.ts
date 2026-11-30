// ============================================================================
// STOCK DE iD DESDE EL EXCEL (30-nov-2026) — lo que cuida este archivo:
//   1) Talles por nombre de columna; «+50» = 50; «-» = 0.
//   2) Converse en US (085 = 8.5), Le Coq sin ceros (040 = 40); la marca sale de los códigos.
//   3) Código ausente = 0 con aviso; talle «a revisar» o sin código: no se adivina.
// ============================================================================
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { conStockExcel, leerStockIdExcel, marcaDeCodigos, stockIdDe, stockIdDeFilas } from '../stockIdExcel';
import { armarModelo, type ProductoShopify } from '../reposicionVentas';

const pag = <T,>(nodes: T[]) => ({ nodes, pageInfo: { hasNextPage: false, endCursor: null } });
const variante = (talle: string) => ({ id: 'v' + talle, title: talle, selectedOptions: [{ name: 'Talle', value: talle }], inventoryItem: { mar: null, idl: { quantities: [{ name: 'available', quantity: 99 }] } } });
const producto = (tags: string[], talles: string[]): ProductoShopify => ({
  id: 'P1', title: 'Zapatillas Converse Sport Casual Ox Blanco', vendor: 'Converse', productType: 'Calzado', status: 'ACTIVE', tags, variants: pag(talles.map(variante)),
});

// Plantilla armada (no el archivo real): UUIDs, encabezado con talles desordenados y filas de a pares.
const converse = [
  ['uuid', 'uuid'],
  ['Foto', 'Artículo', 'Color', 'Precio', '', '070', '080', '085', '075', 'XL', 'Unidades', 'Importe'],
  ['', 'A11716C', '102', 50000, 'Disponible', '3', '-', '+50', '7', '-', '', ''],
  ['', 'SPORT CASUAL OX', 'WHITE', '', 'Cantidad', '', '', '', '', '', '', ''],
  ['', 'A1O000C', '001', 40000, 'Disponible', '-', '-', '-', '-', '4', '', ''],
  ['', 'TEE', 'BLACK', '', 'Cantidad', '', '', '', '', '', '', ''],
];

describe('lectura del Excel de iD', () => {
  it('Converse: talles por nombre, +50 = 50, - = no lo tiene', () => {
    const x = stockIdDeFilas(converse, 'Plantilla.xlsx', '2026-11-30T12:00:00Z');
    expect(x.marca).toBe('converse');
    expect(x.productos).toBe(2);
    expect(x.conTope).toBe(1);
    expect(stockIdDe(x, 'A11716C', '7')).toEqual({ cantidad: 3 });
    expect(stockIdDe(x, 'A11716C', '7.5')).toEqual({ cantidad: 7 });
    expect(stockIdDe(x, 'A11716C', '8,5')).toEqual({ cantidad: 50 });
    expect(stockIdDe(x, 'A11716C', '8')).toEqual({ cantidad: 0 });
    // La O y el 0 cuentan igual
    expect(stockIdDe(x, 'A10000C', 'XL')).toEqual({ cantidad: 4 });
  });

  it('Le Coq: talles sin ceros', () => {
    const filas = converse.map(r => [...r]);
    filas[2][1] = 'LFN9924029'; filas[4][1] = 'LFO0125017';
    const x = stockIdDeFilas(filas, 'Le Coq.xlsx', '2026-11-30T12:00:00Z');
    expect(x.marca).toBe('lecoq');
    expect(stockIdDe(x, 'LFN9924029', '85')).toEqual({ cantidad: 50 });
    expect(stockIdDe(x, 'LFN9924029', '70')).toEqual({ cantidad: 3 });
  });

  it('lee el archivo .xlsx y rechaza otro Excel', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['hola']]), 'Otra');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(converse), 'Plantilla');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    expect(leerStockIdExcel(buf, 'p.xlsx', '2026-11-30T12:00:00Z').items.size).toBe(2);
    const otro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(otro, XLSX.utils.aoa_to_sheet([['SKU', 'Stock']]), 'Hoja1');
    expect(() => leerStockIdExcel(XLSX.write(otro, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer, 'x.xlsx', '')).toThrow(/no parece la plantilla/);
  });

  it('marca por los códigos; empate = no se sabe', () => {
    expect(marcaDeCodigos(['LFN9924029', 'A10548C', 'LAN0122018P'])).toBe('lecoq');
    expect(marcaDeCodigos(['LFN9924029', 'A10548C'])).toBeNull();
  });
});

describe('Reposición con el stock del Excel', () => {
  const x = stockIdDeFilas(converse, 'Plantilla.xlsx', '2026-11-30T12:00:00Z');

  it('reemplaza el stock de iD de Shopify por el del Excel, talle por talle', () => {
    // TABLA 1: AR 39 = US 7, AR 40 = US 8, AR 41 = US 8.5
    const m = armarModelo('converse', producto(['A11716C', 'TABLA DE TALLE CONVERSE 1'], ['39', '40', '41']), new Map());
    const [r] = conStockExcel([m], x);
    expect(r.variantes.map(v => [v.talle, v.tallePedido, v.idStock])).toEqual([['39', '7', 3], ['40', '8', 0], ['41', '8.5', 50]]);
    expect(r.idStock).toBe(53);
  });

  it('código que no está en el Excel = 0 con aviso; sin tabla de talle no se adivina', () => {
    const ausente = armarModelo('converse', producto(['A99999C', 'TABLA DE TALLE CONVERSE 1'], ['40']), new Map());
    const [r] = conStockExcel([ausente], x);
    expect(r.variantes[0]).toMatchObject({ idStock: 0, motivoId: expect.stringMatching(/no está en el Excel/) });
    expect(r.aviso).toMatch(/No está en el Excel de iD/);
    const sinTabla = armarModelo('converse', producto(['A11716C', 'ZZZ'], ['40']), new Map());
    sinTabla.codigo = 'A11716C';
    sinTabla.variantes[0].tallePedido = null;
    const [s] = conStockExcel([sinTabla], x);
    expect(s.variantes[0]).toMatchObject({ idStock: null, motivoId: expect.stringMatching(/a revisar/) });
    expect(stockIdDe(x, null, '8')).toMatchObject({ cantidad: null });
  });
});
