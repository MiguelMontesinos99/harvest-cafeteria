begin;

alter table public.perfiles drop constraint if exists perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check
  check (rol in ('superadmin','cajero','cocina'));

create table public.pedidos(
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  idempotency_key uuid not null unique,
  estado text not null default 'pendiente_caja'
    check (estado in ('pendiente_caja','aprobado','rechazado','en_cocina','preparando','listo','entregado','cancelado')),
  estado_pago text not null default 'pendiente'
    check (estado_pago in ('pendiente','pagado','pago_al_entregar','anulado')),
  metodo_pago text check (metodo_pago is null or metodo_pago in ('efectivo','yape_plin','tarjeta')),
  canal text not null default 'para_llevar' check (canal in ('mesa','para_llevar')),
  mesa smallint check (mesa between 1 and 15),
  clientes smallint not null default 1 check (clientes between 1 and 5),
  cliente_nombre text not null default '',
  cliente_telefono text not null default '',
  observacion_cliente text not null default '',
  total numeric(10,2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now(),
  aprobado_at timestamptz,
  enviado_cocina_at timestamptz,
  preparando_at timestamptz,
  listo_at timestamptz,
  entregado_at timestamptz,
  cancelado_at timestamptz,
  aprobado_por uuid references public.perfiles(id),
  enviado_cocina_por uuid references public.perfiles(id),
  entregado_por uuid references public.perfiles(id),
  venta_id uuid references public.ventas(id),
  es_demo boolean not null default false,
  check ((canal = 'mesa' and mesa is not null) or canal = 'para_llevar')
);

create table public.detalle_pedidos(
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  producto_id uuid not null references public.productos(id),
  producto_nombre text not null,
  personalizacion jsonb not null default '{}'::jsonb,
  cantidad integer not null check (cantidad > 0),
  precio_unitario numeric(10,2) not null check (precio_unitario >= 0),
  recargo_unitario numeric(10,2) not null default 0 check (recargo_unitario >= 0),
  subtotal numeric(10,2) not null check (subtotal = round((precio_unitario + recargo_unitario) * cantidad, 2)),
  created_at timestamptz not null default now()
);

create table public.bitacora_operacion(
  id bigint generated always as identity primary key,
  entidad text not null,
  entidad_id uuid not null,
  accion text not null,
  estado_anterior text,
  estado_nuevo text,
  actor_id uuid references public.perfiles(id),
  actor_rol text,
  actor_email text,
  motivo text not null default '',
  datos jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index pedidos_estado_created_at_idx on public.pedidos(estado, created_at);
create index pedidos_created_at_idx on public.pedidos(created_at);
create index detalle_pedidos_pedido_idx on public.detalle_pedidos(pedido_id);
create index bitacora_entidad_created_at_idx on public.bitacora_operacion(entidad, entidad_id, created_at);
create index bitacora_actor_created_at_idx on public.bitacora_operacion(actor_id, created_at);

alter table public.pedidos enable row level security;
alter table public.detalle_pedidos enable row level security;
alter table public.bitacora_operacion enable row level security;

revoke all on table public.pedidos from anon, authenticated;
revoke all on table public.detalle_pedidos from anon, authenticated;
revoke all on table public.bitacora_operacion from anon, authenticated;
grant select on table public.pedidos, public.detalle_pedidos, public.bitacora_operacion to authenticated;

create policy pedidos_caja_lectura on public.pedidos for select to authenticated
using (exists(select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('cajero','superadmin')));

create policy pedidos_cocina_lectura on public.pedidos for select to authenticated
using (exists(select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'cocina')
  and estado in ('en_cocina','preparando','listo'));

create policy detalle_pedidos_equipo_lectura on public.detalle_pedidos for select to authenticated
using (exists(
  select 1 from public.pedidos pedido
  join public.perfiles p on p.id = auth.uid()
  where pedido.id = pedido_id
    and (p.rol in ('cajero','superadmin') or (p.rol = 'cocina' and pedido.estado in ('en_cocina','preparando','listo')))
));

create policy bitacora_superadmin_lectura on public.bitacora_operacion for select to authenticated
using (exists(select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'superadmin'));

commit;
