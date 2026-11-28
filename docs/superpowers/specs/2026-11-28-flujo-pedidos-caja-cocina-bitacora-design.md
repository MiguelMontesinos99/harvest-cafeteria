# Flujo manual de pedidos, Caja, Cocina y bitácora

## Objetivo

Incorporar a Harvest un flujo operativo completo en el que el cliente registra su pedido antes de abrir WhatsApp, Caja confirma manualmente el mensaje recibido y decide aprobarlo o rechazarlo, Cocina procesa exclusivamente los pedidos enviados por Caja y el administrador conserva una bitácora verificable junto con reportes diarios e históricos.

WhatsApp seguirá siendo un canal manual. No se usará WhatsApp Business API, webhooks ni lectura automática de conversaciones.

## Alcance funcional

### Cliente

1. El cliente arma el carrito con el catálogo oficial de Supabase.
2. Antes de confirmar, el sistema vuelve a validar disponibilidad, precio y stock agregado entre todas las variantes del mismo producto.
3. Una función transaccional crea el pedido y sus detalles usando precios oficiales, nunca importes enviados por el navegador.
4. El sistema devuelve un código legible y único, por ejemplo `H-20261128-0042`.
5. Solo después de registrar el pedido se abre WhatsApp con el código, productos, modalidad, mesa si corresponde, pago indicado y total oficial.
6. La pantalla conserva el código y explica que Caja debe confirmar el pedido manualmente por WhatsApp.
7. Si WhatsApp no se abre, el pedido permanece en `pendiente_caja` y el cliente puede copiar o reintentar el mensaje sin crear un duplicado.

El cliente anónimo puede crear pedidos mediante una RPC restringida. No puede consultar pedidos, bitácoras, perfiles ni información administrativa.

### Caja

Caja dispone de una pestaña operativa en tiempo real con:

- pedidos pendientes ordenados por antigüedad;
- código, hora, modalidad, mesa, cliente, teléfono, productos, observaciones, pago indicado y total;
- búsqueda por código;
- contador y aviso visual de pedidos nuevos;
- historial de los pedidos atendidos durante el turno.

Caja compara manualmente el mensaje de WhatsApp con el pedido del sistema. Luego puede:

- **Aprobar:** confirma que el pedido es válido y registra el estado del pago.
- **Rechazar:** exige un motivo y cierra el pedido sin afectar ventas ni inventario.
- **Enviar a Cocina:** disponible solo para pedidos aprobados. La operación reserva/descuenta existencias de forma atómica y evita stock negativo.
- **Cancelar antes de Cocina:** exige motivo, registra la acción y, si ya hubo una reserva excepcional, la revierte.

El estado de pago será independiente del estado operativo:

- `pendiente`
- `pagado`
- `pago_al_entregar`
- `anulado`

Los métodos admitidos inicialmente serán `efectivo`, `yape_plin` y `tarjeta`. Caja registra quién aprobó y quién envió a Cocina.

### Cocina

El rol `cocina` accede a una vista propia y no hereda funciones de Caja ni Administración. Solo ve pedidos enviados por Caja y la información necesaria para prepararlos.

La vista se organiza en columnas:

- **Nuevos:** `en_cocina`
- **Preparando:** `preparando`
- **Listos:** `listo`

Cocina puede tomar un pedido, marcarlo como listo y devolver una observación operativa. Caja o el administrador marca finalmente `entregado`. Cocina no puede cambiar precios, pagos, trabajadores, finanzas ni catálogo.

## Estados y transiciones

Estados operativos:

1. `pendiente_caja`
2. `aprobado`
3. `rechazado`
4. `en_cocina`
5. `preparando`
6. `listo`
7. `entregado`
8. `cancelado`

Transiciones permitidas:

- `pendiente_caja → aprobado | rechazado | cancelado`
- `aprobado → en_cocina | cancelado`
- `en_cocina → preparando | cancelado`
- `preparando → listo | cancelado`
- `listo → entregado | cancelado`

No se permiten saltos, retrocesos ni ediciones directas de estado. Todas las transiciones pasan por funciones de base de datos que validan rol, estado actual y condiciones de pago/stock.

Un pedido se contabiliza como venta al pasar a `en_cocina`. Un pedido rechazado o cancelado antes de ese estado no genera venta. Las cancelaciones posteriores conservan el registro financiero y generan el ajuste correspondiente, sin borrar el historial.

## Modelo de datos

### `pedidos`

Campos principales:

- `id uuid`
- `codigo text unique`
- `estado text`
- `estado_pago text`
- `metodo_pago text`
- `canal text`
- `mesa smallint null`
- `clientes smallint`
- `cliente_nombre text`
- `cliente_telefono text`
- `observacion_cliente text`
- `total numeric(10,2)`
- `creado_at timestamptz`
- `aprobado_at`, `enviado_cocina_at`, `preparando_at`, `listo_at`, `entregado_at`, `cancelado_at`
- `aprobado_por`, `enviado_cocina_por`, `entregado_por`
- `venta_id uuid null`
- `es_demo boolean`

### `detalle_pedidos`

- `pedido_id`
- `producto_id`
- instantáneas de nombre y personalización;
- cantidad;
- precio unitario oficial;
- recargos autorizados;
- subtotal exacto.

Los subtotales y el total se calculan en la base de datos. Las personalizaciones aceptan únicamente opciones conocidas; texto libre no puede modificar precios.

### `bitacora_operacion`

Registro de solo inserción con:

