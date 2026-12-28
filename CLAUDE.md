# Guía del proyecto — Sincronización de Stock e Inventario (INDY)

**Nuevo portal de ID (24-nov-2026, video de la dueña).** «Ingresar» lleva a un
inicio con «Pedidos de Stock» y «Facturas»: entrar a Pedidos de Stock antes de
elegir marca. La marca se cambia desde el botón superior derecho; puede venir
recordada. ELEVE SAS (2059) puede seleccionarse automáticamente: esperarla y
verificarla, usando el buscador solo si hace falta. La flecha «Descargar el stock
disponible de esta cuenta en excel para completar cantidades» exporta el disponible
de esa cuenta/marca SIN elegir canal (en el video dice «Sin elegir»). No confundir
ese export con el selector de canal de un pedido. El informe registra
`exportMode: stock-disponible-por-cuenta`, `channelSelected: false` y DISPONIBLE
como tipo de stock exportado. Exigir marca y cuenta correctas y «Finalizar compra»
deshabilitado; nunca cargar cantidades ni enviar pedidos. El Excel debe seguir
pasando los controles de Plantilla y stock válido. Ante fallos registrar etapas
fijas, nunca errores crudos de Playwright, contraseñas, cookies o trazas.
El ejecutor privado debe fijar el commit corregido para tomar el cambio. El horario
se pausó temporalmente durante la reparación porque la dueña actualiza a mano;
las pruebas de recuperación se ejecutan con operación `verificar` (sin escrituras).

**Funciones manuales de TODAS las marcas (4-nov-2026).** Wanda pidió quitar las
restricciones agregadas a su usuario: stock, altas, talles, activación en sucursal,
orden/corrección de talles y precios deben seguir disponibles en la app para todas
las marcas, incluida NTF. Nunca condicionar el botón manual de stock a Converse/Le Coq.
`/api/shopify` permite las mutaciones existentes de la app con sesión humana válida y
mismo origen. El bot sigue limitado a lecturas en ese proxy y escribe únicamente por
`/api/id-stock`, con su alcance Converse/Le Coq y OIDC sin cambios. No confundir los
permisos de Wanda con los del bot. Conservar confirmaciones y reglas de negocio previas
(NO SINCRONIZAR, sucursal por marca, costos de Martínez, validación de talles).
Las escrituras manuales usan API 2026-07: inventorySetQuantities e inventoryActivate
requieren clave @idempotent; el ajuste absoluto manual usa changeFromQuantity:null,
equivalente al ignoreCompareQuantity anterior. Respuesta incompleta no cuenta como éxito
ni dispara reintento automático; volver a simular. Las pruebas son con Shopify simulado,
sin aplicar los cambios pendientes de stock/precio de la usuaria.

**Precios manuales (4-nov-2026).** La usuaria confirmó que los precios y costos los aplica ella,
nunca el bot. El botón usa `/api/prices`, exclusivo de sesión humana y mismo origen, con
campos limitados a precio/costo de variantes existentes. El proxy `/api/shopify` permite
las funciones manuales arriba indicadas; el token del bot, aun acompañado de OIDC, no permite usar `/api/prices`.
Releer Martínez antes de escribir costos: si hay stock, detener ese producto y pedir reanálisis.
Conservar centavos de costos al enviar (no redondear al peso). No se cambiaron las fórmulas,
selección ni confirmación manual. La automatización de ID no participa de este flujo.

**Stock de ID automático.** El bot usa `/api/id-stock`; los botones manuales usan el flujo
general de la app, con confirmación humana de las filas simuladas. Cada cuatro horas, el ejecutor privado procesa
Converse y Le Coq Sportif, cada marca con su propio Excel, simulación y verificación. Acredita
su identidad con GitHub Actions y aplica su simulación fresca. Para el bot, el proxy GraphQL sigue siendo de lectura.
Si varios artículos de ID comparten prefijo, identificar el modelo por SKU delimitado o etiqueta completa.
Después de crear talles, volver a simular con el mismo Excel para cubrir los ceros recién habilitados.

> **Leé esto ANTES de tocar código.** Acá están las reglas de negocio reales de
> la tienda. Varias no son deducibles del código a simple vista, y ya se
> rompieron una vez por agregar funcionalidad nueva sin arrastrarlas.
>
> **Regla de oro:** cuando agregues un camino nuevo (una consulta, una escritura,
> una pantalla), revisá si alguna regla de abajo tiene que aplicarse ahí también.

---

## 0. ARRANQUE OBLIGATORIO — leer antes de escribir una sola línea

Wanda trabaja **desde dos computadoras** y a veces con **más de un chat**. Las
conversaciones no se comparten entre sí; **este archivo y el repositorio son la
única memoria común**. Por eso:

> 🔴 **1) BAJÁ LO ÚLTIMO ANTES DE TOCAR NADA.**
> Cloná el repo de nuevo (`git clone`) o hacé `git pull` en el momento.
> **NUNCA** subas archivos desde una copia que tengas de antes, ni de otra
> sesión, ni de un ZIP viejo. Git no te avisa: **pisa y listo**.
> Ya pasó — el 31-ago-2026 una copia local había quedado **1.500 líneas atrás**
> (tablas de talle de Converse corregidas, la regla del talle a cero, los talles
> corridos y sus tests). Subirla habría borrado todo eso en silencio.
>
> 🔴 **2) UN SOLO CHAT POR VEZ sobre el repositorio.**
> Dos chats trabajando a la vez se pisan, porque ninguno mira lo que hace el otro.
>
> 🔴 **3) ANTES DE TERMINAR:** `npm test` + `npx tsc --noEmit` + `npx vite build`.
> Si algo falla, **el cambio está mal**: no lo subas.
>
> 🔴 **4) DEJÁ ESCRITO LO QUE APRENDISTE.** Si Wanda te dijo una regla de negocio
> nueva, o encontraste una trampa, **sumala acá**. Lo que no queda en este
> archivo, el próximo chat no lo sabe.

**Frase para arrancar un chat nuevo** (Wanda la puede copiar y pegar tal cual):

```
Trabajo sobre https://github.com/wandalemma-dot/smart-sync-shopify
Bajá lo último del repo y leé CLAUDE.md antes de tocar nada.
No subas ninguna copia vieja que tengas.
```

La dueña del negocio es **Wanda** (tienda INDY, `indy-com-ar.myshopify.com`).
No es programadora: explicale en castellano simple, sin jerga.

---

## 1. Qué hace la app

- 16-oct-2026 talles faltantes: nuevos talles de productos existentes heredan precio de venta común de las variantes actuales de Shopify, no precio proveedor. Costo/stock siguen del proveedor. Si hay precios distintos, inválidos, ninguno o catálogo incompleto (100 variantes), bloquear alta para revisión. Releer producto y comprobar precio antes de crear en TODAS las marcas; si cambió desde simulación pedir reanalizar. No cambiar precios de variantes anteriores.


- 16-oct-2026 Reebok/Kappa: etiqueta EXACTA del modelo + talle de Shopify permite cruce independiente de SKU/barcode, para calzado e indumentaria. Usar sizes ya convertidos por parser (Reebok AR, Kappa conserva talle); normalizar solo mayúsculas/espacios y decimales coma/punto. No inferir equivalencias US/UK adicionales ni usar etiquetas SKU como vínculo de variante. Sin etiqueta exacta conservar cruce anterior por SKU. Etiqueta prevalece sobre SKU cambiado. Bloquear modelos duplicados o talles ambiguos; releer etiqueta/talles en simulación de stock, no crear faltantes si modelo cambió. No reescribir SKU/barcode de existentes.


- 16-oct-2026 Martínez: proteger costo por variante con stockMartinez > 0 al analizar, para todas las marcas. Propuesta conserva costo guardado y no genera cambio solo por costo proveedor. Escritura omite inventoryItem.cost incluso seleccionando todos o marcando manualmente; CSV precios conserva costo guardado en protegidas. Precio sigue seleccionable, inicialmente destildado. Umbral/margen iD usa costo guardado de Martínez; sin stock usa nuevo. Si costo guardado es cero/desconocido no inventar margen ni reemplazarlo. Mostrar unidades y costo protegido también sin cambios.


- 16-oct-2026 iD: existentes Converse/Le Coq solo proponen cambio de precio con margen ACTUAL y costo NUEVO estrictamente menor al 50%, descontando IVA 21% de venta. Desde 50% conservar precio aunque cambie costo. Precio cero permite inicializar. No modificar fórmulas ni altas; básicos conservan sugerido, sujetos al umbral para cambiar existentes. Avisar bajo margen incluso sin cambios; propuesta no garantiza alcanzar 50%. Otras marcas sin cambios.


- 15-oct-2026 Orchard: OC y OCULTISM son buzos distintos en Orchard stock (1).xlsx. Comparar nombres por palabras completas, con marca y tipo; no usar subcadenas (OC coincidía dentro de OCULTISM y duplicaba IDs en precios). Priorizar descripción completa sobre su base (No More Tears Washed frente a No More Tears); nombres independientes o equivalentes ambiguos bloquean análisis. Actualización de precios deduplica IDs con valores idénticos y rechaza contradicciones en los campos elegidos; respuesta incompleta no cuenta como éxito. No cambia fórmula de precios/costos. Prueba real ORCHARD_TEMPLATE en orchardPrecios.test.ts.

- 15-oct-2026: habilitar alta de talles faltantes SOLO Kappa Indumentaria. Reutiliza controles Reebok: producto identificado, opción única, variantes completas (<100), precio/costo y SKU válidos, ningún talle existente con otro código. EAN en SKU y barcode; sin EAN usar SKU proveedor y barcode vacío. Agregar códigos proveedor a etiquetas sin reemplazarlas; releer antes de crear para evitar duplicados. Precio Público y costo Mayorista con descuento del archivo, stock exclusivamente DISTRINANDO. Selección y confirmación manual existentes; publicar no crea variantes. Kappa Calzado/Crocs siguen pendientes. Tests kappaTallesFaltantes.test.ts con Shopify simulado.

- 15-oct-2026: Kappa Calzado Promo 40% 006 14-10.xlsx trae columna N «DISPONIBLE», sin «(INMEDIATO)». Aceptar ambos encabezados para calzado, normalizando espacios; exigir una única columna válida, nunca usar TOTAL PARES ni asumir cero si falta. Indumentaria conserva DISPONIBLE. Precios, EAN, talles y exclusión de packs sin cambios. Prueba real optativa KAPPA_PROMO_TEMPLATE en kappaLogic.test.ts.

### Crocs Calzado (9-oct-2026)

- Nombre comercial de nuevas altas: empieza por `Crocs`, sin prefijo `Calzado` (ej. Crocs Classic Mary Jane Clog Negro). El tipo de producto sigue siendo Calzado; no deducirlo de la primera palabra del título. Aplica a vista previa, CSV y alta; no renombra productos ya existentes.

- Stock en DISTRINANDO. Primera etapa: calzado individual; excluir packs por UDM y accesorios. Tablas de Mujer, Hombre y Niño aportadas por Wanda: clave del JSON = talle web/a seleccionar, `arg` = rango ARG, `us` = nomenclatura de la tabla, `cm` = medida informada. Metacampo existente `custom.size_conversion`.
- COSTO DESCUENTO (columna N) es el costo directo, sin volver a descontar 25% ni completarlo automáticamente. Si falta, dejar pendiente el modelo. Módulo Mayorista (columna L) es la base para calcular la venta; NO Individual Mayorista (M), ni PUBLICO DESCUENTO (O). Wanda pidió la fórmula existente de calzado: L ×1,8755, al terminado en 999 más cercano, sin IVA adicional; se reutiliza precioReebokCalzado. Kappa conserva su regla propia de precio Público de su archivo.
- Los talles dobles infantiles (ej. C6/7) siguen pendientes de confirmación; no deducirlos automáticamente de C6. Los M/W exactos sí están en la tabla de Hombre; W solo usa Mujer y sus centímetros propios.
- SKU completo del proveedor por variante, sin código de barras inventado (no hay EAN en este Excel). Código modelo/color, SKUs y etiqueta de tabla en tags; JSON en vista previa, CSV y alta. Nuevos productos activos, POS según flujo existente, stock en DISTRINANDO. Matching de variante por SKU exacto, nunca solo por talle. Lista parcial: conservar productos y talles ausentes. Confirmaciones existentes antes de cualquier escritura; pruebas con Shopify simulado, sin mutaciones reales.

### Varias listas en Sincronización Reebok Calzado (8-oct-2026)

- Corrección 9-oct: Smash Edge Retroteal RBK1100229953 tenía 35/36 en Shopify (SKU -4/-5) y solo 37/39 en las listas (SKU -6/-7.5). No encontrar los talles nuevos bloqueaba también los ceros de los viejos. Con dos listas, permitir ceros aun con talles pendientes SOLO para variantes con SKU individual del mismo modelo ausente de la unión y talle AR ausente. Mantener protección de EAN desconocidos, SKU ajenos, modelos con packs/exclusiones/conflictos y talles que sí están. Una lista y otras marcas conservan su comportamiento. Los nuevos talles siguen pendientes; no crearlos automáticamente ni mover stock de otra sucursal.

- En el MISMO recuadro de Archivos del Proveedor se pueden seleccionar/arrastrar varios Excel .xlsx/.xls/.xlsb, agregarlos de a uno y quitarlos. Cada archivo conserva su propia pestaña visible. No es una pestaña nueva de pedidos.
- Una lista sigue siendo parcial: no barrer ausentes. Dos o más listas forman el catálogo conjunto de Reebok Calzado; cargar todas las vigentes antes de analizar. La simulación propone ceros solo en DISTRINANDO SA (Reebok - Kappa), nunca Martínez/iD, Kappa ni indumentaria. No escribe hasta la confirmación existente.
- Unión por modelo y talle AR con identidad SKU/EAN comprobada. Repetidos no suman stock. Si cantidades o precios difieren, por defecto el modelo queda pendiente con aviso, conservando stock y precios actuales (sin nuevas altas); NO bloquea la comparación ni los ceros de productos ausentes. Su presencia sigue contándose en ambas listas. Prioridad de archivo es opcional para resolver cantidades/precios. Discrepancias de SKU/EAN/AR bloquean aun con prioridad. No aceptar dos copias idénticas como catálogo completo. Tabla JSON se conserva solo si el conjunto respalda una tabla única; no inventar talles.
- Aclaración posterior de Wanda: el Excel Kappa en Reebok fue un error de carga; este apartado sigue siendo exclusivamente Reebok. No incorporar Kappa al barrido ni cambiar su procesamiento por esa captura.
- Presencia registrada ANTES de excluir packs, ropa, talles sin equivalencia o filas sin SKU. Esos modelos quedan protegidos de ceros por ausencia. Si no se puede ubicar un talle en Shopify, no barrer los otros talles del modelo. Ausencia de modelo completo requiere vendor Reebok, título Zapatillas Reebok o etiqueta de tabla Reebok, y código RBK conocido en SKU/tags; modelos no identificados conservan stock.
- Cambio de archivos, hojas o marca invalida análisis, planes y confirmaciones anteriores. Pruebas en reebokCatalogo.test.ts incluyen las listas reales 30% del 07-10 y 40% del 05-10, unión, duplicados, protección de talles, alcance de sucursal y compatibilidad de carga individual. No modifica Shopify al desplegar.

### Ceros de Reebok Indumentaria (8-oct-2026, ampliación pedida por Wanda)

- La lista vigente de Indumentaria SÍ reemplaza el catálogo de ropa del proveedor: con UNA lista, proponer cero a modelos y talles de ropa ausentes. Reemplaza la regla anterior de conservar todo lo ausente en indumentaria. Calzado conserva su regla independiente de varias listas; Kappa sigue parcial.
- Exclusivamente DISTRINANDO, luego de simular y confirmar. No tocar calzado ni Martínez. Ropa identificada por vendor Reebok + nombre comercial de prenda (Remera, Buzo, Campera, Pantalón, Conjunto, Calza, Top deportivo, Short o Indumentaria) y código RBK en SKU/etiquetas para modelos completos. No deducir ropa por falta de etiqueta de calzado o por talle.
- Parser guarda presencia ANTES de excluir packs/categorías no reconocidas/SKU vacío. Esos modelos y los talles no ubicados quedan protegidos. Archivo vacío/sin indumentaria válida bloquea. Aviso en configuración y resumen antes de escribir. Probado con RBK Indumentaria 001 40% 05-10 (1).xlsx y casos de aislamiento ropa/calzado/Kappa.

### Armado de pedidos DISTRINANDO (8-oct-2026)

- Nueva pestaña `PedidoDistrinando.tsx`, separada del pedido iD. Acepta varios CSV de órdenes y varios Excel .xlsx de Reebok/Kappa, ropa/calzado. Detecta columnas por encabezado, no por letra. Para .xlsb pide guardar una copia .xlsx, porque la exportación conserva el ZIP original, fotos, estilos, hojas y fórmulas.
- Solo lectura de Shopify: IDs únicos del CSV → fulfillmentOrders paginadas → líneas paginadas con `remainingQuantity`, únicamente sucursal normalizada `DISTRINANDO SA (Reebok - Kappa)`. Nunca deducir ubicación/cantidad pendiente del CSV, marca o stock. Permiso `read_merchant_managed_fulfillment_orders` confirmado disponible en producción el 8-oct. Error de lectura bloquea resultado completo.
- Órdenes abiertas, no canceladas, PAID o PARTIALLY_REFUNDED; preparaciones OPEN/IN_PROGRESS. Otros estados avisados. Excluir etiquetas `pedido distrinando` y `solucionar`; `pedido id` NO excluye DISTRINANDO. No se modifica stock, pedidos ni etiquetas al analizar/descargar.
- Matching: SKU/EAN de variante exacto (EAN también en barcode); conflicto entre identificadores/talle se deja pendiente. Si la lista no trae EAN, usar código exacto en etiquetas + talle AR validado. SKU proveedor en tags es del producto entero: nunca selecciona un talle por sí solo. US→AR/UK en Reebok comparte `talleArReebok` con sincronización; Kappa conserva AR y ropa conserva letras. Sin AR validado solo se admite identificador de variante exacto. No usar nombres parecidos.
- Packs/curvas y hojas ocultas excluidos. Disponibilidad por columna `DISPONIBLE (inmediato)` / `DISPONIBLE` / `Stock x SKU` / `STOCK`, nunca TOTAL PARES. Duplicados idénticos dentro de hoja se omiten sin sumar stock; duplicados contradictorios bloquean. Filas incompatibles/stock inválido aparecen en avisos. No aplicar exclusión de altas por un talle con pocos pares a pedidos de ventas ya hechas.
- Múltiples coincidencias (incluye listas viejas y nuevas): usuario elige una sola fila candidata o deja pendiente. No elegir la primera automáticamente, ni sumar disponibilidad entre listas. Demanda agregada antes de limitar al stock; dos variantes Shopify no pueden agotar dos veces la misma fila ni elegir distintas listas para el mismo SKU proveedor. Mostrar órdenes, archivo, hoja, fila, talle, necesidad, pedido y faltante.
- Copia descargada reemplaza TODAS las cantidades previas en Pedido, incluidos packs/fila excluida; no suma pedidos antiguos. Solo celdas Pedido, cachés de fórmulas dependientes y opciones de recálculo cambian; demás partes permanecen byte a byte. Recalcula multiplicaciones/SUM/SUBTOTAL compatibles; quita cachés dependientes desconocidas para que Excel recalcule al abrir. No corrige rangos de subtotales originales del proveedor (algunos están recortados). Descargar un Excel o ZIP con listas que tienen unidades propuestas; nunca enviar al proveedor automáticamente.
- Pruebas `pedidoDistrinando.test.ts` y prueba optativa `pedidoDistrinando.real.test.ts` con `DISTRINANDO_FIXTURES` y `DISTRINANDO_LIVE=1` (solo lectura). Archivos privados/informes fuera de Git. 5 listas reales: 151/671/362/157/419 filas individuales. Consulta real del 8-oct: 17 órdenes, 18 unidades pendientes, 10 ubicadas, 8 sin cubrir con las listas vigentes probadas; puede cambiar con Shopify/archivos posteriores.
- Consulta nueva validada contra esquema Shopify 2026-01 (herramienta ya no admite 2024-04) y ejecutada correctamente por el proxy vigente. Referencia: https://shopify.dev/docs/api/admin-graphql/2026-01/objects/FulfillmentOrderLineItem

### Stock negativo en iD (7-oct-2026)
- Wanda cancela faltantes sin reponer inventario. Solo para Converse/Le Coq, al sincronizar iD, los talles agotados o productos ausentes con disponible negativo deben pasar a 0 igual que los positivos. No saltear por total <= 0: una suma cero puede contener talles +1 y -1.
- No enviar cantidades negativas desde el archivo de iD. Mantener stock positivo informado por el proveedor, sucursal iD, controles de conversión y exclusiones por talles dudosos; nunca tocar Martínez. No cancelar órdenes ni restituir inventario automáticamente. Esto se aplica al confirmar la sincronización, no es un monitor de ventas en tiempo real.

### Control de remitos (30-sep-2026) — REEMPLAZADO el 25-oct-2026 por «Control de entregas» (fotos con IA y quién cargó en Shopify se quitaron de la pantalla)

Pedido de Wanda: controlar que lo que llega del proveedor se cargue bien en
Shopify, y **quién** lo carga (hubo inconsistencias con cargas de Miguel Galván).
El personal **carga a mano** (ajuste de stock en Shopify), no por transferencia.
Tiene que servir para **todos** los proveedores.

- Pestaña `ControlRemitos.tsx`, lógica `utils/controlRemitos.ts`, tests
  `controlRemitos.test.ts` (con la factura REAL de Fabrique SRL 0003-00008299
  del 22-09-2026: 79 renglones, 87 unidades, en `remitoFabrique.json`).
- **Lectura de la foto:** `api/remito.js` llama a la API de Anthropic con la
  clave `ANTHROPIC_API_KEY` (Vercel). Modelo por defecto `claude-sonnet-5-5`,
  se cambia con `ANTHROPIC_MODEL` sin tocar código. El navegador achica las fotos
  (2000 px, JPG). Límite: 8 fotos por remito. Se valida contra «Cantidad total» y
  «Filas» impresas; lo dudoso queda en amarillo y **todo es editable** antes de comparar.
  Prueba real: la foto de Fabrique (papel torcido y resaltado) se leyó sin errores.
- **Quién cargó:** ShopifyQL `inventory_adjustment_history` vía `shopifyqlQuery`.
  Necesita el permiso **`read_reports`** en la app de Shopify y API **≥ 2025-10**:
  `api/shopify.js` manda SOLO esas lecturas a `2026-07`; todo lo demás sigue en 2024-04.
- Reglas: se cuenta solo stock **Available**; se **excluyen ventas/pedidos/
  devoluciones** (motivos en `MOTIVOS_EXCLUIDOS`); se toma el **neto** por persona
  (cargó 3 y corrigió −1 = 2). Ventana por defecto: fecha del remito → +7 días.
- Asociación artículo del remito → producto cargado: primero **código** en SKU /
  código de barras / etiquetas / título (la O y el 0 se consideran iguales); si no,
  **nombre + color**. Si hay empate, **no se adivina**: queda «sin asociar» con los candidatos.
- Resultados: ✅ coincide · ⚠️ cantidad distinta · 🔁 talle cambiado (falta un
  talle y sobra otro del mismo producto) · ❌ no se cargó · ❓ cargado y no está en
  el remito. Las cargas de otros productos van aparte. Se exporta a Excel.
- Limitación conocida: si en la misma ventana entra otro remito con el mismo
  artículo, se suman (aparece «cantidad distinta»). Achicar fechas o filtrar persona.
- Pendiente: guardar el historial de controles (hoy no hay base de datos) para
  armar el resumen por persona de varios remitos.
- **Camino GRATIS (el que eligió Wanda, 30-sep-2026):** la clave de Anthropic
  cuesta (~US$0,07 por remito), así que Wanda pasa las FOTOS a Claude en el chat
  y Claude le devuelve un **Excel** que ella sube en «Opción A · Excel del remito»
  (`remitoDesdeFilas`). **Formato que tiene que armar Claude, siempre igual:**
  - Fila 1: `Proveedor — Tipo Número — dd/mm/aaaa — N renglones / M unidades`
    (N y M tal como vienen IMPRESOS en el comprobante: «Filas» y «Cantidad total»).
  - Fila 3: encabezados `Renglón | Código | Descripción | Color | Talle | Cantidad | Precio unit. | Monto`.
  - Un renglón por línea del comprobante, en el mismo orden. Sin talle → `—`.
  - Antes de entregarlo: verificar que la suma de cantidades y la cantidad de
    renglones den igual a lo impreso, y que cantidad × precio dé el monto.
  La opción de fotos con IA (`api/remito.js`) queda lista para cuando se cargue la clave.
- La conexión a Shopify usa el **token fijo** `SHOPIFY_ADMIN_TOKEN` (Vercel no tiene
  CLIENT_ID/SECRET). El permiso `read_reports` + datos protegidos de clientes nivel 2
  se agregan en Shopify → Configuración → Apps → Desarrollar apps → la app.

### Reebok Calzado (28-sep-2026)

- 30-sep-2026, SOLO Reebok — Calzado: aceptar plantillas anteriores PROMO/40% y nueva Inmediato (.xlsb). Detectar encabezados; Inmediato usa «Mayorista Unitario» (NO «Mayorista unit. + PP») y «DISPONIBLE (inmediato)» (NO TOTAL PARES). Mantener costo ×0,60 y venta ×1,8755 terminada en 999, sin IVA adicional. Cantidad «+ 240» se toma como 240, sin extrapolar.
- EAN del Excel va idéntico en SKU y Código de barras de cada variante nueva. SKU completo del proveedor va en etiquetas, además del código modelo/color y etiqueta de tabla. Conservar ceros iniciales de EAN textual; no inventar ni redondear EAN. Sin EAN (vacío/0), Wanda confirmó usar SKU del proveedor y código de barras vacío. API y CSV comparten estos valores. No migrar automáticamente SKU/barcode de productos existentes.
- Excluir por UDM los packs en ambos formatos (Wanda confirmó packs de 12; conservar exclusión de otros packs/curvas, incluyendo los de 9 del archivo nuevo). No dividir stock ni precios de packs. No aplicar este cambio a indumentaria u otras marcas.
- Cruce de existentes: EAN o SKU original; con listas anteriores sin EAN, modelo ya identificado por código/etiqueta + talle AR exacto para SKU numérico EAN. Duplicados de productos/variantes bloquean el análisis. No barrer ausentes ni tocar Martínez.
- Archivo real Reebok inmediato 29-09 (1).xlsb: 1043 filas, 382 modelos / 1001 variantes utilizables (992 con EAN, 9 sin EAN), 41 packs excluidos, fila 838 RBKKXM36-RBKFV3204-11 pendiente por AR no identificado. Listas anteriores conservan 450/152 variantes. Tests: reebokInmediato.test.ts y reebokCalzado.test.ts; Shopify simulado, sin altas reales durante desarrollo.
- Campo barcode verificado en https://shopify.dev/docs/api/admin-graphql/latest/input-objects/ProductVariantSetInput y operación validada contra esquema 2026-07.

- Ampliación confirmada por Wanda: Hombre conserva US13 → AR47 / 31cm y agrega US14 → AR48 / 32cm y US15 → AR49 / 33cm. UK13 del SKU RBK1100033912-14 corresponde a AR48; se agrega solo esa referencia UK, sin inferir otras. Se descartó Tabla_de_Talles_Reebok_Unisex.xlsx por incompatibilidad. Mujer y talles anteriores sin cambios. El modelo ahora se identifica como Hombre. No modifica productos existentes en Shopify.

- Títulos de futuras altas: Zapatillas Reebok + modelo + color principal; quitar código inicial del fabricante (ej CN4107), marca duplicada y colores secundarios tras /. Ejemplo RBK1100000089 → Zapatillas Reebok Royal Bb4500 Hi2 Blanco. Misma vista previa, API y CSV. No renombrar productos existentes ; precios según la regla actual de abajo.

- Corrección publicada UK/W: nueva tabla de Wanda, Hoja1 A1:F36, incorpora UK. `reebokUK.json` contiene equivalencias explícitas, sin interpolar. UK final se convierte solo si su AR tiene un US compatible con el SKU en alguna tabla; el género comercial no manda.
- Sufijo W indica USA Mujer para el cruce y se conserva en el SKU. Fila 142: RBK1100BR9320-10W, UK7.5, AR40.5, CM26.5 → tabla MUJER.
- Si una descripción tiene AR explícito, se conserva. Si su UK contradice ese AR, no asignar JSON automáticamente (casos filas 274 y 289); etiqueta SIN IDENTIFICAR.
- Archivos locales actuales: Calzado 40% tiene 452 filas, 450 utilizables y 2 excluidas: fila 224 RBK17533-RBKGJ6103-S (remera); fila 249 RBK1LSC89-RBKGY7182-8 (AR ambiguo). PROMO 30%: 152 filas utilizables. Total 602. No llamar packs a las variantes W: ese fue un error del análisis anterior.
- Pendiente operativo: revisar el talle ambiguo de calzado con proveedor; procesar la remera como indumentaria. La actualización de la app no crea productos por sí sola. En otra PC, descargar main fresco antes de trabajar, leer este archivo; no sobreescribir con copias antiguas.

- Apartado «Reebok — Calzado» separado de indumentaria; misma marca y sucursal DISTRINANDO SA (Reebok - Kappa). Una lista por análisis (PROMO 30% o Calzado 40%).
- Leer por encabezados: formato 30% usa Número de artículo B / Modelo color E / Descripción F; 40% usa SKU B / Modelo color C / Descripción D. No asumir columnas iguales.
- Regla confirmada 28-sep: leer MAYORISTA original por encabezado exacto. Costo = Mayorista ×0,60 a centavos (40% fijo, incluso PROMO). Venta = Mayorista ×1,8755, al precio terminado en 999 más cercano (pasos de 1.000, mínimo 999), sin IVA adicional ni ajuste por margen. Reemplaza costo ×2,5 / terminación 990. Ejemplo 63.982,40 → costo 38.389,44 y venta 119.999. Vista previa, alta, actualización y CSV comparten el cálculo; publicar app no escribe Shopify. Indumentaria conserva Precio Público.
- Conservar SKU exacto y AR informado en descripción, aun sin tabla comparativa. No reconvertir el AR. Packs/curvas, UK sin equivalencia validada o AR ambiguo quedan excluidos CON aviso para revisión; nunca crear como talles individuales ni sumar inventarios de packs.
- JSON de referencia: reebokHombre.json, reebokMujer.json, reebokNino.json. Transcripción de tabla de talle reebok.xlsx, Hoja1 A1:E36, recibida de Wanda. Conservar K y huecos, 23.3/23.6 cm tal cual; no interpolar.
- Comparar TODOS los pares US–AR del modelo contra las tres tablas, sin usar género comercial como regla: UNISEX puede usar USA Mujer (PHASE COURT 6.5/36; ATR CHILL 8/38 y 9.5/40). Única coincidencia → tabla completa; varias/ninguna o filas omitidas del modelo → sin identificar.
- Etiquetas: código + TABLA DE TALLE REEBOK HOMBRE / MUJER / NIÑO; alternativa TABLA DE TALLE REEBOK SIN IDENTIFICAR. Identificación se limita a los talles disponibles en el análisis; no demuestra talles ausentes ni resuelve otro archivo automáticamente.
- Metacampo EXISTENTE confirmado por captura: custom.size_conversion, tipo json. Solo en altas, guardar tabla mediante metafieldsSet; desconocido → no enviar valor. CSV de altas comparte JSON/etiqueta. No crear definición, no vaciar campos existentes ni renombrar productos existentes.
- Si Shopify crea el producto pero falla el metacampo, informar producto creado y reparación manual, sin indicar repetir creación. Reutilizar protecciones Reebok: SKU exacto, sin barrer ausentes, nunca tocar Martínez, sucursal obligatoria; variantes nuevas de existentes pendientes.
- Tests: reebokCalzado.test.ts, casos de UNISEX/mujer, ambigüedad, discrepancia, UK/packs, JSON, fallo parcial y precios. Archivos reales usados localmente, no incorporados al repositorio.
- Documentación Shopify consultada: https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/metafieldsSet

### Reebok indumentaria (25-sep-2026)

- Corrección: el Excel del 24 incluye CALZA (7 variantes) y TRACK TOP (4) que no estaban en el del 25. Ambas son indumentaria y deben incluirse. Probar ambos archivos completos: 24 = 63 modelos / 257 variantes / 8880 unidades, 25 = 57 / 211 / 8233.
- Wanda pidió que toda categoría TOP, incluido TRACK TOP, lleve «Top deportivo Reebok…» en el título de alta. No renombrar productos ya existentes automáticamente.

- Esta opción procesa solo indumentaria. Para zapatillas, usar el apartado Reebok — Calzado.
- Leer encabezados por nombre: SKU, Modelo color, Descripción del artículo, GRUPO, Stock x SKU, Mayorista con descuento.
- Agrupar por Modelo color quitando guiones finales, usar ese código como etiqueta. Conservar SKU completo de cada variante. Talle al final de descripción, sin conversión; no confundir 2XL con código numérico.
- Costo = Mayorista con descuento, redondeado a centavos. No aplicar nuevamente 40%/30%, no dividir packs: Wanda entregó archivos ya desglosados.
- Regla actualizada: costo columna L «Mayorista con descuento»; venta columna M «Precio Público», exacta, sin markup ni redondeo comercial. Reemplaza la propuesta anterior de 900/50%. Validar precio público positivo y coherente entre talles. Margen solo informativo: (venta - costo * 1,21) / venta; en el Excel del 24 da 61,29%. Mostrar costo, venta y margen antes del alta.
- Una lista vigente por análisis: 24 y 25 son snapshots, no sumar. Archivo del 25: 57 modelos, 211 variantes, 8233 unidades. Rechazar SKU/talles repetidos o costos/nombres contradictorios.
- Vendor Reebok. Stock se cruza por SKU completo; solo variantes incluidas en el archivo, nunca barrer ausentes ni tocar Martínez. Alta exige encontrar sucursal. Talles nuevos de productos existentes quedan para revisión: no usar el creador genérico que omite SKU.
- Parser reebokLogic.ts, tests reebokLogic.test.ts. Alta API y CSV usan buildMatrixProducts.
- Sucursal verificada en Shopify por consulta de lectura: DISTRINANDO SA (Reebok - Kappa), ID 96246300915. Vista previa antes de carga.

### Armado de pedido iD (24-sep-2026)

- 14-oct-2026, revisión de exclusiones: no usar el mensaje genérico que mezcla cancelación, cierre, pago y etiquetas. Informar únicamente causas presentes y el pago por separado en castellano. Caso real #209869: PAID y etiqueta solucionar; estaba pagada, el filtro era la etiqueta. Mostrar las exclusiones como filas rosas al inicio de la tabla general, con «Analizar por separado»: consulta actual de pendientes iD y comparación con la plantilla en un panel desplegable dentro de la tabla, sin incorporarlas al Excel principal. Diagnóstico puede leer una orden excluida por etiqueta/estado, pero conserva sucursal, preparaciones OPEN/IN_PROGRESS, remainingQuantity y validación de lectura; jamás cambia etiquetas ni compras. Diferenciar exclusión de una preparación de exclusión de toda la orden. Tests pedidoIdExclusiones.test.tsx.

- 14-oct-2026: detectar órdenes mixtas con pendientes de Converse Y Le Coq en la sucursal iD, antes de cruzar con la plantilla. Mostrar violeta, separado del amarillo de faltantes; conservar el motivo de faltante aunque la fila sea mixta. No confundir órdenes distintas ni artículos de Martínez. Clasificar por vendor, identificar productos por código como siempre. El panel muestra número de orden, marca, código, talle y cantidades; casillas por línea permiten excluir solo esa compra y recalcular demanda/Excel, sin quitar el mismo artículo de otras órdenes. Cambiar selección invalida la confirmación de descarga; cambiar archivos o analizar de nuevo reinicia la selección.
- La etiqueta «pedido id» aplica a TODA la orden y puede ocultar pendientes de la otra marca. Para iD únicamente, consultar sus pendientes solo como diagnóstico y mostrar los mixtos etiquetados aparte: siguen excluidos del Excel, con casillas deshabilitadas. La usuaria revisa lo ya comprado y corrige manualmente en Shopify si corresponde; la app no quita etiquetas ni vuelve a comprar automáticamente. «solucionar», canceladas/cerradas, estados no PAID y preparaciones fuera de OPEN/IN_PROGRESS siguen excluidos. DISTRINANDO mantiene sus filtros. Diagnóstico limitado a órdenes del CSV y líneas todavía pendientes: no reconstruye compras anteriores ni artículos ya preparados. Tests: pedidoIdMixtos.test.ts, paginación, aislamiento por sucursal, etiquetas, selección por línea y exportación.

