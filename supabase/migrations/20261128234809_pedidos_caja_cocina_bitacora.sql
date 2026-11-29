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

alter publication supabase_realtime add table public.pedidos;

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

create or replace function public.crear_pedido_publico(payload jsonb, p_idempotency_key uuid)
returns table(id uuid, codigo text, total numeric, estado text)
language plpgsql security definer set search_path = public as $$
declare
  pedido_id uuid;
  pedido_codigo text;
  item jsonb;
  producto public.productos%rowtype;
  cantidad integer;
  opciones jsonb;
  recargo numeric(10,2);
begin
  if p_idempotency_key is null then raise exception 'Falta idempotency_key'; end if;
  select p.id into pedido_id from public.pedidos p where idempotency_key = p_idempotency_key;
  if pedido_id is not null then
    return query select p.id,p.codigo,p.total,p.estado from public.pedidos p where p.id=pedido_id;
    return;
  end if;
  if jsonb_typeof(payload->'items') <> 'array' or jsonb_array_length(payload->'items') = 0 then raise exception 'Pedido vacío'; end if;
  pedido_codigo := 'H-' || to_char(timezone('America/Lima', now()),'YYYYMMDD') || '-' || upper(substr(replace(p_idempotency_key::text,'-',''),1,6));
  insert into public.pedidos(codigo,idempotency_key,canal,mesa,clientes,cliente_nombre,cliente_telefono,observacion_cliente)
  values(pedido_codigo,p_idempotency_key,coalesce(payload->>'canal','para_llevar'),nullif(payload->>'mesa','')::smallint,
    greatest(1,least(5,coalesce((payload->>'clientes')::smallint,1))),left(coalesce(payload->>'cliente_nombre',''),100),
    left(coalesce(payload->>'cliente_telefono',''),30),left(coalesce(payload->>'observacion',''),500)) returning pedidos.id into pedido_id;
  for item in select value from jsonb_array_elements(payload->'items') loop
    cantidad := coalesce((item->>'cantidad')::integer,0);
    if cantidad < 1 or cantidad > 50 then raise exception 'Cantidad inválida'; end if;
    select * into producto from public.productos where id=(item->>'producto_id')::uuid for update;
    if not found or not producto.disponible or producto.stock_actual < cantidad then raise exception 'Producto no disponible'; end if;
    opciones := coalesce(item->'personalizacion','{}'::jsonb);
    recargo := case when opciones->>'size'='Grande' then 3 else 0 end
      + case when opciones->>'milk'='Leche vegetal' then 2 else 0 end
      + case when coalesce(opciones->'extras','[]'::jsonb) ? 'Shot extra' then 2 else 0 end
      + case when coalesce(opciones->'extras','[]'::jsonb) ? 'Crema batida' then 1.5 else 0 end;
    insert into public.detalle_pedidos(pedido_id,producto_id,producto_nombre,personalizacion,cantidad,precio_unitario,recargo_unitario,subtotal)
    values(pedido_id,producto.id,producto.nombre,opciones,cantidad,producto.precio,recargo,round((producto.precio+recargo)*cantidad,2));
  end loop;
  update public.pedidos set total=(select sum(subtotal) from public.detalle_pedidos where pedido_id=pedidos.id) where pedidos.id=pedido_id;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_nuevo,datos)
  values('pedido',pedido_id,'crear_pedido','pendiente_caja',jsonb_build_object('canal',payload->>'canal'));
  return query select p.id,p.codigo,p.total,p.estado from public.pedidos p where p.id=pedido_id;
exception when unique_violation then
  return query select p.id,p.codigo,p.total,p.estado from public.pedidos p where p.idempotency_key=p_idempotency_key;
end $$;

create or replace function public.aprobar_pedido(p_pedido_id uuid, p_estado_pago text, p_metodo_pago text, p_nota text default '')
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cajero','superadmin') then raise exception 'No autorizado'; end if;
  if p_estado_pago not in ('pagado','pago_al_entregar') or p_metodo_pago not in ('efectivo','yape_plin','tarjeta') then raise exception 'Pago inválido'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update;
  if pedido.estado <> 'pendiente_caja' then raise exception 'Estado inválido'; end if;
  update public.pedidos set estado='aprobado',estado_pago=p_estado_pago,metodo_pago=p_metodo_pago,aprobado_at=now(),aprobado_por=auth.uid() where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'aprobar','pendiente_caja','aprobado',auth.uid(),actor.rol,actor.email,left(coalesce(p_nota,''),500));
  return pedido;
end $$;

create or replace function public.rechazar_pedido(p_pedido_id uuid, p_motivo text)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cajero','superadmin') then raise exception 'No autorizado'; end if;
  if length(trim(coalesce(p_motivo,'')))=0 then raise exception 'Motivo requerido'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update;
  if pedido.estado <> 'pendiente_caja' then raise exception 'Estado inválido'; end if;
  update public.pedidos set estado='rechazado',estado_pago='anulado',cancelado_at=now() where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'rechazar','pendiente_caja','rechazado',auth.uid(),actor.rol,actor.email,left(p_motivo,500));
  return pedido;
end $$;

