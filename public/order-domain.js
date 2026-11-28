export const ORDER_TRANSITIONS = Object.freeze({
  pendiente_caja: Object.freeze(['aprobado', 'rechazado', 'cancelado']),
  aprobado: Object.freeze(['en_cocina', 'cancelado']),
  en_cocina: Object.freeze(['preparando', 'cancelado']),
  preparando: Object.freeze(['listo', 'cancelado']),
  listo: Object.freeze(['entregado', 'cancelado']),
  rechazado: Object.freeze([]),
  entregado: Object.freeze([]),
  cancelado: Object.freeze([])
});

const ROLE_TRANSITIONS = Object.freeze({
  cajero: new Set(['pendiente_caja:aprobado', 'pendiente_caja:rechazado', 'pendiente_caja:cancelado', 'aprobado:en_cocina', 'aprobado:cancelado', 'listo:entregado', 'listo:cancelado']),
  cocina: new Set(['en_cocina:preparando', 'en_cocina:cancelado', 'preparando:listo', 'preparando:cancelado', 'listo:cancelado'])
});

export function canTransition(from, to, role) {
  if (!(ORDER_TRANSITIONS[from] || []).includes(to)) return false;
  if (role === 'superadmin') return true;
  return ROLE_TRANSITIONS[role]?.has(`${from}:${to}`) === true;
}

export function normalizeOrder(row = {}) {
  return {
    id: String(row.id ?? ''),
    codigo: String(row.codigo ?? ''),
    total: Number(row.total ?? 0),
    clientes: Number(row.clientes ?? 1),
    estado: row.estado || 'pendiente_caja',
    estado_pago: row.estado_pago || 'pendiente',
    metodo_pago: row.metodo_pago || null,
    canal: row.canal || 'para_llevar',
    mesa: row.mesa == null ? null : Number(row.mesa),
    cliente_nombre: String(row.cliente_nombre ?? ''),
    cliente_telefono: String(row.cliente_telefono ?? ''),
    observacion_cliente: String(row.observacion_cliente ?? ''),
    created_at: row.created_at || null
  };
}