- Corrección 14-oct-2026: la plantilla Le Coq incluye columnas numéricas distintas para calzado (`044`, `046`, `048`, `050`) y ropa (`44`, `46`, `48`, `50`). Antes de normalizar, distinguirlas por categoría usando la regla existente esCalzadoLeCoq: calzado usa la columna con cero inicial y ropa la otra cuando ambas existen. No resolver por disponibilidad ni elegir la primera: el guion de la columna correcta sigue siendo sin stock. Duplicados reales siguen pendientes; una única columna mantiene compatibilidad. Se conserva la regla calzado Shopify +1 para pedir (43→044, 45→046, 47→048, 49→050), no +1,5. Converse mantiene sus tablas y ropa/letras no se convierten.
- La referencia del artículo es siempre el código exacto de etiquetas/SKU y el talle; diferencias de nombre comercial no impiden el cruce. El nombre del proveedor solo clasifica calzado/ropa, no vincula productos. Reproducción con PlantillaPedido (9).xlsx: FLY NET PRO LFO0125241, VELOCE ACTION LFN9924029, STRIDER LFO0125230 y SOUNDBREAKER LFO0125222. Tests pedidoIdLeCoq.test.ts, incluyendo exportación a la celda original y preservación del ZIP; fixture local opcional PEDIDO_ID_LECOQ_TEMPLATE. Sin cambios a Shopify ni a los filtros de órdenes/sucursal.

- PlantillaPedido (33) usa etiquetas XML con prefijo `x:` (x:sheet, x:c, x:row, x:f, x:v). Leer y editar ambos formatos con/sin prefijo, conservar namespace al insertar cantidades y calcPr. El fallo «No se pudo ubicar la hoja original» era una búsqueda que solo aceptaba sheet sin prefijo. Cubrir lectura, cantidades previas, celdas omitidas y cachés de fórmulas; verificar preservación de imágenes/estilos con plantilla real.

- Pestaña nueva `PedidoId.tsx`, colores habituales (Wanda corrigió la transcripción: NO pidió rosado). Reposición anterior se conserva aparte.
- **Órdenes directo de Shopify, sin CSV (25-nov-2026, gax: «que tome directamente las órdenes de Shopify… busco por marca, primero Le Coq y después Converse»).** Por defecto la pantalla ya no pide el export: se sube la plantilla, se elige la marca (Le Coq / Converse; viene elegida por los códigos de la plantilla, `marcaDePlantilla`: L + 2 letras + números = Le Coq) y `ordenesPendientesId` lee la raíz `fulfillmentOrders(query: "assigned_location_id:…")` (API 2026-07, misma consulta que la carga de iD), de a 25 preparaciones con 10 artículos. Junta las órdenes con preparación OPEN/IN_PROGRESS en iD, no canceladas ni cerradas, PAID, sin «pedido id» ni «solucionar» y con algo pendiente de la marca elegida (vendor por `marcaPedidoId`); una preparación con más de 10 artículos entra igual. Es el mismo filtro que gax usaba en Pedidos para exportar. Después `leerPendientesId` relee y controla cada orden como siempre (sin cambios en el cruce, mixtos, etiquetas ni Excel). Se muestra cuántas se saltearon por «pedido id», «solucionar» o pago. Si la plantilla parece de la otra marca, no arma. «Prefiero subir un export de órdenes (.csv)» deja el camino anterior. Tests `pedidoIdShopify.test.ts`.
- CSV de órdenes identifica IDs únicos; NO usar su Location ni cantidad vendida para inferir pendientes. Leer en vivo `Order.fulfillmentOrders`, filtrar sucursal normalizada iD y usar `remainingQuantity` de cada línea. Paginar ambos niveles; errores de lectura bloquean descarga.
- Incluir solo órdenes abiertas, pagadas, no canceladas y sin etiquetas `pedido id` / `solucionar`. Preparaciones OPEN/IN_PROGRESS. Otros estados quedan avisados. No modificar Shopify, enviar al proveedor ni etiquetar automáticamente al descargar.
- Falta en la conexión de la app el permiso `read_merchant_managed_fulfillment_orders` (verificado el 24-sep). La UI debe pedir ese permiso y detenerse: no sustituir sucursal por marca ni devolver un pedido incompleto.
- PlantillaPedido .xlsx: conservar ZIP original, imágenes, UUIDs y estilos. Reemplazar todas las cantidades anteriores en la copia; completar fila Cantidad por encabezado del talle. Recalcular cachés de SUM y multiplicación y solicitar recálculo en Excel.
- Resolver código exacto por etiquetas/SKU delimitado. Múltiples coincidencias: revisar. Converse numérico: invertir la tabla confirmada de sincronización (etiqueta/maestro); sin tabla NO adivinar. Le Coq: invertir talleShopifyLeCoq respetando indumentaria y accesorios. Letras/TU sin conversión.
- Agregar demanda por código/talle antes de limitar stock. Sin stock o código ausente: pedir 0 y mostrar motivo/órdenes/cantidad faltante. Stock parcial: pedir disponible, informar diferencia. +50 se limita a 50.
- Packs Xn: sumar pares demandados y pedir ceil(pares/n) packs, sin superar disponibilidad del proveedor en packs. Mostrar excedente y faltante en pares. Una plantilla por ejecución; otra marca/plantilla queda explícita en Revisar.
- Confirmación visual antes de descargar. Descargar dos veces NO implica dos pedidos nuevos ni marca órdenes: advertir sobre duplicación si se repite el proceso.
- **Etiqueta «pedido id» al descargar (18-nov-2026, gax: «que cuando descargue el pedido de iD se les agregue la etiqueta pedido id a todas, con la fecha»).** Reemplaza lo de no etiquetar al descargar. Al tocar «Descargar plantilla y etiquetar N orden(es)» (con el tilde de revisado y una confirmación), después de bajar el Excel la app agrega con `tagsAdd` las etiquetas `pedido id` y `pedido id dd/mm/aaaa` (fecha de Argentina) a las órdenes que se piden COMPLETAS: todos sus artículos pendientes en iD quedaron en el Excel, sin destildar, con código y talle en esta plantilla y sin faltante en su renglón. Si a una orden le queda algo sin pedir (sin stock, stock insuficiente, otra marca/plantilla, talle dudoso, destildado), NO se etiqueta: la etiqueta la saca entera del próximo armado. Antes de descargar se ve qué órdenes se etiquetan y cuáles no, con el motivo. Una orden que falla no frena las demás; lo que Shopify no confirmó se avisa para hacerlo a mano. Nunca reemplaza ni borra etiquetas. Necesita el permiso **`write_orders`** en la app de Shopify (el 18-nov no lo tenía: sin él la app avisa y no escribe). `utils/etiquetaPedidoId.ts`, tests `etiquetaPedidoId.test.ts`.
- **Etiquetas separadas + número de pedido de iD (19-nov-2026, gax: «una etiqueta pedido id, otra el número de pedido y otra la fecha»).** La fecha ahora va sola como etiqueta (`19/11/2026`), no «pedido id 19/11/2026»; «pedido id» sigue igual (es la que excluye del armado). El número de pedido lo da la web de iD DESPUÉS de subir el Excel, así que no puede ir al descargar: la app guarda en el navegador (`localStorage`, `pedidoId.ultimaDescarga`) qué órdenes etiquetó en la última descarga y muestra «🏷️ Número de pedido de iD»: se escribe el número (solo dígitos, conserva los ceros: `00002616`) y, con confirmación, se agrega como etiqueta sola a esas órdenes. Si se recarga la página sigue ahí; en otra computadora no. Solo agrega (tagsAdd). `write_orders` quedó agregado el 19-nov. `NumeroPedidoId.tsx`, `numeroPedidoId` en `etiquetaPedidoId.ts`.
- Tests en `pedidoId.test.ts`; acceso solo queries. Referencia: https://shopify.dev/docs/api/admin-graphql/2026-07/queries/fulfillmentOrder

### NTF — regla confirmada por Wanda (21-sep-2026)

- Marca y sucursal de Shopify: **NTF**, nombre exacto confirmado.
- Plantilla INDY, hoja `Carga Productos`, encabezado `Código SKU` (fila 5 en el archivo original). A: código, B: nombre, E: **precio final de venta**, F: talle, G: cantidad.
- Precio de venta = E, sin redondeo comercial. Costo de lista = E / 2. Costo final Shopify = (E / 2) × 0,85, redondeado a centavos. El 15% aplica a todos los productos NTF; D e I no reemplazan esta regla.
- Ejemplo: $72.900 → lista $36.450 → costo $30.982,50; margen bruto sobre venta 57,5%, antes de gastos e impuestos.
- Título de alta: tipo de prenda + NTF + descripción. `Bemurda Jean Over Negra NTF` → `Bermuda NTF Jean Over Negra`. NTF aparece una sola vez. Se corrigen los errores iniciales `Bemurda` y `ean` de la plantilla.
- Agrupar por código A, conservar talles F sin conversión y cantidades G. SKU de variante = código-talle; etiqueta = código. Al comparar con Shopify, coincidencia de código completo o prefijo delimitado por guion, nunca prefijo numérico ambiguo.
- Códigos distintos con el mismo nombre se mantienen separados y generan aviso para revisión. La plantilla original contiene esa situación en Montana Recto y Tamarindo Brown.
- Fila sin precio, talle y cantidad: omitir con aviso. Datos parciales inválidos, talles duplicados o precios/nombres incompatibles para el mismo código: detener con error antes de cualquier escritura.
- Alta por API y CSV comparten `buildMatrixProducts`. Inventario CSV busca el talle exacto y usa NTF. No borrar ni poner en cero otros productos por estar ausentes de esta plantilla.
- Implementación: `ntfLogic.ts`; cobertura: `ntfLogic.test.ts`. Los tests usan Shopify simulado, sin escrituras en la tienda.

App web (React + Vite, deploy automático en Vercel desde `main`) con dos pestañas:

| Pestaña | Para qué sirve |
|---|---|
| **Sincronización** | Subís el archivo del proveedor → compara contra Shopify → actualiza stock, precios y crea productos nuevos. |
| **Reposición** | Elegís Converse o Le Coq y la app lee de Shopify las **ventas de 15 y 3 días** por modelo y talle, con stock de **Martínez** e **iD**. **Solo lectura.** |
| **Crear artículo** | Crea un producto nuevo a mano (fotos, talles, precio, costo, stock, peso) ya categorizado: muestra en qué colecciones automáticas entra y se tildan las manuales. |
| **Control de entregas** | Elegís el proveedor, subís la factura y las notas de pedido: controla que todo lo facturado esté pedido, sin pasarse y al mismo costo. **Solo lectura.** |

La app **lee Shopify en vivo**: no hace falta subir el CSV de productos.

**Pestañas escondidas (7-dic-2026, gax: «por el momento no la voy a usar»):** «Armado de pedido iD» no se muestra; la app abre en «Carga y control de entregas». El código está igual: para volver a mostrarla, sacarla de `PESTANAS_OCULTAS` en `src/App.tsx`. «Sincronización» también se había escondido y volvió el 24-dic-2026 (gax la necesita para Orchard y las demás marcas).

---

## 2. Cómo funciona el negocio (contexto imprescindible)

Hay **dos depósitos** en Shopify y significan cosas distintas:

- **`DEPOSITO MARTINEZ`** → depósito **propio**. Lo que Wanda tiene físicamente.
- **`ID (Converse - Le Coq Sportif)`** → stock del **proveedor**. Figura publicado
  en la tienda pero **no está en su poder**: si se vende, hay que pedírselo.

El pedido diario consiste en **traer de iD a Martínez** lo que se vende bien,
para no quedarse sin stock (tarda ~2 días). Ese pedido se carga a mano en una
web externa del proveedor — la app **no** la completa (por ahora solo muestra la lista).

### Sucursal de stock por marca

```
converse → ID (Converse - Le Coq Sportif)
lecoq    → ID (Converse - Le Coq Sportif)
orchard  → ORCHARD
bloque   → BLOQUE DISTRIBUTION
luxo     → LUXO
```

---

## 3. Reglas de negocio por marca

### Converse — Mujer 2 / curva 7 (12-sep-2026)

- Etiqueta confirmada por la usuaria: **`TABLA DE TALLE CONVERSE MUJER 2`**.
  Corresponde a la **curva 7**, con identificador interno **6** en el selector.
  La tabla Mujer anterior sigue siendo curva **8A** (identificador interno 3).
- No son equivalentes: US 8 → AR 38 en Mujer 2 y AR 39 en Mujer.
  La curva 7 ya estaba completa en `tallesConverseLecoq.json`; se usa directamente.
- El maestro asigna curva 7 a `A13016C`, `A13014C`, `A15435C`, `A14160C`.
  Antes `converseCurvas.ts` las agrupaba erróneamente con Mujer. Ahora propone Mujer 2.
- Para productos existentes **sigue mandando la etiqueta de Shopify**. Cambiar el
  código no renombra variantes existentes ni migra productos que aún tengan la
  etiqueta Mujer anterior. Esos productos deben revisarse con sus datos reales.
- Sin curva conocida, los productos nuevos con talles numéricos quedan como
  **Sin tabla identificada** (internamente -2). Se muestra el motivo y se bloquea
  la creación de los seleccionados hasta elegir tabla o destildar los pendientes.
  Si un talle no existe en la tabla elegida, también se bloquea: nunca se conserva
  el US como si fuera AR. Ropa y accesorios mantienen sus opciones sin conversión.
- El CSV de nuevos Converse usa la misma conversión, selección manual y etiqueta
  que el alta directa. El CSV de inventario usa etiqueta/maestro, y exige una
  variante del talle convertido: no elige por coincidencia del código solamente.
- Pruebas: `converseMujer2.test.ts`, incluyendo creación bloqueada sin llamadas a
  Shopify, las equivalencias de la curva 7, prioridad de etiqueta, stock y CSV.
- Al verificar tipos aparecieron dos problemas previos: `inventoryItemId` estaba
  declarado dos veces y la consulta paginada de `restockLogic.ts` necesitaba una
  anotación de tipo. Se corrigieron sin cambiar el comportamiento.

### 3.1 Converse y Le Coq ("iD") — PRECIOS

- Descuento confirmado por Wanda el 24-sep-2026: **10%**, reemplaza el 7% anterior.
  Aplica a costos de Converse y Le Coq, incluidos básicos y packs. Los precios
  de venta y sugeridos siguen calculándose sobre lista, sin descontar.

#### Packs vendidos por par (17-sep-2026)

- Wanda compra al proveedor por pack y vende por par. El precio de lista que
  informa iD corresponde al pack completo. Aplica a **Converse y Le Coq**.
- La cantidad varía: `X6`, `X 6`, `X12`, etc. Puede estar **al final o en medio**
  del nombre: caso confirmado `LAN0226035P`, `PUMAS HOME SOCKS X 6 CON ANTIDES`.
  Exigir separadores: `A123X6` o `X2C` no son cantidades de pack.
  Leer el nombre original antes de agregar el color. No buscar en SKU ni talles.
- Dividir la lista por esa cantidad **una sola vez**, después de elegir la fuente
  de precios. Aplicar el 10% de descuento y el markup sobre el valor por par.
  Redondear el costo final a centavos, sin redondear antes la división.
- Ejemplo: pack de 6 a $41.390 → lista por par $6.898,333… → costo con 10%
  $6.208,50 y precio con markup 2,27/terminación 900 de $15.900.
- La simulación muestra el pack detectado y el costo por par. La misma base
  alimenta actualización, alta y CSV. Productos sin sufijo conservan su lógica.
- Este cambio convierte **precios/costos**. No multiplica existencias ni modifica
  cantidades de reposición: esa conversión de cantidades es un trabajo separado.
- Pruebas: `packsId.test.ts` (incluye ambos proveedores, X12, color separado,
  precedencia de plantilla sobre sábana y protección frente a códigos/talles).

Todo sale de **un solo archivo**: la `PlantillaPedido.xlsx` de iD (ver 3.1-ter).
Su columna `Precio` es el **precio de lista (WHSL)**.

> 🟢 **LA SÁBANA SE SACÓ (20-ago-2026).** Antes había que subir un segundo Excel
> con `SKU | DESCRIPCION | WHSL PRICE | RETAIL PRICE`. Ya no: el WHSL viene en la
> plantilla y el RETAIL **se calcula** (ver abajo). `listaPrecios.ts` sigue en el
> repo y `processFiles()` todavía acepta una sábana como parámetro opcional, pero
> la app **ya no la pide**.

- **Costo** = `WHSL PRICE − 10%` (descuento general del proveedor) → `costoId()`
- **Precio** = `WHSL PRICE × 2.27`, redondeado a terminación **…900** → `precioId()`
  - Ese markup da ~**50% de margen** (el sugerido del proveedor da solo 39,8%).
- **EXCEPCIÓN — productos BÁSICOS**: van **SIEMPRE** al `RETAIL PRICE` (sugerido
  del proveedor), **nunca** con markup. Lista en `src/utils/conversePreciosFijos.ts`.
  Son las Chuck Taylor clásicas (Core/Hi/Ox/Leather/Platform), Chuck 70 y niño/bebé.
  **No se negocia**: son precios impuestos.
  - ⚠️ **Al básico SÍ se le actualiza el COSTO** (confirmado por Wanda, 18-ago-2026).
    Lo único que queda clavado es el **precio de venta**. Por eso, cuando el
    proveedor aumenta, el margen del básico baja: es esperado, no es un bug.
  - En el archivo real de agosto, los básicos son solo **295 de 1131 filas (26%)**.
    Si parece que "la app solo toca los básicos", casi seguro es un problema de
    orden en la lista, no de cálculo: cada Chuck Taylor trae 10-12 talles seguidos.
    Por eso `actualizacionesAplicables()` ordena **primero las que cambian el
    precio de venta** y después las de solo costo.

### 3.1-quater Variantes SIN ALTA en la sucursal (error clásico)

Shopify **no deja escribir stock** en una sucursal si la variante no está dada de
alta ahí. Devuelve:
`The specified inventory item is not stocked at the location.`

> 🔴 **DOS COSAS QUE HAY QUE SABER.**
> **1)** Al pedir `inventoryLevel(locationId:)` de una variante que no está dada
> de alta, Shopify devuelve **null**. Eso **NO significa "tiene cero"**: significa
> que ahí no existe. Si se interpreta como cero, se la manda a escribir y falla.
> **2)** `inventorySetQuantities` es **todo o nada**: si UNA variante del lote
> falla, Shopify rechaza **el lote entero**. Con lotes de 100, una sola variante
> mala tiraba abajo 99 escrituras buenas (a Wanda le dio «Escritos 490 · fallidos
> 400» = 4 lotes perdidos por un puñado de variantes).

Cómo quedó resuelto en `writeStock.ts`:

- `planStockWrite()` aparta esas variantes en **`sinActivar`** antes de escribir.
  Nunca entran al lote.
- `executeStockWrite()`: si igual un lote falla, **reintenta de a una**, así se
  pierde solo la que realmente tiene el problema y los contadores son reales.
- `activarEnSucursal()` las da de alta con `inventoryActivate` y les carga la
  cantidad. Es **un botón aparte con su propia confirmación** (decisión de Wanda,
  20-ago-2026): el botón rojo de stock **nunca** las toca.
  `inventoryActivate` está en la allowlist de `api/shopify.js`.

### Shopify no devuelve la confirmación del ajuste (18-nov-2026)
- Caso real: sincronización manual de iD «Escritos 0 · fallidos 115 · Shopify no confirmó la escritura», pero en Shopify los 115 SÍ estaban escritos (A10548C: 41→42, 42→6, 43→3). Shopify respondió a `inventorySetQuantities` sin errores y sin `inventoryAdjustmentGroup`. Lo mismo hacía fallar la sincronización automática (`/api/id-stock`).
- Ahora, si la respuesta no trae errores pero tampoco el grupo, la app RELEE el disponible (`confirmarCantidades` en `utils/confirmarStock.ts`; en el servidor `confirmWritten` de `server/id-stock.js`) y cuenta como escrito SOLO lo que quedó exactamente en la cantidad pedida; el resto sigue como «no confirmado». No se reintenta nada. Vale para la sincronización manual (`executeStockWrite`), las cargas de Martínez (`sumarStock`, queda «dudosa» si no coincide) y dejar iD como estaba (`dejarIdComoEstaba`). Respuesta sin `userErrors` o que no se pudo releer sigue sin contar como éxito. Tests en `manualStockWrite.test.ts`, `cargaFamily.test.ts` e `id-stock.test.js`.

### 3.1-ter iD — «PlantillaPedido.xlsx» (formato vigente desde agosto 2026)

Es como Wanda baja hoy los archivos de iD: **uno por marca** (uno de Converse,
otro de Le Coq). Reemplaza al viejo `Stock (N).xlsx`.
Código en `src/utils/plantillaPedido.ts`.

- Hoja `Plantilla`. Fila 0 = UUIDs (se ignora). Fila 1 = encabezado.
- Los productos vienen **de a pares de filas**: la primera dice `Disponible`
  (stock por talle), la segunda dice `Cantidad` (vacía, es donde ella escribe
  el pedido) y trae el **nombre** y el **color**.
- **Trae el precio de lista**, cosa que el formato viejo no tenía.
  Confirmado por Wanda: la columna `Precio` es **el costo SIN el 10%**, o sea el
  WHSL. Verificado contra la sábana del 04-08-26: **coincide exacto en 381 de
  386** códigos en común. En los 5 que difieren, la sábana repite el mismo valor
  (53422,4599 / retail 99900) para 5 modelos distintos → la buena es la del
  archivo. Por eso `whslDelArchivo` hace que **este precio le gane a la sábana**.
- El **precio sugerido** (que necesitan los 45 básicos) **no viene en el archivo,
  se calcula**: `redondearALaCentena(lista × 1,87)` → `sugeridoId()`.
  Regla que dio Wanda el 20-ago-2026.
  ✅ Verificado contra las **14.744** filas de la sábana del 04-08-26 que tienen
  WHSL y RETAIL: da el RETAIL exacto en el **100%** (Le Coq 3.843/3.843,
  Converse 10.901/10.901, los 45 básicos 45/45). Por eso la sábana quedó de más.

> 🔴 **DOS TRAMPAS DE ESTE FORMATO — no tocar sin leer.**
> **1)** Los talles se leen **por nombre de columna**, nunca por posición: el
> encabezado va `030,035,…,130` y **recién después** `075,085,095,100,015,020,…`.
> Leer por posición = cargar el stock en el talle equivocado.
> **2)** La conversión numérica se hace **solo si el talle es todo dígitos**
> (`/^\d+$/`). `parseInt("3XL")/10` daría `0.3`.
> **3)** Las celdas que dicen **`+50`** significan «más de 50»: el proveedor no
> publica el número exacto cuando tiene mucho. **Regla de Wanda: se cargan 50.**
> En el archivo del 20-ago son **351 celdas** (121 productos). El `+` se saca a
> propósito; no se confía en que `Number("+50")` devuelva 50 solo.
> Y `-` significa que ese talle el proveedor no lo tiene: **no entra al mapa de
> talles** (ver 3.1-quinquies para qué pasa después con esos talles).

### 3.1-quinquies El talle que ya no viene → VA A CERO (28-ago-2026)

**Corrección CTO0226102:** la protección de tablas Converse solo aplica cuando hay talles numéricos del proveedor que convertir. No exigir tabla de calzado a indumentaria con S/M/L/XL/XXL o talle único. Inicializar el barrido también para productos presentes totalmente agotados (mapa de talles vacío). Caso probado: S=50, M=50, L=49 → cero; XL=27 y XXL=13 se conservan. Wanda reconfirmó: esto aplica a todos los agotados del catálogo iD (Converse/Le Coq), **solo en iD; conservar siempre DEPOSITO MARTINEZ**. Mantener las protecciones de calzado con tabla incierta o stock positivo sin ubicar.

Regla de Wanda, dicha así:

> «Si yo en mi tienda tengo un talle 42 y vos en esta tabla lo ves con un guión,
> o en gris, o en blanco, lo que sea, lo tenés que poner en cero.»

**El problema que arregla.** El Excel de iD trae, por producto, **solo los talles
con stock**; el resto viene con `-`. Antes esos talles se salteaban y nunca se
tocaban: si iD se quedaba sin el 42 de un modelo, en Shopify **ese 42 seguía
disponible para la venta para siempre**. No es que se cargaba mal — es que no se
cargaba nunca.

**Qué dice el archivo, verificado.** En la `PlantillaPedido_6.xlsx` (28-ago-2026),
de 12.342 celdas de talle: **10.833 con guión, 1.167 con número, 342 con `+50`,
CERO celdas vacías y CERO ceros literales.** iD nunca escribe un 0. Además el
guión siempre viene en celda **gris** (`D3D3D3` en la fila `Cantidad`), que es
como el proveedor marca «este modelo no viene en ese talle». No hace falta leer
el color: la regla es la misma para todos los casos.

**Cómo quedó** (`planStockWrite()` en `writeStock.ts`): por cada producto que sí
está en el Excel, toda variante que en la sucursal de iD **tenga stock > 0** y que
el archivo **no cubra con un número** se agrega a `changes` con `desired: 0` y
`motivo: 'El proveedor ya no tiene este talle'`. Sale en la lista roja
**«A poner en 0»** de la pantalla y solo se escribe si Wanda confirma.

> 🔴 **DOS SALVAGUARDAS QUE NO SE TOCAN.**
> **1)** El barrido corre **solo en Converse y Le Coq**, donde el Excel es el
> catálogo COMPLETO del proveedor. Las otras marcas mandan listas **parciales**
> («cargá esto»): barrer ahí borraría stock real. Es la misma condición que ya
> usa `enPeligro` en `syncLogic.ts`.
> **2)** Un producto **queda afuera del barrido** si pasó cualquiera de estas
> tres cosas: hubo un talle que no se supo **convertir**; hubo un talle del
> proveedor que **no se pudo ubicar** en Shopify; o la **tabla de talle está
> adivinada** (sin etiqueta y sin código en el maestro). Mientras haya stock del
> proveedor sin ubicar no se apaga nada de ese producto. Caso real que lo obligó
> (28-ago-2026): `A10547C` tenía 103 unidades sin ubicar y el barrido iba a poner
> en 0 el talle 41, que tenía **116 unidades**. Esos casos siguen apareciendo en
> «No ubicados» para revisión manual.
>
> 🛡 Tests: `src/utils/__tests__/talleACero.test.ts`. Si un cambio los hace
> fallar, el cambio está mal.

**Distinto de «el proveedor ya no lista el producto»** (`enPeligro`), que apaga el
producto **entero** cuando su código no aparece en el Excel. Este barrido es el
caso de al lado: el producto sigue, el talle no.

### 2.1 REPOSICIÓN — desde el export de ventas (07-sep-2026) — REEMPLAZADA el 25-oct-2026, ver «Reposición por ventas»

Wanda baja de Shopify **Órdenes → Exportar**, sube ese CSV, y la app arma el
pedido con **el talle ya convertido al del proveedor**.
Código en `src/utils/ventasCsv.ts` + `src/Reposicion.tsx`.

- **Muestra TODO LO VENDIDO, tal cual** (decisión de Wanda). **No** descuenta el
  stock de Martínez ni el pedido en camino.
- Reemplazó a la versión que leía Shopify en vivo y cruzaba Martínez / iD /
  órdenes. Esa quedó en el historial de git (commit anterior a este cambio),
  junto con `reposicionLogic.ts`, que **se sigue usando** solo por su
  `extraerCodigo()`.
- El talle sale del final del `Lineitem name` (`"... Negro - 41"` → `41`), y se
  parte por el **último** `" - "`, porque hay nombres con guiones adentro.
- Las órdenes canceladas se saltean. Las marcas que no son Converse ni Le Coq
  (Vans, DC, gotcha…) se ignoran: no se le piden a iD.

> 🔴 **POR QUÉ IGUAL SE LEE SHOPIFY, aunque el CSV traiga las ventas.**
> El talle AR se convierte según la **curva del modelo**, y la curva depende del
> **código**. El export de ventas casi nunca lo trae: medido sobre el archivo
> real del 07-sep, de **143 líneas de calzado solo 70 (49%)** tenían el código
> en el SKU. Las otras 73 traían el **código de barras** (`888754866635`) o el
> SKU vacío. Por eso se buscan los productos por título y el código sale de las
> **etiquetas** (`extraerCodigo`). Si alguien "optimiza" sacando esa consulta,
> la mitad del pedido queda sin convertir.
>
> 🔴 **EL MISMO TALLE AR NO DA SIEMPRE EL MISMO US.**
> `AR 38` de la **A09429C** es `US 5.5`; `AR 38` de la **A16122C** es `US 6.5`.
> Cuando no se sabe la curva, la fila va a **«A revisar»** y **NO se adivina**:
> inventarla es hacerle pedir el par equivocado.
>
> 🛡 Tests en `src/utils/__tests__/ventasCsv.test.ts` (incluido ese caso exacto).

### Alertas de Martínez (16-sep-2026) — QUITADAS el 25-oct-2026, ver «Reposición por ventas»

- Reposición suma un apartado independiente para Converse y Le Coq: variantes
  con disponible en Martínez <= 3 y disponible en iD > 0. Incluye cero y negativos.
- Wanda elige la cantidad: no calcular sugeridos ni alterar el pedido del CSV.
- Consulta al terminar de armar las órdenes o con botón propio, sin necesitar CSV.
- Cruce por la misma variante de Shopify en ambas sucursales. Nivel null no es
  cero: excluir variantes sin alta en cualquiera de las dos ubicaciones.
- Paginar todas las variantes y sucursales. Mostrar errores, nunca resultados parciales.
- Conservar alertas sin conversión, indicando revisión; respetar etiquetas de talle.
- Mostrar el estado de borradores/archivados. Exportar las alertas filtradas por separado.
- Implementación: `alertasMartinez.ts` y `AlertasMartinez.tsx`. Solo lectura.
- Los talles de cada modelo/código van siempre juntos, ordenados por talle iD,
  tanto en pantalla como en CSV. Separación visual entre modelos. El menor stock
  prioriza el modelo completo, nunca separa sus talles (pedido del 16-sep-2026).

### 2.3 CREAR ARTÍCULO (7-dic-2026, reemplaza a «Recuperar»)

Pedido de gax: «Armemos esta parte de recuperar, cambiémoslo por crear artículo… que el producto esté como ya
categorizado… así puedo sacarle los accesos al stock al equipo y que solamente se pueda arreglar por app». La pestaña
«♻️ Recuperar» (recrear productos borrados desde el texto de una transferencia vieja, con el mismo SKU) se quitó:
`Recuperar.tsx`, `recrearProductos.ts` y `recrear.test.ts` vuelven desde el historial de git si se piden.

Pestaña «🆕 Crear artículo»: `src/CrearArticulo.tsx`, lógica `src/utils/crearArticulo.ts`, tests
`crearArticulo.test.ts` y `crearArticuloPantalla.test.tsx`.

- **Datos:** tipo (lista `TIPOS`: calzado, ropa y accesorios; cada uno con su tipo de Shopify, grupo de talles y peso
  sugerido), marca (con las que ya existen), modelo, para quién (Hombre / Mujer / Niño / Niña / Unisex), color,
  código (SKU y etiqueta), talles con su cantidad, precio, costo con centavos, peso, sucursal (por defecto DEPOSITO
  MARTINEZ) y foto obligatoria. Accesorios (gorra, mochila, medias…) = talle único, sin variantes («Default Title»).
- **Nombre:** «Tipo Marca Modelo [Mujer|Niño|Niña] Color» (`armarTitulo`; Hombre y Unisex no llevan palabra), editable.
  🔴 **El título arma las colecciones.** Medido el 7-dic-2026: 1.332 colecciones, 1.239 automáticas y 93 manuales; casi
  todas las automáticas miran palabras del TÍTULO («Zapatillas», «Buzo», «Mujer», «Niño», la marca…), algunas una
  etiqueta o el vendor. Las de hombre son las que NO dicen Mujer/Niño/Girl/Boys.
- **SKU** `CÓDIGO-TALLE` (talle único: el código). Etiquetas: código, tipo, marca, las que se agreguen y
  «PENDIENTE DE FOTOS» al final.
- **Colecciones:** la app lee todas con sus reglas (`collections … ruleSet`, API 2024-04, solo lectura) y muestra en
  cuáles automáticas entra (`entraEnColeccion`: título, tipo, vendor, etiqueta, precio, stock, talle; mayúsculas no
  importan). Lo que no puede revisar (categoría, metacampos, peso) va como «no se sabe». Sugiere etiquetas que lo
  suman a otra automática del mismo tipo/marca (nunca de promociones: sale, hot, black, cyber, años). Las manuales se
  tildan: vienen tildadas solas las que son «Tipo» o «Tipo Para» (Buzos Hombre, Medias, Accesorios Mujer); el resto se
  elige en «Ver todas las manuales». Se agregan al crear con `productSet` (campo `collections`).
- **Crear:** con el tilde de revisado y una confirmación. Antes relee si ya hay un producto con esos SKU o el código
  como etiqueta (si hay, no crea nada). `productSet` ACTIVO con stock en la sucursal elegida, costo, peso y fotos;
  después se publica solo en Point of Sale (como el resto de las altas). Si Shopify no confirma, no reintenta.

### 2.2 LOS COSTOS VAN CON CENTAVOS — NUNCA REDONDEAR AL PESO

Regla de Wanda (08-sep-2026): *«siempre agregar los decimales en los costos con
descuento, ya que todo suma»*.

Un costo bonificado casi nunca da redondo: `48.074,8663 − 10% = 43.267,38`,
`43.999 − 12,5% = 38.499,13`. Redondear al peso se comía centavos en **cada
variante**, y con miles de variantes deja de ser insignificante.

> 🔴 **Y HAY UNA SEGUNDA RAZÓN, MENOS OBVIA.** Shopify **guarda el costo con
> decimales**: en el export real de Wanda figura `27561.63`. Si la app calcula
> `27562`, un costo que ya estaba **bien** parece distinto, entra en la lista de
> cambios y **se reescribe al pedo en cada sincronización**. Por eso la
> comparación de costos también se hace **en centavos**, no al peso.

- Helper único: **`redondear2()`** en `syncLogic.ts`.
- Lo usan `costoId()` (Converse/Le Coq), `calcCost()` (Bloque/Orchard),
  `costoOrng()` y el costo de Luxo y de Vart.
- ⚠️ **Los PRECIOS de venta no llevan centavos**: son redondos a propósito
  (…900 en Converse, ×2,1 exacto en ORNG). Esto es solo para los costos.

### 3.0 UNA MARCA NUEVA NO ES SOLO AGREGARLA AL SELECTOR

> 🔴 **PASÓ Y COSTÓ (31-ago-2026).** El nombre de la marca (el campo
> **Proveedor / Vendor** de Shopify) estaba escrito a mano y **duplicado en dos
> lugares**. Al sumar Vart nadie lo agregó en ninguno, y los productos de Vart
> **se crearon en la tienda sin marca**. El CSV de inventario tenía el mismo
> agujero con la sucursal.
>
> ⚠️ **TypeScript NO avisa de esto.** El proyecto no usa `strict`: a un
> `Record<marca, string>` le pueden faltar marcas y compila igual.
> Lo único que lo cuida es `src/utils/__tests__/marcaPorProducto.test.ts`.

**Checklist para agregar una marca:**

1. `SyncConfig['brand']` — sumar al union.
2. `BRAND_PRICING` — reglas de precio.
3. `VENDOR_POR_MARCA` — nombre que va al campo Proveedor de Shopify.
4. `STOCK_LOCATION` — sucursal donde se escribe el stock.
5. `VENDOR_QUERY` — cómo se la busca en Shopify (si se lee en vivo).
6. `calcWeightGrams()` — peso de envío.
7. El `<option>` en el selector de `App.tsx`.
8. **Correr `npm test`.** Si falta algo de lo de arriba, te lo dice.

### 3.1-quinquies CREAR LOS TALLES QUE FALTAN («No ubicados»)

«No ubicado» = el producto **sí** está en Shopify, pero **ese talle no existe**
como variante. Desde el 31-ago-2026 se pueden crear desde la app
(`crearTallesFaltantes()`, `productVariantsBulkCreate`), con botón aparte y
confirmación propia.

- **Precio y costo salen del archivo de iD** (elección de Wanda, 31-ago-2026):
  costo = lista − 10%, precio = sugerido ×1,87 si es básico o ×2,27 si no.
  Se calculan en `planStockWrite()` y viajan en la fila de `notFound`.
- Se agrupa **por producto**: una llamada por producto con todos sus talles.

> 🔴 **VIENEN TODOS DESTILDADOS Y ASÍ TIENE QUE QUEDAR.**
> Un «no ubicado» **no siempre** es un talle que falta: también aparece cuando la
> conversión salió mal. Tildar por defecto sería inventarle talles a la tienda
> (un 45 en una zapatilla de nena). Wanda mira la lista y tilda.
>
> 🔴 **NUNCA dejar que un producto con el TALLE CORRIDO llegue a `notFound`.**
> Si llega, este botón le crea el talle «faltante» y queda **duplicado**: el 36
> corrido *y* el 35 nuevo, con el stock repartido. Hoy es imposible porque
> `planStockWrite()` los aparta antes de buscar la variante — y hay un test que
> lo cuida (`un producto corrido NUNCA cae en "no ubicados"`).
> **Orden correcto:** enderezar → volver a simular → recién ahí crear los que falten.

### 3.1-sexies TALLES CORRIDOS — el residuo del error viejo de Le Coq

