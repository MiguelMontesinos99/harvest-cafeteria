const ACTIVE_STATES = ['pendiente_caja', 'aprobado', 'en_cocina', 'preparando', 'listo'];

export async function loadCashierOrders(client, filters = {}) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = client.from('pedidos')
      .select('*, detalle_pedidos(id,producto_id,producto_nombre,personalizacion,cantidad,precio_unitario,recargo_unitario,subtotal)');
    if (filters.estado) query = query.eq('estado', filters.estado);
    else query = query.in('estado', filters.estados || ACTIVE_STATES);
    if (filters.codigo) query = query.ilike('codigo', `%${String(filters.codigo).trim()}%`);
    if (filters.desde) query = query.gte('created_at', filters.desde);
    if (filters.hasta) query = query.lte('created_at', filters.hasta);
    const result = await query.order('created_at', { ascending: true }).range(from, from + 999);
    if (result.error) throw new Error(result.error.message || 'No se pudieron cargar los pedidos de Caja');
    rows.push(...(result.data || []));
    if ((result.data || []).length < 1000) return rows;
  }
}

export function subscribeCashierOrders(client, onChange) {
  const channel = client.channel('pedidos-caja')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos' }, () => onChange())
    .subscribe(status => status === 'SUBSCRIBED' && onChange());
  return () => client.removeChannel(channel);
}

const actionRpc = {
  aprobar: (id, input) => ['aprobar_pedido', { p_pedido_id: id, p_estado_pago: input.estadoPago, p_metodo_pago: input.metodoPago, p_nota: input.nota || '' }],
  rechazar: (id, input) => ['rechazar_pedido', { p_pedido_id: id, p_motivo: input.motivo }],
  enviar: id => ['enviar_pedido_cocina', { p_pedido_id: id }],
  entregar: (id, input) => ['entregar_pedido', { p_pedido_id: id, p_nota: input.nota || '' }],
  cancelar: (id, input) => ['cancelar_pedido', { p_pedido_id: id, p_motivo: input.motivo }]
};

export async function runCashierAction(client, action, orderId, input = {}) {
  if ((action === 'rechazar' || action === 'cancelar') && !String(input.motivo || '').trim()) throw new Error('Debes indicar un motivo');
  if (action === 'aprobar' && (!input.estadoPago || !input.metodoPago)) throw new Error('Completa el estado y método de pago');
  const build = actionRpc[action];
  if (!build) throw new Error('Acción no permitida');
  const [name, params] = build(orderId, input);
  const result = await client.rpc(name, params);
  if (result.error) throw new Error(result.error.message || 'El pedido cambió. Recargando estado oficial.');
  return result.data;
}
