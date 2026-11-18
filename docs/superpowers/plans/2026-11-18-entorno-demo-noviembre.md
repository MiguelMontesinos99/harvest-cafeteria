# Entorno demo de noviembre Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir un entorno demo persistente del 2 al 24 de noviembre de 2026 y unificar carta, carrito, inventario, ventas y dashboard sobre el catálogo de Supabase.

**Architecture:** Supabase será la fuente canónica de catálogo y operaciones, con migraciones acumulativas para ampliar el esquema, protegerlo con RLS y sembrar un conjunto demo idempotente. La lógica determinística de generación y agregación vivirá en módulos JavaScript puros que podrán probarse con Node; las vistas públicas y administrativas consumirán esos módulos y degradarán de forma explícita cuando Supabase no esté disponible.

**Tech Stack:** HTML, CSS, JavaScript ES modules, Node.js test runner, Supabase PostgreSQL/RLS y Render Static Sites.

**Spec:** `docs/superpowers/specs/2026-11-18-entorno-demo-noviembre-design.md`

## Global Constraints

- El periodo demo es del 2 al 24 de noviembre de 2026, inclusive.
- No existen ventas los domingos 8, 15 y 22 ni después del 24 de noviembre.
- La cafetería tiene 15 mesas y cada venta atiende entre 1 y 5 clientes.
- Viernes y sábado tienen más volumen y mayor ticket promedio que lunes a jueves.
- De lunes a jueves los picos son 12:00–15:00 y 17:30–19:30.
- Supabase es la fuente oficial del catálogo; nunca se expone una clave `service_role`.
- Los seis productos y precios iniciales son los fijados en la especificación.
- Toda la semilla es determinística, idempotente y eliminable mediante `es_demo`.
- No se incorpora una biblioteca externa para gráficos.

## Review Focus

- Supabase inaccesible: la carta debe usar el respaldo sin permitir que el panel finja métricas administrativas.
- Producto que se oculta o queda sin stock: no debe poder añadirse ni confirmarse desde el carrito.
- Semilla ejecutada dos veces: debe reemplazar solo datos demo y conservar registros reales.
- Redondeo monetario: la suma de detalles debe coincidir exactamente con el total de cada venta.
- Rol cajero: no debe heredar acciones ni datos exclusivos del superadministrador.

---

### Task 1: Infraestructura de pruebas y catálogo canónico

**Files:**
- Create: `package.json`
- Create: `tests/catalog.test.js`
- Create: `public/catalog.js`
- Create: `supabase/migrations/003_catalogo_y_operacion_demo.sql`

**Interfaces:**
- Produces: `FALLBACK_PRODUCTS`, `normalizeProduct(row)`, `loadPublicCatalog(client)` y `isPurchasable(product)` desde `public/catalog.js`.
- Produces: columnas operativas en `productos` y `ventas`, tabla `detalle_ventas`, marcas demo y políticas RLS requeridas por las tareas posteriores.

- [ ] **Step 1: Crear la prueba fallida del catálogo**

En `tests/catalog.test.js`, probar que `normalizeProduct` conserva ID, nombre, categoría, descripción y precio; que `isPurchasable` exige `disponible === true` y `stock_actual > 0`; y que `loadPublicCatalog` devuelve los seis productos de respaldo cuando el cliente falla.

- [ ] **Step 2: Ejecutar la prueba y confirmar RED**

Run: `npm test -- tests/catalog.test.js`

Expected: FAIL porque `public/catalog.js` todavía no existe.

- [ ] **Step 3: Implementar el módulo mínimo de catálogo**

Crear `public/catalog.js` como módulo ES con las cuatro exportaciones indicadas. El respaldo debe contener exactamente los seis IDs estables, nombres y precios de la especificación.

- [ ] **Step 4: Ejecutar la prueba y confirmar GREEN**

Run: `npm test -- tests/catalog.test.js`

Expected: PASS sin advertencias.

- [ ] **Step 5: Añadir el esquema y las políticas**

