-- Catálogo único, detalle de consumos y marcas para aislar el entorno demo.
begin;

alter table public.productos add column if not exists codigo text;
alter table public.productos add column if not exists personalizable boolean not null default false;
alter table public.productos add column if not exists es_demo boolean not null default false;

update public.productos set id='10000000-0000-4000-8000-000000000001',codigo='cafe-americano' where lower(nombre)=lower('Café americano');
update public.productos set id='10000000-0000-4000-8000-000000000002',codigo='flat-white' where lower(nombre)=lower('Flat white');
update public.productos set id='10000000-0000-4000-8000-000000000003',codigo='cold-brew' where lower(nombre)=lower('Cold brew');
update public.productos set id='10000000-0000-4000-8000-000000000004',codigo='panini-caprese' where lower(nombre)=lower('Panini caprese');
update public.productos set id='10000000-0000-4000-8000-000000000005',codigo='pancakes-frutos' where lower(nombre)=lower('Pancakes de frutos');
update public.productos set id='10000000-0000-4000-8000-000000000006',codigo='keke-platano' where lower(nombre)=lower('Keke de plátano');

insert into public.productos(id,codigo,nombre,categoria,descripcion,precio,stock_actual,stock_minimo,disponible,temporada,personalizable,es_demo) values
('10000000-0000-4000-8000-000000000001','cafe-americano','Café americano','Café','Espresso intenso, agua caliente y el toque que tú elijas.',10,32,8,true,false,true,true),
('10000000-0000-4000-8000-000000000002','flat-white','Flat white','Café','Espresso doble y leche texturizada.',12,28,8,true,false,true,true),
('10000000-0000-4000-8000-000000000003','cold-brew','Cold brew','Café','Café de extracción lenta, fresco y suave.',14,21,6,true,false,true,true),
('10000000-0000-4000-8000-000000000004','panini-caprese','Panini caprese','Brunch','Pan artesanal, mozzarella y pesto.',19,14,5,true,false,false,true),
('10000000-0000-4000-8000-000000000005','pancakes-frutos','Pancakes de frutos','Brunch','Fruta fresca, yogurt y miel.',22,12,4,true,false,false,true),
('10000000-0000-4000-8000-000000000006','keke-platano','Keke de plátano','Dulces','Horneado en casa cada día.',10,16,5,true,false,false,true)
on conflict(id) do update set codigo=excluded.codigo,nombre=excluded.nombre,categoria=excluded.categoria,descripcion=excluded.descripcion,precio=excluded.precio,stock_actual=excluded.stock_actual,stock_minimo=excluded.stock_minimo,disponible=excluded.disponible,personalizable=excluded.personalizable;

create unique index if not exists productos_codigo_unique on public.productos(codigo) where codigo is not null;

alter table public.ventas add column if not exists mesa smallint check(mesa between 1 and 15);
alter table public.ventas add column if not exists clientes smallint not null default 1 check(clientes between 1 and 5);
alter table public.ventas add column if not exists canal text not null default 'mesa' check(canal in('mesa','para_llevar'));
alter table public.ventas add column if not exists es_demo boolean not null default false;

create table if not exists public.detalle_ventas(
  id uuid primary key default gen_random_uuid(),
  venta_id uuid not null references public.ventas(id) on delete cascade,
  producto_id uuid not null references public.productos(id),
  cantidad integer not null check(cantidad > 0),
  precio_unitario numeric(10,2) not null check(precio_unitario >= 0),
  subtotal numeric(10,2) not null check(subtotal = round(precio_unitario * cantidad, 2)),
  created_at timestamptz not null default now(),
  es_demo boolean not null default false
);
create index if not exists detalle_ventas_venta_idx on public.detalle_ventas(venta_id);
create index if not exists ventas_created_at_idx on public.ventas(created_at);
create index if not exists ventas_demo_idx on public.ventas(es_demo,created_at);

alter table public.proveedores add column if not exists es_demo boolean not null default false;
alter table public.trabajadores add column if not exists es_demo boolean not null default false;
alter table public.movimientos_financieros add column if not exists es_demo boolean not null default false;

alter table public.detalle_ventas enable row level security;
revoke all on table public.productos from anon;
grant select on table public.productos to anon;
revoke all on table public.detalle_ventas from anon, authenticated;
grant select, insert on table public.detalle_ventas to authenticated;
drop policy if exists productos_admin on public.productos;
create policy productos_admin on public.productos for all to authenticated using(public.is_superadmin()) with check(public.is_superadmin());
drop policy if exists productos_publicos_lectura on public.productos;
create policy productos_publicos_lectura on public.productos for select to anon using(disponible = true and stock_actual > 0);
drop policy if exists detalle_ventas_equipo_lectura on public.detalle_ventas;
create policy detalle_ventas_equipo_lectura on public.detalle_ventas for select to authenticated using(true);
drop policy if exists detalle_ventas_equipo_insertar on public.detalle_ventas;
create policy detalle_ventas_equipo_insertar on public.detalle_ventas for insert to authenticated with check(auth.uid() is not null);

revoke execute on function public.is_superadmin() from public, anon;
grant execute on function public.is_superadmin() to authenticated;
revoke execute on function public.reclamar_superadmin_harvest() from public, anon;
grant execute on function public.reclamar_superadmin_harvest() to authenticated;
revoke execute on function public.crear_perfil_harvest() from public, anon, authenticated;

create or replace function public.reclamar_superadmin_harvest()
returns boolean language plpgsql security definer set search_path=public as $$
begin
  if lower(coalesce(auth.jwt()->>'email','')) <> lower('miguelfeic5@gmail.com') then
    raise exception 'Esta cuenta no está autorizada como superadmin';
  end if;
  if exists(select 1 from public.perfiles where rol='superadmin' and id<>auth.uid()) then
    raise exception 'El superadmin ya fue asignado';
  end if;
  update public.perfiles set rol='superadmin' where id=auth.uid();
  if not found then raise exception 'Primero crea e inicia sesión con tu cuenta Harvest'; end if;
  return true;
end $$;
revoke execute on function public.reclamar_superadmin_harvest() from public, anon;
grant execute on function public.reclamar_superadmin_harvest() to authenticated;

commit;
