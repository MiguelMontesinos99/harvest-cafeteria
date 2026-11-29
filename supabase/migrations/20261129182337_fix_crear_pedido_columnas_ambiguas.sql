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
  select p.id into pedido_id from public.pedidos p where p.idempotency_key = p_idempotency_key;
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
    select p.* into producto from public.productos p where p.id=(item->>'producto_id')::uuid for update;
    if not found or not producto.disponible or producto.stock_actual < cantidad then raise exception 'Producto no disponible'; end if;
    opciones := coalesce(item->'personalizacion','{}'::jsonb);
    recargo := case when opciones->>'size'='Grande' then 3 else 0 end
      + case when opciones->>'milk'='Leche vegetal' then 2 else 0 end
      + case when coalesce(opciones->'extras','[]'::jsonb) ? 'Shot extra' then 2 else 0 end
      + case when coalesce(opciones->'extras','[]'::jsonb) ? 'Crema batida' then 1.5 else 0 end;
    insert into public.detalle_pedidos(pedido_id,producto_id,producto_nombre,personalizacion,cantidad,precio_unitario,recargo_unitario,subtotal)
    values(pedido_id,producto.id,producto.nombre,opciones,cantidad,producto.precio,recargo,round((producto.precio+recargo)*cantidad,2));
  end loop;
  update public.pedidos set total=(select sum(d.subtotal) from public.detalle_pedidos d where d.pedido_id=pedidos.id) where pedidos.id=pedido_id;
  insert into public.bitacora_operacion(entidad,entidad_id,accion,estado_nuevo,datos)
  values('pedido',pedido_id,'crear_pedido','pendiente_caja',jsonb_build_object('canal',payload->>'canal'));
  return query select p.id,p.codigo,p.total,p.estado from public.pedidos p where p.id=pedido_id;
exception when unique_violation then
  return query select p.id,p.codigo,p.total,p.estado from public.pedidos p where p.idempotency_key=p_idempotency_key;
end $$;

revoke execute on function public.crear_pedido_publico(jsonb, uuid) from public;
grant execute on function public.crear_pedido_publico(jsonb, uuid) to anon, authenticated;
