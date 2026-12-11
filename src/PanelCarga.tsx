// ============================================================================
// VISTA PREVIA DE UNA CARGA EN SHOPIFY (Family e iD)
// ----------------------------------------------------------------------------
// Qué se crea y qué se suma, artículo por artículo. Nada se escribe hasta confirmar.
// iD (12-nov-2026, gax): cada reposición muestra el margen con el costo nuevo de la
// factura. 50% o más = verde; menos = amarillo y hay que poner un precio nuevo para
// TODA la curva (los básicos tienen precio impuesto: se avisa, no obliga).
// ============================================================================
import { useState, type CSSProperties } from 'react';
import { fmt } from './utils/controlFacturas';
import { bajaConMargen, fotosFaltantes, leerPrecio, precioAEscribir, sugeridoBaja, resumenCarga, textoSeparar, type AjustePrecio, type EleccionesCarga, type ItemCarga, type NoEntroCarga, type OpcionCarga, type PackCarga, type PlanCarga, type TablaItem, type TalleBloqueado, type ReposicionFamily, type AltaFamily } from './utils/cargaFamily';
import { margenPct } from './utils/margen';
import { ordenesQueSalen, textoNoEntraron, type OrdenQueSale } from './utils/cargaId';
import { ordenarTalles } from './utils/ordenTalles.js';
import { Copiar } from './EntregasPartes';
import { botonChico, botonPrincipal, enlace, inputSt } from './utils/entregasUi';
import { esTalleUS, talleUS } from './utils/talleDistrinando';
import type { ColorTarget } from './utils/cargaTarget';
import { claveColorFoto, MAX_FOTOS_PRODUCTO, subirFotoProducto, type FotoProducto } from './utils/fotosProducto';

// Lo listo va en el color normal: solo resalta lo que necesita atención (12-nov-2026, gax: «hay mucho color»).
const COLOR_ITEM = { listo: 'inherit', elegir: '#fbbf24', bloqueado: '#f87171', cargado: '#94a3b8' } as const;
const VERDE = '#34d399', AMARILLO = '#fbbf24', ROJO = '#f87171', VIOLETA = '#a78bfa', NARANJA = '#fb923c';
type Eleccion = EleccionesCarga[string];

export function PanelCarga({ plan, ocupado, onConfirmar, onCancelar, sucursal, explicacion, onCantidad, onTabla, onDestino, onTalleId, sinTildar, onSku, onQuitarTalle, onQuitar, onMailSolo, onPack, onColores, tallesEnFilas }: {
  plan: PlanCarga; ocupado: boolean; onConfirmar: (e: EleccionesCarga) => void; onCancelar: () => void;
  sucursal: string; explicacion: string;
  /** iD: lo vendido en iD se separa; «cargarlo igual» lo suma (si ya se separó antes); «pasar» lo suma y mueve la venta a Martínez. */
  /** iD (12-nov-2026, gax: «yo los voy seleccionando, así los voy controlando»): empiezan destildados. */
  sinTildar?: boolean;
  /** iD (12-nov-2026, gax): la cantidad de cada talle viene sola y se puede escribir a mano. */
  onCantidad?: (codigo: string, talle: string, n: number) => void;
  /** Distrinando (13-nov-2026, gax): la tabla de talle de cada modelo se elige en un desplegable. */
  onTabla?: (codigo: string, tabla: string) => void;
  /** Distrinando (13-nov-2026, gax): en qué talle de Shopify entra cada talle que llegó, editable ('' = automático). */
  onDestino?: (codigo: string, talle: string, destino: string) => void;
  /** iD (19-nov-2026): el talle de Shopify donde entra lo que llegó, elegido de los que tiene el producto ('' = automático). */
  onTalleId?: (codigo: string, talle: string, destino: string) => void;
  /** Distrinando (13-nov-2026, gax: «que yo pueda escanear uno nuevo»): SKU escrito o escaneado a mano ('' = el que tiene). */
  onSku?: (codigo: string, talle: string, sku: string) => void;
  /** Distrinando: quitar un talle agregado a mano. */
  onQuitarTalle?: (codigo: string, talle: string) => void;
  /** Distrinando: sacar un artículo de la carga porque no llegó (va al mail), o volver a agregarlo. */
  onQuitar?: (codigo: string, quitar: boolean) => void;
  /** Distrinando: armar el mail de lo que no llegó aunque no se cargue nada. */
  onMailSolo?: () => void;
  /** iD (13-nov-2026, gax): unidades por pack escritas a mano (undefined = lo que detecta la app). */
  onPack?: (codigo: string, n: number | undefined) => void;
  /** Target (20-nov-2026, gax): los colores de un artículo, cada uno un producto aparte (null = sin colores). */
  onColores?: (codigo: string, colores: ColorTarget[] | null) => void;
  /**
   * Marketplaces (11-dic-2026, gax: «que los talles se vean más ordenaditos… como hicimos con iD»): los talles de cada
   * artículo van en una tabla, uno por fila (talle, cantidad y cómo queda el stock). Solo se ven: no se editan acá.
   */
  tallesEnFilas?: boolean;
}) {
  const quitados = new Set(plan.quitados ?? []);
  const [elecciones, setElecciones] = useState<EleccionesCarga>(() =>
    Object.fromEntries(plan.items.filter((it) => it.opciones.length).map((it) => [it.codigo, { clave: sinTildar && esCasilla(it) ? 'no' : it.opciones[0].clave }])));
  // Un artículo que pasa a «listo» después (eligió la tabla, escribió una cantidad) empieza como los demás:
  // sin tildar si así empiezan. Lo que se confirma es exactamente lo que se ve.
  const efectivas: EleccionesCarga = { ...elecciones };
  for (const it of plan.items) if (it.opciones.length && !efectivas[it.codigo]) efectivas[it.codigo] = { clave: sinTildar && esCasilla(it) ? 'no' : it.opciones[0].clave };
  // Lo que se sacó de la carga (no llegó) no se carga, esté tildado o no.
  for (const c of quitados) if (efectivas[c]) efectivas[c] = { ...efectivas[c], clave: 'no' };
  const casillas = plan.items.filter(esCasilla);
  const tildadas = casillas.filter((it) => efectivas[it.codigo].clave !== 'no').length;
  const casillasVivas = casillas.filter((it) => !quitados.has(it.codigo));
  const elegir = (codigo: string, cambio: Partial<Eleccion>) =>
    setElecciones((x) => ({ ...x, [codigo]: { ...(x[codigo] ?? efectivas[codigo] ?? { clave: 'no' }), ...cambio } }));
  const res = resumenCarga(plan, efectivas);
  // Productos nuevos tildados sin foto: no se crean (4-dic-2026, gax).
  const sinFoto = plan.items.filter((it) => !quitados.has(it.codigo) && fotosFaltantes(it, efectivas[it.codigo]).length > 0);
  return (
    <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(99,102,241,0.6)', background: 'rgba(99,102,241,0.08)' }}>
      <strong>⬆️ Carga en Shopify ({sucursal}): revisá antes de confirmar</strong>
      <div style={{ fontSize: '0.8rem', opacity: 0.8, margin: '4px 0 8px' }}>{explicacion}</div>
      {plan.avisos.map((a, i) => <div key={i} style={{ color: AMARILLO, fontSize: '0.84rem' }}>⚠️ {a}</div>)}
      {casillas.length > 0 && (sinTildar
        ? <div style={{ fontSize: '0.84rem', marginBottom: 4 }}>
          ☑️ <strong>Tildá cada artículo a medida que lo controlás:</strong> solo se carga lo tildado ({tildadas} de {casillasVivas.length}). Lo que no tildes queda pendiente y lo cargás otro día con el mismo botón.
        </div>
        : <div style={{ fontSize: '0.8rem', opacity: 0.8, marginBottom: 4 }}>
          ¿Algo no llegó todavía? Destildalo: queda pendiente y lo cargás otro día con el mismo botón.
        </div>)}
      {plan.items.map((it) => quitados.has(it.codigo)
        ? <Quitado key={it.codigo} it={it} ocupado={ocupado} onVolver={onQuitar && (() => onQuitar(it.codigo, false))} />
        : <FilaCarga key={it.codigo} it={it} eleccion={efectivas[it.codigo]} onElegir={(c) => elegir(it.codigo, c)} sinTildar={sinTildar}
          onCantidad={onCantidad && ((t, n) => onCantidad(it.codigo, t, n))}
          onTabla={onTabla && ((t) => onTabla(it.codigo, t))} onDestino={onDestino && ((t, d) => onDestino(it.codigo, t, d))}
          onTalleId={onTalleId && ((t, d) => onTalleId(it.codigo, t, d))}
          onSku={onSku && ((t, k) => onSku(it.codigo, t, k))} onQuitarTalle={onQuitarTalle && ((t) => onQuitarTalle(it.codigo, t))}
          onQuitar={onQuitar && it.estado !== 'cargado' ? () => onQuitar(it.codigo, true) : undefined} ocupado={ocupado}
          onPack={onPack && ((n) => onPack(it.codigo, n))} onColores={onColores && ((c) => onColores(it.codigo, c))}
          filas={tallesEnFilas ? sucursal : undefined} />)}
      <OrdenesQueSalen ordenes={ordenesQueSalen(plan, efectivas, sinTildar)} />
      {plan.noEntraron && plan.noEntraron.length > 0 && <NoEntraron items={plan.noEntraron} factura="" />}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        <button style={{ ...botonPrincipal, opacity: res.lineas.length && !ocupado ? 1 : 0.5, cursor: res.lineas.length && !ocupado ? 'pointer' : 'not-allowed' }}
          disabled={!res.lineas.length || ocupado} onClick={() => onConfirmar(efectivas)}>✅ Confirmar y cargar</button>
        <button style={botonChico} disabled={ocupado} onClick={onCancelar}>Cancelar</button>
        <span style={{ fontSize: '0.84rem', opacity: 0.85 }}>
          {res.lineas.length ? `${res.altas ? `${res.altas} nuevo(s) y ` : ''}${res.reposiciones} reposición(es): ${res.unidades} unidades.` : 'No hay nada elegido para cargar.'}
          {quitados.size > 0 && ` Sacaste ${quitados.size} artículo(s) que no llegaron: van al mail del final.`}
        </span>
        {sinFoto.length > 0 && <span style={{ color: NARANJA, fontSize: '0.84rem', fontWeight: 600 }}>
          📷 {sinFoto.length === 1 ? `${sinFoto[0].codigo} es un producto nuevo y no tiene foto: no se carga hasta agregarla.` : `${sinFoto.length} productos nuevos sin foto (${sinFoto.map((it) => it.codigo).join(', ')}): no se cargan hasta agregarla.`}
        </span>}
        {!res.lineas.length && quitados.size > 0 && onMailSolo && <button style={botonChico} disabled={ocupado} onClick={onMailSolo}>Armar el mail de lo que no llegó</button>}
      </div>
    </div>
  );
}

