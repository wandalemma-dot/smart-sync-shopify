// ============================================================================
// LECTURA DE LA FOTO DEL REMITO (11-nov-2026, pedido de gax)
// ----------------------------------------------------------------------------
// La usa api/leer-remito.js. Pasa la foto a texto (código, talles y cantidades)
// para compararla con la factura. Con tipo 'entrega' lee la planilla de Family
// (también descripción y precios); con tipo 'factura', la factura en papel de Target (19-nov-2026). No decide nada: solo transcribe. Lo que no se
// lee bien vuelve en «dudas» y la usuaria lo corrige en pantalla antes de usarlo.
// La foto no se guarda. SOLO LECTURA: no toca Shopify ni la base.
// Costo aproximado: US$ 0,01–0,03 por foto con el modelo por defecto.
// ============================================================================
import Anthropic from '@anthropic-ai/sdk';
import { claveEnv } from './secretos.js';

export const MODELO_POR_DEFECTO = 'claude-sonnet-5-5'; // el mismo que eligió gax para el asistente
const MEDIOS = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FOTOS = 5;
/** Errores propios (se muestran tal cual); los de la API se muestran genéricos. */
const falla = (msg) => Object.assign(new Error(msg), { propio: true });
const MAX_BASE64 = 1_500_000; // por foto (~1,1 MB): el navegador la achica antes

const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['numero', 'fecha', 'renglones', 'dudas'],
  properties: {
    numero: { type: 'string', description: 'Número del remito tal como está impreso, o vacío.' },
    fecha: { type: 'string', description: 'Fecha del remito en formato AAAA-MM-DD, o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['codigo', 'cantidad', 'talles'],
        properties: {
          codigo: { type: 'string' },
          cantidad: { type: 'number', description: 'Total de unidades del artículo.' },
          talles: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['talle', 'cantidad'],
              properties: {
                talle: { type: 'string' },
                cantidad: { type: 'number', description: 'Cantidad impresa del talle.' },
              },
            },
          },
        },
      },
    },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES = `Transcribí este remito de un proveedor de calzado e indumentaria (puede venir en varias fotos: son páginas del mismo remito).
Por cada artículo devolvé:
- codigo: el código de artículo exacto como está impreso (por ejemplo 571818C, A12744C, LFO0125084, RBK110S236105). Sin el talle.
  Si el código viene partido en dos columnas (modelo y color, por ejemplo RBKLIP15 y RBKGY2120), escribilos juntos con guion: RBKLIP15-RBKGY2120.
  Si el código trae un agregado después de «---» (por ejemplo RBK1100225417---M12U 5/7,5 (3441)), escribí solo lo de antes: RBK1100225417.
- talles: cada talle con su cantidad, tal como figura (por ejemplo 5.0, 5.5, 10.0, 040, S, M, XL, TU). Si el artículo no detalla talles, lista vacía.
- cantidad: el total del artículo tal como está impreso (si son packs, la cantidad de packs; no la conviertas a pares).
También el número de remito y la fecha (AAAA-MM-DD) si se leen.
Reglas:
- No corrijas, no completes y no adivines. Si un código, talle o cantidad no se lee con seguridad, transcribí lo más probable y explicalo en «dudas» (código y qué no se lee).
- Si el total impreso de un artículo no coincide con la suma de sus talles, anotalo en «dudas».
- Ignorá firmas y sellos. Las marcas a mano no cambian la cantidad impresa.
- Las marcas a mano (tildes, cruces, «NO», números como «-1» con o sin flecha) NO cambian nada: anotalas en «dudas» indicando el código y, si se ve, el talle al que apuntan.
- Si hay una «cantidad total» o «total de unidades» impresa, compará con la suma de los artículos y anotá en «dudas» si no coincide.
- Remitos de Target y sus empresas (Tendence, Bag Company, All Brands): la columna DESPACHO ADUANA (por ejemplo 25001IC04213695-U) NO es el código. El código es el número al principio de la descripción: «16043 - Mochila Camping Discovery T2» → 16043. La foto puede estar girada.`;

