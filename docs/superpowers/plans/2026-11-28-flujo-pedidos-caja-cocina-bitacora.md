# Flujo de pedidos, Caja, Cocina y bitácora Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar y lanzar el flujo completo cliente → WhatsApp manual → Caja → Cocina → entrega, con inventario transaccional, auditoría y reportes diarios/históricos.

**Architecture:** PostgreSQL/Supabase será la autoridad de precios, estados, permisos, inventario y bitácora mediante RPC transaccionales. El frontend estático se separará en módulos puros de pedidos, Caja, Cocina y reportes; Supabase Realtime acelerará las actualizaciones, con recarga inicial y resincronización como garantía.

**Tech Stack:** HTML, CSS, JavaScript ES modules, Node.js test runner, Supabase PostgreSQL/RLS/RPC/Realtime y Render Static Sites.

**Spec:** `docs/superpowers/specs/2026-11-28-flujo-pedidos-caja-cocina-bitacora-design.md`

## Global Constraints

- WhatsApp es estrictamente manual; no se integra WhatsApp Business API ni lectura de conversaciones.
- El pedido se registra antes de abrir WhatsApp y reintentar el mensaje no crea duplicados.
- El navegador nunca decide precios, total, permisos ni transiciones de estado.
- Estados operativos: `pendiente_caja`, `aprobado`, `rechazado`, `en_cocina`, `preparando`, `listo`, `entregado`, `cancelado`.
- Estados de pago: `pendiente`, `pagado`, `pago_al_entregar`, `anulado`.
- Roles: `superadmin`, `cajero`, `cocina`.
- Caja y Cocina se actualizan por Realtime y se resincronizan tras desconexión.
- Fechas y reportes se interpretan en `America/Lima` y todas las listas extensas se paginan.
- Cada transición se audita dentro de la misma transacción que modifica el pedido.
- Nunca se expone `service_role`; RLS/RPC protegen todas las operaciones.

## Review Focus

- Doble clic, dos cajeros o reintentos concurrentes: una transición debe ejecutarse una sola vez.
- Variantes del mismo producto: la suma de cantidades debe compararse con stock y nunca dejarlo negativo.
- Pedido creado y WhatsApp bloqueado: debe conservar código/mensaje sin duplicar el pedido.
- Realtime desconectado o evento perdido: la recarga/reconexión debe recuperar el estado oficial.
- Cancelación después de enviar a Cocina: debe conservar auditoría y generar reversión/ajuste sin borrar la venta.

---

### Task 1: Esquema de pedidos, roles y contratos de seguridad

**Files:**
- Create: `supabase/migrations/005_pedidos_caja_cocina_bitacora.sql`
- Create: `tests/order-schema.test.js`

**Interfaces:**
- Produces: tablas `pedidos`, `detalle_pedidos`, `bitacora_operacion`; rol `cocina`; restricciones de estados y privilegios base.
- Consumes: `productos`, `ventas`, `detalle_ventas`, `perfiles` e `is_superadmin()` existentes.

- [ ] **Step 1: Escribir pruebas contractuales fallidas del esquema**

Probar nombres/columnas, checks exactos de estados, claves foráneas, índices por estado/fecha, RLS habilitado, bitácora sin políticas de update/delete, rol `cocina` y ausencia de grants directos para `anon`.

- [ ] **Step 2: Ejecutar RED**

Run: `npm test -- tests/order-schema.test.js`
Expected: FAIL porque la migración 005 no existe.

- [ ] **Step 3: Crear la migración acumulativa**

Usar `supabase migration new pedidos_caja_cocina_bitacora` y colocar el SQL en el archivo creado. No modificar migraciones aplicadas; si el nombre generado difiere, actualizar este plan y el test con una ruling en el ledger.

- [ ] **Step 4: Implementar RLS y privilegios mínimos**

Anon sin lectura directa; cajero con lectura operativa; cocina solo desde `en_cocina` hasta `listo`; superadmin con lectura global. Revocar escritura directa y reservarla a RPC.

