// Servant (4-dic-2026): remito a mano sin talles; el empleado escribe los talles que entraron.
import { describe, expect, it } from 'vitest';
import {
  altaServant, codigoServant, entregaDeRemitoServant, filaDeRenglon, margenServant, precioServant, renglonesDeTalles, SERVANT, sinTalles,
  skuEsDeServant, SUCURSAL_SERVANT, tituloServant, type FilaTalles,
} from '../servant';
import { controlarEntregaFamily, leerTextoEntregaFamily, type EntregaFamily } from '../controlFamily';
import { planCargaFamily, type AltaFamily, type EstadoCarga, type ProductoCarga, type ReposicionFamily } from '../cargaFamily';
import { mismaSucursal } from '../shopify';

// El remito real 00002-00000009 del 03/12/2026, como lo devuelve la lectura de la foto (a mano: SJ, S/, SU…).
const REMITO = {
  numero: '00002-00000009', fecha: '2026-12-03', dudas: [],
  renglones: [
    { codigo: 'SJ0200', descripcion: 'BONES BLACK WHITE', cantidad: 3 },
    { codigo: 'SU0201', descripcion: 'BONES TOTAL BLACK', cantidad: 3 },
    { codigo: 'S/0601', descripcion: 'LOITERS TOTAL BLACK', cantidad: 2 },
    { codigo: 'SV0603', descripcion: 'LOITERS GREY', cantidad: 3 },
    { codigo: 'SJ 0701', descripcion: 'NACK WHITE', cantidad: 1 },
    { codigo: 'SV0703', descripcion: 'NACK BLACK GUM', cantidad: 1 },
    { codigo: 'S/0702', descripcion: 'NACK TOTAL BLACK', cantidad: 2 },
  ],
};

describe('Servant: códigos, SKU y sucursal', () => {
  it.each([['SJ0200', 'SV0200'], ['S/0601', 'SV0601'], ['SU 0701', 'SV0701'], ['sv0703', 'SV0703'], ['S1 0702', 'SV0702'], ['ABC123', 'ABC123']])('%s → %s', (a, b) => {
    expect(codigoServant(a)).toBe(b);
  });
  it('reconoce los SKU del escáner, también el de la Näck Black con $', () => {
    expect(skuEsDeServant('SV0603%41', 'SV0603')).toBe(true);
    expect(skuEsDeServant('SV0700$41', 'SV0700')).toBe(true);
    expect(skuEsDeServant('SV0603', 'SV0603')).toBe(true);
    expect(skuEsDeServant('SV06031%41', 'SV0603')).toBe(false);
    expect(skuEsDeServant('SV060%41', 'SV0603')).toBe(false);
  });
  it('la sucursal es la de Hindistri, con el emoji de Shopify', () => {
    expect(mismaSucursal('🟢HINDISTRI S.R.L (SERVANT)', SUCURSAL_SERVANT)).toBe(true);
    expect(SERVANT.sucursal).toBe(SUCURSAL_SERVANT);
  });
});

describe('Servant: precios (31-oct-2026)', () => {
  it('lista − 15% y venta terminada en 990 con 49% de margen, como los cargados', () => {
    expect(precioServant(63200)).toBe(127990);
    expect(precioServant(64200)).toBe(129990);
    expect(margenServant(127990, 53720)).toBeCloseTo(49.21, 2);
    expect(precioServant(0)).toBe(0);
  });
});

describe('Servant: títulos de los nuevos', () => {
  it.each([
    ['BONES BLACK WHITE', 'Zapatillas Servant Bones Black White Negro Blanco'],
    ['BONES TOTAL BLACK', 'Zapatillas Servant Bones Total Black Negro'],
    ['LOITERS OFF WHITE', 'Zapatillas Servant Loiters Off White Beige'],
    ['LOITERS GREY', 'Zapatillas Servant Loiters Grey Gris'],
    ['NACK BLACK GUM', 'Zapatillas Servant Näck Black Gum Negro'],
    ['SV0701 NACK WHITE', 'Zapatillas Servant Näck White Blanco'],
  ])('%s', (d, t) => expect(tituloServant(d)).toBe(t));
});

