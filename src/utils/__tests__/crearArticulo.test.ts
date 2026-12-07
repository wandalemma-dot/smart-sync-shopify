import { describe, it, expect } from 'vitest';
import {
  armarTitulo, coleccionesDelArticulo, crearArticulo, cumpleRegla, entraEnColeccion, etiquetasDe, inputArticulo,
  leerColecciones, leerMonto, problemasArticulo, productoParaReglas, skuDe, tituloFinal,
  type BorradorArticulo, type Coleccion,
} from '../crearArticulo';

const base: BorradorArticulo = {
  tipo: 'Buzo', marca: 'Quiksilver', modelo: 'Slim Basic', para: 'Hombre', color: 'Negro', titulo: '', codigo: 'eq123 ',
  grupo: 'ropa', talles: [{ talle: 'S', cantidad: 2 }, { talle: 'M', cantidad: 3 }], precio: 59999, costo: 23456.78, peso: 700, etiquetas: [],
};
const auto = (titulo: string, cualquiera: boolean, reglas: [string, string, string][]): Coleccion =>
  ({ id: `gid://shopify/Collection/${titulo}`, titulo, handle: titulo, reglas: { cualquiera, reglas: reglas.map(([column, relation, condition]) => ({ column, relation, condition })) } });
const manual = (titulo: string): Coleccion => ({ id: `gid://shopify/Collection/${titulo}`, titulo, handle: titulo, reglas: null });

describe('Crear artículo: nombre, SKU y etiquetas', () => {
  it('arma «Tipo Marca Modelo [Mujer|Niño|Niña] Color», sin la palabra Hombre', () => {
    expect(armarTitulo(base)).toBe('Buzo Quiksilver Slim Basic Negro');
    expect(armarTitulo({ ...base, para: 'Mujer' })).toBe('Buzo Quiksilver Slim Basic Mujer Negro');
    expect(armarTitulo({ ...base, para: 'Niño', color: '' })).toBe('Buzo Quiksilver Slim Basic Niño');
    expect(armarTitulo({ ...base, para: 'Unisex' })).toBe('Buzo Quiksilver Slim Basic Negro');
  });
  it('no repite la marca si el modelo ya la trae', () => {
    expect(armarTitulo({ ...base, modelo: 'quiksilver  Slim Basic' })).toBe('Buzo Quiksilver Slim Basic Negro');
  });
  it('el nombre escrito a mano manda', () => {
    expect(tituloFinal({ ...base, titulo: ' Buzo Especial ' })).toBe('Buzo Especial');
  });
  it('SKU = código-talle en mayúsculas; talle único = el código', () => {
    expect(skuDe(base.codigo, 'm')).toBe('EQ123-M');
    expect(skuDe(base.codigo, '38.5')).toBe('EQ123-38.5');
    expect(skuDe(base.codigo, '')).toBe('EQ123');
  });
  it('etiquetas: código, tipo, marca, las elegidas y PENDIENTE DE FOTOS al final, sin repetir', () => {
    expect(etiquetasDe({ ...base, etiquetas: ['buzo', 'Invierno', 'PENDIENTE DE FOTOS'] })).toEqual(['EQ123', 'Buzo', 'Quiksilver', 'Invierno', 'PENDIENTE DE FOTOS']);
  });
  it('lee montos con centavos', () => {
    expect(leerMonto('23.456,78')).toBe(23456.78);
    expect(leerMonto('$ 59.999')).toBe(59999);
    expect(leerMonto('1234.5')).toBe(1234.5);
    expect(leerMonto('')).toBeUndefined();
    expect(leerMonto('abc')).toBeNaN();
  });
});

describe('Crear artículo: qué falta', () => {
  it('sin foto no se crea', () => {
    expect(problemasArticulo(base, 0)).toContain('Falta la foto: sin foto no se crea.');
    expect(problemasArticulo(base, 1)).toEqual([]);
  });
  it('pide tipo, marca, código, talles, precio, costo y peso', () => {
    const p = problemasArticulo({ ...base, tipo: '', marca: ' ', codigo: '', talles: [], precio: 0, costo: 0, peso: 0 }, 1);
    expect(p).toEqual(expect.arrayContaining(['Elegí el tipo de artículo.', 'Falta la marca.', 'Falta el código del artículo (va en el SKU).',
      'Elegí al menos un talle.', 'Falta el precio de venta.', 'Falta el costo.', 'Falta el peso.']));
  });
  it('talle repetido o código con espacios raros', () => {
    expect(problemasArticulo({ ...base, talles: [{ talle: 'M', cantidad: 1 }, { talle: 'm', cantidad: 1 }] }, 1)).toContain('Talle repetido: M.');
    expect(problemasArticulo({ ...base, codigo: 'A#1' }, 1)).toContain('El código solo puede tener letras, números, punto, guion o barra.');
  });
  it('accesorio: talle único sin talles', () => {
    expect(problemasArticulo({ ...base, tipo: 'Gorra', grupo: 'unico', talles: [{ talle: '', cantidad: 4 }] }, 1)).toEqual([]);
  });
});

