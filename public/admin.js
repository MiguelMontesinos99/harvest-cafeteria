import { buildDashboardMetrics, loadAdminDataset } from './admin-data.js';
import { renderSummary, renderSales, renderProducts, renderInventory, renderSuppliers, renderWorkers, renderPayroll, renderFinances } from './admin-render.js';
import { loadCashierOrders, runCashierAction, subscribeCashierOrders } from './cashier-data.js';
import { renderCashierBoard } from './cashier-render.js';
import { loadKitchenOrders, subscribeKitchenOrders, updateKitchenOrder } from './kitchen-data.js';
import { renderKitchenBoard } from './kitchen-render.js';
import { loadOperationsReport, renderOperationsReport } from './operations-report.js';

const $ = id => document.getElementById(id);
$('show-signup').hidden = true;
const pages = {
  superadmin: { hoy: 'Hoy', caja: 'Caja', cocina: 'Cocina', pedidos: 'Pedidos', historico: 'Histórico', bitacora: 'Bitácora', resumen: 'Demo anterior', ventas: 'Ventas demo', productos: 'Productos', inventario: 'Inventario', proveedores: 'Proveedores', trabajadores: 'Trabajadores', sueldos: 'Sueldos', finanzas: 'Finanzas' },
  cajero: { caja: 'Caja', resumen: 'Mi turno', ventas: 'Ventas', productos: 'Stock y productos' },
  cocina: { cocina: 'Cocina' }
};
const attr = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);

let db;
let profile;
let dataset = { productos: [], ventas: [], detalles: [], proveedores: [], trabajadores: [], movimientos: [] };
let metrics = buildDashboardMetrics(dataset);
let page = 'resumen';
let editingProductId = null;
let dataReady = false;
let cashierOrders = [];
let cashierLoading = false;
let cashierError = '';
let stopCashierRealtime = null;
let kitchenOrders = [];
let kitchenLoading = false;
let kitchenError = '';
let stopKitchenRealtime = null;
let kitchenPoll = null;
let operations = { pedidos: [], eventos: [] };
let operationsLoading = false;
let operationsError = '';
const reportPages = new Set(['hoy', 'pedidos', 'historico', 'bitacora']);

async function load() {
  const session = await db.auth.getSession();
  if (session.data.session?.user.email?.toLowerCase() === window.HARVEST_SUPERADMIN_EMAIL?.toLowerCase()) {
    const claim = await db.rpc('reclamar_superadmin_harvest');
    if (claim.error && !claim.error.message.includes('ya fue asignado')) throw claim.error;
  }
  const result = await db.from('perfiles').select('*').single();
  if (result.error) throw result.error;
  profile = result.data;
  if (profile.rol === 'superadmin') page = 'hoy';
  if (profile.rol === 'cajero') page = 'caja';
  if (profile.rol === 'cocina') page = 'cocina';
  $('auth').hidden = true;
  $('app').hidden = false;
  $('who').textContent = profile.nombre || profile.email;
  $('role-label').textContent = profile.rol === 'superadmin' ? 'SUPERADMIN · OPERACIÓN' : profile.rol.toUpperCase();
  navigation();
  if (profile.rol === 'cocina') {
    dataReady = true;
    await refreshKitchen();
  } else {
    await refreshData();
    stopCashierRealtime?.();
    stopCashierRealtime = subscribeCashierOrders(db, () => page === 'caja' ? refreshCashier() : null);
    if (page === 'caja') await refreshCashier();
    if (reportPages.has(page)) await refreshOperations();
  }
  if (['cocina', 'superadmin'].includes(profile.rol)) {
    stopKitchenRealtime?.();
    stopKitchenRealtime = subscribeKitchenOrders(db, () => page === 'cocina' ? refreshKitchen() : null);
    if (page === 'cocina' && profile.rol !== 'cocina') await refreshKitchen();
    clearInterval(kitchenPoll);
    kitchenPoll = setInterval(() => page === 'cocina' && refreshKitchen(), 15000);
  }
}

function limaToday() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function refreshOperations(filters = null) {
  operationsLoading = true;
  operationsError = '';
  if (reportPages.has(page)) $('content').innerHTML = renderOperationsReport(operations, { view: page, loading: true });
  const effectiveFilters = filters || (page === 'hoy' ? { desde: limaToday(), hasta: limaToday() } : {});
  try { operations = await loadOperationsReport(db, effectiveFilters); }
  catch (error) { operationsError = error.message; }
  operationsLoading = false;
  if (reportPages.has(page)) render();
}

async function refreshCashier(filters = {}) {
  cashierLoading = true;
  cashierError = '';
  if (page === 'caja') $('content').innerHTML = renderCashierBoard({ loading: true });
  try { cashierOrders = await loadCashierOrders(db, filters); }
  catch (error) { cashierError = error.message; }
  cashierLoading = false;
  if (page === 'caja') render();
}