Hasta el **25-ago-2026** la app detectaba el calzado Le Coq por una lista de
palabras (`RUNNING`, `SNEAKER`, `STAR`, `COURT`), así que los modelos con nombre
de fantasía se creaban **sin restarle uno al talle** (ver 3.3). El código ya está
arreglado, pero **los productos que se crearon antes quedaron corridos en
Shopify**: el que dice 36 es en realidad un 35.

Encontrados el 29-ago-2026, todos creados el **19-ago** salvo uno de 2025:
`LFN9924016` Veloce Urban · `LFN9924018` R850 Soft · `LFN9924033` Courtnet
Classic · `LFN9924041` y `LFN9924043` Omega X Active · `LFO0125017` y
`LFO0125018` Strider · `LFO0125070` R1100.

**Cómo se detecta, sin adivinar** (`planStockWrite()`): por cada producto se
cuenta cuántos talles del archivo caen en una variante que existe **aplicando**
la conversión y cuántos **sin** aplicarla. Si gana «sin aplicarla», está corrido.
Medido sobre los 68 productos de calzado Le Coq del archivo del 29-ago:
**300 aciertos con la conversión contra 277 sin ella** — o sea que la regla
general está bien y solo se apartan los casos puntuales.

**Cómo se arregla** (`enderezarTallesCorridos()`, botón aparte con su
confirmación): renombra el talle de cada variante numérica a uno menos, con
`productVariantsBulkUpdate`. **NO mueve stock**: los pares que están en el «36»
siguen en la misma variante, que pasa a llamarse «35» — que es el talle que
realmente son. También corrige el SKU (`{código}-{talle}`).

> 🔴 **DOS COSAS.**
> **1)** Se renombra **de menor a mayor y todo el producto en UNA llamada**. Como
> todos bajan un talle, hacerlo de a uno y en desorden podría chocar con un talle
> que todavía no se renombró.
> **2)** Un producto corrido **no se barre a cero** y **no se le escribe stock**
> hasta enderezarlo: si no, se apagarían talles que en realidad tienen mercadería.
>
> ⚠️ **Esto estuvo roto y se arregló el 31-ago-2026.** El producto se agregaba a
> `conversionDudosa`, que **solo** lo sacaba del barrido a cero — pero las filas
> igual se pusheaban a `changes` y `executeStockWrite()` las escribía. La pantalla
> le prometía a Wanda que no se les escribía nada, y era falso: como los nombres
> de talle están desplazados, **cualquier** match es a la variante equivocada y el
> stock caía en el talle que no era. Ahora `planStockWrite()` corta ANTES de
> buscar la variante y manda esas filas a **`apartadosPorCorrido`**, que se
> muestra aparte en la pantalla. Van separadas de `unchangedRows` a propósito: no
> es que no tengan cambios, es que no se pueden aplicar todavía.
>
> 🛡 Tests en `src/utils/__tests__/talleACero.test.ts`.

**Orden de trabajo:** enderezar → volver a simular → recién ahí crear los talles
que falten. Al revés quedan duplicados (el 36 corrido *y* el 35 nuevo).
>
> Verificado contra `Stock 3.xlsx` (18-ago): de 243 códigos en común, 202 (83%)
> dan **exactamente el mismo juego de talles**; el resto difiere en uno o dos
> talles sueltos, que es movimiento de stock entre el 18 y el 20 de agosto.
> Chequeos puntuales: A10564C → costo 44.710 / precio 109.900, y 157197C →
> costo 54.656, los dos iguales a lo que ya venía mostrando la app.

### 3.1-septies ORNG (marca nueva — septiembre 2026)

Mochilas, bolsos y gorras. Código en `src/utils/orngLogic.ts`.

> 🔴 **TIENE DOS CONTRATOS EN EL MISMO ARCHIVO.** Es lo único raro de esta marca
> y es lo que no hay que unificar nunca:
>
> | Familia | Bonificación (baja el COSTO) | Markup (arma el PRECIO) |
> |---|---|---|
> | Mochilas y bolsos (Mochila, Matero, Lunchera) | **12,5%** | **×2,1** |
> | Indumentaria y accesorios (Caps, gorras) | **15%** | **×2,0** |
>
> 🔴 **EL MARKUP VA SOBRE EL PRECIO DE LISTA, SIN LA BONIFICACIÓN.**
> `costo = lista × (1 − bonificación)` · `precio = lista × markup`
> Son dos cuentas **independientes**, cada una parte del precio de lista.
> Se equivocó una vez (08-sep-2026): se aplicaba el markup sobre el costo ya
> bonificado y el margen daba **42,4%**. Wanda lo corrigió: *«tenés que
> multiplicar el precio final directamente con el costo sin descuento»*.
> Sobre el de lista da **~50%**, que es con el que trabaja, y coincide con cómo
> estaban armados los precios viejos de la tienda (Sunset: lista 27.999 × 2,1 =
> 58.798, y en Shopify estaba a 58.999).
> **La bonificación no se pierde: es la ganancia.** Baja el costo, no el precio.
> La familia se decide por la columna `ARTICULO`, fila por fila
> (`familiaOrng()`), porque el archivo trae las dos mezcladas. Por eso es UNA
> sola marca en el selector y no dos.
> 🛡 Tests en `src/utils/__tests__/orng.test.ts`.

- **El Matero va con MOCHILAS**: en la web de ORNG está publicado dentro de la
  categoría MOCHILAS (lo verificó Wanda). La Lunchera va igual, por ser bolso.
- **Formato**: hoja `Hoja1`, encabezado en la fila 1.
  `ARTICULO | CODIGO | COLOR | DESCRIPCION | NOMBRE | COMPOSICION | (bulto) | (unidad) | COSTO`
- **La clave del producto es `CODIGO + COLOR`**: el código se repite por color
  (la HUDSON `22050019` viene en NE, AZ y VE = 3 productos).
- ⚠️ **NO TRAE STOCK.** No hay columna de cantidad disponible — la que dice `1`
  es la unidad de venta, no lo que tiene el proveedor. De este archivo salen
  **precios y productos nuevos**, nunca stock.
- **Redondeo: terminación …999, siempre PARA ARRIBA** (`redondear999()`, pedido
  de Wanda el 08-sep-2026). `71.398 → 71.999` · `25.998 → 25.999`.
  Nunca baja el precio; si ya termina en 999 lo deja igual.
  Es como estaban armados sus precios viejos: la Sunset daba 58.798 de cuenta
  exacta y en la tienda estaba a **58.999**.
  ⚠️ `redondear999()` vive en `orngLogic.ts` y no en `syncLogic.ts` para no armar
  un import circular (syncLogic ya importa orngLogic).

> 🔴 **EL CONTRATO LO DECIDE EL VENDOR DE SHOPIFY, no el Excel.**
> Wanda separa las dos familias con **dos vendors**: `Orng Mochilas` y `Orng`
> («yo los divido por el proveedor»). Esa es SU clasificación y manda sobre la
> columna `ARTICULO`, que queda solo como respaldo para los productos que
> todavía no existen en la tienda. Si mueve un producto de un vendor al otro,
> la app la sigue sola. Por eso `VENDOR_QUERY.orng` busca **los dos**.

**Cómo matchea contra Shopify: por el CÓDIGO, que es el prefijo del SKU.**
En la tienda el SKU es `CODIGO.NOMBRE.COLOR` (`22050019.HUD.NEG`), a veces sin
el punto (`22050020HEL.AZ`). Las abreviaturas de color **no** son las del Excel
(Excel `NE`/`VE`/`GMM` ↔ Shopify `NEG`/`VER`/`GRM`), así que matchear por color
sería adivinar esas equivalencias. Se matchea por código y listo:
**verificado que los 18 códigos tienen el mismo costo en todos sus colores**,
así que no hay riesgo de mezclar precios.
Medido contra el export real del 08-sep: **44 de 45 productos matchean**.
El que falla es `Mochila Orng Harlem Arena`, que **tiene el SKU vacío** en
Shopify — si Wanda le carga el SKU, entra solo.

- ⚠️ **ORNG no tiene sucursal y no la necesita.** Está en `MARCAS_SIN_STOCK`.
  Antes el análisis moría con «No encontré la sucursal "ORNG"» y no dejaba ni
  actualizar precios; ahora, si la marca no lleva stock, usa cualquier sucursal
  solo para poder leer las variantes.
- 🟡 **PENDIENTE**: el **diccionario de colores**. El archivo trae códigos
  (`NE`, `AZ`, `GMM`, `VM/NE`…) y por ahora van tal cual al título de los
  productos nuevos. `VE` = Verde está confirmado por la web del proveedor.

Verificado contra el archivo real del 08-sep: **45 filas → 45 productos**,
21 con contrato de mochilas y 24 de accesorios, sin duplicados.
Ejemplos: HARLEM lista 43.999 → costo **38.499,13** · precio **92.999**;
gorra BAY lista 12.999 → costo **11.049,15** · precio **25.999**. Margen ~49,6%.

### 3.1-bis VART (marca nueva — agosto 2026, todavía sin cargar nada)

Marca argentina de indumentaria y calzado. Usa la **plantilla de carga de INDY**
(la misma que Luxo): hoja `Carga Productos`, encabezado en la fila 4.
Código en `src/utils/vartLogic.ts`.

- **Precio** = columna `Precio / Markup` **tal cual**. La app NO calcula el precio.
- **Costo** = columna `Costo` menos el descuento comercial → `VART_DESCUENTO`.
  🟡 **HOY VALE 0**: Wanda todavía lo está negociando con el proveedor.
  Cuando lo cierre, se cambia **en ese único lugar**.
- **Talles: tal cual, SIN conversión.** Es marca argentina. Ropa S…XXL,
  pantalón 28…40 de cintura, calzado 35…46.
- **Sucursal**: `VART_LOCATION`. 🟡 **PENDIENTE** el nombre exacto en Shopify.
  Hasta entonces la simulación de stock avisa "no encontré la sucursal" en vez
  de escribir en el lugar equivocado. **Eso es a propósito.**
- **Agrupación**: el producto es el SKU **sin el sufijo** (`VA0082-524-63` →
  `VA0082-524`). Si se agrupara por SKU completo, cada talle sería un producto
  distinto.
- **El SKU de cada variante sale del Excel, no se inventa.** En la ropa el
  sufijo es un código (63=S, 64=M, 65=L, 66=XL, 67=XXL), **no** el talle. En el
  calzado sí es el talle. Por eso guardamos `skuPorTalle`.

> 🔴 **VALIDACIONES QUE NO SE SACAN.** La primera planilla de Vart vino con
> filas desalineadas. Como en el **calzado** el SKU siempre termina en el talle,
> se puede verificar la fila contra sí misma: si `VA0091-10-35` dice talle `44`,
> la fila está corrida y **NO se carga**. Lo mismo con SKUs repetidos.
> Preferimos dejar filas afuera y avisar, antes que meter stock en el talle
> equivocado (que es exactamente lo que pasó con Converse 157197C).
> En el archivo del 19-ago: **18 filas frenadas** (13 corridas + 5 duplicadas),
> 1573 de 1639 unidades cargadas, 50 productos limpios de 53.

### 3.2 Converse — TALLES (lo más delicado del sistema)

El proveedor manda talles **US**; en Shopify están en **ARG**.

> ⚠ **Un mismo talle AR NO equivale siempre al mismo US.** Depende de la **curva**
> del modelo: AR 40 = US 8 (curva 2), US 7 (curva 8), US 9 (curva 8A).
> **Es obligatorio conocer el código del producto para convertir.**
> Si alguien lo simplifica a una tabla única, **los pedidos salen mal en silencio**.

- Motor: `src/utils/conversorTalles.ts` + `tallesConverseLecoq.json`
  (7 curvas + 659 códigos → curva). Verificado: 140/140 conversiones reversibles.
- ⚠ **Las tablas `convTable1..5` de `syncLogic.ts` se generan desde ese JSON, no
  se editan a mano.** Hasta el 28-ago-2026 eran una segunda copia cargada a mano:
  le faltaban **32 talles** (MUJER sin el US 7, NIÑO sin el US 2, BEBÉ sin el
  US 5) y la de **BEBÉ estaba corrida un talle** (decía US 6 → AR 21 cuando es
  AR 22, y así hasta el US 11), o sea que el stock de bebé entraba en el talle
  equivocado **sin avisar**. Con las oficiales, los 298 talles/unidades que la
  app no sabía convertir bajaron a **cero**.
  🛡 Test: `src/utils/__tests__/tablasTalle.test.ts`.
- **Nunca adivina**: si el código no está o el talle cae fuera de la curva,
  devuelve `ok: false` con el motivo. Esas filas **se muestran** en la UI para
  revisión manual, **nunca se descartan en silencio**.
- Los productos en Shopify llevan **dos etiquetas**: el **código** (`A15621C`) y la
  **tabla de talle** (`TABLA DE TALLE CONVERSE 1`). Al crear productos nuevos hay
  que ponerle **las dos**.

> 🔴 **CÓMO SE ELIGE LA TABLA — leer sí o sí.** Orden de prioridad
> (`converseTablaInfo()`), **cambiado el 28-ago-2026**:
> **1)** la **etiqueta** que empieza con `TABLA DE TALLE` (ninguna otra se mira);
> **2)** si no tiene etiqueta, el **maestro de curvas por código**
> (`converseCurvas.ts`); **3)** si tampoco está, Tabla 1 pero marcado como
> **adivinado** — y un producto con tabla adivinada **nunca se barre a cero**.
>
> **Regla de Wanda:** «la idea de que haya tantas formas de ver la tabla de talle
> es que la aplicación nunca adivine; si tiene etiqueta, usá la etiqueta».
>
> **Por qué se dio vuelta.** Medido contra la tienda real el 28-ago-2026: de los
> 186 códigos del archivo que están en el maestro, hay **8 donde el maestro y la
> etiqueta no coinciden**, y en los 8 **gana la etiqueta** — los talles que salen
> del maestro caen en variantes que no existen en Shopify. Total: **43 aciertos
> con el maestro contra 64 con la etiqueta, y 512 unidades perdidas**.
> Los 8: `171425C`, `A10547C`, `A11716C`, `A11717C`, `A12332C`, `A15621C`,
> `A16395C`, `A16534C`.
>
> **NUNCA buscar palabras sueltas ("mujer", "niño") en todas las etiquetas.**
> Error real de agosto 2026: los productos tienen etiquetas de marketing
> (`converse mujer`, `zapatillas para niña`, `zapatillas urbanas mujer`) que pisaban
> la etiqueta real. El código `157197C` tenía `TABLA DE TALLE CONVERSE 2` pero se le
> aplicaba la de MUJER: **142 pares de US 6 iban al talle 36.5 en vez del 39**, y así
> con todo el producto. No hay validación posterior que lo detecte.
>
> Además, el maestro **corrige** casos donde Shopify está mal cargado: hay productos
> sin etiqueta de tabla, y otros con **dos etiquetas contradictorias** (BEBE y NIÑO
> a la vez). Por eso el maestro tiene que ir primero.

### 3.3 Le Coq — TALLES

- **Calzado**: el talle de Shopify es **UNO MENOS** que el del Excel
  (Excel 040 → Shopify 39). Función: `talleShopifyLeCoq()`.
- ⚠ **Solo al calzado.** Hay otros talles numéricos que **NO** se tocan:
  pantalones (38), medias (1, 2), vestidos (039). Por eso la función necesita el
  **nombre del producto** para decidir.
- Indumentaria (S, M, L, XL, 3XL, TU): va **tal cual**, sin conversión.

> 🔴 **CÓMO SE DECIDE SI ES CALZADO — se pregunta AL REVÉS, a propósito.**
> `esCalzadoLeCoq()` **no** busca palabras de zapatilla. Busca palabras de lo que
> **NO** es zapatilla (`PANT`, `SOCKS`, `DRESS`, `TEE`, `BACKPACK`…, o sea
> `LECOQ_CATEGORIAS`). Si el nombre **no** cae en ninguna y el talle es numérico
> **≥ 30**, es calzado y se le resta 1.
>
> **Error real (agosto 2026, lo encontró Wanda).** Antes se detectaba el calzado
> por una lista de palabras: `RUNNING`, `SNEAKER`, `STAR`, `COURT`. Como el
> proveedor le pone **nombre de fantasía** a cada modelo, todo lo que no tuviera
> esas palabras se quedaba **sin convertir, en silencio**: `Strider`,
> `Carc Slides`, `Aa 75`, `Veloce Soft`. El stock del talle **45 se cargaba en el
> 45 en vez del 44** (y así todo el producto, corrido un talle), y las filas
> caían en **«Ya estaban bien»**, así que ni siquiera se veían como problema.
>
> Una lista de nombres de zapatilla **nunca va a estar completa**: cada temporada
> el proveedor saca modelos nuevos. La lista de lo que no es calzado sí se puede
> completar. **No volver a invertirlo.**
>
> Además es la **misma regla que ya usaban los títulos** (`lecoqCategoryWord()`
> con el talle): por eso estos productos salían titulados
> «Zapatillas Le Coq Sportif Strider» pero con el talle sin convertir.
>
> ➕ **Si aparece indumentaria con talle numérico y un nombre nuevo**, se agrega
> esa palabra a `LECOQ_CATEGORIAS`. **No** se toca `esCalzadoLeCoq()`.
>
> 🛡 Hay tests que lo cuidan: `src/utils/__tests__/talleLeCoq.test.ts`.
> **Si un cambio los hace fallar, el cambio está mal** — no se ajusta el test.
> Se corren con `npm test`.

### 3.4 Le Coq — TÍTULOS

- Equivalencias confirmadas por Wanda el 14-oct-2026: GLOVES → Guantes; WINDBREAKER → Campera; CREWNECK → Buzo; JOGGER → Pantalón; PUFFER VEST → Chaleco; LEGGINGS → Calzas. Aplicar en títulos y tipo de nuevas altas/CSV de Le Coq. WOMEN se reemplaza por Mujer en el título, conservando modelo y color. No extender automáticamente a otras palabras pendientes ni renombrar existentes. Estas categorías son indumentaria/accesorios: sus talles no llevan la conversión -1 de calzado; Slides/Ojotas sí la conserva.

- 14-oct-2026: SLIDE / SLIDES = **Ojotas**, confirmado por Wanda (CARC SLIDES 2026). Nuevas altas, vista previa y CSV: prefijo `Ojotas Le Coq Sportif` y tipo `Ojotas`. Sigue siendo calzado: conservar proveedor -1 en Shopify / Shopify +1 en pedido, incluso al distinguir columnas 048/48. No renombrar automáticamente productos existentes. Probado con los 7 códigos Slides de PlantillaPedido (10).xlsx; el resto de nombres sin categoría se entrega para revisión, sin adivinar categorías adicionales.

El proveedor manda los nombres en inglés/francés. En la tienda van como
**`{Categoría} Le Coq Sportif {Nombre}`**. Mapeo en `lecoqCategoryWord()`:

```
SOCKS → Medias      NECK → Cuello        POLO → Chomba
MAILLOT → Camiseta  TEE → Remera         DÉBARDEUR → Musculosa
SHORT → Short       PANT/CHINO → Pantalón  PARKA → Parka
JACKET/DOUDOUNE → Campera   SWEAT → Buzo   DRESS → Vestido
BACKPACK → Mochila  RUNNING/STAR → Zapatillas
```

### 3.5 Converse — productos nuevos

- Títulos confirmados (21-sep-2026): TEE → Remera, JACKET → Campera,
  JOGGER → Pantalón. Para indumentaria/accesorios, usar «Tipo Converse Modelo»;
  quitar la palabra inglesa traducida y evitar duplicar Converse, conservar el
  resto del modelo y la traducción habitual de colores. No cambiar calzado.
- `tituloNuevoConverse()` se comparte entre alta/CSV y la vista previa «Nombre
  en Shopify». No renombra productos existentes ni cambia stock o talles.

Al crear, cada producto se clasifica (`autoConverseTable()`):
`0` = Accesorio (sin talle) · `-1` = Indumentaria (talle tal cual) ·
`1..5` = Zapatilla (aplica tabla US→ARG). Se pre-selecciona por el maestro de
curvas y se puede cambiar a mano en pantalla.

Se crean **Activos**, publicados **solo en Point of Sale**, con el stock del
archivo. Si el archivo no trae precio, se crean en **$0**.

### 3.5-bis Crear productos nuevos: se ELIGE cuál crear

- 6-oct-2026: ordenar los productos nuevos de todas las marcas por total de unidades descendente (suma de los talles, el mismo número mostrado en cada fila). Empates conservan el orden del archivo. Lista, CSV y «Crear 1 de prueba» comparten el orden; las casillas siguen asociadas al código y no cambian al ordenar. Mantener las exclusiones por stock de Reebok/Kappa.

La caja «Crear los nuevos directo en Shopify» y la de «Configurar Tablas para
Nuevos Productos» eran **dos paneles separados**, uno arriba y otro al final de
la página. Wanda pidió tenerlos **juntos** (20-ago-2026): cada producto muestra
su código, título, talles, unidades y su tabla de talle, todo en la misma fila.

Además cada producto tiene una **casilla**: por defecto vienen todos tildados,
pero hay cosas que no quiere publicar (cordones, medias sueltas). Los códigos
tildados se pasan a `createProducts(..., soloEstos)`; si el parámetro no viene,
se crean todos (como antes).

- «Crear 1 de prueba» crea **el primero tildado**, no el primero de la lista.
- ⚠️ El botón **📥 CSV de Nuevos (Matriz)** sigue exportando **todos**, no solo
  los tildados. Si algún día molesta, hay que pasarle el mismo filtro.

### 3.6 Orchard

- Match **por NOMBRE** (no por SKU ni tags): el título de Shopify es
  `{Tipo} Orchard {Nombre}`. Se canonizan colores EN↔ES (Black↔Negro).
- Precio: usa el **PÚBLICO** del proveedor tal cual. Costo: neto **−20%**.

### 3.7 Bloque (Protec, Skate World, Zoo York…)

- Acepta **PDF** (presupuesto/factura) **y Excel**. Un solo archivo: no pide remito.
- El PDF trae todo en una línea: `SKU NOMBRE... COLOR TALLE CANT PRECIO [%DES] MONTO`.
  ⚠ **El talle puede ser numérico** (tablas de skate: 8.25, 8.125). Por eso el
  parser **no cuenta posiciones**: identifica las columnas verificando que
  `cantidad × precio = monto`. Si se rompe eso, lee mal los precios.
- Lee **todas las marcas** del proveedor (PADPRO, SKAWI, TABZY…), no solo las "SK".
- Precio = costo de lista **× 2 exacto** (⚠ **sin** terminación 9900).
  Costo = lista **−15%** (salvo que el PDF traiga un % explícito, ahí se usa ese).
- Categorías por nombre (`bloqueCategoryWord()`): PAD→Protecciones, KNEE→Rodilleras,
  WRIST→Muñequeras, HIP/CULERA→Protectores de cadera, HELMET→Casco, KEYCHAIN→Llavero.

### 3.8 Productos que el proveedor ya no lista

Si un producto está publicado **con stock del proveedor** pero **no aparece** en el
Excel que mandó, es que ya no lo tiene → se le pone el **stock en 0** (no se borra).
Aparece en rojo en el Simular con el motivo.

> ⚠ **SOLO para Converse y Le Coq.** Ahí el Excel es el catálogo **completo**.
> Las otras marcas mandan listas **parciales** ("cargá esto"), y poner en 0 lo que
> no figura borraría stock bueno.

---

## 4. Pestaña Reposición (pedido a iD)

Solo lectura. No escribe en Shopify ni carga la web externa.

- Wanda elige **desde qué fecha** contar las ventas (la del último pedido).
- Puede subir el **Excel del pedido ya hecho** (matriz: código + columnas de talle,
  los numéricos son **US × 10**: `055` = US 5.5). Se muestra como "🚚 En camino".
- La tabla agrupa **todos los talles del mismo producto juntos**, separados por una
  línea gruesa. Wanda pide mirando el producto entero de una sola vez.
- **Ventas SIN PREPARAR** (fulfillment order abierta): van **siempre** a la lista
  principal y primeras, aunque el producto no se trabaje en Martínez — son ventas
  ya hechas que hay que entregar sí o sí.
- Productos con **todas** las variantes en 0 en Martínez → sección aparte
  **"Posibles entregas"** (no los repone; los ve por si quiere empezar a trabajarlos).
- Lo que **iD no tiene** no se muestra: no se puede pedir.

> 🔴 **LA CONVERSIÓN DE TALLE DE ESTA PESTAÑA USA LA MISMA REGLA QUE LA
> SINCRONIZACIÓN: la etiqueta manda.** Arreglado el 29-ago-2026.
> `convertirConverse()` miraba **solo** el maestro de curvas e ignoraba la
> etiqueta `TABLA DE TALLE` del producto, así que las dos pestañas daban
> respuestas distintas para los 8 productos donde no coinciden (ver 3.2).
>
> **Acá el error cuesta más caro que en la sincronización**: no se escribe mal en
> Shopify, se **pide mal a iD** y llega mercadería que no va. Caso real que lo
> encontró Wanda: `A11716C` «Sport Casual Ox Blanco», etiqueta TABLA 1 pero en el
> maestro tabla 2 — la reposición pedía toda la curva corrida:
>
> | Talle AR | Pedía | Corresponde |
> |---|---|---|
> | 41 | US 7.5 | **US 8.5** |
> | 42 | US 8.5 | **US 9.5** |
> | 43 | US 9.5 | **US 10** |
> | 44 | US 10 | **US 11** |
> | 45 | US 11 | **US 11.5** |
>
> `convertir()` y `convertirConverse()` reciben las **etiquetas** del producto y
> son ellas las que eligen la curva; el maestro queda de respaldo. Si no hay ni
> etiqueta ni código en el maestro, **no adivina**: devuelve `ok: false` y la fila
> se muestra para revisión.
>
> 🛡 Tests: `src/utils/__tests__/curvaPedido.test.ts`.

---

## 5. Seguridad (no aflojar acá)

- El token de Shopify **NO** va en el código. `api/shopify.js` lo obtiene con
  **client credentials** (`SHOPIFY_CLIENT_ID` + `SHOPIFY_CLIENT_SECRET` en Vercel)
  y lo renueva cada 24 h. Hay fallback a `SHOPIFY_ADMIN_TOKEN`.
- El endpoint `/api/shopify` es **público** (la app no tiene login), así que tiene
  una **lista blanca**: deja pasar lecturas y **solo estas** escrituras:
  `inventorySetQuantities`, `productSet`, `publishablePublish`,
  `productVariantsBulkUpdate`. **No agregues mutaciones sin pensarlo.**
- `api/remito.js` (fotos con IA) se BORRÓ el 25-oct-2026: era un endpoint público que gastaba la cuenta de Anthropic.
  Desde el 11-nov-2026 la foto del remito se lee con `api/leer-remito.js`: SOLO sesión humana y mismo origen (el bot no entra), no guarda la foto ni toca Shopify. No volver a abrirlo al público.
- **Clave del depósito (13-nov-2026, pedido de gax).** La app no tiene usuarios: hay UNA clave principal (`APP_ACCESS_KEY`, Vercel) y, aparte, `APP_ACCESS_KEY_DEPOSITO` (32+ caracteres, distinta de la principal). gax eligió que la del depósito tenga los MISMOS permisos (toda la app); `identity()` devuelve `'user'` para las dos. Solo cambia la firma: la sesión del depósito se firma con SU clave, así que cambiarla o borrarla en Vercel (y volver a desplegar) deja afuera al depósito sin tocar la principal. Sin la variable, todo sigue como antes. `roleForKey()` en `server/access.js`, tests al final de `server/access.test.js`.
- Antecedente: hubo un token y un client secret hardcodeados en el repo público.
  Se rotaron. **Nunca vuelvas a poner un secreto en el código.**
- 11-nov-2026: `TRELLO_TOKEN` estaba guardado en Vercel con un salto de línea al final. Node
  rechazó el encabezado y su mensaje («Headers.append: "OAuth …" is an invalid header value»),
  que copia la clave y el token enteros, llegó a la pantalla. Desde entonces: las claves (Trello,
  base de datos, Shopify, Anthropic) se leen con `claveEnv()` (sin espacios, saltos de línea ni
  comillas a los costados), la base y Trello nunca devuelven el error crudo de `fetch`, y todo error que
  vuelve al navegador pasa por `ocultarSecretos()` / `mensajeSeguro()` (`server/secretos.js`).
  Nunca devolver `e.message` crudo de un `fetch` o un SDK que lleva claves.

---

## 6. Trampas conocidas (nos mordieron)

1. **Importar CSV con "Sobrescribir productos" BORRA lo que no venga en el archivo**
   (fotos, descripción, categoría, canales de venta). Por eso los precios se
   actualizan **por API** (`productVariantsBulkUpdate`), que toca solo lo indicado.
   El botón de CSV avisa antes de descargar.
2. **Formato del CSV de precios: FIJO.** Es el `products_export` de Shopify
   (`Handle, Title, Option1 Name, Option1 Value, Variant SKU, Variant Price, Cost per item`).
   Shopify **exige el Title**. Es igual para **todas** las marcas. No cambiarlo
   salvo que Shopify cambie el suyo.
3. **Límite de costo de las consultas GraphQL: 1000.** El costo se multiplica por
   cada nivel anidado. La consulta de órdenes trae de a **5** por eso.
4. **El navegador cachea fuerte** (la app se compila a un solo archivo). Después de
   deployar hay que refrescar con **Ctrl+Shift+R**, si no se ve la versión vieja.
5. **Un talle numérico no siempre es calzado** (ver 3.3 y 3.7).

---

## 7. Pendientes

- **Deprecación de Shopify (vence 1-ene-2027):** `ignoreCompareQuantity` se elimina
  en la API 2026-04. Hoy la app usa **2024-04** y ese campo en `writeStock.ts`.
  Hay que subir la versión de API y adaptarlo antes de esa fecha.
- Que la app **recuerde** el último pedido subido en Reposición (hoy se sube cada vez).
- Envío del resultado por **Telegram** (idea original, nunca implementado).

---

## 8. Mapa de archivos

```
api/shopify.js              Proxy a Shopify: token + lista blanca de mutaciones
src/App.tsx                 Pestañas y toda la UI de Sincronización
src/Reposicion.tsx          UI de la pestaña Reposición
src/CrearArticulo.tsx        UI de la pestaña Crear artículo (lógica en utils/crearArticulo.ts)
src/utils/
  syncLogic.ts              Núcleo: lee archivos, matchea, precios, talles, CSVs
  conversorTalles.ts        Motor de conversión de talles (NO simplificar)
  tallesConverseLecoq.json  7 curvas + 659 códigos → curva
  converseCurvas.ts         Maestro código → tabla de talle
  conversePreciosFijos.ts   Los 45 básicos que van al precio sugerido
  listaPrecios.ts           Lee la sábana (YA NO SE USA: quedó por compatibilidad)
  __tests__/                Tests de reglas que no se pueden romper (npm test)
  reposicionLogic.ts        Arma el pedido (ventas, stock, no preparados)
  pedidoPendiente.ts        Lee el Excel del pedido ya hecho ("en camino")
  writeStock.ts             Escribe stock (simular → confirmar)
  updatePrices.ts           Escribe precios y costos por API
  createProducts.ts         Crea productos nuevos
  shopify.ts / csv.ts       Utilidades compartidas
  restockLogic.ts           (viejo, ya no se usa desde la UI)
  controlRemitos.ts         Tipos de factura, Excel genérico y chequeos (lo de Shopify ya no se usa en pantalla)
  controlPedido.ts          Factura contra notas de pedido
  grupoBlanco.ts            Lector de factura PDF / nota Excel de Grupo Blanco
src/ControlEntregas.tsx     UI de la pestaña Control de entregas
```

### Alta de talles faltantes Reebok (9-oct-2026)

- Habilitar selección en «No ubicados» para Reebok cuando el producto tiene una única opción, el talle aún no existe y el Excel conserva SKU, costo y precio válidos. No reconstruir SKU con el talle AR: usar skuPorTalle; EAN en SKU/barcode para calzado, sin EAN conservar SKU del proveedor y barcode vacío.
- Agregar código de modelo y SKU proveedor a etiquetas con tagsAdd, sin reemplazar etiquetas anteriores. Si falla, no crear variantes sin identificación. Precio/costo siguen las reglas vigentes; stock solamente en la sucursal del plan.
- Releer el producto antes de confirmar el alta para evitar duplicados por reintentos. Talle existente con distinto SKU, opciones múltiples y lecturas de 100 variantes quedan pendientes con motivo visible. No habilitar Kappa/Crocs por este cambio. Mantener protección de talles corridos de iD.
- Selección y confirmación manual separadas de la escritura de stock. El despliegue no crea variantes ni modifica inventario por sí mismo.

## 9. Cómo verificar antes de deployar

```bash
npm install
npm test              # reglas de negocio que NO se pueden romper
npx tsc --noEmit      # tipos
npx vite build        # build
```

⚠ **`npm test` no es opcional.** Ahí están escritas reglas del negocio que ya se
rompieron una vez en silencio (los talles de Le Coq). Si algo falla ahí, está mal
el cambio, no el test.

Y **probá la lógica con los archivos reales** de la carpeta de la usuaria antes de
dar algo por bueno. Varios bugs (precios en $9.900, talles corridos, 3XL→2) se
encontraron así y no se habrían visto de otra forma.


### Kappa — indumentaria y calzado habilitados (30-sep-2026)

- Regla general confirmada por Wanda: excluir packs/curvas en TODO Reebok y Kappa, tanto calzado como indumentaria. No desglosar ni dividir precios/stock; avisar filas omitidas.

- Confirmación posterior del proveedor: el talle de Kappa en el Excel YA ES ARGENTINO. Calzado habilitado: conservar AR, no restar uno ni aplicar conversión EU. Selector de sistema eliminado. Tabla añade equivalencias a las nuevas altas. AR válido fuera de tabla se conserva con aviso y el modelo queda SIN IDENTIFICAR, sin JSON automático; nunca inventar equivalencias.

- Fuente: tabla de talle kappa.xlsx de Wanda. kappaUnisex.json tiene 17 talles; kappaNino.json, 19. Clave AR, campos arg/eu/cm textuales y us null (no informado). Cuatro talles compartidos coinciden. No usar tablas Reebok ni extrapolar talles ausentes.
- kappaTalles.ts exporta ambas tablas y conversión explícita EU → AR por tabla elegida; devuelve null fuera de tabla. No presume que el talle de un Excel comercial sea EU sin confirmar su sistema.
- Apartados Kappa Calzado e Indumentaria: parser kappaLogic.ts por encabezados y hoja visible exacta. Ignora hoja oculta. Agrupa Modelo Color. EAN en SKU/barcode; sin EAN conserva SKU del proveedor y avisa. Código modelo y SKU proveedor en etiquetas. No modifica SKU/barcode existentes. Stock parcial por identificador exacto, sin barrer ausentes ni tocar Martínez. Alta exige sucursal. Variantes faltantes de existentes para revisión (no usar alta genérica sin SKU).
- Tabla por KIDS/CHILD/NINO/JUNIOR → Niño, resto Unisex. SKU original conserva su talle y EAN va a SKU/barcode. El helper EU queda como utilidad de tabla, pero el flujo de importación usa siempre AR. JSON en nuevas altas/CSV usa el campo existente; no escribe al desplegar.
- Packs excluidos con aviso. Filas repetidas idénticas se toman una vez; contradicciones o EAN compartido por distintos SKU bloquean análisis. Fila 392 del archivo de calzado tiene SKU K137152LW-KA0BD-35 y Modelo Color K137152LW-K952D: excluir y avisar. Ropa sin categoría informada usa título Indumentaria Kappa + descripción sin talle; revisar nombre en vista previa.
- Pruebas con archivos reales 29-09 con talles AR: calzado 376 modelos/740 variantes, indumentaria 198/419. 87 y 14 packs omitidos. Talles fuera de tabla, duplicados y EAN ausentes aparecen en avisos.
- Reglas confirmadas: sucursal DISTRINANDO SA (Reebok - Kappa); EAN en SKU y barcode; venta Público exacto; costo Mayorista con descuento; margen (Público - Mayorista Unitario * (1 - descuento/100) * 1,21) / Público. Descuento por encabezado (R calzado / N indumentaria).  Ignorar hoja oculta KAPPA CALZADO (2) de ambas listas del 29-09.

### Colores Reebok y Kappa (30-sep-2026)
- Títulos de futuras cargas, ropa y calzado: simplificar colores con coloresComerciales.ts, preservar modelo y agrupar/validar antes de normalizar nombres. LILGLW/PROPNK/CBLACK → Lila Rosa Negro; WHITE/BLACK → Blanco Negro. Conservar colores distintos, eliminar repetidos. Reemplaza la regla anterior de solo color principal Reebok. Desconocidos se conservan y se avisan para revisión, sin adivinar por foto. Misma salida en vista previa/API/CSV; no renombrar productos existentes.

### Exclusión de nuevas altas por stock — Reebok y Kappa
- Excluir modelos con exactamente UN talle con stock positivo y un total de 1 a 3 unidades. Dos talles con stock (aunque sumen 2 o 3) se mantienen; un talle con 4+ también. Talles en cero no cuentan como disponibles. Aplica ropa/calzado de ambas marcas, a vista previa, alta API y CSV nuevos. No excluir de excelMap ni de sincronización de productos existentes; no tocar otras marcas.