// Planilla «ENTREGA MERCADERIA» de Family (11-nov-2026): además de talles trae precios.
const ESQUEMA_ENTREGA = {
  type: 'object',
  additionalProperties: false,
  required: ['fecha', 'renglones', 'dudas'],
  properties: {
    fecha: { type: 'string', description: 'Fecha de la planilla en formato AAAA-MM-DD, o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['codigo', 'descripcion', 'precioMayor', 'precioPublico', 'cantidad', 'talles'],
        properties: {
          codigo: { type: 'string' },
          descripcion: { type: 'string', description: 'Artículo, modelo, corte y color, tal como figuran.' },
          precioMayor: { type: 'number', description: 'Precio por mayor, sin símbolos (0 si no figura).' },
          precioPublico: { type: 'number', description: 'Precio público, sin símbolos (0 si no figura).' },
          cantidad: { type: 'number', description: 'TOTAL impreso del artículo.' },
          talles: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['talle', 'cantidad'],
              properties: { talle: { type: 'string' }, cantidad: { type: 'number' } },
            },
          },
        },
      },
    },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_ENTREGA = `Transcribí esta planilla de entrega de mercadería de un proveedor de indumentaria (la foto puede estar girada; puede venir en varias fotos).
Columnas habituales: CODIGO, ARTICULO, MODELO, CORTE, COLOR, PRECIOXMAYOR, PRECIO PUBLICO, una columna por talle (S, M, L, XL, 2XL, 3XL…) y TOTAL.
Por cada artículo devolvé:
- codigo: exacto como está impreso (por ejemplo SHBSPEC, GSKPT23).
- descripcion: artículo, modelo, corte y color, en ese orden, como figuran.
- precioMayor y precioPublico: como número, sin $ ni separadores de miles ($34,500.00 → 34500).
- Si la planilla trae una columna PRECIO C/DESC (precio por mayor con descuento, por ejemplo en Black Friday), precioMayor es ESE precio, no el PRECIOXMAYOR de lista.
- talles: cada talle con su cantidad; las celdas vacías no van.
- cantidad: el TOTAL impreso del artículo.
También la fecha de la planilla (AAAA-MM-DD) si se lee.
Reglas:
- No corrijas, no completes y no adivines. Si algo no se lee con seguridad, transcribí lo más probable y explicalo en «dudas» (código y qué no se lee).
- Si el TOTAL impreso no coincide con la suma de los talles, anotalo en «dudas».
- Ignorá firmas y sellos; las marcas a mano anotalas en «dudas».`;

// Factura de Target y sus empresas (19-nov-2026, gax): llegan en papel. Se transcribe la foto y las cuentas
// (renglones, bonificación, IVA, total) se controlan en la app (target.ts): lo que no cierra se avisa.
const ESQUEMA_FACTURA = {
  type: 'object',
  additionalProperties: false,
  required: ['empresa', 'numero', 'fecha', 'pedido', 'renglones', 'subtotal', 'bonificacionPct', 'bonificacion', 'neto', 'percepciones', 'iva', 'total', 'dudas'],
  properties: {
    empresa: { type: 'string', description: 'Razón social que emite la factura (por ejemplo TARGET, TENDENCE S.R.L., BAG COMPANY S.R.L., ALL BRANDS S.R.L.).' },
    numero: { type: 'string', description: 'Número de factura tal como está impreso (por ejemplo A000300172534).' },
    fecha: { type: 'string', description: 'Fecha de la factura en formato AAAA-MM-DD, o vacío.' },
    pedido: { type: 'string', description: 'El número que figura con «P» debajo de «I.V.A.» (por ejemplo 211313), o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cantidad', 'codigo', 'descripcion', 'unidad', 'precioUnitario', 'importe'],
        properties: {
          cantidad: { type: 'number' },
          codigo: { type: 'string', description: 'El número al principio de la descripción (16043 en «16043 - Mochila Camping Discovery T2»). No el despacho de aduana.' },
          descripcion: { type: 'string', description: 'La descripción sin el código (Mochila Camping Discovery T2).' },
          unidad: { type: 'string', description: '«Unidad», «x Par», etc., tal como figura.' },
          precioUnitario: { type: 'number', description: 'P. UNITARIO, sin $ ni separadores de miles.' },
          importe: { type: 'number', description: 'IMPORTE del renglón.' },
        },
      },
    },
    subtotal: { type: 'number', description: 'Primer importe del pie: la suma de los renglones.' },
    bonificacionPct: { type: 'number', description: 'Porcentaje de bonificación del pie (10,00 → 10). 0 si no hay.' },
    bonificacion: { type: 'number', description: 'Importe de la bonificación.' },
    neto: { type: 'number', description: 'Subtotal menos la bonificación (el importe sobre el que se calcula el IVA).' },
    percepciones: { type: 'number', description: 'Suma de las percepciones de ingresos brutos (IBB CABA, IBB MISIONES…). 0 si son 0.' },
    iva: { type: 'number', description: 'Importe del IVA (el que está al lado de 21,00).' },
    total: { type: 'number', description: 'Total de la factura.' },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_FACTURA = `Transcribí esta factura de un proveedor de accesorios (puede venir en varias fotos: son páginas de la misma factura; la foto puede estar girada).
Columnas de los renglones: CANTIDAD | DESPACHO ADUANA | DESCRIPCION («16043 - Mochila Camping Discovery T2») | unidad («Unidad», «x Par») | P. UNITARIO | IMPORTE.
- El código es el número al principio de la descripción (16043), NO el despacho de aduana (25001IC04213695-U).
- Números sin $ ni separadores de miles: 49.900,00 → 49900; 2.478.400,00 → 2478400.
Pie de la factura (de arriba hacia abajo, a la derecha): subtotal; a su izquierda el porcentaje de bonificación (10,00) y a la derecha su importe; el neto;
las percepciones de ingresos brutos (IBB CABA, IBB MISIONES; suelen ser 0,00); otra vez el neto; a la izquierda 21,00 y a la derecha el IVA; el total.
Reglas:
- No corrijas, no completes y no adivines. Si algo no se lee con seguridad, transcribí lo más probable y explicalo en «dudas».
- No hagas cuentas para completar lo que no se lee: la app las controla.
- Ignorá firmas, sellos y marcas a mano (anotalas en «dudas» si parecen importantes).`;