describe('Crear artículo: colecciones automáticas', () => {
  const zapHombre = auto('Zapatillas Hombre', false, [['TITLE', 'STARTS_WITH', 'Zapatillas'], ...['Rosa', 'Plataforma', 'Bebe', 'Niño', 'Botines'].map((w) => ['TITLE', 'NOT_CONTAINS', w] as [string, string, string])]);
  const zapNinos = auto('Zapatillas Niños', false, [['TITLE', 'CONTAINS', 'Zapatillas'], ['TITLE', 'CONTAINS', 'Niño']]);
  const zapa: BorradorArticulo = { ...base, tipo: 'Zapatillas', marca: 'DC Shoes', modelo: 'Pure', grupo: 'calzado', talles: [{ talle: '40', cantidad: 1 }] };
  it('zapatilla de hombre entra en «Zapatillas Hombre» y no en «Zapatillas Niños»', () => {
    const p = productoParaReglas(zapa);
    expect(entraEnColeccion(p, zapHombre)).toBe(true);
    expect(entraEnColeccion(p, zapNinos)).toBe(false);
    const nino = productoParaReglas({ ...zapa, para: 'Niño' });
    expect(entraEnColeccion(nino, zapHombre)).toBe(false);
    expect(entraEnColeccion(nino, zapNinos)).toBe(true);
  });
  it('mayúsculas no importan; stock, etiqueta, marca y «cualquiera»', () => {
    const p = productoParaReglas({ ...base, etiquetas: ['Camisas Leñadoras'] });
    expect(cumpleRegla(p, { column: 'TITLE', relation: 'CONTAINS', condition: 'BUZO QUIK' })).toBe(true);
    expect(cumpleRegla(p, { column: 'TAG', relation: 'EQUALS', condition: 'camisas leñadoras' })).toBe(true);
    expect(cumpleRegla(p, { column: 'VENDOR', relation: 'EQUALS', condition: 'quiksilver' })).toBe(true);
    expect(cumpleRegla(p, { column: 'VARIANT_INVENTORY', relation: 'GREATER_THAN', condition: '0' })).toBe(true);
    expect(cumpleRegla(productoParaReglas({ ...base, talles: [{ talle: 'S', cantidad: 0 }] }), { column: 'VARIANT_INVENTORY', relation: 'GREATER_THAN', condition: '0' })).toBe(false);
    expect(cumpleRegla(p, { column: 'VARIANT_PRICE', relation: 'GREATER_THAN', condition: '0' })).toBe(true);
    expect(cumpleRegla(p, { column: 'VARIANT_COMPARE_AT_PRICE', relation: 'IS_SET', condition: '' })).toBe(false);
    expect(entraEnColeccion(p, auto('Skateshop', true, [['TITLE', 'CONTAINS', 'tabla'], ['TITLE', 'CONTAINS', 'slim']]))).toBe(true);
  });
  it('lo que la app no puede revisar queda como «no se sabe»', () => {
    const p = productoParaReglas(base);
    expect(cumpleRegla(p, { column: 'PRODUCT_CATEGORY_ID', relation: 'EQUALS', condition: 'x' })).toBeNull();
    expect(entraEnColeccion(p, auto('Rara', false, [['TITLE', 'CONTAINS', 'buzo'], ['PRODUCT_METAFIELD_DEFINITION', 'EQUALS', 'x']]))).toBeNull();
    expect(entraEnColeccion(p, auto('Rara 2', false, [['TITLE', 'CONTAINS', 'remera'], ['PRODUCT_METAFIELD_DEFINITION', 'EQUALS', 'x']]))).toBe(false);
  });
  it('separa las que entra, las dudosas, sugiere manuales y etiquetas (sin promociones)', () => {
    const cols = [
      auto('Buzos en Sale', false, [['TITLE', 'CONTAINS', 'buzo'], ['VARIANT_COMPARE_AT_PRICE', 'IS_SET', '']]),
      auto('Buzos Quiksilver', false, [['TITLE', 'CONTAINS', 'Buzo Quiksilver'], ['TITLE', 'NOT_CONTAINS', 'niño']]),
      auto('Buzos con etiqueta', false, [['TAG', 'EQUALS', 'Buzos Oversize'], ['TITLE', 'STARTS_WITH', 'Buzo']]),
      auto('Hot Sale Buzos Hombre', false, [['TITLE', 'CONTAINS', 'buzo'], ['TAG', 'EQUALS', 'hotsale2023']]),
      auto('Sale', true, [['TAG', 'EQUALS', 'salenuevo'], ['VARIANT_COMPARE_AT_PRICE', 'GREATER_THAN', '0']]),
      manual('Buzos Hombre'), manual('Buzos Mujer'), manual('Ropa Niños'), manual('Medias'), manual('Surf'),
    ];
    const r = coleccionesDelArticulo(base, cols);
    expect(r.entra.map((c) => c.titulo)).toEqual(['Buzos Quiksilver']);
    expect(r.manualesSugeridas).toEqual([{ coleccion: cols[5], marcar: true }]);
    expect(r.etiquetasSugeridas).toEqual([{ etiqueta: 'Buzos Oversize', coleccion: 'Buzos con etiqueta' }]);
    const nino = coleccionesDelArticulo({ ...base, tipo: 'Remera', para: 'Niño', grupo: 'ninos' }, cols);
    expect(nino.manualesSugeridas).toEqual([{ coleccion: cols[7], marcar: false }]);
    const medias = coleccionesDelArticulo({ ...base, tipo: 'Medias', grupo: 'unico', talles: [{ talle: '', cantidad: 1 }] }, cols);
    expect(medias.manualesSugeridas).toEqual([{ coleccion: cols[8], marcar: true }]);
  });
  it('un accesorio sugiere «Accesorios»', () => {
    const cols = [manual('Accesorios'), manual('Accesorios Mujer'), manual('Gorras Mujer')];
    const r = coleccionesDelArticulo({ ...base, tipo: 'Gorra', grupo: 'unico', talles: [{ talle: '', cantidad: 1 }] }, cols);
    expect(r.manualesSugeridas).toEqual([{ coleccion: cols[0], marcar: true }]);
    const m = coleccionesDelArticulo({ ...base, tipo: 'Gorra', para: 'Mujer', grupo: 'unico', talles: [{ talle: '', cantidad: 1 }] }, cols);
    expect(m.manualesSugeridas.filter((s) => s.marcar).map((s) => s.coleccion.titulo)).toEqual(['Accesorios', 'Accesorios Mujer', 'Gorras Mujer']);
  });
});