Crear `003_catalogo_y_operacion_demo.sql` con `alter table ... add column if not exists` para metadatos de producto y operación; crear `detalle_ventas`; añadir `es_demo` a las entidades sembradas; crear índices; habilitar RLS; permitir lectura anónima exclusivamente de productos disponibles; y reservar escritura y datos administrativos al personal autenticado según rol. Insertar o actualizar los seis productos iniciales por un identificador estable sin duplicarlos.

- [ ] **Step 6: Añadir comprobaciones contractuales de la migración**

Extender `tests/catalog.test.js` para leer la migración y afirmar la presencia de la política pública restringida, `detalle_ventas`, claves foráneas, marcas demo y los seis productos; ejecutar primero la prueba para observar el fallo de cualquier contrato omitido y después completar el SQL.

- [ ] **Step 7: Ejecutar la suite del task**

Run: `npm test -- tests/catalog.test.js`

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add package.json tests/catalog.test.js public/catalog.js supabase/migrations/003_catalogo_y_operacion_demo.sql
git commit -m "feat: unificar catalogo y esquema operativo"
```

### Task 2: Generador determinístico y semilla demo

**Files:**
- Create: `scripts/demo-noviembre-2026.js`
- Create: `scripts/generate-demo-sql.js`
- Create: `tests/demo-noviembre-2026.test.js`
- Create: `supabase/migrations/004_demo_noviembre_2026.sql`

**Interfaces:**
- Consumes: IDs y precios estables de `FALLBACK_PRODUCTS` y el esquema de Task 1.
- Produces: `generateNovemberDemo(seed?) -> DemoDataset`, donde `DemoDataset` contiene `ventas`, `detalles`, `proveedores`, `trabajadores` y `movimientos`.
- Produces: `renderDemoSql(dataset) -> string` y el SQL idempotente generado en la migración 004.

- [ ] **Step 1: Escribir las pruebas fallidas del calendario y volumen**

Probar fechas mínima/máxima, ausencia de domingos, rangos diarios por tipo de día, mesas 1–15, clientes 1–5 y mayor promedio de viernes/sábado.

- [ ] **Step 2: Ejecutar y confirmar RED**

Run: `npm test -- tests/demo-noviembre-2026.test.js`

Expected: FAIL porque el generador todavía no existe.

- [ ] **Step 3: Implementar calendario y generador con PRNG estable**

Implementar `generateNovemberDemo(seed = 20261124)` sin dependencias externas. La función debe asignar franjas, mesas, clientes y métodos de pago según las restricciones globales.

- [ ] **Step 4: Ejecutar las pruebas y confirmar GREEN**

Run: `npm test -- tests/demo-noviembre-2026.test.js`

Expected: PASS para calendario, volumen y rangos.

- [ ] **Step 5: Añadir pruebas fallidas de consumos y dinero**

Probar que todos los detalles usan productos existentes, que cada pedido tiene al menos un detalle, que subtotal = cantidad × precio unitario en céntimos y que la suma de subtotales coincide con el total.

- [ ] **Step 6: Implementar consumos y entidades administrativas**

Añadir combinaciones ponderadas de productos, proveedores, trabajadores, planilla y movimientos financieros. Los ingresos operativos proceden de ventas y no se duplican como movimientos independientes.

- [ ] **Step 7: Añadir y probar el render SQL idempotente**

Probar que `renderDemoSql` elimina primero únicamente registros `es_demo` del periodo, inserta en orden referencial y no contiene borrados amplios. Implementar el render y generar `004_demo_noviembre_2026.sql` mediante `node scripts/generate-demo-sql.js`.

- [ ] **Step 8: Ejecutar la suite del task**

Run: `npm test -- tests/demo-noviembre-2026.test.js`

Expected: PASS y regenerar el SQL sin producir diferencias en una segunda ejecución.

- [ ] **Step 9: Commit**

```bash
git add scripts tests/demo-noviembre-2026.test.js supabase/migrations/004_demo_noviembre_2026.sql
git commit -m "feat: generar operaciones demo de noviembre"
```

### Task 3: Modelo de consulta y métricas del dashboard

**Files:**
- Create: `public/admin-data.js`
- Create: `tests/admin-data.test.js`

**Interfaces:**
- Consumes: filas Supabase de `ventas`, `detalle_ventas`, `productos`, `proveedores`, `trabajadores` y `movimientos_financieros`.
- Produces: `loadAdminDataset(client, profile)`, `buildDashboardMetrics(dataset)` y `filterSales(dataset, filters)`.

- [ ] **Step 1: Escribir pruebas fallidas para métricas**

Probar venta acumulada, pedidos, clientes, ticket promedio, rotación de mesas, ingresos, egresos, utilidad, ventas por día/hora, pagos y ranking de productos usando un fixture pequeño con dinero exacto.

- [ ] **Step 2: Ejecutar y confirmar RED**

Run: `npm test -- tests/admin-data.test.js`

Expected: FAIL porque `public/admin-data.js` todavía no existe.

- [ ] **Step 3: Implementar agregaciones puras**

Implementar `buildDashboardMetrics` y `filterSales` sin acceder al DOM. Representar cálculos internos en céntimos para evitar errores de coma flotante.

- [ ] **Step 4: Probar errores, vacío y rol**

Añadir pruebas para dataset vacío, error de red, error de tabla ausente y perfil cajero. Implementar `loadAdminDataset` para devolver errores tipados y omitir consultas exclusivas del superadministrador.

- [ ] **Step 5: Ejecutar la suite del task**

Run: `npm test -- tests/admin-data.test.js`

Expected: PASS sin advertencias.

- [ ] **Step 6: Commit**

```bash
git add public/admin-data.js tests/admin-data.test.js
git commit -m "feat: calcular metricas administrativas"
```

### Task 4: Dashboard administrativo funcional

**Files:**
- Modify: `public/admin.html`
- Modify: `public/admin.js`
- Modify: `public/style.css`
- Create: `tests/admin-render.test.js`

**Interfaces:**
- Consumes: `loadAdminDataset`, `buildDashboardMetrics`, `filterSales` y el catálogo de Tasks 1 y 3.
- Produces: renderizadores para Resumen, Ventas, Productos, Inventario, Proveedores, Trabajadores, Sueldos y Finanzas.

- [ ] **Step 1: Escribir pruebas fallidas del contrato visual**

Probar mediante funciones de render puras que Resumen incluye las métricas y etiqueta demo; Ventas incluye fecha, hora, mesa, productos, pago y total; y cada sección administrativa tiene contenido y estado vacío explícito.

- [ ] **Step 2: Ejecutar y confirmar RED**

Run: `npm test -- tests/admin-render.test.js`

Expected: FAIL porque los renderizadores todavía no existen.

- [ ] **Step 3: Extraer e implementar renderizadores**

Reestructurar `admin.js` en funciones exportables sin ejecutar DOM durante importación en Node. Cargar el dataset después de autenticar, renderizar las ocho secciones y dibujar tendencias con HTML/CSS/SVG.

- [ ] **Step 4: Implementar edición del catálogo**

Conectar el diálogo existente para crear y editar productos con nombre, categoría, descripción, precio, stock, mínimos, disponibilidad, temporada y personalización. Validar precio y stock antes de enviar a Supabase y recargar catálogo y métricas tras guardar.

- [ ] **Step 5: Implementar estados y permisos**

Mostrar carga, vacío, error de red y migración pendiente. Mantener acciones exclusivas ocultas para cajero y validar el rol antes de cualquier mutación.

- [ ] **Step 6: Ejecutar pruebas del panel**

Run: `npm test -- tests/admin-render.test.js tests/admin-data.test.js`

Expected: PASS.

- [ ] **Step 7: Verificar accesibilidad y diseño adaptable**

Comprobar navegación por teclado, nombres accesibles, contraste, desbordamiento de tablas y distribución móvil. Corregir `style.css` sin cambiar la identidad visual pública.

- [ ] **Step 8: Commit**

```bash
git add public/admin.html public/admin.js public/style.css tests/admin-render.test.js
git commit -m "feat: completar dashboard administrativo"
```

### Task 5: Carta y carrito conectados al catálogo

**Files:**
- Modify: `public/index.html`
- Modify: `public/client.js`
- Modify: `public/config.js`
- Create: `tests/client-catalog.test.js`

**Interfaces:**
- Consumes: `loadPublicCatalog`, `isPurchasable` y `FALLBACK_PRODUCTS` de Task 1.
- Produces: `initializeCatalog(client)`, `addToCart(product, options)` y `validateCart(latestCatalog, cart)` compatibles con el flujo público existente.

- [ ] **Step 1: Escribir pruebas fallidas de sincronización**

Probar que la carta usa IDs y precios de Supabase, que el respaldo se activa ante error y que un producto oculto, agotado o cuyo precio cambió se detecta antes de confirmar.

- [ ] **Step 2: Ejecutar y confirmar RED**

Run: `npm test -- tests/client-catalog.test.js`

Expected: FAIL porque `client.js` todavía usa el arreglo fijo.

- [ ] **Step 3: Reemplazar el arreglo fijo por carga dinámica**

Importar el módulo de catálogo, inicializar Supabase con la clave publicable existente y pintar categorías/productos desde la respuesta normalizada. Mantener la personalización actual para los productos marcados como personalizables.

- [ ] **Step 4: Validar el carrito antes de confirmar**

Volver a consultar el catálogo antes de abrir el envío a WhatsApp; bloquear agotados u ocultos, actualizar cambios de precio con un mensaje claro y conservar el carrito cuando el fallo sea transitorio.

- [ ] **Step 5: Ejecutar las pruebas públicas**

Run: `npm test -- tests/client-catalog.test.js tests/catalog.test.js`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public/index.html public/client.js public/config.js tests/client-catalog.test.js
git commit -m "feat: sincronizar carta con inventario"
```

