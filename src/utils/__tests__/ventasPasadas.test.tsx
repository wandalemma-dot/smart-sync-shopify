// Listado de las ventas de iD pasadas a Martínez por entrega, guardado (10-dic-2026, gax: «que cada pedido termine y
// deje el listado de las ventas y que no se borre»).
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { textoVentasPasadas, ventasPasadasEntrega, type CargaFamily } from '../cargaFamily';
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
