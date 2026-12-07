// ============================================================================
// PESTAÑA «CREAR ARTÍCULO» (7-dic-2026, gax). Reemplaza a «Recuperar» (vuelve desde el historial de git si se pide).
// Un producto nuevo a mano, ya categorizado: el título arma las colecciones automáticas y las manuales se tildan acá.
// Lógica en utils/crearArticulo.ts.
// ============================================================================
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { FotosAlta } from './PanelCarga';
import { botonChico, inputSt } from './utils/entregasUi';
import { fmt } from './utils/controlFacturas';
import type { FotoProducto } from './utils/fotosProducto';
import {
  GRUPOS, PARAS, TIPOS, armarTitulo, coleccionesDelArticulo, crearArticulo, enlaceAdmin, etiquetasDe, leerColecciones,
  leerDatosAlta, leerMonto, margenArticulo, problemasArticulo, skuDe, tipoDe, tituloFinal,
  type BorradorArticulo, type Coleccion, type DatosAlta, type GrupoTalles, type Para,
} from './utils/crearArticulo';

const VERDE = '#34d399', AMARILLO = '#fbbf24', ROJO = '#f87171', NARANJA = '#fb923c';
const etiqueta: CSSProperties = { fontSize: '0.8rem', opacity: 0.85, display: 'block', marginBottom: 3 };
const caja: CSSProperties = { border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '12px 14px', marginTop: 14 };
// Sin «undefined» en background: pisaba el fondo oscuro del botón y quedaba letra blanca sobre fondo claro (7-dic-2026).
const chip = (activo: boolean): CSSProperties => ({ ...botonChico, padding: '3px 10px', ...(activo ? { background: '#6366f1', borderColor: '#6366f1', color: '#fff' } : {}) });
const SUCURSAL_DEFECTO = 'DEPOSITO MARTINEZ';

const VACIO: BorradorArticulo = { tipo: '', marca: '', modelo: '', para: 'Hombre', color: '', titulo: '', codigo: '', grupo: 'ropa', talles: [], precio: 0, costo: 0, peso: 0, etiquetas: [] };