### Kappa Calzado — ausentes del catálogo (13-oct-2026)
- Reemplaza la regla de stock parcial solo para Kappa Calzado: la hoja visible CALZADO del archivo cargado es la lista completa vigente. Mostrar modelos ausentes en el resumen y proponer cero para modelos/talles ausentes únicamente en DISTRINANDO, con la simulación y confirmación manual existentes. Desplegar no escribe inventario.
- Exigir vendor Kappa, identificación positiva de calzado por título/tabla y código proveedor en etiquetas o SKU. Conservar otras marcas, indumentaria y otras sucursales. Releer identificación y stock al simular.
- Registrar presencia antes de filtrar filas. Proteger modelos con packs, filas excluidas o SKU ausente/incompatible (ambos códigos). No inferir ausencia por un SKU cambiado si el AR está presente. Admitir EAN o SKU proveedor individual; no barrer identificadores desconocidos, packs ni talles no numéricos. Ignorar hojas ocultas. Archivo vacío/inválido bloquea análisis.
- Probado con Kappa Calzado 40% 006 09-10 (1).xlsx: 360 modelos. Los precios, costos, altas y el comportamiento de Kappa Indumentaria se mantienen.

### Kappa Indumentaria y Crocs — ausentes del catálogo (13-oct-2026)
- Extiende la regla de ceros a Kappa Indumentaria y Crocs Calzado. Reebok Indumentaria ya compara una lista vigente y se verificó nuevamente con el archivo 09-10. Resumen visible de modelos ausentes para todas las coberturas; stock exacto por talle en la simulación, con confirmación manual. Solo DISTRINANDO.
- KappaCobertura incluye categoría obligatoria: solo aplicar a la categoría seleccionada. La hoja INDUMENTARIA 30% debe ser visible; la hoja oculta de calzado no participa. Identificar ropa por vendor, título explícito y códigos proveedor. Talles de ropa individuales o EAN; preservar calzado, códigos desconocidos, packs y filas excluidas. No alterar precios/costos.
- Crocs registra modelos y SKU presentes antes de excluir packs, accesorios, talles sin equivalencia y costos N vacíos. Esos modelos quedan protegidos de ceros por ausencia. Identificar calzado por vendor Crocs y título explícito o etiqueta de tabla; variantes individuales requieren que el SKU US convierta al talle web real. No apagar por error un talle presente con otro SKU, talles dobles infantiles ni talles mal convertidos.
- Crocs solo lee hojas visibles y bloquea análisis sin calzado individual válido. N sigue siendo costo directo y L la base de venta, sin completar costos vacíos ni cambiar equivalencias. Nueva cobertura obligatoria para barrido de ausentes, incluso al simular un resultado antiguo. Revalidar identidad y stock en vivo.
- Pruebas con Kappa Indumentaria 30% 001 29-09 (2).xlsx, RBK Indumentaria 001 40% 09-10 (1).xlsx y STOCKPROMOCROCS.xlsx, además de regresiones de calzado. No se editaron los archivos originales ni se escribió stock al probar/desplegar.

### Orden de talles creados (21-oct-2026)
- Pedido de Wanda/gax: al crear talles faltantes («No ubicados»), ubicarlos en su lugar (35, 36.5, 37, 38…) y no al final. Después de `productVariantsBulkCreate` exitoso se llama `productOptionsReorder` con todos los talles del producto ordenados (`ordenarTalles()` en `writeStock.ts`). Esa mutación va a la API 2026-07 (validada contra ese esquema); el resto de las escrituras sigue en 2024-04.
- Solo ordena si todos los talles son numéricos (con medios) o todos letras XS…XXL/2XL. Mezclas, TU, C6/7 u otros valores no reconocidos: no se adivina, queda el orden de Shopify. Si falla el orden, los talles quedan creados y se muestra un aviso, no un fallo. No cambia precio, SKU ni stock. Tests: `ordenTalles.test.ts`.

### Pedidos DISTRINANDO con la lista de Crocs (22-oct-2026)
- `leerExcelDistrinando` acepta también STOCKPROMOCROCS.xlsx: encabezados «Modelo-Color» (con guion), «Descripción», «UdM», «Disponible», «Tipo de Producto» y «PEDIDO». Hojas ocultas siguen afuera.
- Packs por UdM excluidos. Calzado: talle web con `talleCrocs` (la misma tabla de la sincronización), validado contra el número final de la descripción; dobles infantiles u otros sin confirmar quedan sin talle y solo se asocian por SKU exacto. Accesorios (Jibbitz) traen SKU = Modelo-Color y se asocian solo por SKU exacto.
- Archivo real del 22-oct: 809 filas → 722 artículos (393 calzado con talle, 102 calzado sin talle validado, 227 accesorios), 87 packs. Tests `pedidoDistrinandoCrocs.test.ts` (prueba real optativa con `CROCS_PEDIDO_TEMPLATE`).

### Control de carga: factura contra nota de pedido (23-oct-2026)
- Pedido de gax: la pestaña Control de remitos pasa a llamarse Control de carga. El depósito ya controla remito contra factura; la app controla que TODO LO FACTURADO esté pedido y al MISMO COSTO. Lo pedido y no facturado NO es error: es entrega parcial (pendiente, informativo). Después sigue el control contra Shopify de siempre.
- Se suben una o varias notas de pedido (Excel genérico por encabezados: Código/Artículo y/o Descripción, Cantidad; opcionales Talle, Color, Costo/Precio). Varias notas se SUMAN (iD arma varias notas por factura). Costo de referencia = el de la nota MÁS NUEVA (fecha editable, desempata el orden de carga), «precio de última». Costos comparados en centavos.
- Factura sin talle en un modelo (o nota sin talles) → se compara el TOTAL del modelo contra lo pedido en todos los talles. Sin precio en factura o sin costo en nota: no se marca error, se avisa.
- Base común para todas las marcas, con selector de proveedor arriba («Otro proveedor» = Excel genérico). Lógica `utils/controlPedido.ts`, tests `controlPedido.test.ts`. Solo lectura.
- Grupo Blanco (Timberland), `utils/grupoBlanco.ts`: factura PDF por CURVA (`161101500010 TB0A2QKNEAC-GREYFIELD SANDAL 1 cv 6 88.947,3684 20% 426.947,37`), unidades = cv × Un.x Cv., sin talles (se compara el modelo completo), precio de LISTA antes de la bonificación (20%); se lee solo la copia Original (el PDF repite Duplicado). Nota = Excel de temporada (TIMB.xlsx, hojas Calzados/Apparel/Accesorios VLP): CODIGO ART, PEDIDO en módulos × PARES X MOD / UNID X CURVA / PACK X, costo $MAYORISTA (= Precio de la factura). En calzado la segunda fila del par (…0020) viene sin pedido y a veces con datos de otro modelo: solo cuentan filas con PEDIDO. Clave = código TB (CODIGO ART / prefijo de la descripción de la factura). Prueba real optativa GRUPO_BLANCO_FACTURA + GRUPO_BLANCO_NOTA en `grupoBlanco.test.ts` (factura 0023-00066655: 16 renglones, 30 cv, 176 u.; TB0A2PDQAMX Timberland Authentic facturado sin estar en la nota).

### Reposición por ventas (25-oct-2026)
- Pedido de gax: la pestaña «Reposición anterior» se reemplazó entera (export de órdenes CSV + alertas de Martínez quedaron en el historial de git). Ahora se llama «Reposición»: se elige la marca de iD (Converse o Le Coq, nunca la tienda entera) y la app lee las órdenes de Shopify de los últimos 15 días (ventana móvil) y marca las de los últimos 3.
- Ventas = `currentQuantity` de cada línea (descuenta devoluciones y quitadas); canceladas y de prueba no cuentan. La marca se decide por el vendor de la línea. Modelo = producto de Shopify; se muestran TODOS sus talles con vendidos 15/3 días, stock Martínez y stock iD. Nivel null = sin alta en la sucursal, se muestra «—», no cero.
- Filtros en pantalla: mínimo de vendidos en 15 días (por defecto 6), solo zapatillas (por defecto sí; por tipo/título/etiqueta TABLA DE TALLE, nunca solo por talle numérico), solo modelos con stock en iD (por defecto sí), orden por 15 o 3 días. Talle a pedir con la misma conversión de siempre (etiqueta manda, sin tabla «a revisar»). Exporta CSV.
- Lectura: órdenes de a 25 × 30 líneas (orden con más líneas se completa aparte), stock con `productVariants(query: "product_id:A OR …")` de a 15 productos (un lote de productos con variantes anidadas pasaba el costo 1000). THROTTLED se reintenta; cualquier otro error corta sin resultados a medias. Lógica `utils/reposicionVentas.ts`, tests `reposicionVentas.test.ts`. Consultas validadas contra la tienda real el 25-oct (805 órdenes en 15 días).

- **Sin preparar + stock de iD desde el Excel (30-nov-2026, gax: «si el producto está comprometido y no está preparado, que aparezca cuántos hay pendientes por sacar» y «ya no tengo más token ID… yo subo el Excel para que la app lo tome de ahí, no de Shopify»).** Columna «Sin preparar» por talle y por modelo: la cantidad `committed` de Shopify en DEPOSITO MARTINEZ y en iD («2 Martínez · 1 iD»; se lee junto con `available` en `VARIANTS_QUERY`; validado contra la tienda real el 30-nov). El stock de iD en Shopify ya no se sincroniza: arriba de la pantalla se sube la PlantillaPedido de iD del momento (una por marca, la marca sale de los códigos; se guarda solo en la pantalla, al recargar hay que subirla otra vez) y la columna «Stock iD» (y el filtro «Solo modelos con stock en iD») sale del Excel, con la fecha del archivo en el encabezado. Cruce por código (O = 0) y el talle de iD que ya calcula Reposición (Converse US, Le Coq sin ceros, letras tal cual), con `parsePlantillaPedido` («+50» = 50, «-» = 0). Código que no está en el Excel = 0 con aviso «No está en el Excel de iD»; talle «a revisar» o producto sin código = «?», no se adivina. Sin Excel, aviso de que el stock de Shopify ya no se actualiza. El CSV exportado lleva las dos columnas de sin preparar y la fuente del stock de iD. `utils/stockIdExcel.ts`, tests `stockIdExcel.test.ts` y `reposicionVentas.test.ts`.

### Control de entregas (25-oct-2026)
- Pedido de gax: la pestaña Control de carga pasa a llamarse **Control de entregas** y queda SOLO factura contra nota de pedido, eligiendo el proveedor arriba (Grupo Blanco primero; «Otro proveedor» = Excel genérico que arma Claude desde las fotos). Se quitaron de la pantalla la lectura de fotos con IA (`api/remito.js` borrado) y el control de quién cargó en Shopify; vuelven desde el historial de git si se piden. `controlRemitos.ts` y sus tests se conservan (tipos, Excel genérico, chequeos).
- Reglas sin cambios: lo facturado tiene que estar pedido, sin pasarse y al mismo costo (centavos); lo pedido sin facturar es pendiente de entrega; varias notas se suman y manda el costo de la más nueva; factura sin talles compara el modelo completo. Cada proveedor nuevo = un lector propio (como `grupoBlanco.ts`) cuando gax mande factura y nota de ejemplo. Probado con la factura real 0023-00066655 contra TIMB.xlsx (8 ok, 1 no pedido, 3056 u. pendientes de la temporada).

### Etiqueta NO SINCRONIZAR (30-oct-2026)
- Pedido de gax: un modelo pedido completo a iD tiene que seguir vendiéndose aunque el proveedor se quede sin talles. Con la etiqueta `NO SINCRONIZAR` en Shopify (mayúsculas/espacios no importan), `planStockWrite()` aparta el producto ANTES de todo: no se le escribe stock, no se barren talles a cero, no se lo apaga como «ya no lo lista», y no entra en no ubicados/sin alta/corridos. Vale para todas las marcas; se relee en vivo al simular, así que poner o sacar la etiqueta alcanza con volver a simular. La simulación muestra los excluidos aparte. Precios y altas no cambian.
- 🔴 **Sacarle la etiqueta del CÓDIGO no sirve para excluirlo:** si el SKU empieza con el código lo sigue encontrando, y si no lo encuentra en Converse/Le Coq lo toma como ausente y propone poner en 0 TODOS sus talles de iD. Tests `noSincronizar.test.ts`.

### Automatización ID en revisión (2-nov-2026)
- Nueva fase de seguridad: el proxy exige autenticación y bloquea TODAS las mutaciones. Esto reemplaza la descripción antigua del endpoint público de la sección 5 cuando se despliegue esta revisión. Sin secreto configurado falla cerrado.
- Preparado ejecutor privado en nube, con descarga de ID y simulación usando las reglas existentes. No está activo hasta configurar secretos, desplegar y probar en el ejecutor remoto. Horarios pedidos: 8, 12, 16 y 20 Argentina. Prueba actual solo Converse; no analizar Le Coq en esta prueba por pedido del usuario.
- No enviar pedidos a ID ni crear pedidos en Shopify. No escribir stock ni precios ni crear productos. La fase de aplicación futura necesita aprobación del plan exacto y validación en servidor; no restaurar el proxy de mutaciones.
- Ver automation/README.md para accesos pendientes y tratamiento seguro de secretos. Nunca publicar informes ni Excel en el repositorio público.
- En ID, el botón «Seleccionar» está en la tarjeta que rodea al título «DISPONIBLE», no en el contenedor inmediato del título. Comprobar que haya un solo título y una sola acción en esa tarjeta; ante ambigüedad, detenerse sin elegir otro canal.

### Asistente de IA (9-nov-2026, pedido de gax)
- Pestaña «🤖 Asistente» (`src/Asistente.tsx`) + `api/asistente.js` + núcleo `server/asistente.js`. Ayuda con carga de stock, costo ponderado, órdenes pendientes de iD y control remito/factura/nota de pedido. Empieza con iD (Converse y Le Coq).
- 🔴 SOLO LECTURA: sus herramientas son queries a Shopify (pasan por `inspectReadQuery`) y cálculos puros. No agregarle mutaciones: las escrituras siguen por los botones con confirmación humana. Solo sesión humana + mismo origen; el token del bot NO entra.
- Conocimiento por marca en `server/conocimiento/` (general, proveedor iD, converse, lecoq). Marca nueva = archivo nuevo + una línea en `MARCAS_ASISTENTE`; `server/asistente.test.js` controla que esté completa. Si cambia una regla de este archivo que afecta a esas marcas, actualizarla también ahí.
- Las cuentas NO las hace el modelo: `compararDocumentos()` (código+talle, cantidades, costos en centavos, total impreso) y `costoPonderado()` (solo stock de Martínez; costo actual cero/desconocido no se inventa) en `server/asistente-calculos.js`.
- Necesita `ANTHROPIC_API_KEY` en Vercel (se paga por uso). Modelo por defecto `claude-sonnet-5-5` (gax eligió el más barato, ~US$0,05–0,10 por consulta), se cambia con `ANTHROPIC_MODEL` (ej. `claude-opus-5-5`, más potente y ~el doble de caro) y `ANTHROPIC_EFFORT`. Los adjuntos viajan en cada pregunta (límite ~4 MB por pedido de Vercel); Excel/CSV se pasan a texto en el navegador y las fotos se achican a 1600 px.
- No existe «iniciar sesión con Claude» (OAuth de la suscripción) para una app propia: la vía es la clave de API.

### Pestaña «Carga y control de entregas» (10-nov-2026, pedido de gax)
- El Asistente de IA ya no tiene pestaña propia: va arriba, dentro de «🧾 Carga y control de entregas» (antes «Control de entregas»), y debajo sigue el control factura contra nota de pedido sin cambios. **Cambiado el 11-nov-2026:** gax dijo que dos apartados confundían; ahora la pestaña es un solo «🧾 Control de entregas» y el asistente queda plegado abajo («¿Otra consulta?»), sin los atajos de remito/factura.
- Se quitó la pestaña «Pedidos DISTRINANDO» (`PedidoDistrinando.tsx` borrado, vuelve desde el historial de git). La lógica `utils/pedidoDistrinando.ts`, `excelPedidoDistrinando.ts` y sus tests se conservan.
- 10-nov-2026: gax pidió sacar de la pantalla el control factura contra nota de Grupo Blanco (Timberland). `ControlEntregas.tsx`, `controlPedido.ts`, `grupoBlanco.ts` y sus tests se conservan; ahí va a ir el control nuevo de facturas de iD contra pedidos (`controlFacturas.ts`, `lectoresFacturas.ts`).

### Control de facturas contra pedidos (10-nov-2026, pedido de gax)
- Dentro de «Carga y control de entregas», debajo del asistente: `src/ControlFacturas.tsx`. Sin IA y sin costo. Motor `utils/controlFacturas.ts`, lectores `utils/lectoresFacturas.ts`. Proveedores: iD (Converse/Le Coq) y Distrinando (Reebok/Kappa/Crocs).
- Se GUARDA en la base de Vercel (Upstash Redis, «upstash-kv-emerald-bell», plan Free), claves `KV_REST_API_URL`/`KV_REST_API_TOKEN` cargadas por Vercel, nunca en el código. `api/control-facturas.js` + `server/control-facturas.js` + `server/kv.js`: solo sesión humana y mismo origen (el bot no entra), valida todo, no toca Shopify. Claves `cf:{proveedor}:pedidos|facturas|asignaciones|recepciones` y `cf:config`.
- Reglas: clave = código SIN talle (modelo + color); otro color = otro artículo, nunca se sustituye. Fecha de pedido: iD, la de la fila 1 del Excel desde el 11-nov; Distrinando, la pone el usuario. Asignación a notas: ver «Notas exactas» abajo (antes era FIFO, el más viejo primero), asignación manual opcional. Alertas: NO PEDIDO (crítica, neto y con impuestos; «¿falta cargar un pedido?» si el código no está en ningún pedido), DOBLE COBRO (crítica, con la factura que ya adelantó), PRECIO/bonificación contra la lista DEL PEDIDO (en ambos sentidos), CUENTAS (renglón, subtotal, IVA 21%, perc. 5% CABA y 6% Bs.As., tolerancia $0,50), ADELANTO (observación). Semáforo ✅ ok · ⚠️ observaciones · ❌ reclamar.
- Talles: la factura no los trae. Código del pedido facturado completo → talles deducidos; parcial → «a confirmar por depósito». Checklist del depósito (celular) guarda lo recibido por talle y lo recibido no facturado (otro color).
- Lectores: pedido Distrinando (SKU/Modelo color/UDM/Mayorista/Descuento/Pedido; packs ×12 a pares) y factura PDF Distrinando (0039-…). Pedido iD por encabezado «Código», talles en columnas por nombre, «Precio unit.», «Bonif. %», N° de pedido en la fila 1, fila TOTAL ignorada (probado con el pedido real 00002595: 25 renglones, 61 u.). Factura PDF iD (`leerFacturaId`): código · descripción · cantidad · precio de LISTA · «10%» · importe; subtotal = primer «$ monto» sin etiqueta, luego I.V.A, Perc. CABA, Perc. BS.AS., total = último; vencimiento = fecha + «30 DIAS»; «Comprobante Ref» va como remito. El PDF corta a veces el importe a 1 decimal (1.267.363,5): se usa la cuenta exacta si coincide. Probado con la real 0011-00139937 (12 renglones, 247 u., cuentas OK). Trello (10-nov): en Pedidos, «Importar pedidos desde Trello» lista las tarjetas abiertas del tablero COMPRAS Y ENTREGAS (`TRELLO_BOARD`, por defecto RzHl0YNS) con Excel adjunto y las importa con el mismo lector; id del pedido `T-{adjunto}` (reimportar reemplaza), origen `trello:{tarjeta}`, fecha propuesta = inicio o creación de la tarjeta, editable. `api/trello.js` + `server/trello.js`: SOLO LECTURA (token generado con scope=read), claves `TRELLO_KEY`/`TRELLO_TOKEN` en Vercel por encabezado Authorization (nunca en la URL), solo sesión humana, verifica que la tarjeta sea del tablero, solo .xlsx/.xls subidos. 11-nov: los Excel de iD traen fotos de los productos y pesan más de 3 MB; el servidor baja hasta 25 MB y devuelve una copia SOLO con los valores de la primera hoja visible (`sinFotos`), porque Vercel no deja responder más de 4,5 MB. Antes los rechazaba y no se cargaba ninguna nota. Los Excel descartados guardan la versión del lector (`LECTOR_TRELLO`): al subirla se revisan de nuevo solos; los borrados a mano nunca vuelven. 11-nov-2026 (factura 0011-00139953, «no la encontré en Trello» con 0 notas cargadas; la nota real de iD pesa 50 KB, así que el peso no era la causa): «🗂️ Buscar en Trello» desde una entrega revisa de nuevo TODOS los Excel (menos los ya anotados como de otro proveedor) y muestra en la entrega, tarjeta por tarjeta, qué pasó: nota cargada, cuántos artículos de esa factura tiene, no se pudo bajar (con el motivo que dio Trello), no es nota, borrada a mano. Una nota borrada a mano que tiene artículos de la factura NO vuelve sola: se ofrece «↩️ Volver a cargar» (`guardarPedido` con `recargar: true`, que borra la marca en el mismo paso; sin ese permiso el servidor rechaza guardar una nota T- marcada «borrado a mano»). Al borrar se guarda el N° y la huella de las líneas (`huellaPedido`), así una copia de la misma nota en otra tarjeta tampoco vuelve sola; las borradas antes de este cambio se leen una vez para aprender su huella. «Volver a cargar» revisa antes, con datos frescos, que la nota no esté ya cargada (mismo N° o mismas líneas). La búsqueda usa siempre los datos frescos de la base, no los de la pantalla. El informe separa «no la pude leer» (y adjuntos que no son Excel) de «leída, sin artículos de esta factura». «Controlar» hace lo mismo solo si ninguna nota tiene artículos de la factura. Un Excel que falla ya no corta la búsqueda de los demás. El servidor sigue las redirecciones de la descarga a mano y manda las claves SOLO a trello.com / api.trello.com (el servidor del archivo trae su propia firma y rechaza otra), reintenta si Trello limita (429; sin Retry-After espera 2, 4 y 8 s) y devuelve el motivo del error. `LECTOR_TRELLO` = 3. Una copia anotada como «repite el pedido X» cuyo X ya no está en Pedidos cuenta como nota borrada (no vuelve sola; se ofrece «Volver a cargar»); las notas subidas a mano y borradas también se anotan, como `P:{id}` en `cf:{proveedor}:trello`, con su N° y huella. Si no se puede bajar (error pasajero) una nota borrada o una copia anotada, esa búsqueda no carga ninguna nota nueva: podría ser la misma. Mientras la app trabaja no se puede cambiar de proveedor, y una búsqueda que termina después de cambiarlo no toca la pantalla ni guarda en el otro proveedor. Un pedido repetido (mismo N° de proveedor o mismas líneas) no se carga dos veces: duplicaría el saldo y taparía lo facturado sin pedir.
- 10-nov-2026, gax: «subo la factura y la app busca sola qué tarjetas de Trello son». Al subir una factura (o con «Buscar pedidos nuevos en Trello») la app lista las tarjetas abiertas, baja SOLO los Excel que todavía no revisó, carga los que son pedidos del proveedor elegido (fecha = inicio o creación de la tarjeta, editable) y anota el resto en `cf:{proveedor}:trello` (otro proveedor, no es pedido, repetido) para no volver a bajarlos. Un pedido de Trello borrado a mano queda anotado y no vuelve solo. Falla de red no se anota: se reintenta. La tarjeta de cada factura muestra «Corresponde a las tarjetas…» con enlace (`shortUrl`), a partir de los pedidos que cubrió el motor. Si Trello falla, se controla igual con los pedidos ya cargados y se avisa. Ojo: tarjetas abiertas de pedidos ya recibidos antes de usar la app entran como pendientes; con las notas exactas ya no se quedan con las facturas nuevas, pero conviene borrarlas una vez de Pedidos. Remito contra factura: pendiente de un ejemplo de remito.
- Tests `controlFacturas.test.ts`, `server/control-facturas.test.js`, `server/trello.test.js`; prueba real optativa `controlFacturas.real.test.ts`.
- **Nota de Distrinando con «Mayorista Unitario» (12-dic-2026, gax: «aparece como sin pedir pero está la tarjeta», factura con remito 0085-00207051).** La lista nueva de Distrinando («Stock Reebok 04-12 - PEDIDO», hojas CALZADO e INDUMENTARIA) no trae la columna «Mayorista» sino «Mayorista unit. + PP» y «Mayorista Unitario». El lector la descartaba como «no es un pedido» y la factura salía toda «sin pedir». Ahora `leerPedidoExcel` usa «Mayorista Unitario» (nunca «+ PP», como Reebok Inmediato); las listas viejas siguen con «Mayorista». `LECTOR_TRELLO` = 7 para que los Excel ya descartados se lean otra vez solos. Probado con el archivo real (hoja CALZADO: 57 renglones, 298 pares, sin avisos; no va al repositorio). Ojo: la app lee solo la PRIMERA hoja visible de la nota, así que la hoja INDUMENTARIA (13 u.) no entra. Test en `controlFacturas.test.ts`.
- **«VISUAL STOCK» de iD como nota de pedido (18-dic-2026, gax: «va a entrar esto… que la app después lea estos Excel»).** iD mandó propuestas de stock para ELEVE en otro formato (una hoja por archivo: «LE COQ - VISUAL STOCK FTW», «CONVERSE - VISUAL STOCK FTW / APP / ACC»; encabezado SKU | DESCRIPCION | … | TOTAL | TOTAL DISPONIBLE | D.040… | TOTAL RESERVADO | COMENTARIOS | $WLS o PRECIO WSL | $RP / RETAIL | ELEVE). `leerVisualStockId` (`lectoresFacturas.ts`, lo elige `leerPedidoAuto` por «SKU» + «TOTAL DISPONIBLE» + columnas «D.…»): lo pedido son las columnas de talle «D.xxx» sin la «D.» (040, 065, S, TU…); «TOTAL DISPONIBLE» es el stock de iD y no cuenta. Las columnas OCULTAS no cuentan (`HojaMarcada.ocultas`, que `leerHoja` saca de `!cols` cuando lee con estilos): en accesorios los talles ocultos traen el stock y lo pedido es «TOTAL» (talle TU); si no se sabe qué está oculto, se reconoce por «TOTAL DISPONIBLE» vacío en todas las filas. Precio de lista = $WLS; bonificación = 1 − ELEVE / $WLS por artículo (25% calzado, 30% ropa y accesorios). Sin N° de pedido ni fecha en el archivo: la fecha es la de la tarjeta. `LECTOR_TRELLO` = 8 para releer los ya descartados. Probado con los 4 archivos reales (Le Coq FTW 234 pares, Converse FTW 633, APP 86 u., ACC 109 u.; no van al repositorio). Test en `controlFacturas.test.ts`.
- **Facturado y remitido pero no llegó + columna «Cargado» (14-dic-2026, gax: «de esta entrega no me llegó el producto… el mail no debería ser así porque no llegaron los artículos» y «acá para mí debería decir cargado», factura Distrinando 0039-00283913).** Lo que el depósito sacó con «Sacar de la carga (no llegó)» y no está cargado (`codigosNoLlego` en `cargaId.ts`) pasa por `conNoLlego` (`controlFacturas.ts`): motivo «NO LLEGÓ: código descripción: N u. facturadas que no llegaron…» con el neto, `noLlegaron` en el resultado y, si estaba OK, ⚠️ observaciones (no reclamo: la entrega se sigue cerrando sola). El «✉️ Mail a administración» ya no dice «✅ Coincide… OK» (asunto «(con diferencias)»), el mail después de la carga tampoco, y la planilla de ingreso anota «No llegó: código (N u.)». El detalle de la factura suma la columna «Cargado» después de «Remito»: unidades cargadas en verde, «no llegó» en rojo, «sin cargar» en gris, parcial/dudosa en amarillo (`cargadoDe`). Ojo: si el depósito no lo sacó de la carga, la app no sabe que no llegó. Tests en `controlFacturas.test.ts`, `avisoAdmin.test.ts` y `cargaId.test.ts`. **Para iD, Distrinando y Target, y también lo que llegó de menos (14-dic-2026, gax: «está bueno que sea para todos» y «que no se cancele completamente todo el producto, sino que cuando uno pone las cantidades ahí escriba»; el botón «Sacar de la carga» se queda).** Si en la vista previa de la carga se escribe menos de lo que dice el remito (XL ×2 → 1), al terminar la carga la marca guarda `detalle.faltan` {talles, unidades, pack} (`faltaDeItem` en `cargaFamily.ts`: lo de menos por talle; un talle por otro con el mismo total no cuenta, eso sigue en el mail de talles distintos). `conNoLlego(r, codigos, faltantesCarga(...))` suma «NO LLEGÓ: código descripción: N u. no llegaron (XL ×1): el depósito cargó menos de lo que dice el remito ($ neto)» (neto por unidad de la factura; en packs de iD, ÷ unidades del pack); la planilla dice «No llegó: código XL ×1 (1 u.)»; la columna «Cargado» dice «3 (no llegó 1)» en amarillo. El mail de recién cargado lo toma de `ResultadoCarga.faltan`. Family, Ullua, Reef y Servant todavía no: sus cantidades de la carga no se editan.
- **La diferencia de entrega va en el mail, para TODOS los proveedores (14-dic-2026, gax: «el mail me lo sigue armando como que está todo bien y no marca la diferencia de entrega» y «PARA TODOSSS… si no se carga lo mismo que dice el remito, quiere decir que entró menos mercadería… cada proveedor puede llegar a poder pasar lo mismo»; factura Distrinando 0039-00283913, BB 4000 II Mid RBK5100075016: remito 18, cargados 8).** Tres cosas:
  1. **Lo que falta entregar de la nota** (iD, Distrinando, Target): el «✉️ Mail a administración» y el mail después de la carga ya no dicen «Coincide… OK» a secas si la nota todavía tiene pendiente: «✅ Lo facturado coincide con la nota de pedido.» + «⏳ De la nota … todavía falta entregar N u. en M artículo(s):» con la lista (hasta 25), y el asunto lleva «(entrega parcial)». `lineasPendienteNota` en `controlFacturas.ts` (sale de `pendientePedidos`). La planilla de ingreso NO lo lleva (regla del 25-nov: FALTANTE es interno).
  2. **Cargas viejas que no anotaron lo que faltó** (iD, Distrinando, Target): si una carga «cargada» sumó menos de lo que dice el remito (sin las marcas «-1»), cuenta como «NO LLEGÓ» en el control, el mail, la planilla y la columna «Cargado» («8 (no llegó 10)»). `faltaContraRemito` / `remitoPorCodigo` en `cargaId.ts`, usado por `faltantesCarga(…, r, iD)` y `cargadoDe(…, remito, iD)`. Las cargas nuevas anotan `detalle.controlada: true` (el servidor la guarda, `limpiarDetalleCarga`) y para ellas manda lo anotado (`faltan`), así una venta separada o un pack no se confunde. En iD no se deduce nada de los packs (el remito cuenta packs) ni de las cargas de antes del 10-dic 18:18 UTC (separaban lo vendido en iD).
  3. **Marketplaces (Family, Ullua, Reef, Servant)**: en la vista previa de la carga cada artículo muestra «Llegó para cargar» con un casillero por talle (o uno solo, «u.», sin talles), con lo del remito/planilla; se puede escribir menos (`planCargaFamily(…, cantidades)`, `conCantidadesEscritas`, `SIN_TALLE`; los talles en 0 no se cargan; todo en 0 = bloqueado con el casillero). La firma «una sola vez» sigue siendo la del remito. Lo de menos queda en la marca (`faltan`) y el mail dice «Entró menos mercadería de la que dice el remito: …» (asunto «(con observaciones)», sin «OK»); la fila de la planilla «APP - No llegó: código XL ×1 (1 u.)» en naranja (y «FAC. -» si trae factura). Servant además cuenta lo que el remito dice de más contra los talles escritos (`cantidadRemito`). `noLlegoFamily` en `avisoAdmin.ts`; `resultadosGuardados` ahora trae `faltan`. Tests en `controlFacturas.test.ts`, `avisoAdmin.test.ts`, `cargaId.test.ts`, `cargaFamily.test.ts` y `server/control-facturas.test.js`.
- **Códigos Le Coq con «LFO» (15-dic-2026, gax: «¿por qué me da a elegir la tabla de talle de Converse?», LFO0124042 Dynasoft Engine).** `marcaCodigoId` (carga de iD) y la detección de Le Coq de `ajustarRemito` comparaban el código con la O pasada a cero (`claveCodigo`), así que LFO… no parecía Le Coq: el alta pedía tabla de Converse (y habría salido con vendor Converse) y no se separaba el talle con la cantidad pegada. Ahora aceptan L + dos letras o ceros + números. Test en `cargaId.test.ts`.
- **«Falta del pedido» no es «faltó» (15-dic-2026, gax: «faltó del pedido… no es que faltó. Diferente sería si no coincide lo remitido con lo facturado, eso es lo que habría que más detectar»).** Para iD, Distrinando y Target (la misma tabla). En el detalle de la factura, lo pedido que todavía no se facturó ya no dice «⚠️ faltan N» en amarillo: dice «⏳ falta del pedido N» en celeste, y el motivo es «FALTA DEL PEDIDO: código (pedido 9, facturado 6, quedan 3 por entregar)…» (antes «FALTANTE:»). Ya no pone la entrega en ⚠️ observaciones por sí solo (sigue en «Pendiente de entrega», en el mail como «⏳ De la nota … todavía falta entregar» y fuera de la planilla). Lo que se resalta es el remito distinto de lo facturado: la celda «Remito» va en rojo (naranja en iD/Target) con «(−N)» si trae menos, y en amarillo con «(+N)» si trae más; el estado y el motivo «REMITO:» siguen igual. `estadoRenglon` en `ControlFacturas.tsx`, `INTERNO` en `avisoAdmin.ts`, test en `controlFacturas.test.ts`.
- **Lo que falta de la nota, con todas las facturas (16-dic-2026, gax: «siento que todo eso ya entró, ya no tengo pendiente de entrega de Le Coq»; factura iD 0016-00006581, ropa del 14/12).** El mail a administración decía «De la nota N° 00002779 todavía falta entregar 634 u. en 45 artículo(s)», pero el calzado de esa nota (por ejemplo 128 Veloce Soft LFN9924022) ya se había cargado el 15/12 con otra factura. La lista de lo pendiente se calculaba solo con las facturas controladas ANTES de esa (en orden de fecha). Ahora `pendientePedidos` se recalcula al final de `analizarFacturas` con TODAS las facturas (`libreDe(g, FIN)`), y una nota cuya tarjeta salió de pendientes (`cerradaDesde`) o se archivó ya no espera nada. Si no queda nada, `pedidosCompletos` pasa a verdadero (el asunto ya no dice «entrega parcial»). Vale para iD, Distrinando y Target (los que tienen nota). Además, el número que trae la columna Color de las notas de iD («VELOCE · 1») no se muestra en esa lista (`sinColorNumero`). Test en `controlFacturas.test.ts`.
- **Dos facturas del mismo día (5-dic-2026, gax: «¿por qué da esta alerta? me parece raro», factura iD 0016-00006538 contra la 6539 del mismo 03/12).** Si una factura se pasa de la nota en un código que otra factura del MISMO día ya tomó de esa nota como adelanto, el motivo ya no dice «ya había sido facturado como adelanto»: dice «DOBLE COBRO: X también se facturó el mismo día en … y la nota no alcanza para las dos: si llegó con los dos remitos, mandaron N u. de más (o falta una nota); si llegó una sola vez, lo cobraron dos veces». Sigue siendo una diferencia (❌/🟠); solo cambia el texto. `fecha` en `facturasPrevias`, test en `controlFacturas.test.ts`.
- **Notas exactas (11-nov-2026, gax: «trajo todas, tiene que matchear exactas las que sí son»).** Cuando Trello volvió a andar se cargaron ~100 tarjetas abiertas viejas y la factura 0011-00139953 (8 artículos) quedó repartida en 11 notas, porque el motor descontaba siempre de la nota MÁS VIEJA con saldo. Ahora (`elegirNotas` en `controlFacturas.ts`), como en el método de gax («¿existe el código en el pedido? NO → buscarlo en los otros»): primero las notas tildadas a mano; después, de a una, la que mejor explica lo que falta: (1) notas de hasta la fecha de la factura antes que las posteriores (una nota nueva nunca se queda con una factura ya controlada), (2) la que cubre COMPLETOS más artículos de lo que falta (un resto de 1 unidad de una nota vieja no cuenta como el artículo), (3) más unidades, (4) más artículos aunque sea en parte, (5) más artículos de la factura con saldo, (6) más artículos al MISMO PRECIO y bonificación que la factura (dos reposiciones iguales seguidas con distinta lista), (7) la más vieja. Se sigue hasta cubrir la factura o hasta que ninguna nota tenga saldo de lo que falta: lo que sobra es FACTURADO SIN PEDIR. Un código que está en la nota principal se descuenta de ella aunque una nota más vieja también lo tenga. Las demás notas no se tocan. Pedido principal = la primera elegida. OTRA NOTA, FALTANTE, ADELANTO y DOBLE COBRO sin cambios. La lista para elegir a mano muestra arriba las notas con artículos de esta factura. El aviso de Trello con muchas notas nuevas se resume (el detalle por tarjeta está en la entrega). Tests «notas exactas» en `controlFacturas.test.ts`.
- **Solo las listas de pedidos pendientes de Trello (11-nov-2026, gax: «solo tené en cuenta esto», con capturas de «PEDIDOS PENDIENTES» y «PENDIENDE DE INDUMENTARIA/CALZADO»).** Las notas se traen solo de las tarjetas de esas listas (por defecto, las listas cuyo nombre dice «PENDIEN», sin importar mayúsculas ni tildes; se pueden elegir otras en «Notas de pedido cargadas», guardado global en `cf:config` campo `listasTrello`, acción `guardarListasTrello`). Las demás tarjetas del tablero no se bajan. Al abrir el proveedor (y en cada búsqueda) la app anota, sin bajar Excel, en qué lista está cada tarjeta con notas (`cf:{proveedor}:tarjetas`, acción `guardarTarjetas`: pendiente, visto alguna vez en pendientes, fecha en que la vio afuera, nombre de la lista). En el control, una nota cuya tarjeta no está en esas listas lleva `cerradaDesde`: no se elige sola para facturas posteriores a esa fecha (así las facturas ya controladas con ella no cambian); si nunca estuvo en pendientes (las ~100 tarjetas viejas que se bajaron juntas el 11-nov), no se elige nunca. Tildada a mano en la entrega, se usa igual. Si la tarjeta vuelve a pendientes, cuenta otra vez. No se borran notas: quedan plegadas al final de «Notas de pedido cargadas» y fuera de «Pendiente de entrega». Si ninguna lista coincide, la búsqueda se detiene con aviso (no carga todo el tablero). Si una tarjeta de pendientes trae la misma nota que ya estaba cargada desde una tarjeta de otra lista, la nota pasa a ser de la tarjeta de pendientes (no se carga dos veces; `LECTOR_TRELLO` = 4 para releerlas una vez). Ojo: una nota cargada desde una tarjeta que ya estaba fuera de pendientes la primera vez que la app la vio queda como «nunca estuvo» aunque se haya usado antes: si una factura vieja cambia, tildar la nota a mano. La fecha de salida es la de Argentina. `src/utils/listasTrello.ts`, tests `listasTrello.test.ts`, `server/control-facturas.test.js`, `server/trello.test.js`. **Tarjeta ARCHIVADA (16-nov-2026, gax: «esta tarjeta yo la archivé» — factura 0011-00140008 del 12/11 seguía tomando «CONVERSE FACTURADO» porque la app vio la tarjeta afuera recién el 16/11):** si la tarjeta de una nota ya no está abierta en el tablero (archivada o borrada), la nota no se elige sola para NINGUNA entrega abierta, aunque la factura sea anterior al día en que la app la vio afuera. Las entregas cargadas y cerradas conservan la regla de la fecha (no cambian). Tildada a mano se usa igual. Una tarjeta que solo cambió de lista sigue con la regla de la fecha. `archivada` en `Pedido` (lo pone `conEstadoTrello`), `notaDisponible(p, fecha, abierta)`, parámetro `abiertas` de `analizarFacturas` y `analizarControl` en `ControlFacturas.tsx` (dos pasadas: primero ve qué entregas están cerradas). Armado de pedido / Reposición («Por entrar») no cambian.

