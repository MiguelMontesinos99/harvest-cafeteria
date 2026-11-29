const KITCHEN_STATES = ['en_cocina', 'preparando', 'listo'];

export async function loadKitchenOrders(client) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const result = await client.from('pedidos')
      .select('id,codigo,estado,canal,mesa,observacion_cliente,created_at,enviado_cocina_at,preparando_at,listo_at,detalle_pedidos(id,producto_nombre,personalizacion,cantidad)')
      .in('estado', KITCHEN_STATES)
      .order('created_at', { ascending: true })
      .range(from, from + 999);
    if (result.error) throw new Error(result.error.message || 'No se pudo actualizar Cocina');
    rows.push(...(result.data || []));
    if ((result.data || []).length < 1000) return rows;
  }
}

export function subscribeKitchenOrders(client, onChange) {
  const channel = client.channel('pedidos-cocina')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => onChange())
    .subscribe();
  return () => client.removeChannel(channel);
}

export async function updateKitchenOrder(client, orderId, nextState, note = '') {
  if (!['preparando', 'listo'].includes(nextState)) throw new Error('Estado de Cocina no permitido');
  const result = await client.rpc('actualizar_estado_cocina', {
    p_pedido_id: orderId,
    p_nuevo_estado: nextState,
    p_nota: String(note || '').trim()
  });
  if (result.error) throw new Error(result.error.message || 'El pedido cambió. Actualizando Cocina.');
  return result.data;
}
