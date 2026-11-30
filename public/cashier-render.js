const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
const money = value => `S/ ${Number(value || 0).toFixed(2)}`;
const time = value => value ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(value)) : '—';
const labels = { pendiente_caja: 'Pendiente de Caja', aprobado: 'Aprobado', en_cocina: 'En Cocina', preparando: 'Preparando', listo: 'Listo', entregado: 'Entregado', rechazado: 'Rechazado', cancelado: 'Cancelado' };

function actions(order, role) {
  if (!['cajero', 'superadmin'].includes(role)) return '';
  if (order.estado === 'pendiente_caja') return `<button class="button" data-action="aprobar">Aprobar y cobrar</button><button class="button danger" data-action="rechazar">Rechazar</button>`;
  if (order.estado === 'aprobado') return `<button class="button" data-action="enviar">Enviar a Cocina</button><button class="button secondary" data-action="cancelar">Cancelar</button>`;
  if (order.estado === 'listo') return `<button class="button" data-action="entregar">Marcar entregado</button><button class="button secondary" data-action="cancelar">Cancelar</button>`;
  if (['en_cocina', 'preparando'].includes(order.estado)) return `<button class="button secondary" data-action="cancelar">Cancelar con motivo</button>`;
  return '';
}

function itemLines(order) {
  return (order.detalle_pedidos || []).map(item => {
    const options = Object.values(item.personalizacion || {}).flat().filter(Boolean).join(' · ');
    return `<li><b>${Number(item.cantidad)} × ${escapeHtml(item.producto_nombre)}</b>${options ? `<small>${escapeHtml(options)}</small>` : ''}</li>`;
  }).join('');
}

export function renderCashierBoard({ orders = [], role = 'cajero', loading = false, error = '' } = {}) {
  if (loading) return '<section class="panel loading-state"><span class="loader"></span><h2>Cargando pedidos de Caja…</h2></section>';
  if (error) return `<section class="panel error-state"><h2>No pudimos actualizar Caja</h2><p>${escapeHtml(error)}</p><button class="button" data-action="reload">Reintentar</button></section>`;
  if (!orders.length) return '<section class="panel empty-state"><h2>No hay pedidos pendientes</h2><p>Los nuevos pedidos aparecerán aquí automáticamente.</p></section>';
  return `<section class="cashier-toolbar"><label>Buscar código<input id="cashier-search" placeholder="H-..."></label><button class="button secondary" data-action="reload">Actualizar</button></section><div class="order-board">${orders.map(order => `<article class="order-card" data-order-id="${escapeHtml(order.id)}"><header><div><span class="order-status state-${escapeHtml(order.estado)}">${escapeHtml(labels[order.estado] || order.estado)}</span><h2>${escapeHtml(order.codigo)}</h2></div><strong>${money(order.total)}</strong></header><p><b>${escapeHtml(order.cliente_nombre || 'Cliente')}</b> · ${escapeHtml(order.cliente_telefono || 'Sin celular')}</p><p>${order.canal === 'mesa' ? `Mesa ${escapeHtml(order.mesa)}` : 'Para llevar'} · ${escapeHtml(time(order.created_at))}</p>${order.pago_sugerido ? `<p>Pago sugerido: <b>${escapeHtml(order.pago_sugerido)}</b></p>` : ''}<ul class="order-items">${itemLines(order)}</ul>${order.observacion_cliente ? `<p class="order-note">${escapeHtml(order.observacion_cliente)}</p>` : ''}<footer>${actions(order, role)}</footer></article>`).join('')}</div>`;
}