- **Verde = ya entró; planilla marcada para Trello (12-nov-2026, gax).** El depósito pinta en VERDE, en la planilla de la nota en Trello, lo que llegó (caso real: nota 1522, ropa en verde y zapatillas pendientes). La app lee el verde (relleno cuyo verde manda claramente: 92D050, 00B050, C6EFCE…; `esVerde` igual en `server/trello.js` y `src/utils/planillaVerde.ts`): celda de talle en verde = ese talle entró; código o Total en verde sin ningún talle en verde = la fila entera. Se guarda por línea (`entregado`, `entregadoDesde` = fecha de la copia en Trello) junto con la celda (`celda`, `celdaTotal`) y las copias de la planilla (`copias`, la más nueva al final). El servidor lee el verde del ORIGINAL (la copia liviana de un Excel grande no trae colores). Motor: lo verde de antes de la fecha de una factura que ninguna factura explica no está disponible (`consumido()` en `controlFacturas.ts`); lo pintado desde la fecha de la factura puede ser de esa factura. Una copia nueva de una nota ya cargada (la del depósito o la que devolvió la app) suma su verde y sus celdas (`fusionarPlanilla`, nunca borra verde). Las notas cargadas antes se releen una vez (`lector` 5, `LECTOR_TRELLO` = 5).
- **La app no sube las planillas a Trello** (gax eligió: «la app devuelva las planillas de Excel marcadas y mi empleado las sube»). Desde el 14-nov-2026 lo único que escribe en Trello es adjuntar la factura y las fotos del remito, y mover las tarjetas de lista solas (ver abajo); desde el 16-nov también comenta lo cargado y crea la tarjeta de las entregas de Family. En la entrega controlada (no ⏳), «📥 Descargar planilla marcada» por nota: baja la última copia de la tarjeta, pinta en verde lo que llegó en esa entrega Y en las anteriores (`marcasDeNota`; talles del remito; sin talles, solo si llegó justo lo que faltaba o queda un talle), amarillo el talle que llegó en parte, el Total si llegó la fila, y lo vuelve a pintar si ya estaba verde. Lo que llegó sin talle se avisa para pintarlo a mano. Solo cambia el estilo de esas celdas (`marcarPlanilla`): valores, fotos y demás archivos iguales. Controla el N° de la nota y que las celdas tengan cantidad. Planilla de más de 3 MB o nota subida a mano: se elige el archivo. Tests `planillaVerde.test.ts` (planillas armadas en `__tests__/planillaFalsa.ts`; la real no va al repo). Al lado del N° de cada nota se ve el nombre de la tarjeta (con enlace) y la fecha de la nota, y el Excel se descarga como «Nota N° - tarjeta - dd-mm-aaaa - entregado dd-mm.xlsx» (`nombreArchivoPlanilla` en `entregasUi.ts`; 12-nov, gax: para reconocer cada planilla).
- **¿Se cerró el pedido? (12-nov-2026, gax).** Por nota, la app dice qué hacer con la tarjeta (solo aviso; no la mueve): llegó todo (por facturas o en verde) → «✅ Pedido completo: podés darlo por finalizado»; llegó una parte → qué entró y qué falta por tipo («Solo entró la indumentaria; falta todo el calzado (8 u.)») y «Pasá la tarjeta a «PENDIENDE DE INDUMENTARIA/CALZADO»» (la lista del tablero cuyo nombre dice PENDIEN + INDUMENTARIA o CALZADO; si ya está ahí, «dejala ahí»); nada → sin aviso. Se cuenta por artículo: lo facturado para la nota o lo verde, lo que sea más. Calzado = talle numérico y nombre que no es ropa ni accesorio (`lecoqCategoryWord`); letras/TU/sin talle = indumentaria. Se ve en la entrega («Hoy: …», con todas las entregas, no solo hasta esa) y en la columna Estado de «Notas de pedido cargadas». `consejoNota` / `tipoArticulo` en `marcasPlanilla.ts`, `listaDeParciales` en `listasTrello.ts`, tests en `planillaVerde.test.ts`.
- **Marcas «-1» a mano en el remito (12-nov-2026, gax).** Desde ahora el depósito marca así (a veces con flecha «└> -1») lo que llegó y salió enseguida para órdenes ya vendidas de iD: NO se carga. Caso real: remito 0013-00125274, CTO0325003 XL 3 «-1» → cargar 2. **La foto NO las lee** (cambiado el 12-nov-2026, gax: «borremos lo del -1»: la lectura asignaba las flechas al talle o artículo equivocado, por ejemplo el -1 de la mochila al vestido): el modelo solo las anota en «dudas» y nunca descuenta. Se escriben A MANO en «✏️ Ver o corregir»: `CTO0325003 XL/3-1`, sin talles `A10520C 2-1`. Remito contra factura sigue comparando lo IMPRESO (la mercadería llegó: no es reclamo al proveedor). El checklist del depósito espera lo impreso menos lo retirado («cargar 2 (−1 órdenes)»); una marca sin talle deja el artículo para contar por total. La entrega muestra «✋ Salieron para órdenes…». Nunca más de lo que llegó. Tests «marcas «-1»» en `controlFacturas.test.ts` y `server/remito.test.js`.
- **Botón «⬆️ Cargar en Shopify» para iD (12-nov-2026, gax: «con iD no tengo botón de carga»).** En cada entrega de iD con remito: lo que llegó (remito menos las marcas «-1») se SUMA en **DEPOSITO MARTINEZ** (la sucursal de iD es stock del proveedor y la lleva la sincronización). Solo reposición: si el producto no está en Shopify se crea desde Sincronización. Talle del remito → Shopify con las reglas de siempre (Converse: etiqueta TABLA DE TALLE y si no el maestro, sin tabla se bloquea; Le Coq calzado −1; letras tal cual). Misma ejecución, vista previa, confirmación, marca «una sola vez» (`cf:id:cargas`, `{facturaId}|{código}`, misma mercadería desde otra entrega bloqueada) y registro que Family; la marca guarda el N° de factura. **Margen y costo (gax):** con el precio actual y el costo nuevo de la factura (lista − bonificación): 50% o más verde; menos, amarillo y OBLIGA a poner un precio nuevo que llegue al 50%, para TODA la curva (precios unificados por producto); talles con precios distintos también obligan a unificar. Básicos (precio impuesto): se avisa, no obliga. El costo nuevo va a los talles que llegan y a los que están en 0 (o sin alta) en Martínez; un talle que llega y YA tenía stock en Martínez lleva el **promedio ponderado** (gax lo eligió el 12-nov: stock × costo actual + lo que llega × costo nuevo, en centavos; costo actual cero/desconocido no se inventa: conserva el suyo con aviso); los que tienen stock y no llegan conservan el suyo. Stock = **Disponible** de Martínez; los **comprometidos** (vendidos sin preparar) no se tocan ni entran al promedio: ya están vendidos (gax lo confirmó el 12-nov). Un talle con 0 disponible y comprometidos lleva el costo nuevo entero; disponible negativo se tapa primero al sumar. `/api/prices` sigue protegiendo el costo con stock en Martínez: la única excepción es una variante que manda `ponderado` {stock, costoAnterior, unidades, costoNuevo}; el servidor relee en vivo stock y costo, exige que sean los mismos y que el costo pedido sea exactamente ese promedio (si no, 409 y no escribe nada). Precio y costo se escriben por `/api/prices` ANTES de sumar el stock (con stock el costo queda protegido); si falla, no se suma el stock. `utils/cargaId.ts`, vista previa compartida `src/PanelCarga.tsx`, tests `cargaId.test.ts` y `server/control-facturas.test.js`.
- **Nunca bajar un precio que ya llega al margen (3-dic-2026, gax: «mi empleado bajó precios… podés no recomendar bajar precios cuando ya están más del margen»).** Caso: 157002C 168.000 → 159.500 y A15206C 168.000 → 94.900 desde la carga. En la vista previa de la carga (iD, Distrinando, Target), si el precio actual ya llega al margen (`ok`), no aparece el casillero «Precio nuevo… (opcional)» de los básicos, el botón «usar …» no se muestra si el sugerido es MÁS BAJO que el precio actual, y un precio más bajo escrito a mano se rechaza («ya llega al margen: no se baja»). Subirlo se puede. `bajaConMargen` / `sugeridoBaja` en `cargaFamily.ts`, test en `cargaId.test.ts`.
- **Precio protegido por modelo clásico en iD (3-dic-2026, gax: «los únicos básicos que hay que proteger en la app con un cartel»).** Lista `PRECIO_PROTEGIDO_ID` en `conversePreciosFijos.ts` (19 códigos: 156991C, 156994C, 156996C, 156999C, 157000C, 157002C, 157004C, 157005C, 157196C, 157197C, 164726C, 164727C, 166582C, 166584C, 166585C, 166587C, 166694C, 166695C, 166696C). Van a la lista × 1,87; con el 10% de descuento el margen esperado es 41,76% (gax): no se los lleva al 50%. En la carga de iD su precio NUNCA baja ni se cambia a mano; si está por debajo del sugerido (lista × 1,87, `sugeridoId`) sube SOLO al sugerido en toda la curva (gax, mismo día: «si está bajo, se modifica para quedar al sugerido»; `protegido` en `AjustePrecio`, `precioAEscribir`). Se ve el cartel «🔒 Precio protegido por modelo clásico en iD»; el costo sí se actualiza (y el promedio ponderado). 164726C y 164727C se sumaron a `CONVERSE_PRECIO_SUGERIDO` para que su sugerido sea × 1,87. En la carga, solo estos son «básicos»: los otros de `CONVERSE_PRECIO_SUGERIDO` (ej. 156993C, A15206C) siguen la regla del 50% como cualquier modelo. Sincronización: a un protegido solo se le propone subir al sugerido si está por debajo; nunca bajarlo (sí cambia el costo); el cálculo del sugerido para altas no cambió. Tests en `cargaId.test.ts`.
- **Vendido en iD: separar antes de cargar (12-nov-2026, gax: «que aparezca un cartel vendido, separar, antes de cargar, y lo descontás de la carga»).** Al armar la carga de iD la app lee (solo lectura) las ventas pendientes en la sucursal **ID (Converse - Le Coq Sportif)**: consulta raíz `fulfillmentOrders(query: "assigned_location_id:…")`, que el proxy manda a la API 2026-07 (`VERSION_NUEVA` en `server/read-policy.js`; el bot no puede usarla). Cuentan las preparaciones OPEN/IN_PROGRESS de órdenes no canceladas, pagadas (PAID, PARTIALLY_PAID, PARTIALLY_REFUNDED) y sin etiqueta `solucionar`, con `remainingQuantity` de la MISMA variante que llega; las otras se avisan para revisar a mano y no se descuentan. Se reparte por orden, la más vieja primero. Lo que llegó y ya está vendido en iD aparece en violeta «🏷️ Vendido en iD: separá N u. antes de cargar — talle ×n (#orden)» y NO se suma a Martínez; las marcas «-1» del remito cuentan como ya separadas (no se descuenta dos veces). Botón «Ya lo separé antes: cargarlo igual» por producto (por ejemplo, si se separó en una entrega anterior) vuelve a armar el plan sin descontar. **Sacado de la pantalla el 20-nov-2026 (gax: «si sale desde Martínez, se pasa a Martínez, o si lo separan no se tiene que sumar al stock porque ya se saca de iD»):** se confundía con «cargar» y dejaba la orden esperando en iD con el par sumado en Martínez (primera carga del empleado: #211920 y #212200). Quedan dos opciones: separar (por defecto, no se suma y sale desde iD) o «Cargar y pasar la venta a Martínez». Lo ya retirado antes se marca «-1» en el remito. El modo `igual` sigue en `cargaId.ts` sin botón. Los dos botones se ven siempre (gax, 20-nov): «Separar: sale desde iD (no se suma)» en amarillo y «Cargar y pasar la venta a Martínez» en verde; el elegido va relleno con ✓. Si todo lo que llegó está vendido, no se suma stock pero el precio y el costo de la factura se actualizan igual, con las mismas reglas de margen (gax, 12-nov: «es importante actualizarlo igual»); solo queda bloqueado si no hay precio ni costo para cambiar. Si no se pueden leer las ventas pendientes, aviso y no se separa nada. No toca órdenes, etiquetas ni la sucursal de iD. `leerPendientesId` / `separarDe` en `utils/cargaId.ts`, tests en `cargaId.test.ts` y `server/access.test.js`.
- **Aviso de cambio de precio por mail (12-nov-2026, gax: «un botón de enviar aviso de cambio de precio, que copie a Wanda»).** Después de una carga de iD que cambió el precio de venta (lo que Shopify confirmó, o «dudosa» marcada REVISAR), aparece un recuadro amarillo con el texto del aviso (código, nombre, precio anterior → nuevo, toda la curva; motivo: margen < 50%) y los botones «✉️ Avisar cambio de precio (Gmail)», «Abrir en mi programa de mail» y «📋 Copiar texto». La app NO manda mails: abre el correo ya escrito y la persona lo envía. Destinatarios «Para» y «Copia» se cargan una vez en ese recuadro y se guardan en la base (`cf:config` campo `mailsAviso`, acción `guardarMailsAviso`, hasta 5 por campo, validados), nunca en el código porque el repositorio es público. Lista muy larga se corta con «… y N más» para que el enlace funcione. `utils/avisoPrecio.ts`, tests `avisoPrecio.test.ts` y `server/control-facturas.test.js`.
- **Carga de iD: se tilda a mano (12-nov-2026, gax: «yo los voy seleccionando, así los voy controlando»).** En la vista previa de la carga de iD los artículos empiezan SIN tildar; solo se carga lo que se tilda («Tildá cada artículo a medida que lo controlás», con contador). Lo no tildado queda pendiente para otro día. Family sigue empezando con todo tildado. Prop `sinTildar` de `PanelCarga`, test `panelCarga.test.tsx`.
- **Cantidades a mano en la carga de iD (12-nov-2026, gax: «que se coloque automáticamente pero que yo pueda escribir»).** En la vista previa cada artículo muestra «✏️ Llegó para cargar» con un casillero por talle: viene lo del remito (menos las marcas «-1») y se puede cambiar antes de confirmar (se aplica al salir del casillero o con Enter). Con eso se recalcula todo (separar lo vendido, costo promedio, margen); lo cambiado se ve en amarillo con «(remito N)» y un aviso. La marca «una sola vez» usa la firma del REMITO, no lo escrito: la misma mercadería no se vuelve a cargar aunque se cambie la cantidad. Todo en 0 = bloqueado. No se agregan talles que no están en el remito (para eso, «✏️ Ver o corregir»). `cantidades` de `planCargaId`, `CantidadTalle` en `PanelCarga.tsx`, tests en `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Pasar la venta de iD a Martínez (12-nov-2026, gax: «cargar la unidad, pero transferir la venta a Martínez»).** Caso real #210855: la remera Converse llegó, pero la orden espera otra remera Le Coq que todavía no llegó, así que no se prepara desde iD. En el cartel violeta «Vendido en iD» hay dos opciones: separar (por defecto) y «Cargar y pasar la venta a Martínez» («cargarlo igual» se sacó el 20-nov-2026). La tercera suma todo a Martínez y, al final de la carga (con el stock ya sumado y solo si ese artículo quedó «cargada»), mueve esa línea de la preparación de iD a DEPOSITO MARTINEZ con `fulfillmentOrderMove` (una llamada por preparación con todas sus líneas, porque Shopify puede cerrarla y crear otra). Solo preparaciones OPEN: las que están en preparación (IN_PROGRESS) no se pueden mover y se separan igual, con aviso. Si el movimiento falla o la respuesta no llega completa, el stock queda sumado y se avisa para hacerlo a mano («⋯» → «Cambiar ubicación»); no se reintenta solo. La orden queda en dos envíos si tiene otros artículos en iD. **El stock de iD no se toca (12-nov-2026, gax: «cuando la paso a Martínez, en iD no tiene que sumar nada»):** al mover la venta Shopify libera la unidad comprometida y sube el disponible de iD, lo que sobrevendería (iD lo lleva la sincronización; si estaba en 0 es que el proveedor no tiene). La app lee el disponible de iD de esas variantes justo antes de mover y, después, si subió, lo vuelve a dejar en el número de antes con `inventorySetQuantities` (`changeFromQuantity` = lo leído después, motivo correction). Nunca lo pone en un número distinto al de antes. Si no puede leerlo o escribirlo, avisa «Revisá el stock de iD de…» para corregirlo a mano. `dejarIdComoEstaba` en `cargaFamily.ts`. `fulfillmentOrderMove` se agregó a las funciones manuales de `/api/shopify` (solo sesión humana, va a la API 2026-07; el bot no puede usarla) y necesita el permiso **`write_merchant_managed_fulfillment_orders`** en la app de Shopify: sin él, la app avisa que falta. `pasarVentas` en `cargaFamily.ts`, modo `ModoVenta` en `planCargaId`, tests en `cargaId.test.ts`, `panelCarga.test.tsx` y `server/access.test.js`.
- **Venta de iD a Martínez, automática y sin botones (10-dic-2026, gax: «sacá estos botones y hacelo automáticamente… que avise que está vendido únicamente y que se pasa a Martínez»).** Solo iD (Converse y Le Coq). En la vista previa de la carga ya no están los botones «Separar: sale desde iD» y «Cargar y pasar la venta a Martínez»: lo que llegó y está vendido en iD se SUMA a Martínez y, al terminar la carga, esa venta pasa sola a DEPOSITO MARTINEZ (`fulfillmentOrderMove`, igual que antes la opción «pasar»: el stock de iD se deja como estaba). El modo por defecto de `planCargaId` es `'pasar'`. El cartel violeta solo dice «🔀 Vendido en iD: talle ×n (#orden). Se pasa a Martínez.». Las preparaciones IN_PROGRESS no se pueden mover: el cartel dice que sale desde iD y esas unidades se separan (no se suman), como antes. Las marcas «-1» del remito siguen sin sumarse. Los modos 'separar' e 'igual' siguen en `cargaId.ts` sin botón. Tests en `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Listado de ventas pasadas a Martínez, guardado (10-dic-2026, gax: «que cada pedido termine y deje el listado de las ventas y que no se borre»).** Solo iD. En cada entrega (también en «Cargadas y cerradas» → Ver) aparece «🔀 Ventas de iD pasadas a Martínez: N órdenes, M u.», una línea por orden (la más vieja primero) con código, nombre, talle y cantidad, y «📋 Copiar». La fila de la entrega cerrada dice cuántas ventas se pasaron. Sale de lo GUARDADO en la base (`detalle.pasadas` de las marcas de carga), no de la pantalla: queda aunque se recargue la página. El servidor ahora SUMA las ventas pasadas de cada carga a las que ya tenía la marca (antes las reemplazaba) y, al liberar una marca a mano, las guarda en `cf:id:yasumado` (`pasadas`) y las devuelve a la marca nueva al terminar la carga siguiente; mientras tanto el listado las muestra igual. Las cargas de antes del 26-nov no guardaban las ventas pasadas. `ventasPasadasEntrega` / `textoVentasPasadas` en `cargaFamily.ts`, `VentasPasadas` en `ControlFacturas.tsx`; tests `ventasPasadas.test.tsx` y `server/control-facturas.test.js`.
- **Talles de la carga de iD en filas (10-dic-2026, gax: «está un poco confuso lo de los talles… tal vez en fila quede mejor»).** Solo iD (Converse y Le Coq). En la vista previa de la carga, los talles de cada artículo van en una tabla, uno por fila, como Distrinando: «Talle que llegó» (el del remito), «Cantidad» (editable, igual que antes), «Talle en Shopify» (siempre el desplegable con los talles que tiene hoy el producto; ya no está plegado en «cambiar talle») y «Stock en Martínez» (cómo queda, «1 → 2»). Debajo solo dice «Se suma en «producto».». «¿Viene en pack?» queda abajo de la tabla. Target sigue con su cantidad en una línea. `TallesFilasId` en `PanelCarga.tsx` (`TalleShopify` con `enFila`), tests en `panelCarga.test.tsx`.
- **Crear en la carga lo que no está en Shopify (10-dic-2026, gax: «esto debería crearlo acá y hacer lo de la foto», A11934C).** Solo iD (Converse y Le Coq). Ya no dice «crealo desde Sincronización»: el artículo se crea en la carga con las reglas de Sincronización. Marca por el código (`marcaCodigoId`: L + 2 letras + números o 7 números = Le Coq; lo demás Converse). Título `tituloNuevoConverse` o «Categoría Le Coq Sportif Nombre» con la descripción de la factura (editable), vendor Converse / Le Coq Sportif, tipo Zapatillas (Converse calzado) o la categoría de Le Coq, 900 g. Talles: SOLO los que llegaron (los demás los suma Sincronización como «no ubicados»); Converse con talles numéricos exige elegir la tabla de talle (`tablaAltaId`, ninguna elegida, el maestro como sugerencia) y la tabla va como etiqueta; Le Coq calzado −1; letras tal cual; TU = producto sin talles. SKU código-talle (TU: el código). Precio `precioCargaId` (ver abajo) con la lista por unidad de la factura, costo lista − bonificación de la factura (10% si no la trae), con centavos. Stock en Martínez y la variante dada de alta en 0 en iD (`ceroEn` de `AltaFamily`), activo y en Point of Sale (el plan de iD ahora lee el canal). Foto obligatoria y etiqueta PENDIENTE DE FOTOS como toda alta (`crearAlta`). Sin precio de lista en la factura, sigue bloqueado. `altaId` en `cargaId.ts`, tests en `cargaId.test.ts`.
- **Talles de calzado que faltan se crean en la carga de iD (10-dic-2026, gax: «esto me traba la carga… no puede identificarlo y crearlas sola la app porque ya tendría referencia de la tabla de talle»; A13468C Omni Trainer Ox, TABLA DE TALLE CONVERSE 1, talles 38 a 45, llegaron US 4.5 y 5.5 = 36 y 37).** Solo iD. Si el talle del remito se convierte con seguridad y el producto no lo tiene, ya no hay que elegirlo a mano: se crea al cargar (`crear` de la reposición, `crearTalles` de `cargaFamily.ts`, el mismo de Distrinando). Solo calzado: Converse con talle numérico y la etiqueta TABLA DE TALLE en el producto (no con la tabla elegida en la carga ni el maestro) y Le Coq calzado (`esCalzadoLeCoq`, −1). El producto tiene que tener solo talles numéricos. Ropa, letras, medias (1/2 con un «12» leído) y talle único siguen pidiendo elegir el talle (`talleCreable` en `cargaId.ts`). Precio = el de la curva (o el nuevo si no llega al 50%), costo = el de la factura (por unidad si es pack), SKU `CÓDIGO-talle` (los que ya tiene suelen llevar el EAN, que la factura no trae; si ese SKU ya lo tiene otro talle, se bloquea), stock en Martínez y dado de alta en 0 en iD (`ceroEn` de la reposición). Antes de crear relee el producto (si el talle apareció, no crea) y después ordena los talles. Sin precio de lista en la factura, se bloquea. En la vista previa el talle dice «36 (talle nuevo)», «no existe: se crea» y «talle nuevo con 1»; se puede elegir otro talle de los que tiene. Tests en `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Talles de letras que faltan también se crean en la carga de iD (12-dic-2026, gax: «esto no tiene que pasar, dijimos se tiene que crear solo»; CTN0124016 Remera Converse Nova Tee, llegó una M y el producto tenía XS, S, XXL, L y XL).** Solo iD. Además del calzado, se crea solo el talle de letras que llegó si él y TODOS los talles del producto son letras comunes (XXS, XS, S, M, L, XL, XXL/2XL, XXXL/3XL, XXXXL/4XL), sin conversión, igual que el calzado (SKU `CÓDIGO-talle`, precio de la curva, costo de la factura, stock en Martínez, alta en 0 en iD, después se ordenan los talles). Si el producto ya tiene el mismo talle escrito de otra forma (XXL y 2XL, XXXL y 3XL) no se crea: se elige a mano, para no duplicarlo. Medias (1, 2), talle único, pantalones con números y mezclas siguen eligiéndose a mano. `LETRAS` / `talleCreable` en `cargaId.ts`, tests en `cargaId.test.ts`.
- **Precio sugerido de la carga de iD al 50% (10-dic-2026, gax: «¿por qué estas no me las sugiere cargar al 50%?», A12975C a 154.900 = 41,7%).** El botón «usar …» sugería `precioId`, que para la lista vieja de básicos (`CONVERSE_PRECIO_SUGERIDO`) es lista × 1,87, aunque desde el 3-dic solo los 19 protegidos se quedan ahí. Ahora `precioCargaId`: protegidos, lista × 1,87; los demás, lista × 2,27 terminado en 900 y, si con la bonificación de esa factura no llega al 50%, el siguiente terminado en 900 que llega. Sincronización no cambia.
- **¿Qué órdenes de iD ya pueden salir? (12-nov-2026, gax: «que diga qué ventas ya pueden salir… así separo los productos y los dejo apartados»).** La lectura de ventas pendientes de iD (`leerVentasId`) también trae TODO lo que esperan de iD las órdenes que se llevan algo de la entrega (cualquier artículo, con título y talle). Cada opción de la carga anota qué orden se lleva cada unidad (`cubiertas`: separada, pasada a Martínez o ya retirada con la marca «-1»; «cargarlo igual» no cuenta porque ya se separó antes). `ordenesQueSalen` dice, para lo tildado: ✅ ya puede salir (no espera nada más de iD) o ⏳ todavía no (lista lo que falta de iD). Lo que la orden tenga en Martínez se da por disponible. Se ve en la vista previa y queda en pantalla al terminar la carga («📦 Órdenes de iD de esta carga: qué separar»). Solo lectura: no toca órdenes. 16-nov-2026 (gax: «junta mucho texto»): la orden ya no dice «(se prepara desde Martínez)»; alcanza con el «(pasa a Martínez)» de cada artículo. Tests en `cargaId.test.ts` y `panelCarga.test.tsx`. **10-dic-2026 (gax: «hay que esperar y marcar todo para poder separarlo, me gustaría que aparezca automático… solo la lista, lo de tildar que siga»):** en la vista previa de iD la lista sale completa desde que se abre la carga, aunque los artículos no estén tildados (`ordenesQueSalen(…, sinTildar)`); lo sacado de la carga («no llegó») no cuenta. El tildado para cargar no cambia. Además cada artículo que llega lleva entre paréntesis el código y el talle como vienen en el remito, para encontrar la caja: Converse con talle numérico «(A16405C US 3.5)», Le Coq y letras tal cual «(LFN9924059 040)» (`refRemito`, `remito` en `CubiertaOrden`). Solo iD (Converse y Le Coq).
- **Zapatilla Converse sin etiqueta TABLA DE TALLE en la carga de iD (17-nov-2026, gax: «que detecte que no tiene etiqueta de tabla de talle, para que no cargue talles que en realidad no son»).** Caso real: Zapatillas Converse Sport Casual Gris (A10548C) no tenía etiqueta de tabla; la carga usó el maestro de curvas (tabla 2) y sumó en el 40 un par que según la caja es US 7 = AR 39 (tabla 1; el EAN de la caja es el SKU del 39). La hermana A10547C ya era uno de los 8 casos donde el maestro se equivoca. Ahora, en la carga de iD, una zapatilla Converse (talles numéricos) cuyo producto no tiene la etiqueta TABLA DE TALLE queda **bloqueada** hasta elegir la tabla en la vista previa («📏 Tabla de talle»): ninguna viene elegida, la del maestro dice «(sugerida por el maestro)», cada opción muestra adónde va cada US («US 7 → 39») y no se puede elegir una tabla que no tiene un US que llegó o que lo manda a un talle que el producto no tiene. Al cargar, la tabla elegida se le agrega al producto como etiqueta (`etiquetas` de la reposición, `tagsAdd`), así la sincronización y las próximas cargas la usan. Con etiqueta, ropa (letras) y Le Coq, sin cambios. La sincronización, Reposición y el armado de pedido siguen usando el maestro como respaldo. `TABLAS_CONVERSE`, `tablaCargaId` y `talleEnShopify(…, elegida)` en `cargaId.ts`, tests en `cargaId.test.ts`.
- **Talle «ya dado de alta» y marca parcial (26-nov-2026, gax: «¿está cargando bien Miguel?», factura 0011-00140179).** La Box Star Tee (CTO0225001) quedó «parcial»: la vista previa vio S, M y XL sin alta en Martínez y, al cargar, Shopify ya los tenía dados de alta («Not allowed to set available quantity when the item is already active at the location»). Se liberó la marca, se cargó todo de nuevo y el L se sumó dos veces (0→2→4; Miguel lo corrigió a mano a 2). Ahora, si `inventoryActivate` dice «already active», la app lee el disponible de ese talle y suma ahí (`sumarYaActiva` en `cargaFamily.ts`, changeFromQuantity = lo leído, sin reintentar; si no lo puede leer, ese talle queda para cargar a mano). Vale para iD, Distrinando, Target, Family, Ullua y Reef. Al liberar una marca «parcial», el aviso dice qué talles ya se sumaron y que hay que ponerlos en 0 al volver a armar la carga (`avisoLiberar`). Esa factura: 16 u. cargadas igual que el remito, y 4 ventas de iD pasadas a Martínez (#211913, #212020, #212121, #212204), no una. Tests en `cargaFamily.test.ts`.
- **Volver a cargar después de liberar: lo ya sumado queda bloqueado (5-dic-2026, gax: «¿se cargó dos veces? ¿cómo hacemos para que no pase esto?»).** Factura iD 0016-00006539, short 2510692: la primera carga sumó XL ×2 y el L falló («ya estaba dado de alta y no pude leer su stock»), quedó «parcial»; se liberó la marca, se armó la carga de nuevo con todo y el XL se sumó OTRA VEZ (el aviso de `avisoLiberar` no alcanzó). El L de esa entrega NO fue doble: el remito 0018-00008532 (6539) y el 0018-00008535 (6538) traen cada uno L/4. Ahora, al liberar a mano una marca cargada, parcial o dudosa, el servidor guarda lo que decía que ya se sumó en `cf:{proveedor}:yasumado` (`{entrega}|{código}` → fecha, estado, talles de Shopify; se lee como `yaSumado`). Al volver a armar la carga de iD o Distrinando, `restarYaSumado` (`cargaFamily.ts`) deja esos talles BLOQUEADOS (comparando por el talle de Shopify, `destino`): gax, mismo día, «no quiero que se pueda cargar la variante porque ya se cargó… no me gusta que te deje editar las cantidades». En la vista previa el talle muestra «🔒 ya cargado ×2 el 04/12» (y «quedan N para cargar» si llegó más) en lugar del casillero; no se puede cambiar su cantidad ni su talle de Shopify (`bloquearYaSumado`, `yaCargado` en los talles del ítem, `YaCargado` en `PanelCarga.tsx`; `planDe` vuelve a fijar esas cantidades siempre y `cantidadCarga` ignora los cambios). Si ya se cargó todo lo que llegó del artículo, queda como cargado, sin casilla: «Ya se cargó todo lo que llegó…: no se puede volver a cargar». Aviso arriba: «XL ×2 ya se cargó el 04/12. Queda bloqueado»; dudosa: también bloqueado, «si NO quedó, cargalo a mano en Shopify». Lo sumado en talles que no están en la carga se avisa. Al terminar la carga siguiente, lo guardado se junta en la marca nueva (`detalle.talles` y `unidades`, para el mail y un próximo liberar) y se borra. La liberación automática (Shopify no escribió nada) no guarda nada. Target (colores) y los marketplaces guardan y juntan igual, pero todavía no restan solos: siguen con el aviso de antes. Tests en `cargaFamily.test.ts` y `server/control-facturas.test.js`. **Además (mismo día, gax: «que no te deje borrar la entrega si ya se cargó»):** una entrega con algún artículo cargado o cargándose en Shopify (cualquier marca en `cf:{proveedor}:cargas` con su id) no se puede borrar ni borrar su remito: la pantalla no muestra «Borrar entrega» ni «Borrar remito» (dice «Con artículos cargados en Shopify no se puede borrar») y el servidor lo rechaza (`sinCargas`), en iD, Distrinando, Target y los marketplaces. Se sacaron los botones «🔓 código» que liberaban artículos ya cargados del todo; «Ya lo revisé: liberar» sigue solo para los parciales y dudosos.
- **Un solo mail por factura (26-nov-2026, gax: «me parece lo correcto que sea un solo mail»).** Factura 0011-00140179: Miguel la cargó en dos veces (la Box Star había quedado a medias) y el mail a administración de la segunda carga solo decía 7 u. y 1 venta pasada, cuando la factura tenía 16 u. y 4 ventas. Ahora el mail («Avisá a administración la carga») y la fila de la planilla cuentan TODO lo cargado de la factura: lo de esta carga más lo guardado de las cargas anteriores (`conCargasAnteriores` en `avisoAdmin.ts`; lo de esta carga manda para sus códigos). Las ventas de iD pasadas a Martínez se anotan en la marca de la carga (`detalle.pasadas`, después de `pasarVentas`; `limpiarDetalleCarga` las acepta) para poder contarlas después; las de cargas anteriores a este cambio no quedaron guardadas. El comentario de Trello sigue siendo de cada carga. Tests en `avisoAdmin.test.ts`, `cargaId.test.ts` y `server/control-facturas.test.js`.
- **Productos pedidos que no entraron (17-nov-2026, gax: «iD siempre va a preparar los pedidos completos… si vos macheás varios productos de un pedido y hay algo que no se preparó, es porque el producto no está»; ejemplo A10516C).** Solo iD (Converse y Le Coq). iD manda el calzado y la ropa por separado, así que se mira cada tipo de la nota: si de un tipo llegó una parte, lo que falta de ese tipo NO va a entrar (`noEntro` en `consejoNota` con `completoPorTipo`; por talle, o el total del artículo sin talle si no se sabe de qué talle es). Si llegó algo de cada tipo pedido, la nota queda «⛔ no entraron N u.: finalizar» y al cerrar la entrega la tarjeta pasa a «FINALIZADO» (aunque esté en «PENDIENDE DE INDUMENTARIA/CALZADO»; `TipoConsejo` `'cerrar'`, motivo «lo que falta iD no lo mandó»), así deja de contar en Entrantes y en el control. Si de un tipo no llegó nada (puede venir en otra entrega), la tarjeta sigue yendo a parciales y igual se avisa lo que no entró del otro tipo. Se ve en «Notas de pedido de esta entrega» y en la columna Estado de «Notas de pedido cargadas». Al armar la carga de iD (y después de cargar) aparece «⛔ Productos pedidos que no entraron: a revisión», con las ventas sin preparar en iD que esperan cada uno (talle de iD → Shopify con las reglas de la carga; sin tabla de talle o sin talle, todas las ventas del modelo, con aviso) y «📋 Copiar para atención al cliente». Solo informa: no toca órdenes, etiquetas ni stock. Distrinando no cambia. `noEntraronId` / `textoNoEntraron` en `cargaId.ts`, `NoEntraron` en `PanelCarga.tsx`, `noEntroDeEntrega` en `ControlFacturas.tsx`; tests en `planillaVerde.test.ts`, `listasTrello.test.ts`, `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Remito sin talles en la carga de iD (21-nov-2026, gax: LAN0122012P «Medias Le Coq Sportif Tripack Algodon», 2 packs de 6, en Shopify talles 1 y 2: «que nos dé alguna opción de avanzar, de corregir la falla nosotros manualmente»).** Antes, si el remito no decía los talles (y no se podían deducir de la nota), el artículo quedaba bloqueado con «No sé qué talles llegaron». Ahora, con UN solo producto en Shopify para el código, la vista previa muestra los talles que tiene hoy el producto y se escribe cuántas UNIDADES llegaron de cada uno (ya en talles de Shopify y en unidades: no se convierte ni se multiplica por el pack). Con un solo talle (o sin talles, «TU») va todo ahí solo. El motivo dice cuánto trae el remito (packs × unidades, menos lo que salió para órdenes); si lo escrito no suma eso, avisa pero deja cargar. La firma «una sola vez» sigue siendo la del remito. Sin la tabla de talle de Converse (no hace falta). Con el código en varios productos, o sin producto, sigue pidiendo el remito con talles («✏️ Ver o corregir»). `sinTalleRemito` en `planCargaId`, tests en `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Talle único en la carga de iD (16-nov-2026, gax: MA5672FF7, mochila Converse con «TU» en el remito y sin talles en Shopify: «no existe el talle TU»).** TU, U, ÚNICO, talle único u OS del remito va a la variante única de un producto sin talles («Default Title», que la carga muestra como TU). Un producto con talles de verdad sigue sin aceptar TU. `esSinTalle` / `igualTalle` en `cargaId.ts`, test en `cargaId.test.ts`.
- **Nota faltante (24-nov-2026, gax: «¿me habré saltado de subir alguna nota?… que esto la app no lo vuelva a hacer»).** Factura iD 0016-00006439 (19 artículos, casi todos PUMAS): 38 de 41 u. no salían de ninguna nota (8 códigos en ninguna nota, el resto en notas viejas en otros talles o ya facturados), y el mail decía «Pedido N° 00002654 + N° 00002575: 41 u.» con una lista larga de diferencias. Revisado ese día: todas las notas de Trello estaban cargadas; la de esa factura no estaba en Trello. Ahora, si 3 o más artículos y más de la mitad de las unidades no salen de ninguna nota (`notaFaltante`, `unidadesSinNota` en `analizarFacturas`), la app lo dice como lo que es: motivo «NOTA FALTANTE: N de M u. …» primero; en la entrega, recuadro amarillo «⚠️ Falta la nota de pedido de esta factura» (buscarla en Trello o subirla; si no se hizo ese pedido, el proveedor facturó algo que no es nuestro) y la parte «Nota de pedido» en falta; el mail a administración no nombra las notas como «el pedido» («N u.: X u. no están en ninguna nota…; solo Y u. salen de …»), dice «No encontramos la nota de pedido de esta factura… lo estamos revisando» y el asunto lleva «(sin nota de pedido)»; la planilla de ingreso, «Sin nota de pedido (X de N u.)». El detalle (FACTURADO SIN PEDIR, DOBLE COBRO, TALLES) sigue debajo. Uno o dos renglones de más siguen siendo «facturado sin pedir». Tests en `controlFacturas.test.ts` y `avisoAdmin.test.ts`.
- **Factura 0016-00006421 / nota 00002616 (19-nov-2026, gax: «las medias están en la tarjeta… dice que no las pedimos… quiere cargarlas en talle 12… es una traba»).** Cuatro arreglos, solo iD donde se indica:
  1. **Talles de un dígito en la nota.** `RE_TALLE_COL` (`lectoresFacturas.ts`) salteaba las columnas «1» y «2»: las medias LAN0122018P (solo talle 1) no entraban a la nota y el control y el mail decían FACTURADO SIN PEDIR. Ahora acepta 1 a 3 cifras. `LECTOR_TRELLO` y `LECTOR_PLANILLA` = 6: las notas ya cargadas se releen una vez al buscar en Trello y `fusionarPlanilla` les SUMA los renglones que no tenían (solo códigos/talles ausentes, solo al pasar de un lector < 6 a ≥ 6, `LECTOR_TALLE_CORTO`).
  2. **Talle de Shopify elegible en la carga de iD.** Cada talle que llegó muestra los talles que tiene hoy el producto en Shopify (`destinosId` en `cargaId.ts`; `enShopify`, `destino`, `destinoManual`, `problema` en los talles del ítem). Si el automático existe, queda plegado («cambiar talle»); si no existe (o no se puede convertir), aparece el desplegable «→ en Shopify ¿qué talle?» en naranja y el artículo dice «elegí arriba… o Sacar de la carga (no llegó)» en lugar de «corregilo en Shopify». Lo elegido manda sobre la conversión (también sobre la tabla de talle de ese talle), se avisa «Talle elegido a mano: 12 → 1» y la firma «una sola vez» sigue siendo la del remito. Solo con un producto en Shopify para el código. `destinos` (8.º parámetro de `planCargaId`) usa el mismo mapa que Distrinando (`destinoCarga`); prop `onTalleId` de `PanelCarga`, componente `TalleShopify`.
  3. **«No entraron» solo del tipo que llegó.** `tipoArticulo` toma como calzado solo talles de tres cifras (035, 045, 100) o desde 17; 1, 2 y 12 son ropa. La camiseta LTN0424042 talle 12 contaba como calzado, así que «llegó parte del calzado» y se avisaban como no entrados los pares que iD manda después.
  4. **Naranja en iD.** Para iD, lo que no coincide (encabezado «No coincide…», línea «✖ 2 · Nota de pedido…», lista de motivos, estado de cada renglón con 🟠 en lugar de ❌, fila cerrada) va en naranja `#fb923c` (`semaforoDe`, `estadoRenglon(…, naranja)`, `Controles naranja`). «No entraron» también en naranja. Distrinando y Grupo Blanco siguen en rojo hasta que gax diga.
  Tests en `controlFacturas.test.ts`, `planillaVerde.test.ts`, `cargaId.test.ts` y `panelCarga.test.tsx`.
- **Remitos con marcas «-1» leídas de la foto antes del cambio (12-nov-2026):** quedan guardadas tal cual. Para sacarlas: «🗑️ Borrar remito» y «📷 Subir foto» otra vez, o corregir el texto en «✏️ Ver o corregir». Cambiar el remito cierra la vista previa de la carga de esa entrega (`soltarPlan`); el editor se abre arriba, debajo de los botones de la entrega.
- **Packs de iD en la carga (13-nov-2026, gax: «la factura dice por 6, es porque son 6 bandas… se divide por 6 la factura y todo»).** iD factura y manda el pack entero (precio del pack, remito en packs) y la tienda vende por unidad. Caso real LAN0122026P (muñequeras): la factura dice «LCS SHORT SPORTY WRISTBAND BLA» (sin X6) a $28.877 de lista; en Shopify es «Muñequeras Le Coq Sportif Lcs Short Sp Wristband X6 Blanco» a $11.900 con costo $4.331,55 (= 28.877 ÷ 6 − 10%). Antes la app tomaba el costo del pack entero ($25.989,30), daba margen −164% y obligaba a poner $65.900.
  - **Cuántas unidades trae:** el «X6» del nombre en la factura o del título en Shopify, con la misma regla que Sincronización (`unidadesPorPackId`), o la lista de packs de la plantilla de iD (ver abajo). Si dicen cantidades distintas, el artículo se bloquea y hay que escribirlo. En la vista previa se puede escribir («Viene en packs de [6] unidades»): 1 = no viene en pack, vacío = automático. Al cambiarlo, las cantidades escritas vuelven a las del remito.
  - **Cantidades, en unidades:** cada pack del remito se carga como N unidades. Las marcas «-1» son unidades (las ventas son por unidad): de 1 pack de 6 con «-1» se cargan 5. Lo escrito a mano va en unidades, y lo vendido en iD se separa por unidad. La marca «una sola vez» sigue usando la firma del remito.
  - **Costo y precio, por unidad:** costo = lista ÷ N × (1 − bonificación), redondeado a centavos sin redondear antes la división (como Sincronización). Sugerido = `precioId` de la lista ÷ N. El margen y el promedio ponderado también van por unidad.
  - **Avisos:** sin pack detectado y con margen negativo, avisa «¿Viene en pack?». El mail de talles distintos cuenta unidades, con el neto por unidad.
  - **Lista de packs de la plantilla de iD (13-nov-2026, gax mandó la PlantillaPedido 12 de Le Coq como «listado de los SKU que tienen por 6»):** 39 artículos con «X6» / «X 6» en el nombre, todos de 6 y todos con el código terminado en P (medias, bipacks, tripacks y muñequeras). El mismo código sin la P es la unidad suelta (LAN0122018 «TRIPACK POLIESTER» frente a LAN0122018P «TRIPACK POLIESTER X 6»). `PACKS_ID` / `packConocidoId` en `packsId.ts`: la carga los toma como packs de 6 aunque la factura (que corta el nombre) y Shopify no lo digan. Revisado en Shopify ese día (solo lectura): los 39 están, con costo por unidad; 8 no dicen X6 en el título (LAN0122010P, LAN0122011P, LAN0122012P, LAN0122016P, LAN0122018P, LAN0226013P, LTN0224098P, LTN0424039P), no hace falta renombrarlos. Si la plantilla dice 6 y la factura o Shopify dicen otra cantidad, se bloquea y se escribe a mano.
  - **Código de Le Coq terminado en P que no está en la lista** (`pareceCodigoPackId`, `L` + 2 letras + dígitos + `P`): es un pack nuevo. Si la factura o Shopify dicen «Xn», se usa eso; si nadie lo dice, se bloquea hasta escribir cuántas trae (1 = no viene en pack). No se aplica a Converse (sin lista de packs todavía) ni a códigos sin la P. Cuando llegue una plantilla nueva con packs nuevos, sumarlos a `PACKS_DE_6` (o con su cantidad).
  - **Código:** `packDeCarga` en `cargaId.ts`, lista en `packsId.ts`, `PackFila` en `PanelCarga.tsx`, `netosDeCarga` en `avisoTalles.ts`. Tests en `cargaId.test.ts` y `panelCarga.test.tsx`.

- **Entregas cargadas y cerradas (14-nov-2026, gax: «la carga la terminé… que aparezca en verde, como archivadas, distinguidas de las abiertas»).** En iD y Distrinando, una entrega pasa sola al apartado verde plegado «✅ Cargadas y cerradas» (abajo de las abiertas, una línea por entrega con factura, fecha, unidades, cuántos cargados y «Ver» / «Volver a abrir») cuando TODOS sus artículos están cargados en Shopify o se sacaron de la carga porque no llegaron, y no hay nada que reclamar (❌). Las observaciones (FALTANTE, ADELANTO) no la dejan abierta. «✅ Dar por cerrada» (recuadro Shopify) la cierra a mano aunque falte algo (Kappa, Crocs o ropa cargados a mano, o un reclamo ya hecho); «Volver a abrir» la devuelve a las abiertas aunque esté toda cargada. Se guarda en `cf:{proveedor}:archivo` (`{facturaId}` → cerrada/abierta, acción `archivarEntrega`; borrar la factura lo borra). «Sacar de la carga (no llegó)» ahora queda GUARDADO en `cf:{proveedor}:nollego` (`{facturaId}|{código}`, acción `marcarNoLlego`): cuenta como terminado en el recuadro Shopify («14 de 15 cargados · 1 no llegó»), vuelve sacado al armar la carga otra vez y se deshace con «Volver a agregarlo» o «Llegó: volver a agregarlo» en la entrega. También está en iD. Lo cargado manda sobre «no llegó». Lo sacado antes de este cambio no quedó guardado: sacarlo de nuevo o «Dar por cerrada». No cambia nada en Shopify. `estadoCargaFactura` / `entregaArchivada` en `cargaId.ts`, tests en `cargaId.test.ts` y `server/control-facturas.test.js`.

- **Carga sin terminar: sin «Dar por cerrada» (21-nov-2026, gax, caso factura 0011-00140095 con las Cruise rosa sin cargar: «cuando una carga no quede terminada, no le des la opción de tocar el botón cerrar carga; que aparezca grande un botón que diga hay pendiente un producto por cargar»).** En iD y Target, mientras quede un artículo sin cargar ni sacar de la carga («no llegó»), no hay botón «Dar por cerrada», y una entrega cerrada a mano antes con algo pendiente vuelve sola a las abiertas (`entregaArchivada(…, soloCompleta)`). Si ya se cargó algo, aparece arriba de la fecha de ingreso un botón grande amarillo «⚠️ Hay N producto(s) pendiente(s) por cargar: códigos» que arma la carga; lo que no llegó se saca con «Sacar de la carga (no llegó)». Distrinando conserva un botón chico «Lo que falta lo cargué a mano: dar por cerrada» (Kappa, Crocs y ropa se cargan a mano). `pendientes` en `estadoCargaFactura`, tests en `cargaId.test.ts`.
- **Subir factura y remito a Trello (14-nov-2026, gax: «que escriba las tarjetas y ponga las fotos de los remitos y la factura»).** En la entrega, al lado de «🗂️ En Trello», «📎 Subir factura y remito a Trello» adjunta a la(s) tarjeta(s) de las notas de esa entrega la factura PDF y las fotos del remito que se subieron en esa pantalla (o «Elegir otros»), con confirmación. Nombres «Factura 0039-00283124.pdf» y «Remito 0085-00206200 (1).jpg» (fotos achicadas a 2000 px JPG); un adjunto con el mismo nombre en la tarjeta no se sube otra vez. Los archivos NO se guardan en la base: si se recarga la página hay que elegirlos de nuevo. `POST /api/trello` (`accion: 'adjuntar'`): solo sesión humana y mismo origen, el bot no entra; solo PDF/JPG/PNG de hasta 3 MB; verifica que la tarjeta sea del tablero de compras; nunca borra, mueve ni edita tarjetas. `adjuntarArchivo` en `server/trello.js`, `archivosParaTrello` / `adjuntarATrello` en `entregasUi.ts`, tests en `server/trello.test.js`. **Necesita un TRELLO_TOKEN con permiso de escritura** (scope=read,write) que genera gax y cambia en Vercel; con el de solo lectura Trello rechaza y la app avisa «la clave es de solo lectura». Ojo: un token de Trello con escritura vale para todos los tableros de la cuenta; la app solo lo usa para adjuntar en el tablero de compras. **Automático al cargar (19-nov-2026, gax: «le cargué yo las fotos del remito y la factura; no las está subiendo»):** al terminar una carga de iD o Distrinando que sumó algo, junto con el comentario de Trello, la app adjunta sola la factura y las fotos del remito subidas en esa pantalla a cada tarjeta de la entrega (sin confirmar; lo que ya está con el mismo nombre no se repite). Si se recargó la página, los archivos ya no están: avisa y queda el botón. `avisarCarga` en `ControlFacturas.tsx`.

### Entrantes en el armado de pedido iD (13-nov-2026, gax)
- «No quiero sobrepedir: quiero saber lo que ya tengo por entrar de cada par.» La tabla de «Armado de pedido iD» suma la columna **Entrantes** (entre Órdenes y Necesitás): por código y talle del proveedor (055, XL…), lo que ya está pedido a iD y no llegó, según las notas de las listas de pendientes de Trello («PEDIDOS PENDIENTES» y «PENDIENDE DE INDUMENTARIA/CALZADO»). Debajo, qué nota y cuánto. Renglón en celeste si hay algo en camino.
- Mismo cálculo que Control de entregas (`analizarFacturas` + `conEstadoTrello`): pedido − facturado para esa nota − pintado en verde. Notas de tarjetas que salieron de esas listas no cuentan; subidas a mano sí. Factura parcial de un modelo sin talles → «hasta N (a confirmar)», nunca se inventa el talle. Talles 055 = 55; código con O/0 iguales (`claveCodigo`).
- SOLO INFORMA: no cambia «Pedir» ni el Excel. Lee la base de Control de entregas (iD) y, si puede, dónde está hoy cada tarjeta en Trello (actualiza `cf:id:tarjetas` como al abrir Control de entregas). NO baja Excel nuevos: si una tarjeta de pendientes tiene Excel sin leer, avisa que se busquen en «Carga y control de entregas» → «Buscar notas nuevas en Trello». Si Trello o la base fallan, el pedido se arma igual con aviso. `utils/entrantesId.ts`, tests `entrantesId.test.ts`.
- 13-nov-2026, gax: la misma información está en **Reposición** como columna «Por entrar» (al final, después de Stock iD), por talle y total por modelo (`(+N?)` = a confirmar), y en el CSV exportado. El talle de la nota sale del talle de iD que muestra la pantalla (`talleNotaDe`: Converse US × 10 → 045; Le Coq EU → 040; letras tal cual; sin talle de iD no se busca). Lectura compartida en `utils/leerEntrantes.ts`.

### Botón «⬆️ Cargar en Shopify» para Distrinando (13-nov-2026, gax)
- Misma idea que iD: lo que llegó (el remito) se SUMA en **DEPOSITO MARTINEZ**, con vista previa, casillas sin tildar, confirmación y marca «una sola vez» (`cf:distrinando:cargas`; `CARGAN` en `server/control-facturas.js`). Por ahora solo **Reebok calzado** (talles US); Kappa, Crocs y ropa se cargan a mano.
- **Talle:** el remito trae US. Orden (`talleDistrinando.ts`): 1) variante con el SKU del proveedor (código-US); 2) el AR que informa la nota de pedido para ese SKU (`talleArReebok`, UK solo con respaldo de tabla); 3) la tabla de talle elegida para el modelo. Los AR de Distrinando NO siempre siguen las tablas de Wanda (Nanoflex US 8.5 = 41, Hombre dice 40.5; Club C Cardi US 5 = 36.5 con etiqueta MUJER, que dice 34.5): manda lo del proveedor, igual que Sincronización.
- **Tabla de talle** (gax: «que haya que elegir la tabla y se agregue a etiquetas»): desplegable por modelo. Viene elegida solo la que ya tiene el producto (etiqueta con nombre HOMBRE/MUJER/NIÑO). Una tabla que contradice lo que informa el proveedor (o los SKU del proveedor ya cargados) para ese modelo, o que no tiene un US que hace falta, queda deshabilitada con el motivo. Si hay talles sin SKU ni AR en la nota (packs, modelos nuevos), hay que elegirla. Producto sin tabla con nombre: se avisa. Etiqueta con nombre que no coincide con sus talles: se avisa y no se cambia. Elegir una tabla agrega «TABLA DE TALLE REEBOK X» y saca las otras «TABLA DE TALLE REEBOK …» (`tagsRemove`, agregado a las funciones manuales de `/api/shopify`).
- **Talle a mano** (gax: «que se puedan poner los talles en donde realmente entraron», caso UK/US mal rotulado): al lado de cada US está el talle de Shopify donde entra, editable; lo escrito manda sobre SKU/nota/tabla (aviso si esa variante tiene el SKU de otro US). Si el talle no existe y el SKU del proveedor ya está en otro talle, no se crea (se corrige en Shopify).
- **Packs** «M12 4/7.5 (23322)»: US 4, 5, 6, 7 y 7.5 con 2, 3, 3, 2, 2 por caja × cajas (pares del remito / pack). Primero talles enteros (+ el último si es medio); si los números no alcanzan, de medio en medio; si no cierra, a mano (`curvaPack`). Cantidades editables.
- **Precio y costo:** costo = lista de la factura − bonificación (63.982,40 → 38.389,44), promedio ponderado si el talle ya tenía stock en Martínez; precio sugerido = `precioReebokCalzado` (×1,8755, al 999). Mismo control de margen 50% que iD (`ajusteDe` con `{ sugerido, basico: false }`). Por `/api/prices` antes del stock.
- **Talles que faltan** en productos existentes: se crean (`productVariantsBulkCreate`) con SKU del proveedor, precio de la curva, costo de la factura y el stock en Martínez; antes se agregan las etiquetas (código, SKU del proveedor, tabla) y se relee el producto (si el talle o el SKU ya aparecieron, no se crea). Se ordenan los talles. El SKU de lo que ya existe no se toca (gax: «en el SKU ponemos el EAN, el código va en etiquetas»).
- **Modelos nuevos** (gax: «para todos los productos nuevos está bien»): `productSet` Activo, vendor Reebok, tipo Zapatillas, 900 g, título `tituloDistrinando` (sin talle ni curva del pack, editable), SKU del proveedor por talle, etiquetas código + SKUs + tabla, `custom.size_conversion` con la tabla elegida, stock en Martínez, publicado en Point of Sale.
- **Talle que no está en el remito + mail (13-nov-2026, gax: «no me llegó, me entró directamente en otro talle, en 13 americano… que al final me deje un mail para mandar qué pasó con los talles»).** En la vista previa, «＋ Agregar talle» suma un US que el remito no trae (queda «(remito 0)» en amarillo); se ubica igual que los demás (SKU, nota, tabla o talle a mano). La marca «una sola vez» sigue usando la firma del REMITO. Después de cargar, si algún artículo cargado tiene talles o cantidades distintas del remito, aparece «✉️ Llegaron talles distintos al remito» con el mail escrito (remito, factura, qué decía y qué llegó, y si se compensa: misma cantidad de pares = mismo importe; si no, pares de más/menos × neto de la factura). Se abre en Gmail o el programa de mail SIN destinatario (lo completa la persona) o se copia; la app no lo envía. Vale también para iD si se cambió una cantidad. `utils/avisoTalles.ts`, `AgregarTalle` en `PanelCarga.tsx`, tests en `cargaDistrinando.test.ts` y `panelCarga.test.tsx`.
- **Nombres de las tablas Reebok = etiquetas del local (13-nov-2026, gax, con fotos de las hojas impresas: «se llaman así tal cual… se usa una tabla de talle automáticamente al ponerle la etiqueta»).** Las etiquetas válidas son `TABLA DE TALLE REEBOK 1`, `TABLA DE TALLE REEBOK 2` y `TABLA DE TALLE REEBOK MUJER`: la web elige la tabla que ve el cliente por esa etiqueta. En `REEBOK_TABLAS` las claves son `'1'` (la que antes se llamaba HOMBRE, `reebokHombre.json`: idéntica a la hoja REEBOK 1, mismos AR, US y cm), `'2'` (nueva, `reebok2.json`, transcripta de la hoja: US 7 = 38 … 15,5 = 48.5; el 48.5 dice 31,8 cm en la hoja, se dejó tal cual), `MUJER` y `NIÑO` (el local no tiene hoja de niño; queda para convertir talles K). La etiqueta vieja `TABLA DE TALLE REEBOK HOMBRE` se lee como la 1 (`REEBOK_ALIAS`), y la carga de Distrinando la reemplaza por la 1 al cargar ese producto. Sincronización etiqueta las altas nuevas con «REEBOK 1». Sumar la 2 no vuelve ambiguo ningún modelo (no comparte ningún par US–AR con las otras). Revisado en Shopify ese día (solo lectura): 62 productos con HOMBRE, 9 con REEBOK 1, 12 con REEBOK 2 (8 de ellos tienen en realidad talles de la 1), 16 con MUJER, 2 con NIÑO y 60 SIN IDENTIFICAR. **Ojo MUJER:** la hoja MUJER impresa NO coincide con cómo están cargados los productos ni con el AR que informa Distrinando (impresa US 6,5 = 35.5; productos y proveedor US 6,5 = 36): 14 de 16 productos MUJER siguen la tabla de la app; solo Club C Cardi y Club C Double Geo siguen la impresa (su SKU trae el talle UK). La app conserva su MUJER; se avisó a gax para revisar la hoja.
- **SKU al lado del talle (13-nov-2026, gax: «para escanearlo o saber qué SKU tiene»):** en la vista previa de la carga de Distrinando, cada talle muestra el SKU que tiene hoy esa variante en Shopify (muchas veces el EAN, que se escanea), o 🆕 el SKU que va a llevar el talle nuevo.
- **Vista más limpia (13-nov-2026, gax: «mucho emoji… que los talles aparezcan como en filas… poner un poco de sangría a todo»).** En la carga de Distrinando los talles van en una tabla, uno por fila: talle que llegó, pares (editable), talle en Shopify (editable), SKU en Shopify y cómo queda el stock de Martínez; «＋ Agregar talle» debajo. Todo lo del artículo va con sangría para que la casilla quede sola a la izquierda (más grande). Se sacaron los emojis que se confundían con la casilla (🔁, ✅ del margen, ✏️, 🆕, 🏷️); el 📏 de la tabla de talle queda. «No se pueden elegir…» de las tablas va plegado. Nada se sacó: mismas funciones (gax: «no saque nada de lo que estamos trabajando»). iD conserva sus talles en una línea; la sangría y los emojis cambian en todas.
- **SKU editable, talles ordenados, quitar (13-nov-2026, gax: «que yo pueda escanear uno nuevo… que se ordene… que se pueda eliminar»).** En la tabla de talles el SKU es un casillero: viene el que tiene hoy la variante (o el del proveedor si el talle se crea) y se puede escribir o escanear otro (Enter o salir del casillero; vacío = el que tiene). Talle existente: el SKU se cambia con `productVariantsBulkUpdate` DESPUÉS de sumar el stock (si falla, se avisa para cambiarlo a mano; el stock queda sumado). Talle nuevo o modelo nuevo: se crea con el escaneado. Si es un EAN (8, 12, 13 o 14 dígitos) también va como código de barras, como en las altas. En etiquetas sigue el SKU del proveedor. Un SKU que ya tiene otro talle del producto, o escrito en dos talles, bloquea el artículo. Los talles se ven ordenados (US 11 arriba del 12); en Shopify los talles creados ya se ordenaban solos (`productOptionsReorder`). Un talle agregado a mano tiene «Quitar». Cada artículo tiene «Sacar de la carga (no llegó)»: no se carga (aunque esté tildado), queda tachado con «Volver a agregarlo» y entra en el mail del final como «No llegó» con los pares del remito; si no se carga nada, «Armar el mail de lo que no llegó». `SkusDis`, `leerSku`, `esEan` en `cargaDistrinando.ts`; `cambiarSku` / `crear[].skuShopify` en `ReposicionFamily`; `quitados` en `PlanCarga`; tests en `cargaDistrinando.test.ts` y `panelCarga.test.tsx`.
- **El talle escrito a mano cuenta para la tabla (13-nov-2026, gax: «le pongo el 44 y ahí sí coincide con la tabla 2, pero no lo toma»).** Al revisar qué tablas sirven (y el aviso «la etiqueta dice … pero sus talles no siguen esa tabla»), el talle de Shopify escrito a mano para un US reemplaza lo que dicen la nota y los SKU para ese US. Así, si el proveedor informa mal el AR y la persona escribe el correcto, deja de avisar y la tabla que coincide queda elegida (ver el punto 4 de abajo). Test en `cargaDistrinando.test.ts`.
- **Talles corridos: se RENOMBRA el talle, el SKU no se toca (13-nov-2026, gax, Nano Classic RBK110S232647: «el SKU manténelo, pero el talle que está en Shopify hoy lo convertís al talle que yo te voy a escribir»).** Reemplaza lo del mismo día de cambiarle el SKU al talle elegido a mano (gax lo rechazó). Distrinando informó mal las tablas: en Shopify el 44 tenía «-11», el 46 «-12», el 46.5 «-12.5» y el 47 «-13», y en la caja US 11 = 43 y US 12 = 44 (tabla 2). Reglas (`talleFinal` en `cargaDistrinando.ts`): 1) talle escrito a mano para un US → la variante con el SKU del proveedor de ese US (código-US) pasa a llamarse así: misma variante, mismo SKU, stock, precio y costo; no se crea otro talle. 2) Si ese US no tiene variante con su SKU, suma en el talle escrito si existe o lo crea con el SKU del proveedor, como antes. 3) Nunca se pisa un talle que queda: si el escrito lo tiene otra variante que no se mueve, ese US suma ahí con el aviso «ojo: ese talle tiene el SKU del US …» y su talle no cambia (caso Club C Cardi US 5 → 38). Dos US al mismo talle bloquea. 4) Tabla: con talles escritos a mano y UNA sola tabla que coincide, viene elegida («(recomendada)», aviso). La tabla que ya tiene el producto viene elegida solo si sus talles ya la siguen. Lo que manda para elegir una tabla: lo escrito a mano y el AR de la nota de lo que llega SIN variante con SKU del proveedor; la nota de US que no llegan no cuenta. Le tiene que estar cada US que hace falta y cada US con SKU del proveedor en Shopify. 5) Con una tabla elegida, las demás variantes con SKU del proveedor (que no se escribieron a mano) pasan al talle de la tabla (Nano Classic: 46.5 → 45 y 47 → 45.5); la opción dice «(corrige N talles)». Si eso pisaría un talle que queda (por ejemplo, un EAN que no se sabe qué US es), esa tabla no se puede elegir. Una tabla que corrige talles nunca se elige sola sin talles escritos (la MUJER de la Club C Cardi renombraría 36.5 → 34.5: el SKU de Cardi trae el talle UK). 6) Vista previa: «(hoy 44)» al lado del talle, la lista «Talles que se renombran en Shopify (mismo SKU y stock)» y la confirmación «renombrar talle …». 7) Ejecución (`renombrarTalles` en `cargaFamily.ts`), ANTES del precio y el stock: relee el producto (si un talle o su SKU cambió, o quedarían dos talles iguales, no renombra nada); renombra por tandas con `productVariantsBulkUpdate` (`optionValues`), cada tanda solo con nombres libres (el 46 → 44 espera al 44 → 43); un intercambio (44 ↔ 43) pasa por «44 (cambiando)»; después ordena los talles. Si una tanda falla o la respuesta no llega completa, se detiene: no cambia precio ni suma stock, libera la marca y dice qué ya quedó renombrado («armá la carga de nuevo»). Tests en `cargaDistrinando.test.ts` y `panelCarga.test.tsx`.
- `utils/cargaDistrinando.ts`, `utils/talleDistrinando.ts`, `PanelCarga.tsx` (`TablaTalle`, `DestinoTalle`), tests `cargaDistrinando.test.ts`, `talleDistrinando.test.ts`, `panelCarga.test.tsx`. Verificar tipos con `npx tsc --noEmit -p tsconfig.app.json` (el `tsconfig.json` raíz solo tiene referencias y no revisa nada).

