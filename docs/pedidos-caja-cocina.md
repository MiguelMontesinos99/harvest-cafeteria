# Operación de pedidos, Caja y Cocina

## Flujo diario

1. El cliente arma su carrito, indica nombre, celular, modalidad y pago sugerido.
2. El sitio registra el pedido en Supabase y recibe un código `H-...` y el total oficial.
3. El sitio abre WhatsApp únicamente para la conversación manual. No existe integración con la API de WhatsApp.
4. Caja revisa el pedido y decide aprobarlo o rechazarlo. Al aprobar registra si está pagado o se cobrará al entregar y el método de pago.
5. Caja envía el pedido aprobado a Cocina. En ese momento se descuenta inventario y se genera la venta de forma atómica.
6. Cocina mueve el pedido de **Por preparar** a **Preparando** y luego a **Listo**.
7. Caja marca el pedido listo como **Entregado**.

Reintentar WhatsApp no crea otro pedido. Si la ventana es bloqueada, el cliente conserva el código y puede volver a abrir WhatsApp o copiar el mensaje.

## Roles

- `cajero`: Caja, turno, ventas y stock. Puede aprobar, rechazar, enviar a Cocina, entregar y cancelar dentro de las reglas de estado.
- `cocina`: entra directamente al tablero de Cocina. No ve Caja, ventas, finanzas, trabajadores ni configuración.
- `superadmin`: ve Caja, Cocina, operación de hoy, pedidos históricos, bitácora y las secciones administrativas.

Las cuentas nuevas nacen como `cajero`. El rol `cocina` debe asignarse de forma controlada en `public.perfiles` por un administrador autorizado.

## Apertura y cierre

- Al abrir, Caja debe revisar primero los pedidos más antiguos en **Pendiente de Caja**.
- Antes de cerrar, revisar las columnas de Caja y Cocina. No deberían quedar pedidos `aprobado`, `en_cocina`, `preparando` o `listo` sin una decisión operativa.
- Los pedidos que no puedan completarse deben cancelarse desde la interfaz, indicando un motivo. No se deben borrar filas manualmente.
- Una cancelación posterior al envío a Cocina restaura inventario, cancela la venta y, si estaba pagada, registra la reversión financiera.

## Reportes y bitácora

- **Hoy** usa límites de fecha de `America/Lima` y muestra pedidos, ventas cobradas, ticket, rechazos, cancelaciones y tiempos promedio.
- **Histórico** permite consultar todos los días por rango, estado y código.
- **Pedidos** muestra el recorrido cronológico completo de cada pedido.
- **Bitácora** identifica fecha, actor, rol, acción, estados anterior/nuevo y motivo.

La bitácora es de solo lectura para el superadministrador. Las transiciones y el evento de auditoría se escriben dentro de la misma transacción.

## Recuperación y diagnóstico

- Caja y Cocina recargan el estado oficial tras cada evento Realtime. El botón **Actualizar** permite resincronizar manualmente.
- Si una acción informa que el pedido cambió, significa que otro operador actuó primero; la pantalla vuelve a consultar Supabase.
- Si un pedido no aparece en Cocina, comprobar que Caja lo aprobó y pulsó **Enviar a Cocina**.
- Si el cliente tiene código pero WhatsApp no abrió, el pedido ya existe: debe usar **Abrir WhatsApp** o **Copiar mensaje**, nunca reconstruir el carrito.
- Si no cargan los paneles, comprobar sesión, rol en `perfiles`, conectividad con Supabase y que Realtime incluya `public.pedidos`.

## Verificación técnica

```powershell
npm test
npx --yes supabase@latest migration list --remote
npx --yes supabase@latest db advisors --remote --type security --level error --fail-on error
npx --yes supabase@latest db advisors --remote --type performance --level error --fail-on error
```

Nunca se debe publicar una clave `service_role` en el navegador ni en el repositorio.