create or replace function public.enviar_pedido_cocina(p_pedido_id uuid)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype; producto public.productos%rowtype; agregado record; requerido integer; nueva_venta_id uuid;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cajero','superadmin') then raise exception 'No autorizado'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update;
  if pedido.estado <> 'aprobado' or pedido.estado_pago not in ('pagado','pago_al_entregar') then raise exception 'Pedido no aprobado'; end if;
  for agregado in select producto_id,sum(cantidad)::integer as cantidad from public.detalle_pedidos where pedido_id=p_pedido_id group by producto_id loop
    requerido := agregado.cantidad;
    select * into producto from public.productos where id=agregado.producto_id for update;
    if producto.stock_actual < requerido then raise exception 'Stock insuficiente para %',producto.nombre; end if;
    update public.productos set stock_actual = stock_actual - requerido where id=producto.id;
  end loop;
  insert into public.ventas(total,metodo_pago,estado,creado_por,created_at,mesa,clientes,canal,es_demo)
  values(pedido.total,pedido.metodo_pago,'completada',auth.uid(),now(),pedido.mesa,pedido.clientes,pedido.canal,false) returning id into nueva_venta_id;
  insert into public.detalle_ventas(venta_id,producto_id,cantidad,precio_unitario,subtotal,created_at,es_demo)
  select nueva_venta_id,producto_id,cantidad,precio_unitario+recargo_unitario,subtotal,now(),false from public.detalle_pedidos where pedido_id=p_pedido_id;
  update public.pedidos set estado='en_cocina',enviado_cocina_at=now(),enviado_cocina_por=auth.uid(),venta_id = nueva_venta_id where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,datos)
  values('pedido',p_pedido_id,'enviar_cocina','aprobado','en_cocina',auth.uid(),actor.rol,actor.email,jsonb_build_object('venta_id',nueva_venta_id));
  return pedido;
end $$;

create or replace function public.actualizar_estado_cocina(p_pedido_id uuid, p_nuevo_estado text, p_nota text default '')
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype; anterior text;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cocina','superadmin') then raise exception 'No autorizado'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update; anterior:=pedido.estado;
  if not ((anterior='en_cocina' and p_nuevo_estado='preparando') or (anterior='preparando' and p_nuevo_estado='listo')) then raise exception 'Transición inválida'; end if;
  update public.pedidos set estado=p_nuevo_estado,preparando_at=case when p_nuevo_estado='preparando' then now() else preparando_at end,listo_at=case when p_nuevo_estado='listo' then now() else listo_at end where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'actualizar_cocina',anterior,p_nuevo_estado,auth.uid(),actor.rol,actor.email,left(coalesce(p_nota,''),500));
  return pedido;
end $$;

create or replace function public.entregar_pedido(p_pedido_id uuid, p_nota text default '')
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cajero','superadmin') then raise exception 'No autorizado'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update;
  if pedido.estado <> 'listo' then raise exception 'Estado inválido'; end if;
  update public.pedidos set estado='entregado',entregado_at=now(),entregado_por=auth.uid() where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'entregar','listo','entregado',auth.uid(),actor.rol,actor.email,left(coalesce(p_nota,''),500));
  return pedido;
end $$;

create or replace function public.cancelar_pedido(p_pedido_id uuid, p_motivo text)
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype; agregado record; producto public.productos%rowtype; devuelto integer; anterior text;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.rol not in ('cajero','cocina','superadmin') then raise exception 'No autorizado'; end if;
  if length(trim(coalesce(p_motivo,'')))=0 then raise exception 'Motivo requerido'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update; anterior:=pedido.estado;
  if anterior not in ('pendiente_caja','aprobado','en_cocina','preparando','listo') then raise exception 'Estado inválido'; end if;
  if actor.rol='cocina' and anterior not in ('en_cocina','preparando','listo') then raise exception 'No autorizado'; end if;
  if anterior in ('en_cocina','preparando','listo') then
    for agregado in select producto_id,sum(cantidad)::integer as cantidad from public.detalle_pedidos where pedido_id=p_pedido_id group by producto_id loop
      devuelto:=agregado.cantidad;
      select * into producto from public.productos where id=agregado.producto_id for update;
      update public.productos set stock_actual = stock_actual + devuelto where id=producto.id;
    end loop;
    update public.ventas set estado='cancelada' where id=pedido.venta_id;
    if pedido.estado_pago = 'pagado' then
      insert into public.movimientos_financieros(tipo,concepto,monto,fecha,created_at,creado_por,es_demo)
      values('egreso','Reversión '||pedido.codigo,pedido.total,(timezone('America/Lima',now()))::date,now(),auth.uid(),false);
    end if;
  end if;
  update public.pedidos set estado='cancelado',estado_pago='anulado',cancelado_at=now() where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'cancelar',anterior,'cancelado',auth.uid(),actor.rol,actor.email,left(p_motivo,500));
  return pedido;
end $$;

revoke execute on function public.crear_pedido_publico(jsonb, uuid) from public;
grant execute on function public.crear_pedido_publico(jsonb, uuid) to anon, authenticated;
revoke execute on function public.aprobar_pedido(uuid, text, text, text) from public;
revoke execute on function public.rechazar_pedido(uuid, text) from public;
revoke execute on function public.enviar_pedido_cocina(uuid) from public;
revoke execute on function public.actualizar_estado_cocina(uuid, text, text) from public;
revoke execute on function public.entregar_pedido(uuid, text) from public;
revoke execute on function public.cancelar_pedido(uuid, text) from public;
grant execute on function public.aprobar_pedido(uuid, text, text, text), public.rechazar_pedido(uuid, text), public.enviar_pedido_cocina(uuid), public.entregar_pedido(uuid, text), public.cancelar_pedido(uuid, text) to authenticated;
grant execute on function public.actualizar_estado_cocina(uuid, text, text) to authenticated;

commit;
