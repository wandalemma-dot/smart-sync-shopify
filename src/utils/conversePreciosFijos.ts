// ============================================================================
// CONVERSE — PRODUCTOS BÁSICOS CON PRECIO SUGERIDO OBLIGATORIO
// ----------------------------------------------------------------------------
// ⚠ REGLA DE NEGOCIO (confirmada por Wanda):
//   Estos modelos son los "básicos" (Chuck Taylor Core / Hi / Ox / Leather /
//   Platform, Chuck 70 y las de niño y bebé). SIEMPRE van al PRECIO SUGERIDO
//   del proveedor (columna RETAIL PRICE de la sábana).
//   NUNCA se les aplica el markup 2,27. No se negocia.
//
// Todo el resto de Converse y Le Coq sí lleva el markup.
// ============================================================================

export const CONVERSE_PRECIO_SUGERIDO: string[] = [
  '156991C', '156993C', '156994C', '156996C', '156998C', '156999C',
  '157000C', '157002C', '157004C', '157005C', '157196C', '157197C',
  '166582C', '166584C', '166585C', '166586C', '166587C',
  '166694C', '166695C', '166696C',
  '164726C', '164727C', // 3-dic-2026: clásicos protegidos de gax (van al sugerido)
  '169953C', '169954C', '169955C', '169957C',
  '356991C', '356993C', '356994C', '356996C', '356998C', '356999C', '357196C',
  '756991C', '756993C', '756994C', '756996C', '756998C', '756999C',
  'A12975C', 'A12976C', 'A15206C', 'A15490C', 'A15491C',
  'A15542C', 'A15543C', 'A16516C',
];

const SET = new Set(CONVERSE_PRECIO_SUGERIDO.map((c) => c.toUpperCase()));

export function esPrecioSugerido(codigo: string): boolean {
  return SET.has(String(codigo || '').trim().toUpperCase());
}

// ============================================================================
// PRECIO PROTEGIDO POR MODELO CLÁSICO EN iD (3-dic-2026, gax)
// ----------------------------------------------------------------------------
// Un empleado bajó precios de básicos desde la carga. gax pasó la lista de los
// ÚNICOS clásicos cuyo precio la app no puede cambiar: ni la carga de iD ni la
// sincronización los BAJAN; si están por debajo del sugerido (lista × 1,87) suben
// solo al sugerido (gax, 3-dic-2026). El costo sí se actualiza. En la
// carga se muestra el cartel «Precio protegido por modelo clásico en iD».
// ============================================================================
export const PRECIO_PROTEGIDO_ID: string[] = [
  '156991C', '156994C', '156996C', '156999C', '157000C', '157002C',
  '157004C', '157005C', '157196C', '157197C', '164726C', '164727C',
  '166582C', '166584C', '166585C', '166587C', '166694C', '166695C', '166696C',
];
const PROTEGIDOS = new Set(PRECIO_PROTEGIDO_ID);

export function esPrecioProtegido(codigo: string): boolean {
  return PROTEGIDOS.has(String(codigo || '').trim().toUpperCase());
}
