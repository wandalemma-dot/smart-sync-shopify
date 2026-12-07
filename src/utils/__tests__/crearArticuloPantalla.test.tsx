// Pantalla «Crear artículo» (7-dic-2026): se dibuja sin Shopify y pide lo que falta antes de crear.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CrearArticulo from '../../CrearArticulo';

describe('pantalla Crear artículo', () => {
  it('muestra los campos, los tipos (con accesorios) y lo que falta; el botón empieza deshabilitado', () => {
    const html = renderToStaticMarkup(<CrearArticulo />);
    expect(html).toMatch(/Crear artículo/);
    expect(html).toMatch(/Accesorios \(talle único\)/);
    expect(html).toMatch(/<option value="Buzo">Buzo<\/option>/);
    expect(html).toMatch(/Elegí el tipo de artículo/);
    expect(html).toMatch(/Falta la foto: sin foto no se crea/);
    expect(html).toMatch(/PENDIENTE DE FOTOS/);
    expect(html).toMatch(/disabled=""[^>]*>🆕 Crear en Shopify/);
  });
});
