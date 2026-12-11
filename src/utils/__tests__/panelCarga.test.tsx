// Vista previa de la carga: en iD los artículos empiezan sin tildar (12-nov-2026, gax:
// «yo los voy seleccionando, así los voy controlando»). Family sigue con todo tildado.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NoEntraron, OrdenesQueSalen, PanelCarga } from '../../PanelCarga';
import type { PlanCarga } from '../cargaFamily';

const plan = {
  entregaId: 'F-1', locationId: 'gid://shopify/Location/9', posId: null, avisos: [], sucursal: 'DEPOSITO MARTINEZ',
  items: [{
    codigo: 'CTN0225003O', descripcion: 'Remera', unidades: 4, firma: 'f', estado: 'listo', motivo: '',
    opciones: [{ clave: 'repo:1', etiqueta: 'Sumar', avisos: [], accion: {
      tipo: 'reposicion', productoId: 'gid://shopify/Product/1', titulo: 'Remera Converse', etiquetar: false,
      lineas: [{ talle: 'M', inventoryItemId: 'gid://shopify/InventoryItem/1', actual: 1, suma: 3 }],
    } }],
  }],
} as unknown as PlanCarga;
const render = (sinTildar?: boolean) => renderToStaticMarkup(
  <PanelCarga plan={plan} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar={sinTildar} />);

describe('vista previa de la carga: casillas', () => {
  it('iD: empiezan destildadas y no hay nada para cargar hasta tildar', () => {
    const html = render(true);
    expect(html).not.toMatch(/checked/);
    expect(html).toMatch(/Tildá cada artículo a medida que lo controlás/);
    expect(html).toMatch(/\(0 de 1\)/);
    expect(html).toMatch(/sin tildar: no se carga/);
    expect(html).toMatch(/No hay nada elegido para cargar/);
  });
  it('Family: siguen tildadas como antes', () => {
    const html = render();
    expect(html).toMatch(/checked/);
    expect(html).toMatch(/1 reposición\(es\): 3 unidades/);
  });
});