/**
 * Órdenes de iD que se llevan algo de esta entrega (12-nov-2026, gax): cuáles ya pueden salir (separalas y
 * dejalas apartadas) y cuáles todavía esperan otros artículos de iD.
 */
export function OrdenesQueSalen({ ordenes, titulo }: { ordenes: OrdenQueSale[]; titulo?: string }) {
  if (!ordenes.length) return null;
  const salen = ordenes.filter((o) => o.puede), esperan = ordenes.filter((o) => !o.puede);
  const fila = (o: OrdenQueSale) => (
    <li key={o.orden} style={{ marginTop: 2 }}>
      {/* Sin «(se prepara desde Martínez)» (16-nov-2026, gax: «junta mucho texto»): cada artículo ya dice «pasa a Martínez». */}
      <strong>{o.orden}</strong>: {o.llega.join(', ')}
      {o.faltan.length ? <span style={{ color: AMARILLO }}> — falta de iD: {o.faltan.join(', ')}</span> : null}
    </li>
  );
  return (
    <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 6, borderLeft: `4px solid ${VIOLETA}`, background: 'rgba(167,139,250,0.08)', fontSize: '0.84rem', lineHeight: 1.5 }}>
      <strong>{titulo ?? '📦 Órdenes de iD con lo que llegó'}</strong>
      {salen.length > 0 && <div style={{ marginTop: 4 }}>
        <span style={{ color: VERDE }}>✅ Ya pueden salir ({salen.length}):</span> separá esos artículos y dejalos apartados con la orden.
        <ul style={{ margin: '2px 0 0', paddingLeft: 20 }}>{salen.map(fila)}</ul>
      </div>}
      {esperan.length > 0 && <div style={{ marginTop: 6 }}>
        <span style={{ color: AMARILLO }}>⏳ Todavía no pueden salir ({esperan.length}):</span> esperan otros artículos de iD. Separá lo que llegó y guardalo hasta que llegue lo demás.
        <ul style={{ margin: '2px 0 0', paddingLeft: 20 }}>{esperan.map(fila)}</ul>
      </div>}
      <div style={{ opacity: 0.65, marginTop: 4, fontSize: '0.78rem' }}>Lo que esas órdenes tengan en Martínez lo doy por disponible.</div>
    </div>
  );
}

/**
 * Productos pedidos que no entraron (17-nov-2026, gax): iD prepara cada nota completa, así que lo que falta no va a
 * venir. Lista las ventas de iD que lo esperan para pasarlas a atención al cliente. Solo informa.
 */
export function NoEntraron({ items, factura }: { items: NoEntroCarga[]; factura: string }) {
  if (!items.length) return null;
  const unidades = items.reduce((s, x) => s + x.unidades, 0);
  const ventas = new Set(items.flatMap((x) => x.ordenes.map((o) => o.nombre))).size;
  return (
    <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 6, borderLeft: `4px solid ${NARANJA}`, background: 'rgba(251,146,60,0.08)', fontSize: '0.84rem', lineHeight: 1.5 }}>
      <strong>⛔ Productos pedidos que no entraron ({unidades} u.): a revisión</strong>
      <div style={{ opacity: 0.85 }}>
        iD prepara cada nota completa: lo que falta no va a venir. {ventas ? `Avisá a atención al cliente para solucionar ${ventas === 1 ? 'esta venta' : `estas ${ventas} ventas`}.` : 'No hay ventas de iD esperándolos.'}
      </div>
      <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
        {items.map((x, i) => (
          <li key={`${x.codigo}|${x.talle}|${i}`} style={{ marginTop: 2 }}>
            <strong>{x.codigo}</strong> {x.producto || x.descripcion}
            {x.talleShopify ? ` · talle ${x.talleShopify}` : x.talle ? ` · talle iD ${x.talle}` : ''} · {x.unidades} u. (nota {x.nota})
            <div style={{ paddingLeft: 8 }}>
              {x.ordenes.length
                ? <>Ventas que lo esperan: {x.ordenes.map((o) => `${o.nombre}${o.talle ? ` (talle ${o.talle})` : ''}${o.cantidad > 1 ? ` ×${o.cantidad}` : ''}${o.motivo ? ` [${o.motivo}]` : ''}`).join(', ')}</>
                : <span style={{ opacity: 0.7 }}>Sin ventas pendientes en iD.</span>}
              {x.aviso && <div style={{ color: AMARILLO }}>⚠️ {x.aviso}</div>}
            </div>
          </li>
        ))}
      </ul>
      <div style={{ marginTop: 6 }}><Copiar texto={textoNoEntraron(items, factura)} etiqueta="📋 Copiar para atención al cliente" /></div>
    </div>
  );
}

/** Con una sola cosa para hacer, una casilla deja dejarlo para otro día (lo que no llegó todavía). */
const esCasilla = (it: ItemCarga) => it.estado === 'listo' && it.opciones.length === 1;

