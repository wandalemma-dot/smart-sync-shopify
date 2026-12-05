// Recuadro con un mail ya escrito (aviso de cambio de precio, aviso a administración): se abre en Gmail o en el
// programa de mail, o se copia. La app nunca lo envía sola. Los destinatarios se guardan en la base.
import { useState } from 'react';
import { enlacesMail, type CambioPrecio, type MailsAviso } from './utils/avisoPrecio';
import { boton, botonPrincipal, enlace, inputSt } from './utils/entregasUi';

/**
 * Aviso de cambio de precio (12-nov-2026, gax): después de una carga que cambió precios de venta,
 * un botón abre el mail ya escrito (Gmail o el programa de correo). La app no lo envía sola.
 */
export function AvisoMail({ aviso, mails, ocupado, onGuardarMails, onCerrar, titulo, boton: textoBoton, placeholder }: {
  aviso: { cambios?: CambioPrecio[]; asunto: string; cuerpo: string }; mails: MailsAviso; ocupado: boolean;
  onGuardarMails: (m: MailsAviso) => Promise<void>; onCerrar: () => void;
  /** Para reusarlo con otro aviso (administración). */
  titulo?: string; boton?: string; placeholder?: string;
}) {
  const n = aviso.cambios?.length ?? 0;
  const [editar, setEditar] = useState(!mails.para.length);
  const [para, setPara] = useState(mails.para.join(', '));
  const [copia, setCopia] = useState(mails.copia.join(', '));
  const [msg, setMsg] = useState('');
  const partir = (t: string) => t.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const { gmail, mailto } = enlacesMail(mails, aviso.asunto, aviso.cuerpo);
  async function guardarMails() {
    setMsg('');
    try { await onGuardarMails({ para: partir(para), copia: partir(copia) }); setEditar(false); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo guardar.'); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(`${aviso.asunto}\n\n${aviso.cuerpo}`); setMsg('✔ Texto copiado.'); }
    catch { setMsg('No pude copiar: seleccioná el texto de abajo y copialo a mano.'); }
  }
  const listo = mails.para.length > 0 && !editar;
  return (
    <div style={{ border: '1px solid rgba(251,191,36,0.6)', borderRadius: 10, padding: '12px 14px', margin: '6px 0 14px', background: 'rgba(251,191,36,0.07)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
        <strong>{titulo ?? `✉️ Cambió el precio de ${n} producto${n === 1 ? '' : 's'}: avisá por mail`}</strong>
        <button style={enlace} onClick={onCerrar}>Cerrar</button>
      </div>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: '0.82rem', margin: '8px 0', padding: '8px 10px', background: 'rgba(0,0,0,0.2)', borderRadius: 6 }}>{aviso.cuerpo}</pre>
      {listo ? (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <a href={gmail} target="_blank" rel="noreferrer" style={{ ...botonPrincipal, textDecoration: 'none' }}>{textoBoton ?? '✉️ Avisar cambio de precio (Gmail)'}</a>
          <a href={mailto} style={{ ...boton, textDecoration: 'none' }}>Abrir en mi programa de mail</a>
          <button style={boton} onClick={copiar}>📋 Copiar texto</button>
          <span style={{ fontSize: '0.8rem', opacity: 0.75 }}>
            Para {mails.para.join(', ')}{mails.copia.length ? ` · copia a ${mails.copia.join(', ')}` : ''} · <button style={enlace} onClick={() => setEditar(true)}>cambiar</button>
          </span>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 6, fontSize: '0.84rem' }}>
          <span>¿A quién va el aviso? Se guarda una sola vez para las próximas cargas.</span>
          <label>Para: <input style={{ ...inputSt, width: 'min(420px, 100%)' }} value={para} onChange={(e) => setPara(e.target.value)} placeholder={placeholder ?? 'mail del depósito'} /></label>
          <label>Copia: <input style={{ ...inputSt, width: 'min(420px, 100%)' }} value={copia} onChange={(e) => setCopia(e.target.value)} placeholder="mails separados por coma" /></label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button style={{ ...botonPrincipal, opacity: ocupado ? 0.5 : 1 }} disabled={ocupado} onClick={guardarMails}>💾 Guardar mails</button>
            {mails.para.length > 0 && <button style={boton} onClick={() => setEditar(false)}>Cancelar</button>}
          </div>
        </div>
      )}
      {msg && <div style={{ fontSize: '0.8rem', marginTop: 6 }}>{msg}</div>}
    </div>
  );
}