- entidad y su ID;
- acción;
- estado anterior y nuevo;
- actor, rol y correo;
- fecha/hora;
- motivo u observación;
- datos relevantes en `jsonb` sin contraseñas ni secretos.

Los usuarios operativos no pueden actualizar ni eliminar la bitácora. Las funciones de transición insertan los eventos dentro de la misma transacción del cambio.

## Funciones transaccionales

- `crear_pedido_publico(payload)` valida catálogo, cantidades, opciones y total; crea pedido/detalles y devuelve código y total.
- `aprobar_pedido(pedido_id, estado_pago, metodo_pago, nota)` exige rol de Caja o superadmin.
- `rechazar_pedido(pedido_id, motivo)` exige motivo y estado pendiente.
- `enviar_pedido_cocina(pedido_id)` bloquea filas de inventario, verifica stock agregado, descuenta existencias, crea la venta y sus detalles, registra bitácora y publica el nuevo estado de manera atómica.
- `actualizar_estado_cocina(pedido_id, nuevo_estado, nota)` permite solo las transiciones de Cocina.
- `entregar_pedido(pedido_id, nota)` cierra la operación.
- `cancelar_pedido(pedido_id, motivo)` aplica las reglas de reversión y ajuste según la etapa alcanzada.

Las funciones usan bloqueo de filas para evitar doble aprobación, doble envío a Cocina o sobreventa concurrente.

## Roles y seguridad

Los roles serán:

- `superadmin`
- `cajero`
- `cocina`

RLS y privilegios:

- `anon`: ejecutar exclusivamente `crear_pedido_publico`; sin `select` directo sobre pedidos.
- `cajero`: leer pedidos operativos, aprobar/rechazar, gestionar pago, enviar a Cocina y entregar; sin finanzas globales ni administración de personal.
- `cocina`: leer pedidos desde `en_cocina` hasta `listo` y ejecutar transiciones de preparación.
- `superadmin`: acceso a operación, reportes, catálogo y bitácora.

La interfaz oculta acciones no permitidas, pero la autorización real reside en PostgreSQL. Ninguna clave secreta o `service_role` se expone en el navegador.

## Tiempo real y concurrencia

Caja y Cocina se suscriben con Supabase Realtime a cambios autorizados de `pedidos`. Cada pantalla también realiza una carga inicial y una resincronización al recuperar conexión, por lo que una notificación perdida no oculta pedidos.

Las acciones deshabilitan temporalmente el control, muestran progreso y manejan conflictos. Si otro trabajador ya cambió el pedido, la pantalla recarga el estado oficial en vez de repetir la operación.

## Administración y reportes

El panel administrativo incorpora:

- **Hoy:** pedidos por estado, venta acumulada, ticket promedio, clientes, medios de pago, tiempos promedio y productos vendidos.
- **Histórico:** selector de fecha inicial/final y filtros por estado, pago, canal, mesa, código y trabajador.
- **Pedidos:** detalle completo y línea de tiempo de cada pedido.
- **Bitácora:** filtros por fecha, actor, rol, entidad y acción.
- **Caja:** aprobados, rechazados, cancelados, pagos y cierres por trabajador.
- **Cocina:** volumen, tiempos de preparación y pedidos pendientes/listos.

Los rangos se interpretan en `America/Lima`. Las consultas se paginan y no mezclan el entorno demo con operación real salvo que el administrador seleccione explícitamente esa vista.

## Estados de error

- Si Supabase falla antes de crear el pedido, no se abre WhatsApp y el carrito se conserva.
- Si el pedido se creó pero WhatsApp no abrió, se muestra el código y un botón para copiar o reintentar el mensaje.
- Si el stock cambia antes de enviar a Cocina, la operación se rechaza sin descuentos parciales y Caja recibe el detalle del faltante.
- Si Realtime se desconecta, la pantalla indica modo reconectando y vuelve a consultar la base.
- Los errores nunca convierten pedidos en ventas ni muestran cifras administrativas inventadas.

## Migración y compatibilidad

Se creará una migración acumulativa nueva. No se editarán las migraciones ya aplicadas para introducir este subsistema. Las ventas demo existentes seguirán visibles en los reportes históricos, mientras que los pedidos nuevos usarán el flujo de estados y enlazarán su venta al enviarse a Cocina.

El panel actual se dividirá en módulos de datos, renderizado y control operativo para evitar que Caja, Cocina y Administración compartan acciones incorrectas.

## Pruebas y criterios de aceptación

Las pruebas automatizadas y la verificación integrada cubrirán:

- crear un pedido produce un código único y usa precios oficiales;
- reintentar WhatsApp no duplica el pedido;
- Caja recibe el pedido sin recargar;
- solo Caja/superadmin aprueba o rechaza;
- Cocina no recibe pedidos no enviados;
- las transiciones inválidas se rechazan;
- dos operadores no pueden aprobar o enviar dos veces el mismo pedido;
- el stock agregado entre variantes nunca queda negativo;
- rechazo y cancelación previa no generan venta;
- enviar a Cocina crea una sola venta con total exacto;
- cada transición crea un evento de bitácora con actor y hora;
- Cajero y Cocina no acceden a finanzas ni bitácora global;
- los reportes de hoy e históricos respetan `America/Lima`, filtros y paginación;
- desconexión/reconexión no pierde pedidos;
- el flujo completo funciona en escritorio y móvil.

La verificación final recorrerá cliente → WhatsApp manual → Caja → Cocina → entrega → bitácora y reportes, usando cuentas reales de cada rol en el proyecto Supabase enlazado.
