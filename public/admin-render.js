const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
export const moneyFromCents = cents => `S/ ${(Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const money = soles => moneyFromCents(Math.round(Number(soles || 0) * 100));
const date = value => value ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value)) : '—';
const time = value => value ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) : '—';
const empty = message => `<section class="panel empty-state"><h2>${escapeHtml(message)}</h2><p>Los datos aparecerán aquí cuando estén disponibles.</p></section>`;
const status = active => `<span class="status ${active ? 'status-ok' : 'status-off'}">${active ? 'Activo' : 'Inactivo'}</span>`;
const titleCase = value => String(value || '—').replace(/\b\p{L}/gu, letter => letter.toUpperCase());

const metric = (label, value, note = '') => `<article class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ''}</article>`;

const bars = (items, labelOf, valueOf, formatValue) => {
  const max = Math.max(1, ...items.map(valueOf));
  return `<div class="bar-chart">${items.map(item => {
    const value = valueOf(item);
    return `<div class="bar-row"><span>${escapeHtml(labelOf(item))}</span><div><i style="width:${Math.max(3, Math.round(value / max * 100))}%"></i></div><b>${escapeHtml(formatValue(value))}</b></div>`;
  }).join('')}</div>`;
};

export function renderSummary(metrics, { showFinancials = true } = {}) {
  const payments = Object.entries(metrics.metodosPago || {}).map(([name, count]) => ({ name, count }));
  return `<aside class="demo-banner"><b>Entorno demo</b><span>Operación simulada hasta el 24/11/2026</span></aside>
    <div class="metrics metrics-wide">
      ${metric('Ventas acumuladas', moneyFromCents(metrics.ventasCentimos), '2–24 de noviembre')}
      ${metric('Pedidos', metrics.pedidos)}
      ${metric('Clientes atendidos', metrics.clientes)}
      ${metric('Ticket promedio', moneyFromCents(metrics.ticketPromedioCentimos))}
      ${showFinancials ? metric('Utilidad estimada', moneyFromCents(metrics.utilidadCentimos)) : ''}
    </div>
    <div class="dashboard-grid">
      <section class="panel panel-wide"><header class="panel-title"><div><p class="eyebrow">Tendencia</p><h2>Ventas por día</h2></div></header>${bars(metrics.ventasPorDia || [], item => item.fecha.slice(8, 10), item => item.totalCentimos, moneyFromCents)}</section>
      <section class="panel"><header class="panel-title"><div><p class="eyebrow">Preferencias</p><h2>Medios de pago</h2></div></header>${bars(payments, item => item.name, item => item.count, value => `${value}`)}</section>
      <section class="panel"><header class="panel-title"><div><p class="eyebrow">Carta</p><h2>Más vendidos</h2></div></header>${(metrics.productos || []).slice(0, 5).map((item, index) => `<div class="ranking"><b>${index + 1}</b><span>${escapeHtml(item.nombre)}<small>${item.cantidad} unidades</small></span><strong>${moneyFromCents(item.ventasCentimos)}</strong></div>`).join('') || '<p>Sin consumos.</p>'}</section>
      <section class="panel"><header class="panel-title"><div><p class="eyebrow">Salón</p><h2>Rotación de mesas</h2></div></header>${(metrics.mesas || []).slice(0, 5).map(item => `<div class="ranking"><b>${item.mesa}</b><span>Mesa ${item.mesa}<small>${item.clientes} clientes</small></span><strong>${item.pedidos} pedidos</strong></div>`).join('') || '<p>Sin mesas registradas.</p>'}</section>
    </div>`;
}

export function renderSales(dataset) {
  const sales = dataset.ventas || [];
  if (!sales.length) return empty('Aún no hay ventas');
  const detailsBySale = Map.groupBy(dataset.detalles || [], item => item.venta_id);
  return `<section class="panel table-panel"><div class="table-heading"><div><p class="eyebrow">Historial</p><h2>Pedidos registrados</h2></div><span>${sales.length} ventas</span></div><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Mesa</th><th>Consumo</th><th>Pago</th><th>Total</th></tr></thead><tbody>${sales.map(sale => {
    const details = detailsBySale.get(sale.id) || [];
    const consumption = details.map(item => `${Number(item.cantidad) || 0} × ${escapeHtml(item.producto?.nombre || item.producto_nombre || 'Producto')}`).join('<br>') || 'Sin detalle';
    return `<tr><td><b>${date(sale.created_at)}</b><small>${time(sale.created_at)}</small></td><td>${sale.mesa ? `Mesa ${sale.mesa}` : 'Para llevar'}<small>${sale.clientes || 1} clientes</small></td><td>${consumption}</td><td><span class="payment">${escapeHtml(titleCase(sale.metodo_pago))}</span></td><td><b>${money(sale.total)}</b></td></tr>`;
  }).join('')}</tbody></table></div></section>`;
}

export function renderProducts(products) {
  if (!products.length) return empty('Aún no hay productos');
  return `<section class="panel table-panel"><div class="table-heading"><div><p class="eyebrow">Catálogo compartido</p><h2>Productos de la carta</h2></div><span>${products.length} productos</span></div><div class="table-wrap"><table><thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Stock</th><th>Estado</th></tr></thead><tbody>${products.map(product => `<tr data-product-id="${escapeHtml(product.id)}"><td><b>${escapeHtml(product.nombre)}</b><small>${escapeHtml(product.descripcion || '')}</small></td><td>${escapeHtml(product.categoria)}</td><td>${money(product.precio)}</td><td>${product.stock_actual}</td><td>${status(product.disponible)}</td></tr>`).join('')}</tbody></table></div></section>`;
}

export function renderInventory(products) {
  if (!products.length) return empty('Aún no hay inventario');
  return `<div class="inventory-grid">${products.map(product => { const low = Number(product.stock_actual) <= Number(product.stock_minimo); return `<article class="stock-card ${low ? 'stock-low' : ''}"><div><span>${escapeHtml(product.categoria)}</span><h2>${escapeHtml(product.nombre)}</h2></div><strong>${product.stock_actual}</strong><p>${low ? 'Stock bajo' : 'Stock saludable'} · mínimo ${product.stock_minimo}</p></article>`; }).join('')}</div>`;
}

export function renderSuppliers(suppliers) {
  if (!suppliers.length) return empty('Aún no hay proveedores');
  return `<div class="card-grid">${suppliers.map(item => `<article class="admin-card"><p class="eyebrow">Proveedor</p><h2>${escapeHtml(item.nombre)}</h2><p>${escapeHtml(item.contacto || 'Sin contacto')}</p><a href="tel:${escapeHtml(item.telefono || '')}">${escapeHtml(item.telefono || 'Sin teléfono')}</a>${status(item.activo)}</article>`).join('')}</div>`;
}

export function renderWorkers(workers) {
  if (!workers.length) return empty('Aún no hay trabajadores');
  return `<div class="card-grid">${workers.map(item => `<article class="admin-card"><p class="eyebrow">${escapeHtml(item.cargo)}</p><h2>${escapeHtml(item.nombre)}</h2><p>${escapeHtml(item.email || '')}</p>${status(item.activo)}</article>`).join('')}</div>`;
}

export function renderPayroll(workers) {
  if (!workers.length) return empty('Aún no hay sueldos');
  const total = workers.filter(item => item.activo).reduce((sum, item) => sum + Number(item.sueldo || 0), 0);
  return `${metric('Planilla mensual', money(total), `${workers.filter(item => item.activo).length} colaboradores`)}<section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>Trabajador</th><th>Cargo</th><th>Sueldo</th><th>Estado</th></tr></thead><tbody>${workers.map(item => `<tr><td><b>${escapeHtml(item.nombre)}</b></td><td>${escapeHtml(item.cargo)}</td><td>${money(item.sueldo)}</td><td>${status(item.activo)}</td></tr>`).join('')}</tbody></table></div></section>`;
}

export function renderFinances(movements, metrics) {
  if (!movements.length) return empty('Aún no hay movimientos financieros');
  return `<div class="metrics">${metric('Ingresos por ventas', moneyFromCents(metrics.ventasCentimos))}${metric('Egresos', moneyFromCents(metrics.egresosCentimos))}${metric('Resultado estimado', moneyFromCents(metrics.utilidadCentimos))}</div><section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Concepto</th><th>Tipo</th><th>Monto</th></tr></thead><tbody>${movements.map(item => `<tr><td>${date(`${item.fecha}T12:00:00-05:00`)}</td><td><b>${escapeHtml(item.concepto)}</b></td><td>${escapeHtml(item.tipo)}</td><td class="${item.tipo === 'egreso' ? 'amount-out' : 'amount-in'}">${money(item.monto)}</td></tr>`).join('')}</tbody></table></div></section>`;
}