// Ullua (19-nov-2026, gax): marketplace (Thrasher, Spitfire, DTS). Trae un REMITO (precios CON IVA) o una
// FACTURA (precios SIN IVA). El precio es el de la CURVA entera y la curva está en la descripción
// («CURVA S1 M2 L3 XL2»). La app divide por 1,21 (remito) y por las unidades de la curva (ullua.ts).
const ESQUEMA_ULLUA = {
  type: 'object',
  additionalProperties: false,
  required: ['tipo', 'numero', 'fecha', 'remito', 'renglones', 'subtotal', 'iva', 'total', 'dudas'],
  properties: {
    tipo: { type: 'string', enum: ['remito', 'factura'], description: 'remito si dice REMITO (documento no válido como factura); factura si dice FACTURA.' },
    numero: { type: 'string', description: 'Número del comprobante tal como está impreso (por ejemplo 0001-00007680).' },
    fecha: { type: 'string', description: 'Fecha del comprobante en formato AAAA-MM-DD, o vacío.' },
    remito: { type: 'string', description: 'En una factura, el número de remito que menciona («REMITO: 7680»), o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['codigo', 'descripcion', 'cantidad', 'precio', 'total'],
        properties: {
          codigo: { type: 'string', description: 'Código del artículo tal cual (580580C, 5101-A80C, 251451).' },
          descripcion: { type: 'string', description: 'La descripción COMPLETA tal como está impresa, incluida la curva («CURVA S1 M2 L3 XL2»), aunque esté cortada.' },
          cantidad: { type: 'number', description: 'Cantidad del renglón (curvas o unidades), tal como figura.' },
          precio: { type: 'number', description: 'Precio unitario del renglón, sin $ ni separadores de miles.' },
          total: { type: 'number', description: 'Importe total del renglón.' },
          grupos: {
            type: 'array',
            description: 'Notas a mano que reparten ESTE renglón por colores (unidas a él con una llave o flecha). Vacío si no hay.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['grupo', 'curva', 'total', 'colores'],
              properties: {
                grupo: { type: 'string', enum: ['mujer', 'hombre', ''], description: 'mujer si dice DAMA o MUJER; hombre si dice HOMBRE; vacío si no dice.' },
                curva: { type: 'string', description: 'La curva escrita a mano como talle y cantidad: «1 2 2 1» sobre «S M L XL» → «S1 M2 L2 XL1». Vacío si no está.' },
                total: { type: 'number', description: 'El total escrito para el grupo («DAMA 60» → 60), o 0.' },
                colores: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['color', 'curvas'],
                    properties: {
                      color: { type: 'string', description: 'El color tal cual, en castellano («Verde militar», «Rosa fucsia»).' },
                      curvas: { type: 'number', description: 'El número escrito al lado del color («Negro 3», «Blanco (2)»), o 0 si no tiene número.' },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    subtotal: { type: 'number', description: 'Subtotal (sin IVA) del pie, o 0 si no hay.' },
    iva: { type: 'number', description: 'Importe del IVA del pie, o 0 si no hay.' },
    total: { type: 'number', description: 'Total del comprobante.' },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_ULLUA = `Transcribí este comprobante (remito o factura) de Ullua (Thrasher, Spitfire, DTS). Puede venir en varias fotos: son páginas del mismo comprobante; la foto puede estar girada.
Columnas de los renglones: código | descripción | cantidad | precio unitario | importe.
- La descripción va COMPLETA, con la curva tal como está impresa («SP HOODIE OG CLASSIC MELANGE CURVA S1 M2 L3 XL2»). Si está cortada por el ancho de la columna, transcribí lo que se ve, sin completarla.
- Números sin $ ni separadores de miles: 484.000,00 → 484000.
- En la factura, el pie trae subtotal, IVA 21% y total; si menciona un remito («REMITO: 7680»), anotalo.
Reglas:
- No corrijas, no completes y no adivines. Si algo no se lee con seguridad, transcribí lo más probable y explicalo en «dudas» (código y qué no se lee).
- No hagas cuentas para completar lo que no se lee: la app las controla.
- Ignorá firmas y sellos; las demás marcas a mano anotalas en «dudas».
Colores escritos a mano (18-dic-2026): a veces debajo de la tabla escriben a mano cómo viene un renglón por colores, unido al renglón con una llave o flecha. Transcribilo en «grupos» de ESE renglón (si no está unido a ninguno y hay un solo renglón de ropa, ponelo en ese):
- Un grupo por bloque: DAMA o MUJER → «mujer»; HOMBRE → «hombre»; sin título → vacío. Si una línea separa los bloques, son dos grupos.
- La curva del bloque está escrita como números arriba de los talles («1 2 2 1» sobre «S M L XL»): va como «S1 M2 L2 XL1». El número al lado del título («DAMA 60») es el total del grupo.
- Cada color con su número de curvas: «Blanco (2)» → 2, «Negro 3» → 3, «Amarillo 1» → 1. Si un color no tiene número, curvas 0 (no lo inventes).
- El color tal cual, sin el guion del principio («-Verde militar 1» → «Verde militar»). Si algo no se lee, explicalo en «dudas».`;

// Reef (26-nov-2026, gax): remito de NEW ARRECIFE. Código | Descripción | Cantidad | Talles, SIN precios. El precio
// y la curva salen de la lista de precios de Reef que se guarda en la app (reef.ts).
const ESQUEMA_REEF = {
  type: 'object',
  additionalProperties: false,
  required: ['numero', 'fecha', 'renglones', 'dudas'],
  properties: {
    numero: { type: 'string', description: 'Número del remito tal como está impreso (por ejemplo 0067-00003073).' },
    fecha: { type: 'string', description: 'Fecha del remito en formato AAAA-MM-DD, o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['codigo', 'descripcion', 'cantidad', 'talles'],
        properties: {
          codigo: { type: 'string', description: 'Código del artículo, solo los números (27112279).' },
          descripcion: { type: 'string', description: 'La descripción tal como está impresa.' },
          cantidad: { type: 'number', description: 'Cantidad (unidades o pares) del renglón.' },
          talles: { type: 'string', description: 'Lo que dice la columna Talles, tal cual (por ejemplo «040 041 042 043 044 045»), o vacío.' },
        },
      },
    },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_REEF = `Transcribí este remito de NEW ARRECIFE (marca Reef). Puede venir en varias fotos: son páginas del mismo remito; la foto puede estar girada.
Columnas de los renglones: Código | Descripción | Cantidad | Talles. No trae precios.
- El código son los números del principio del renglón (27112279); el guion que lo sigue no es parte del código.
- La columna Talles se transcribe tal cual, en el mismo orden («040 041 042 043 044 045»).
- Recorré todos los renglones, también el primero y el último, aunque la foto esté girada o con reflejo.
Reglas:
- No corrijas, no completes y no adivines. Si algo no se lee con seguridad, transcribí lo más probable y explicalo en «dudas» (código y qué no se lee).
- Ignorá firmas y sellos; las marcas a mano anotalas en «dudas».`;

// Servant (4-dic-2026, gax): remito de COMERCIALIZADORA HINDISTRI escrito A MANO. Solo CANT. y DESCRIPCION
// («SV0200 BONES BLACK WHITE»), sin talles ni precios. Los talles los escribe el empleado en la app (servant.ts).
const ESQUEMA_SERVANT = {
  type: 'object',
  additionalProperties: false,
  required: ['numero', 'fecha', 'renglones', 'dudas'],
  properties: {
    numero: { type: 'string', description: 'Número del remito tal como está impreso (por ejemplo 00002-00000009).' },
    fecha: { type: 'string', description: 'Fecha del remito en formato AAAA-MM-DD, o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['codigo', 'descripcion', 'cantidad'],
        properties: {
          codigo: { type: 'string', description: 'Código del artículo al principio de la descripción (SV0200).' },
          descripcion: { type: 'string', description: 'El modelo y el color, sin el código (BONES BLACK WHITE).' },
          cantidad: { type: 'number', description: 'La columna CANT. del renglón.' },
        },
      },
    },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_SERVANT = `Transcribí este remito de COMERCIALIZADORA HINDISTRI (marca Servant), escrito a mano. Puede venir en varias fotos; la foto puede estar girada.
Columnas: CANT. | DESCRIPCION. La descripción empieza con el código y sigue el modelo y el color («SV0200 BONES BLACK WHITE»). No trae talles ni precios.
- Los códigos de Servant son «SV» y cuatro cifras (SV0200, SV0601, SV0703). A mano la V puede parecer J, U o /: transcribila como SV.
- Modelos conocidos: BONES, LOITERS, NÄCK (puede estar escrito NACK). Colores en inglés: BLACK, WHITE, TOTAL BLACK, GREY, OFF WHITE, BLACK GUM.
- Recorré todos los renglones escritos, también el primero y el último. Los renglones vacíos se ignoran.
Reglas:
- No corrijas, no completes y no adivines. Si un número o una palabra no se lee con seguridad, transcribí lo más probable y explicalo en «dudas» (código y qué no se lee).
- Ignorá firmas, sellos y el pie preimpreso.`;

/** Valida las fotos que manda la pantalla. */
export function validarFotos(fotos) {
  if (!Array.isArray(fotos) || !fotos.length) throw falla('Falta la foto del remito.');
  if (fotos.length > MAX_FOTOS) throw falla(`Máximo ${MAX_FOTOS} fotos por remito.`);
  return fotos.map((f) => {
    if (!MEDIOS.includes(f?.media) || typeof f?.datos !== 'string' || !f.datos || f.datos.length > MAX_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(f.datos)) {
      throw falla('Foto inválida o demasiado grande.');
    }
    return { media: f.media, datos: f.datos };
  });
}

const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const cant = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n) : 0;
};

/** Normaliza lo que devuelve el modelo: textos cortos, cantidades enteras, total = suma de talles. */
export function normalizarRemito(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 500)) {
    const codigo = txt(r?.codigo, 80).toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    const talles = (Array.isArray(r?.talles) ? r.talles : []).slice(0, 60)
      .map((t) => ({ talle: txt(t?.talle, 20).toUpperCase().replace(',', '.'), cantidad: cant(t?.cantidad) }))
      .filter((t) => t.talle && t.cantidad > 0);
    const suma = talles.reduce((s, t) => s + t.cantidad, 0);
    const total = cant(r?.cantidad);
    if (talles.length && total && total !== suma) dudas.push(`${codigo}: el total impreso (${total}) no coincide con la suma de talles (${suma}); se usa la suma.`);
    // Las marcas «-1» a mano NO se leen de la foto (12-nov-2026, gax: la lectura las asignaba al talle o
    // al artículo equivocado). Quedan en «dudas» y se escriben a mano en «Ver o corregir».
    renglones.push({ codigo, cantidad: talles.length ? suma : total, talles });
  }
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '';
  return { numero: txt(crudo?.numero, 40), fecha, renglones, dudas, origen: 'foto' };
}

const precio = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 1e9 ? Math.round(n * 100) / 100 : 0;
};

/** Normaliza la planilla de entrega de Family: como el remito, más descripción y precios. */
export function normalizarEntrega(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 500)) {
    const codigo = txt(r?.codigo, 80).toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    const talles = (Array.isArray(r?.talles) ? r.talles : []).slice(0, 60)
      .map((t) => ({ talle: txt(t?.talle, 20).toUpperCase().replace(',', '.'), cantidad: cant(t?.cantidad) }))
      .filter((t) => t.talle && t.cantidad > 0);
    const suma = talles.reduce((s, t) => s + t.cantidad, 0);
    const total = cant(r?.cantidad);
    if (talles.length && total && total !== suma) dudas.push(`${codigo}: el TOTAL impreso (${total}) no coincide con la suma de talles (${suma}); se usa la suma.`);
    renglones.push({
      codigo, descripcion: txt(r?.descripcion, 200), precioMayor: precio(r?.precioMayor), precioPublico: precio(r?.precioPublico),
      cantidad: talles.length ? suma : total, talles, ...(total ? { totalImpreso: total } : {}),
    });
  }
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '';
  return { fecha, renglones, dudas, origen: 'foto' };
}

const importe = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1e11 ? Math.round(n * 100) / 100 : 0;
};

/** Normaliza la factura de Target leída de la foto. Las cuentas se controlan en la app. */
export function normalizarFactura(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 300)) {
    const codigo = txt(r?.codigo, 40).toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    renglones.push({
      codigo, descripcion: txt(r?.descripcion, 200), unidad: txt(r?.unidad, 30), cantidad: cant(r?.cantidad),
      precioUnitario: importe(r?.precioUnitario), importe: importe(r?.importe),
    });
  }
  const pct = Number(crudo?.bonificacionPct);
  return {
    empresa: txt(crudo?.empresa, 80), numero: txt(crudo?.numero, 40),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '',
    pedido: txt(crudo?.pedido, 20).replace(/[^\d]/g, ''),
    renglones,
    subtotal: importe(crudo?.subtotal), bonificacionPct: Number.isFinite(pct) && pct >= 0 && pct < 100 ? Math.round(pct * 100) / 100 : 0,
    bonificacion: importe(crudo?.bonificacion), neto: importe(crudo?.neto), percepciones: importe(crudo?.percepciones),
    iva: importe(crudo?.iva), total: importe(crudo?.total), dudas, origen: 'foto',
  };
}