describe('vista previa de la carga: vendido en iD (10-dic-2026, sin botones)', () => {
  const conVenta = (movibles: number) => ({
    ...plan, items: [{ ...plan.items[0], opciones: [{ ...plan.items[0].opciones[0], modoVenta: 'pasar', separarAplicado: false, movibles,
      separar: [{ talle: 'XXL', cantidad: 1, ordenes: [{ nombre: '#210855', cantidad: 1 }] }] }] }],
  }) as unknown as PlanCarga;
  const html = (p: PlanCarga) => renderToStaticMarkup(
    <PanelCarga plan={p} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar />);
  it('solo avisa que está vendido y que se pasa a Martínez, sin botones', () => {
    const h = html(conVenta(1));
    expect(h).toMatch(/Vendido en iD<\/strong>: XXL ×1 \(#210855\)\. <strong>Se pasa a Martínez\.<\/strong>/);
    expect(h).not.toMatch(/Separar: sale desde iD|Cargar y pasar la venta|cargarlo igual/);
  });
  it('si la preparación está en curso en iD, avisa que sale desde iD', () => {
    expect(html(conVenta(0))).toMatch(/no se puede pasar a Martínez, sale desde iD/);
  });
});

describe('órdenes de iD que ya pueden salir', () => {
  it('separa las que salen de las que esperan más de iD', () => {
    const h = renderToStaticMarkup(<OrdenesQueSalen ordenes={[
      { orden: '#210952', puede: true, pasa: true, llega: ['Remera Retro M (pasa a Martínez)'], faltan: [] },
      { orden: '#210837', puede: false, pasa: false, llega: ['Remera Patch S'], faltan: ['Remera Le Coq S'] },
    ]} />);
    expect(h).toMatch(/Ya pueden salir \(1\)/);
    expect(h).toMatch(/#210952<\/strong>: Remera Retro M \(pasa a Martínez\)/);
    expect(h).not.toMatch(/se prepara desde Martínez/);
    expect(h).toMatch(/Todavía no pueden salir \(1\)/);
    expect(h).toMatch(/falta de iD: Remera Le Coq S/);
    expect(renderToStaticMarkup(<OrdenesQueSalen ordenes={[]} />)).toBe('');
  });
});

describe('vista previa de la carga: cantidades a mano (gax, 12-nov-2026)', () => {
  const conTalles = { ...plan, items: [{ ...plan.items[0], talles: [{ talle: 'M', cantidad: 2, original: 1 }, { talle: 'L', cantidad: 3, original: 3 }] }] } as unknown as PlanCarga;
  const html = (onCantidad?: () => void) => renderToStaticMarkup(
    <PanelCarga plan={conTalles} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar onCantidad={onCantidad} />);
  it('muestra un casillero por talle con lo que vino, y marca lo cambiado', () => {
    const h = html(() => undefined);
    expect(h).toMatch(/Llegó para cargar/);
    expect(h).toMatch(/aria-label="Cantidad talle M"[^>]*value="2"|value="2"[^>]*aria-label="Cantidad talle M"/);
    expect(h).toMatch(/\(remito 1\)/);
    expect(h).not.toMatch(/\(remito 3\)/);
  });
  it('sin la función (Family) no se puede escribir', () => {
    expect(html()).not.toMatch(/Llegó para cargar/);
  });
});

describe('vista previa de la carga: talle de Shopify en iD (gax, 19-nov-2026)', () => {
  const conTalles = { ...plan, items: [{ ...plan.items[0], talles: [
    { talle: '12', cantidad: 6, original: 6, destino: '', enShopify: ['1', '2'], problema: 'no existe el talle 12 en Shopify' },
    { talle: 'L', cantidad: 3, original: 3, destino: 'L', destinoManual: false, enShopify: ['S', 'M', 'L'] },
    { talle: 'M', cantidad: 1, original: 1, destino: 'S', destinoManual: true, enShopify: ['S', 'M', 'L'] },
  ] }] } as unknown as PlanCarga;
  const html = (onTalleId?: () => void) => renderToStaticMarkup(
    <PanelCarga plan={conTalles} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar
      onCantidad={() => undefined} onTalleId={onTalleId} />);
  it('el talle que no existe se elige de los que tiene el producto (10-dic-2026: un talle por fila, siempre con el desplegable)', () => {
    const h = html(() => undefined);
    expect(h).toMatch(/aria-label="Talle de Shopify para 12"/);
    expect(h).toMatch(/¿qué talle\?<\/option><option value="1">1<\/option><option value="2">2<\/option>/);
    expect(h).toMatch(/no existe el talle 12 en Shopify/);
    expect(h).toMatch(/<th[^>]*>Talle que llegó<\/th><th[^>]*>Cantidad<\/th><th[^>]*>Talle en Shopify<\/th>/);
    expect(h).toMatch(/aria-label="Talle de Shopify para L"[^>]*><option value="S">S<\/option><option value="M">M<\/option><option value="L" selected="">/);
    expect(h).not.toMatch(/cambiar talle|→ en Shopify|Llegó para cargar/);
    expect(h).toMatch(/aria-label="Talle de Shopify para M"/);
    expect(h).toMatch(/\(a mano\)/);
  });
  it('sin la función (Distrinando o Family) no aparece', () => {
    expect(html()).not.toMatch(/Talle de Shopify para/);
  });
  it('Target (sin talle de Shopify) sigue con las cantidades en una línea', () => {
    expect(html()).toMatch(/Llegó para cargar/);
    expect(html()).not.toMatch(/Talle que llegó/);
  });
  it('iD: cada fila muestra cómo queda el stock de Martínez y no se repite abajo', () => {
    const uno = { ...conTalles, items: [{ ...conTalles.items[0], talles: [
      { talle: 'M', cantidad: 3, original: 3, destino: 'M', destinoManual: false, enShopify: ['S', 'M', 'L'] },
    ] }] } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={uno} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
      onCantidad={() => undefined} onTalleId={() => undefined} />);
    expect(h).toMatch(/<th[^>]*>Stock en Martínez<\/th>/);
    expect(h).toMatch(/<td[^>]*>1 → 4<\/td>/);
    expect(h).toMatch(/Se suma en «Remera Converse»\./);
    expect(h).not.toMatch(/Sumar en «/);
  });
  it('iD: el talle de calzado que no existe se muestra «talle nuevo» y «se crea» (10-dic-2026, gax, A13468C)', () => {
    const it0 = conTalles.items[0] as unknown as { opciones: { accion: Record<string, unknown> }[] };
    const nuevo = { ...conTalles, items: [{ ...conTalles.items[0], talles: [
      { talle: '4.5', cantidad: 1, original: 1, destino: '36', destinoManual: false, nuevo: true, enShopify: ['38', '39'] },
    ], opciones: [{ ...it0.opciones[0], accion: { ...it0.opciones[0].accion, lineas: [], crear: [{ talle: '36', sku: 'A13468C-36', suma: 1 }] } }] }] } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={nuevo} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
      onCantidad={() => undefined} onTalleId={() => undefined} />);
    expect(h).toMatch(/<option value="36" selected="">36 \(talle nuevo\)<\/option><option value="38">38<\/option>/);
    expect(h).toMatch(/no existe: se crea/);
    expect(h).toMatch(/talle nuevo con 1/);
    expect(h).not.toMatch(/¿qué talle\?/);
  });
});

describe('vista previa de la carga: packs de iD (gax, 13-nov-2026)', () => {
  const conPack = (pack?: object) => ({
    ...plan, items: [{ ...plan.items[0], codigo: 'LAN0122026P', descripcion: 'LCS SHORT SPORTY WRISTBAND BLA', unidades: 6,
      talles: [{ talle: 'TU', cantidad: 6, original: 6 }], ...(pack ? { pack } : {}) }],
  }) as unknown as PlanCarga;
  const html = (p: PlanCarga, onPack?: () => void) => renderToStaticMarkup(
    <PanelCarga plan={p} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar
      onCantidad={() => undefined} onPack={onPack} />);
  it('muestra cuántas unidades trae cada pack (editable), de dónde salió y el costo por unidad', () => {
    const h = html(conPack({ unidades: 6, fuente: 'lo dice el nombre en Shopify', lista: 28877, bonificacion: 10, costo: 4331.55 }), () => undefined);
    expect(h).toMatch(/Viene en packs de/);
    expect(h).toMatch(/aria-label="Unidades por pack"[^>]*value="6"|value="6"[^>]*aria-label="Unidades por pack"/);
    expect(h).toMatch(/unidades \(lo dice el nombre en Shopify\)/);
    expect(h).toMatch(/cada pack se carga como 6 unidades/);
    expect(h).toMatch(/Costo por unidad: lista \$ 28\.877,00 ÷ 6 − 10% = \$ 4\.331,55/);
    expect(h).toMatch(/Llegó para cargar \(en unidades\)/);
    expect(h).not.toMatch(/¿Viene en pack\?/);
    expect(h).not.toMatch(/volver a lo automático/);
  });
  it('escrito a mano: se puede volver a lo automático; con un 1, avisa que no viene en pack', () => {
    const h = html(conPack({ unidades: 1, fuente: 'lo escribiste a mano', manual: true }), () => undefined);
    expect(h).toMatch(/volver a lo automático/);
    expect(h).toMatch(/No viene en pack: se carga lo que dice el remito/);
  });
  it('sin pack, un botón chico para decir que viene en pack; en Family no aparece', () => {
    expect(html(conPack(), () => undefined)).toMatch(/¿Viene en pack\?/);
    expect(html(conPack(), () => undefined)).not.toMatch(/Viene en packs de/);
    expect(html(conPack())).not.toMatch(/Viene en pack/);
  });
});

describe('vista previa de la carga: Distrinando (13-nov-2026)', () => {
  const dis = {
    ...plan, items: [{
      ...plan.items[0], codigo: 'RBK1100231713', estado: 'bloqueado', motivo: 'Elegí la tabla de talle: hay talles que el proveedor no informa en la nota.', opciones: [],
      talles: [{ talle: 'US 4', cantidad: 6, original: 6, destino: '' }, { talle: 'US 5', cantidad: 9, original: 9, destino: '36', destinoManual: true, nuevo: true, sku: 'RBK1100231713-5' }],
      tabla: {
        elegida: '', actual: null, hace: true, avisos: ['Este producto no tiene tabla de talle: elegí una abajo y se la agrego al cargar.'],
        opciones: [{ clave: '', etiqueta: 'Elegí la tabla de talle…' }, { clave: '1', etiqueta: 'TABLA DE TALLE REEBOK 1' }, { clave: 'MUJER', etiqueta: 'TABLA DE TALLE REEBOK MUJER', bloqueo: 'no tiene el US 4' }],
      },
    }],
  } as unknown as PlanCarga;
  const html = renderToStaticMarkup(<PanelCarga plan={dis} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
    sinTildar onCantidad={() => undefined} onTabla={() => undefined} onDestino={() => undefined} />);
  it('muestra el desplegable de tabla, con las que no coinciden deshabilitadas, y el aviso', () => {
    expect(html).toMatch(/Tabla de talle/);
    expect(html).toMatch(/<option value="MUJER" disabled="">TABLA DE TALLE REEBOK MUJER \(no coincide\)/);
    expect(html).toMatch(/no tiene tabla de talle/);
    expect(html).toMatch(/No se pueden elegir: MUJER \(no tiene el US 4\)/);
  });
  it('al lado de cada talle, el talle de Shopify donde entra (editable)', () => {
    expect(html).toMatch(/aria-label="Talle de Shopify para US 5"[^>]*value="36"/);
    expect(html).toMatch(/\(a mano\)/);
    expect(html).toMatch(/aria-label="Talle de Shopify para US 4"[^>]*value=""/);
  });
  it('al lado del talle se ve el SKU (el que tiene o el que va a llevar)', () => {
    expect(html).toMatch(/>RBK1100231713-5<\/span>/);
    expect(html).toMatch(/se crea/);
  });
  it('los talles van en filas: uno por renglón, con pares, talle de Shopify, SKU y stock de Martínez (gax, 13-nov)', () => {
    const repo = {
      ...dis, items: [{
        ...dis.items[0], estado: 'listo', motivo: '', tabla: undefined,
        talles: [{ talle: 'US 11', cantidad: 10, original: 10, destino: '44', sku: '4066749645052' }, { talle: 'US 12', cantidad: 6, original: 6, destino: '46', sku: 'RBK1100033511-12', nuevo: true }],
        opciones: [{ clave: 'repo:1', etiqueta: 'Sumar', avisos: [], accion: {
          tipo: 'reposicion', productoId: 'gid://shopify/Product/1', titulo: 'Zapatillas Reebok Nano X3', etiquetar: false,
          lineas: [{ talle: '44', inventoryItemId: 'gid://shopify/InventoryItem/1', actual: 1, suma: 10 }],
          crear: [{ talle: '46', sku: 'RBK1100033511-12', suma: 6 }],
        } }],
      }],
    } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={repo} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
      onCantidad={() => undefined} onTabla={() => undefined} onDestino={() => undefined} />);
    expect(h.match(/<tr>/g)?.length).toBe(3);
    expect(h).toMatch(/Stock en Martínez/);
    expect(h).toMatch(/<strong>US 11<\/strong><\/td>.*?1 → 11<\/td>/);
    expect(h).toMatch(/<strong>US 12<\/strong><\/td>.*?talle nuevo con <!-- -->6<\/td>|<strong>US 12<\/strong><\/td>.*?talle nuevo con 6<\/td>/);
    expect(h).toMatch(/Se suma en «Zapatillas Reebok Nano X3»\./);
    expect(h).not.toMatch(/🔁|✏️|🆕|✅ Margen/);
    expect(h).toMatch(/＋ Agregar talle/);
  });
  it('el SKU se puede escribir o escanear, el talle agregado se puede quitar y el artículo sacarse de la carga', () => {
    const conExtra = { ...dis, items: [{ ...dis.items[0], talles: [...(dis.items[0].talles ?? []), { talle: 'US 6', cantidad: 1, original: 0, destino: '37', sku: '4066700000000', skuManual: true }] }] } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={conExtra} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
      sinTildar onCantidad={() => undefined} onTabla={() => undefined} onDestino={() => undefined} onSku={() => undefined} onQuitarTalle={() => undefined} onQuitar={() => undefined} />);
    expect(h).toMatch(/aria-label="SKU de US 5"[^>]*value="RBK1100231713-5"|value="RBK1100231713-5"[^>]*aria-label="SKU de US 5"/);
    expect(h).toMatch(/\(nuevo SKU\)/);
    expect(h.match(/>Quitar<\/button>/g)).toHaveLength(1);
    expect(h).toMatch(/Sacar de la carga \(no llegó\)/);
    const sacado = renderToStaticMarkup(<PanelCarga plan={{ ...conExtra, quitados: [dis.items[0].codigo] } as PlanCarga} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined}
      sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar onCantidad={() => undefined} onDestino={() => undefined} onQuitar={() => undefined} onMailSolo={() => undefined} />);
    expect(sacado).toMatch(/sacado de la carga: no llegó/);
    expect(sacado).toMatch(/Volver a agregarlo/);
    expect(sacado).toMatch(/Armar el mail de lo que no llegó/);
    expect(sacado).not.toMatch(/Talle que llegó/);
  });
  it('se puede agregar un talle que no está en el remito', () => {
    expect(html).toMatch(/＋ Agregar talle/);
  });
  it('un talle corrido muestra cómo se llama hoy y la lista de talles que se renombran (gax: «el SKU manténelo»)', () => {
    const corrido = {
      ...dis, items: [{
        ...dis.items[0], estado: 'listo', motivo: '', tabla: undefined,
        talles: [{ talle: 'US 11', cantidad: 2, original: 2, destino: '43', destinoManual: true, renombra: '44', sku: 'RBK110S232647-11' }],
        opciones: [{ clave: 'repo:1', etiqueta: 'Sumar', avisos: [], accion: {
          tipo: 'reposicion', productoId: 'gid://shopify/Product/1', titulo: 'Zapatillas Reebok Nano Classic', etiquetar: false,
          lineas: [{ talle: '43', inventoryItemId: 'gid://shopify/InventoryItem/1', actual: 1, suma: 2 }],
          renombrar: [{ id: 'v1', talle: '44', nuevo: '43', sku: 'RBK110S232647-11' }, { id: 'v3', talle: '46.5', nuevo: '45', sku: 'RBK110S232647-12.5' }],
        } }],
      }],
    } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={corrido} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="DEPOSITO MARTINEZ" explicacion=""
      onCantidad={() => undefined} onTabla={() => undefined} onDestino={() => undefined} />);
    expect(h).toMatch(/\(hoy 44\)/);
    expect(h).toMatch(/1 → 3<\/td>/);
    expect(h).toMatch(/Talles que se renombran en Shopify \(mismo SKU y stock\): 44 → 43 \(RBK110S232647-11\) · 46.5 → 45 \(RBK110S232647-12.5\)/);
  });
});