describe('Crear artículo: Shopify', () => {
  it('lee todas las colecciones, las manuales sin reglas', async () => {
    const llamadas: unknown[] = [];
    const gql = async (_q: string, v?: Record<string, unknown>) => {
      llamadas.push(v?.after);
      return (v?.after
        ? { collections: { pageInfo: { hasNextPage: false }, nodes: [{ id: 'g2', title: 'Buzos Hombre', handle: 'buzos-hombre', ruleSet: null }] } }
        : { collections: { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: [{ id: 'g1', title: 'Gorras', handle: 'gorras', ruleSet: { appliedDisjunctively: false, rules: [{ column: 'TITLE', relation: 'CONTAINS', condition: 'Gorra' }] } }] } }) as never;
    };
    const r = await leerColecciones(gql);
    expect(llamadas).toEqual([null, 'c1']);
    expect(r).toEqual([
      { id: 'g1', titulo: 'Gorras', handle: 'gorras', reglas: { cualquiera: false, reglas: [{ column: 'TITLE', relation: 'CONTAINS', condition: 'Gorra' }] } },
      { id: 'g2', titulo: 'Buzos Hombre', handle: 'buzos-hombre', reglas: null },
    ]);
  });

  it('arma el producto: talles, SKU, costo con centavos, peso, stock en la sucursal, fotos y colecciones', () => {
    const i: any = inputArticulo(base, 'gid://shopify/Location/1', ['https://x/f.jpg'], ['gid://shopify/Collection/9']);
    expect(i.title).toBe('Buzo Quiksilver Slim Basic Negro');
    expect(i.vendor).toBe('Quiksilver');
    expect(i.productType).toBe('Buzo');
    expect(i.status).toBe('ACTIVE');
    expect(i.tags.at(-1)).toBe('PENDIENTE DE FOTOS');
    expect(i.productOptions).toEqual([{ name: 'Talle', values: [{ name: 'S' }, { name: 'M' }] }]);
    expect(i.variants[1]).toEqual({
      price: '59999', optionValues: [{ optionName: 'Talle', name: 'M' }],
      inventoryItem: { sku: 'EQ123-M', cost: '23456.78', tracked: true, measurement: { weight: { value: 700, unit: 'GRAMS' } } },
      inventoryQuantities: [{ locationId: 'gid://shopify/Location/1', name: 'available', quantity: 3 }],
    });
    expect(i.files).toEqual([{ originalSource: 'https://x/f.jpg', contentType: 'IMAGE', alt: 'Buzo Quiksilver Slim Basic Negro' }]);
    expect(i.collections).toEqual(['gid://shopify/Collection/9']);
  });

  it('accesorio: una sola variante «Default Title» con el SKU = código', () => {
    const i: any = inputArticulo({ ...base, tipo: 'Gorra', grupo: 'unico', talles: [{ talle: '', cantidad: 5 }] }, 'L', ['u'], []);
    expect(i.productOptions).toEqual([{ name: 'Title', values: [{ name: 'Default Title' }] }]);
    expect(i.variants).toHaveLength(1);
    expect(i.variants[0].optionValues).toEqual([{ optionName: 'Title', name: 'Default Title' }]);
    expect(i.variants[0].inventoryItem.sku).toBe('EQ123');
    expect(i.variants[0].inventoryQuantities[0].quantity).toBe(5);
    expect(i.collections).toBeUndefined();
  });

  const falso = (respuestas: Record<string, unknown>) => {
    const llamadas: { q: string; v?: Record<string, unknown> }[] = [];
    const gql = async (q: string, v?: Record<string, unknown>) => {
      llamadas.push({ q, v });
      const clave = Object.keys(respuestas).find((k) => q.includes(k));
      return (clave ? respuestas[clave] : {}) as never;
    };
    return { gql, llamadas };
  };

  it('crea, y lo publica solo en Point of Sale', async () => {
    const { gql, llamadas } = falso({
      'query Existe': { products: { nodes: [] } },
      CrearArticulo: { productSet: { product: { id: 'gid://shopify/Product/77', title: 'Buzo Quiksilver Slim Basic Negro' }, userErrors: [] } },
      publications: { publications: { nodes: [{ id: 'P1', name: 'Online Store' }, { id: 'P2', name: 'Point of Sale' }] } },
      Publicar: { publishablePublish: { userErrors: [] } },
    });
    const r = await crearArticulo(base, 'L1', ['u'], [], gql);
    expect(r).toEqual({ id: 'gid://shopify/Product/77', titulo: 'Buzo Quiksilver Slim Basic Negro', avisos: [] });
    expect(llamadas[0].v?.q).toBe('sku:"EQ123-S" OR sku:"EQ123-M" OR tag:"EQ123"');
    expect(llamadas.at(-1)?.v).toEqual({ id: 'gid://shopify/Product/77', input: [{ publicationId: 'P2' }] });
  });

  it('si ya existe un producto con ese SKU o código, no crea nada', async () => {
    const { gql, llamadas } = falso({ 'query Existe': { products: { nodes: [{ id: 'X', title: 'Buzo viejo' }] } } });
    await expect(crearArticulo(base, 'L1', ['u'], [], gql)).rejects.toThrow('Ya existe en Shopify: Buzo viejo');
    expect(llamadas.some((l) => l.q.includes('CrearArticulo'))).toBe(false);
  });

  it('sin foto no llama a Shopify', async () => {
    const { gql, llamadas } = falso({});
    await expect(crearArticulo(base, 'L1', [], [], gql)).rejects.toThrow('Falta la foto');
    expect(llamadas).toHaveLength(0);
  });

  it('si Shopify rechaza, dice por qué y no publica', async () => {
    const { gql, llamadas } = falso({
      'query Existe': { products: { nodes: [] } },
      CrearArticulo: { productSet: { product: null, userErrors: [{ field: ['title'], message: 'Title is too long' }] } },
    });
    await expect(crearArticulo(base, 'L1', ['u'], [], gql)).rejects.toThrow('Shopify no lo creó: Title is too long');
    expect(llamadas.some((l) => l.q.includes('Publicar'))).toBe(false);
  });
});