describe('Servant: el remito sin talles', () => {
  const { entrega, avisos } = entregaDeRemitoServant(REMITO, '2026-12-04');
  it('arma la entrega con códigos SV, cantidades del remito y sin talles', () => {
    expect(entrega.renglones.map((r) => r.codigo)).toEqual(['SV0200', 'SV0201', 'SV0601', 'SV0603', 'SV0701', 'SV0703', 'SV0702']);
    expect(entrega.renglones.reduce((s, r) => s + r.cantidad, 0)).toBe(15);
    expect(entrega.renglones.every((r) => !r.talles.length && r.cantidadRemito === r.cantidad)).toBe(true);
    expect(entrega.documento).toMatchObject({ tipo: 'remito', numero: '00002-00000009' });
    expect(entrega.fecha).toBe('2026-12-03');
    expect(avisos.join(' ')).toMatch(/Talles que entraron/);
    expect(sinTalles(entrega)).toHaveLength(7);
  });
  it('sin talles no se carga: bloquea con el motivo, en la reposición y en el alta', () => {
    const e: EntregaFamily = { ...entrega, id: 'E-1', shopify: { fecha: '2026-12-04', codigos: { SV0200: [], SV0201: [] } } };
    const r = controlarEntregaFamily(e, null, [e], { sinRemito: true, costoEsperado: SERVANT.costoEsperado });
    const p: ProductoCarga = {
      id: 'gid://shopify/Product/1', titulo: 'Zapatillas Servant Bones Black White Negro Blanco', estado: 'ACTIVE', etiquetas: ['SV0200'],
      variantes: ['39', '40', '41'].map((t, i) => ({ id: `v${i}`, talle: t, sku: `SV0200%${t}`, inventoryItemId: `i${i}`, seguimiento: true, disponible: 1 })),
    };
    const estado: EstadoCarga = { locationId: 'L', posId: 'P', porCodigo: { SV0200: [p.id] }, familia: [], productos: { [p.id]: p } };
    const plan = planCargaFamily(r, estado, {}, SERVANT);
    const it0 = plan.items.find((x) => x.codigo === 'SV0200')!;
    expect(it0.estado).toBe('bloqueado');
    expect(it0.motivo).toMatch(/Talles que entraron/);
    expect(plan.items.find((x) => x.codigo === 'SV0201')!.motivo).toMatch(/Talles que entraron/);
  });
});

