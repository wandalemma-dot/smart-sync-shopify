import { describe, it, expect } from 'vitest';
import { buscarPorCodigo, limpiarCodigo, stockDespues } from '../modificacionStock';

const nodo = (sku: string, barcode: string, title = 'XL') => ({
  id: `gid://shopify/ProductVariant/${sku}`, sku, barcode, title,
  product: { id: 'gid://shopify/Product/1', title: 'Remera Mujer Converse Sun Logo Negro', status: 'ACTIVE', media: { nodes: [{ preview: { image: { url: 'https://foto' } } }] } },
  inventoryItem: { id: `gid://shopify/InventoryItem/${sku}`, tracked: true, inventoryLevels: { nodes: [
    { location: { id: 'L1', name: 'DEPOSITO MARTINEZ', isActive: true }, quantities: [{ name: 'available', quantity: 3 }, { name: 'committed', quantity: 1 }] },
    { location: { id: 'L2', name: 'Cerrada', isActive: false }, quantities: [{ name: 'available', quantity: 9 }] },
  ] } },
});

describe('Modificación de stock: buscar por código', () => {
  it('limpia el código escaneado y rechaza caracteres raros', () => {
    expect(limpiarCodigo(' 7790446736986\n')).toBe('7790446736986');
    expect(limpiarCodigo('SV0603%41')).toBe('SV0603%41');
    expect(limpiarCodigo('abc"def')).toBe('');
    expect(limpiarCodigo('')).toBe('');
  });
  it('toma solo coincidencias exactas por código de barras o SKU, y busca con el código entre comillas', async () => {
    let q = '';
    const gql = async (_: string, v: Record<string, unknown>) => {
      q = String(v.q);
      return { productVariants: { nodes: [nodo('7790446736986', ''), nodo('CTN0325017-XL', '7790446736986'), nodo('7790446736986X', '')] } };
    };
    const r = await buscarPorCodigo('7790446736986', gql);
    expect(q).toBe('barcode:"7790446736986" OR sku:"7790446736986"');
    expect(r.map((v) => [v.sku, v.porCodigo])).toEqual([['7790446736986', 'sku'], ['CTN0325017-XL', 'barras']]);
    expect(r[0].foto).toBe('https://foto');
    expect(r[0].niveles).toEqual([{ locationId: 'L1', sucursal: 'DEPOSITO MARTINEZ', disponible: 3, comprometido: 1 }]);
  });
  it('mayúsculas no importan; «Default Title» es talle único', async () => {
    const gql = async () => ({ productVariants: { nodes: [nodo('ma5672ff7', '', 'Default Title')] } });
    const r = await buscarPorCodigo('MA5672FF7', gql);
    expect(r).toHaveLength(1);
    expect(r[0].talle).toBe('Talle único');
  });
  it('un código inválido no consulta Shopify', async () => {
    let llamado = false;
    expect(await buscarPorCodigo('a"b', async () => { llamado = true; return {}; })).toEqual([]);
    expect(llamado).toBe(false);
  });
  it('cómo queda el stock', () => {
    expect(stockDespues(3, 'subir', 2)).toBe(5);
    expect(stockDespues(3, 'bajar', 4)).toBe(-1);
    expect(stockDespues(null, 'subir', 1)).toBeNull();
    expect(stockDespues(3, 'bajar', 0)).toBeNull();
  });
});
