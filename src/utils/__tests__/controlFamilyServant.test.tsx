// Servant (4-dic-2026): la solapa usa la pantalla de Ullua/Reef y el editor de talles.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ControlFamily from '../../ControlFamily';
import { TallesServant } from '../../TallesServant';
import { entregaDeRemitoServant } from '../servant';

describe('pantalla de Servant', () => {
  it('pide solo el remito (foto o PDF) y explica que los talles los escribe el empleado', () => {
    const html = renderToStaticMarkup(<ControlFamily prov="servant" />);
    expect(html).toMatch(/Nueva entrega de Servant/);
    expect(html).toMatch(/Remito \(foto o PDF\)/);
    expect(html).toMatch(/Talles que entraron/);
    expect(html).toMatch(/HINDISTRI S\.R\.L \(SERVANT\)/);
    expect(html).not.toMatch(/Lista de precios:|1,21|o factura/);
  });
  it('el editor muestra cada artículo con lo del remito y casilleros por talle', () => {
    const { entrega } = entregaDeRemitoServant({ numero: '1', fecha: '2026-12-03', dudas: [], renglones: [{ codigo: 'SV0200', descripcion: 'BONES BLACK WHITE', cantidad: 3 }] }, '2026-12-04');
    const html = renderToStaticMarkup(<TallesServant entrega={{ ...entrega, id: 'E', shopify: { fecha: '2026-12-04', codigos: { SV0200: [{ titulo: 'x', vendor: 'Servant', precios: [], costos: [], talles: ['39', '47'] }] } } }} ocupado={false} onGuardar={async () => true} onCancelar={() => {}} />);
    expect(html).toMatch(/value="SV0200"/);
    expect(html).toMatch(/aria-label="SV0200 talle 39"/);
    expect(html).toMatch(/aria-label="SV0200 talle 47"/); // talle que solo existe en Shopify
    expect(html).toMatch(/Agregar artículo/);
    expect(html).toMatch(/Guardar talles/);
  });
});
