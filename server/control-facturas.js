// Control de facturas contra pedidos: guardado de pedidos, facturas, remitos,
// asignaciones manuales, recepción del depósito y condiciones de pago, por proveedor.
// Family (sin factura): planillas de entrega + remito, con la consulta a Shopify del momento,
// y la marca de qué artículos de cada entrega ya se cargaron en Shopify («cargas»).
// Registro de cargas (cf:registro): cada carga en Shopify y cada marca liberada a mano, con el
// remito y la factura de la entrega, para ver después qué se cargó y cuándo.
// Los archivos se leen en el navegador; acá solo se valida y se guarda el JSON.
// No toca Shopify: la carga la hace el navegador por /api/shopify, con confirmación.
export const PROVEEDORES = ['distrinando', 'id', 'family', 'target', 'ullua', 'reef', 'servant', 'grupoblanco'];
// «entregas»: planillas de Family (marketplace, sin factura). El resto, factura + remito + nota.
const TIPOS = ['pedidos', 'facturas', 'asignaciones', 'recepciones', 'remitos', 'entregas'];
const RE_ID = /^[A-Za-z0-9_.-]{1,80}$/;
const MAX_LINEAS = 5000;

const clave = (prov, tipo) => `cf:${prov}:${tipo}`;
const txt = (v, max = 200) => String(v ?? '').slice(0, max);
const num = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > 1e12) throw new Error('Número inválido.');
  return n;
};
const fecha = (v) => {
  const s = txt(v, 10);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error('Fecha inválida.');
  return s;
};
/** Momento en que se subió algo (ISO, del servidor). */
const RE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const momento = (v) => (RE_ISO.test(String(v ?? '')) ? { valido: String(v) } : {});
/**
 * Fecha de ingreso de la mercadería (21-nov-2026, gax: «la primera fecha tiene que ser la fecha de entrega,
 * la última la fecha en la que lo estás haciendo»). `subida`: cuándo se subió por primera vez (la pone el
 * servidor y no cambia); `ingreso`: el día que entró, escrito a mano.
 */
const conIngreso = (x) => ({
  ...(momento(x?.subida).valido ? { subida: momento(x.subida).valido } : {}),
  ...(x?.ingreso ? { ingreso: fecha(x.ingreso) } : {}),
});
/** Conserva la primera subida y el ingreso escrito de lo que ya estaba guardado. */
function conservarIngreso(nuevo, crudoAnterior, ahora = new Date().toISOString()) {
  let ant = null;
  try { ant = crudoAnterior ? JSON.parse(crudoAnterior) : null; } catch { ant = null; }
  const subida = momento(ant?.subida).valido || momento(ant?.subido).valido || nuevo.subida || nuevo.subido || ahora;
  const ingreso = nuevo.ingreso || (ant?.ingreso && /^\d{4}-\d{2}-\d{2}$/.test(ant.ingreso) ? ant.ingreso : '');
  return { ...nuevo, subida, ...(ingreso ? { ingreso } : {}) };
}

const id = (v) => {
  const s = String(v ?? '');
  if (!RE_ID.test(s)) throw new Error('Identificador inválido.');
  return s;
};
const lista = (v, max = MAX_LINEAS) => {
  if (!Array.isArray(v) || v.length > max) throw new Error('Lista inválida o demasiado larga.');
  return v;
};

export function limpiarPedido(p) {
  return {
    id: id(p?.id),
    nombre: txt(p?.nombre, 160),
    fecha: fecha(p?.fecha),
    nroProveedor: txt(p?.nroProveedor, 40),
    origen: txt(p?.origen || 'manual', 40),
    enlace: /^https:\/\/trello\.com\/c\/[A-Za-z0-9]+$/.test(String(p?.enlace || '')) ? String(p.enlace) : '',
    lineas: lista(p?.lineas).map((l) => ({
      sku: txt(l?.sku, 80), codigo: txt(l?.codigo, 80), descripcion: txt(l?.descripcion), talle: txt(l?.talle, 40),
      unidadesPorUdm: num(l?.unidadesPorUdm || 1), precioLista: num(l?.precioLista || 0), descuento: num(l?.descuento || 0), cantidad: num(l?.cantidad || 0),
      // Celda de la planilla y lo marcado en verde (ya entró), 12-nov-2026.
      ...(RE_CELDA.test(String(l?.celda ?? '')) ? { celda: String(l.celda) } : {}),
      ...(RE_CELDA.test(String(l?.celdaTotal ?? '')) ? { celdaTotal: String(l.celdaTotal) } : {}),
      ...(Number(l?.entregado) > 0 ? { entregado: num(l.entregado), entregadoDesde: fecha(l?.entregadoDesde) } : {}),
    })),
    ...(p?.especial === true ? { especial: true } : {}),
    ...(Number.isInteger(p?.lector) && p.lector > 0 && p.lector < 1000 ? { lector: p.lector } : {}),
    ...(Array.isArray(p?.copias) ? { copias: lista(p.copias, 30).map(limpiarCopia) } : {}),
  };
}

const RE_CELDA = /^[A-Z]{1,3}[1-9]\d{0,6}$/;
/** Una copia de la planilla en Trello (la original o una marcada que se subió después). */
function limpiarCopia(c) {
  const tarjeta = String(c?.tarjeta ?? ''), adjunto = String(c?.adjunto ?? '');
  if (!/^[a-f0-9]{24}$/.test(tarjeta) || !/^[a-f0-9]{24}$/.test(adjunto)) throw new Error('Copia de planilla inválida.');
  return { tarjeta, adjunto, fecha: fecha(c?.fecha), nombre: txt(c?.nombre, 120) };
}