describe('iD: productos pedidos que no entraron (17-nov-2026, gax)', () => {
  it('lista lo que no entró y las ventas que lo esperan, para atención al cliente', () => {
    const items = [{ codigo: 'A10516C', descripcion: 'CHUCK', talle: '070', talleShopify: '39', unidades: 2, nota: 'N° 2595', producto: 'Zapatillas Converse Chuck Taylor Negro', ordenes: [{ nombre: '#210900', cantidad: 2 }] }];
    const h = renderToStaticMarkup(<NoEntraron items={items} factura="0011-1" />);
    expect(h).toMatch(/Productos pedidos que no entraron \(2 u\.\): a revisión/);
    expect(h).toMatch(/Avisá a atención al cliente para solucionar esta venta/);
    expect(h).toMatch(/talle 39/);
    expect(h).toMatch(/#210900 ×2/);
    expect(h).toMatch(/Copiar para atención al cliente/);
    // En la vista previa de la carga también se ve.
    expect(renderToStaticMarkup(<PanelCarga plan={{ ...plan, noEntraron: items }} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined}
      sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar />)).toMatch(/no entraron/);
    expect(renderToStaticMarkup(<NoEntraron items={[]} factura="" />)).toBe('');
  });
});

describe('vista previa de la carga: colores de Target (20-nov-2026)', () => {
  const alta = (color: string, n: number) => ({ tipo: 'alta', titulo: `Gorra Reebok T3 ${color}`, productType: 'Gorra', etiquetas: ['Target', '60028', color], gramos: 200,
    precio: 30300, costo: 12510, opcion: 'Title', variantes: [{ talle: 'Default Title', sku: `60028-${color.toUpperCase()}`, cantidad: n }] });
  const base = { codigo: '60028', descripcion: 'Cap Reebok T3', unidades: 16, firma: 'f', talles: [{ talle: 'u.', cantidad: 16, original: 16 }] };
  const conPlan = (items: unknown[]) => renderToStaticMarkup(
    <PanelCarga plan={{ ...plan, items } as unknown as PlanCarga} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined}
      sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar onColores={() => undefined} />);

  it('sin colores: botón para decir que viene en varios colores', () => {
    const html = conPlan([{ ...base, estado: 'listo', motivo: '', coloresPosibles: [], opciones: [{ clave: 'alta', etiqueta: 'Crear', avisos: [], accion: alta('', 16) }] }]);
    expect(html).toMatch(/Viene en varios colores/);
  });

  it('con colores: una fila por color, a qué producto va y si la suma da lo que llegó', () => {
    const partes = [{ color: 'Negro', accion: alta('Negro', 10) }, { color: 'Blanco', accion: alta('Blanco', 6) }];
    const html = conPlan([{ ...base, estado: 'listo', motivo: '', coloresPosibles: [],
      colores: [{ color: 'Negro', cantidad: 10, sku: '60028-NEGRO', nuevo: true }, { color: 'Blanco', cantidad: 6, sku: '60028-BLANCO', nuevo: true }],
      opciones: [{ clave: 'colores', etiqueta: 'Un producto por color', avisos: [], accion: partes[0].accion, partes, tituloBase: 'Gorra Reebok T3' }] }]);
    expect(html).toMatch(/Colores/);
    expect(html.replace(/<!-- -->/g, "")).toMatch(/nuevo «Gorra Reebok T3 Negro» · SKU 60028-NEGRO/);
    expect(html.replace(/<!-- -->/g, "")).toMatch(/Suman 16 de 16 u\. ✓/);
    expect(html).toMatch(/Agregar color/);
    expect(html).not.toMatch(/Crear producto nuevo:/);
  });

  it('si no da lo que llegó, dice cuántas faltan', () => {
    const html = conPlan([{ ...base, estado: 'bloqueado', motivo: 'Los colores suman 12 u. y llegaron 16 u.: faltan 4.', coloresPosibles: [], opciones: [],
      colores: [{ color: 'Negro', cantidad: 12, sku: '60028-NEGRO', nuevo: true }] }]);
    expect(html.replace(/<!-- -->/g, "")).toMatch(/Suman 12 de 16 u\. · faltan 4/);
  });
});

