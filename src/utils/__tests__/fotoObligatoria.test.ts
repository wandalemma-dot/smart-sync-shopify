// Foto obligatoria en los productos nuevos de las cargas (4-dic-2026, gax: «que exija sí o sí agregar fotos… y que
// no deje terminar la carga si no se agregan esas fotos»). Shopify simulado.
import { describe, expect, it, vi } from 'vitest';
import { accionesElegidas, ejecutarCargaFamily, fotosFaltantes, resumenCarga, type AltaFamily, type ItemCarga, type PlanCarga, type ReposicionFamily } from '../cargaFamily';
import { archivosDeFotos, claveColorFoto, MAX_FOTOS_PRODUCTO } from '../fotosProducto';

const FOTO = { url: 'https://shopify-staged-uploads.storage.googleapis.com/tmp/1/remera.jpg', nombre: 'remera.jpg' };
const FOTO2 = { url: 'https://shopify-staged-uploads.storage.googleapis.com/tmp/2/remera.jpg', nombre: 'remera-2.jpg' };

const alta = (codigo: string, titulo = `Remera ${codigo}`): AltaFamily => ({
  tipo: 'alta', titulo, productType: 'Remera', etiquetas: [codigo], gramos: 300, precio: 39999, costo: 17000,
  variantes: [{ talle: 'M', sku: `${codigo}M`, cantidad: 2 }, { talle: 'L', sku: `${codigo}L`, cantidad: 1 }],
});
const repo: ReposicionFamily = { tipo: 'reposicion', productoId: 'gid://shopify/Product/9', titulo: 'Remera vieja', lineas: [{ talle: 'M', inventoryItemId: 'gid://shopify/InventoryItem/9', actual: 1, suma: 2 }] } as ReposicionFamily;
const item = (codigo: string, accion: AltaFamily | ReposicionFamily, extra: Partial<ItemCarga> = {}): ItemCarga => ({
  codigo, descripcion: codigo, unidades: 3, firma: `f-${codigo}`, estado: 'listo', motivo: '',
  opciones: [{ clave: accion.tipo, etiqueta: accion.tipo, accion, avisos: [] }], ...extra,
});
const plan = (items: ItemCarga[]): PlanCarga => ({ entregaId: 'e1', locationId: 'gid://shopify/Location/1', posId: null, items, avisos: [], sucursal: 'PRUEBA' });