export function limpiarFactura(f) {
  return {
    id: id(f?.id), numero: txt(f?.numero, 40), fecha: fecha(f?.fecha), remito: txt(f?.remito, 40),
    pedidoProveedor: txt(f?.pedidoProveedor, 120), condicionVenta: txt(f?.condicionVenta, 120), vencimiento: fecha(f?.vencimiento),
    renglones: lista(f?.renglones, 2000).map((r) => ({
      codigo: txt(r?.codigo, 80), descripcion: txt(r?.descripcion), precioUnitario: num(r?.precioUnitario || 0),
      bonificacion: num(r?.bonificacion || 0), cantidad: num(r?.cantidad || 0), total: num(r?.total || 0),
    })),
    subtotal: num(f?.subtotal || 0), iva: num(f?.iva || 0), percepcionCaba: num(f?.percepcionCaba || 0),
    percepcionBsAs: num(f?.percepcionBsAs || 0), total: num(f?.total || 0),
    // Target (19-nov-2026): la empresa del grupo que factura y la comparación de precio por neto.
    ...(f?.emisor ? { emisor: txt(f.emisor, 40) } : {}),
    ...(f?.soloNeto === true ? { soloNeto: true } : {}),
    // iD solo con el remito (27-dic-2026): sin factura todavía, y el precio de la nota con el que se cargó.
    ...(f?.soloRemito === true ? { soloRemito: true } : {}),
    ...(Array.isArray(f?.preciosNota) && f.preciosNota.length ? {
      preciosNota: lista(f.preciosNota, 1000).map((x) => ({
        codigo: txt(x?.codigo, 80), precioUnitario: num(x?.precioUnitario || 0), bonificacion: num(x?.bonificacion || 0),
      })),
    } : {}),
    // Grupo Blanco (16-dic-2026): notas de crédito aplicadas a esta factura (se descuentan en el control).
    ...(Array.isArray(f?.notasCredito) && f.notasCredito.length ? { notasCredito: lista(f.notasCredito, 10).map(limpiarNotaCredito) } : {}),
    ...conIngreso(f),
  };
}

/** Nota de crédito del proveedor aplicada a una factura: renglones (con talles si se saben) e importes. */
function limpiarNotaCredito(n) {
  return {
    numero: txt(n?.numero, 40), fecha: fecha(n?.fecha), aplicadaA: txt(n?.aplicadaA, 40),
    renglones: lista(n?.renglones, 200).map((r) => ({
      codigo: txt(r?.codigo, 80), descripcion: txt(r?.descripcion), precioUnitario: num(r?.precioUnitario || 0),
      bonificacion: num(r?.bonificacion || 0), cantidad: num(r?.cantidad || 0), total: num(r?.total || 0),
      talles: talles(r?.talles),
    })),
    subtotal: num(n?.subtotal || 0), iva: num(n?.iva || 0), percepciones: num(n?.percepciones || 0), total: num(n?.total || 0),
  };
}

export function limpiarRecepcion(r) {
  const recibido = {};
  const entradas = Object.entries(r?.recibido && typeof r.recibido === 'object' ? r.recibido : {});
  if (entradas.length > MAX_LINEAS) throw new Error('Recepción demasiado larga.');
  for (const [k, v] of entradas) recibido[txt(k, 120)] = num(v);
  return {
    recibido,
    extras: lista(r?.extras || [], 500).map((e) => ({ codigo: txt(e?.codigo, 80), talle: txt(e?.talle, 40), cantidad: num(e?.cantidad || 0) })),
    nota: txt(r?.nota, 1000),
    actualizado: new Date().toISOString(),
  };
}

/** Remito de una entrega (lo que llegó), leído de la foto o escrito a mano. Solo el texto: la foto no se guarda. */
export function limpiarRemito(r) {
  return {
    numero: txt(r?.numero, 40),
    fecha: fecha(r?.fecha),
    origen: r?.origen === 'foto' ? 'foto' : 'manual',
    dudas: lista(r?.dudas || [], 50).map((d) => txt(d, 300)),
    renglones: lista(r?.renglones, 1000).map((x) => ({
      codigo: txt(x?.codigo, 80),
      cantidad: num(x?.cantidad || 0),
      talles: talles(x?.talles),
      ...retirado(x),
    })),
    ...(momento(r?.subida).valido ? { subida: momento(r.subida).valido } : {}),
    actualizado: new Date().toISOString(),
  };
}

const talles = (v) => lista(v || [], 60).map((t) => ({ talle: txt(t?.talle, 20), cantidad: num(t?.cantidad || 0), ...retirado(t) }));
/** Marca a mano «-n» del remito (salió para órdenes): entera, positiva y no más que lo que llegó. */
const retirado = (x) => {
  const n = Math.round(num(x?.retirado || 0));
  return n > 0 ? { retirado: Math.min(n, Math.max(0, num(x?.cantidad || 0))) } : {};
};

/** Lo que había en Shopify al controlar la entrega de Family (solo para mostrar). */
function limpiarConsulta(c) {
  if (!c || typeof c !== 'object') return null;
  const codigos = {};
  const entradas = Object.entries(c.codigos && typeof c.codigos === 'object' ? c.codigos : {});
  if (entradas.length > 1000) throw new Error('Consulta demasiado larga.');
  for (const [k, productos] of entradas) {
    codigos[txt(k, 80)] = lista(productos || [], 20).map((p) => ({
      titulo: txt(p?.titulo, 200), vendor: txt(p?.vendor, 80),
      precios: lista(p?.precios || [], 30).map(num), costos: lista(p?.costos || [], 30).map(num),
      talles: lista(p?.talles || [], 100).map((t) => txt(t, 20)),
    }));
  }
  return { fecha: txt(c.fecha, 30), ...(c.error ? { error: txt(c.error, 200) } : {}), codigos };
}

/** Ullua (19-nov-2026): el remito (con IVA) o la factura (sin IVA) de la entrega. */
const limpiarDocumento = (d) => ({
  tipo: d.tipo === 'factura' ? 'factura' : 'remito', numero: txt(d.numero, 40), remito: txt(d.remito, 40), total: num(d.total || 0),
});

