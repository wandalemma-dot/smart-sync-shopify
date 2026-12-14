// ============================================================================
// PESTAÑA «MODIFICACIÓN DE STOCK» (14-dic-2026, gax). Se escanea el producto y la app muestra cuál es y su stock.
// Lógica en utils/modificacionStock.ts.
// ============================================================================
import { useRef, useState, type CSSProperties } from 'react';
import { botonPrincipal, inputSt, th } from './utils/entregasUi';
import { shopifyGraphQL } from './utils/shopify';
import { buscarPorCodigo, limpiarCodigo, type VarianteEncontrada } from './utils/modificacionStock';

const caja: CSSProperties = { border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '12px 14px', marginTop: 14 };
const td: CSSProperties = { padding: '4px 8px', borderBottom: '1px solid rgba(255,255,255,0.08)' };
const num = (n: number | null) => (n === null ? '—' : String(n));

export default function ModificacionStock() {
  const [codigo, setCodigo] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [buscado, setBuscado] = useState('');
  const [encontradas, setEncontradas] = useState<VarianteEncontrada[] | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  const buscar = async () => {
    const c = limpiarCodigo(codigo);
    setError(''); setEncontradas(null);
    if (!c) { setError('Escaneá o escribí un código de barras o SKU.'); return; }
    setBuscando(true); setBuscado(c);
    try { setEncontradas(await buscarPorCodigo(c, shopifyGraphQL)); }
    catch { setError('No pude leer Shopify. Probá de nuevo.'); }
    finally { setBuscando(false); setCodigo(''); campo.current?.focus(); }
  };

  return (
    <div className="glass-panel" style={{ padding: '18px 20px' }}>
      <h2 style={{ marginTop: 0 }}>✏️ Modificación de stock</h2>
      <p style={{ opacity: 0.85, marginTop: 0 }}>Escaneá el código de barras del producto (o escribí el SKU) y tocá Enter.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input ref={campo} autoFocus aria-label="Código de barras o SKU" value={codigo} disabled={buscando}
          onChange={(e) => setCodigo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void buscar(); }}
          placeholder="Código de barras o SKU" style={{ ...inputSt, fontSize: '1rem', padding: '8px 10px', minWidth: 260 }} />
        <button style={botonPrincipal} disabled={buscando} onClick={() => void buscar()}>{buscando ? 'Buscando…' : 'Buscar'}</button>
      </div>
      {error && <p style={{ color: '#f87171' }}>{error}</p>}
      {encontradas && !encontradas.length && <p style={{ color: '#fbbf24' }}>No hay ningún producto en Shopify con el código «{buscado}» (ni como código de barras ni como SKU).</p>}
      {encontradas && encontradas.length > 1 && <p style={{ color: '#fbbf24' }}>⚠️ El código «{buscado}» está en {encontradas.length} productos. Revisá cuál es antes de modificar.</p>}
      {encontradas?.map((v) => (
        <div key={v.variantId} style={caja}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            {v.foto ? <img src={v.foto} alt={v.titulo} style={{ width: 96, height: 128, objectFit: 'cover', borderRadius: 6 }} /> : <div style={{ width: 96, height: 128, borderRadius: 6, background: 'rgba(255,255,255,0.06)', display: 'grid', placeItems: 'center', fontSize: '0.75rem', opacity: 0.7 }}>Sin foto</div>}
            <div style={{ flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{v.titulo}</div>
              <div style={{ marginTop: 4 }}>Talle: <b>{v.talle}</b></div>
              <div style={{ fontSize: '0.85rem', opacity: 0.85, marginTop: 4 }}>SKU {v.sku || '—'} · Código de barras {v.barcode || '—'}</div>
              {v.estado !== 'ACTIVE' && <div style={{ color: '#fbbf24', fontSize: '0.85rem', marginTop: 4 }}>El producto está {v.estado === 'DRAFT' ? 'en borrador' : v.estado === 'ARCHIVED' ? 'archivado' : v.estado}.</div>}
              {!v.conStock && <div style={{ color: '#fbbf24', fontSize: '0.85rem', marginTop: 4 }}>Shopify no lleva el stock de este producto.</div>}
            </div>
          </div>
          <table style={{ borderCollapse: 'collapse', marginTop: 10, fontSize: '0.88rem' }}>
            <thead><tr><th style={th}>Sucursal</th><th style={th}>Disponible</th><th style={th}>Vendido sin preparar</th></tr></thead>
            <tbody>{v.niveles.map((n) => (
              <tr key={n.locationId}><td style={td}>{n.sucursal}</td><td style={td}>{num(n.disponible)}</td><td style={td}>{num(n.comprometido)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
