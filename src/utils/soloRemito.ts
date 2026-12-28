// iD SOLO CON EL REMITO (27-dic-2026, gax: «que tome solo con el remito», «que tome el precio del pedido que está
// cargado en Trello»). La entrega se guarda como una factura marcada `soloRemito`, sin número ni renglones: el
// control (analizarFacturas) los arma con el remito y el precio de la nota. Cuando llega la factura se suma a la
// MISMA entrega (mismo id), así valen las cargas, el remito y las notas elegidas, y no se carga dos veces.
import { claveCodigo, type Factura, type Remito } from './controlFacturas';

const digitos = (s?: string) => String(s ?? '').replace(/\D/g, '').replace(/^0+/, '');

/** El mismo número de remito aunque uno lleve punto de venta y ceros («0013-00125783» = «00125783»). Vacío = no se sabe. */
export function mismoRemito(a?: string, b?: string): boolean {
  const A = digitos(a), B = digitos(b);
  return A.length >= 5 && B.length >= 5 && (A.endsWith(B) || B.endsWith(A));
}

/** La fecha del remito si es razonable (ni futura ni de hace más de 60 días: puede estar mal leída); si no, hoy. */
export function fechaDeRemito(fecha: string, hoy: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return hoy;
  const dias = (Date.parse(hoy) - Date.parse(fecha)) / 86_400_000;
  return dias >= 0 && dias <= 60 ? fecha : hoy;
}

/** La entrega que se guarda cuando solo está el remito. `sufijo` distingue los remitos sin número legible. */
export function entregaSoloRemito(remito: Remito, hoy: string, sufijo: string): Factura {
  const numero = (remito.numero || '').trim();
  const slug = numero.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return {
    id: `R-${slug || `${hoy}-${sufijo}`}`, numero: '', fecha: fechaDeRemito(remito.fecha, hoy), remito: numero,
    renglones: [], subtotal: 0, iva: 0, percepcionCaba: 0, percepcionBsAs: 0, total: 0, soloRemito: true,
  };
}

/** La entrega que ya tiene ese remito (con o sin factura). */
export function entregaDelRemito(numero: string, facturas: Factura[], remitos: Record<string, Remito | undefined>): Factura | undefined {
  return facturas.find((f) => mismoRemito(remitos[f.id]?.numero, numero)) ?? facturas.find((f) => mismoRemito(f.remito, numero));
}

const porCodigo = (xs: { codigo: string; cantidad: number }[]) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(claveCodigo(x.codigo), (m.get(claveCodigo(x.codigo)) ?? 0) + (Number(x.cantidad) || 0));
  return m;
};

/**
 * ¿La factura que se está subiendo es de una entrega cargada solo con el remito? Segura: el mismo N° de remito, o los
 * mismos artículos y unidades en una sola entrega. Dudosa: comparte artículos (se pregunta: subirla aparte haría
 * cargar la mercadería dos veces).
 */
export function entregaDeFactura(factura: Factura, facturas: Factura[], remitos: Record<string, Remito | undefined>): { entrega: Factura; segura: boolean } | null {
  const solas = facturas.filter((f) => f.soloRemito);
  const numero = (f: Factura) => remitos[f.id]?.numero || f.remito;
  const porNumero = solas.find((f) => mismoRemito(numero(f), factura.remito));
  if (porNumero) return { entrega: porNumero, segura: true };
  const mia = porCodigo(factura.renglones);
  const candidatas = solas.map((f) => {
    const suya = porCodigo(remitos[f.id]?.renglones ?? []);
    const comunes = [...suya.keys()].filter((k) => mia.has(k)).length;
    return { f, comunes, igual: suya.size > 0 && suya.size === mia.size && [...suya].every(([k, n]) => mia.get(k) === n) };
  }).filter((x) => x.comunes > 0);
  const iguales = candidatas.filter((x) => x.igual);
  // Los dos números se leen y son distintos: mismos artículos en dos entregas iguales, se pregunta.
  if (iguales.length === 1 && !(digitos(factura.remito).length >= 5 && digitos(numero(iguales[0].f)).length >= 5)) return { entrega: iguales[0].f, segura: true };
  const mejor = [...iguales, ...candidatas.sort((a, b) => b.comunes - a.comunes)][0];
  return mejor ? { entrega: mejor.f, segura: false } : null;
}

/**
 * La factura guardada sobre la entrega que ya estaba: mismo id y los códigos escritos como en la entrega (las cargas
 * se buscan por código). `cargados` = códigos ya cargados en Shopify: se anota con qué precio de la nota se cargaron.
 */
export function sumarFactura(factura: Factura, entrega: Factura, cargados: string[] = []): Factura {
  const escritura = new Map([...entrega.renglones.map((r) => r.codigo), ...cargados].map((x) => [claveCodigo(x), x]));
  const yaCargados = new Set(cargados.map(claveCodigo));
  const { soloRemito: _s, ...resto } = factura;
  const preciosNota = entrega.soloRemito
    ? entrega.renglones.filter((r) => yaCargados.has(claveCodigo(r.codigo)) && r.precioUnitario > 0)
      .map((r) => ({ codigo: r.codigo, precioUnitario: r.precioUnitario, bonificacion: r.bonificacion }))
    : entrega.preciosNota ?? [];
  return {
    ...resto, id: entrega.id,
    renglones: factura.renglones.map((r) => ({ ...r, codigo: escritura.get(claveCodigo(r.codigo)) ?? r.codigo })),
    ...(preciosNota.length ? { preciosNota } : {}),
  };
}