- **Las tarjetas de Trello avanzan solas (14-nov-2026, gax: «que haga todo automático, que no haya un botón»).** Tres etapas: pedidos pendientes («PEDIDOS PENDIENTES» / «PENDIENDE DE INDUMENTARIA/CALZADO») → «RECIBIDO / CONTROL / CARGA» → «FINALIZADO» o de vuelta a pendientes de indumentaria/calzado. Al subir la factura (o encontrar o tildar su nota), la tarjeta de cada nota que está en pendientes pasa a «RECIBIDO / CONTROL / CARGA». Al cerrarse la entrega (terminó la carga, «no llegó» del último artículo o «Dar por cerrada»): si llegó todo lo de TODAS las notas de la tarjeta (`consejoNota` = finalizar) → «FINALIZADO»; si llegó una parte → «PENDIENDE DE INDUMENTARIA/CALZADO»; si no llegó nada, no se mueve. Solo se mueve desde pendientes o RECIBIDO (una tarjeta que alguien puso en otra lista, o ya finalizada, no se toca) y nunca se archiva, borra ni edita. Las listas se buscan por nombre (RECIBIDO + CONTROL o CARGA; FINALIZ; PENDIEN + INDUMENTARIA o CALZADO); si falta una o hay dos parecidas, avisa para moverla a mano. «RECIBIDO / CONTROL / CARGA» cuenta SIEMPRE como lista de notas (aunque se hayan elegido otras): la nota sigue abierta mientras se carga; «RECIBIDOS» a secas no. Lo que movió (o por qué no pudo) aparece en los avisos de la pantalla y se anota dónde quedó la tarjeta (`cf:{proveedor}:tarjetas`). `POST /api/trello` `accion: 'mover'` (`moverTarjeta` en `server/trello.js`: tarjeta y lista del tablero de compras, lista no archivada, la tarjeta queda arriba), solo sesión humana y mismo origen. `movimientosTarjetas` / `listaRecibido` / `listaFinalizado` en `listasTrello.ts`, `avanzarTarjetas` en `ControlFacturas.tsx`, tests en `listasTrello.test.ts` y `server/trello.test.js`. Las tarjetas que ya estaban en otra etapa antes de este cambio no se mueven hasta que pase algo en su entrega.

- **Notas de la entrega, más cortas; sin «Descargar planilla marcada» (16-nov-2026, gax: «tiene demasiada información que no se llega a leer… descargar planilla marcada ya no lo necesito, quiero que lo haga automáticamente la app»).** El recuadro «📥 Planilla para Trello con lo que llegó en verde» pasó a «🗂️ Notas de pedido de esta entrega» (`NotasEntrega` en `ControlFacturas.tsx`): por nota, una línea con N°, tarjeta y cómo quedó («✅ Pedido completo…» / «Entró toda la indumentaria…»), debajo adónde va la tarjeta («Al cerrar la entrega, la app pasa la tarjeta a «FINALIZADO»» o «La tarjeta ya está en…») y hasta 3 faltantes; lo que llegó talle por talle queda plegado. Se sacó el botón de descarga de la pantalla; `marcarPlanilla`, `nombreArchivoPlanilla` y sus tests se conservan (vuelven desde el historial si se piden). La lectura del verde de las planillas sigue igual.

- **Resultado de la carga, ordenado (16-nov-2026, gax: «que quede visualmente más ordenado, que se vean las unidades que realmente se cargaron y se pasaron de sucursal»).** Al terminar una carga (iD, Distrinando y Family) ya no sale la lista de textos largos: sale `ResultadosCarga.tsx`, una tabla con una fila por artículo (código y nombre · talle por talle «+3 (0 → 3)», «alta en la sucursal» o «talle nuevo» · unidades · ventas de iD pasadas a Martínez, talle ×n y orden · precio y costo cambiados · estado), totales arriba y abajo, y debajo de cada fila lo que no salió bien. Solo cuenta lo que Shopify confirmó: `ejecutarCargaFamily` devuelve `detalle` (`DetalleResultado`: `sumados`, `pasadas`, `precio`, `costos`, `notas`) además del `mensaje` de siempre, que se sigue guardando en el registro de cargas. `pasarVentas` devuelve por código el texto, las ventas pasadas y los avisos. Los movimientos de Trello siguen en los avisos de abajo. Tests `resultadosCarga.test.tsx` y `cargaId.test.ts`.

- **Aviso de carga a administración y comentario en Trello (16-nov-2026, gax: «que la app cargue la carga en Trello y avise a administración; tiene que ser un mail»).** Al terminar una carga de iD o Distrinando que sumó algo: 1) la app deja AUTOMÁTICAMENTE un comentario en la tarjeta de Trello de cada nota de la entrega con lo cargado (unidades por artículo y talle, ventas pasadas, factura, remito, monto, observaciones y lo que quedó para revisar); 2) aparece el recuadro «Avisá a administración la carga» con el mail escrito, con las columnas de la planilla «CONTROL INGRESO MERCADERIA» (FECHA = fecha de la factura, PROVEEDOR DISTRINANDO / ID CONVERSE / ID LE COQ, N° FACTURA, N° REMITO, MONTO = total de la factura, OBSERVACIONES «ok» / «Facturado más caro ($ … de más)» / «Facturado sin pedir», CARGA STOCK = hoy) y el detalle de lo cargado. gax eligió que la app NO lo envíe sola: se abre en Gmail o en el programa de mail y la persona lo manda. El destinatario se carga una vez en ese recuadro y se guarda en la base (`cf:config` campo `mailsAdmin`, acción `guardarMailsAviso` con `tipo: 'admin'`), nunca en el código (repositorio público). Comentario: `POST /api/trello` `accion: 'comentar'` (`comentarTarjeta` en `server/trello.js`: tarjeta del tablero de compras, no archivada, hasta 8000 caracteres; solo sesión humana y mismo origen). Si Trello falla, se avisa y la carga queda igual. `utils/avisoAdmin.ts`, tests `avisoAdmin.test.ts`, `server/trello.test.js`, `server/control-facturas.test.js`. No escribe en la planilla de Google (no hay conexión con Google Sheets).

