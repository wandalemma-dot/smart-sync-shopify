// ============================================================================
// «👟 TALLES QUE ENTRARON» — Servant (4-dic-2026, pedido de gax)
// ----------------------------------------------------------------------------
// El remito de Servant (Hindistri) es a mano y solo trae cantidad, código y modelo.
// Acá el empleado escribe cuántas entraron de cada talle. Puede cambiar todo: la
// cantidad (si llegaron más o menos que el remito), el código, el modelo, el precio
// de lista (para los nuevos), agregar un talle que no está en la grilla o un artículo
// que el remito no trae, y quitar uno que no llegó. Se guarda en la entrega; recién
// después se arma la carga en Shopify (con vista previa y confirmación).
// ============================================================================
import { useState } from 'react';
import type { EntregaFamily } from './utils/controlFamily';
import { fmt } from './utils/controlFacturas';
import { botonChico, inputSt, td, th } from './utils/entregasUi';
import { CURVA_SERVANT, filaDeRenglon, renglonesDeTalles, TALLES_SERVANT, type FilaTalles } from './utils/servant';

const ordenTalle = (a: string, b: string) => (Number(a) || 999) - (Number(b) || 999) || a.localeCompare(b);

export function TallesServant({ entrega, ocupado, onGuardar, onCancelar }: {
  entrega: EntregaFamily; ocupado: boolean;
  onGuardar: (e: EntregaFamily, avisos: string[]) => Promise<boolean>;
  onCancelar: () => void;
}) {
  const [filas, setFilas] = useState<FilaTalles[]>(() => entrega.renglones.map(filaDeRenglon));
  const [extra, setExtra] = useState<Record<number, string>>({});
  const [errores, setErrores] = useState<string[]>([]);
  const cambiar = (i: number, f: Partial<FilaTalles>) => setFilas((xs) => xs.map((x, j) => (j === i ? { ...x, ...f } : x)));

  /** Talles de la grilla de una fila: los de siempre, los que tiene el producto en Shopify y los ya escritos. */
  const tallesDe = (f: FilaTalles) => {
    const enShopify = entrega.shopify?.codigos?.[f.codigo]?.flatMap((p) => p.talles) ?? [];
    return [...new Set([...TALLES_SERVANT, ...enShopify.filter((t) => t && !/default/i.test(t)), ...Object.keys(f.cantidades)])].sort(ordenTalle);
  };
  const enTienda = (f: FilaTalles) => new Set(entrega.shopify?.codigos?.[f.codigo]?.flatMap((p) => p.talles) ?? []);
  const suma = (f: FilaTalles) => Object.values(f.cantidades).reduce((s, v) => s + (Number(v) || 0), 0);

  async function guardar() {
    const { renglones, errores: errs, avisos } = renglonesDeTalles(filas);
    if (errs.length) { setErrores(errs); return; }
    setErrores([]);
    await onGuardar({ ...entrega, renglones }, avisos);
  }

  return (
    <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(0,0,0,0.2)' }}>
      <div style={{ fontSize: '0.84rem', marginBottom: 8 }}>
        <strong>👟 Talles que entraron</strong> — escribí cuántos pares llegaron de cada talle. Si llegaron más o menos que el remito, escribí lo que llegó de verdad.
        <span style={{ opacity: 0.7 }}> Los talles en <span style={{ color: '#34d399' }}>verde</span> ya existen en Shopify. La curva habitual es {CURVA_SERVANT.join(', ')}.</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: '0.8rem' }}>
          <thead><tr><th style={th}>Código</th><th style={th}>Modelo</th><th style={th}>Remito</th><th style={th}>Talles (pares)</th><th style={th}>Total</th><th style={th}>Lista (nuevos)</th><th style={th} /></tr></thead>
          <tbody>{filas.map((f, i) => {
            const total = suma(f);
            const distinto = f.remito !== undefined && total > 0 && total !== f.remito;
            const tienda = enTienda(f);
            return <tr key={i}>
              <td style={td}><input aria-label={`Código fila ${i + 1}`} value={f.codigo} style={{ ...inputSt, width: 80 }} onChange={(e) => cambiar(i, { codigo: e.target.value.toUpperCase() })} /></td>
              <td style={td}><input aria-label={`Modelo fila ${i + 1}`} value={f.descripcion} style={{ ...inputSt, width: 170 }} onChange={(e) => cambiar(i, { descripcion: e.target.value })} /></td>
              <td style={{ ...td, textAlign: 'center' }}>{f.remito ?? '—'}</td>
              <td style={td}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  {tallesDe(f).map((t) => (
                    <label key={t} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: '0.72rem', color: tienda.has(t) ? '#34d399' : undefined }}>
                      {t}
                      <input aria-label={`${f.codigo || `Fila ${i + 1}`} talle ${t}`} inputMode="numeric" value={f.cantidades[t] ?? ''} style={{ ...inputSt, width: 34, textAlign: 'center', padding: '2px 2px' }}
                        onChange={(e) => cambiar(i, { cantidades: { ...f.cantidades, [t]: e.target.value.replace(/[^\d]/g, '') } })} />
                    </label>
                  ))}
                  <span style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                    <input aria-label={`Otro talle fila ${i + 1}`} placeholder="otro" value={extra[i] ?? ''} style={{ ...inputSt, width: 44, padding: '2px 4px' }}
                      onChange={(e) => setExtra((x) => ({ ...x, [i]: e.target.value }))} />
                    <button style={{ ...botonChico, padding: '1px 6px' }} onClick={() => {
                      const t = (extra[i] ?? '').trim().toUpperCase().replace(/,/g, '.');
                      if (!t || t.length > 8) return;
                      if (!(t in f.cantidades)) cambiar(i, { cantidades: { ...f.cantidades, [t]: '' } });
                      setExtra((x) => ({ ...x, [i]: '' }));
                    }}>＋</button>
                  </span>
                </div>
              </td>
              <td style={{ ...td, textAlign: 'center', fontWeight: 'bold', color: total === 0 ? '#fbbf24' : distinto ? '#fbbf24' : '#34d399' }}>
                {total || '—'}{distinto && <div style={{ fontWeight: 'normal', fontSize: '0.72rem' }}>remito {f.remito}</div>}
              </td>
              <td style={td}><input aria-label={`Lista fila ${i + 1}`} inputMode="decimal" placeholder="$" value={f.lista} style={{ ...inputSt, width: 80 }} onChange={(e) => cambiar(i, { lista: e.target.value })} />
                {Number(f.lista) > 0 && <div style={{ fontSize: '0.72rem', opacity: 0.7 }}>costo {fmt(Math.round(Number(f.lista) * 85) / 100)}</div>}</td>
              <td style={td}><button style={{ ...botonChico, padding: '1px 7px', color: '#f87171' }} title="No llegó: se saca de la entrega"
                onClick={() => setFilas((xs) => xs.filter((_, j) => j !== i))}>Quitar</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {errores.length > 0 && <div style={{ color: '#f87171', fontSize: '0.82rem', marginTop: 6 }}>{errores.map((e, i) => <div key={i}>• {e}</div>)}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button style={botonChico} onClick={() => setFilas((xs) => [...xs, { codigo: '', descripcion: '', lista: '', cantidades: {} }])}>＋ Agregar artículo</button>
        <button style={{ ...botonChico, background: '#6366f1', border: '1px solid #6366f1' }} disabled={ocupado} onClick={guardar}>💾 Guardar talles</button>
        <button style={botonChico} onClick={onCancelar}>Cancelar</button>
        <span style={{ fontSize: '0.78rem', opacity: 0.7 }}>La lista (precio de la nota de pedido) solo hace falta para los productos nuevos: costo = lista − 15%.</span>
      </div>
    </div>
  );
}