/** Planilla «ENTREGA MERCADERIA» de Family: artículos, precios y talles. */
export function limpiarEntrega(e) {
  return {
    id: id(e?.id),
    nombre: txt(e?.nombre, 160),
    fecha: fecha(e?.fecha),
    origen: ['excel', 'foto', 'manual'].includes(e?.origen) ? e.origen : 'manual',
    renglones: lista(e?.renglones, 1000).map((r) => ({
      codigo: txt(r?.codigo, 80), descripcion: txt(r?.descripcion), precioMayor: num(r?.precioMayor || 0), precioPublico: num(r?.precioPublico || 0),
      cantidad: num(r?.cantidad || 0), talles: talles(r?.talles),
      ...(r?.totalImpreso !== undefined && r?.totalImpreso !== null ? { totalImpreso: num(r.totalImpreso) } : {}),
      ...(r?.cantidadRemito !== undefined && r?.cantidadRemito !== null ? { cantidadRemito: num(r.cantidadRemito) } : {}),
    })),
    dudas: lista(e?.dudas || [], 50).map((d) => txt(d, 300)),
    shopify: limpiarConsulta(e?.shopify),
    ...(e?.documento && typeof e.documento === 'object' ? { documento: limpiarDocumento(e.documento) } : {}),
    ...(e?.soloRemito === true ? { soloRemito: true } : {}),
    ...conIngreso(e),
    actualizado: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// CARGAS DE FAMILY EN SHOPIFY: una marca por entrega y artículo, para no cargar dos veces.
// «en curso» se pone con HSETNX ANTES de escribir en Shopify (si ya existe, no se carga);
// después queda «cargada», «parcial» o «dudosa» (respuesta incompleta: revisar en Shopify).
// Solo «liberarCarga» (a mano, con confirmación) la borra. Borrar la entrega no la borra.
// ---------------------------------------------------------------------------
// Family desde el 11-nov; iD (Converse/Le Coq, a Martínez) desde el 12-nov-2026.
// Distrinando (Reebok, a Martínez) desde el 13-nov-2026.
const CARGAN = ['family', 'id', 'distrinando', 'target', 'ullua', 'reef', 'servant', 'grupoblanco'];
/** Marketplaces: sin factura de por medio, cada entrega es «entregas» (planilla, remito o factura en papel). */
const MARKETPLACES = ['family', 'ullua', 'reef', 'servant'];
const RE_COD_CARGA = /^[A-Z0-9][A-Z0-9._/-]{1,79}$/;
const ESTADOS_CARGA = ['cargada', 'parcial', 'dudosa'];
const campoCarga = (body) => {
  const cod = String(body?.codigo ?? '');
  if (!RE_COD_CARGA.test(cod)) throw new Error('Código inválido.');
  return `${id(body?.entregaId)}|${cod}`;
};
/**
 * 5-dic-2026 (gax: «que no te deje borrar la entrega si ya se cargó»): una entrega con algún artículo cargado (o
 * cargándose) en Shopify no se borra, ni su remito. Borrarla y volver a subirla era una forma de cargar otra vez.
 */
async function sinCargas(kv, prov, eid) {
  if (!CARGAN.includes(prov)) return;
  const [todas] = await kv([['HGETALL', clave(prov, 'cargas')]]);
  if (Object.keys(parsear(todas)).some((k) => k.startsWith(`${eid}|`))) {
    throw new Error('Esta entrega ya tiene artículos cargados en Shopify: no se puede borrar (se volverían a cargar).');
  }
}
/** Suma dos listas de talles (por talle). */
function sumarTalles(a, b) {
  const m = new Map();
  for (const t of [...(a || []), ...(b || [])]) {
    const k = txt(t?.talle, 20);
    m.set(k, (m.get(k) || 0) + num(t?.cantidad || 0));
  }
  return [...m].map(([talle, cantidad]) => ({ talle, cantidad }));
}
function limpiarDetalleCarga(d) {
  const x = d && typeof d === 'object' ? d : {};
  const out = {};
  if (['alta', 'reposicion'].includes(x.accion)) out.accion = x.accion;
  if (/^gid:\/\/shopify\/Product\/\d{1,20}$/.test(String(x.productoId ?? ''))) out.productoId = String(x.productoId);
  if (x.titulo) out.titulo = txt(x.titulo, 200);
  if (x.unidades !== undefined) out.unidades = num(x.unidades);
  if (x.mensaje) out.mensaje = txt(x.mensaje, 600);
  if (x.talles !== undefined) out.talles = talles(x.talles);
  // Ventas de iD pasadas a Martínez (26-nov-2026): para que el mail a administración cuente las de cargas anteriores.
  // Llegó de menos (14-dic-2026): lo escrito en la carga contra el remito, para el mail y la planilla.
  if (x.faltan && typeof x.faltan === 'object' && num(x.faltan.unidades || 0) > 0) {
    out.faltan = { talles: talles(x.faltan.talles), unidades: num(x.faltan.unidades), ...(num(x.faltan.pack || 0) > 1 ? { pack: num(x.faltan.pack) } : {}) };
  }
  // La carga ya anotó lo que faltó contra el remito (14-dic-2026): no se vuelve a deducir de lo cargado.
  if (x.controlada === true) out.controlada = true;
  if (x.pasadas !== undefined) out.pasadas = lista(x.pasadas || [], 50).map((v) => ({ talle: txt(v?.talle, 20), cantidad: num(v?.cantidad || 0), orden: txt(v?.orden, 20) }));
  return out;
}

// ---------------------------------------------------------------------------
// REGISTRO DE CARGAS (pedido de gax, 11-nov-2026): una lista para todos los proveedores, la más
// nueva primero. Cada evento guarda lo que había al momento (fecha y nombre de la entrega, número
// de remito y de factura), así no depende de que la entrega siga guardada. Solo se agrega: nadie
// lo edita ni lo borra desde la app.
// ---------------------------------------------------------------------------
const REGISTRO = 'cf:registro';
const MAX_REGISTRO = 5000;
export const VER_REGISTRO = 500;
const json = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };

/** Fecha y talles de la firma de la carga: «2026-10-30|SHBSPEC|20|L:4,S:2». */
function deFirma(firma) {
  const [f = '', , , ts = ''] = String(firma || '').split('|');
  return {
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : '',
    talles: ts.split(',').map((x) => /^(.+):(\d+(?:\.\d+)?)$/.exec(x)).filter(Boolean).map((m) => ({ talle: m[1], cantidad: Number(m[2]) })),
  };
}

/** Un evento del registro a partir de la marca de carga y lo guardado de la entrega en ese momento. */
function eventoRegistro({ tipo, prov, campo, marca, entrega, remito, hora, estado }) {
  const [entregaId, codigo] = campo.split('|');
  const d = marca?.detalle || {};
  const f = deFirma(marca?.firma);
  const ent = json(entrega);
  const rem = json(remito);
  return {
    tipo, hora, proveedor: prov, entregaId, codigo,
    entrega: { fecha: f.fecha || txt(ent?.fecha, 10), nombre: txt(ent?.nombre, 160) },
    // Ullua (19-nov-2026): el remito o la factura vienen con la entrega (`documento`), no aparte.
    remito: txt(rem?.numero || ent?.documento?.remito, 40),
    // Family no factura; iD manda el número de la factura al reservar la carga.
    factura: txt(marca?.factura || (ent?.documento?.tipo === 'factura' ? ent.documento.numero : ''), 40),
    estado,
    ...(d.accion ? { accion: d.accion } : {}),
    ...(d.titulo ? { titulo: d.titulo } : {}),
    ...(d.productoId ? { productoId: d.productoId } : {}),
    ...(d.unidades !== undefined ? { unidades: d.unidades } : {}),
    talles: Array.isArray(d.talles) ? d.talles : f.talles,
    ...(d.mensaje ? { mensaje: d.mensaje } : {}),
  };
}
const agregarAlRegistro = (evento) => [['LPUSH', REGISTRO, JSON.stringify(evento)], ['LTRIM', REGISTRO, 0, MAX_REGISTRO - 1]];

/**
 * Registro de cargas: los últimos eventos, la más nueva primero. Las cargas hechas antes de que
 * existiera el registro (o que se cortaron sin terminar) se arman con su marca, para que también se vean.
 */
export async function leerRegistro(kv) {
  const [crudos, ...hashes] = await kv([['LRANGE', REGISTRO, 0, VER_REGISTRO - 1], ...CARGAN.map((p) => ['HGETALL', clave(p, 'cargas')])]);
  const eventos = (Array.isArray(crudos) ? crudos : []).map(json).filter((e) => e && typeof e === 'object');
  for (const [n, prov] of CARGAN.entries()) {
    const sinRegistro = Object.entries(parsear(hashes[n])).filter(([, m]) => m && !m.registrado);
    if (!sinRegistro.length) continue;
    const ids = [...new Set(sinRegistro.map(([campo]) => campo.split('|')[0]))];
    const [ents, rems] = await kv([['HMGET', clave(prov, 'entregas'), ...ids], ['HMGET', clave(prov, 'remitos'), ...ids]]);
    const pos = new Map(ids.map((x, i) => [x, i]));
    for (const [campo, marca] of sinRegistro) {
      const i = pos.get(campo.split('|')[0]);
      eventos.push({
        ...eventoRegistro({ tipo: 'carga', prov, campo, marca, entrega: ents?.[i], remito: rems?.[i], hora: txt(marca.fecha, 30), estado: marca.estado }),
        deMarca: true,
      });
    }
  }
  eventos.sort((a, b) => String(b.hora).localeCompare(String(a.hora)));
  return { eventos, completo: !Array.isArray(crudos) || crudos.length < VER_REGISTRO };
}

/** Número de la nota y huella de sus líneas (para reconocer una nota borrada a mano en otra tarjeta). */
function firmaNota(body) {
  const out = {};
  const nro = txt(body?.nro, 40).trim();
  if (nro) out.nro = nro;
  if (/^[a-z0-9]{1,16}$/.test(String(body?.huella ?? ''))) out.huella = String(body.huella);
  return out;
}

const parsear = (hash) => {
  const out = {};
  // Upstash devuelve HGETALL como [campo, valor, campo, valor…].
  const arr = Array.isArray(hash) ? hash : [];
  for (let i = 0; i + 1 < arr.length; i += 2) {
    try { out[arr[i]] = JSON.parse(arr[i + 1]); } catch { /* registro dañado: se ignora */ }
  }
  return out;
};

export async function leerTodo(kv, prov) {
  // nollego: artículos sacados de la carga porque no llegaron; archivo: entregas dadas por cerradas o
  // vueltas a abrir a mano (14-nov-2026, gax: «que quede como en archivadas»).
  const extra = CARGAN.includes(prov) ? [['HGETALL', clave(prov, 'cargas')], ['HGETALL', clave(prov, 'nollego')], ['HGETALL', clave(prov, 'archivo')], ['HGETALL', clave(prov, 'yasumado')]] : [];
  const res = await kv([
    ...TIPOS.map((t) => ['HGETALL', clave(prov, t)]), ['HGET', 'cf:config', prov], ['HGETALL', clave(prov, 'trello')],
    ['HGETALL', clave(prov, 'tarjetas')], ['HGET', 'cf:config', 'listasTrello'], ['HGET', 'cf:config', 'mailsAviso'], ['HGET', 'cf:config', 'mailsAdmin'], ...extra,
  ]);
  const [pedidos, facturas, asignaciones, recepciones, remitos, entregas] = res.slice(0, TIPOS.length).map(parsear);
  const crudo = res[TIPOS.length];
  let config = {};
  try { config = crudo ? JSON.parse(crudo) : {}; } catch { config = {}; }
  const listas = json(res[TIPOS.length + 3]);
  const out = {
    pedidos: Object.values(pedidos), facturas: Object.values(facturas), asignaciones, recepciones, remitos, entregas: Object.values(entregas), config,
    trelloVistos: parsear(res[TIPOS.length + 1]),
    // En qué lista de Trello está cada tarjeta con notas (ver guardarTarjetas) y qué listas son de pedidos pendientes.
    tarjetasTrello: parsear(res[TIPOS.length + 2]),
    listasTrello: Array.isArray(listas) ? listas.filter((x) => RE_TRELLO.test(String(x))) : [],
    mailsAviso: leerMails(json(res[TIPOS.length + 4])),
    mailsAdmin: leerMails(json(res[TIPOS.length + 5])),
  };
  if (CARGAN.includes(prov)) {
    out.cargas = parsear(res[TIPOS.length + 6]);
    out.noLlego = parsear(res[TIPOS.length + 7]);
    out.archivo = parsear(res[TIPOS.length + 8]);
    // Lo que ya se había sumado en Shopify cuando se liberó a mano una marca (5-dic-2026): ver «liberarCarga».
    out.yaSumado = parsear(res[TIPOS.length + 9]);
  }
  if (prov === 'reef') {
    const [crudoLista] = await kv([['HGET', LISTA_REEF, 'actual']]);
    const l = json(crudoLista);
    if (l && Array.isArray(l.articulos)) out.lista = l;
  }
  return out;
}

// ---------------------------------------------------------------------------
// LISTA DE PRECIOS DE REEF (26-nov-2026, gax: «te paso el Excel donde están todos los productos»).
// El remito de New Arrecife no trae precios ni la curva por talle: salen de la lista vigente, que
// se lee en el navegador (hojas CALZADO, INDUMENTARIA, OJOTAS) y se guarda acá ya limpia. Solo los
// artículos: nunca la hoja de apertura de cuenta ni datos del cliente.
// ---------------------------------------------------------------------------
export const LISTA_REEF = 'cf:reef:lista';
const MAX_LISTA_REEF = 3000;
export function limpiarListaReef(l) {
  const articulos = lista(l?.articulos, MAX_LISTA_REEF).map((a) => {
    const codigo = String(a?.codigo ?? '').trim();
    if (!/^[A-Z0-9][A-Z0-9.-]{2,29}$/i.test(codigo)) throw new Error('Código de la lista inválido.');
    const unidades = Math.round(num(a?.unidades || 0));
    return {
      codigo: codigo.toUpperCase(), hoja: txt(a?.hoja, 30), linea: txt(a?.linea, 80), descripcion: txt(a?.descripcion, 120), curva: txt(a?.curva, 160),
      talles: lista(a?.talles || [], 20).map((t) => ({ talle: txt(t?.talle, 12), cantidad: Math.round(num(t?.cantidad || 0)) })),
      pvm: num(a?.pvm || 0), pvp: num(a?.pvp || 0), unidades: unidades >= 0 && unidades <= 1000 ? unidades : 0,
      ...(a?.us === true ? { us: true } : {}),
    };
  });
  if (!articulos.length) throw new Error('La lista no tiene artículos.');
  const codigos = new Set(articulos.map((a) => a.codigo));
  if (codigos.size !== articulos.length) throw new Error('La lista tiene códigos repetidos.');
  return { nombre: txt(l?.nombre, 120), articulos, guardada: new Date().toISOString() };
}

// ---------------------------------------------------------------------------
// LISTAS DE PEDIDOS PENDIENTES EN TRELLO (11-nov-2026, gax: «solo tené en cuenta esto»,
// con las listas «PEDIDOS PENDIENTES» y «PENDIENDE DE INDUMENTARIA/CALZADO»).
// Solo las tarjetas de esas listas traen notas; una nota cuya tarjeta salió de ellas no se
// elige sola para las facturas posteriores (cf:{proveedor}:tarjetas guarda desde cuándo).
const RE_TRELLO = /^[a-f0-9]{24}$/;
const MAX_TARJETAS = 1000;

/** Listas elegidas a mano (vacío = las que dicen «pendiente» en el nombre). Son del tablero, no de un proveedor. */
async function guardarListasTrello(kv, body) {
  const ids = lista(body?.listas ?? [], 30).map((x) => {
    if (!RE_TRELLO.test(String(x))) throw new Error('Lista de Trello inválida.');
    return String(x);
  });
  await kv([ids.length ? ['HSET', 'cf:config', 'listasTrello', JSON.stringify([...new Set(ids)])] : ['HDEL', 'cf:config', 'listasTrello']]);
  return { ok: true };
}

/** Estado de cada tarjeta con notas: si está en una lista de pendientes, si alguna vez lo estuvo y desde cuándo salió. */
export function limpiarTarjetas(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Tarjetas inválidas.');
  const entradas = Object.entries(v);
  if (!entradas.length || entradas.length > MAX_TARJETAS) throw new Error('Lista inválida o demasiado larga.');
  return entradas.map(([k, e]) => {
    if (!RE_TRELLO.test(k)) throw new Error('Tarjeta de Trello inválida.');
    return [k, {
      pendiente: e?.pendiente === true,
      visto: e?.visto === true || e?.pendiente === true,
      fuera: e?.pendiente === true ? '' : fecha(e?.fuera),
      lista: txt(e?.lista, 100),
    }];
  });
}

// ---------------------------------------------------------------------------
// MAILS DEL AVISO DE CAMBIO DE PRECIO (12-nov-2026, gax): «botón de enviar aviso de cambio
// de precio, que copie a Wanda». La app no manda mails: arma un mailto y lo envía la persona
// desde su correo. Las direcciones son datos personales: van a la base, nunca al código
// (el repositorio es público). Campo «mailsAviso» de cf:config.
// ---------------------------------------------------------------------------
const RE_MAIL = /^[^\s@<>(),;:"\[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const MAX_MAILS = 5;
function limpiarMails(xs, campo) {
  if (!Array.isArray(xs) || xs.length > MAX_MAILS) throw new Error(`Hasta ${MAX_MAILS} direcciones en «${campo}».`);
  const out = [];
  for (const x of xs) {
    const m = String(x ?? '').trim().toLowerCase();
    if (!m) continue;
    if (m.length > 120 || !RE_MAIL.test(m)) throw new Error(`«${m.slice(0, 60)}» no es una dirección de mail.`);
    if (!out.includes(m)) out.push(m);
  }
  return out;
}
function leerMails(v) {
  try { return { para: limpiarMails(v?.para ?? [], 'Para'), copia: limpiarMails(v?.copia ?? [], 'Copia') }; }
  catch { return { para: [], copia: [] }; }
}
// tipo 'admin' (16-nov-2026, gax): el aviso de carga a administración, campo «mailsAdmin».
async function guardarMailsAviso(kv, body) {
  const campo = body?.tipo === 'admin' ? 'mailsAdmin' : 'mailsAviso';
  const para = limpiarMails(body?.para ?? [], 'Para');
  const copia = limpiarMails(body?.copia ?? [], 'Copia').filter((m) => !para.includes(m));
  if (!para.length && copia.length) throw new Error('Falta a quién va el mail («Para»).');
  await kv([para.length ? ['HSET', 'cf:config', campo, JSON.stringify({ para, copia })] : ['HDEL', 'cf:config', campo]]);
  return { ok: true, [campo]: { para, copia } };
}

// ---------------------------------------------------------------------------
// ENLACES RÁPIDOS (11-nov-2026, pedido de gax): planillas propias, como «Control
// de ingreso de mercadería» en Google Sheets, a un clic desde Control de entregas.
// Se guardan en la base y no en el código, porque el repositorio es público.
// Campo «enlaces» de cf:config (los otros campos de ese hash son los proveedores).
// ---------------------------------------------------------------------------
export const MAX_ENLACES = 5;
function limpiarEnlace(x) {
  const crudo = String(x?.url ?? '').trim();
  if (!crudo) throw new Error('Falta el enlace.');
  if (crudo.length > 500) throw new Error('El enlace es demasiado largo.');
  let u;
  try { u = new URL(crudo); } catch { throw new Error(`«${crudo.slice(0, 60)}» no es una dirección web.`); }
  if (u.protocol !== 'https:' || u.username || u.password) throw new Error('El enlace tiene que empezar con https://.');
  const nombre = txt(x?.nombre, 60).replace(/\s+/g, ' ').trim() || 'Planilla';
  return { nombre, url: u.href };
}

export async function leerEnlaces(kv) {
  const [crudo] = await kv([['HGET', 'cf:config', 'enlaces']]);
  let lista = [];
  try { lista = crudo ? JSON.parse(crudo) : []; } catch { lista = []; }
  const enlaces = (Array.isArray(lista) ? lista : []).flatMap((x) => { try { return [limpiarEnlace(x)]; } catch { return []; } });
  return { enlaces: enlaces.slice(0, MAX_ENLACES) };
}

async function guardarEnlaces(kv, body) {
  if (!Array.isArray(body?.enlaces) || !Array.isArray(body?.antes)) throw new Error('Faltan los enlaces.');
  if (body.enlaces.length > MAX_ENLACES) throw new Error(`Se pueden guardar hasta ${MAX_ENLACES} enlaces.`);
  const enlaces = body.enlaces.map(limpiarEnlace);
  // Se guarda la lista ENTERA: si cambió desde que la pantalla la leyó (otra computadora, otra
  // pestaña), no se pisa, para no borrar un enlace que alguien agregó en el medio.
  const plano = (l) => JSON.stringify(l.map((x) => [String(x?.nombre ?? ''), String(x?.url ?? '')]));
  if (plano((await leerEnlaces(kv)).enlaces) !== plano(body.antes)) {
    throw new Error('Las planillas guardadas cambiaron desde que abriste el editor (¿desde otra computadora?). Volvé a abrirlo.');
  }
  await kv([['HSET', 'cf:config', 'enlaces', JSON.stringify(enlaces)]]);
  return { ok: true, enlaces };
}

/** Aplica una acción de guardado o borrado. Valida todo antes de escribir. */
export async function aplicar(kv, body) {
  // Los enlaces rápidos son de toda la pantalla, no de un proveedor.
  if (body?.accion === 'guardarEnlaces') return guardarEnlaces(kv, body);
  if (body?.accion === 'guardarListasTrello') return guardarListasTrello(kv, body);
  if (body?.accion === 'guardarMailsAviso') return guardarMailsAviso(kv, body);
  const prov = String(body?.proveedor || '');
  if (!PROVEEDORES.includes(prov)) throw new Error('Proveedor inválido.');
  switch (body?.accion) {
    case 'guardarPedido': {
      const p = limpiarPedido(body.pedido);
      const cmds = [['HSET', clave(prov, 'pedidos'), p.id, JSON.stringify(p)]];
      const adj = /^T-([a-f0-9]{24})$/.exec(p.id);
      if (adj) {
        // Una nota de Trello borrada a mano (o una copia de ella) solo vuelve si la usuaria toca «Volver a cargar».
        if (body.recargar === true) cmds.push(['HDEL', clave(prov, 'trello'), adj[1]]);
        else {
          const [marca] = await kv([['HGET', clave(prov, 'trello'), adj[1]]]);
          let motivo = '';
          try { motivo = marca ? String(JSON.parse(marca).motivo || '') : ''; } catch { motivo = ''; }
          if (motivo === 'borrado a mano' || /: repite una nota que borraste/.test(motivo)) throw new Error('Esa nota la borraste de Pedidos: para traerla de nuevo usá «Volver a cargar».');
        }
      } else cmds.push(['HDEL', clave(prov, 'trello'), `P:${p.id}`]); // subida a mano otra vez: ya no cuenta como borrada
      await kv(cmds);
      return { ok: true };
    }
    case 'borrarPedido': {
      const pid = id(body.id);
      const cmds = [['HDEL', clave(prov, 'pedidos'), pid]];
      // Un pedido traído de Trello que se borra a mano no vuelve a importarse solo. Se guarda
      // su número y su huella para reconocer también una copia en otra tarjeta.
      const adj = /^T-([a-f0-9]{24})$/.exec(pid);
      const firma = firmaNota(body);
      const marca = JSON.stringify({ motivo: 'borrado a mano', fecha: new Date().toISOString().slice(0, 10), ...firma });
      if (adj) cmds.push(['HSET', clave(prov, 'trello'), adj[1], marca]);
      // Una nota subida a mano no tiene adjunto: se anota aparte («P:»), para que su copia en Trello tampoco vuelva sola.
      else if (firma.huella) cmds.push(['HSET', clave(prov, 'trello'), `P:${pid}`, marca]);
      await kv(cmds);
      return { ok: true };
    }
    case 'guardarFactura': {
      const f = limpiarFactura(body.factura);
      const [antes] = await kv([['HGET', clave(prov, 'facturas'), f.id]]);
      await kv([['HSET', clave(prov, 'facturas'), f.id, JSON.stringify(conservarIngreso(f, antes))]]);
      return { ok: true };
    }
    case 'borrarFactura': {
      const fid = id(body.id);
      await sinCargas(kv, prov, fid);
      await kv([['HDEL', clave(prov, 'facturas'), fid], ['HDEL', clave(prov, 'asignaciones'), fid], ['HDEL', clave(prov, 'recepciones'), fid], ['HDEL', clave(prov, 'remitos'), fid], ['HDEL', clave(prov, 'archivo'), fid]]);
      return { ok: true };
    }
    case 'guardarAsignacion': {
      const fid = id(body.facturaId);
      const pedidos = lista(body.pedidos || [], 50).map(id);
      await kv([pedidos.length ? ['HSET', clave(prov, 'asignaciones'), fid, JSON.stringify(pedidos)] : ['HDEL', clave(prov, 'asignaciones'), fid]]);
      return { ok: true };
    }
    case 'guardarRecepcion': {
      const fid = id(body.facturaId);
      await kv([['HSET', clave(prov, 'recepciones'), fid, JSON.stringify(limpiarRecepcion(body.recepcion))]]);
      return { ok: true };
    }
    case 'guardarRemito': {
      const fid = id(body.facturaId);
      const [antes] = await kv([['HGET', clave(prov, 'remitos'), fid]]);
      // Un remito guardado antes de este cambio: su primera subida es la de su última edición (lo más cercano que hay).
      const r = limpiarRemito(body.remito);
      const { ingreso: _i, ...conSubida } = conservarIngreso(r, antes, r.actualizado);
      await kv([['HSET', clave(prov, 'remitos'), fid, JSON.stringify(conSubida)]]);
      return { ok: true };
    }
    case 'borrarRemito': {
      await sinCargas(kv, prov, id(body.facturaId));
      await kv([['HDEL', clave(prov, 'remitos'), id(body.facturaId)]]);
      return { ok: true };
    }
    case 'guardarListaReef': {
      if (prov !== 'reef') throw new Error('Solo Reef tiene lista de precios.');
      const l = limpiarListaReef(body.lista);
      await kv([['HSET', LISTA_REEF, 'actual', JSON.stringify(l)]]);
      return { ok: true, articulos: l.articulos.length };
    }
    case 'guardarEntrega': {
      const e = limpiarEntrega(body.entrega);
      const [antes] = await kv([['HGET', clave(prov, 'entregas'), e.id]]);
      await kv([['HSET', clave(prov, 'entregas'), e.id, JSON.stringify(conservarIngreso(e, antes))]]);
      return { ok: true };
    }
    case 'guardarIngreso': {
      // El día que entró la mercadería, escrito a mano (vacío = el día que se subió).
      const fid = id(body.facturaId);
      const dia = fecha(body.fecha);
      const tipo = MARKETPLACES.includes(prov) ? 'entregas' : 'facturas';
      const [crudo] = await kv([['HGET', clave(prov, tipo), fid]]);
      if (!crudo) throw new Error('No encontré esa entrega.');
      const { ingreso: _v, ...doc } = JSON.parse(crudo);
      await kv([['HSET', clave(prov, tipo), fid, JSON.stringify(dia ? { ...doc, ingreso: dia } : doc)]]);
      return { ok: true };
    }
    case 'borrarEntrega': {
      // Las marcas de carga en Shopify quedan: si se vuelve a subir la misma planilla, no se carga dos veces.
      const eid = id(body.id);
      await sinCargas(kv, prov, eid);
      await kv([['HDEL', clave(prov, 'entregas'), eid], ['HDEL', clave(prov, 'remitos'), eid], ['HDEL', clave(prov, 'archivo'), eid]]);
      return { ok: true };
    }
    case 'reservarCarga': {
      if (!CARGAN.includes(prov)) throw new Error('Acción inválida.');
      const campo = campoCarga(body);
      const marca = { estado: 'en curso', fecha: new Date().toISOString(), firma: txt(body.firma, 400), detalle: limpiarDetalleCarga(body.detalle), ...(body.factura ? { factura: txt(body.factura, 40) } : {}) };
      const [puesto, actual] = await kv([['HSETNX', clave(prov, 'cargas'), campo, JSON.stringify(marca)], ['HGET', clave(prov, 'cargas'), campo]]);
      if (Number(puesto) === 1) return { ok: true };
      let existente = null;
      try { existente = actual ? JSON.parse(actual) : null; } catch { existente = null; }
      return { ok: false, existente };
    }
    case 'terminarCarga': {
      if (!CARGAN.includes(prov)) throw new Error('Acción inválida.');
      const campo = campoCarga(body);
      if (!ESTADOS_CARGA.includes(body.estado)) throw new Error('Estado inválido.');
      const eid = campo.split('|')[0];
      const [actual, entrega, remito, ya] = await kv([['HGET', clave(prov, 'cargas'), campo], ['HGET', clave(prov, 'entregas'), eid], ['HGET', clave(prov, 'remitos'), eid], ['HGET', clave(prov, 'yasumado'), campo]]);
      const previa = json(actual);
      if (!previa) throw new Error('No encontré la marca de esa carga.');
      const hora = new Date().toISOString();
      const limpio = limpiarDetalleCarga(body.detalle);
      const marca = { ...previa, estado: body.estado, fecha: hora, detalle: { ...(previa.detalle || {}), ...limpio } };
      // Ventas de iD pasadas a Martínez (10-dic-2026, gax: «que deje el listado de las ventas y que no se borre»):
      // se SUMAN a las que ya tenía la marca, nunca la reemplazan.
      if (limpio.pasadas) marca.detalle.pasadas = [...(previa.detalle?.pasadas || []), ...limpio.pasadas].slice(-50);
      // Lo sumado antes de liberar la marca vuelve a la marca nueva: así queda anotado TODO lo que se sumó de ese
      // artículo (para el mail y para un próximo «liberar») y deja de restarse al armar la carga.
      const antes = json(ya);
      if (antes && Array.isArray(antes.talles) && antes.talles.length) {
        marca.detalle = { ...marca.detalle, talles: sumarTalles(marca.detalle.talles || [], antes.talles), unidades: num(marca.detalle.unidades || 0) + antes.talles.reduce((s, t) => s + num(t.cantidad || 0), 0) };
      }
      if (antes && Array.isArray(antes.pasadas) && antes.pasadas.length) {
        marca.detalle = { ...marca.detalle, pasadas: [...limpiarDetalleCarga({ pasadas: antes.pasadas }).pasadas, ...(marca.detalle.pasadas || [])].slice(-50) };
      }
      // Al registro va una sola vez: cuando la carga termina (de «en curso» a su resultado).
      const nueva = previa.estado === 'en curso' && !previa.registrado;
      if (nueva) marca.registrado = true;
      await kv([
        ['HSET', clave(prov, 'cargas'), campo, JSON.stringify(marca)],
        ...(antes ? [['HDEL', clave(prov, 'yasumado'), campo]] : []),
        ...(nueva ? agregarAlRegistro(eventoRegistro({ tipo: 'carga', prov, campo, marca, entrega, remito, hora, estado: body.estado })) : []),
      ]);
      return { ok: true };
    }
    case 'liberarCarga': {
      if (!CARGAN.includes(prov)) throw new Error('Acción inválida.');
      const campo = campoCarga(body);
      // La app libera sola la marca cuando Shopify rechazó la carga (no se escribió nada): eso no se
      // anota. Lo que libera la usuaria a mano sí, porque permite cargar ese artículo otra vez.
      if (body.manual !== true) {
        await kv([['HDEL', clave(prov, 'cargas'), campo]]);
        return { ok: true };
      }
      const eid = campo.split('|')[0];
      const [actual, entrega, remito] = await kv([['HGET', clave(prov, 'cargas'), campo], ['HGET', clave(prov, 'entregas'), eid], ['HGET', clave(prov, 'remitos'), eid]]);
      const previa = json(actual);
      const cmds = [['HDEL', clave(prov, 'cargas'), campo]];
      // 5-dic-2026 (gax: «¿se cargó dos veces? ¿cómo hacemos para que no pase?»; factura 0016-00006539, el short
      // 2510692 quedó «parcial» con el XL ×2 sumado y el L sin cargar; se liberó, se volvió a cargar todo y el XL se
      // sumó otra vez). Lo que la marca dice que ya se sumó queda guardado: al volver a armar la carga, esos talles
      // empiezan restados (la persona puede escribirlos a mano si en Shopify no quedaron).
      const yaTalles = (previa?.detalle?.talles || []).filter((t) => num(t?.cantidad || 0) > 0);
      // Las ventas de iD ya pasadas a Martínez también quedan guardadas (10-dic-2026): el listado no se pierde al liberar.
      const yaPasadas = previa?.detalle?.pasadas || [];
      if (previa && (yaPasadas.length || (previa.estado !== 'en curso' && yaTalles.length))) {
        const [ya] = await kv([['HGET', clave(prov, 'yasumado'), campo]]);
        const antes = json(ya);
        const juntos = previa.estado !== 'en curso' ? sumarTalles(antes?.talles || [], yaTalles) : (antes?.talles || []);
        const pasadas = limpiarDetalleCarga({ pasadas: [...(antes?.pasadas || []), ...yaPasadas].slice(-50) }).pasadas;
        cmds.push(['HSET', clave(prov, 'yasumado'), campo, JSON.stringify({ fecha: txt(previa.fecha, 40), estado: previa.estado, talles: talles(juntos), ...(pasadas.length ? { pasadas } : {}) })]);
      }
      if (previa) {
        const ev = eventoRegistro({ tipo: 'liberada', prov, campo, marca: previa, entrega, remito, hora: new Date().toISOString(), estado: previa.estado });
        cmds.push(...agregarAlRegistro({ ...ev, mensaje: txt(`Marca liberada a mano: la app deja cargar este artículo otra vez. Antes estaba «${previa.estado}».`, 600) }));
      }
      await kv(cmds);
      return { ok: true };
    }
    case 'marcarNoLlego': {
      // «Sacar de la carga (no llegó)»: queda guardado, así la entrega cuenta ese artículo como terminado.
      if (!CARGAN.includes(prov)) throw new Error('Acción inválida.');
      const campo = campoCarga(body);
      if (body.noLlego === true) await kv([['HSET', clave(prov, 'nollego'), campo, JSON.stringify({ fecha: new Date().toISOString() })]]);
      else await kv([['HDEL', clave(prov, 'nollego'), campo]]);
      return { ok: true };
    }
    case 'archivarEntrega': {
      // «cerrada»: pasa al apartado de cargadas aunque falte algo; «abierta»: vuelve a las abiertas aunque esté toda cargada.
      if (!CARGAN.includes(prov)) throw new Error('Acción inválida.');
      if (!['cerrada', 'abierta'].includes(body.estado)) throw new Error('Estado inválido.');
      await kv([['HSET', clave(prov, 'archivo'), id(body.entregaId), JSON.stringify({ estado: body.estado, fecha: new Date().toISOString() })]]);
      return { ok: true };
    }
    case 'marcarTrelloVisto': {
      // Adjuntos de Trello ya leídos que no son pedidos de este proveedor: no volver a bajarlos.
      const adj = String(body.adjunto ?? '');
      if (!/^[a-f0-9]{24}$/.test(adj)) throw new Error('Identificador inválido.');
      const version = Number.isInteger(body.version) && body.version > 0 && body.version < 1000 ? body.version : 1;
      await kv([['HSET', clave(prov, 'trello'), adj, JSON.stringify({ motivo: txt(body.motivo, 200), fecha: new Date().toISOString().slice(0, 10), version, ...firmaNota(body) })]]);
      return { ok: true };
    }
    case 'guardarTarjetas': {
      const tarjetas = limpiarTarjetas(body.tarjetas);
      await kv([['HSET', clave(prov, 'tarjetas'), ...tarjetas.flatMap(([k, e]) => [k, JSON.stringify(e)])]]);
      return { ok: true };
    }
    case 'guardarConfig': {
      const config = { condicionesPago: txt(body.config?.condicionesPago, 300) };
      await kv([['HSET', 'cf:config', prov, JSON.stringify(config)]]);
      return { ok: true };
    }
    default:
      throw new Error('Acción inválida.');
  }
}