- **Fila en la planilla de ingreso (16-nov-2026, gax eligió «Sí, con Apps Script»).** Al terminar una carga de iD o Distrinando que sumó algo, la app agrega SOLA la fila de la factura al final de la planilla de Google «CONTROL INGRESO MERCADERIA»: FECHA (de la factura), PROVEEDOR (DISTRINANDO / ID CONVERSE / ID LE COQ), N° FACTURA («FAC.OK - número» si las observaciones dan ok, si no «FAC. - número»), N° REMITO, MONTO (total de la factura), OBSERVACIONES («APP - ok» / «APP - Facturado más caro …»), CARGA STOCK (hoy). No escribe MARKET PLACE. La escribe un Apps Script pegado en la planilla (`automation/planilla-ingreso.gs`, sin claves): busca la hoja y las columnas por el encabezado de la fila 1 (hay una columna oculta entre OBSEVACIONES y CARGA STOCK), agrega debajo de la última fila con FECHA, copia el formato (color) de la última fila del mismo proveedor y pinta OBSERVACIONES en naranja si hay algo para revisar. Si el N° de factura ya está en la planilla, no la repite (otra carga de la misma entrega). El mail a administración y el comentario en Trello siguen igual. `server/planilla.js` + `api/planilla.js`: solo sesión humana y mismo origen, valida la fila (fechas dd/mm/aa, nada que empiece con = + - @), manda la clave al script en el cuerpo. **Configuración (una vez):** en la planilla, Extensiones → Apps Script, pegar el archivo, ejecutar `crearClave()` (la clave queda en las propiedades del script y se ve en el registro), Implementar → Aplicación web, ejecutar como «Yo», acceso «Cualquier usuario»; en Vercel `PLANILLA_URL` (la dirección que termina en /exec) y `PLANILLA_SECRETO` (la clave). Botón «Probar la conexión» en Notas de pedido → «📊 Planilla de ingreso». Sin configurar, la carga avisa y sigue. Si se cambia el código del script, hay que hacer «Implementar → Gestionar implementaciones → editar → Nueva versión» para que tome efecto. **Si quien lo publica no es dueña de la planilla** (16-nov: wandalemma@indy.com.ar es Editor, la dueña es otra cuenta, y Google daba «Se produjo un error» al implementar el script pegado en la planilla), se usa un proyecto PROPIO en script.google.com con la propiedad `PLANILLA` = ID de la planilla (lo que va entre /d/ y /edit); `libro()` abre la planilla por ese ID y, sin la propiedad, usa la planilla donde está pegado. El ID no va al repositorio (la planilla se puede editar con el enlace). Tests `server/planilla.test.js` y `avisoAdmin.test.ts`.

- **Family también va a la planilla de ingreso (16-nov-2026, gax: «lo de Family igual se sube al Excel?», con captura de las filas que anotaban a mano).** Al terminar la PRIMERA carga de una entrega de Family que sumó algo, la app agrega la fila como las de antes: FECHA = fecha de la planilla de entrega, PROVEEDOR «Familyarg», N° FACTURA vacío (Family no factura), N° REMITO, MONTO vacío, OBSERVACIONES «APP - ok» (solo se carga si la planilla coincide con el remito), CARGA STOCK hoy; el color es el de la última fila de Familyarg. Las cargas siguientes de la misma entrega no la mandan otra vez. El Apps Script, sin N° de factura, no la repite si ese N° de remito ya está en la columna N° REMITO (hace falta pegar el código nuevo y «Nueva versión» si ya estaba implementado; mientras tanto, la app igual manda una sola fila por entrega). Remito sin número: no se agrega y se avisa. Sin mail a administración ni comentario en Trello para Family. `filaPlanillaFamily` en `avisoAdmin.ts`, `anotarFamily` en `ControlFamily.tsx`; `validarFila` acepta factura vacía solo con remito y número = remito. Tests en `avisoAdmin.test.ts` y `server/planilla.test.js`.
- **Family: tarjeta de Trello en FINALIZADO con remito y planilla (16-nov-2026, gax: «que cree la tarjeta de Trello y la mande a finalizada con remito y planilla»).** Family no tiene nota de pedido en Trello. Con la PRIMERA carga de una entrega que sumó algo (junto con la fila de la planilla), la app crea la tarjeta «Family - Remito 0001-00002716 - 11/11/26» (fecha de la planilla de entrega; sin N° de remito, «Family - Entrega - …») arriba de la lista «FINALIZADO» (`listaFinalizado`; si no hay una sola, avisa), con la descripción de lo que llegó (artículos, unidades y talles, cortada con aviso si es muy larga) y la fecha de carga. Le adjunta la planilla de entrega (Excel tal cual, o fotos/PDF; «Planilla de entrega 11-11-2026.xlsx») y las fotos del remito («Remito 0001-00002716 (1).jpg», achicadas a 2000 px). Los archivos NO se guardan en la base: solo se adjuntan los subidos en esa pantalla sin recargar; si faltan, se avisa y en la entrega aparece la parte «Trello» con «📎 Planilla» y «📎 Remito» (con confirmación) y «🗂️ Ver tarjeta». Si ya hay una tarjeta abierta con ese nombre en el tablero, se usa esa (no se crea otra ni se mueve); un adjunto con el mismo nombre no se sube otra vez. `POST /api/trello` `accion: 'crear'` (`crearTarjeta` en `server/trello.js`: lista abierta del tablero de compras, nombre ≤ 200, descripción ≤ 4000; solo sesión humana y mismo origen). `adjuntarArchivo` ahora acepta también Excel (.xlsx/.xls) además de PDF/JPG/PNG. Necesita el TRELLO_TOKEN con escritura. `utils/trelloFamily.ts`, `archivosFamily` / `crearEnTrello` / `listasDeTrello` en `entregasUi.ts`, `tarjetaFamily` en `ControlFamily.tsx`; tests `trelloFamily.test.ts` y `server/trello.test.js`.
- **Mensaje para pagos / administración: solo informa (16-nov-2026, gax: «no la vamos a reclamar… tiene que informar qué se encontró… y que no manden algo que no se pidió»).** `mensajePagos` ya no dice «❌ NO COINCIDE, RECLAMAR» ni «Pedir nota de crédito»: el encabezado dice «⚠️ NO COINCIDE CON LA NOTA DE PEDIDO» y las diferencias van como información. Primero, aparte, «Vino algo que no se pidió:» (FACTURADO SIN PEDIR, código que no está en ninguna nota, DOBLE COBRO, talles no pedidos); después «Otras diferencias encontradas:» (precio, otra nota, faltante, remito, cuentas, adelanto). `motivoInformativo` saca las indicaciones («Pedir nota de crédito…», «: revisar», preguntas) y también se usa en las OBSERVACIONES de la planilla. El «Texto de reclamo» al proveedor y el semáforo de la pantalla no cambian. Test «mensaje a administración» en `controlFacturas.test.ts`.
- **Mail de carga a administración, escrito (16-nov-2026, gax: «antes se mandaba la factura con el remito y el OK de la carga… tiene que ser más como una información… copiar el Excel es como…», con captura del mail «Fac. OK ID» que mandaba el depósito pegando filas del Excel).** `textoAvisoAdmin` ya no lista las columnas de la planilla («FECHA: …», «CARGA STOCK: …»): escribe el aviso en texto. Asunto «Fac. OK ID - 0011-…» (o «Fac. Distrinando - … (con diferencias)»). Cuerpo: «Les informo que llegó y se cargó en stock la mercadería de la factura N de PROVEEDOR del dd/mm/aa por $ … (remito …)». La fecha es la de la FACTURA; la de la carga va solo en la planilla. Después «La factura coincide con la nota de pedido: OK.» o las diferencias con `diferenciasInformativas` (igual que el mensaje para pagos: primero lo que no se pidió, sin reclamar), cuántas unidades se cargaron, «Detalle:» por artículo y «Para revisar:». El comentario de Trello y la fila de la planilla no cambian. Tests en `avisoAdmin.test.ts`.
- **«✉️ Mail a administración» en cada entrega (16-nov-2026, gax: «me gustaría tocar el botón y que se abra solo»).** Reemplaza al botón «📋 Mensaje para pagos»: abre Gmail con el mail ya escrito (`mailPagos`: asunto «Fac. OK ID - número» / «Fac. Distrinando - número (con diferencias)», «Hola,» … «Saludos.») y los destinatarios guardados para administración (`mailsAdmin`, los mismos del aviso de carga; sin guardar, se completan en Gmail). Al lado queda «📋 Copiar». `mensajePagos` ahora dice: factura con su fecha, remito, total y vencimiento; pedido, unidades y entrega completa o parcial; «✅ Coincide con la nota de pedido: OK.» o «⚠️ Diferencias con la nota de pedido:». Solo van las diferencias que le importan a administración (`PARA_ADMIN`: facturado sin pedir, doble cobro, talles no pedidos, remito con otras cantidades, cuentas) y el precio artículo por artículo (facturado a … con …%, en el pedido … con …%, neto de más o de menos, y el total de más con impuestos). Lo interno del control (OTRA NOTA, FALTANTE, ADELANTO, otro N° de remito) NO va: con eso solo, es OK. Tests en `controlFacturas.test.ts`.

### Foto obligatoria en los productos nuevos (4-dic-2026, gax: «cuando detecte que es un producto completamente nuevo, exija sí o sí agregar fotos… y que no deje terminar la carga si no se agregan»)
- Hay foto obligatoria en dos lugares: la carga de entregas y «Crear los nuevos» de Sincronización.
- En la vista previa de la carga de entregas (Distrinando, Target, Family, Ullua, Reef y los que usen `crearAlta`), cada artículo cuya opción elegida es «Crear producto nuevo» muestra «📷 Agregar foto» (`FotosAlta` en `PanelCarga.tsx`; en Target por colores, uno por cada color NUEVO). Sin al menos una foto ese producto NO se carga: `accionesElegidas` lo saltea (por colores, si falta la foto de un color nuevo no se carga ninguno), abajo del botón de confirmar se avisa cuál falta (`fotosFaltantes`) y `crearAlta` se niega igual si llega sin fotos. El resto de la entrega se carga.
- Solo pide foto lo que la carga ya decidió crear, con la búsqueda de siempre de cada proveedor (código en SKU/etiquetas; Family, parecido por nombre a elección; Target, etiqueta «Target»). Reposiciones, talles nuevos de un producto que existe, colores de Target que ya existen y toda la carga de iD (no crea productos) NO piden foto, aunque el producto de Shopify no tenga foto.
- Cada foto se sube apenas se elige: el navegador la achica (2048 px, JPG) y `api/foto-producto.js` + `server/fotos.js` la suben a un lugar temporal de Shopify (`stagedUploadsCreate`, resource IMAGE, POST, API 2026-07) y devuelven `resourceUrl`. Solo sesión humana y mismo origen (el bot no entra); solo JPG/PNG/WEBP verificados por sus primeros bytes, hasta ~3 MB; errores con mensajes fijos. Al confirmar, `productSet` crea el producto con `files` (originalSource = resourceUrl, contentType IMAGE, alt = título), hasta 6 fotos (`MAX_FOTOS_PRODUCTO`). Las fotos quedan solo en la pantalla: si se recarga la página hay que elegirlas de nuevo (lo temporal que no se usa lo borra Shopify).
- **Sincronización → «Crear los nuevos» (gax: «iD sí puede llegar a crear productos nuevos… todos pueden llegar a crear»).** Vale para todas las marcas (iD crea sus productos nuevos desde acá). Cada producto tildado de la lista muestra «📷 Agregar foto» (`FotosAlta` compacto, `fotosNuevos` en `App.tsx`, por código). Un tildado sin foto no se crea: se avisa en naranja arriba de los botones y `createProducts` (7.º parámetro `fotos`, por `coditm`; `MatrixProduct.coditm`) lo saltea y dice «Sin foto, no se crearon: …». «Crear 1 de prueba» crea el primero tildado CON foto. Volver a analizar borra las fotos elegidas. El CSV de nuevos (matriz) no cambia (Shopify toma las fotos aparte). Tests `fotoSincronizacion.test.ts`; las pruebas viejas de altas por Sincronización usan `__tests__/fotosPruebaSync.ts`.
- **Etiqueta «PENDIENTE DE FOTOS» (7-dic-2026, gax: «que la app lo etiquete como producto pendiente de fotos… así yo puedo crear un modo y que esto nos avise por mail»).** Todo producto que la app crea nuevo lleva al final la etiqueta `PENDIENTE DE FOTOS` (`ETIQUETA_PENDIENTE_FOTOS` / `conPendienteDeFotos` en `fotosProducto.ts`, sin repetirla): altas de la carga de entregas (`crearAlta`), «Crear los nuevos» de Sincronización (`createProducts`) y los colores nuevos de «Separar por colores» de Target (`coloresTarget.ts`). La foto obligatoria es la del depósito; las definitivas se cargan después y quien las carga saca la etiqueta a mano. El aviso por mail lo arma gax en Shopify (Flow), no la app. «Crear artículo» también la lleva. Reposiciones y talles nuevos de un producto que existe no. No etiqueta productos ya creados.
- Puede necesitar el permiso **`write_files`** en la app de Shopify: sin él, la subida avisa «hay que agregarle el permiso write_files» y el producto no se crea.
- Tests `fotoObligatoria.test.ts`, `fotoSincronizacion.test.ts`, `server/fotos.test.js`, `panelCarga.test.tsx`. Las pruebas que no son sobre fotos cargan con una foto de prueba (`__tests__/fotosPrueba.ts`).

### Le Coq: talle con la cantidad pegada en la foto del remito (9-dic-2026, gax, factura iD 0016-00006545)
- La lectura de la foto devolvió los talles como «39/4», «48/1» (talle/cantidad pegados) y la carga de iD marcaba todo en rojo «no existe el talle 39/4», sin aplicar el −1 de calzado de Le Coq (gax: «que sea automático… me parece demasiado que aparezca así rojo»). gax pidió el arreglo **solo para Le Coq**: `sinCantidadPegadaLeCoq` (`cargaId.ts`, en `planCargaId`) separa el talle si TODOS los productos del código son Le Coq, el número de después de la barra es la cantidad del talle y lo de antes es un talle común (número o letras): «39/4» con 4 → 39 → 38 en Shopify. «C6/7» u otros no se tocan. La firma «una sola vez» sigue usando el remito tal cual. La lectura de la foto no cambia (Converse, Distrinando y Target siguen igual). Test en `cargaId.test.ts`.
- **También en el control y el mail (9-dic-2026, gax: «el mail que copié no dice lo mismo»):** en esa factura el control y el mail a administración decían «TALLES: llegaron talles que no se pidieron: 2210739 talle 39/1…» (17 talles falsos). `ajustarRemito` separa el talle con `talleSinCantidadPegada` (la misma regla que la carga) cuando el código es de Le Coq (L + 2 letras + números, 7 números, o está en una nota cuyo nombre dice Le Coq). Así el checklist ya llega con «39» y la firma de las cargas nuevas usa el talle separado (las ya cargadas se encuentran por factura y código, no cambian). Converse sigue igual. Test en `controlFacturas.test.ts`.

### Fecha de ingreso de la mercadería (21-nov-2026, gax: «la primera fecha tiene que ser la fecha de entrega… y la última la fecha en la que lo estás haciendo»; caso Target: factura del 16/11 que entró el miércoles)
- La planilla de ingreso ya no lleva en FECHA la fecha de la factura: lleva el **día que entró la mercadería**. CARGA STOCK sigue siendo el día de la carga. Vale para iD, Distrinando, Target, Family y Ullua.
- El servidor anota `subida` (ISO) la primera vez que se guarda una factura, un remito o una entrega de Family/Ullua, y la conserva al volver a guardar (volver a leer la foto, corregir el remito). `ingreso` (AAAA-MM-DD) es el día escrito a mano: acción `guardarIngreso` {facturaId, fecha} (vacío = borrarlo), en la factura (iD, Distrinando, Target) o en la entrega (Family, Ullua).
- `fechaIngreso` (`avisoAdmin.ts`): lo escrito a mano; si no, el primer día (Argentina) en que se subió la factura o el remito; para entregas de antes del cambio, el de la última vez que se guardó el remito; y si no hay nada, la fecha del papel. En cada entrega se ve «📅 La mercadería entró el [fecha]» (Family/Ullua: «entró el» al lado de la fecha de la planilla) para corregirla ANTES de cargar, porque la fila de la planilla se agrega sola al cargar.
- En la app, el día se elige en dos lugares de cada entrega (los dos guardan lo mismo): «📅 La mercadería entró el …» debajo de los papeles y «📅 Entró el …» al lado del botón «✉️ Mail a administración». No se escribe en el mail: el mail ya sale con la fecha elegida.
- El mail a administración después de la carga dice «Entró el dd/mm/aa y se cargó en stock el dd/mm/aa.» (la fecha de la factura sigue en la frase de la factura); el «✉️ Mail a administración» de cada entrega agrega «La mercadería entró el …»; el comentario de Trello dice «ENTRÓ: …».
- Apps Script: las celdas FECHA y CARGA STOCK van con formato `dd/mm/yy` (las primeras filas de Target salían 16/11/2026 porque no había fila de Target de dónde copiar el formato). Hay que pegar el código nuevo y «Nueva versión».
- Tests en `avisoAdmin.test.ts`, `controlFacturas.test.ts` y `server/control-facturas.test.js`.

### Planilla de ingreso: solo diferencias reales (25-nov-2026, audios del depósito: «hay mucha franja naranja»)
- Caso factura 0011-00140160: la foto del remito (girada, con reflejo) se salteó el primer renglón, 10027339A03 (1 pantalón). El depósito lo tenía y lo cargó (la carga lo arma con lo facturado y los talles de la nota), pero la planilla anotó «REMITO: facturaron más de lo que dice el remito… · FALTANTE: CTO0226101 (pedido 8, facturado 6…)» en naranja.
- La planilla y el mail a administración ya no llevan lo interno del control: FALTANTE (lo que falta entregar de la nota), OTRA NOTA, ADELANTO, INCOMPLETA ni el aviso de otro N° de remito (`motivosParaAdmin`, `INTERNO` en `avisoAdmin.ts`). Sin nota, más caro o sin pedir siguen igual; si no hay nada de eso, solo «REMITO: facturaron más…» y DOBLE COBRO (`GRAVE`).
- Un artículo que la foto del remito no trae completo, pero que se CARGÓ en Shopify por lo menos con lo facturado (carga «cargada» o «parcial», unidades sumadas), llegó: se saca de esa diferencia en la planilla, el mail y el comentario de Trello (`conLoCargado`). Lo que no se cargó o se cargó de menos sigue.
- La lectura de la foto del remito recibe los códigos de la factura (`esperados` en `/api/leer-remito`, `codigosEsperados` en `server/remito.js`, hasta 150, solo letras/números/.-/) solo para no saltearse renglones: no completa lo que no ve; un código que no encuentra va a «dudas».
- En la vista previa de la carga de iD, un artículo que el remito leído no trae dice «se arma con lo facturado… si la foto se salteó el renglón, corregí el remito en «✏️ Ver o corregir»; si no llegó, «Sacar de la carga (no llegó)»».
- Corregido de paso: `PARA_ADMIN` (botón «✉️ Mail a administración») no reconocía «REMITO: facturaron más…» ni «REMITO: llegó más…» (esperaba «:» después de la primera palabra); ahora entran, como dice la regla del 16-nov.
- Las filas ya escritas no cambian solas (el Apps Script solo agrega): se corrigen a mano en la planilla.
- Tests en `avisoAdmin.test.ts`, `cargaId.test.ts` y `server/remito.test.js`.

### Corregir la fila de la planilla de ingreso (25-nov-2026, gax: «podemos hacer que se corrija»)
- Caso: facturas iD 0016-00006434/6435/6439 quedaron en naranja en la planilla («Sin nota de pedido», «Facturado sin pedir») porque la nota de iD N° 00002641 (12/11, 66 u.) no estaba en Trello. Se subió después y el control quedó OK, pero el Apps Script solo agregaba filas.
- En cada entrega de iD, Distrinando y Target que ya tiene algo cargado en Shopify, al lado de «✉️ Mail a administración», «📊 Corregir en la planilla» arma la fila otra vez con el control de ahora y lo cargado guardado en la base (`resultadosGuardados` en `avisoAdmin.ts`, desde `cf:{proveedor}:cargas`: solo cargada/parcial, unidades por talle) y, con confirmación, cambia en la planilla SOLO N° FACTURA («FAC.OK - …» / «FAC. - …») y OBSERVACIONES de la última fila con ese N° de factura, con su color (ok = el color de la celda PROVEEDOR de esa fila; si no, naranja). No toca fechas, proveedor, remito ni monto, y no agrega filas. Family/Ullua no (sin factura).
- `POST /api/planilla` `accion: 'corregir'` (`corregirFila` en `server/planilla.js`), misma validación que anotar; el script responde `noEsta`, `sinCambios` o la fila con lo que decía antes. **Hay que pegar el código nuevo de `automation/planilla-ingreso.gs` y publicar «Nueva versión»**: el script viejo responde «Pedido inválido» y la app avisa que falta actualizarlo.
- Tests en `server/planilla.test.js` y `avisoAdmin.test.ts`.

### iD solo con el remito, precio de la nota de Trello (27-dic-2026, gax: «que tome solo con el remito», «que tome el precio del pedido que está cargado en Trello»)
- Solo iD (Converse y Le Coq). En «Nueva entrega» alcanza con la «2 · 📷 Foto del remito»: el botón dice «Controlar (solo remito)». Se guarda una factura con `soloRemito: true`, sin número ni renglones, id `R-{N° de remito}` (`entregaSoloRemito` en `utils/soloRemito.ts`); un remito ya subido no arma otra entrega.
- `analizarFacturas` arma los renglones con el remito y toma precio de lista, descuento y nombre de la nota elegida (notas exactas de siempre; las tildadas a mano mandan; los pedidos especiales también valen). No hay control de cuentas, doble cobro ni reclamo. Motivos: «SIN FACTURA:», «PRECIO DE LA NOTA:» (el artículo está en dos notas con precio distinto) y «LLEGÓ SIN PEDIR:».
- Carga: costo = lista de la nota − su descuento, con el margen, los packs y el promedio de siempre. Un artículo que no está en ninguna nota queda BLOQUEADO hasta que aparezca la nota o llegue la factura; los demás se cargan. Terminada la carga la entrega se cierra sola y dice «⏳ falta la factura».
- La factura se suma después a la MISMA entrega (misma id, así las marcas «una sola vez» siguen valiendo): se sube donde siempre y se reconoce por el N° de remito o por los mismos artículos y cantidades (`entregaDeFactura`; si no es claro, pregunta), o con «📎 Agregar factura (PDF)» en la entrega. Ahí se controla el precio contra la nota y, si algo ya cargado tiene otro costo (`preciosNota` guarda con qué se cargó), avisa «COSTO:…»: la app NO corrige el costo en Shopify, es a mano.
- Planilla de ingreso: sin factura no se agrega la fila; se agrega al sumar la factura, con CARGA STOCK = el día que se cargó (`diaDeCarga`). El mail después de la carga sale igual, «Ingreso ID - Remito … (sin factura)», y vuelve a aparecer con la factura. La factura se adjunta a Trello al sumarla.
- La escritura de un código ya cargado (O/0) no cambia por otra factura (`codigosCargados`). Tests `soloRemito.test.ts` y `server/control-facturas.test.js`.

### iD facturado más caro: observación, no reclamo (26-nov-2026, gax: «se factura al día de la fecha y si cambió el precio… es solamente para que sepa administración»)
- Solo iD (Converse y Le Coq). Lo facturado más caro que la nota de pedido ya no es «🟠 No coincide: reclamar»: es una observación (⚠️ amarillo), el renglón dice «⚠️ +$ … neto (precio del día)» y el motivo «PRECIO: … iD factura al precio del día: solo se informa a administración, no se reclama» (sin «Pedir nota de crédito»). No entra en `reclamo`. Con eso solo, la entrega se cierra sola al terminar la carga. `analizarFacturas(…, abiertas, { precioInforma })`, `precioInformativo` en el resultado; `ControlFacturas` lo pasa para `prov === 'id'`.
- Planilla de ingreso: OBSERVACIONES «APP - Con observaciones (diferencias de precio contra nota de pedido: $ … de más)», N° FACTURA «FAC. - …». Si es lo único observado (sin nota faltante ni facturado sin pedir), la fila lleva `aviso: true` y el Apps Script pinta la celda en amarillo (`#ffe599`) en vez de naranja. Hace falta pegar el código nuevo y publicar «Nueva versión»; con el script viejo el texto cambia igual y la celda queda naranja. El mail a administración sigue informando el precio artículo por artículo.
- Distrinando y Target sin cambios (siguen como diferencia a reclamar). Tests en `controlFacturas.test.ts`, `avisoAdmin.test.ts` y `server/planilla.test.js`.

### Family Black Friday: costo con PRECIO C/DESC (27-nov-2026, gax: «¿si está ese 35%, también toma el 15% adicional?»)
- La planilla de Family de Black Friday trae PRECIOXMAYOR (lista), DESC 35% y PRECIO C/DESC. Si existe la columna PRECIO C/DESC (o «PRECIO CON DESC»), el precio por mayor de la entrega es ESE, y el costo de los nuevos sale de ahí − 15% (12.675 → 10.773,75), con aviso. Sin esa columna, todo sigue igual (PRECIOXMAYOR − 15%). La lectura por foto recibe la misma regla.
- El precio de venta de los nuevos sigue siendo PRECIO PUBLICO de la planilla (en Black Friday, 25.350 = el promocional). Los productos que ya existen solo suman stock: precio y costo no se tocan.
- Test «Family Black Friday» en `cargaFamily.test.ts`.

### Family con el remito solo, sin planilla (19-dic-2026, gax: «que te dé las dos opciones… si cargás solamente los remitos, que igual te deje cargar»)
- Solo Family (Ullua, Reef y Servant ya son de un solo papel). En «Nueva entrega de Family» se puede subir solo la «2 · 📷 Foto del remito»: el botón dice «Controlar (solo remito)». La foto se lee con el lector de remitos de siempre y `entregaDeRemitoFamily` (`controlFamily.ts`) arma la entrega con los mismos códigos, talles y cantidades (junta un código repetido), sin nombre ni precios (el remito no los trae), y guarda ese remito como remito de la entrega, así el control da OK. La entrega lleva `soloRemito: true` (el servidor la guarda solo si viene en true) y la parte «Planilla» dice «sin planilla: N artículos del remito».
- Carga: la reposición SUMA el stock y deja precio y costo de Shopify como están (sin precios del papel no hay ajuste). Un artículo nuevo no se crea sin nombre ni precios: queda bloqueado con «No hay planilla…: escribilos en «✏️ Ver o corregir» de la planilla o subí la planilla». Al escribir nombre, por mayor y público ahí, se crea como siempre. Sin descripción no se buscan parecidos por nombre (solo por código). Sin fecha legible en el remito, la de hoy con aviso. Mail, planilla de ingreso y Trello como siempre (Trello no pide la planilla). Tests al final de `cargaFamily.test.ts` y `server/control-facturas.test.js`.

### Family: planilla y remito en PDF (19-dic-2026, gax: «tengo que poder subir archivos en PDF también… estos los tengo así digitales»)
- Solo Family. La planilla de entrega («DETALLE ENTREGA … .pdf», exportada desde Excel) se puede subir en PDF: se lee el TEXTO del PDF (pdf.js, sin IA ni costo) y cada texto va a la columna cuyo título le queda más cerca (centro contra centro; `tablaPdf` en `lectoresFacturas.ts`, `leerEntregaFamilyPdf` en `controlFamily.ts`), y de ahí sigue igual que el Excel (`leerEntregaFamily`: fecha «18-DIC-26», talles, TOTAL, precios). Probado con las dos planillas reales del 18-dic (Familyarg 10 artículos / 57 u., Brand + Family 10 / 34 u.): coinciden con el TOTAL impreso. Un PDF escaneado (sin el encabezado como texto) se pasa a fotos y se lee con IA como la foto.
- El remito también se puede subir en PDF (al crear la entrega, «📷 Subir foto o PDF» y «Volver a leer de la foto»): se pasa a fotos (hasta 5 páginas, `comoFotos` de `ControlFacturas`) y se lee como la foto. Ullua, Reef y Servant ya aceptaban PDF. Tests en `controlFamily.test.ts` (textos armados).

### Target (19-nov-2026, gax: «un nuevo proveedor que se llama TARGET… mandaron facturas de diferentes proveedores, pero una sola solapa que se llama Target»)
- Solapa «Target» en Control de entregas (`Prov` = `'target'`, en `PROVEEDORES` y `CARGAN` del servidor). Target factura con cuatro empresas del grupo: TARGET, TENDENCE, BAG COMPANY y ALL BRANDS. Todas van en la misma solapa; la empresa queda en `factura.emisor` (se ve en la entrega, va en la planilla de ingreso como «TARGET (BAG COMPANY)»; la propia Target, «TARGET»). Se identifican por NOMBRE: no poner CUIT en el código (repositorio público). Id de la factura `F-{empresa}-{número}`.
- **Factura en FOTO** (en papel): «1 · 🧾 Foto de la factura» acepta fotos o PDF (un PDF escaneado se pasa a fotos en el navegador, hasta 5 páginas). Se lee con `api/leer-remito` tipo `'factura'` (`normalizarFactura` en `server/remito.js`; usa la clave de Anthropic, se paga por foto). Formato: CANTIDAD · DESPACHO ADUANA · «código - descripción» · Unidad · P. UNITARIO · IMPORTE; pie con subtotal, bonificación % (una por factura: 10, 30 o 50), neto, IVA 21%, total; «P 2113xx» es el N° de pedido de Target (también en el remito). La columna DESPACHO ADUANA NO es el código. «A000300172534» → «0003-00172534». `facturaTargetDeFoto` (`utils/target.ts`) controla renglón, subtotal, bonificación y neto y avisa lo que no cierra; cada renglón lleva la bonificación del pie y su total es el neto.
- **Nota de pedido en PDF** («Detalle de solicitud» de la web de Target): desde Trello (los PDF de las tarjetas de pendientes; `pdfs` en `listarTarjetas`, `bajarAdjunto` devuelve el PDF tal cual, sin verdes; los PDF llamados «Factura …»/«Remito …» no son notas) o subida a mano («➕ Subir nota(s) PDF»). El navegador lo pasa a texto con pdf.js + `filasPdf` y lo lee `leerPedidoTarget` (N° de orden, fecha, «código - descripción», cantidad, precio unitario, «SKU: …»). Probado con la nota real Orden 46941: 39 artículos, $8.009.110. Los demás proveedores siguen solo con Excel.
- **Precio contra la nota por NETO** (`soloNeto` en la factura): la nota trae el precio YA con la promoción (riñonera 10.000 − 50% = 5.000) y sin el 10% de pago. Se compara lista − bonificación de la factura contra el precio de la nota: más caro = diferencia; igual o más barato = OK.
- **Carga en Shopify** (`utils/cargaTarget.ts`, `planCargaTarget`): lo que llegó (el remito) se SUMA en DEPOSITO MARTINEZ, con la misma vista previa, casillas sin tildar, confirmación y marca «una sola vez» de iD/Distrinando. Sin talles: un producto por código (los colores de la curva todavía no se sabe cómo vienen; gax: «no sabemos si vienen de diferentes colores»). Cantidad editable («u.»).
  - **Alta** (al empezar, ningún producto está en Shopify): título = descripción de la factura (editable; si dos artículos de la factura tienen el mismo nombre, se les agrega el código, con aviso), vendor = la marca del producto (`MARCAS_TARGET`: Alpine Skate, F Addict, Discovery, Reebok, NBA, Head, Trendy; otra → «Target» con aviso), tipo por la primera palabra (`tipoTarget`), etiquetas «Target» + código, SKU = código, opción `Title`/`Default Title` (`AltaFamily.opcion`), **precio = lista × 2** (gax: «x 2 mark up, calculando el margen con el precio sin el descuento»), **costo = lista − la bonificación de esa factura**, con centavos. Activo y en Point of Sale.
  - **Reposición**: solo productos con la etiqueta «Target». Costo nuevo (promedio ponderado si ya hay stock en Martínez, como iD). Regla de precio `AjustePrecio.regla = 'x2'`: está bien si el precio actual es al menos lista × 2; si no, hay que poner uno ≥ lista × 2 (`precioAEscribir`). Un producto con el mismo código SIN la etiqueta «Target» no se toca: el artículo queda bloqueado con aviso (agregarle la etiqueta o cargar a mano).
- **Margen según la factura, con piso del 50% (19-nov-2026, gax: «siempre por 2 el markup… el margen depende de la factura» y después «todos los que no lleguen al margen 50% vamos a hacerlos llegar»).** El precio es lista × 2; si con el descuento de ESA factura eso deja menos de 50% de margen (sin el IVA de la venta, como iD: precio ≥ costo × 2,42, en centavos), se sube al mínimo que llega al 50%, redondeado PARA ARRIBA a los $100 (`precioTarget(lista, bonificacion)` = máx(`listaX2`, `precioMinimo50(costo)`)). Margen de la lista × 2: 50% → 69,7% y 30% → 57,6% (quedan en lista × 2); 10% → 45,5% y 0% → 39,5% (se suben). Vale para altas y para el mínimo de la reposición (`sugerido`, con `ajuste.listaX2` para mostrar si se subió). La vista previa muestra el margen y, si se subió, «lista × 2 = … no llega al 50%: subido»; el aviso del plan dice qué pasa con esa factura. `margenTarget` / `precioMinimo50` / `listaX2` en `target.ts`.
- **Gorras y pilusos (19-nov-2026, gax: «si dice cap, vamos a ponerle la palabra gorra; y a los gorros ponele piluso»).** En las altas de Target, «Cap» del nombre va como «Gorra» y «Gorro» como «Piluso», en el título y en el tipo de producto (`tituloTarget`, `TIPOS` en `target.ts`). Solo palabras completas («Capa» no cambia). Igual «Matera» → «Bolso Matero» (título y tipo, como los que ya hay en la tienda). No renombra productos existentes.
- **Sin lo de iD en la solapa Target (19-nov-2026, gax: «acá no tiene que aparecer lo de ID porque es otro proveedor»).** Las tarjetas de iD de las listas de pendientes traen PDF (sus facturas FA…): en Target, un PDF que no es «Detalle de solicitud» se anota como «es un pedido de otro proveedor» (no se vuelve a bajar) y no se lista en «Lo que revisé en Trello»; solo se cuenta en una línea. El informe dice «con PDF» en Target. La nota de Target no se describe como indumentaria/calzado: «Entró una parte (N u.); faltan M u.» (`sinTipos` de `consejoNota`).
- **Colores (20-nov-2026, gax: «hay productos que vienen de diferentes colores… cada color se publique como un producto nuevo… que dé lo mismo que el total de las unidades que entraron»; caso Cap Reebok T3 60028, 16 u.).** Ni la factura ni el remito dicen los colores: en la vista previa de la carga, «🎨 Viene en varios colores» abre una fila por color (nombre + unidades, «＋ Agregar color», «Quitar», «Sin colores»). Cada color con unidades es un PRODUCTO APARTE: alta con título = nombre (editable, sin color) + color («Gorra Reebok T3 Negro»), SKU `código-COLOR` (`60028-NEGRO`, sin tildes, espacios → guion), etiquetas Target + código + color, mismo precio y costo de la factura. Un color que ya está en Shopify (producto de Target con SKU `código-COLOR`) SUMA stock ahí, con el costo de siempre; si su precio no llega al mínimo de esa factura, se pone el mínimo (como en las altas) y se avisa. La suma de los colores tiene que dar EXACTO lo que llegó (el remito o lo escrito en «u.»); si no, el artículo no se carga y dice cuántas faltan o sobran. Color vacío o repetido bloquea; color en 0 no se crea. Una sola marca «una sola vez» por código: todas las partes se cargan juntas; si un color falla y otros no, la marca queda «parcial» y se avisa cargar a mano lo que falta. Antes de crear cada color se revisa que no haya aparecido otro producto con el código (los de los otros colores no cuentan) y que el SKU del color esté libre. Un producto de Target sin color en el SKU no se toca. `ColorTarget`, `planCargaTarget(…, colores)`, `opcionColores`, `slugColor`/`nombreColor`/`colorDeSku` en `cargaTarget.ts`; `partes`/`tituloBase`/`conocidos` en `OpcionCarga`, grupos por código en `ejecutarCargaFamily`; `Colores` en `PanelCarga.tsx`. Tests en `target.test.ts` y `panelCarga.test.tsx`.
- **Separar por colores lo ya cargado (21-nov-2026, gax: «mi empleado cargó todo sin los colores… ¿borramos todo y volvemos a cargar?»; eligió un botón en la app).** En cada entrega de Target (también en «Cargadas y cerradas» → Ver), «🎨 ¿Algo vino en varios colores? Separarlo (ya cargado)» lista los artículos ya cargados. Al elegir uno, la app lee Shopify (productos con la etiqueta «Target» y SKU = código o código-COLOR; con el código y sin la etiqueta, no se tocan), muestra cómo está hoy y se escriben los colores con sus unidades, que tienen que sumar EXACTO lo disponible hoy en DEPOSITO MARTINEZ. No se borra nada ni se vuelve a cargar: el producto original pasa a ser el PRIMER color nuevo de la lista (título nombre + color, SKU `código-COLOR`, etiqueta del color; conserva fotos, historial y ventas sin preparar, con aviso), un color que ya existe solo cambia su stock, los demás se crean como en la carga (mismo precio, costo, marca y tipo; activos y en POS) y lo que no está en la lista queda en 0 (no se borra; el original sin usar: archivarlo a mano). Con confirmación. Orden: primero se BAJA el stock (con `changeFromQuantity` = lo leído; si cambió, no se hace nada), después título/SKU/etiqueta del original, los colores nuevos y al final se SUBE el stock de los colores que ya estaban: nunca hay más unidades a la venta que las que hay. Si algo falla, dice qué quedó hecho y qué hacer a mano; no reintenta. Para el título se agregó `productUpdate` a las funciones manuales de `/api/shopify` (solo sesión humana; el bot no). No escribe en la base ni cambia la marca de carga. `utils/coloresTarget.ts`, `src/SepararColores.tsx`, tests `coloresTarget.test.ts` y `server/access.test.js`. **Todos abiertos a la vez (24-nov-2026, gax: «es muy tedioso cerrar uno, después abrir otro»; factura 0003-00172533, 6 riñoneras de 12 u. cada una):** al abrir el apartado aparecen TODOS los artículos de la entrega, cada uno lee Shopify solo (lectura) y trae sus filas de colores. El que vino en un solo color se deja vacío y no se toca; el ya separado dice «ya está separado». Cada uno conserva «Separar solo este», y abajo un botón «Separar por colores los N completos» pide UNA confirmación con todos los pasos y los separa de a uno (uno que falla no frena a los demás; cada artículo muestra su resultado). Los incompletos (colores que no suman) se nombran y no se tocan. Test `separarColoresUi.test.tsx`.
- Lo que no coincide va en naranja, como iD. Mail a administración, comentario y adjuntos en Trello y planilla de ingreso: como Distrinando (las fotos de la factura van a Trello como «Factura …»). Pendiente: los colores dentro de la curva (cuando llegue mercadería con colores, ver cómo viene y si hace falta variante por color). Tests `target.test.ts`, `avisoAdmin.test.ts`, `server/remito.test.js`, `server/trello.test.js`, `server/control-facturas.test.js`.