describe('vista previa de la carga: remito sin talles (21-nov-2026, gax: LAN0122012P)', () => {
  it('el artículo bloqueado muestra los casilleros de los talles de Shopify para escribir', () => {
    const bloqueado = { ...plan, items: [{ codigo: 'LAN0122012P', descripcion: 'LCS LOGO TRIPACK', unidades: 0, firma: 'f', estado: 'bloqueado', opciones: [],
      motivo: 'El remito no dice los talles: escribí arriba cuántas unidades llegaron de cada talle (el remito dice 12 u. (2 packs de 6)).',
      talles: [{ talle: '1', cantidad: 0, original: 0 }, { talle: '2', cantidad: 0, original: 0 }] }] } as unknown as PlanCarga;
    const h = renderToStaticMarkup(<PanelCarga plan={bloqueado} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined}
      sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar onCantidad={() => undefined} />);
    expect(h).toMatch(/aria-label="Cantidad talle 1"/);
    expect(h).toMatch(/aria-label="Cantidad talle 2"/);
    expect(h).toMatch(/El remito no dice los talles/);
    expect(h).not.toMatch(/\(remito 0\)/);
  });
});

// Foto obligatoria (4-dic-2026, gax): el producto nuevo muestra «Agregar foto» y, sin foto, no se carga.
describe('vista previa de la carga: foto del producto nuevo', () => {
  const conAlta = {
    entregaId: 'E-1', locationId: 'gid://shopify/Location/9', posId: null, avisos: [], sucursal: 'ULLUA',
    items: [{
      codigo: 'SJ0200', descripcion: 'BONES BLACK WHITE', unidades: 3, firma: 'f', estado: 'listo', motivo: '',
      opciones: [{ clave: 'alta', etiqueta: 'Crear', avisos: [], accion: {
        tipo: 'alta', titulo: 'Remera Bones Negro Blanco', productType: 'Remera', etiquetas: ['SJ0200'], gramos: 300, precio: 39999, costo: 17000,
        variantes: [{ talle: 'M', sku: 'SJ0200M', cantidad: 3 }],
      } }],
    }, plan.items[0]],
  } as unknown as PlanCarga;
  it('pide la foto del nuevo, avisa que no se carga y la reposición no pide foto', () => {
    const html = renderToStaticMarkup(<PanelCarga plan={conAlta} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="ULLUA" explicacion="" />);
    expect(html).toMatch(/Agregar foto/);
    expect(html.match(/Agregar foto/g)).toHaveLength(1);
    expect(html).toMatch(/Obligatoria: sin foto este producto no se crea/);
    expect(html).toMatch(/SJ0200 es un producto nuevo y no tiene foto: no se carga hasta agregarla/);
    expect(html).toMatch(/0 nuevo|1 reposición/);
  });
});

