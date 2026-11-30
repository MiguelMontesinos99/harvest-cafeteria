begin;

alter table public.pedidos add column if not exists pago_sugerido text;

create or replace function public.crear_perfil_harvest()
returns trigger language plpgsql security definer set search_path=public,auth as $$
declare autorizado text;
begin
  select superadmin_email into autorizado from public.configuracion_harvest where id=true;
  if lower(coalesce(new.email,'')) = lower(coalesce(autorizado,'')) then
    insert into public.perfiles(id,email,nombre,rol)
    values(new.id,coalesce(new.email,''),coalesce(new.raw_user_meta_data->>'nombre',''),'superadmin')
    on conflict(id) do nothing;
  end if;
  return new;
end $$;

drop policy if exists pedidos_cocina_lectura on public.pedidos;
drop policy if exists detalle_pedidos_equipo_lectura on public.detalle_pedidos;
create policy detalle_pedidos_equipo_lectura on public.detalle_pedidos for select to authenticated
using (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));

drop policy if exists ventas_equipo on public.ventas;
drop policy if exists ventas_cajero on public.ventas;
create policy ventas_equipo on public.ventas for select to authenticated
using (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));
create policy ventas_cajero on public.ventas for insert to authenticated
with check (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));
drop policy if exists detalle_ventas_equipo_lectura on public.detalle_ventas;
drop policy if exists detalle_ventas_equipo_insertar on public.detalle_ventas;
create policy detalle_ventas_equipo_lectura on public.detalle_ventas for select to authenticated
using (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));
create policy detalle_ventas_equipo_insertar on public.detalle_ventas for insert to authenticated
with check (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));
drop policy if exists productos_equipo_lectura on public.productos;
create policy productos_equipo_lectura on public.productos for select to authenticated
using (exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol in ('cajero','superadmin')));

create or replace function public.cargar_pedidos_cocina()
returns jsonb language plpgsql security definer set search_path=public as $$
declare actor public.perfiles%rowtype; resultado jsonb;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.id is null or actor.rol not in ('cocina','superadmin') then raise exception 'No autorizado'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'codigo',p.codigo,'estado',p.estado,'canal',p.canal,'mesa',p.mesa,
    'observacion_cliente',p.observacion_cliente,'created_at',p.created_at,
    'enviado_cocina_at',p.enviado_cocina_at,'preparando_at',p.preparando_at,'listo_at',p.listo_at,
    'detalle_pedidos',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'producto_nombre',d.producto_nombre,'personalizacion',d.personalizacion,'cantidad',d.cantidad)) from public.detalle_pedidos d where d.pedido_id=p.id),'[]'::jsonb)
  ) order by p.created_at),'[]'::jsonb) into resultado
  from public.pedidos p where p.estado in ('en_cocina','preparando','listo');
  return resultado;
end $$;
revoke execute on function public.cargar_pedidos_cocina() from public, anon;
grant execute on function public.cargar_pedidos_cocina() to authenticated;

do $$
declare signature regprocedure; definition text;
begin
  foreach signature in array array[
    'public.aprobar_pedido(uuid,text,text,text)'::regprocedure,
    'public.rechazar_pedido(uuid,text)'::regprocedure,
    'public.enviar_pedido_cocina(uuid)'::regprocedure,
    'public.actualizar_estado_cocina(uuid,text,text)'::regprocedure,
    'public.cancelar_pedido(uuid,text)'::regprocedure
  ] loop
    definition := pg_get_functiondef(signature);
    definition := replace(definition, 'if actor.rol not in', 'if actor.id is null or actor.rol not in');
    definition := replace(definition, 'select * into pedido from public.pedidos where id=p_pedido_id for update;', 'select * into pedido from public.pedidos where id=p_pedido_id for update; if not found then raise exception ''Pedido no existe''; end if;');
    definition := replace(definition, 'if pedido.estado_pago = ''pagado'' then', 'if pedido.estado_pago = ''pagado'' and pedido.total > 0 then');
    execute definition;
  end loop;
end $$;

create or replace function public.entregar_pedido(p_pedido_id uuid, p_nota text default '')
returns public.pedidos language plpgsql security definer set search_path = public as $$
declare pedido public.pedidos%rowtype; actor public.perfiles%rowtype;
begin
  select * into actor from public.perfiles where id=auth.uid();
  if actor.id is null or actor.rol not in ('cajero','superadmin') then raise exception 'No autorizado'; end if;
  select * into pedido from public.pedidos where id=p_pedido_id for update;
  if not found then raise exception 'Pedido no existe'; end if;
  if pedido.estado <> 'listo' then raise exception 'Estado inválido'; end if;
  update public.pedidos set estado='entregado',estado_pago=case when estado_pago='pago_al_entregar' then 'pagado' else estado_pago end,
    entregado_at=now(),entregado_por=auth.uid() where id=p_pedido_id returning * into pedido;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_anterior,estado_nuevo,actor_id,actor_rol,actor_email,motivo)
  values('pedido',p_pedido_id,'entregar','listo','entregado',auth.uid(),actor.rol,actor.email,left(coalesce(p_nota,''),500));
  return pedido;
end $$;

do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.crear_pedido_publico(jsonb,uuid)'::regprocedure);
  definition := replace(definition, 'cliente_telefono,observacion_cliente)', 'cliente_telefono,observacion_cliente,pago_sugerido)');
  definition := replace(definition, 'left(coalesce(payload->>''observacion'',''''),500)) returning', 'left(coalesce(payload->>''observacion'',''''),500),left(coalesce(payload->>''metodo_pago_sugerido'',''''),30)) returning');
  execute definition;
end $$;

revoke execute on function public.aprobar_pedido(uuid,text,text,text), public.rechazar_pedido(uuid,text),
  public.enviar_pedido_cocina(uuid), public.actualizar_estado_cocina(uuid,text,text),
  public.entregar_pedido(uuid,text), public.cancelar_pedido(uuid,text) from public, anon;
grant execute on function public.aprobar_pedido(uuid,text,text,text), public.rechazar_pedido(uuid,text),
  public.enviar_pedido_cocina(uuid), public.actualizar_estado_cocina(uuid,text,text),
  public.entregar_pedido(uuid,text), public.cancelar_pedido(uuid,text) to authenticated;

commit;