function FilaCarga({ it, eleccion, onElegir, onCantidad, onTabla, onDestino, onTalleId, onSku, onQuitarTalle, onQuitar, ocupado, sinTildar, onPack, onColores, filas }: {
  it: ItemCarga; eleccion?: Eleccion; onElegir: (c: Partial<Eleccion>) => void;
  onCantidad?: (talle: string, n: number) => void; onTabla?: (tabla: string) => void; onDestino?: (talle: string, destino: string) => void;
  onTalleId?: (talle: string, destino: string) => void;
  onSku?: (talle: string, sku: string) => void; onQuitarTalle?: (talle: string) => void; onQuitar?: () => void;
  ocupado: boolean; sinTildar?: boolean; onPack?: (n: number | undefined) => void;
  onColores?: (c: ColorTarget[] | null) => void;
  /** Marketplaces: los talles en filas, solo para ver. Es la sucursal donde se suma. */
  filas?: string;
}) {
  const [packAbierto, setPackAbierto] = useState(false);
  const op = it.opciones.find((o) => o.clave === (eleccion?.clave ?? it.opciones[0]?.clave));
  const a = op?.accion;
  const casilla = esCasilla(it);
  const fuera = casilla && !a;
  // El cartel «vendido en iD» se ve aunque el artículo todavía no esté tildado.
  const sep = op ?? (casilla ? it.opciones[0] : undefined);
  const altaEnFilas = !!filas && a?.tipo === 'alta' && !a.variantes.every((v) => v.talle === 'Default Title');
  return (
    <div style={{ borderTop: '2px solid rgba(255,255,255,0.2)', padding: '14px 0 12px', fontSize: '0.84rem', lineHeight: 1.55 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {casilla && <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center', cursor: 'pointer' }} title={sinTildar ? 'Tildalo cuando lo controlaste: solo se carga lo tildado' : 'Destildalo si todavía no llegó: queda pendiente'}>
          <input type="checkbox" style={{ width: 18, height: 18, margin: 0, cursor: 'pointer' }} checked={!fuera} onChange={(ev) => onElegir({ clave: ev.target.checked ? it.opciones[0].clave : 'no' })} />
        </label>}
        <strong style={{ color: COLOR_ITEM[it.estado], opacity: fuera ? 0.55 : 1 }}>{it.codigo}</strong>
        <span style={{ opacity: fuera ? 0.5 : 0.8 }}>{it.descripcion} · {it.unidades} u.</span>
        {fuera && (sinTildar
          ? <span style={{ fontSize: '0.8rem', opacity: 0.6 }}>sin tildar: no se carga</span>
          : <span style={{ fontSize: '0.8rem', color: AMARILLO }}>queda pendiente: no se carga ahora</span>)}
        {onQuitar && <button style={{ ...botonChico, padding: '1px 8px', marginLeft: 'auto', opacity: 0.85 }} disabled={ocupado}
          title="No llegó: no se carga y aparece en el mail del final para avisar al proveedor" onClick={onQuitar}>Sacar de la carga (no llegó)</button>}
        {it.opciones.length > 1 && <select value={eleccion?.clave ?? it.opciones[0].clave} onChange={(ev) => onElegir({ clave: ev.target.value })} style={{ ...inputSt, maxWidth: '100%' }}>
          {it.opciones.map((o) => <option key={o.clave} value={o.clave} disabled={!!o.bloqueo}>{o.etiqueta}{o.bloqueo ? ' (no se puede)' : ''}</option>)}
        </select>}
      </div>
      {/* Todo lo del artículo va con sangría: la casilla queda sola a la izquierda (13-nov-2026, gax). */}
      <div style={{ paddingLeft: casilla ? 28 : 0 }}>
      {onCantidad && onDestino && it.talles?.length ? <TallesFilas it={it} a={a} ocupado={ocupado} onCantidad={onCantidad} onDestino={onDestino} onSku={onSku} onQuitarTalle={onQuitarTalle} /> : null}
      {onCantidad && !onDestino && it.talles?.length ? <>
        {onPack && (it.pack || packAbierto) ? <PackFila pack={it.pack} disabled={ocupado} onCambio={onPack} /> : null}
        {onTalleId ? <TallesFilasId it={it} a={a ?? sep?.accion} ocupado={ocupado} onCantidad={onCantidad} onTalleId={onTalleId} />
          : <div style={{ marginTop: 4, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ opacity: 0.8 }}>Llegó para cargar{it.pack && it.pack.unidades > 1 ? ' (en unidades)' : ''}:</span>
            {it.talles.map((t) => <span key={t.talle} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
              {t.yaCargado ? <YaCargado talle={t.talle} y={t.yaCargado} />
                : <CantidadTalle talle={t.talle} cantidad={t.cantidad} original={t.original} disabled={ocupado} onCambio={(n) => onCantidad(t.talle, n)} />}
            </span>)}
          </div>}
        {onPack && !it.pack && !packAbierto && <div style={{ marginTop: 2 }}><button style={{ ...enlace, fontSize: '0.8rem', opacity: 0.85 }} disabled={ocupado}
          title="Si la factura cobra un pack con varias unidades, escribí cuántas trae" onClick={() => setPackAbierto(true)}>¿Viene en pack?</button></div>}
      </> : null}
      {it.tabla && <TablaTalle t={it.tabla} onTabla={onTabla} ocupado={ocupado} />}
      {sep?.separar?.length ? <Separar op={sep} /> : null}
      {it.motivo && <div style={{ color: COLOR_ITEM[it.estado], marginTop: 2 }}>{it.estado === 'bloqueado' ? '⛔ ' : ''}{it.motivo}</div>}
      {it.opciones.filter((o) => o.bloqueo && it.opciones.length > 1).map((o) => <div key={o.clave} style={{ opacity: 0.75 }}>· {o.etiqueta}: {o.bloqueo}</div>)}
      {onColores && it.coloresPosibles && it.estado !== 'cargado' ? <Colores it={it} op={it.opciones.find((o) => o.partes)} titulo={eleccion?.titulo} disabled={ocupado} onColores={onColores} onTitulo={(titulo) => onElegir({ titulo })}
        fotosColor={eleccion?.fotosColor} onFotosColor={(color, fotos) => onElegir({ fotosColor: { ...(eleccion?.fotosColor ?? {}), [claveColorFoto(color)]: fotos } })} /> : null}
      {a?.tipo === 'alta' && !op?.partes && <div style={{ marginTop: 4 }}>
        Crear producto nuevo: <input value={eleccion?.titulo ?? a.titulo} onChange={(ev) => onElegir({ titulo: ev.target.value })} style={{ ...inputSt, width: 'min(420px, 100%)' }} />
        {a.precioEditable && <PrecioAlta a={a} precio={eleccion?.precio} disabled={ocupado} onPrecio={(precio) => onElegir({ precio })} />}
        <FotosAlta fotos={eleccion?.fotos ?? []} nombre={eleccion?.titulo ?? a.titulo} disabled={ocupado} onFotos={(fotos) => onElegir({ fotos })} />
        <div style={{ opacity: 0.8, marginTop: 2 }}>
          {a.vendor ? `Marca ${a.vendor} · ` : ''}Tipo {a.productType}{a.precioEditable ? '' : ` · precio ${fmt(a.precio)}`}{a.lista ? (a.precio > Math.round(a.lista * 2) ? ` (lista ${fmt(a.lista)} × 2 = ${fmt(Math.round(a.lista * 2))} no llega al 50%: subido)` : ` (lista ${fmt(a.lista)} × 2)`) : ''} · costo {fmt(a.costo)}{a.lista && a.bonificacion ? ` (lista − ${a.bonificacion}%)` : ''}{a.lista ? ` · margen ${pct(margenPct(a.precio, a.costo))}` : ''}{altaEnFilas ? '' : ` · ${a.variantes.map((v) => `${v.talle === 'Default Title' ? 'sin talle' : v.talle}:${v.cantidad}`).join(' ')}`} · SKU {a.variantes[0]?.sku}{a.variantes.length > 1 ? '…' : ''} · etiquetas {a.etiquetas.join(', ')}
        </div>
        {altaEnFilas && <TallesVer filas={a.variantes.map((v) => ({ talle: v.talle, cantidad: v.cantidad, stock: `nuevo con ${v.cantidad}` }))} sucursal={filas!} />}
      </div>}
      {a?.tipo === 'reposicion' && !op?.partes && (filas && !onCantidad
        ? <>
          <Reposicion a={a} enFilas={[...a.lineas.map((l) => l.talle), ...(a.crear ?? []).map((c) => c.talle)]} />
          <TallesVer sucursal={filas} filas={[
            ...a.lineas.map((l) => ({ talle: l.talle, cantidad: l.suma, stock: l.actual === null ? `alta con ${l.suma}` : `${l.actual} → ${l.actual + l.suma}` })),
            ...(a.crear ?? []).map((c) => ({ talle: c.talle, cantidad: c.suma, stock: `talle nuevo con ${c.suma}` })),
          ]} />
        </>
        : <Reposicion a={a} enFilas={onCantidad && (onDestino || onTalleId) && it.talles?.length ? it.talles.map((t) => t.destino ?? '') : []} />)}
      {a?.tipo === 'reposicion' && !op?.partes && a.ajuste && <Ajuste a={a.ajuste} precio={eleccion?.precio} onPrecio={(precio) => onElegir({ precio })} />}
      {op?.avisos.map((x, i) => <div key={i} style={{ color: AMARILLO, marginTop: 6, fontSize: '0.8rem' }}>⚠️ {x}</div>)}
      </div>
    </div>
  );
}

/**
 * Target (20-nov-2026, gax: «esta gorra va a estar en blanco, en negro, en verde… que dé lo mismo que el total de las
 * unidades que entraron»): cada color es un producto aparte. Ni la factura ni el remito dicen los colores: se escriben
 * acá con sus unidades, y la suma tiene que dar lo que llegó (si no, el artículo no se carga).
 */
type PropsFotosColor = { fotosColor?: Record<string, FotoProducto[]>; onFotosColor: (color: string, fotos: FotoProducto[]) => void };
function Colores({ it, op, titulo, disabled, onColores, onTitulo, fotosColor, onFotosColor }: {
  it: ItemCarga; op?: OpcionCarga; titulo?: string; disabled: boolean; onColores: (c: ColorTarget[] | null) => void; onTitulo: (t: string) => void;
} & PropsFotosColor) {
  if (!it.colores) {
    const posibles = it.coloresPosibles ?? [];
    return (
      <div style={{ marginTop: 4 }}>
        <button style={{ ...botonChico, padding: '2px 10px' }} disabled={disabled}
          title="Cada color se crea (o se suma) como un producto aparte; la suma de los colores tiene que dar lo que llegó"
          onClick={() => onColores(posibles.length ? posibles.map((color) => ({ color, cantidad: 0 })) : [{ color: '', cantidad: it.unidades }])}>
          🎨 Viene en varios colores
        </button>
        {posibles.length ? <span style={{ opacity: 0.7, marginLeft: 8, fontSize: '0.8rem' }}>Ya hay en Shopify: {posibles.join(', ')}</span> : null}
      </div>
    );
  }
  return <ColoresEditor key={it.codigo} it={it} op={op} titulo={titulo} disabled={disabled} onColores={onColores} onTitulo={onTitulo} fotosColor={fotosColor} onFotosColor={onFotosColor} />;
}

function ColoresEditor({ it, op, titulo, disabled, onColores, onTitulo, fotosColor, onFotosColor }: {
  it: ItemCarga; op?: OpcionCarga; titulo?: string; disabled: boolean; onColores: (c: ColorTarget[] | null) => void; onTitulo: (t: string) => void;
} & PropsFotosColor) {
  const [filas, setFilas] = useState(() => (it.colores ?? []).map((c) => ({ color: c.color, cant: String(c.cantidad) })));
  const leer = (x: string) => (/^\s*\d+\s*$/.test(x) ? Number(x) : NaN);
  const cambiar = (nuevas: typeof filas) => { setFilas(nuevas); onColores(nuevas.map((f) => ({ color: f.color, cantidad: leer(f.cant) }))); };
  const suma = filas.reduce((s, f) => s + (Number.isFinite(leer(f.cant)) ? leer(f.cant) : 0), 0);
  const dif = suma - it.unidades;
  const info = it.colores ?? [];
  const base = titulo ?? op?.tituloBase ?? it.tituloBase;
  return (
    <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 6, background: 'rgba(255,255,255,0.04)' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <strong>🎨 Colores</strong>
        <span style={{ opacity: 0.75, fontSize: '0.8rem' }}>cada color es un producto aparte</span>
        <button style={{ ...enlace, fontSize: '0.8rem', marginLeft: 'auto' }} disabled={disabled} onClick={() => onColores(null)}>Sin colores (un solo producto)</button>
      </div>
      {base !== undefined && <div style={{ marginTop: 4 }}>
        Nombre (se le agrega el color): <input value={base} disabled={disabled} onChange={(ev) => onTitulo(ev.target.value)} style={{ ...inputSt, width: 'min(360px, 100%)' }} />
      </div>}
      {filas.map((f, i) => {
        const x = info[i];
        const n = leer(f.cant);
        return (
          <div key={i} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
            <input value={f.color} disabled={disabled} placeholder="Color (ej. Negro)" aria-label={`Color ${i + 1}`}
              onChange={(ev) => cambiar(filas.map((g, j) => (j === i ? { ...g, color: ev.target.value } : g)))}
              style={{ ...inputSt, width: 150, borderColor: f.color.trim() ? undefined : NARANJA }} />
            <input value={f.cant} disabled={disabled} inputMode="numeric" aria-label={`Unidades de ${f.color || `color ${i + 1}`}`}
              onChange={(ev) => cambiar(filas.map((g, j) => (j === i ? { ...g, cant: ev.target.value } : g)))} onFocus={(ev) => ev.target.select()}
              style={{ ...inputSt, width: 56, borderColor: Number.isFinite(n) ? undefined : ROJO }} />
            <span>u.</span>
            {x && f.color.trim() && n > 0 ? <span style={{ opacity: 0.8, fontSize: '0.8rem' }}>
              {x.nuevo ? <>→ nuevo «{`${base ?? ''} ${f.color.trim()}`.trim()}» · SKU {x.sku}</> : <>→ suma en «{x.producto}»</>}
            </span> : null}
            {x?.nuevo && f.color.trim() && n > 0 ? <FotosAlta compacto fotos={fotosColor?.[claveColorFoto(f.color)] ?? []} nombre={`${base ?? ''} ${f.color.trim()}`.trim()}
              disabled={disabled} onFotos={(fotos) => onFotosColor(f.color, fotos)} /> : null}
            {filas.length > 1 && <button style={{ ...botonChico, padding: '1px 8px' }} disabled={disabled} onClick={() => cambiar(filas.filter((_, j) => j !== i))}>Quitar</button>}
          </div>
        );
      })}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
        <button style={{ ...botonChico, padding: '1px 10px' }} disabled={disabled} onClick={() => cambiar([...filas, { color: '', cant: '0' }])}>＋ Agregar color</button>
        <span style={{ color: dif === 0 ? VERDE : NARANJA, fontWeight: 600 }}>
          Suman {suma} de {it.unidades} u.{dif === 0 ? ' ✓' : dif < 0 ? ` · faltan ${-dif}` : ` · sobran ${dif}`}
        </span>
      </div>
    </div>
  );
}

/**
 * Fotos del producto nuevo (4-dic-2026, gax: «un iconito de agregar foto y que eso se cargue en Shopify… que no deje
 * terminar la carga si no se agregan esas fotos»). Cada foto se sube a Shopify apenas se elige (lugar temporal); el
 * producto se crea con ellas al confirmar. Sin ninguna, ese producto no se carga.
 */
export function FotosAlta({ fotos, nombre, disabled, onFotos, compacto }: { fotos: FotoProducto[]; nombre: string; disabled: boolean; onFotos: (f: FotoProducto[]) => void; compacto?: boolean }) {
  const [subiendo, setSubiendo] = useState(0);
  const [error, setError] = useState('');
  const elegir = async (files: File[]) => {
    if (!files.length) return;
    const lugar = MAX_FOTOS_PRODUCTO - fotos.length;
    if (lugar <= 0) { setError(`Máximo ${MAX_FOTOS_PRODUCTO} fotos por producto.`); return; }
    setError(''); setSubiendo(Math.min(files.length, lugar));
    let nuevas = fotos;
    for (const file of files.slice(0, lugar)) {
      try { nuevas = [...nuevas, await subirFotoProducto(file, nombre)]; onFotos(nuevas); }
      catch (e) { setError(e instanceof Error ? e.message : 'No se pudo subir la foto.'); }
      setSubiendo((n) => Math.max(0, n - 1));
    }
  };
  const falta = !fotos.length;
  const tam = compacto ? 34 : 56;
  return (
    <div style={{ marginTop: compacto ? 0 : 6, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {!compacto && <span style={{ fontWeight: 600 }}>Foto del producto:</span>}
      {fotos.map((f, i) => <span key={f.url} style={{ position: 'relative', display: 'inline-block' }}>
        {f.vista
          ? <img src={f.vista} alt={`Foto ${i + 1}`} style={{ width: tam, height: tam, objectFit: 'cover', borderRadius: 6, border: '1px solid rgba(255,255,255,0.25)' }} />
          : <span style={{ display: 'inline-flex', width: tam, height: tam, alignItems: 'center', justifyContent: 'center', borderRadius: 6, border: '1px solid rgba(255,255,255,0.25)' }}>🖼️</span>}
        <button aria-label={`Quitar foto ${i + 1}`} disabled={disabled || subiendo > 0} onClick={() => onFotos(fotos.filter((_, j) => j !== i))}
          style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: 9, border: 'none', background: ROJO, color: 'white', fontSize: 11, lineHeight: '18px', padding: 0, cursor: 'pointer' }}>✕</button>
      </span>)}
      {fotos.length < MAX_FOTOS_PRODUCTO && <label style={{ ...botonChico, cursor: disabled || subiendo ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
        borderColor: falta ? NARANJA : undefined, padding: compacto ? '1px 8px' : '6px 12px', fontSize: compacto ? '0.8rem' : '0.86rem' }}>
        📷 {subiendo ? 'Subiendo…' : fotos.length ? 'Agregar otra' : 'Agregar foto'}
        <input type="file" accept="image/*" multiple hidden disabled={disabled || subiendo > 0}
          onChange={(ev) => { const fs = [...(ev.target.files ?? [])]; ev.target.value = ''; void elegir(fs); }} />
      </label>}
      {falta && !subiendo && <span style={{ color: NARANJA, fontSize: '0.8rem' }}>{compacto ? 'falta la foto' : '⛔ Obligatoria: sin foto este producto no se crea.'}</span>}
      {!falta && !compacto && <span style={{ color: VERDE, fontSize: '0.8rem' }}>✓ {fotos.length} foto(s): se suben a Shopify al crear el producto.</span>}
      {error && <span style={{ color: ROJO, fontSize: '0.8rem' }}>{error}</span>}
    </div>
  );
}

/**
 * Ullua (19-nov-2026): el precio de venta del producto nuevo es una sugerencia (c/u sin IVA × 2, al 999) y se puede
 * cambiar antes de crear. Vacío = el sugerido.
 */
function PrecioAlta({ a, precio, disabled, onPrecio }: { a: AltaFamily; precio?: number; disabled: boolean; onPrecio: (p: number | undefined) => void }) {
  const [texto, setTexto] = useState(precio === undefined ? '' : String(precio));
  const valido = precio !== undefined && Number.isFinite(precio) && precio > 0;
  const final = valido ? Math.round(precio!) : a.precio;
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
      <span>Precio de venta:</span>
      <input value={texto} disabled={disabled} inputMode="numeric" placeholder={String(a.precio)}
        onChange={(ev) => { setTexto(ev.target.value); onPrecio(ev.target.value.trim() ? leerPrecio(ev.target.value) : undefined); }}
        style={{ ...inputSt, width: 110, borderColor: texto.trim() && !valido ? ROJO : undefined }} />
      <span style={{ opacity: 0.8 }}>
        {texto.trim() && !valido ? <span style={{ color: ROJO }}>no es un precio: se usa el sugerido {fmt(a.precio)}</span>
          : <>sugerido {fmt(a.precio)}{a.origenPrecio ? ` (${a.origenPrecio})` : a.precioBase ? ` (c/u sin IVA ${fmt(a.precioBase)} × 2)` : ''} · margen {pct(margenPct(final, a.costo))}</>}
      </span>
    </div>
  );
}

const mismo = (x: string, y: string) => x.trim().replace(',', '.').toUpperCase() === y.trim().replace(',', '.').toUpperCase();
type Repo = ReposicionFamily;

/** Cómo queda el stock de Martínez en ese talle de Shopify (lo mismo que dice la línea «Se suma en…»). */
function stockDe(a: Repo | undefined, destino: string | undefined): string {
  if (!a || !destino) return '—';
  const l = a.lineas.find((x) => mismo(x.talle, destino));
  if (l) return l.actual === null ? `alta con ${l.suma}` : `${l.actual} → ${l.actual + l.suma}`;
  const c = a.crear?.find((x) => mismo(x.talle, destino));
  return c ? `talle nuevo con ${c.suma}` : '—';
}

/** Dónde se suma. Con los talles en filas, acá van solo los talles que no tienen fila (si hubiera). */
function Reposicion({ a, enFilas }: { a: Repo; enFilas: string[] }) {
  const fuera = (t: string) => !enFilas.some((d) => d && mismo(d, t));
  const resto = [
    ...a.lineas.filter((l) => fuera(l.talle)).map((l) => (l.actual === null ? `${l.talle} alta con ${l.suma}` : `${l.talle} ${l.actual}→${l.actual + l.suma}`)),
    ...(a.crear ?? []).filter((c) => fuera(c.talle)).map((c) => `${c.talle} (talle nuevo) con ${c.suma}`),
  ];
  const suma = a.lineas.length || a.crear?.length;
  return (
    <div style={{ marginTop: 6 }}>
      {!suma ? <>«{a.titulo}»: no se suma stock (vendido en iD), solo precio y costo</>
        : enFilas.length ? <>Se suma en «{a.titulo}»{resto.length ? `: ${resto.join(' · ')}` : '.'}</>
        : <>Sumar en «{a.titulo}»: {resto.join(' · ')}</>}
      {a.renombrar?.length ? <div style={{ color: AMARILLO }}>
        Talles que se renombran en Shopify (mismo SKU y stock): {a.renombrar.map((r) => `${r.talle} → ${r.nuevo}${r.sku ? ` (${r.sku})` : ''}`).join(' · ')}
      </div> : null}
      {a.etiquetas?.length ? <div style={{ opacity: 0.8 }}>Etiquetas que se agregan: {a.etiquetas.join(', ')}{a.quitarEtiquetas?.length ? ` (se saca ${a.quitarEtiquetas.join(', ')})` : ''}</div> : null}
    </div>
  );
}

/**
 * Distrinando (13-nov-2026, gax: «que los talles aparezcan como en filas para distinguir cada talle por separado»):
 * un talle por fila, con lo que llegó, el talle de Shopify donde entra, su SKU y cómo queda el stock de Martínez.
 */
function TallesFilas({ it, a, ocupado, onCantidad, onDestino, onSku, onQuitarTalle }: {
  it: ItemCarga; a: Repo | AltaFamily | null | undefined; ocupado: boolean;
  onCantidad: (talle: string, n: number) => void; onDestino: (talle: string, destino: string) => void;
  onSku?: (talle: string, sku: string) => void; onQuitarTalle?: (talle: string) => void;
}) {
  const repo = a?.tipo === 'reposicion' ? a : undefined;
  const th: CSSProperties = { textAlign: 'left', fontWeight: 600, fontSize: '0.76rem', opacity: 0.7, padding: '2px 12px 4px 0', whiteSpace: 'nowrap' };
  const td: CSSProperties = { padding: '4px 12px 4px 0', borderTop: '1px solid rgba(255,255,255,0.08)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Talle que llegó</th><th style={th}>Pares</th><th style={th}>Talle en Shopify</th><th style={th}>SKU en Shopify</th>{repo ? <th style={th}>Stock en Martínez</th> : null}{onQuitarTalle ? <th style={th} /> : null}
          </tr></thead>
          <tbody>{(it.talles ?? []).map((t) => (
            <tr key={t.talle}>
              <td style={td}><strong>{t.talle}</strong></td>
              <td style={td}>{t.yaCargado ? <YaCargado talle={t.talle} sinTalle y={t.yaCargado} />
                : <CantidadTalle talle={t.talle} sinTalle cantidad={t.cantidad} original={t.original} disabled={ocupado} onCambio={(n) => onCantidad(t.talle, n)} />}</td>
              <td style={td}>{t.yaCargado ? (t.destino || '—') : t.destino !== undefined
                ? <DestinoTalle talle={t.talle} sinEtiqueta destino={t.destino} manual={!!t.destinoManual} nuevo={!!t.nuevo} renombra={t.renombra} disabled={ocupado} onCambio={(d) => onDestino(t.talle, d)} />
                : '—'}</td>
              <td style={td}>{t.sku === undefined ? '—'
                : onSku ? <SkuTalle talle={t.talle} sku={t.sku} manual={!!t.skuManual} nuevo={!!t.nuevo} disabled={ocupado} onCambio={(k) => onSku(t.talle, k)} />
                : <span title={t.nuevo ? 'SKU que va a llevar el talle nuevo' : 'SKU que tiene hoy ese talle en Shopify'}
                  style={{ fontFamily: 'monospace', fontSize: '0.8rem', padding: '1px 6px', borderRadius: 4, background: 'rgba(0,0,0,0.2)', userSelect: 'all', opacity: t.sku ? 1 : 0.6 }}>
                  {t.sku || 'sin SKU'}
                </span>}</td>
              {repo ? <td style={td}>{stockDe(repo, t.destino)}</td> : null}
              {onQuitarTalle ? <td style={td}>{t.original === 0
                ? <button style={{ ...botonChico, padding: '1px 8px' }} disabled={ocupado} title="Sacar este talle agregado" onClick={() => onQuitarTalle(t.talle)}>Quitar</button>
                : null}</td> : null}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div style={{ marginTop: 4 }}><AgregarTalle disabled={ocupado} existentes={(it.talles ?? []).map((t) => t.talle)} onAgregar={(t, n) => onCantidad(t, n)} /></div>
    </div>
  );
}

/**
 * Marketplaces (11-dic-2026, gax: «que los talles se vean más ordenaditos, tipo con una S, una rayita, un 2 al lado…
 * como hicimos con iD»): un talle por fila, ordenados (S, M, L…; 35, 36…), con cuánto llegó y cómo queda el stock.
 * Solo para ver: las cantidades se corrigen en la planilla o el remito.
 */
function TallesVer({ filas, sucursal }: { filas: { talle: string; cantidad: number; stock: string }[]; sucursal: string }) {
  const orden = ordenarTalles(filas.map((f) => f.talle));
  const lista = orden ? orden.map((t) => filas.find((f) => f.talle === t)!).filter(Boolean) : filas;
  const th: CSSProperties = { textAlign: 'left', fontWeight: 600, fontSize: '0.76rem', opacity: 0.7, padding: '2px 16px 4px 0', whiteSpace: 'nowrap' };
  const td: CSSProperties = { padding: '3px 16px 3px 0', borderTop: '1px solid rgba(255,255,255,0.08)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  const lugar = sucursal.replace(/^[^\p{L}\p{N}]+/u, '').trim() || sucursal;
  return (
    <div style={{ marginTop: 6, overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse' }} aria-label="Talles">
        <thead><tr><th style={th}>Talle</th><th style={th}>Cantidad</th><th style={th}>Stock en {lugar}</th></tr></thead>
        <tbody>{lista.map((f) => (
          <tr key={f.talle}>
            <td style={td}><strong>{f.talle === 'Default Title' ? 'sin talle' : f.talle}</strong></td>
            <td style={td}>{f.cantidad}</td>
            <td style={td}>{f.stock}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/**
 * iD (10-dic-2026, gax: «está un poco confuso lo de los talles… tal vez en fila quede mejor»): como Distrinando,
 * un talle por fila con lo que llegó (editable), el talle de Shopify donde entra y cómo queda el stock de Martínez.
 */
function TallesFilasId({ it, a, ocupado, onCantidad, onTalleId }: {
  it: ItemCarga; a: Repo | AltaFamily | null | undefined; ocupado: boolean;
  onCantidad: (talle: string, n: number) => void; onTalleId?: (talle: string, destino: string) => void;
}) {
  const repo = a?.tipo === 'reposicion' ? a : undefined;
  const alta = a?.tipo === 'alta';
  const th: CSSProperties = { textAlign: 'left', fontWeight: 600, fontSize: '0.76rem', opacity: 0.7, padding: '2px 16px 4px 0', whiteSpace: 'nowrap' };
  const td: CSSProperties = { padding: '4px 16px 4px 0', borderTop: '1px solid rgba(255,255,255,0.08)', whiteSpace: 'nowrap', verticalAlign: 'middle' };
  return (
    <div style={{ marginTop: 6, overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'collapse' }}>
        <thead><tr>
          <th style={th}>Talle que llegó</th><th style={th}>{it.pack && it.pack.unidades > 1 ? 'Unidades' : 'Cantidad'}</th><th style={th}>Talle en Shopify</th>{repo || alta ? <th style={th}>Stock en Martínez</th> : null}
        </tr></thead>
        <tbody>{(it.talles ?? []).map((t) => (
          <tr key={t.talle}>
            <td style={td}><strong>{t.talle}</strong></td>
            <td style={td}>{t.yaCargado ? <YaCargado talle={t.talle} sinTalle y={t.yaCargado} />
              : <CantidadTalle talle={t.talle} sinTalle cantidad={t.cantidad} original={t.original} disabled={ocupado} onCambio={(n) => onCantidad(t.talle, n)} />}</td>
            <td style={td}>{onTalleId && t.enShopify?.length && t.cantidad > 0 && !t.yaCargado
              ? <TalleShopify enFila nuevo={!!t.nuevo} talle={t.talle} destino={t.destino ?? ''} manual={!!t.destinoManual} problema={t.problema}
                opciones={t.enShopify} disabled={ocupado} onCambio={(d) => onTalleId(t.talle, d)} />
              : t.destino ? <strong>{t.destino}</strong>
              : t.problema ? <span style={{ color: NARANJA, fontSize: '0.78rem' }}>{t.problema}</span> : '—'}</td>
            {repo ? <td style={td}>{t.cantidad > 0 || t.yaCargado ? stockDe(repo, t.destino) : '—'}</td> : alta ? <td style={td}>{t.cantidad > 0 ? `nuevo con ${t.cantidad}` : '—'}</td> : null}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Distrinando: la tabla de talle del modelo. Las que no coinciden con lo que informa el proveedor no se pueden elegir. */
function TablaTalle({ t, onTabla, ocupado }: { t: TablaItem; onTabla?: (tabla: string) => void; ocupado: boolean }) {
  const falta = t.hace && !t.elegida;
  const bloqueadas = t.opciones.filter((o) => o.bloqueo);
  return (
    <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.14)', borderLeft: `4px solid ${falta ? AMARILLO : 'transparent'}` }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span>📏 Tabla de talle{t.actual ? ` (hoy: ${t.actual})` : ''}:</span>
        <select value={t.elegida} disabled={ocupado || !onTabla} onChange={(ev) => onTabla?.(ev.target.value)} aria-label="Tabla de talle"
          style={{ ...inputSt, maxWidth: '100%', borderColor: falta ? AMARILLO : undefined }}>
          {t.opciones.map((o) => <option key={o.clave} value={o.clave} disabled={!!o.bloqueo}>{o.etiqueta}{o.bloqueo ? ' (no coincide)' : ''}</option>)}
        </select>
      </div>
      {t.avisos.map((x, i) => <div key={i} style={{ color: AMARILLO, marginTop: 4, fontSize: '0.8rem' }}>⚠️ {x}</div>)}
      {bloqueadas.length > 0 && <details style={{ opacity: 0.7, marginTop: 4, fontSize: '0.78rem' }}>
        <summary style={{ cursor: 'pointer' }}>Por qué no se pueden elegir otras tablas</summary>
        No se pueden elegir: {bloqueadas.map((o) => `${o.clave} (${o.bloqueo})`).join(' · ')}.
      </details>}
    </div>
  );
}

/** Un artículo que se sacó de la carga (no llegó): no se carga y va al mail del final. */
function Quitado({ it, ocupado, onVolver }: { it: ItemCarga; ocupado: boolean; onVolver?: () => void }) {
  return (
    <div style={{ borderTop: '2px solid rgba(255,255,255,0.2)', padding: '10px 0', fontSize: '0.84rem', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', opacity: 0.75 }}>
      <strong style={{ textDecoration: 'line-through' }}>{it.codigo}</strong>
      <span style={{ textDecoration: 'line-through' }}>{it.descripcion} · {it.unidades} u.</span>
      <span style={{ color: AMARILLO }}>sacado de la carga: no llegó (va en el mail del final)</span>
      {onVolver && <button style={{ ...botonChico, padding: '1px 8px' }} disabled={ocupado} onClick={onVolver}>Volver a agregarlo</button>}
    </div>
  );
}

/**
 * Distrinando (13-nov-2026, gax: «que yo pueda escanear uno nuevo»): el SKU de ese talle, editable. Se escribe o se
 * escanea (el lector escribe y aprieta Enter). Vacío = vuelve al que tiene. Si es un EAN, también va como código de barras.
 */
function SkuTalle({ talle, sku, manual, nuevo, disabled, onCambio }: {
  talle: string; sku: string; manual: boolean; nuevo: boolean; disabled: boolean; onCambio: (k: string) => void;
}) {
  const [texto, setTexto] = useState(sku);
  const [antes, setAntes] = useState(sku);
  if (antes !== sku) { setAntes(sku); setTexto(sku); }
  const aplicar = () => {
    const t = texto.trim();
    if (t === sku) return;
    if (!t) { onCambio(''); return; }
    if (/^\S{1,100}$/.test(t)) onCambio(t); else setTexto(sku);
  };
  return (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
      <input value={texto} disabled={disabled} aria-label={`SKU de ${talle}`} placeholder="sin SKU"
        title={nuevo ? 'SKU que va a llevar el talle nuevo. Escribí o escaneá otro si querés.' : 'SKU que tiene hoy ese talle en Shopify. Escribí o escaneá otro para cambiarlo; borralo para dejar el que tiene.'}
        onChange={(ev) => setTexto(ev.target.value)} onBlur={aplicar} onKeyDown={(ev) => { if (ev.key === 'Enter') aplicar(); }} onFocus={(ev) => ev.target.select()}
        style={{ ...inputSt, width: 150, padding: '2px 6px', fontFamily: 'monospace', fontSize: '0.8rem', borderColor: manual ? AMARILLO : undefined }} />
      {manual && <span style={{ fontSize: '0.72rem', color: AMARILLO }}>(nuevo SKU)</span>}
    </span>
  );
}

/**
 * Distrinando: el talle de Shopify donde entra lo que llegó (gax: «que se puedan poner los talles en donde realmente
 * entraron»). Viene el que da el SKU, la nota o la tabla; se puede escribir otro. Vacío = vuelve al automático.
 */
function DestinoTalle({ talle, destino, manual, nuevo, renombra, disabled, onCambio, sinEtiqueta }: {
  talle: string; destino: string; manual: boolean; nuevo: boolean; disabled: boolean; onCambio: (d: string) => void; sinEtiqueta?: boolean;
  /** El talle que tiene hoy esa variante, que se renombra a `destino` (mismo SKU y stock). */
  renombra?: string;
}) {
  const [texto, setTexto] = useState(destino);
  const [antes, setAntes] = useState(destino);
  if (antes !== destino) { setAntes(destino); setTexto(destino); }
  const aplicar = () => {
    const t = texto.trim().replace(',', '.');
    if (t === destino) return;
    if (!t) { onCambio(''); return; }
    if (/^\d{2}(\.5)?$/.test(t)) onCambio(t); else setTexto(destino);
  };
  return (
    <label style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }} title={`Talle de Shopify donde entra el ${talle}. Escribí otro si entra en otro talle; borralo para volver al automático.`}>
      {!sinEtiqueta && <span style={{ opacity: 0.75 }}>→ talle</span>}
      <input value={texto} disabled={disabled} inputMode="decimal" placeholder="?" aria-label={`Talle de Shopify para ${talle}`}
        onChange={(ev) => setTexto(ev.target.value)} onBlur={aplicar} onKeyDown={(ev) => { if (ev.key === 'Enter') aplicar(); }}
        style={{ ...inputSt, width: 48, padding: '2px 4px', borderColor: manual ? AMARILLO : !destino ? ROJO : undefined }} />
      {nuevo && destino && <span style={{ fontSize: '0.72rem', color: AMARILLO }}>se crea</span>}
      {renombra && <span style={{ fontSize: '0.72rem', color: AMARILLO }} title={`Hoy en Shopify se llama ${renombra}: se renombra, con el mismo SKU y stock`}>(hoy {renombra})</span>}
      {manual && <span style={{ fontSize: '0.72rem', color: AMARILLO }}>(a mano)</span>}
    </label>
  );
}

/**
 * Distrinando (13-nov-2026, gax: «no me llegó el producto, me entró directamente en otro talle, en 13 americano»):
 * agregar un talle US que no figura en el remito. Queda en amarillo «(remito 0)» y entra en el mail del final.
 */
function AgregarTalle({ existentes, disabled, onAgregar }: { existentes: string[]; disabled: boolean; onAgregar: (talle: string, n: number) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [us, setUs] = useState('');
  const [n, setN] = useState('1');
  const [error, setError] = useState('');
  if (!abierto) return <button style={{ ...botonChico, padding: '1px 8px' }} disabled={disabled} onClick={() => setAbierto(true)}>＋ Agregar talle</button>;
  const agregar = () => {
    const t = talleUS(us);
    const c = Number(n.trim());
    if (!esTalleUS(t)) { setError('Escribí el talle americano (US), por ejemplo 13 o 8.5.'); return; }
    if (existentes.includes(`US ${t}`)) { setError(`El US ${t} ya está: cambiá su cantidad.`); return; }
    if (!Number.isInteger(c) || c <= 0 || c > 9999) { setError('Escribí cuántos pares llegaron.'); return; }
    onAgregar(`US ${t}`, c);
    setAbierto(false); setUs(''); setN('1'); setError('');
  };
  return (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ opacity: 0.8 }}>Talle que no está en el remito: US</span>
      <input value={us} onChange={(ev) => setUs(ev.target.value)} inputMode="decimal" placeholder="13" aria-label="Talle US a agregar" style={{ ...inputSt, width: 48, padding: '2px 4px' }} />
      <span style={{ opacity: 0.8 }}>pares</span>
      <input value={n} onChange={(ev) => setN(ev.target.value)} inputMode="numeric" aria-label="Pares del talle agregado" style={{ ...inputSt, width: 48, padding: '2px 4px' }}
        onKeyDown={(ev) => { if (ev.key === 'Enter') agregar(); }} />
      <button style={{ ...botonChico, padding: '1px 8px' }} disabled={disabled} onClick={agregar}>Agregar</button>
      <button style={{ ...botonChico, padding: '1px 8px' }} onClick={() => { setAbierto(false); setError(''); }}>Cancelar</button>
      {error && <span style={{ color: ROJO, fontSize: '0.78rem' }}>{error}</span>}
    </span>
  );
}

/**
 * Packs de iD (13-nov-2026, gax: «la factura dice por 6, es porque son 6 bandas»): cuántas unidades trae cada pack.
 * Viene sola (el «X6» de la factura o del nombre en Shopify) y se puede escribir; vacío vuelve a lo automático.
 */
function PackFila({ pack, disabled, onCambio }: { pack?: PackCarga; disabled: boolean; onCambio: (n: number | undefined) => void }) {
  const valor = pack && !pack.error ? String(pack.unidades) : '';
  const [texto, setTexto] = useState(valor);
  const [antes, setAntes] = useState(pack);
  if (antes !== pack) { setAntes(pack); setTexto(valor); }
  const aplicar = () => {
    const t = texto.trim();
    if (!t) { if (pack?.manual) onCambio(undefined); else setTexto(valor); return; }
    const n = Number(t);
    if (!Number.isInteger(n) || n < 1 || n > 100) { setTexto(valor); return; }
    if (n !== (pack?.unidades ?? 1) || pack?.error) onCambio(n);
  };
  const n = pack && !pack.error ? pack.unidades : 1;
  const bonif = pack?.bonificacion ? ` − ${String(pack.bonificacion).replace('.', ',')}%` : '';
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span>Viene en packs de</span>
        <input type="number" min={1} max={100} step={1} inputMode="numeric" value={texto} placeholder="?" disabled={disabled} aria-label="Unidades por pack"
          onChange={(ev) => setTexto(ev.target.value)} onBlur={aplicar} onKeyDown={(ev) => { if (ev.key === 'Enter') aplicar(); }}
          style={{ ...inputSt, width: 56, padding: '2px 4px', borderColor: pack?.error ? ROJO : pack?.manual ? AMARILLO : undefined }} />
        <span>unidades{pack?.fuente ? ` (${pack.fuente})` : ''}</span>
        {pack?.manual && <button style={{ ...enlace, fontSize: '0.8rem' }} disabled={disabled} onClick={() => onCambio(undefined)}>volver a lo automático</button>}
      </div>
      {n > 1 && <div style={{ opacity: 0.8, fontSize: '0.8rem' }}>
        El remito cuenta packs: cada pack se carga como {n} unidades.
        {pack?.costo !== undefined && pack.lista !== undefined && ` Costo por unidad: lista ${fmt(pack.lista)} ÷ ${n}${bonif} = ${fmt(pack.costo)}.`}
      </div>}
      {pack?.manual && n === 1 && <div style={{ opacity: 0.8, fontSize: '0.8rem' }}>No viene en pack: se carga lo que dice el remito y el costo de la factura entero.</div>}
    </div>
  );
}

/**
 * iD (19-nov-2026, gax: «editar el talle… que muestre qué talles tienen en Shopify hoy… que la app no trabe la carga»):
 * en qué talle de Shopify entra lo que llegó, elegido de los que tiene hoy el producto. Viene el automático (la
 * conversión de siempre); si no existe en Shopify, queda vacío y hay que elegirlo. Volver al automático: «automático».
 */
function TalleShopify({ talle, destino, manual, problema, opciones, disabled, onCambio, enFila, nuevo }: {
  talle: string; destino: string; manual: boolean; problema?: string; opciones: string[]; disabled: boolean; onCambio: (d: string) => void;
  /** En la tabla de talles: siempre el desplegable, sin «→ en Shopify». */
  enFila?: boolean;
  /** iD (10-dic-2026): el talle no existe en el producto y se crea al cargar. */
  nuevo?: boolean;
}) {
  // Un talle que se ve igual en Shopify no hace falta repetirlo: solo se muestra si cambia, falta o se eligió a mano.
  const igual = !manual && destino && destino.replace(',', '.').toUpperCase() === talle.replace(',', '.').toUpperCase();
  const [abierto, setAbierto] = useState(false);
  if (igual && !abierto && !enFila) {
    return <button style={{ ...enlace, fontSize: '0.75rem', opacity: 0.7 }} disabled={disabled} title={`Entra en el talle ${destino} de Shopify. Tocá para elegir otro.`} onClick={() => setAbierto(true)}>cambiar talle</button>;
  }
  return (
    <label style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }} title={problema ? `El ${talle}: ${problema}. Elegí en qué talle de Shopify entra.` : `Talle de Shopify donde entra el ${talle}`}>
      {!enFila && <span style={{ opacity: 0.75 }}>→ en Shopify</span>}
      <select value={destino} disabled={disabled} aria-label={`Talle de Shopify para ${talle}`} onChange={(ev) => onCambio(ev.target.value)}
        style={{ ...inputSt, padding: '2px 4px', borderColor: manual ? AMARILLO : !destino ? NARANJA : undefined }}>
        {!destino && <option value="">¿qué talle?</option>}
        {manual && <option value="">automático</option>}
        {nuevo && destino && !opciones.includes(destino) && <option value={destino}>{destino} (talle nuevo)</option>}
        {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      {manual && <span style={{ fontSize: '0.72rem', color: AMARILLO }}>(a mano)</span>}
      {nuevo && !manual && <span style={{ fontSize: '0.72rem', color: '#4ade80' }}>no existe: se crea</span>}
      {!destino && problema && <span style={{ fontSize: '0.72rem', color: NARANJA }}>{problema}</span>}
    </label>
  );
}

/**
 * Un talle que ya se cargó antes de liberar la marca (5-dic-2026, gax: «que no se pueda cargar la variante porque ya
 * se cargó… no me gusta que te deje editar las cantidades»): candado, sin casillero.
 */
function YaCargado({ talle, y, sinTalle }: { talle: string; y: TalleBloqueado; sinTalle?: boolean }) {
  const texto = y.dudosa ? `no se sabe si se cargó ×${y.cargado}` : `ya cargado ×${y.cargado}`;
  return (
    <span title={y.dudosa ? 'En la carga anterior no se supo si se sumó: mirá en Shopify y, si no quedó, cargalo a mano en Shopify' : 'Ya se sumó en Shopify: no se puede volver a cargar'}
      style={{ display: 'inline-flex', gap: 6, alignItems: 'center', padding: '2px 8px', borderRadius: 6, background: 'rgba(148,163,184,0.15)', border: '1px solid rgba(148,163,184,0.35)', color: '#cbd5e1' }}>
      {!sinTalle && <strong>{talle}</strong>}
      <span>🔒 {texto}{y.cuando ? ` el ${y.cuando}` : ''}</span>
      {y.queda > 0 && <span style={{ color: 'white' }}>· quedan {y.queda} para cargar</span>}
    </span>
  );
}

/** Un talle con su cantidad: se escribe y se aplica al salir del casillero o con Enter. */
function CantidadTalle({ talle, cantidad, original, disabled, onCambio, sinTalle }: {
  talle: string; cantidad: number; original: number; disabled: boolean; onCambio: (n: number) => void; sinTalle?: boolean;
}) {
  const [texto, setTexto] = useState(String(cantidad));
  const [antes, setAntes] = useState(cantidad);
  if (antes !== cantidad) { setAntes(cantidad); setTexto(String(cantidad)); }
  const aplicar = () => {
    const n = Number(texto.trim());
    if (Number.isInteger(n) && n >= 0 && n <= 9999) { if (n !== cantidad) onCambio(n); } else setTexto(String(cantidad));
  };
  const cambiado = cantidad !== original;
  return (
    <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }} title={cambiado ? `El remito dice ${original}` : 'Lo que dice el remito: cambialo si llegó otra cantidad'}>
      {!sinTalle && <strong>{talle}</strong>}
      <input type="number" min={0} max={9999} step={1} inputMode="numeric" value={texto} disabled={disabled} aria-label={`Cantidad talle ${talle}`}
        onChange={(ev) => setTexto(ev.target.value)} onBlur={aplicar} onKeyDown={(ev) => { if (ev.key === 'Enter') aplicar(); }}
        style={{ ...inputSt, width: 56, padding: '2px 4px', borderColor: cambiado ? AMARILLO : undefined }} />
      {cambiado && <span style={{ fontSize: '0.75rem', color: AMARILLO }}>(remito {original})</span>}
    </label>
  );
}

/**
 * Cartel «vendido en iD». Desde el 10-dic-2026 (gax: «sacá estos botones y hacelo automáticamente») ya no hay
 * botones: lo que llegó y ya está vendido en iD se suma a Martínez y la venta pasa sola a Martínez al cargar.
 * Las preparaciones que Shopify tiene «en preparación» en iD no se pueden mover: esas unidades se separan.
 * Lo ya retirado antes se marca «-1» en el remito.
 */
function Separar({ op }: { op: OpcionCarga }) {
  const xs = op.separar ?? [];
  const pasa = op.modoVenta === 'pasar' && !!op.movibles;
  return (
    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, borderLeft: `4px solid ${VIOLETA}`, background: 'rgba(167,139,250,0.12)' }}>
      <strong>🔀 Vendido en iD</strong>: {textoSeparar(xs)}. {pasa ? <strong>Se pasa a Martínez.</strong> : 'Figura «en preparación» en iD: no se puede pasar a Martínez, sale desde iD.'}
    </div>
  );
}

const pct = (m: number | null) => (m === null ? '—' : `${Math.floor(m * 10) / 10}%`.replace('.', ','));
/** Margen con el costo nuevo de la factura y, si no llega al 50%, el precio nuevo para toda la curva. */
function Ajuste({ a, precio, onPrecio }: { a: AjustePrecio; precio?: number; onPrecio: (p: number | undefined) => void }) {
  if (a.protegido) return <AjusteProtegido a={a} />;
  return <AjusteLibre a={a} precio={precio} onPrecio={onPrecio} />;
}
/** Clásico de iD (gax, 3-dic-2026): el precio no se cambia desde la carga; el costo sí. */
function AjusteProtegido({ a }: { a: AjustePrecio }) {
  const sube = precioAEscribir(a);
  return (
    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.14)' }}>
      <div style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 6, border: `2px solid ${VERDE}`, color: VERDE, fontWeight: 700 }}>
        🔒 Precio protegido por modelo clásico en iD
      </div>
      <div style={{ marginTop: 6 }}>
        {sube !== null && !Number.isNaN(sube)
          ? <span style={{ color: AMARILLO }}>Está {a.precioActual !== null ? <>en {fmt(a.precioActual)}, </> : 'con precios distintos, '}debajo del sugerido: se sube a {fmt(sube)} en toda la curva ({a.variantes.length} talles). </span>
          : <>El precio {a.precioActual !== null ? <>({fmt(a.precioActual)}) </> : ''}no se baja ni se cambia a mano. </>}
        Va a la lista × 1,87 = {fmt(a.sugerido)} (con el 10% de descuento, margen esperado 41,76%). Margen con el costo nuevo ({fmt(a.costoNuevo)}): {pct(a.margen)}.
      </div>
      {a.costos.length > 0 && <div style={{ opacity: 0.7, marginTop: 6, fontSize: '0.8rem' }}>
        Costo nuevo {fmt(a.costoNuevo)} en {a.costos.map((c) => `${c.talle}${c.actual !== null ? ` (antes ${fmt(c.actual)})` : ''}`).join(', ')}.
      </div>}
      {a.ponderados.length > 0 && <div style={{ opacity: 0.7, marginTop: 2, fontSize: '0.8rem' }}>
        Costo promedio (ya tenían stock en Martínez): {a.ponderados.map((c) => `${c.talle} ${c.stock} a ${fmt(c.actual)} + ${c.suma} a ${fmt(a.costoNuevo)} → ${fmt(c.costo)}`).join(' · ')}.
      </div>}
    </div>
  );
}
function AjusteLibre({ a, precio, onPrecio }: { a: AjustePrecio; precio?: number; onPrecio: (p: number | undefined) => void }) {
  const [texto, setTexto] = useState(precio === undefined ? '' : String(precio));
  const escribir = precioAEscribir(a, precio);
  const falta = Number.isNaN(escribir);
  const obliga = !a.basico && (a.precioActual === null || !a.ok);
  const nuevoMargen = precio !== undefined && Number.isFinite(precio) ? margenPct(precio, a.costoNuevo) : null;
  const cambiar = (s: string) => { setTexto(s); onPrecio(leerPrecio(s)); };
  const color = a.precioActual !== null && a.ok ? VERDE : AMARILLO;
  // Target: el precio es la lista × 2, subida al 50% de margen si no llega (gax, 19-nov-2026).
  const x2 = a.regla === 'x2';
  const subido = x2 && a.listaX2 !== undefined && a.sugerido > a.listaX2;
  const regla = subido ? 'mínimo para el 50%' : 'lista × 2';
  return (
    <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.14)' }}>
      <div>
        {a.precioActual === null
          ? <span style={{ color }}>Los talles tienen precios distintos ({a.precios.map(fmt).join(', ') || 'sin precio'}): poné un precio para toda la curva.</span>
          : x2
            ? <>Precio actual <strong style={{ color }}>{fmt(a.precioActual)}</strong>, {subido ? <>lista × 2 = {fmt(a.listaX2 ?? 0)} no llega al 50%, mínimo {fmt(a.sugerido)}</> : <>lista × 2 = {fmt(a.sugerido)}</>} (costo nuevo {fmt(a.costoNuevo)}, margen {pct(a.margen)}){a.ok ? '' : <span style={{ color }}> — no llega {subido ? 'al mínimo' : 'a la lista × 2'}</span>}.</>
            : <>Margen con el costo nuevo ({fmt(a.costoNuevo)}) y el precio actual ({fmt(a.precioActual)}): <strong style={{ color }}>{pct(a.margen)}</strong>{a.ok ? '' : <span style={{ color }}> — no llega al 50%</span>}.</>}
        {a.basico && !a.ok && a.precioActual !== null && ' Es un básico (precio impuesto): podés dejar el precio como está.'}
      </div>
      {(obliga || (a.basico && !a.ok) || precio !== undefined) && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
        <span>{obliga ? 'Precio nuevo para toda la curva (obligatorio):' : 'Precio nuevo para toda la curva (opcional):'}</span>
        <input value={texto} onChange={(ev) => cambiar(ev.target.value)} placeholder={a.precioActual !== null ? String(a.precioActual) : ''} inputMode="numeric"
          style={{ ...inputSt, width: 110, borderColor: falta && texto ? ROJO : undefined }} />
        {!sugeridoBaja(a) && <button style={{ ...botonChico, padding: '2px 8px' }} onClick={() => cambiar(String(a.sugerido))}>usar {fmt(a.sugerido)}{x2 ? ` (${regla})` : ` (${pct(margenPct(a.sugerido, a.costoNuevo))})`}</button>}
        {nuevoMargen !== null && <span style={{ color: falta ? ROJO : VERDE }}>margen {pct(nuevoMargen)}</span>}
      </div>}
      {falta && <div style={{ color: ROJO, marginTop: 2 }}>
        {precio !== undefined && !Number.isNaN(precio) && Number.isInteger(precio) && precio > 0 && bajaConMargen(a, precio)
          ? `El precio actual (${fmt(a.precioActual ?? 0)}) ya llega al margen: no se baja. Borrá el precio para dejarlo como está.`
          : precio !== undefined && !Number.isNaN(precio) && Number.isInteger(precio) && precio > 0
          ? (x2 ? `Ese precio es menor que ${subido ? 'el mínimo para el 50%' : 'la lista × 2'} (${fmt(a.sugerido)}): este artículo no se carga hasta que lo corrijas.` : 'Con ese precio el margen no llega al 50%: este artículo no se carga hasta que lo corrijas.')
          : precio !== undefined && precio !== a.precioActual ? 'Escribí el precio en pesos, sin centavos: este artículo no se carga hasta que lo corrijas.'
          : 'Este artículo no se carga hasta que pongas el precio nuevo.'}
      </div>}
      {!falta && escribir !== null && <div style={{ marginTop: 4 }}>Se cambia el precio de todos los talles ({a.variantes.length}) a {fmt(escribir)}.</div>}
      {a.costos.length > 0 && <div style={{ opacity: 0.7, marginTop: 6, fontSize: '0.8rem' }}>
        Costo nuevo {fmt(a.costoNuevo)} en {a.costos.map((c) => `${c.talle}${c.actual !== null ? ` (antes ${fmt(c.actual)})` : ''}`).join(', ')}.
      </div>}
      {a.ponderados.length > 0 && <div style={{ opacity: 0.7, marginTop: 2, fontSize: '0.8rem' }}>
        Costo promedio (ya tenían stock en Martínez): {a.ponderados.map((c) => `${c.talle} ${c.stock} a ${fmt(c.actual)} + ${c.suma} a ${fmt(a.costoNuevo)} → ${fmt(c.costo)}`).join(' · ')}.
      </div>}
      {a.conservan.some((c) => !c.motivo) && <div style={{ opacity: 0.6, marginTop: 2, fontSize: '0.8rem' }}>
        Conservan su costo (tienen stock en Martínez y no llegan ahora): {a.conservan.filter((c) => !c.motivo).map((c) => `${c.talle} (${c.stock} u.${c.costo !== null ? `, ${fmt(c.costo)}` : ''})`).join(', ')}.
      </div>}
    </div>
  );
}