describe('talle ya cargado antes de liberar la marca (5-dic-2026, gax)', () => {
  it('muestra el candado y no deja editar la cantidad', () => {
    const plan = {
      entregaId: 'F-0016-00006539', locationId: 'loc', posId: null, avisos: [],
      items: [{ codigo: '2510692', descripcion: 'Short', unidades: 4, firma: 'f', estado: 'listo', motivo: '',
        talles: [{ talle: 'L', cantidad: 4, original: 4 }, { talle: 'XL', cantidad: 0, original: 2, yaCargado: { cargado: 2, queda: 0, cuando: '04/12', dudosa: false } }],
        opciones: [{ clave: 'repo:1', etiqueta: 'Sumar', avisos: [], accion: { tipo: 'reposicion', productoId: 'p', titulo: 'Short', etiquetar: false,
          lineas: [{ talle: 'L', inventoryItemId: 'i', actual: 0, suma: 4 }] } }] }],
    } as unknown as PlanCarga;
    const html = renderToStaticMarkup(<PanelCarga plan={plan} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined}
      sucursal="DEPOSITO MARTINEZ" explicacion="" sinTildar onCantidad={() => undefined} />);
    expect(html).toMatch(/🔒 ya cargado ×2 el 04\/12/);
    expect(html).toMatch(/aria-label="Cantidad talle L"/);
    expect(html).not.toMatch(/aria-label="Cantidad talle XL"/);
  });
});

