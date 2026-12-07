// Foto obligatoria en «Crear los nuevos» de Sincronización (4-dic-2026, gax: «iD sí puede llegar a crear productos
// nuevos… todos pueden llegar a crear»). Shopify simulado.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncResult } from '../syncLogic';
import { createProducts } from '../createProducts';
const { graphql } = vi.hoisted(() => ({ graphql: vi.fn() }));
vi.mock('../shopify', () => ({ shopifyGraphQL: graphql, mismaSucursal: (a: string, b: string) => a === b }));

const config = { brand: 'converse' as const, sheetName: '' };
const FOTO = 'https://shopify-staged-uploads.storage.googleapis.com/tmp/1/campera.jpg';
const resultado: SyncResult = {
  missingProducts: [
    { coditm: 'CTN0325031', title: 'CONS ZIP JACKET GREEN', sizes: { M: 2, L: 3 }, wholesale: 100, publicPrice: 227, costFinal: 93 },
    { coditm: 'CTN0325032', title: 'CONS ZIP JACKET BLACK', sizes: { M: 1 }, wholesale: 100, publicPrice: 227, costFinal: 93 },
  ],
  excelMap: {}, enPeligro: [], alerts: [], updatesToApply: [],
} as unknown as SyncResult;

describe('Sincronización: foto obligatoria al crear los nuevos', () => {
  beforeEach(() => {
    graphql.mockReset();
    graphql.mockImplementation(async (q: string) => {
      if (q.includes('locations')) return { locations: { edges: [{ node: { id: 'loc', name: 'ID (Converse - Le Coq Sportif)' } }] } };
      if (q.includes('publications')) return { publications: { edges: [] } };
      if (q.includes('productSet')) return { productSet: { product: { id: 'p' }, userErrors: [] } };
      throw new Error('inesperada');
    });
  });

  it('crea solo los que tienen foto, con la foto en files, y avisa cuáles no se crearon', async () => {
    const res = await createProducts(resultado, config, { CTN0325031: -1, CTN0325032: -1 }, undefined, undefined, undefined, { CTN0325031: [FOTO] });
    expect(res.created).toBe(1);
    expect(res.errors.join(' ')).toMatch(/Sin foto, no se crearon: Campera Converse Cons Zip Negro/);
    const creados = graphql.mock.calls.filter((c) => String(c[0]).includes('productSet'));
    expect(creados).toHaveLength(1);
    expect(creados[0][1].input.files).toEqual([{ originalSource: FOTO, contentType: 'IMAGE', alt: 'Campera Converse Cons Zip Verde' }]);
    // 7-dic-2026: todo producto nuevo sale con «PENDIENTE DE FOTOS» para el aviso y el circuito de fotos.
    expect(creados[0][1].input.tags).toContain('PENDIENTE DE FOTOS');
  });

  it('sin ninguna foto no crea nada', async () => {
    const res = await createProducts(resultado, config, { CTN0325031: -1, CTN0325032: -1 });
    expect(res.created).toBe(0);
    expect(graphql.mock.calls.some((c) => String(c[0]).includes('productSet'))).toBe(false);
  });

  it('«Crear 1 de prueba» crea el primero que tiene foto', async () => {
    const res = await createProducts(resultado, config, { CTN0325031: -1, CTN0325032: -1 }, undefined, 1, undefined, { CTN0325032: [FOTO] });
    expect(res.created).toBe(1);
    const creados = graphql.mock.calls.filter((c) => String(c[0]).includes('productSet'));
    expect(creados[0][1].input.title).toBe('Campera Converse Cons Zip Negro');
  });
});