describe('Servant: «👟 Talles que entraron»', () => {
  const { entrega } = entregaDeRemitoServant(REMITO, '2026-12-04');
  const filas = entrega.renglones.map(filaDeRenglon);
  it('pasa lo escrito a talles; la cantidad es la suma; avisa si no es lo del remito', () => {
    const xs: FilaTalles[] = filas.map((f) => ({ ...f }));
    xs[0] = { ...xs[0], cantidades: { '42': '2', '44': '1', '40': '' } };
    xs[1] = { ...xs[1], cantidades: { '41': '2', '42': '2' } }; // remito 3, llegaron 4
    const { renglones, errores, avisos } = renglonesDeTalles(xs);
    expect(errores).toEqual([]);
    expect(renglones[0]).toMatchObject({ codigo: 'SV0200', cantidad: 3, cantidadRemito: 3, talles: [{ talle: '42', cantidad: 2 }, { talle: '44', cantidad: 1 }] });
    expect(renglones[1].cantidad).toBe(4);
    expect(avisos).toEqual(['SV0201: el remito dice 3 y escribiste 4. Se carga lo que escribiste.']);
    // Los que no se tocaron quedan con la cantidad del remito y sin talles.
    expect(renglones[2]).toMatchObject({ codigo: 'SV0601', cantidad: 2, talles: [] });
  });
  it('se puede agregar un artículo y quitar uno; rechaza códigos repetidos y cantidades inválidas', () => {
    const nuevo: FilaTalles = { codigo: 'sj0602', descripcion: 'LOITERS BLACK', lista: '$63.200', cantidades: { '39': '1' } };
    const ok = renglonesDeTalles([...filas.slice(1), nuevo]);
    expect(ok.errores).toEqual([]);
    expect(ok.renglones.map((r) => r.codigo)).not.toContain('SV0200');
    expect(ok.renglones.at(-1)).toMatchObject({ codigo: 'SV0602', precioMayor: 63200, cantidad: 1 });
    expect(ok.renglones.at(-1)!.cantidadRemito).toBeUndefined();
    expect(renglonesDeTalles([filas[0], { ...filas[0] }]).errores[0]).toMatch(/dos veces/);
    expect(renglonesDeTalles([{ ...filas[0], cantidades: { '40': 'x' } }]).errores[0]).toMatch(/no es una cantidad/);
    expect(renglonesDeTalles([{ codigo: 'SV0999', descripcion: '', lista: '', cantidades: {} }]).errores[0]).toMatch(/al menos un talle/);
  });
  it('con talles, la reposición suma en los talles elegidos', () => {
    const { renglones } = renglonesDeTalles([{ ...filas[0], cantidades: { '42': '2', '44': '1' } }]);
    const e: EntregaFamily = { ...entrega, id: 'E-2', renglones, shopify: { fecha: '2026-12-04', codigos: { SV0200: [] } } };
    const r = controlarEntregaFamily(e, null, [e], { sinRemito: true });
    const p: ProductoCarga = {
      id: 'gid://shopify/Product/1', titulo: 'Zapatillas Servant Bones Black White Negro Blanco', estado: 'ACTIVE', etiquetas: ['SV0200'],
      variantes: ['39', '40', '41', '42', '43', '44'].map((t, i) => ({ id: `v${i}`, talle: t, sku: `SV0200%${t}`, inventoryItemId: `i${i}`, seguimiento: true, disponible: i === 3 ? 0 : 1 })),
    };
    const plan = planCargaFamily(r, { locationId: 'L', posId: 'P', porCodigo: { SV0200: [p.id] }, familia: [], productos: { [p.id]: p } }, {}, SERVANT);
    expect(plan.sucursal).toBe(SUCURSAL_SERVANT);
    const a = plan.items[0].opciones[0].accion as ReposicionFamily;
    expect(plan.items[0].estado).toBe('listo');
    expect(a.lineas.map((l) => [l.talle, l.actual, l.suma])).toEqual([['42', 0, 2], ['44', 1, 1]]);
  });
});

describe('Servant: alta de un modelo nuevo', () => {
  it('SKU y código de barras como el escáner, costo lista − 15%, venta con 49%', () => {
    const op = altaServant({ codigo: 'SV0800', descripcion: 'BONES OFF WHITE', precioMayor: 64200, precioPublico: 0, cantidad: 3, talles: [{ talle: '40', cantidad: 1 }, { talle: '41', cantidad: 2 }] });
    const a = op.accion as AltaFamily;
    expect(op.bloqueo).toBeUndefined();
    expect(a).toMatchObject({ titulo: 'Zapatillas Servant Bones Off White Beige', vendor: 'Servant', productType: 'Calzado', precio: 129990, costo: 54570, precioEditable: true });
    expect(a.variantes).toEqual([{ talle: '40', sku: 'SV0800%40', barcode: 'SV0800%40', cantidad: 1 }, { talle: '41', sku: 'SV0800%41', barcode: 'SV0800%41', cantidad: 2 }]);
    expect(a.etiquetas).toContain('SV0800');
  });
  it('sin lista no se crea (no se inventa el costo)', () => {
    const op = altaServant({ codigo: 'SV0800', descripcion: 'BONES', precioMayor: 0, precioPublico: 0, cantidad: 1, talles: [{ talle: '40', cantidad: 1 }] });
    expect(op.bloqueo).toMatch(/precio de lista/);
  });
});

describe('Servant: escrita a mano', () => {
  it('una línea sin talles se puede guardar y completar después', () => {
    const { renglones, errores } = leerTextoEntregaFamily('Fecha 03/12/2026\nSV0200 3 Bones Black White');
    expect(errores).toEqual([]);
    expect(renglones[0]).toMatchObject({ codigo: 'SV0200', cantidad: 3, talles: [] });
  });
});