export default function CrearArticulo() {
  const [b, setB] = useState<BorradorArticulo>(VACIO);
  const [precioTxt, setPrecioTxt] = useState('');
  const [costoTxt, setCostoTxt] = useState('');
  const [pesoTocado, setPesoTocado] = useState(false);
  const [grupoTocado, setGrupoTocado] = useState(false);
  const [otroTalle, setOtroTalle] = useState('');
  const [nuevaEtiqueta, setNuevaEtiqueta] = useState('');
  const [fotos, setFotos] = useState<FotoProducto[]>([]);
  const [datos, setDatos] = useState<DatosAlta | null>(null);
  const [sucursal, setSucursal] = useState('');
  const [colecciones, setColecciones] = useState<Coleccion[] | null>(null);
  const [errorLectura, setErrorLectura] = useState('');
  const [elegidas, setElegidas] = useState<Set<string>>(new Set());
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [buscarCol, setBuscarCol] = useState('');
  const [revisado, setRevisado] = useState(false);
  const [creando, setCreando] = useState(false);
  const [resultado, setResultado] = useState<{ id: string; titulo: string; avisos: string[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    leerDatosAlta()
      .then((d) => { setDatos(d); setSucursal(d.sucursales.find((s) => s.nombre.trim().toUpperCase() === SUCURSAL_DEFECTO)?.id ?? d.sucursales[0]?.id ?? ''); })
      .catch(() => setErrorLectura('No pude leer las sucursales y marcas de Shopify.'));
    leerColecciones().then(setColecciones).catch(() => setErrorLectura('No pude leer las colecciones de Shopify: el producto se puede crear igual, pero no te puedo mostrar en cuáles entra.'));
  }, []);

  const cambiar = (c: Partial<BorradorArticulo>) => { setB((x) => ({ ...x, ...c })); setRevisado(false); setResultado(null); setError(''); };
  const tipo = tipoDe(b.tipo);
  const grupoDefecto = (palabra: string, para: Para): GrupoTalles => {
    const t = tipoDe(palabra);
    if (!t) return 'ropa';
    return t.grupo === 'ropa' && (para === 'Niño' || para === 'Niña') ? 'ninos' : t.grupo;
  };
  const elegirTipo = (palabra: string) => {
    const t = tipoDe(palabra);
    const grupo = grupoTocado ? b.grupo : grupoDefecto(palabra, b.para);
    cambiar({ tipo: palabra, grupo, talles: grupo === b.grupo ? b.talles : grupo === 'unico' ? [{ talle: '', cantidad: 0 }] : [], ...(pesoTocado || !t ? {} : { peso: t.peso }) });
  };
  const elegirPara = (para: Para) => {
    const grupo = grupoTocado ? b.grupo : grupoDefecto(b.tipo, para);
    cambiar({ para, grupo, talles: grupo === b.grupo ? b.talles : grupo === 'unico' ? [{ talle: '', cantidad: 0 }] : [] });
  };
  const elegirGrupo = (grupo: GrupoTalles) => { setGrupoTocado(true); cambiar({ grupo, talles: grupo === 'unico' ? [{ talle: '', cantidad: b.talles.reduce((s, t) => s + t.cantidad, 0) }] : [] }); };
  const alternarTalle = (talle: string) => {
    const hay = b.talles.some((t) => t.talle === talle);
    const orden = GRUPOS.find((g) => g.id === b.grupo)?.talles ?? [];
    const nuevos = hay ? b.talles.filter((t) => t.talle !== talle) : [...b.talles, { talle, cantidad: 0 }];
    const pos = (t: string) => { const i = orden.indexOf(t); return i < 0 ? 999 + (Number(t.replace(',', '.')) || 0) : i; };
    cambiar({ talles: nuevos.sort((x, y) => pos(x.talle) - pos(y.talle)) });
  };
  const cantidad = (talle: string, n: number) => cambiar({ talles: b.talles.map((t) => (t.talle === talle ? { ...t, cantidad: n } : t)) });

  const titulo = tituloFinal(b);
  const problemas = problemasArticulo(b, fotos.length);
  if (b.precio > 0 && Number.isNaN(leerMonto(precioTxt))) problemas.unshift('El precio no es un número.');
  if (b.costo > 0 && Number.isNaN(leerMonto(costoTxt))) problemas.unshift('El costo no es un número.');
  if (!sucursal) problemas.push('Elegí la sucursal del stock.');
  const margen = margenArticulo(b);
  const unidades = b.talles.reduce((s, t) => s + t.cantidad, 0);

  const cols = useMemo(() => (colecciones && tipo ? coleccionesDelArticulo(b, colecciones) : null), [b, colecciones, tipo]);
  const manuales = useMemo(() => (colecciones ?? []).filter((c) => !c.reglas).sort((x, y) => x.titulo.localeCompare(y.titulo)), [colecciones]);
  const marcada = (c: Coleccion) => elegidas.has(c.id) || (!desmarcadas.has(c.id) && !!cols?.manualesSugeridas.some((s) => s.coleccion.id === c.id && s.marcar));
  const alternarCol = (c: Coleccion) => {
    const on = marcada(c);
    setElegidas((s) => { const n = new Set(s); if (on) n.delete(c.id); else n.add(c.id); return n; });
    setDesmarcadas((s) => { const n = new Set(s); if (on) n.add(c.id); else n.delete(c.id); return n; });
    setRevisado(false);
  };
  const manualesElegidas = manuales.filter(marcada);

  const crear = async () => {
    if (problemas.length) return;
    const suc = datos?.sucursales.find((s) => s.id === sucursal)?.nombre ?? '';
    const texto = `Se va a crear en Shopify «${titulo}»\n`
      + `${b.grupo === 'unico' ? `Talle único: ${unidades} u.` : `Talles: ${b.talles.map((t) => `${t.talle} ×${t.cantidad}`).join(', ')}`} en ${suc}\n`
      + `Precio ${fmt(b.precio)} · costo ${fmt(b.costo)} · ${b.peso} g\n`
      + `${manualesElegidas.length ? `Colecciones manuales: ${manualesElegidas.map((c) => c.titulo).join(', ')}\n` : ''}`
      + `Activo, en Point of Sale, con la etiqueta PENDIENTE DE FOTOS. ¿Confirmás?`;
    if (!confirm(texto)) return;
    setCreando(true); setError('');
    try {
      const r = await crearArticulo(b, sucursal, fotos.map((f) => f.url), manualesElegidas.map((c) => c.id));
      setResultado(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear.');
    } finally {
      setCreando(false);
    }
  };
  const otro = () => {
    setB(VACIO); setPrecioTxt(''); setCostoTxt(''); setPesoTocado(false); setGrupoTocado(false); setFotos([]);
    setElegidas(new Set()); setDesmarcadas(new Set()); setRevisado(false); setResultado(null); setError('');
  };

  const grupo = GRUPOS.find((g) => g.id === b.grupo)!;
  const filtro = buscarCol.trim().toLowerCase();

  return (
    <div className="glass-panel" style={{ padding: '1.5rem' }}>
      <h2 style={{ marginTop: 0 }}>🆕 Crear artículo</h2>
      <p style={{ fontSize: '0.9rem', opacity: 0.85, marginTop: 0 }}>
        Un producto nuevo, ya categorizado. El nombre se arma solo («Tipo Marca Modelo Color») porque las colecciones
        automáticas de la tienda miran las palabras del nombre. Abajo ves en cuáles va a entrar y elegís las manuales.
      </p>
      {errorLectura && <p style={{ color: AMARILLO, fontSize: '0.85rem' }}>⚠️ {errorLectura}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
        <div>
          <label style={etiqueta}>Tipo de artículo</label>
          <select value={b.tipo} onChange={(e) => elegirTipo(e.target.value)} style={{ ...inputSt, width: '100%' }}>
            <option value="">Elegí…</option>
            <optgroup label="Calzado">{TIPOS.filter((t) => t.grupo === 'calzado').map((t) => <option key={t.palabra} value={t.palabra}>{t.palabra}</option>)}</optgroup>
            <optgroup label="Ropa">{TIPOS.filter((t) => t.grupo !== 'calzado' && !t.accesorio).map((t) => <option key={t.palabra} value={t.palabra}>{t.palabra}</option>)}</optgroup>
            <optgroup label="Accesorios (talle único)">{TIPOS.filter((t) => t.accesorio).map((t) => <option key={t.palabra} value={t.palabra}>{t.palabra}</option>)}</optgroup>
          </select>
          {tipo && <div style={{ fontSize: '0.78rem', opacity: 0.8, marginTop: 3 }}>{tipo.accesorio ? 'Accesorio · ' : ''}tipo en Shopify: {tipo.productType}</div>}
        </div>
        <div>
          <label style={etiqueta}>Marca</label>
          <input list="marcas-alta" value={b.marca} onChange={(e) => cambiar({ marca: e.target.value })} placeholder="Quiksilver" style={{ ...inputSt, width: '100%' }} />
          <datalist id="marcas-alta">{datos?.marcas.map((m) => <option key={m} value={m} />)}</datalist>
        </div>
        <div>
          <label style={etiqueta}>Modelo</label>
          <input value={b.modelo} onChange={(e) => cambiar({ modelo: e.target.value })} placeholder="Slim Basic" style={{ ...inputSt, width: '100%' }} />
        </div>
        <div>
          <label style={etiqueta}>Color</label>
          <input value={b.color} onChange={(e) => cambiar({ color: e.target.value })} placeholder="Negro" style={{ ...inputSt, width: '100%' }} />
        </div>
        <div>
          <label style={etiqueta}>Código (va en el SKU y en etiquetas)</label>
          <input value={b.codigo} onChange={(e) => cambiar({ codigo: e.target.value })} placeholder="2221110009" style={{ ...inputSt, width: '100%' }} />
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <label style={etiqueta}>Para</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PARAS.map((p) => <button key={p} style={chip(b.para === p)} onClick={() => elegirPara(p)}>{p}</button>)}
        </div>
      </div>

      <div style={{ marginTop: 12 }}>
        <label style={etiqueta}>Nombre en Shopify</label>
        <input value={b.titulo || armarTitulo(b)} onChange={(e) => cambiar({ titulo: e.target.value === armarTitulo(b) ? '' : e.target.value })}
          style={{ ...inputSt, width: '100%', fontWeight: 600 }} />
        {b.titulo ? <div style={{ fontSize: '0.78rem', color: AMARILLO, marginTop: 3 }}>Nombre cambiado a mano · <button style={{ background: 'none', border: 'none', color: '#93c5fd', cursor: 'pointer', padding: 0, textDecoration: 'underline' }} onClick={() => cambiar({ titulo: '' })}>volver al armado</button> ({armarTitulo(b)})</div>
          : <div style={{ fontSize: '0.78rem', opacity: 0.75, marginTop: 3 }}>Se arma solo. {b.para === 'Hombre' || b.para === 'Unisex' ? 'Para hombre/unisex no se agrega la palabra: las colecciones de hombre son las que no dicen Mujer ni Niño.' : `Lleva «${b.para}» para que entre en las colecciones de ${b.para.toLowerCase()}.`}</div>}
      </div>

      <div style={caja}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>Talles</strong>
          <select value={b.grupo} onChange={(e) => elegirGrupo(e.target.value as GrupoTalles)} style={inputSt}>
            {GRUPOS.map((g) => <option key={g.id} value={g.id}>{g.nombre}</option>)}
          </select>
          {b.grupo !== 'unico' && <span style={{ fontSize: '0.8rem', opacity: 0.8 }}>Tocá los talles que tiene y escribí cuántos hay de cada uno.</span>}
        </div>
        {b.grupo === 'unico' ? (
          <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span>Accesorio / talle único: sin variantes. Cantidad:</span>
            <input type="number" min={0} value={b.talles[0]?.cantidad ?? 0} onChange={(e) => cambiar({ talles: [{ talle: '', cantidad: Math.max(0, Math.floor(Number(e.target.value) || 0)) }] })}
              style={{ ...inputSt, width: 80, textAlign: 'center' }} />
            <span style={{ fontSize: '0.8rem', opacity: 0.8 }}>SKU {skuDe(b.codigo, '') || '—'}</span>
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {[...grupo.talles, ...b.talles.map((t) => t.talle).filter((t) => !grupo.talles.includes(t))].map((t) =>
                <button key={t} style={chip(b.talles.some((x) => x.talle === t))} onClick={() => alternarTalle(t)}>{t}</button>)}
              <input value={otroTalle} onChange={(e) => setOtroTalle(e.target.value)} placeholder="otro (ej. 38.5)"
                onKeyDown={(e) => { if (e.key === 'Enter' && otroTalle.trim()) { if (!b.talles.some((x) => x.talle === otroTalle.trim())) alternarTalle(otroTalle.trim()); setOtroTalle(''); } }}
                style={{ ...inputSt, width: 110 }} />
              <button style={botonChico} disabled={!otroTalle.trim()} onClick={() => { if (!b.talles.some((x) => x.talle === otroTalle.trim())) alternarTalle(otroTalle.trim()); setOtroTalle(''); }}>＋ Agregar</button>
            </div>
            {b.talles.length > 0 && <table style={{ marginTop: 10, borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead><tr><th style={{ textAlign: 'left', padding: '3px 10px' }}>Talle</th><th style={{ padding: '3px 10px' }}>Cantidad</th><th style={{ textAlign: 'left', padding: '3px 10px' }}>SKU</th></tr></thead>
              <tbody>{b.talles.map((t) => <tr key={t.talle}>
                <td style={{ padding: '3px 10px', fontWeight: 600 }}>{t.talle}</td>
                <td style={{ padding: '3px 10px' }}><input type="number" min={0} value={t.cantidad} onChange={(e) => cantidad(t.talle, Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                  style={{ ...inputSt, width: 70, textAlign: 'center' }} /></td>
                <td style={{ padding: '3px 10px', fontFamily: 'monospace', opacity: 0.85 }}>{skuDe(b.codigo, t.talle) || '—'}</td>
              </tr>)}</tbody>
            </table>}
          </>
        )}
        <div style={{ marginTop: 8, fontSize: '0.85rem' }}>
          {b.grupo === 'unico' ? 'Variantes: ninguna (producto único)' : `Variantes: ${b.talles.length ? b.talles.map((t) => t.talle).join(' · ') : '—'}`} · {unidades} u. en total
        </div>
      </div>

      <div style={{ ...caja, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
        <div>
          <label style={etiqueta}>Precio de venta (con IVA)</label>
          <input value={precioTxt} inputMode="decimal" onChange={(e) => { setPrecioTxt(e.target.value); const n = leerMonto(e.target.value); cambiar({ precio: n && Number.isFinite(n) ? n : 0 }); }} placeholder="59.999" style={{ ...inputSt, width: '100%' }} />
        </div>
        <div>
          <label style={etiqueta}>Costo (sin IVA, con centavos)</label>
          <input value={costoTxt} inputMode="decimal" onChange={(e) => { setCostoTxt(e.target.value); const n = leerMonto(e.target.value); cambiar({ costo: n && Number.isFinite(n) ? n : 0 }); }} placeholder="23.456,78" style={{ ...inputSt, width: '100%' }} />
        </div>
        <div>
          <label style={etiqueta}>Peso de envío (gramos)</label>
          <input type="number" min={1} value={b.peso || ''} onChange={(e) => { setPesoTocado(true); cambiar({ peso: Math.max(0, Math.round(Number(e.target.value) || 0)) }); }} style={{ ...inputSt, width: '100%' }} />
        </div>
        <div>
          <label style={etiqueta}>Sucursal del stock</label>
          <select value={sucursal} onChange={(e) => { setSucursal(e.target.value); setRevisado(false); }} style={{ ...inputSt, width: '100%' }}>
            {!datos?.sucursales.length && <option value="">(sin sucursales)</option>}
            {datos?.sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
        <div style={{ gridColumn: '1 / -1', fontSize: '0.85rem' }}>
          {margen === null ? <span style={{ opacity: 0.75 }}>Margen: completá precio y costo.</span>
            : <span style={{ color: margen >= 50 ? VERDE : AMARILLO }}>Margen {margen.toFixed(1).replace('.', ',')}% (descontando el IVA de la venta){margen < 50 ? ' · menos del 50%' : ''}</span>}
        </div>
      </div>

      <div style={caja}>
        <strong>Fotos</strong>
        <FotosAlta fotos={fotos} nombre={titulo || 'Artículo nuevo'} disabled={creando} onFotos={(f) => { setFotos(f); setRevisado(false); }} />
        <div style={{ fontSize: '0.78rem', opacity: 0.75, marginTop: 4 }}>Se crea con la etiqueta «PENDIENTE DE FOTOS» hasta que se carguen las fotos definitivas.</div>
      </div>

      <div style={caja}>
        <strong>Etiquetas</strong>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8, alignItems: 'center' }}>
          {etiquetasDe(b).map((t) => {
            const propia = b.etiquetas.some((e) => e.toLowerCase() === t.toLowerCase());
            return <span key={t} style={{ ...botonChico, cursor: 'default', opacity: propia ? 1 : 0.75 }}>{t}{propia && <button aria-label={`Quitar ${t}`} onClick={() => cambiar({ etiquetas: b.etiquetas.filter((e) => e.toLowerCase() !== t.toLowerCase()) })}
              style={{ background: 'none', border: 'none', color: ROJO, cursor: 'pointer', marginLeft: 4, padding: 0 }}>✕</button>}</span>;
          })}
          <input value={nuevaEtiqueta} onChange={(e) => setNuevaEtiqueta(e.target.value)} placeholder="otra etiqueta"
            onKeyDown={(e) => { if (e.key === 'Enter' && nuevaEtiqueta.trim()) { cambiar({ etiquetas: [...b.etiquetas, nuevaEtiqueta.trim()] }); setNuevaEtiqueta(''); } }}
            style={{ ...inputSt, width: 150 }} />
        </div>
        {cols && cols.etiquetasSugeridas.length > 0 && <div style={{ marginTop: 8, fontSize: '0.85rem' }}>
          Sugeridas (lo suman a otra colección automática):{' '}
          {cols.etiquetasSugeridas.slice(0, 12).map((s) => <button key={s.etiqueta} title={`Entra en «${s.coleccion}»`} style={{ ...botonChico, marginRight: 4, marginTop: 4 }}
            onClick={() => cambiar({ etiquetas: [...b.etiquetas, s.etiqueta] })}>＋ {s.etiqueta} <span style={{ opacity: 0.7 }}>→ {s.coleccion}</span></button>)}
        </div>}
      </div>

      <div style={caja}>
        <strong>Colecciones</strong>
        {!colecciones ? <p style={{ fontSize: '0.85rem', opacity: 0.8 }}>{errorLectura ? '—' : 'Leyendo las colecciones de Shopify…'}</p>
          : !tipo ? <p style={{ fontSize: '0.85rem', opacity: 0.8 }}>Elegí el tipo de artículo para ver en qué colecciones entra.</p>
          : cols && <>
            <p style={{ fontSize: '0.85rem', margin: '8px 0 4px' }}>
              <span style={{ color: VERDE }}>✅ Entra sola en {cols.entra.length} colección(es) automática(s)</span>
              {unidades === 0 && <span style={{ color: AMARILLO }}> · con stock 0 no entra en las que piden stock</span>}
            </p>
            <div style={{ fontSize: '0.82rem', opacity: 0.9, maxHeight: 140, overflowY: 'auto' }}>{cols.entra.map((c) => c.titulo).join(' · ') || '—'}</div>
            {cols.quizas.length > 0 && <details style={{ marginTop: 6, fontSize: '0.82rem' }}>
              <summary style={{ cursor: 'pointer', color: AMARILLO }}>❓ {cols.quizas.length} dependen de algo que la app no puede revisar (categoría, peso…)</summary>
              <div style={{ opacity: 0.85 }}>{cols.quizas.map((c) => c.titulo).join(' · ')}</div>
            </details>}
            <p style={{ fontSize: '0.85rem', margin: '12px 0 4px' }}><strong>Manuales</strong> (no tienen reglas: el producto entra solo si la tildás)</p>
            {cols.manualesSugeridas.length ? <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {cols.manualesSugeridas.map(({ coleccion: c }) => <label key={c.id} style={{ fontSize: '0.85rem', display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" checked={marcada(c)} onChange={() => alternarCol(c)} />{c.titulo}
              </label>)}
            </div> : <p style={{ fontSize: '0.82rem', opacity: 0.75 }}>Ninguna manual parece de este tipo.</p>}
            <details style={{ marginTop: 6, fontSize: '0.85rem' }}>
              <summary style={{ cursor: 'pointer', opacity: 0.85 }}>Ver todas las manuales ({manuales.length})</summary>
              <input value={buscarCol} onChange={(e) => setBuscarCol(e.target.value)} placeholder="buscar…" style={{ ...inputSt, width: 200, margin: '6px 0' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, maxHeight: 220, overflowY: 'auto' }}>
                {manuales.filter((c) => !filtro || c.titulo.toLowerCase().includes(filtro)).map((c) => <label key={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={marcada(c)} onChange={() => alternarCol(c)} />{c.titulo}
                </label>)}
              </div>
            </details>
          </>}
      </div>

      <div style={{ ...caja, borderColor: problemas.length ? NARANJA : VERDE }}>
        {problemas.length ? <ul style={{ margin: 0, paddingLeft: 18, color: NARANJA, fontSize: '0.85rem' }}>{problemas.map((p) => <li key={p}>{p}</li>)}</ul>
          : <p style={{ margin: 0, fontSize: '0.88rem' }}>Listo para crear «<strong>{titulo}</strong>»: {b.grupo === 'unico' ? 'talle único' : `${b.talles.length} talle(s)`}, {unidades} u., precio {fmt(b.precio)}, costo {fmt(b.costo)}. Activo, publicado en Point of Sale.</p>}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontSize: '0.9rem' }}>
          <input type="checkbox" checked={revisado} disabled={!!problemas.length} onChange={(e) => setRevisado(e.target.checked)} />
          Revisé el nombre, los talles, el precio y las colecciones.
        </label>
        <button className="btn-primary" style={{ background: revisado && !problemas.length ? '#8b5cf6' : '#6b7280', marginTop: 10 }}
          disabled={!revisado || !!problemas.length || creando || !!resultado} onClick={() => void crear()}>
          {creando ? <span className="loader"></span> : '🆕 Crear en Shopify'}
        </button>
        {error && <p style={{ color: ROJO, fontSize: '0.88rem' }}>{error}</p>}
        {resultado && <div style={{ marginTop: 10, color: VERDE, fontSize: '0.9rem' }}>
          ✅ Creado: <a href={enlaceAdmin(resultado.id)} target="_blank" rel="noreferrer" style={{ color: '#93c5fd' }}>{resultado.titulo}</a>
          {resultado.avisos.map((a) => <div key={a} style={{ color: AMARILLO }}>{a}</div>)}
          <div><button style={{ ...botonChico, marginTop: 8 }} onClick={otro}>Crear otro artículo</button></div>
        </div>}
      </div>
    </div>
  );
}
