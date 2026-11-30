const STATES = ['en_cocina', 'preparando', 'listo'];
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);

export function groupKitchenOrders(orders = []) {
  const grouped = { en_cocina: [], preparando: [], listo: [] };
  for (const order of orders) if (grouped[order.estado]) grouped[order.estado].push(order);
  return grouped;
}

function age(createdAt, now) {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(createdAt).getTime()) / 60000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function card(order, now) {
  const next = order.estado === 'en_cocina' ? 'preparando' : order.estado === 'preparando' ? 'listo' : null;
  const items = (order.detalle_pedidos || []).map(item => {
    const options = Object.values(item.personalizacion || {}).flat().filter(Boolean).join(' · ');
    return `<li><strong>${Number(item.cantidad)} × ${escapeHtml(item.producto_nombre)}</strong>${options ? `<small>${escapeHtml(options)}</small>` : ''}</li>`;
  }).join('') || '<li>Sin detalle</li>';
  return `<article class="kitchen-ticket" data-order-id="${escapeHtml(order.id)}"><header><h3>${escapeHtml(order.codigo)}</h3><b>${escapeHtml(age(order.created_at, now))}</b></header><p>${order.canal === 'mesa' ? `Mesa ${escapeHtml(order.mesa)}` : 'Para llevar'}</p><ul>${items}</ul>${order.observacion_cliente ? `<p class="kitchen-note">${escapeHtml(order.observacion_cliente)}</p>` : ''}${next ? `<button class="button" data-kitchen-action="${next}">${next === 'preparando' ? 'Empezar preparación' : 'Marcar listo'}</button>` : '<span class="ready-label">Esperando entrega</span>'}<button class="button secondary" data-kitchen-action="cancelar">Cancelar con motivo</button></article>`;
}

export function renderKitchenBoard({ orders = [], loading = false, error = '', now = new Date() } = {}) {
  if (loading) return '<section class="panel loading-state"><span class="loader"></span><h2>Actualizando Cocina…</h2></section>';
  if (error) return `<section class="panel error-state"><h2>Sin conexión con Cocina</h2><p>${escapeHtml(error)}</p><button class="button" data-kitchen-action="reload">Reintentar</button></section>`;
  const grouped = groupKitchenOrders(orders);
  const columns = [
    ['en_cocina', 'Por preparar'], ['preparando', 'Preparando'], ['listo', 'Listos']
  ];
  return `<div class="kitchen-board">${columns.map(([state, title]) => `<section class="kitchen-column state-${state}"><header><h2>${title}</h2><span>${grouped[state].length}</span></header>${grouped[state].map(order => card(order, now)).join('') || '<p class="kitchen-empty">Sin pedidos</p>'}</section>`).join('')}</div>`;
}