async function refreshKitchen() {
  kitchenLoading = true;
  kitchenError = '';
  if (page === 'cocina') $('content').innerHTML = renderKitchenBoard({ loading: true });
  try { kitchenOrders = await loadKitchenOrders(db); }
  catch (error) { kitchenError = error.message; }
  kitchenLoading = false;
  if (page === 'cocina') render();
}

async function refreshData() {
  dataReady = false;
  $('content').innerHTML = '<section class="panel loading-state"><span class="loader"></span><h2>Cargando operación Harvest…</h2></section>';
  try {
    dataset = await loadAdminDataset(db, profile);
    metrics = buildDashboardMetrics(dataset);
    dataReady = true;
    render();
  } catch (error) {
    $('new').hidden = true;
    $('content').innerHTML = `<section class="panel error-state"><p class="eyebrow">Configuración pendiente</p><h2>${error.code === 'SCHEMA_PENDING' ? 'Falta aplicar la migración del entorno demo' : 'No pudimos cargar el panel'}</h2><p>${error.code === 'SCHEMA_PENDING' ? 'El acceso funciona. Ejecuta las migraciones nuevas de Supabase para habilitar ventas, consumos y métricas.' : 'Comprueba la conexión con Supabase e inténtalo nuevamente.'}</p><button class="button" id="retry-load">Reintentar</button></section>`;
    $('retry-load').onclick = refreshData;
  }
}

function navigation() {
  $('nav').innerHTML = Object.entries(pages[profile.rol]).map(([key, label]) => `<button class="${key === page ? 'active' : ''}" data-page="${key}">${label}</button>`).join('');
  $('nav').onclick = event => {
    const next = event.target.dataset.page;
    if (!next) return;
    if (!dataReady) return;
    page = next;
    navigation();
    if (page === 'caja') refreshCashier(); else if (page === 'cocina') refreshKitchen(); else if (reportPages.has(page)) refreshOperations(); else render();
  };
}

function render() {
  $('title').textContent = pages[profile.rol][page];
  $('new').hidden = !(profile.rol === 'superadmin' && page === 'productos');
  const renderers = {
    resumen: () => renderSummary(metrics, { showFinancials: profile.rol === 'superadmin' }),
    ventas: () => renderSales(dataset),
    productos: () => renderProducts(dataset.productos),
    inventario: () => renderInventory(dataset.productos),
    proveedores: () => renderSuppliers(dataset.proveedores || []),
    trabajadores: () => renderWorkers(dataset.trabajadores || []),
    sueldos: () => renderPayroll(dataset.trabajadores || []),
    finanzas: () => renderFinances(dataset.movimientos || [], metrics)
  };
  $('content').innerHTML = page === 'caja'
    ? renderCashierBoard({ orders: cashierOrders, role: profile.rol, loading: cashierLoading, error: cashierError })
    : page === 'cocina'
      ? renderKitchenBoard({ orders: kitchenOrders, loading: kitchenLoading, error: kitchenError })
      : reportPages.has(page)
        ? renderOperationsReport(operations, { view: page, loading: operationsLoading, error: operationsError })
        : (renderers[page] || renderers.resumen)();
  if (page === 'caja') {
    $('content').onclick = handleCashierClick;
    $('content').onchange = event => event.target.id === 'cashier-search' && refreshCashier({ codigo: event.target.value });
  }
  if (page === 'cocina') $('content').onclick = handleKitchenClick;
  if (reportPages.has(page)) {
    $('content').onclick = event => event.target.closest('[data-report-action="reload"]') && refreshOperations();
    const form = $('report-filters');
    if (form) form.onsubmit = event => {
      event.preventDefault();
      refreshOperations(Object.fromEntries([...new FormData(form)].filter(([, value]) => value)));
    };
  }
  if (page === 'productos' && profile.rol === 'superadmin') {
    $('content').onclick = event => {
      const row = event.target.closest('[data-product-id]');
      if (row) openProductEditor(dataset.productos.find(product => product.id === row.dataset.productId));
    };
  }
}

async function handleKitchenClick(event) {
  const action = event.target.closest('[data-kitchen-action]')?.dataset.kitchenAction;
  if (!action) return;
  if (action === 'reload') return refreshKitchen();
  const card = event.target.closest('[data-order-id]');
  if (!card) return;
  event.target.disabled = true;
  try {
    if (action === 'cancelar') {
      const motivo = prompt('Motivo obligatorio:');
      if (!motivo?.trim()) { event.target.disabled = false; return; }
      await runCashierAction(db, 'cancelar', card.dataset.orderId, { motivo });
    } else await updateKitchenOrder(db, card.dataset.orderId, action);
  }
  catch (error) { kitchenError = error.message; }
  await refreshKitchen();
}