### Ullua (19-nov-2026, gax: «quiero sumar Ullua… es marketplace… es igual que Family prácticamente»)
- Solapa «Ullua (Thrasher, Spitfire, DTS)» en Control de entregas (`Prov` = `'ullua'`, en `PROVEEDORES` y `CARGAN` del servidor). Es la MISMA pantalla que Family (`ControlFamily` con `prov="ullua"`, configuración `CONFIG`), con su base propia `cf:ullua:*`. Stock en la sucursal **ULLUA (Thrasher - Spitfire - DTS)** (`SUCURSAL_ULLUA`, se compara con `mismaSucursal`). Lógica en `utils/ullua.ts` (`ULLUA`, un `Marketplace` como `FAMILY` en `cargaFamily.ts`).
- **Un solo papel por entrega:** a veces trae REMITO y a veces FACTURA (gax: «en realidad tendría que traer solo el remito»). Se sube la foto (o PDF, que se pasa a fotos) y se lee con `/api/leer-remito` tipo `'ullua'` (`ESQUEMA_ULLUA` / `normalizarUllua` en `server/remito.js`): tipo, número, fecha, remito que menciona la factura, renglones (código, descripción COMPLETA con la curva, cantidad, precio, total), subtotal, IVA, total. Queda en la entrega como `documento` {tipo, numero, remito, total}. No hay paso de remito aparte (`sinRemito` en `controlarEntregaFamily`).
- **IVA:** el REMITO trae el precio CON IVA (se divide por 1,21); la FACTURA, SIN IVA (el 21% está en el pie). En la factura se controla subtotal = suma de renglones, IVA = 21% y subtotal + IVA = total; en los dos, cantidad × precio = total del renglón. Lo que no cierra va a las dudas.
- **Curvas:** el código terminado en C después de un número (580580C, 5101-A80C) es una curva y su precio es el de la curva ENTERA: precio c/u sin IVA = precio de la curva (÷ 1,21 si es remito) ÷ unidades de la curva, con centavos. La curva viene en la descripción («CURVA S1 M2 L3 XL2», también «1S 2M 3L 2XL»). Curvas conocidas (`CURVAS_CONOCIDAS`, de las listas STOCK DISPONIBLE, DTS y GOOD que mandó gax): S1 M2 L3 XL2 (la de siempre), S2 M2 L2 XL2 (mujer: WOMAN/WOMEN/MUJER), S1 M2 L2 XL1 (Good), S1 M3 L3 XL2 (boxer), S2 M2 L2 XL1 XXL1 (jogging). El papel corta la descripción: una curva cortada («CURVA S1 M2 L3 X», o «S1 M2 L3» que es el principio de una conocida) se completa con la conocida que empieza igual; sin curva escrita, en remeras/buzos/musculosas/camisas se usa la de siempre (mujer: S2 M2 L2 XL2). Las dos cosas se AVISAN en las dudas. Si no hay una sola curva posible, o es medias/accesorio sin curva, no se adivina: sin talles y bloqueado hasta escribirlos en «✏️ Ver o corregir». Código sin C = unidad suelta, sin talles.
- **Costo y precio** (gax eligió el 19-nov «sin IVA y menos 15%», como están en Shopify): costo = c/u sin IVA − 15% (`costoUllua` = `costoFamily`). Los nuevos se crean con precio = c/u × 2 al 999 más cercano (`precioUllua`: 50.000 → 99.999; 20.000 → 39.999), que se PUEDE CAMBIAR en la vista previa (`precioEditable` de `AltaFamily`, componente `PrecioAlta` en `PanelCarga`; vacío o inválido = el sugerido). Ejemplos: remito 484.000 la curva de 8 → 50.000 c/u, costo 42.500; factura 160.000 la curva de 8 → 20.000 c/u, costo 17.000.
- **Shopify:** SKU = código sin la C ni guiones + talle (580580S, 5101A80XL); etiqueta = el código tal cual. Se reconoce un producto por SKU (`skuEsDeUllua`: el código sin la C y nada más, o un talle, o la C seguida de un separador; 5101 no es de 510101S) o por etiqueta igual al código (con o sin guion). No se busca por nombre. Altas: título «Tipo Marca Modelo [Mujer] Color» (`tituloUllua`: «SP HOODIE OG CLASSIC MELANGE» → «Buzo Spitfire OG Classic Gris Melange»), vendor por la sigla (TH → THRASHER, SP → Spitfire, GOOD/GOD → Good, DTS, PIZZA → Pizza; otra → «Ullua» con aviso), tipo por la prenda, etiquetas código + Indumentaria/Ropa + tipo + marca, activos y solo en Point of Sale. Reposición: SUMA en ULLUA; los precios de lo que ya existe no se tocan, pero se avisa si el costo de Shopify no es el que da este papel (`costoEsperado`).
- Planilla de ingreso: proveedor «ULLUA»; con remito, el N° y el total del remito; con factura, «FAC.OK - número», el remito que menciona y el total (`filaPlanillaFamily` con `proveedor`, `factura`, `monto`). Tarjeta de Trello en FINALIZADO «Ullua - Remito …» o «Ullua - Factura …» con las fotos del papel. Registro de cargas: «Ullua», sin factura si trajo remito. Tests `ullua.test.ts`, `server/remito.test.js`, `server/control-facturas.test.js`. Pendiente: confirmar con la primera entrega real los títulos y la curva de los artículos sin curva escrita.
- **Colores escritos a mano (18-dic-2026, gax, remito 0001-00007728: «DTS MUSCULOSA LISA» 7654, 140 u., todos los colores con el mismo código).** gax escribe a mano en el remito los colores por bloque: «DAMA 60», curva «1 2 2 1» sobre «S M L XL», y «Blanco (2), Amarillo 1, … Negro 3»; abajo «Hombre 80», curva 1 2 3 2, «Negro 3, Blanco 3, Rojo 1, Azul celeste, Verde, Amarillo». Solo Ullua (gax: «por el momento solo con Ullua»). La foto lee esas notas en `grupos` del renglón (`ESQUEMA_ULLUA`, `gruposUllua` en `server/remito.js`: grupo mujer/hombre, curva «S1 M2 L2 XL1», total del bloque, colores con sus curvas; sin número = 0). `repartirColoresUllua` (`ullua.ts`) cambia el renglón por un renglón por color: código `7654-NEGRO` (hombre) o `7654-NEGRO-MUJER` (DAMA/MUJER), talles = curva del bloque × curvas del color, mismo precio c/u (÷ 1,21 si es remito; ÷ unidades de la curva si el código es de curva). Un color sin número cuenta 1 curva solo si así da justo el total escrito del bloque (o, sin total, lo del papel), con duda; gax confirmó que esos tres de hombre son 1 cada uno. Siempre deja una duda «lo repartí por los colores escritos a mano… revisalo». Si la curva no se entiende, un bloque no da su total o los colores no suman lo del papel, NO reparte: deja el renglón original con la duda y la lectura. Cada color es un producto aparte: título `tituloColorUllua` («Musculosa DTS Lisa Mujer Verde Militar»; mujer sale del código), SKU `7654-NEGRO-MUJER-S` (gax eligió el formato; `skuUllua`), etiquetas código del color + el código solo (7654) + las de siempre; se reconoce solo por su SKU o etiqueta (`colorDeCodigoUllua`; el negro de hombre no toma el de mujer). En «✏️ Ver o corregir» se escribe igual: `7654-NEGRO-MUJER S/3 M/6 L/6 XL/3 $10000 DTS MUSCULOSA LISA MUJER NEGRO`. **Además:** la ropa que va por talles (buzos, remeras, musculosas, camisas, mallas, pantalones, shorts, boxers) sin talles ya no se da de alta como talle único: queda bloqueada hasta escribir los talles o los colores. Tests «colores escritos a mano» en `ullua.test.ts` y `server/remito.test.js`.

- **Unidades sueltas con el talle en el código (18-dic-2026, gax: «esta remera no la toma… pero sí existe», «un small es un S»; remitos 0001-00007727 y 0001-00007733).** Los remitos de Ullua traen, además de curvas, unidades sueltas con el talle pegado al final del código: ropa con letras (711110S, 5126-A80M, 5104-A80XL, 711110XL «EXTRA LA») y ojotas con el talle numérico (91008035 = 910080 + 35, 91008038/39 = 910080 + 38/39). Antes la carga decía «La planilla no trae talles y el producto tiene varios» (o no encontraba las ojotas y proponía crearlas). Ahora `talleSueltoUllua` (`ullua.ts`), al leer el papel, pasa cada una a su curva (711110C, 5126-A80C, 910080C) con ese talle, así se reconocen como el resto (SKU 711110s, 5126'a80m, 910080C.NE.BL.38.39) y los talles del mismo artículo quedan en UN renglón, con el precio c/u del papel (si dos talles tienen otro precio, duda). Si la descripción dice otro talle que el código (SMALL/Medium/LARGE/EXTRA L…), no se toca. El talle numérico solo para ojotas (SLIDERS/OJOTA) y solo si la descripción termina con ese talle. Aviso «711110S, 711110L: son talles sueltos de 711110C». Para entregas ya guardadas con el código suelto, la carga usa la variante cuyo SKU es justo el código (`talleDelSku` del `Marketplace`, `varianteDelCodigo` en `cargaFamily.ts`; ninguna o dos = sigue bloqueado). Las ojotas ya guardadas hay que volver a subirlas. Tests en `ullua.test.ts`.

- **La O leída en lugar del cero (18-dic-2026, remito 0001-00007732: la foto leyó «58008OXL» por 580080XL).** En Ullua, un código de solo números con una O (más el talle o la C del final) pasa la O a 0 al leer el papel (`ceroUllua`, con aviso), y al reconocer el SKU (`skuEsDeUllua`, `varianteDelCodigo`) la O y el 0 cuentan igual, así también andan las entregas ya guardadas. Códigos con otras letras (5126-A80M) no se tocan. Test en `ullua.test.ts`.

### Marketplaces: la carga actualiza precio y costo (18-dic-2026, gax: «tiene que actualizarlo la app, no a mano… al ser marketplace tiene que cambiar el costo todo entero»)
- Vale para Ullua, Family, Reef y Servant. Reemplaza «los precios de lo que ya existe no se tocan» y el aviso «cambió el precio: cambialo a mano» de cada uno.
- Al sumar una reposición, ANTES del stock (por `/api/prices`, con `precioYCostoAntes` de `cargaId.ts`, como iD): el **costo** del papel (`costoEsperado`: Family por mayor − 15%, Ullua c/u sin IVA − 15%, Reef PMV − 15%, Servant lista − 15%) va a TODOS los talles del producto, sin promediar. El **precio** del papel (`precioEsperado`: Family público, Ullua c/u × 2 al 999, Reef PVP, Servant `precioServant`) va a los talles que están más baratos; **nunca se baja** (en Black Friday la planilla de Family trae el precio de promo): se avisa «no se baja». Un talle con stock en DEPOSITO MARTINEZ conserva su costo (lo protege `/api/prices`) y se avisa. Si Shopify no acepta precio/costo, no se suma el stock.
- `ajusteMarketplace` en `cargaFamily.ts` (`AjustePrecio.regla = 'auto'`, `precioAEscribir` lo devuelve tal cual); la carga lee precio, costo y stock de Martínez de cada variante (`Q_PRODUCTO`). En la vista previa lo que cambia va como línea 💲 (`OpcionCarga.cambios`), no como aviso. Después de cargar la app vuelve a consultar Shopify para que el control de la entrega muestre lo que quedó. Tests al final de `cargaFamily.test.ts` y en `ullua.test.ts`.
- Ese día se corrigieron a mano (con OK de gax) las medias DTS 200230 y 2002115: costo 5.499,50 → 4.250 y precio 7.499 → 9.999.

### Servant / Hindistri (4-dic-2026, gax: «los remitos son un fiasco… que mi empleado directamente elija él los talles que entraron… que pueda editar completamente»)
- Solapa «Servant (Hindistri)» en Control de entregas (`Prov` = `'servant'`, en `PROVEEDORES`, `CARGAN` y `MARKETPLACES` del servidor). Misma pantalla que Ullua/Reef (`ControlFamily` con `prov="servant"`, un solo papel), base propia `cf:servant:*`. Stock en la sucursal **🟢HINDISTRI S.R.L (SERVANT)** (`SUCURSAL_SERVANT`). Lógica en `utils/servant.ts`.
- **Remito a mano** de Comercializadora Hindistri: solo CANT. y «SV0200 BONES BLACK WHITE», sin talles ni precios. Se lee de la foto con `/api/leer-remito` tipo `'servant'` (`ESQUEMA_SERVANT` / `normalizarServant`). A mano la V parece J, U o /: `codigoServant` normaliza «SJ0200», «S/0601», «SU 0701» → SV + 4 cifras. La entrega queda SIN talles y con `cantidadRemito` (lo que decía el remito, se guarda en el servidor).
- **«👟 Talles que entraron»** (`TallesServant.tsx`, `renglonesDeTalles`): por artículo, casilleros por talle (36–46, los que tiene el producto en Shopify en verde, «otro» para sumar uno); se puede cambiar código, modelo, cantidades (si llegaron más o menos que el remito se avisa y se carga lo escrito), precio de lista (solo para nuevos), agregar y quitar artículos. Sin talles el artículo no se carga (`Marketplace.sinTalles` es el motivo del bloqueo).
- Productos de la tienda (creados el 31-oct-2026, curva 39×1 40×2 41×2 42×2 43×2 44×1): SKU y código de barras = lo que lee el escáner, código + «%» + talle (SV0603%41); la Näck Black SV0700 lleva «$» (a pedido de gax). Se reconocen por SKU que empieza con el código + separador, o etiqueta = código. Las altas usan `%`.
- Costo = lista de la nota de pedido − 15%. Venta de los nuevos (`precioServant`) = el precio terminado en 990 más bajo con ≥ 49% de margen descontando el IVA (63.200 → 127.990; 64.200 → 129.990), editable. Título «Zapatillas Servant Modelo Color-en-inglés Color» (Bones / Loiters / Näck), tipo Calzado, vendor Servant. Los precios de lo que ya existe no se tocan. Las fotos de los nuevos: ver la foto obligatoria del hilo de carga.
- Tests `servant.test.ts`, `controlFamilyServant.test.tsx`, `server/remito.test.js`, `server/control-facturas.test.js`.
- 4-dic-2026: el aviso «👟 Faltan los talles…» se repetía en cada redibujo (se agregaba a la lista guardada de motivos de la entrega en vez de a una copia). Corregido en `ControlFamily.tsx` (`[...r.motivos]`).
- **Cierre y mail a administración en TODOS los marketplaces (4-dic-2026, gax: «con Servant no apareció el botón de cerrar entrega, ni tampoco de enviar el mail de la carga realizada. Eso tiene que estar para todos los proveedores por igual»).** En Family, Ullua, Reef y Servant (`ControlFamily.tsx`), la parte «Shopify» de cada entrega tiene «✅ Dar por cerrada» (si falta algo: «lo que falta no llegó o lo cargué a mano») y, cerrada, «Volver a abrir». Usa la misma acción `archivarEntrega` y la misma base `cf:{proveedor}:archivo` que iD/Distrinando/Target; borrar la entrega borra la marca. Las cerradas van al apartado verde «✔ Cargadas y cerradas» (una entrega toda cargada va sola, salvo que se haya vuelto a abrir), dicen «✅ Cerrada a mano (N de M cargados)» y ya no muestran «⬆️ Cargar en Shopify». Después de cada carga que sumó algo aparece el recuadro «✉️ Avisá a administración la carga» (el mismo de iD, ahora `src/AvisoMail.tsx`, con los destinatarios de `mailsAdmin`) y, en cada entrega con algo cargado, «✉️ Mail a administración» abre Gmail con el mail escrito (`textoAvisoAdminFamily` en `avisoAdmin.ts`: asunto «Ingreso Servant OK - Remito …» o «(con observaciones)», remito o factura, día que entró y que se cargó, unidades y detalle por artículo con todo lo cargado de la entrega, observaciones del control y «Para revisar»). La app no envía el mail. Tests en `avisoAdmin.test.ts` y `server/control-facturas.test.js`.

### Grupo Blanco / Timberland (16-dic-2026, gax: «tengo que agregar un proveedor nuevo que se llama Grupo Blanco a la app»)
- Solapa «Grupo Blanco (Timberland)» en Control de entregas (`Prov` = `'grupoblanco'`, en `PROVEEDORES` y `CARGAN` del servidor). Misma pantalla que iD/Distrinando/Target (factura + remito + nota de pedido + carga en Shopify), con base propia `cf:grupoblanco:*`. Lo que no coincide va en naranja. **Facturado más caro que la nota = reclamo y traba la carga** (16-dic-2026, gax: «no se puede proceder con la carga… un botón en amarillo que hay que reclamarle al proveedor»; antes se informaba como iD, `precioInforma` ahora es solo iD). En la entrega aparece el recuadro amarillo «⚠️ Reclamale al proveedor: facturó más caro que la nota de pedido» con lo de más (`facturadoMasCaro`) y «📋 Copiar texto de reclamo»; no se ve «⬆️ Cargar en Shopify» y `armarCarga` se niega. gax eligió que se destrabe **solo cuando llega la nota de crédito**: un renglón de nota de crédito con precio menor que la mitad del facturado es de DIFERENCIA DE PRECIO (`esRenglonDePrecio`): baja el precio por par de la factura (no devuelve pares ni toca el remito), la diferencia queda en cero y la carga se destraba sola; el mail dice «diferencia de precio de …». Sin verla todavía en papel: con la primera nota de crédito de precio, revisar que se lea así. Volver a subir la misma factura conserva sus notas de crédito. **«Cargar igual» (16-dic-2026, gax: «me dicen que lo cargue… después vamos a hacer el reclamo y nos van a hacer la nota de crédito»):** en el recuadro amarillo, «⬆️ Cargar igual (reclamo pendiente)» (con confirmación) arma la carga igual. gax eligió cargar con el precio de la FACTURA (costo = lista facturada − 20%, venta = lista facturada × 1,90), no el de la nota. El recuadro sigue hasta que se sube la nota de crédito y avisa que el costo en Shopify se baja a mano cuando llegue (la app no lo baja sola). Lo de «Cargar igual» vale para esa pantalla; si algo de la entrega ya está cargado, no se vuelve a trabar.
- **Papeles en foto** (llegan en papel): factura, remito y nota de crédito se leen con `/api/leer-remito` tipo `'grupoblanco'` (`ESQUEMA_GRUPOBLANCO` / `normalizarGrupoBlanco` en `server/remito.js`; precio con 4 decimales). Cada modelo viene en dos renglones: producto …0010 = fila de talles CHICOS, …0020 = talles GRANDES, «N cv» × «Un.x Cv.» (6) pares, precio de LISTA, 20% de bonificación, importe. Debajo, el detalle «Timberland / CUERO / color / 39/45-1 2 2 1»: `curvaRenglon` (`utils/grupoBlancoPapel.ts`) lee los pares de la fila (0010 desde el talle más chico, 0020 hasta el más grande; tienen que sumar los pares por curva). **Hombre 39/45 va SIEMPRE con la curva de gax** (39×1 40×2 41×2 42×3 43×2 44×1 45×1; fila 0010 = 39×1 40×2 41×2 42×1, fila 0020 = 42×2 43×2 44×1 45×1), diga lo que diga el detalle, también si el rango de la fila se lee distinto de 39/45 (desde 39 o hasta 44 o más: «39/42», «42/45») (16-dic-2026, gax: «Siempre así. Por lo menos al calzado de hombre»; la foto leía «39/45-3 2 1» en la 0020 y daba 42×1 43×3). Sin detalle legible, la misma curva con aviso. Otros rangos (mujer 35/40) salen del detalle, con aviso. Un remito ya guardado con la curva vieja no cambia solo: borrar el remito y subir la foto de nuevo. Las dos filas se juntan en un renglón por modelo. Se controla cv × pares × lista − bonificación = importe y los totales impresos de curvas y pares. `numeroGrupoBlanco` deja «0023-00067567» (la NC escribe «Fac A 0023 000000067626»).
- **Nota de crédito**: se sube donde va la factura («1 · 🧾 Foto de la factura (o nota de crédito)»; gax: «eso yo lo agrego como factura nomás»): la app ve que es una nota de crédito y la guarda sola en la factura que dice («Aplicado a Fac A 0023 …»); si esa factura todavía no está cargada, pide subirla primero. También se puede agregar desde la entrega con «➕ Nota de crédito (foto)» (con ✕ para quitarla si no hay nada cargado). Se guarda dentro de la factura (`notasCredito`, `limpiarNotaCredito` en el servidor) y `aplicarNotasCredito` (`controlFacturas.ts`) la descuenta de la factura (renglones, subtotal, IVA, total; `sinNotas` guarda lo impreso) y del remito si el remito trae más de lo que queda facturado (por talle). Se avisa si dice que se aplica a otra factura. Mail («✉️ Mail a administración» y el de la carga): «⚠️ Atención: nota de crédito N del … por $ … (u. de …), aplicada a esta factura» + «Total de la factura $ impreso menos la nota de crédito: a pagar $ …» (`lineasNotaCredito`), asunto «(con nota de crédito)». Planilla de ingreso: proveedor «GRUPO BLANCO», MONTO = total impreso, OBSERVACIONES «… · Nota de crédito N ($ …)» en amarillo (FAC. -).
- **Nota de pedido** (Excel en Trello, «Calzados VLP»: CODIGO ART, PEDIDO en módulos, PARES X MOD, $MAYORISTA): `leerPedidoGrupoBlanco` (`lectoresFacturas.ts`). La nota pide MÓDULOS, no talles: cada modelo queda en una línea sin talle y se compara el total del modelo (16-dic-2026, gax: «me aparecen que estas no están pedidas y sí están pedidas», factura 0023-00067567: el remito traía otra curva que la de gax y el control decía «llegaron talles que no se pidieron»; antes un módulo de hombre de 12 se repartía en la curva 1,2,2,3,2,1,1). Las notas ya guardadas por talle se juntan por código al controlar (`notaSinTallesGB`, en `notasControl` de `ControlFacturas.tsx`). Los talles que se cargan salen del remito. `leerPedidoAuto` lo reconoce.
- **Carga** (`utils/cargaGrupoBlanco.ts`, `planCargaGrupoBlanco`): lo que llegó se SUMA en DEPOSITO MARTINEZ (a confirmar), talles AR (39–45) de la factura/remito, con la vista previa de Distrinando (talle a mano, «＋ Agregar talle» en AR, cantidades, quitar). **Precio = lista × 1,90 al 900 más cercano** (gax: «el margen es antes, se calcula antes de la bonificación del 20%»; ≈ 49%; `precioGrupoBlanco`), **costo = lista − 20%** con centavos (`costoGrupoBlanco`). Reposición: promedio ponderado como iD y regla «lista × 1,90» (`reglaTexto`): un precio por debajo hay que subirlo. Alta: vendor Timberland, tipo Zapatillas (Botas si dice BOOT/HIKER/CHUKKA), etiquetas código TB + Calzado, 1500 g, precio editable, activo y en Point of Sale, con foto obligatoria. **SKU a mano** (gax): casillero por talle para escanear el EAN de la caja (también va como código de barras); vacío = el talle se crea SIN SKU (`crearTalles` / `crearAlta` ya no mandan sku vacío) y se avisa para completarlo. Talles que faltan en un producto existente se crean. **Tabla de talle en las altas (17-dic-2026, gax: «todos los pares de Timberland que cargues de aquí en adelante, en size conversion, le agregues… la tabla de talles»):** al crear un producto de Timberland, la app guarda en «Size Conversion» (`custom.size_conversion`, el metacampo de siempre, con `metafieldsSet` como Distrinando) la tabla de hombre que pasó gax: 39 a 46 con 40.5 y 42.5 (US 7 a 13, EU 40 a 47.5, 25 a 31 cm), como TEXTO en ese orden (`TABLA_TIMBERLAND_HOMBRE` en `cargaGrupoBlanco.ts`; un objeto de JavaScript pondría el 40.5 y el 42.5 al final). Solo si todos los talles que se crean están en esa tabla; si no (mujer u otro talle) no se guarda nada y la vista previa avisa para completarla a mano. Si Shopify no la guarda, el producto queda creado y se avisa. Los productos que ya existen no se tocan.
- Tests `grupoBlancoCarga.test.ts`, `server/remito.test.js`, `server/control-facturas.test.js` (filas armadas, no los papeles reales). El lector viejo `utils/grupoBlanco.ts` (factura PDF / nota TIMB) y `ControlEntregas.tsx` siguen sin usarse en pantalla.

### Reef / New Arrecife (26-nov-2026, gax: «necesitamos agregar Riff… es para Marketplace… 15% de descuento comercial y te paso el Excel»)
- Solapa «Reef (New Arrecife)» en Control de entregas (`Prov` = `'reef'`, en `PROVEEDORES`, `CARGAN` y `MARKETPLACES` del servidor). Es la pantalla de Ullua (`ControlFamily` con `prov="reef"`, un solo papel: `Config.unPapel`, que antes se llamaba `ullua`), con base propia `cf:reef:*`. Consignación (contrato INDY Marketplace / NEW ARRECIFE S.A.): stock en la sucursal **🟢NEW ARRECIFE (Reef)** (`SUCURSAL_REEF`, creada por gax el 26-nov). La marca (vendor) de los productos es **Reef**; New Arrecife es solo la sucursal. Planilla de ingreso: proveedor «REEF». Lógica en `utils/reef.ts` (`marketplaceReef(lista)`).
- **Remito sin precios:** la foto del remito (Código | Descripción | Cantidad | Talles) se lee con `/api/leer-remito` tipo `'reef'` (`ESQUEMA_REEF` / `normalizarReef` en `server/remito.js`; el guion después del código no es parte del código). El precio y la curva salen de la **lista de precios de Reef** (Excel con hojas CALZADO, INDUMENTARIA, OJOTAS), que se sube con «📋 Subir lista de precios (Excel)» arriba de la solapa: el navegador la lee (`leerListaReef`, columnas por encabezado: Linea, Artículo, Descripción/Descripcion, Curva, PVM o PMV, PVP, Unid Cva; el encabezado se repite por sección) y se guarda limpia en `cf:reef:lista` campo `actual` (acción `guardarListaReef`, solo Reef, hasta 3000 artículos, códigos únicos). La hoja «Formulario Apertura de Cuenta» y el RESUMEN se ignoran: no se guarda ningún dato del cliente. El Excel real NO va al repositorio. Subir otra lista no cambia las entregas ya guardadas (volver a subir el remito).
- **Costo = PMV (sin IVA) − 15%** (contrato, cláusula 5.1: 49.995 → 42.495,75; `costoReef` = `costoFamily`). **Precio de venta de los nuevos = PVP de la lista** (editable en la vista previa, «sugerido … (PVP de la lista)», `origenPrecio` de `AltaFamily`). Los precios de lo que ya existe no se tocan; se avisa si el costo de Shopify no es PMV − 15%. En toda la lista Summer 2027 el PVP es el doble del PMV: margen 48,6% descontando el IVA de la venta (57,5% sin descontarlo). gax confirmó el 26-nov que está bien vender al PVP del proveedor: a Reef NO se le aplica el piso del 50% de iD/Target.
- **Talles:** cantidad del remito ÷ unidades de la curva de la lista = curvas que llegaron; cada talle × eso (`curvaReef` entiende todas las formas de la lista Summer 2027: «40 (1) / 41 (2)…= 12», «S 1 / M 2 / L 2/ XL 1 / XXL1 = 7», «28(1) - 30(2)…», «39-40 (2)…», «36/37 (3) - 38/39(3)», «Talle único=3»). Si no es una cantidad justa de curvas, la curva no se entiende o el código no está en la lista: sin talles y con duda, se escriben en «✏️ Ver o corregir» (formato Family: `27112280 40/1 41/2 $49995 $99990 SHAKA…`, dobles con guion `39-40/2`). Si los talles impresos en el remito (040 041…) no son los de la curva, se avisa. **Talles de EE.UU.** (calzado y ojotas con talles numéricos ≤ 15, 123 artículos de la lista; `us` en el artículo): NO se convierten (falta la tabla de Reef); se escriben a mano en talle argentino. En la tienda, la Ojota Fanning (US 7…13) está cargada 38.5, 40, 41.5, 43, 44.5, 46, 47.5 y zapatillas con SKU .008 = 40: no se usa hasta que gax confirme la tabla. Talle único → producto sin variantes («Default Title»).
- **Calzado en talle EUROPEO (30-nov-2026, gax: «están cargadas con el número europeo… en la página tienen que ir con el argentino»).** Se vendió la primera Shaka en «43» y era un AR 42: la etiqueta de la caja dice EUR 43 = AR 42. La curva de la lista en la hoja CALZADO (40, 41… / 35, 36…) es europea. Ahora (`esTalleEurReef`: hoja o línea CALZADO, no ojotas, talles sueltos numéricos de 30 a 50) el talle de la entrega y de Shopify es el ARGENTINO = EUR − 1 (`talleArDeEur`), y el SKU conserva el europeo de la caja (talle 42 → `27112281.043`, `talleEurDeAr`). Se calcula de la lista guardada, no hace falta volver a subirla. Los talles impresos del remito se siguen comparando con la curva europea. Lo escrito a mano en «✏️ Ver o corregir» va en talle argentino. Ojotas (dobles 39-40) e indumentaria sin cambios. Ese día se renombraron a mano (por API, mismo stock y SKU) los talles de las 12 Reef del 27-nov: Shaka/Aggy 40–45 → 39–44 y Rocker Mujer 35–40 → 34–39 (la de mujer, con la misma regla; a confirmar con la etiqueta). Tests en `reef.test.ts`.
- **Remito digital (Excel, 26-nov-2026, gax: «me mandaron el remito digital»):** New Arrecife manda «Detalle Remit ….xlsx» (hoja «Estadísticas de Ventas»: Artículo «27112280 - SHAKA BLACK/WHITE» | Comprobante «RTTO-R 0067-00003073» | Fecha | Clnte | Razón Social | Cant.Mov. | Importe; la última fila es el total). En la solapa Reef se sube el Excel o, si no lo hay, la foto o el PDF (las dos formas quedan; con Excel y fotos juntos manda el Excel y las fotos van a Trello). `remitoReefDeExcel` (por encabezados) da número, fecha, cantidad e importe por artículo, sin talles: se completan con la curva de la lista igual que con la foto. El importe es a costo sin IVA (remito real: 509.949 por 12 = 42.495,75 = PMV − 15%): si un artículo no da PMV − 15% (±$1 por unidad), queda una duda (el costo no se cambia). Más de un remito en el Excel: se pide bajar uno por remito. El total del Excel va como total del remito (MONTO de la planilla de ingreso). El cliente y la razón social no se guardan. Probado con el remito digital 0067-00003073: 12 artículos, 144 pares, todos con su curva, sin dudas.
- **Talles dobles:** «39-40» de la lista = «39 / 40» de Shopify (`talleFamily` los iguala, también «19/20»); las altas los crean como «39 / 40».
- **Shopify:** SKU del código solo o seguido de separador (27111871.005, como los Reef de la tienda; `skuEsDeReef`) o etiqueta igual al código. Altas: título «Tipo Reef Modelo [Mujer|Niño] Color» (`tituloReef`: tipo por la Línea de la lista: CALZADO → Zapatillas, OJOTA → Ojota, REMERAS → Remera, POLOS → Chomba, WALKSHORTS → Bermuda, BOARDSHORTS → Malla, LYCRAS → Lycra, CAPS → Gorra, HATS PILUSO → Piluso…; GIRLS → Mujer, JUNIOR/JR → Niño; colores en inglés traducidos: BLACK/WHITE → Negro Blanco, ALL BLACK → Negro Total (distinto de BLACK), OFF WHITE → Blanco Hueso), vendor Reef, etiquetas código + tipo + «reef», SKU `código.talle` (40 → 27112280.040, 39-40 → .3940, S → .S), activos y solo en Point of Sale. El título se puede cambiar en la vista previa.
- **Lista vigente guardada (26-nov-2026, gax: «dejalo como conocimiento»):** la LISTA DE PRECIOS SUMMER 2027 (01-07-26), 861 artículos, está en la carpeta privada del proyecto (`/mnt/project-files/reef/`, con un LEEME), NO en el repositorio. Para que la app la use hay que subirla una vez con «📋 Subir lista de precios (Excel)».
- Remito real 0067-00003073 del 25-nov (foto poco legible; gax pidió otra): 12 códigos 27112279–27112290 (Shaka, Aggy, Rocker), 12 pares cada uno, todos en la lista con curva AR de 12 y PMV 49.995 / PVP 99.990. Tests `reef.test.ts` (filas armadas, no el archivo real), `controlFamilyReef.test.tsx`, `server/remito.test.js`, `server/control-facturas.test.js`. Pendiente: tabla US → AR de Reef y probar con el remito legible.

### Pedidos especiales de iD («VISUAL STOCK») (24-dic-2026, gax: «quiero que agregues el conocimiento a la app»)
- Solo iD. La tarjeta «ID» de PEDIDOS PENDIENTES (18-dic-2026) trae 4 Excel de propuesta armados por iD: calzado Converse (ALTHY- Propuesta FTW), accesorios Converse (acc converse), ropa Converse (conv ind) y calzado Le Coq (le coq (1)). No tienen «Código» ni «Pedido N°», así que la app los descartaba y la factura 0011-00140559 decía «falta la nota: 143 de 143 u.».
- Los lee `leerVisualStockId` (ver «VISUAL STOCK» del 18-dic, más arriba): lo pedido son los talles visibles `D.xxx`; en accesorios los talles están ocultos (son stock de iD) y lo pedido es «TOTAL». Lista = «$WLS» / «PRECIO WSL»; descuento = 1 − ELEVE ÷ lista (25% calzado, 30% ropa y accesorios). Cada Excel es una nota aparte, nombre «ID - conv ind», fecha = la de la tarjeta. `LECTOR_TRELLO` = 8 para releer los descartados.
- `especial: true` en el pedido (se guarda en la base). Dos reglas: 1) solo se descuenta de renglones facturados con ESE descuento (`otroDescuento` en `controlFacturas.ts`): las facturas comunes al 10% traen los mismos artículos (O5569591, 10023838A01, A08258C) y se comerían las unidades; si no hay otra nota, el motivo «DESCUENTO:» lo avisa y se puede tildar a mano. 2) iD lo manda en varias entregas: lo que falta queda pendiente, no se da por «no entró» ni se finaliza la tarjeta.
- Control con la factura real 0011-00140559: 11 artículos, 143 u., mismos talles, precio y 30% que «conv ind» (86 u.) + la mochila 10026020A01 de «acc converse»: pedidas 10 (TOTAL), facturadas 57, que es justo el stock de iD (D.TU): 47 salen FACTURADO SIN PEDIR. Pedido total: 633 + 109 + 86 + 234 = 1.062 u. Tests `pedidoEspecialId.test.ts`.
