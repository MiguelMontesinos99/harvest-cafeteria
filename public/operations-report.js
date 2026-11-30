const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
const cents = value => Math.round(Number(value || 0) * 100);
const money = value => `S/ ${(Number(value || 0) / 100).toFixed(2)}`;
const formatTime = value => value ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';

export function limaDayBounds(date) {
  const [year, month, day] = String(date).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  const nextDate = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`;
  return { desde: `${date}T00:00:00-05:00`, hastaExclusiva: `${nextDate}T00:00:00-05:00` };
}

async function allPages(makeQuery) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const result = await makeQuery().range(from, from + 999);
    if (result.error) throw new Error(result.error.message || 'No se pudo cargar el reporte operativo');
    rows.push(...(result.data || []));
    if ((result.data || []).length < 1000) return rows;
  }
}

export async function loadOperationsReport(client, filters = {}) {
  const orderQuery = () => {
    let query = client.from('pedidos').select('*, detalle_pedidos(id,producto_id,producto_nombre,cantidad,subtotal,personalizacion)');
    if (filters.desde) query = query.gte('created_at', limaDayBounds(filters.desde).desde);
    if (filters.hasta) query = query.lt('created_at', limaDayBounds(filters.hasta).hastaExclusiva);
    if (filters.estado) query = query.eq('estado', filters.estado);
    if (filters.estadoPago) query = query.eq('estado_pago', filters.estadoPago);
    if (filters.canal) query = query.eq('canal', filters.canal);
    if (filters.mesa) query = query.eq('mesa', filters.mesa);
    if (filters.codigo) query = query.ilike('codigo', `%${String(filters.codigo).trim()}%`);
    return query.order('created_at', { ascending: false });
  };
  const auditQuery = () => {
    let query = client.from('bitacora_operacion').select('*');
    if (filters.desde) query = query.gte('created_at', limaDayBounds(filters.desde).desde);
    if (filters.hasta) query = query.lt('created_at', limaDayBounds(filters.hasta).hastaExclusiva);
    if (filters.actor) query = query.ilike('actor_email', `%${String(filters.actor).trim()}%`);
    if (filters.actorRol) query = query.eq('actor_rol', filters.actorRol);
    return query.order('created_at', { ascending: false });
  };
  const [pedidos, eventos] = await Promise.all([allPages(orderQuery), allPages(auditQuery)]);
  return { pedidos, eventos };
}

const average = values => values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;

export function buildOperationsMetrics(dataset = {}) {
  const pedidos = dataset.pedidos || [];
  const paid = pedidos.filter(order => order.estado_pago === 'pagado' && order.venta_id && !['cancelado', 'rechazado'].includes(order.estado));
  const productMap = new Map();
  for (const order of pedidos) for (const item of order.detalle_pedidos || []) {
    const current = productMap.get(item.producto_id) || { id: item.producto_id, nombre: item.producto_nombre || 'Producto', cantidad: 0, ventasCentimos: 0 };
    current.cantidad += Number(item.cantidad || 0);
    current.ventasCentimos += cents(item.subtotal);
    productMap.set(item.producto_id, current);
  }
  const cajaTimes = pedidos.filter(order => order.created_at && order.aprobado_at).map(order => new Date(order.aprobado_at) - new Date(order.created_at));
  const kitchenTimes = pedidos.filter(order => order.enviado_cocina_at && order.listo_at).map(order => new Date(order.listo_at) - new Date(order.enviado_cocina_at));
  const ventasCentimos = paid.reduce((sum, order) => sum + cents(order.total), 0);
  return {
    pedidos: pedidos.length,
    ventasCentimos,
    ticketPromedioCentimos: paid.length ? Math.round(ventasCentimos / paid.length) : 0,
    pagados: paid.length,
    rechazados: pedidos.filter(order => order.estado === 'rechazado').length,
    cancelados: pedidos.filter(order => order.estado === 'cancelado').length,
    tiempoCajaPromedioMs: average(cajaTimes),
    tiempoCocinaPromedioMs: average(kitchenTimes),
    productos: [...productMap.values()].sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre))
  };
}

export function renderOrderTimeline(order, events = []) {
  const ordered = [...events].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  return `<section class="order-timeline"><h3>${escapeHtml(order.codigo || 'Pedido')}</h3>${ordered.map(event => `<article><time>${escapeHtml(formatTime(event.created_at))}</time><b>${escapeHtml(event.estado_anterior || 'inicio')} → ${escapeHtml(event.estado_nuevo || event.accion)}</b><span>${escapeHtml(event.actor_email || 'Sistema')} · ${escapeHtml(event.actor_rol || 'sistema')}</span>${event.motivo ? `<p>${escapeHtml(event.motivo)}</p>` : ''}</article>`).join('') || '<p>Sin eventos registrados.</p>'}</section>`;
}

export function renderAuditLog(events = []) {
  if (!events.length) return '<section class="panel empty-state"><h2>Sin eventos en este rango</h2></section>';
  return `<section class="panel table-panel"><div class="table-heading"><div><p class="eyebrow">Auditoría inmutable</p><h2>Bitácora operativa</h2></div><span>${events.length} eventos</span></div><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Actor</th><th>Acción</th><th>Transición</th><th>Motivo</th></tr></thead><tbody>${events.map(event => `<tr><td>${escapeHtml(formatTime(event.created_at))}</td><td><b>${escapeHtml(event.actor_email || 'Sistema')}</b><small>${escapeHtml(event.actor_rol || 'sistema')}</small></td><td>${escapeHtml(event.accion)}</td><td>${escapeHtml(event.estado_anterior || '—')} → ${escapeHtml(event.estado_nuevo || '—')}</td><td>${escapeHtml(event.motivo || '—')}</td></tr>`).join('')}</tbody></table></div></section>`;
}

export function renderOperationsReport(dataset = {}, { view = 'hoy', loading = false, error = '' } = {}) {
  if (loading) return '<section class="panel loading-state"><span class="loader"></span><h2>Cargando operación…</h2></section>';
  if (error) return `<section class="panel error-state"><h2>No pudimos cargar el reporte</h2><p>${escapeHtml(error)}</p><button class="button" data-report-action="reload">Reintentar</button></section>`;
  if (view === 'bitacora') return renderAuditLog(dataset.eventos || []);
  const metrics = buildOperationsMetrics(dataset);
  const duration = milliseconds => milliseconds ? `${Math.round(milliseconds / 60000)} min` : '—';
  const filters = `<form id="report-filters" class="report-filters"><label>Desde<input name="desde" type="date"></label><label>Hasta<input name="hasta" type="date"></label><label>Estado<select name="estado"><option value="">Todos</option><option>pendiente_caja</option><option>aprobado</option><option>en_cocina</option><option>preparando</option><option>listo</option><option>entregado</option><option>rechazado</option><option>cancelado</option></select></label><label>Código<input name="codigo" placeholder="H-..."></label><button class="button">Filtrar</button></form>`;
  const cards = `<div class="metrics metrics-wide">${[['Pedidos', metrics.pedidos], ['Ventas cobradas', money(metrics.ventasCentimos)], ['Ticket promedio', money(metrics.ticketPromedioCentimos)], ['Rechazados', metrics.rechazados], ['Cancelados', metrics.cancelados], ['Tiempo Caja', duration(metrics.tiempoCajaPromedioMs)], ['Tiempo Cocina', duration(metrics.tiempoCocinaPromedioMs)]].map(([label, value]) => `<article class="metric"><span>${label}</span><strong>${value}</strong></article>`).join('')}</div>`;
  const orders = (dataset.pedidos || []).map(order => `<article class="report-order"><header><h3>${escapeHtml(order.codigo)}</h3><b>${money(cents(order.total))}</b></header><p>${escapeHtml(order.estado)} · ${escapeHtml(order.estado_pago)} · ${escapeHtml(formatTime(order.created_at))}</p>${renderOrderTimeline(order, (dataset.eventos || []).filter(event => String(event.entidad_id) === String(order.id)))}</article>`).join('') || '<section class="panel empty-state"><h2>No hay pedidos en este rango</h2></section>';
  return `${view === 'historico' || view === 'pedidos' ? filters : ''}${cards}<div class="report-orders">${orders}</div>`;
}