async function handleCashierClick(event) {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) return;
  if (action === 'reload') return refreshCashier();
  const card = event.target.closest('[data-order-id]');
  if (!card) return;
  const input = {};
  if (action === 'aprobar') {
    const paid = confirm('¿El pedido ya fue cobrado? Aceptar = Pagado; Cancelar = Pago al entregar.');
    input.estadoPago = paid ? 'pagado' : 'pago_al_entregar';
    const method = prompt('Método: efectivo, yape_plin o tarjeta', 'yape_plin');
    if (!method) return;
    input.metodoPago = method.trim().toLowerCase();
  }
  if (action === 'rechazar' || action === 'cancelar') {
    input.motivo = prompt('Motivo obligatorio:');
    if (!input.motivo?.trim()) return;
  }
  event.target.disabled = true;
  try { await runCashierAction(db, action, card.dataset.orderId, input); await refreshCashier(); }
  catch (error) { await refreshCashier(); cashierError = error.message; render(); }
}

function openProductEditor(product = {}) {
  editingProductId = product.id || null;
  $('edit-title').textContent = editingProductId ? 'Editar producto' : 'Nuevo producto';
  $('edit-msg').textContent = '';
  $('fields').innerHTML = `<label>Nombre<input name="nombre" required maxlength="100" value="${attr(product.nombre)}"></label><label>Categoría<input name="categoria" required maxlength="60" value="${attr(product.categoria || 'Café')}"></label><label>Descripción<textarea name="descripcion" maxlength="240">${attr(product.descripcion)}</textarea></label><div class="form-columns"><label>Precio S/<input name="precio" type="number" min="0" step="0.10" required value="${attr(product.precio ?? '')}"></label><label>Stock<input name="stock_actual" type="number" min="0" step="1" required value="${attr(product.stock_actual ?? 0)}"></label></div><label>Stock mínimo<input name="stock_minimo" type="number" min="0" step="1" required value="${attr(product.stock_minimo ?? 0)}"></label><label class="check-field"><input name="disponible" type="checkbox" ${product.disponible !== false ? 'checked' : ''}> Disponible en la carta</label><label class="check-field"><input name="temporada" type="checkbox" ${product.temporada ? 'checked' : ''}> Producto de temporada</label>`;
  $('editor').showModal();
}

$('edit-form').onsubmit = async event => {
  event.preventDefault();
  if (profile.rol !== 'superadmin') return;
  const form = new FormData(event.currentTarget);
  const payload = { nombre: form.get('nombre').trim(), categoria: form.get('categoria').trim(), descripcion: form.get('descripcion').trim(), precio: Number(form.get('precio')), stock_actual: Number(form.get('stock_actual')), stock_minimo: Number(form.get('stock_minimo')), disponible: form.has('disponible'), temporada: form.has('temporada') };
  if (!payload.nombre || !payload.categoria || payload.precio < 0 || payload.stock_actual < 0 || payload.stock_minimo < 0) return $('edit-msg').textContent = 'Revisa el nombre, precio y cantidades.';
  $('edit-msg').textContent = 'Guardando…';
  const query = editingProductId ? db.from('productos').update(payload).eq('id', editingProductId) : db.from('productos').insert(payload);
  const result = await query;
  if (result.error) return $('edit-msg').textContent = result.error.message;
  $('editor').close();
  await refreshData();
};

$('new').onclick = () => openProductEditor();
$('close').onclick = () => $('editor').close();
$('login').onsubmit = async event => { event.preventDefault(); $('auth-msg').textContent = 'Ingresando…'; const credentials = Object.fromEntries(new FormData(event.target)); const result = await db.auth.signInWithPassword(credentials); if (result.error) return $('auth-msg').textContent = result.error.message; try { await load(); } catch (error) { $('auth-msg').textContent = error.message; } };
$('show-signup').onclick = () => { $('signup-msg').textContent = ''; $('signup').showModal(); };
$('close-signup').onclick = () => $('signup').close();
$('signup-form').onsubmit = async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.target)); $('signup-msg').textContent = 'Creando cuenta…'; const result = await db.auth.signUp({ email: data.email, password: data.password, options: { data: { nombre: data.nombre } } }); if (result.error) return $('signup-msg').textContent = result.error.message; event.target.reset(); $('signup-msg').textContent = result.data.session ? 'Cuenta creada. Ya puedes ingresar.' : 'Cuenta creada. Revisa el correo para confirmar tu acceso.'; };
$('logout').onclick = async () => { stopCashierRealtime?.(); stopKitchenRealtime?.(); clearInterval(kitchenPoll); await db.auth.signOut(); location.reload(); };

window.addEventListener('load', () => {
  if (!window.HARVEST_SUPABASE_URL) return $('auth-msg').textContent = 'Configura Supabase en config.js.';
  db = window.supabase.createClient(window.HARVEST_SUPABASE_URL, window.HARVEST_SUPABASE_ANON_KEY);
  db.auth.getSession().then(result => result.data.session && load().catch(error => $('auth-msg').textContent = error.message));
});
