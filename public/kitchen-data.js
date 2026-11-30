const KITCHEN_STATES = ['en_cocina', 'preparando', 'listo'];

export async function loadKitchenOrders(client) {
  const result = await client.rpc('cargar_pedidos_cocina');
  if (result.error) throw new Error(result.error.message || 'No se pudo actualizar Cocina');
  const rows = Array.isArray(result.data) ? result.data : [];
  return rows.filter(order => KITCHEN_STATES.includes(order.estado)).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export function subscribeKitchenOrders(client, onChange) {
  const channel = client.channel('pedidos-cocina')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => onChange())
    .subscribe(status => status === 'SUBSCRIBED' && onChange());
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
