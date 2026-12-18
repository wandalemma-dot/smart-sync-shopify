// Listado de las ventas de iD pasadas a Martínez por entrega, guardado (10-dic-2026, gax: «que cada pedido termine y
// deje el listado de las ventas y que no se borre»).
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { claveVentaPasada, estadoOrdenPasada, estadosVentasPasadas, leerEstadosVentasPasadas, textoVentasPasadas, ventasPasadasEntrega, type CargaFamily, type OrdenShopifyVenta } from '../cargaFamily';
import { VentasPasadas } from '../../ControlFacturas';

const marca = (titulo: string, pasadas: { talle: string; cantidad: number; orden: string }[]): CargaFamily =>
  ({ estado: 'cargada', fecha: '2026-12-10T12:00:00Z', firma: 'f', detalle: { titulo, pasadas } });

describe('ventas de iD pasadas a Martínez por entrega', () => {
  const cargas = {
    'F-1|156994C': marca('Zapatillas Converse Chuck Ox', [{ talle: '37', cantidad: 1, orden: '#212635' }, { talle: '38', cantidad: 1, orden: '#212514' }]),
    'F-1|169953C': marca('Zapatillas Converse Chuck 70', [{ talle: '37', cantidad: 2, orden: '#212635' }]),
    'F-2|A10516C': marca('Otra entrega', [{ talle: '40', cantidad: 1, orden: '#200000' }]),
    'F-1|SINVENTA': marca('Sin ventas', []),
  };
  it('agrupa por orden, la más vieja primero, solo de esa entrega', () => {
    const o = ventasPasadasEntrega('F-1', cargas);
    expect(o.map((x) => x.orden)).toEqual(['#212514', '#212635']);
    expect(o[1]).toEqual({ orden: '#212635', unidades: 3, articulos: [
      { codigo: '156994C', titulo: 'Zapatillas Converse Chuck Ox', talle: '37', cantidad: 1 },
      { codigo: '169953C', titulo: 'Zapatillas Converse Chuck 70', talle: '37', cantidad: 2 }] });
    expect(ventasPasadasEntrega('F-3', cargas)).toEqual([]);
  });
  it('incluye lo de una marca liberada que todavía no se volvió a cargar', () => {
    const o = ventasPasadasEntrega('F-1', {}, { 'F-1|156994C': { talles: [], pasadas: [{ talle: '37', cantidad: 1, orden: '#212635' }] } });
    expect(o).toEqual([{ orden: '#212635', unidades: 1, articulos: [{ codigo: '156994C', talle: '37', cantidad: 1 }] }]);
  });
  it('se ve en la entrega y se copia como texto', () => {
    const o = ventasPasadasEntrega('F-1', cargas);
    const html = renderToStaticMarkup(<VentasPasadas ordenes={o} />);
    expect(html).toContain('Ventas de iD pasadas a Martínez: 2 órdenes, 4 u.');
    expect(html).toContain('#212514');
    expect(html).toContain('156994C Zapatillas Converse Chuck Ox talle 38 ×1');
    expect(textoVentasPasadas(o, 'DEPOSITO MARTINEZ')).toBe([
      'Ventas de iD pasadas a DEPOSITO MARTINEZ: 2 órdenes, 4 u.',
      '#212514: 156994C Zapatillas Converse Chuck Ox talle 38 ×1',
      '#212635: 156994C Zapatillas Converse Chuck Ox talle 37 ×1 · 169953C Zapatillas Converse Chuck 70 talle 37 ×2',
    ].join('\n'));
  });
});

// 11-dic-2026, gax: «a medida que se va preparando las órdenes en Shopify, aparezca como tachadita en gris y que aparezca
// al costado preparada». Solo iD. Solo lectura de Shopify.
describe('ventas pasadas: preparadas en Shopify', () => {
  const ordenes = [
    { orden: '#212514', unidades: 1, articulos: [{ codigo: '157196C', talle: '48', cantidad: 1 }] },
    { orden: '#212635', unidades: 2, articulos: [{ codigo: '157196C', talle: '46.5', cantidad: 1 }, { codigo: '156991C', talle: '46.5', cantidad: 1 }] },
    { orden: '#212700', unidades: 1, articulos: [{ codigo: 'A10529C', talle: '44', cantidad: 1 }] },
    { orden: '#212701', unidades: 1, articulos: [{ codigo: 'A16758C', talle: '42', cantidad: 1 }] },
  ];
  const linea = (tag: string, talle: string, pendientes: number, actual = 1) =>
    ({ variantTitle: talle, currentQuantity: actual, unfulfilledQuantity: pendientes, product: { tags: [tag.toLowerCase(), 'TABLA DE TALLE CONVERSE 2'] } });
  const leidas: OrdenShopifyVenta[] = [
    { name: '#212514', lineItems: { nodes: [linea('157196C', '48', 0)] } },
    // Una preparada y otra no: la orden sigue sin preparar; la línea quitada (cantidad 0) no cuenta.
    { name: '#212635', lineItems: { nodes: [linea('157196C', '46.5', 0), linea('156991C', '46.5', 1), linea('156991C', '46.5', 0, 0)] } },
    { name: '#212700', cancelledAt: '2026-12-11T10:00:00Z', lineItems: { nodes: [linea('A10529C', '44', 1)] } },
    // Otro talle: no se encuentra el artículo y no se adivina.
    { name: '#212701', lineItems: { nodes: [linea('A16758C', '41', 0)] } },
  ];
  it('marca preparada, pendiente y cancelada por artículo y por orden', () => {
    const e = estadosVentasPasadas(ordenes, leidas);
    expect(e[claveVentaPasada('#212514', '157196C', '48')]).toBe('preparada');
    expect(e[claveVentaPasada('#212635', '157196C', '46.5')]).toBe('preparada');
    expect(e[claveVentaPasada('#212635', '156991C', '46.5')]).toBe('pendiente');
    expect(e[claveVentaPasada('#212701', 'A16758C', '42')]).toBeUndefined();
    expect(ordenes.map((o) => estadoOrdenPasada(o, e))).toEqual(['preparada', 'pendiente', 'cancelada', undefined]);
  });
  it('el texto copiado dice cuáles están preparadas', () => {
    const t = textoVentasPasadas(ordenes, 'DEPOSITO MARTINEZ', estadosVentasPasadas(ordenes, leidas)).split('\n');
    expect(t[1]).toBe('#212514: 157196C talle 48 ×1 (preparada)');
    expect(t[2]).not.toContain('(preparada)');
    expect(t[3]).toContain('(cancelada)');
  });
  it('lee Shopify de a 10 órdenes, solo con consultas', async () => {
    const muchas = Array.from({ length: 12 }, (_, i) => ({ orden: `#3000${String(i).padStart(2, '0')}`, unidades: 1, articulos: [{ codigo: 'A1C', talle: '40', cantidad: 1 }] }));
    const gql = vi.fn(async (q: string, _v?: Record<string, unknown>) => { expect(q.trim().startsWith('query')).toBe(true); return { orders: { nodes: [{ name: '#300000', lineItems: { nodes: [linea('A1C', '40', 0)] } }] } }; });
    const e = await leerEstadosVentasPasadas(muchas, gql);
    expect(gql).toHaveBeenCalledTimes(2);
    expect(gql.mock.calls[0][1]).toEqual({ q: muchas.slice(0, 10).map((o) => `name:${o.orden.slice(1)}`).join(' OR ') });
    expect(e[claveVentaPasada('#300000', 'A1C', '40')]).toBe('preparada');
  });
});
