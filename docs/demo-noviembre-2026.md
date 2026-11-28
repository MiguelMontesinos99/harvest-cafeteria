# Entorno demo de noviembre de 2026

Este escenario representa la operación de Harvest entre el lunes 2 y el martes 24 de noviembre de 2026. No genera ventas los domingos, usa 15 mesas y conserva importes exactos entre cada venta y sus detalles.

## Instalación

En un proyecto Supabase nuevo, abre el SQL Editor y ejecuta estos archivos completos, uno por uno y en este orden:

1. `supabase/migrations/001_harvest.sql`
2. `supabase/migrations/002_roles.sql`
3. `supabase/migrations/003_catalogo_y_operacion_demo.sql`
4. `supabase/migrations/004_demo_noviembre_2026.sql`

La migración 003 crea el catálogo compartido, el detalle de ventas y sus políticas RLS. La 004 elimina exclusivamente la semilla demo anterior y vuelve a insertarla, por lo que puede repetirse sin duplicar datos ni borrar operaciones reales.

Después, configura `public/config.js` con la URL y clave publicable del proyecto. La clave `service_role` no debe aparecer en archivos públicos.

## Identificación y verificación

Los registros sintéticos usan `es_demo = true`. En el SQL Editor, ejecuta estas comprobaciones:

```sql
select min(created_at at time zone 'America/Lima')::date,
       max(created_at at time zone 'America/Lima')::date,
       count(*)
from public.ventas
where es_demo;

select count(*) as ventas_en_domingo
from public.ventas
where es_demo
  and extract(isodow from created_at at time zone 'America/Lima') = 7;

select count(*) as totales_incorrectos
from (
  select v.id
  from public.ventas v
  join public.detalle_ventas d on d.venta_id = v.id
  where v.es_demo
  group by v.id, v.total
  having v.total <> sum(d.subtotal)
) diferencias;
```

El rango esperado es `2026-11-02` a `2026-11-24`; `ventas_en_domingo` y `totales_incorrectos` deben ser cero. Ejecuta nuevamente la migración 004 y confirma que los conteos no cambian para comprobar la idempotencia.

## Regeneración

La semilla se produce a partir de un generador determinístico:

```powershell
node scripts/generate-demo-sql.js
git diff --exit-code -- supabase/migrations/004_demo_noviembre_2026.sql
```

La segunda orden no debe mostrar diferencias. Si se modifica deliberadamente el generador, revisa el SQL resultante, ejecuta `npm test` y aplica de nuevo la migración 004.

## Limpieza segura

Ejecuta la limpieza dentro de una transacción. El orden respeta las claves foráneas y cada sentencia limita el borrado a `es_demo = true`:

```sql
begin;
delete from public.ventas
where es_demo = true
  and (created_at at time zone 'America/Lima')::date between '2026-11-02' and '2026-11-24';
delete from public.movimientos_financieros
where es_demo = true and fecha between '2026-11-02' and '2026-11-24';
delete from public.proveedores
where es_demo = true and id::text like '40000000-0000-4000-8000-%';
delete from public.trabajadores
where es_demo = true and id::text like '50000000-0000-4000-8000-%';
delete from public.productos
where es_demo = true and id::text like '10000000-0000-4000-8000-%';
commit;
```

Antes de confirmar en un proyecto con información real, sustituye temporalmente `commit` por `rollback` y revisa los conteos afectados dentro de la misma transacción.

## Revisión funcional

- La carta carga los seis productos desde Supabase; si la red falla, informa que usa el respaldo.
- Un producto oculto o agotado no se agrega ni se confirma.
- Un cambio de precio obliga a revisar y confirmar otra vez el carrito.
- El panel muestra la etiqueta `Entorno demo · datos hasta el 24/11/2026` y sus ocho secciones.
- Un cajero no ve acciones exclusivas del superadministrador.