/** Los colores escritos a mano de un renglón de Ullua (solo si hay). */
function gruposUllua(crudos) {
  const grupos = [];
  for (const g of (Array.isArray(crudos) ? crudos : []).slice(0, 6)) {
    const colores = [];
    for (const c of (Array.isArray(g?.colores) ? g.colores : []).slice(0, 40)) {
      const color = txt(c?.color, 40).replace(/^[\s\-–_.]+/, '');
      if (!color) continue;
      const n = Number(c?.curvas);
      colores.push({ color, curvas: Number.isInteger(n) && n > 0 && n <= 500 ? n : 0 });
    }
    if (!colores.length) continue;
    const total = Number(g?.total);
    grupos.push({
      grupo: g?.grupo === 'mujer' || g?.grupo === 'hombre' ? g.grupo : '',
      curva: txt(g?.curva, 60), total: Number.isFinite(total) && total > 0 && total <= 100000 ? Math.round(total) : 0, colores,
    });
  }
  return grupos.length ? { grupos } : {};
}

/** Normaliza el remito o la factura de Ullua. Las curvas, el IVA y las cuentas se resuelven en la app (ullua.ts). */
export function normalizarUllua(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 300)) {
    const codigo = txt(r?.codigo, 40).toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    const n = Number(r?.cantidad);
    renglones.push({
      codigo, descripcion: txt(r?.descripcion, 200),
      cantidad: Number.isFinite(n) && n >= 0 && n <= 100000 ? Math.round(n * 100) / 100 : 0,
      precio: importe(r?.precio), total: importe(r?.total),
      ...gruposUllua(r?.grupos),
    });
  }
  return {
    tipo: crudo?.tipo === 'factura' ? 'factura' : 'remito',
    numero: txt(crudo?.numero, 40),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '',
    remito: txt(crudo?.remito, 40),
    renglones, subtotal: importe(crudo?.subtotal), iva: importe(crudo?.iva), total: importe(crudo?.total), dudas, origen: 'foto',
  };
}