- [ ] **Step 5: Ejecutar GREEN y verificación SQL local**

Run: `npm test -- tests/order-schema.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations tests/order-schema.test.js
git commit -m "feat: crear esquema operativo de pedidos"
```

### Task 2: RPC transaccionales, inventario y bitácora

**Files:**
- Modify: migración creada en Task 1
- Create: `tests/order-rpc-contract.test.js`
- Create: `tests/order-state-machine.test.js`
- Create: `public/order-domain.js`

**Interfaces:**
- Produces: `crear_pedido_publico`, `aprobar_pedido`, `rechazar_pedido`, `enviar_pedido_cocina`, `actualizar_estado_cocina`, `entregar_pedido`, `cancelar_pedido`.
- Produces: `ORDER_TRANSITIONS`, `canTransition(from, to, role)` y normalizadores puros en `public/order-domain.js`.

- [ ] **Step 1: Escribir pruebas RED de estados y autorización**

Probar todas las transiciones válidas y rechazar saltos, retrocesos, rol incorrecto, doble aprobación y motivo vacío.

- [ ] **Step 2: Implementar el dominio puro y ejecutar GREEN**

Run: `npm test -- tests/order-state-machine.test.js`
Expected: PASS.

- [ ] **Step 3: Escribir contratos RED de las RPC**

Comprobar `security definer` con `search_path` fijo, revocación a `public`, grants específicos, `auth.uid()`/rol, bloqueo `for update`, agregación de stock, cálculo monetario en SQL y escritura de bitácora en cada función.

- [ ] **Step 4: Implementar creación pública idempotente**

`crear_pedido_publico(payload jsonb, idempotency_key uuid)` acepta IDs, cantidades y opciones permitidas; consulta precios oficiales; devuelve `{id,codigo,total,estado}`. La misma clave devuelve el mismo pedido.

- [ ] **Step 5: Implementar transiciones y venta atómica**

`enviar_pedido_cocina` bloquea productos, valida stock agregado, descuenta, crea exactamente una venta/detalles, enlaza `venta_id` y audita. Cancelación posterior genera ajuste/reversión trazable.

- [ ] **Step 6: Ejecutar suites del task**

Run: `npm test -- tests/order-state-machine.test.js tests/order-rpc-contract.test.js tests/order-schema.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add public/order-domain.js supabase/migrations tests/order-*.test.js
git commit -m "feat: implementar ciclo transaccional de pedidos"
```

### Task 3: Cliente, registro previo y WhatsApp manual

**Files:**
- Create: `public/customer-order.js`
- Create: `tests/customer-order.test.js`
- Modify: `public/client.js`
- Modify: `public/index.html`
- Modify: `public/order-flow.css`

**Interfaces:**
- Consumes: `crear_pedido_publico` y validación de carrito existente.
- Produces: `buildOrderPayload(cart, form)`, `createCustomerOrder(client, payload, idempotencyKey)`, `buildWhatsAppMessage(order)` y `retryWhatsApp(order)`.

- [ ] **Step 1: Escribir pruebas RED del payload y mensaje**

Probar que no envía precios confiables, agrega variantes por producto, conserva personalizaciones permitidas y genera mensaje con código, total oficial, modalidad y productos.

- [ ] **Step 2: Implementar funciones puras y ejecutar GREEN**

Run: `npm test -- tests/customer-order.test.js`
Expected: PASS.

- [ ] **Step 3: Escribir prueba RED de idempotencia y fallo de ventana**

Simular respuesta exitosa seguida de `window.open` bloqueado; afirmar que reintentar reutiliza pedido/código y no llama otra vez a la RPC.

- [ ] **Step 4: Integrar el checkout**

Crear pedido después de revalidar, mostrar progreso, abrir WhatsApp, conservar código/mensaje y ofrecer Copiar/Reintentar. Ante fallo previo a creación, conservar carrito y no abrir WhatsApp.

- [ ] **Step 5: Verificar accesibilidad/móvil y suite completa**

