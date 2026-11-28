# Harvest Cafetería

Sistema de cafetería en HTML, CSS y JavaScript puro.

## Roles

- **Superadmin:** finanzas, trabajadores, sueldos, proveedores, inventario, productos, ventas y configuración.
- **Cajero:** stock y productos del día, registro de pedidos y ventas.
- **Cliente:** carta, carrito a WhatsApp y reserva de mesa o salón.

## Configuración

1. Crea un proyecto nuevo en Supabase.
2. Ejecuta, en orden, las migraciones `001_harvest.sql`, `002_roles.sql`, `003_catalogo_y_operacion_demo.sql` y `004_demo_noviembre_2026.sql` desde el SQL Editor.
3. Copia la URL y la clave publicable a `public/config.js`; nunca uses una clave `service_role` en el navegador.
4. Antes de ejecutar la migración 003, cambia el correo de `configuracion_harvest` por el primer correo autorizado y usa el mismo valor en `public/config.js`.
5. En Render, cambia `TU-PROYECTO.supabase.co` por tu dominio real de Supabase en la CSP de `render.yaml`.

La migración 004 instala el entorno demo determinístico del 2 al 24 de noviembre de 2026. Consulta [docs/demo-noviembre-2026.md](docs/demo-noviembre-2026.md) para regenerarlo, verificarlo o retirarlo sin afectar registros reales.

## Desarrollo y pruebas

```powershell
npm test
node scripts/generate-demo-sql.js
```

Sirve `public/` con un servidor HTTP local; los módulos ES no funcionan correctamente abriendo `index.html` mediante `file://`.

El primer usuario cuyo correo coincida con `HARVEST_SUPERADMIN_EMAIL` obtiene el rol `superadmin`; las demás cuentas empiezan como `cajero` y el superadmin puede cambiar sus roles desde Supabase.