/** Normaliza el remito de Servant. Los talles los escribe el empleado en la app (servant.ts). */
export function normalizarServant(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 300)) {
    const codigo = txt(r?.codigo, 30).toUpperCase().replace(/\s+/g, '');
    if (!codigo) continue;
    renglones.push({ codigo, descripcion: txt(r?.descripcion, 200), cantidad: cant(r?.cantidad) });
  }
  return {
    numero: txt(crudo?.numero, 40),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '',
    renglones, dudas, origen: 'foto',
  };
}

// Grupo Blanco / Calzados Blanco SA (Timberland, 16-dic-2026, gax): factura, remito y nota de crédito en PAPEL.
// Renglones de a pares por modelo: código interno …0010 (fila de talles chicos) y …0020 (talles grandes),
// cantidad en CURVAS (cv) y unidades por curva. La app arma los talles con la curva (grupoBlanco.ts).
const ESQUEMA_GRUPOBLANCO = {
  type: 'object',
  additionalProperties: false,
  required: ['tipo', 'numero', 'fecha', 'remito', 'aplicadaA', 'renglones', 'totalCurvas', 'totalUnidades', 'subtotal', 'iva', 'percepciones', 'total', 'dudas'],
  properties: {
    tipo: { type: 'string', enum: ['factura', 'remito', 'nota de credito'], description: 'Qué comprobante es: FACTURA, REMITO o NOTA DE CREDITO.' },
    numero: { type: 'string', description: 'Número del comprobante tal como está impreso (por ejemplo 0023-00067567).' },
    fecha: { type: 'string', description: 'Fecha del comprobante en formato AAAA-MM-DD, o vacío.' },
    remito: { type: 'string', description: 'En una factura, el número de remito que menciona (por ejemplo 0024-00072167), o vacío.' },
    aplicadaA: { type: 'string', description: 'En una nota de crédito, la factura a la que se aplica («Aplicado a: Fac A 0023 000000067626» → 0023-00067626), o vacío.' },
    renglones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['producto', 'codigo', 'descripcion', 'detalle', 'curvas', 'unidadesPorCurva', 'precio', 'bonificacion', 'importe'],
        properties: {
          producto: { type: 'string', description: 'Código interno de 12 cifras del principio del renglón (161104050010).' },
          codigo: { type: 'string', description: 'El código que empieza con TB, sin la descripción (TB0A2K84AKA en «TB0A2K84AKA-EURO SPRINT»).' },
          descripcion: { type: 'string', description: 'Lo que sigue al guion del código (EURO SPRINT).' },
          detalle: { type: 'string', description: 'La línea de abajo del renglón tal cual (Timberland / CUERO / DK GREEN NUBUCK W CAMO / 39/45-1 2 2 1), o vacío.' },
          curvas: { type: 'number', description: 'Cantidad en curvas (la que dice «cv»). En el remito, la cantidad impresa (no las correcciones a mano).' },
          unidadesPorCurva: { type: 'number', description: 'Unidades por curva («Un.x Cv.», casi siempre 6). 0 si no figura.' },
          precio: { type: 'number', description: 'Precio unitario de lista, sin $ ni separadores de miles (152.631,0526 → 152631.0526). 0 si no hay (remito).' },
          bonificacion: { type: 'number', description: 'Porcentaje de bonificación del renglón (20% → 20). 0 si no hay.' },
          importe: { type: 'number', description: 'Importe del renglón. 0 si no hay (remito).' },
        },
      },
    },
    totalCurvas: { type: 'number', description: 'Total de curvas impreso (Total cv), o 0.' },
    totalUnidades: { type: 'number', description: 'Total de unidades impreso, o 0.' },
    subtotal: { type: 'number', description: 'Subtotal (neto gravado) del pie, o 0.' },
    iva: { type: 'number', description: 'IVA 21% del pie, o 0.' },
    percepciones: { type: 'number', description: 'Suma de las percepciones de ingresos brutos (Perc IIBB Bs.As., CABA). 0 si no hay.' },
    total: { type: 'number', description: 'Total del comprobante, o 0.' },
    dudas: { type: 'array', items: { type: 'string' } },
  },
};