Run: `npm test`
Expected: todas las pruebas PASS.

- [ ] **Step 6: Commit**

```bash
git add public tests/customer-order.test.js
git commit -m "feat: registrar pedidos antes de whatsapp"
```

### Task 4: Bandeja de Caja en tiempo real

**Files:**
- Create: `public/cashier-data.js`
- Create: `public/cashier-render.js`
- Create: `tests/cashier-data.test.js`
- Create: `tests/cashier-render.test.js`
- Modify: `public/admin.js`
- Modify: `public/admin.html`
- Modify: `public/style.css`

**Interfaces:**
- Produces: `loadCashierOrders(client, filters)`, `subscribeCashierOrders(client, onChange)`, `renderCashierBoard(model)` y acciones RPC.
- Consumes: RPC de Task 2 y perfil `cajero|superadmin`.

- [ ] **Step 1: Escribir pruebas RED de carga, filtros y resincronización**

Probar paginación, orden por antigüedad, búsqueda de código, filtros de turno y que un evento Realtime desencadena una nueva consulta oficial.

- [ ] **Step 2: Implementar modelo de datos y ejecutar GREEN**

Run: `npm test -- tests/cashier-data.test.js`
Expected: PASS.

- [ ] **Step 3: Escribir pruebas RED del tablero y permisos**

Probar estados carga/vacío/error; botones aprobar/rechazar/enviar/cancelar según estado; motivo obligatorio; detalle completo y acciones ausentes para roles no autorizados.

- [ ] **Step 4: Implementar render y controlador**

Añadir pestaña Caja, aviso de nuevos pedidos, bloqueo durante RPC, conflicto concurrente con recarga y registro de pago/método.

- [ ] **Step 5: Ejecutar pruebas de Caja y suite**

Run: `npm test -- tests/cashier-data.test.js tests/cashier-render.test.js && npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public tests/cashier-*.test.js
git commit -m "feat: agregar bandeja operativa de caja"
```

### Task 5: Tablero de Cocina en tiempo real

**Files:**
- Create: `public/kitchen-data.js`
- Create: `public/kitchen-render.js`
- Create: `tests/kitchen-data.test.js`
- Create: `tests/kitchen-render.test.js`
- Modify: `public/admin.js`
- Modify: `public/admin.html`
- Modify: `public/style.css`

**Interfaces:**
- Produces: `loadKitchenOrders`, `subscribeKitchenOrders`, `renderKitchenBoard` y acciones `preparando|listo`.
- Consumes: rol `cocina|superadmin` y `actualizar_estado_cocina`.

- [ ] **Step 1: Escribir pruebas RED de visibilidad y columnas**

Probar que excluye pendientes/aprobados/rechazados, agrupa `en_cocina`, `preparando`, `listo` y muestra antigüedad, productos, cantidad y notas sin datos financieros innecesarios.

- [ ] **Step 2: Implementar datos/render y ejecutar GREEN**

Run: `npm test -- tests/kitchen-data.test.js tests/kitchen-render.test.js`
Expected: PASS.

- [ ] **Step 3: Integrar rol, Realtime y conflictos**

El rol cocina entra directamente a Cocina; no ve Caja, productos administrativos, trabajadores ni finanzas. Realtime siempre resincroniza antes de pintar.

- [ ] **Step 4: Verificar teclado, contraste y diseño responsive**

Probar acciones por teclado, columnas móviles y estados de reconexión.

- [ ] **Step 5: Ejecutar suite y commit**

Run: `npm test`
Expected: PASS.

```bash
git add public tests/kitchen-*.test.js
git commit -m "feat: agregar tablero de cocina"
```

### Task 6: Bitácora y reportes diarios/históricos

**Files:**
- Create: `public/operations-report.js`
- Create: `tests/operations-report.test.js`
- Modify: `public/admin-data.js`
- Modify: `public/admin-render.js`
- Modify: `public/admin.js`
- Modify: `public/style.css`

