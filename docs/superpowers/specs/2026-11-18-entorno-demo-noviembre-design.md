# Entorno demo de noviembre y catálogo unificado

## Objetivo

Convertir el panel administrativo de Harvest en un entorno demo coherente y navegable, respaldado por datos persistentes en Supabase, que represente la operación de la cafetería del lunes 2 al martes 24 de noviembre de 2026. La carta pública, el carrito, el inventario, las ventas y los indicadores administrativos usarán el mismo catálogo de productos.

## Periodo y reglas de operación

- El escenario abarca del 2 al 24 de noviembre de 2026, ambos inclusive.
- Harvest opera de lunes a sábado; no se generan ventas los domingos 8, 15 y 22.
- De lunes a jueves se simulan aproximadamente entre 35 y 50 ventas diarias.
- Los viernes se simulan aproximadamente entre 60 y 75 ventas.
- Los sábados se simulan aproximadamente entre 70 y 90 ventas.
- De lunes a jueves los picos se concentran entre 12:00 y 15:00 y entre 17:30 y 19:30.
- Viernes y sábado concentran más volumen y un consumo promedio mayor.
- La cafetería opera con 15 mesas. Cada venta presencial identifica una mesa entre 1 y 15 y entre 1 y 5 clientes.
- Los medios de pago demo son efectivo, Yape/Plin y tarjeta, distribuidos en proporciones realistas.
- El conjunto generado es determinístico: una reinstalación produce las mismas fechas, consumos y métricas.

## Catálogo único

Supabase será la fuente oficial del catálogo. La tabla `productos` conservará como mínimo nombre, categoría, descripción, precio, stock actual, stock mínimo, disponibilidad, temporada y capacidad de personalización.

El catálogo inicial incluirá los seis productos que hoy aparecen en la carta pública:

- Café americano — S/ 10.00
- Flat white — S/ 12.00
- Cold brew — S/ 14.00
- Panini caprese — S/ 19.00
- Pancakes de frutos — S/ 22.00
- Keke de plátano — S/ 10.00

La carta pública consultará los productos disponibles desde Supabase. Crear o editar un producto desde el panel actualizará la carta sin modificar código ni desplegar nuevamente. Los productos ocultos o sin stock no podrán añadirse al carrito. El acceso anónimo permitirá exclusivamente leer productos disponibles; las modificaciones seguirán protegidas por autenticación y rol.

La aplicación conservará un catálogo mínimo de respaldo para una interrupción temporal de Supabase. Este respaldo no reemplaza la fuente oficial ni permite operaciones administrativas.

## Modelo de ventas demo

La tabla `ventas` se ampliará para representar fecha y hora, mesa, cantidad de clientes, canal, método de pago, estado y la marca `es_demo`. Se creará `detalle_ventas` para relacionar cada venta con sus productos, cantidades, precios unitarios y subtotales.

Cada total de venta será exactamente igual a la suma de sus detalles. Los detalles se relacionarán mediante el ID real del producto, por lo que el historial conservará coherencia aunque después cambie su nombre. Todos los registros generados se marcarán como demo y podrán eliminarse sin afectar operaciones reales.

Las migraciones nuevas serán acumulativas y no modificarán los archivos `001_harvest.sql` ni `002_roles.sql`. La semilla de noviembre será idempotente: al ejecutarse nuevamente reemplazará únicamente los datos demo del periodo, sin duplicarlos ni borrar información real.

## Datos administrativos relacionados

El escenario incluirá proveedores, trabajadores, sueldos y movimientos financieros ficticios coherentes con el mismo periodo. Los egresos representarán compras de insumos, planilla, servicios y otros costos razonables. Los ingresos operativos procederán de las ventas demo, evitando contabilizarlos dos veces.

Todos los registros sintéticos tendrán una marca demo cuando corresponda, de manera que se puedan identificar y retirar de forma segura.

## Panel administrativo

Las secciones existentes dejarán de mostrar marcadores vacíos:

- **Resumen:** venta acumulada, pedidos, clientes atendidos, ticket promedio, rotación de mesas y utilidad estimada.
- **Ventas:** listado por fecha y hora con mesa, clientes, productos, pago y total.
- **Productos:** creación y edición del catálogo compartido con la carta.
- **Inventario:** existencias, mínimos, disponibilidad y alertas de stock.
- **Proveedores:** directorio y estado de proveedores demo.
- **Trabajadores:** equipo, cargo y estado.
- **Sueldos:** remuneraciones y resumen de planilla.
- **Finanzas:** ingresos, egresos, resultado estimado y movimientos del periodo.

El resumen mostrará tendencias por día y hora, distribución de medios de pago, productos más vendidos y rotación de mesas. Los gráficos se construirán con HTML, CSS y SVG, sin incorporar una biblioteca externa.

El panel mostrará de forma visible la etiqueta `Entorno demo · datos hasta el 24/11/2026`. El superadministrador tendrá acceso completo; el cajero conservará una vista limitada a las funciones operativas definidas actualmente.

## Flujo de datos y seguridad

1. La carta pública lee productos disponibles mediante la clave publicable de Supabase.
2. El carrito usa los IDs y precios recibidos del catálogo oficial.
3. El panel autenticado consulta productos, ventas, detalles y entidades administrativas según las políticas RLS.
4. El navegador calcula las presentaciones y agregados del dashboard a partir de registros reales, sin cifras mensuales escritas manualmente.
5. Las operaciones administrativas validan el rol en Supabase; la interfaz por sí sola no concede permisos.

Nunca se expondrá una clave `service_role` en el repositorio ni en el navegador.

## Estados de error

- Si Supabase no responde, la carta usa el catálogo de respaldo y muestra una experiencia funcional de consulta y carrito.
- Si Supabase no responde en el panel, se informa que los datos administrativos no están disponibles sin destruir la sesión ni mostrar métricas falsas.
- Si falta una migración, el panel muestra un mensaje que identifica la configuración pendiente.
- Si un producto deja de estar disponible entre la carga de la carta y la operación, el carrito impide confirmar ese producto y solicita actualizar.
- Las vistas vacías muestran estados explicativos, no tablas rotas ni valores ambiguos.

## Pruebas y criterios de aceptación

Las pruebas automatizadas cubrirán como mínimo:

- No existen ventas demo en domingos ni después del 24 de noviembre de 2026.
- Todas las mesas están entre 1 y 15 y la cantidad de clientes entre 1 y 5.
- Viernes y sábado presentan más actividad que un día promedio de lunes a jueves.
- Los picos de lunes a jueves se concentran en las franjas acordadas.
- Cada total coincide con la suma exacta de sus detalles.
- Todos los detalles apuntan a productos existentes.
- El catálogo de Supabase, la carta y el carrito conservan IDs y precios consistentes.
- Un producto oculto o sin stock no se puede comprar desde la carta.
- Volver a ejecutar la semilla no duplica datos demo ni altera datos reales.
- Las políticas RLS permiten lectura pública solo de productos disponibles y reservan las modificaciones al personal autorizado.
- El dashboard maneja correctamente carga, datos vacíos, error de red y esquema desactualizado.

La verificación final incluirá la suite automatizada, una revisión local del panel y la comprobación del flujo completo contra el proyecto Supabase reactivado.

## Despliegue

El código se publicará en GitHub y Render desplegará automáticamente el sitio estático. Las migraciones nuevas se ejecutarán una vez en el SQL Editor del proyecto Supabase. La semilla demo podrá ejecutarse junto con las migraciones y no requerirá secretos en el frontend.