const INSTRUCCIONES_GRUPOBLANCO = `Transcribí este comprobante de CALZADOS BLANCO S.A. (Grupo Blanco, marca Timberland): puede ser FACTURA, REMITO o NOTA DE CREDITO. Puede venir en varias fotos (páginas del mismo comprobante; si viene Original y Duplicado, transcribí una sola copia). La foto puede estar girada.
Cada renglón es: código de 12 cifras | «TB… - DESCRIPCION» | cantidad con «cv» | unidades por curva | precio | bonificación % | importe. Debajo va una línea de detalle («Timberland / CUERO / COLOR / 39/45-1 2 2 1»).
- El mismo modelo suele venir en DOS renglones seguidos (código terminado en 0010 y en 0020): transcribilos por separado, en el orden impreso.
- Números sin $ ni separadores de miles: 152.631,0526 → 152631.0526; 1.465.258,10 → 1465258.10.
- En el remito y en la nota de crédito puede haber correcciones a mano (tachaduras, «→ 1», «N/C»): transcribí lo IMPRESO y anotá la corrección en «dudas» con el código y la fila.
- Recorré todos los renglones, también el primero y el último.
Reglas:
- No corrijas, no completes y no adivines. Si algo no se lee con seguridad, transcribí lo más probable y explicalo en «dudas».
- No hagas cuentas para completar lo que no se lee: la app las controla.
- Ignorá firmas y sellos.`;