describe('marketplaces: talles en filas (11-dic-2026, gax: «como hicimos con iD»)', () => {
  const famPlan = {
    entregaId: 'E-1', locationId: 'gid://shopify/Location/5', posId: null, avisos: [], sucursal: 'FAMILYARG',
    items: [
      { codigo: 'BFRMCSI01', descripcion: 'REMERA IRON NEGRO', unidades: 7, firma: 'f1', estado: 'listo', motivo: '',
        opciones: [{ clave: 'repo:1', etiqueta: 'Sumar', avisos: [], accion: {
          tipo: 'reposicion', productoId: 'gid://shopify/Product/1', titulo: 'Remera Iron Negro', etiquetar: false,
          lineas: [
            { talle: 'XL', inventoryItemId: 'i4', actual: 0, suma: 1 },
            { talle: 'S', inventoryItemId: 'i1', actual: 0, suma: 1 },
            { talle: 'L', inventoryItemId: 'i3', actual: 1, suma: 2 },
            { talle: 'M', inventoryItemId: 'i2', actual: null, suma: 2 },
          ],
        } }] },
      { codigo: 'BFRMCSA10', descripcion: 'REMERA ARMOR COCOA', unidades: 3, firma: 'f2', estado: 'listo', motivo: '',
        opciones: [{ clave: 'alta', etiqueta: 'Crear', avisos: [], accion: {
          tipo: 'alta', titulo: 'Remera Armor Cocoa', productType: 'Remera', etiquetas: ['BFRMCSA10'], gramos: 300, precio: 39000, costo: 16575,
          variantes: [{ talle: 'XXL', sku: 'BFRMCSA10.XXL', cantidad: 1 }, { talle: 'S', sku: 'BFRMCSA10.S', cantidad: 2 }],
        } }] },
    ],
  } as unknown as PlanCarga;
  const ver = (filas?: boolean) => renderToStaticMarkup(
    <PanelCarga plan={famPlan} ocupado={false} onConfirmar={() => undefined} onCancelar={() => undefined} sucursal="FAMILYARG" explicacion="" tallesEnFilas={filas} />);

  it('un talle por fila, ordenados, con cómo queda el stock', () => {
    const html = ver(true);
    expect(html).toMatch(/Stock en FAMILYARG/);
    const iron = html.slice(html.indexOf('BFRMCSI01'), html.indexOf('BFRMCSA10'));
    const orden = [...iron.matchAll(/<tr><td[^>]*><strong>([^<]+)<\/strong>/g)].map((m) => m[1]);
    expect(orden).toEqual(['S', 'M', 'L', 'XL']);
    expect(iron).toMatch(/0 → 1/);
    expect(iron).toMatch(/alta con 2/);
    expect(iron).toMatch(/1 → 3/);
    expect(iron).toMatch(/Se suma en «Remera Iron Negro»\./);
    expect(iron).not.toMatch(/Sumar en/);
    const armor = html.slice(html.indexOf('BFRMCSA10'));
    expect([...armor.matchAll(/<tr><td[^>]*><strong>([^<]+)<\/strong>/g)].map((m) => m[1])).toEqual(['S', 'XXL']);
    expect(armor).toMatch(/nuevo con 2/);
    expect(armor).not.toMatch(/S:2/);
  });

  it('sin la opción, como antes (una línea)', () => {
    const html = ver();
    expect(html).toMatch(/Sumar en «Remera Iron Negro»: XL 0→1/);
    expect(html).toMatch(/XXL:1 S:2/);
    expect(html).not.toMatch(/Stock en FAMILYARG/);
  });
});