describe('foto obligatoria en productos nuevos', () => {
  it('un producto nuevo sin foto no se carga; los demás de la entrega sí', () => {
    const p = plan([item('SJ0200', alta('SJ0200')), item('SJ0201', alta('SJ0201')), item('VIEJO1', repo)]);
    const elecciones = { SJ0200: { clave: 'alta', fotos: [FOTO] } };
    expect(accionesElegidas(p, elecciones).map((x) => x.codigo)).toEqual(['SJ0200', 'VIEJO1']);
    expect(fotosFaltantes(p.items[1], undefined)).toEqual([null]);
    expect(fotosFaltantes(p.items[0], elecciones.SJ0200)).toEqual([]);
    // Una reposición (el producto ya existe, ya tiene su foto) no pide foto.
    expect(fotosFaltantes(p.items[2], undefined)).toEqual([]);
    expect(resumenCarga(p, elecciones)).toMatchObject({ altas: 1, reposiciones: 1 });
  });

  it('sin tildar (No cargar) no pide foto', () => {
    const it0 = item('SJ0200', alta('SJ0200'));
    it0.opciones = [{ clave: 'no', etiqueta: 'No cargar', accion: null, avisos: [] }, ...it0.opciones];
    expect(fotosFaltantes(it0, { clave: 'no' })).toEqual([]);
  });

  it('las fotos viajan al producto nuevo, con el título como texto alternativo', () => {
    const p = plan([item('SJ0200', alta('SJ0200'))]);
    const [x] = accionesElegidas(p, { SJ0200: { clave: 'alta', titulo: 'Remera Servant Bones Negro', fotos: [FOTO, FOTO2] } });
    expect(x.accion).toMatchObject({ titulo: 'Remera Servant Bones Negro', fotos: [FOTO.url, FOTO2.url] });
    expect(archivosDeFotos([FOTO.url], 'Remera')).toEqual([{ originalSource: FOTO.url, contentType: 'IMAGE', alt: 'Remera' }]);
    expect(archivosDeFotos(Array.from({ length: 9 }, (_, i) => `https://x/${i}`), 'R')).toHaveLength(MAX_FOTOS_PRODUCTO);
  });

  it('al crear, productSet lleva las fotos en files', async () => {
    const llamadas: { q: string; v: Record<string, unknown> }[] = [];
    const gql = vi.fn(async (q: string, v: Record<string, unknown> = {}) => {
      llamadas.push({ q, v });
      if (q.includes('productSet')) return { productSet: { product: { id: 'gid://shopify/Product/nuevo' }, userErrors: [] } };
      if (q.includes('productVariants')) return { productVariants: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } };
      throw new Error('inesperada');
    });
    const [res] = await ejecutarCargaFamily(plan([item('SJ0200', alta('SJ0200'))]), { SJ0200: { clave: 'alta', fotos: [FOTO] } },
      { gql: gql as never, reservar: async () => ({ ok: true }), terminar: async () => {}, liberar: async () => {}, clave: () => 'k' });
    expect(res.estado).toBe('cargada');
    expect(res.mensaje).toMatch(/1 foto/);
    const input = llamadas.find((l) => l.q.includes('productSet'))!.v.input as Record<string, unknown>;
    expect(input.files).toEqual([{ originalSource: FOTO.url, contentType: 'IMAGE', alt: 'Remera SJ0200' }]);
    expect((input.tags as string[]).at(-1)).toBe('PENDIENTE DE FOTOS');
  });

  it('sin foto no se llama a Shopify para crear', async () => {
    const gql = vi.fn(async () => { throw new Error('no debería consultar'); });
    const res = await ejecutarCargaFamily(plan([item('SJ0200', alta('SJ0200'))]), {},
      { gql: gql as never, reservar: async () => ({ ok: true }), terminar: async () => {}, liberar: async () => {}, clave: () => 'k' });
    expect(res).toEqual([]);
    expect(gql).not.toHaveBeenCalled();
  });

  it('Target por colores: cada color nuevo necesita su foto; si falta una, no se carga ninguno', () => {
    const negro = { ...alta('10001', 'Gorra Negro'), variantes: [{ talle: 'Default Title', sku: '10001-NEGRO', cantidad: 2 }] };
    const blanco = { ...alta('10001', 'Gorra Blanco'), variantes: [{ talle: 'Default Title', sku: '10001-BLANCO', cantidad: 1 }] };
    const it0 = item('10001', negro);
    it0.opciones = [{ clave: 'colores', etiqueta: 'Por colores', accion: negro, avisos: [], tituloBase: 'Gorra',
      partes: [{ color: 'Negro', accion: negro }, { color: 'Blanco', accion: blanco }, { color: 'Verde', accion: repo }] }];
    const p = plan([it0]);
    const solo = { clave: 'colores', fotosColor: { [claveColorFoto('negro ')]: [FOTO] } };
    expect(fotosFaltantes(it0, solo)).toEqual(['Blanco']);
    expect(accionesElegidas(p, { 10001: solo })).toEqual([]);
    const todas = { clave: 'colores', fotosColor: { NEGRO: [FOTO], BLANCO: [FOTO2] } };
    expect(fotosFaltantes(it0, todas)).toEqual([]);
    const acc = accionesElegidas(p, { 10001: todas });
    expect(acc.map((x) => x.color)).toEqual(['Negro', 'Blanco', 'Verde']);
    expect(acc[1].accion).toMatchObject({ titulo: 'Gorra Blanco', fotos: [FOTO2.url] });
  });
});

describe('Etiqueta PENDIENTE DE FOTOS (7-dic-2026)', () => {
  it('se agrega al final y no se repite', async () => {
    const { conPendienteDeFotos } = await import('../fotosProducto');
    expect(conPendienteDeFotos(['Target', '10001'])).toEqual(['Target', '10001', 'PENDIENTE DE FOTOS']);
    expect(conPendienteDeFotos(['pendiente de fotos ', 'X'])).toEqual(['X', 'PENDIENTE DE FOTOS']);
    expect(conPendienteDeFotos(undefined)).toEqual(['PENDIENTE DE FOTOS']);
  });
});