/** Normaliza un comprobante de Grupo Blanco. Las curvas, talles y cuentas se resuelven en la app (grupoBlanco.ts). */
/** Precio de lista con 4 decimales: Grupo Blanco imprime 152.631,0526 y el costo sale de ahí (× 0,8). */
const precio4 = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 1e11 ? Math.round(n * 10000) / 10000 : 0;
};

export function normalizarGrupoBlanco(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 300)) {
    const codigo = txt(r?.codigo, 40).toUpperCase().replace(/\s+/g, '').replace(/-+$/, '');
    if (!codigo) continue;
    const bon = Number(r?.bonificacion);
    const cv = Number(r?.curvas);
    renglones.push({
      producto: txt(r?.producto, 20).replace(/[^\d]/g, ''), codigo, descripcion: txt(r?.descripcion, 200), detalle: txt(r?.detalle, 200),
      curvas: Number.isFinite(cv) && cv >= 0 && cv <= 10000 ? Math.round(cv * 100) / 100 : 0,
      unidadesPorCurva: cant(r?.unidadesPorCurva), precio: precio4(r?.precio),
      bonificacion: Number.isFinite(bon) && bon >= 0 && bon < 100 ? Math.round(bon * 100) / 100 : 0,
      importe: importe(r?.importe),
    });
  }
  const tipo = crudo?.tipo === 'remito' ? 'remito' : crudo?.tipo === 'nota de credito' ? 'nota de credito' : 'factura';
  return {
    tipo, numero: txt(crudo?.numero, 40),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '',
    remito: txt(crudo?.remito, 40), aplicadaA: txt(crudo?.aplicadaA, 40),
    renglones, totalCurvas: importe(crudo?.totalCurvas), totalUnidades: cant(crudo?.totalUnidades),
    subtotal: importe(crudo?.subtotal), iva: importe(crudo?.iva), percepciones: importe(crudo?.percepciones), total: importe(crudo?.total),
    dudas, origen: 'foto',
  };
}

/** Normaliza el remito de Reef. La curva, los talles y los precios se resuelven en la app con la lista (reef.ts). */
export function normalizarReef(crudo) {
  const dudas = (Array.isArray(crudo?.dudas) ? crudo.dudas : []).slice(0, 50).map((d) => txt(d, 300)).filter(Boolean);
  const renglones = [];
  for (const r of (Array.isArray(crudo?.renglones) ? crudo.renglones : []).slice(0, 300)) {
    const codigo = txt(r?.codigo, 30).toUpperCase().replace(/[\s-]+$/g, '').replace(/\s+/g, '');
    if (!codigo) continue;
    renglones.push({ codigo, descripcion: txt(r?.descripcion, 200), cantidad: cant(r?.cantidad), talles: txt(r?.talles, 200) });
  }
  return {
    numero: txt(crudo?.numero, 40),
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(crudo?.fecha || '')) ? crudo.fecha : '',
    renglones, dudas, origen: 'foto',
  };
}

