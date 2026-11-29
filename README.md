# Harvest Cafetería

Sistema de cafetería en HTML, CSS y JavaScript puro.

## Roles

- **Superadmin:** operación de hoy, histórico, bitácora, Caja, Cocina, finanzas, trabajadores, inventario y configuración.
- **Cajero:** bandeja de Caja, cobro, aprobación/rechazo, envío a Cocina, entrega, ventas y stock.
- **Cocina:** tablero aislado para iniciar preparación y marcar pedidos listos.
- **Cliente:** carta, registro del pedido y conversación manual por WhatsApp, además de reservas.

## Configuración

1. Crea un proyecto nuevo en Supabase.
2. Ejecuta todas las migraciones de `supabase/migrations` en orden o usa `npx supabase db push --remote` sobre el proyecto enlazado.
3. Copia la URL y la clave publicable a `public/config.js`; nunca uses una clave `service_role` en el navegador.
4. Antes de ejecutar la migración 003, cambia el correo de `configuracion_harvest` por el primer correo autorizado y usa el mismo valor en `public/config.js`.
5. En Render, cambia `TU-PROYECTO.supabase.co` por tu dominio real de Supabase en la CSP de `render.yaml`.

La migración 004 instala el entorno demo determinístico del 2 al 24 de noviembre de 2026. Consulta [docs/demo-noviembre-2026.md](docs/demo-noviembre-2026.md) para regenerarlo, verificarlo o retirarlo sin afectar registros reales.

El flujo operativo registra el pedido antes de abrir WhatsApp; WhatsApp es estrictamente manual y no usa API. Consulta [docs/pedidos-caja-cocina.md](docs/pedidos-caja-cocina.md) para roles, estados, cierre diario, reportes y recuperación.

## Desarrollo y pruebas

```powershell
npm test
node scripts/generate-demo-sql.js
```

Sirve `public/` con un servidor HTTP local; los módulos ES no funcionan correctamente abriendo `index.html` mediante `file://`.

El primer usuario cuyo correo coincida con `HARVEST_SUPERADMIN_EMAIL` obtiene el rol `superadmin`; las demás cuentas empiezan como `cajero` y el superadmin puede cambiar sus roles desde Supabase.