**Interfaces:**
- Produces: `loadOperationsReport(client, filters)`, `buildOperationsMetrics(dataset)`, `renderOrderTimeline(order, events)` y `renderAuditLog(events)`.

- [ ] **Step 1: Escribir pruebas RED de hoy e histórico**

Probar límites `America/Lima`, rangos inclusivos, paginación, filtros por estado/pago/canal/mesa/código/actor y exclusión demo por defecto.

- [ ] **Step 2: Implementar consultas y métricas**

Calcular pedidos, venta, ticket, pagos, rechazos, cancelaciones, tiempos Caja/Cocina y ranking de productos en céntimos/milisegundos.

- [ ] **Step 3: Escribir pruebas RED de bitácora y timeline**

Probar orden cronológico, actor/rol, estados anterior/nuevo, motivo y escape HTML.

- [ ] **Step 4: Integrar secciones Admin**

Añadir Hoy, Histórico, Pedidos y Bitácora solo para superadmin; cargar datos reales y mostrar vacío/error sin cifras falsas.

- [ ] **Step 5: Ejecutar suite y commit**

Run: `npm test`
Expected: PASS.

```bash
git add public tests/operations-report.test.js
git commit -m "feat: agregar bitacora y reportes operativos"
```

### Task 7: Aplicación en Supabase, verificación E2E y lanzamiento en Render

**Files:**
- Create: `docs/pedidos-caja-cocina.md`
- Create: `.superpowers/sdd/2026-11-28-flujo-pedidos-caja-cocina-bitacora/verify-orders.sql` (scratch, no commit)
- Modify: `README.md`
- Modify: `render.yaml` si la CSP o configuración real lo requiere

**Interfaces:**
- Consumes: todos los tasks anteriores.
- Produces: migración aplicada, roles de prueba, recorrido E2E verificado y despliegue público comprobado.

- [ ] **Step 1: Ejecutar verificación local completa**

Run: `npm test && git diff --check`
Expected: PASS, cero fallos.

- [ ] **Step 2: Ejecutar asesores y aplicar migración al proyecto enlazado**

Descubrir comandos con `supabase db advisors --help` y `supabase db query --help`; ejecutar asesores de seguridad, resolver errores, aplicar la migración y consultar tablas/políticas/privilegios. Detenerse ante solicitud de secretos o cambio destructivo no previsto.

- [ ] **Step 3: Crear cuentas/roles de prueba controlados**

Usar cuentas autorizadas de cajero y cocina sin guardar contraseñas en el repositorio. Verificar RLS con cada rol y eliminar/revocar datos de prueba al terminar cuando corresponda.

- [ ] **Step 4: Verificar el recorrido real completo**

En servidor local: crear pedido, comprobar código y WhatsApp manual, aprobar en Caja, pagar, enviar, preparar, marcar listo, entregar y consultar bitácora/reportes. Repetir fallos clave: popup bloqueado, doble clic, stock insuficiente, rol incorrecto y reconexión.

- [ ] **Step 5: Documentar operación**

Explicar roles, estados, apertura/cierre, búsqueda histórica, recuperación de pedidos pendientes y diagnóstico de Realtime.

- [ ] **Step 6: Publicar mediante el remoto conectado a Render**

Confirmar remoto/rama/servicio, hacer push no forzado de los commits aprobados y observar el despliegue hasta estado exitoso. Si Render no está conectado, usar su CLI/API autenticada sin exponer credenciales y registrar la URL final.

- [ ] **Step 7: Verificar producción**

Abrir la URL Render y repetir cliente → Caja → Cocina → bitácora con un pedido de prueba claramente marcado; confirmar CSP, Realtime, móvil y ausencia de errores de consola. Limpiar el pedido de prueba mediante la operación auditada correspondiente, no con borrado manual.

- [ ] **Step 8: Commit documental final**

```bash
git add README.md docs/pedidos-caja-cocina.md render.yaml
git commit -m "docs: explicar operacion de pedidos"
```