/**
 * Códigos de la factura de la entrega (25-nov-2026, factura 0011-00140160: la foto girada y con reflejo se salteó el
 * primer renglón, 10027339A03, y el control dijo «facturaron más de lo que dice el remito»). Se le pasan al modelo
 * solo para que no se le pase ningún renglón: nunca para completar lo que no ve.
 */
export function codigosEsperados(lista) {
  if (!Array.isArray(lista)) return [];
  const out = [];
  for (const x of lista) {
    const c = String(x ?? '').trim().toUpperCase();
    if (/^[A-Z0-9][A-Z0-9.\-\/]{1,39}$/.test(c) && !out.includes(c)) out.push(c);
    if (out.length >= 150) break;
  }
  return out;
}

function ayudaEsperados(lista) {
  if (!lista.length) return '';
  return `\nLa factura de esta entrega trae estos códigos: ${lista.join(', ')}.
Usalos solo para no saltearte renglones: recorré el remito renglón por renglón (también el primero y el último, aunque la foto esté girada o con reflejo) y buscá cada uno.
No agregues un código que no ves en la foto ni copies cantidades de la factura. Si un código de la lista no está en el remito o no se lee, anotalo en «dudas» («no encontré X en la foto»).`;
}

/**
 * Lee el remito (o, con tipo 'entrega', la planilla de entrega de Family) de las fotos.
 * `cliente` se inyecta en los tests para no llamar a la API real.
 */
export async function leerRemito({ fotos, cliente, tipo = 'remito', esperados }) {
  const validas = validarFotos(fotos);
  const lista = tipo === 'remito' ? codigosEsperados(esperados) : [];
  const esEntrega = tipo === 'entrega';
  const esFactura = tipo === 'factura';
  const esUllua = tipo === 'ullua';
  const esReef = tipo === 'reef';
  const esServant = tipo === 'servant';
  const esGB = tipo === 'grupoblanco';
  const client = cliente || new Anthropic({ apiKey: claveEnv('ANTHROPIC_API_KEY') });
  const content = [
    ...validas.map((f) => ({ type: 'image', source: { type: 'base64', media_type: f.media, data: f.datos } })),
    { type: 'text', text: esGB ? INSTRUCCIONES_GRUPOBLANCO : esServant ? INSTRUCCIONES_SERVANT : esReef ? INSTRUCCIONES_REEF : esUllua ? INSTRUCCIONES_ULLUA : esFactura ? INSTRUCCIONES_FACTURA : esEntrega ? INSTRUCCIONES_ENTREGA : INSTRUCCIONES + ayudaEsperados(lista) },
  ];
  const respuesta = await client.beta.messages.create({
    model: process.env.ANTHROPIC_MODEL || MODELO_POR_DEFECTO,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: process.env.ANTHROPIC_EFFORT || 'medium', format: { type: 'json_schema', schema: esGB ? ESQUEMA_GRUPOBLANCO : esServant ? ESQUEMA_SERVANT : esReef ? ESQUEMA_REEF : esUllua ? ESQUEMA_ULLUA : esFactura ? ESQUEMA_FACTURA : esEntrega ? ESQUEMA_ENTREGA : ESQUEMA } },
    messages: [{ role: 'user', content }],
  });
  if (respuesta.stop_reason === 'refusal') throw falla('No se pudo leer la foto. Escribí el remito a mano.');
  if (respuesta.stop_reason === 'max_tokens') throw falla(`${esGB ? 'El comprobante' : esFactura ? 'La factura' : esUllua ? 'El comprobante' : 'El remito'} es demasiado largo para leerlo de una vez: subí las fotos de a menos.`);
  const texto = (respuesta.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  let crudo;
  try { crudo = JSON.parse(texto); } catch { throw falla('No se pudo leer la foto. Probá de nuevo o escribí el remito a mano.'); }
  const leido = esGB ? normalizarGrupoBlanco(crudo) : esServant ? normalizarServant(crudo) : esReef ? normalizarReef(crudo) : esUllua ? normalizarUllua(crudo) : esFactura ? normalizarFactura(crudo) : esEntrega ? normalizarEntrega(crudo) : normalizarRemito(crudo);
  if (!leido.renglones.length) throw falla(`No encontré artículos en la foto. ¿Es ${esGB ? 'la factura, el remito o la nota de crédito' : esUllua ? 'el remito o la factura' : esFactura ? 'la factura' : esEntrega ? 'la planilla de entrega' : 'el remito'}? Probá con una foto más clara${esFactura ? '' : ' o escribilo a mano'}.`);
  return leido;
}