### Task 6: Verificación integrada y documentación operativa

**Files:**
- Modify: `README.md`
- Create: `docs/demo-noviembre-2026.md`

**Interfaces:**
- Consumes: todas las interfaces y migraciones anteriores.
- Produces: instrucciones reproducibles de instalación, regeneración, verificación y limpieza del entorno demo.

- [ ] **Step 1: Ejecutar toda la suite automatizada**

Run: `npm test`

Expected: todas las pruebas PASS, sin errores ni advertencias.

- [ ] **Step 2: Verificar que el generador es reproducible**

Run: `node scripts/generate-demo-sql.js && git diff --exit-code -- supabase/migrations/004_demo_noviembre_2026.sql`

Expected: exit 0 y ninguna diferencia.

- [ ] **Step 3: Documentar la instalación**

Actualizar `README.md` y crear `docs/demo-noviembre-2026.md` con el orden exacto de migraciones, cómo reconocer el entorno demo, cómo regenerarlo y cómo eliminar solamente registros `es_demo`.

- [ ] **Step 4: Aplicar y verificar en Supabase**

Ejecutar las migraciones 003 y 004 en el proyecto reactivado. Consultar conteos, fechas, domingos, totales, políticas públicas y repetición idempotente. No continuar si aparece una solicitud de credenciales o una migración destructiva no prevista.

- [ ] **Step 5: Verificar extremo a extremo**

Abrir carta y panel en un servidor local; comprobar carga de los seis productos, carrito, edición de catálogo, las ocho secciones del panel, responsive y estados de error. Confirmar luego en Render tras el despliegue.

- [ ] **Step 6: Revisar diferencias y estado Git**

Run: `git diff --check && git status --short`

Expected: sin errores de espacios y solo archivos esperados antes del commit.

- [ ] **Step 7: Commit**

```bash
git add README.md docs/demo-noviembre-2026.md
git commit -m "docs: explicar entorno demo de noviembre"
```
