import { isPurchasable, loadPublicCatalog } from './catalog.js';
import { buildOrderPayload, buildWhatsAppMessage, createCustomerOrder, retryWhatsApp, reuseOrderAttempt } from './customer-order.js';

const $ = id => document.getElementById(id);
const money = value => `S/ ${Number(value).toFixed(2)}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
let products = [];
let cart = [], filter = 'Todo', selectedProduct = null;
let registeredOrder = null;
let pendingOrderAttempt = null;
let orderSubmitting = false;
const total = (items = cart) => items.reduce((sum, item) => sum + item.price * item.qty, 0);
const details = item => item.options ? Object.values(item.options).flat().filter(Boolean).join(' · ') : '';

function paint() {
  const categories = ['Todo', ...new Set(products.map(product => product.categoria))];
  $('filters').innerHTML = categories.map(category => `<button class="${category === filter ? 'active' : ''}" data-category="${category}">${category}</button>`).join('');
  $('menu').innerHTML = products.filter(product => filter === 'Todo' || product.categoria === filter).map(product => `<article class="product"><span class="tag">${escapeHtml(product.categoria)}</span><h3>${escapeHtml(product.nombre)}</h3><p>${escapeHtml(product.descripcion)}</p><footer><strong>${money(product.precio)}</strong><button data-add="${escapeHtml(product.id)}" aria-label="Añadir ${escapeHtml(product.nombre)}">Añadir +</button></footer></article>`).join('');
}
function paintCart() {
  const quantity = cart.reduce((sum, item) => sum + item.qty, 0);
  $('cart-count').textContent = quantity;
  $('cart-items').innerHTML = cart.map(item => `<div class="cart-row"><span><b>${item.qty} × ${escapeHtml(item.nombre)}</b>${details(item) ? `<small>${escapeHtml(details(item))}</small>` : ''}<small>${money(item.price * item.qty)}</small></span><button data-remove="${escapeHtml(item.key)}" aria-label="Quitar ${escapeHtml(item.nombre)}">Quitar</button></div>`).join('') || '<p class="empty-cart">Aún no agregaste productos.</p>';
  $('cart-total').textContent = money(total()); $('checkout-details').hidden = !cart.length; $('send-order').disabled = !cart.length;
}
function toast(message) { const note = $('toast'); note.textContent = `✓ ${message}`; note.hidden = false; note.classList.remove('toast-visible'); requestAnimationFrame(() => note.classList.add('toast-visible')); clearTimeout(toast.timer); toast.timer = setTimeout(() => { note.classList.remove('toast-visible'); setTimeout(() => { note.hidden = true; }, 220); }, 3200); }
export async function initializeCatalog(client) {
  const result = await loadPublicCatalog(client);
  products = result.products;
  return result;
}

export function validateCart(latestCatalog, currentCart) {
  const byId = new Map(latestCatalog.map(product => [String(product.id), product]));
  const issues = [];
  const requested = new Map();
  for (const item of currentCart) requested.set(String(item.id), (requested.get(String(item.id)) || 0) + Number(item.qty || 0));
  const nextCart = currentCart.map(item => {
    const latest = byId.get(String(item.id));
    if (!latest || !isPurchasable(latest)) {
      issues.push({ type: 'unavailable', id: item.id, nombre: item.nombre });
      return null;
    }
    if (requested.get(String(item.id)) > Number(latest.stock_actual)) {
      if (!issues.some(issue => issue.type === 'insufficient_stock' && issue.id === item.id)) issues.push({ type: 'insufficient_stock', id: item.id, nombre: item.nombre });
      return { ...item };
    }
    const basePrice = Number(item.basePrice ?? item.precio ?? item.price);
    if (basePrice !== Number(latest.precio)) {
      issues.push({ type: 'price_changed', id: item.id, nombre: item.nombre, from: basePrice, to: latest.precio });
      const extras = Number(item.price) - basePrice;
      return { ...item, precio: latest.precio, basePrice: latest.precio, price: Number(latest.precio) + extras };
    }
    return { ...item };
  }).filter(Boolean);
  return { valid: issues.length === 0, issues, cart: nextCart };
}

export async function refreshCartForCheckout(client, currentCart) {
  const latest = await loadPublicCatalog(client);
  if (latest.source !== 'supabase') return { status: 'offline', cart: currentCart.map(item => ({ ...item })), issues: [] };
  const validation = validateCart(latest.products, currentCart);
  return { status: validation.valid ? 'ready' : 'changed', ...validation };
}

export function addToCart(product, options = null) {
  if (!isPurchasable(product)) return false;
  const extras = options?.extras || [];
  const adjustment = options ? (options.size === 'Grande' ? 3 : 0) + (options.milk === 'Leche vegetal' ? 2 : 0) + extras.reduce((sum, extra) => sum + (extra === 'Shot extra' ? 2 : extra === 'Crema batida' ? 1.5 : 0), 0) : 0;
  const key = `${product.id}-${JSON.stringify(options || {})}`, existing = cart.find(item => item.key === key);
  if (existing) existing.qty++; else cart.push({ ...product, key, qty: 1, basePrice: product.precio, price: product.precio + adjustment, options });
  paintCart(); $('cart-count').classList.remove('count-pop'); requestAnimationFrame(() => $('cart-count').classList.add('count-pop')); toast(`${product.nombre} se añadió al carrito`);
  return true;
}
if (typeof document !== 'undefined') {
$('filters').onclick = event => { if (event.target.dataset.category) { filter = event.target.dataset.category; paint(); } };
$('menu').onclick = event => { const product = products.find(item => item.id === event.target.dataset.add); if (!product) return; if (!product.personalizable) return addToCart(product); selectedProduct = product; $('customizer-title').textContent = product.nombre; $('customizer-price').textContent = `Desde ${money(product.precio)}`; $('customizer-form').reset(); $('customizer').showModal(); };
$('customizer-form').onsubmit = event => { event.preventDefault(); const form = new FormData(event.currentTarget); addToCart(selectedProduct, { temperature: form.get('temperature'), size: form.get('size'), milk: form.get('milk'), sugar: form.get('sugar'), extras: form.getAll('extras') }); $('customizer').close(); };
$('customizer-cancel').onclick = () => $('customizer').close();
$('cart-open').onclick = () => { $('cart').hidden = false; $('cart').classList.add('cart-visible'); }; $('cart-close').onclick = () => { $('cart').classList.remove('cart-visible'); $('cart').hidden = true; };
$('cart-items').onclick = event => { const item = cart.find(entry => entry.key === event.target.dataset.remove); if (!item) return; if (item.qty > 1) item.qty--; else cart = cart.filter(entry => entry !== item); paintCart(); };
$('service-options').onchange = () => { $('table-field').hidden = document.querySelector('input[name="service"]:checked').value !== 'En mesa'; };
$('send-order').onclick = () => {
  const service = document.querySelector('input[name="service"]:checked').value;
  registeredOrder = null;
  $('confirm-order').classList.remove('order-complete');
  $('order-result').hidden = true;
  $('confirmation-cancel').hidden = false;
  $('confirmation-send').hidden = false;
  $('confirmation-summary').textContent = `${cart.reduce((sum, item) => sum + item.qty, 0)} productos · ${service} · ${money(total())}`;
  $('confirm-order').showModal();
};
$('confirmation-cancel').onclick = () => $('confirm-order').close();
$('confirmation-send').onclick = async () => {
  if (orderSubmitting) return;
  orderSubmitting = true;
  $('confirmation-send').disabled = true;
  $('confirmation-cancel').disabled = true;
  const finishSubmission = () => {
    orderSubmitting = false;
    $('confirmation-send').disabled = Boolean(registeredOrder);
    $('confirmation-cancel').disabled = false;
  };
  const snapshot = cart.map(item => structuredClone(item));
  const signature = JSON.stringify(snapshot.map(item => [item.key, item.qty]));
  const service = document.querySelector('input[name="service"]:checked').value;
  const phone = $('order-phone').value.trim();
  const table = $('table-number').value.trim();
  if (!phone) { finishSubmission(); toast('Ingresa tu celular para que Caja identifique el pedido.'); $('order-phone').focus(); return; }
  if (service === 'En mesa' && !table) { finishSubmission(); toast('Ingresa el número de mesa.'); $('table-number').focus(); return; }
  const pendingPopup = window.open('', '_blank');
  if (pendingPopup) {
    pendingPopup.opener = null;
    pendingPopup.document.title = 'Registrando pedido…';
    pendingPopup.document.body.textContent = 'Registrando tu pedido en Caja…';
  }
  let refreshed;
  try { refreshed = await refreshCartForCheckout(catalogClient, snapshot); }
  catch { refreshed = { status: 'offline' }; }
  if (!$('confirm-order').open || signature !== JSON.stringify(cart.map(item => [item.key, item.qty]))) {
    pendingPopup?.close();
    finishSubmission();
    toast('El carrito cambió durante la verificación. Confirma nuevamente.');
    return;
  }
  if (refreshed.status === 'offline') {
    pendingPopup?.close();
    finishSubmission();
    toast('No pudimos verificar el stock. Tu carrito sigue guardado; inténtalo nuevamente.');
    return;
  }
  if (refreshed.status === 'changed') {
    pendingPopup?.close();
    finishSubmission();
    cart = refreshed.cart;
    paintCart();
    $('confirm-order').close();
    const unavailable = refreshed.issues.some(issue => issue.type === 'unavailable');
    toast(unavailable ? 'Un producto ya no está disponible. Revisa tu carrito.' : 'Actualizamos un precio. Revisa y confirma nuevamente.');
    return;
  }
  const payload = buildOrderPayload(refreshed.cart, {
    service, table, phone,
    payment: document.querySelector('input[name="payment"]:checked').value,
    name: $('order-name').value.trim()
  });
  const fingerprint = JSON.stringify(payload);
  pendingOrderAttempt = reuseOrderAttempt(pendingOrderAttempt, fingerprint);
  try {
    registeredOrder = await createCustomerOrder(catalogClient, payload, pendingOrderAttempt.key);
  } catch (error) {
    pendingPopup?.close();
    finishSubmission();
    toast(error.message || 'No pudimos registrar el pedido. Tu carrito sigue guardado.');
    return;
  }

  const message = buildWhatsAppMessage(registeredOrder);
  let whatsappOpened = false;
  if (pendingPopup && !pendingPopup.closed) {
    pendingPopup.location.replace(`https://wa.me/${window.HARVEST_WHATSAPP}?text=${encodeURIComponent(message)}`);
    whatsappOpened = true;
  }
  $('order-result-code').textContent = `Pedido ${registeredOrder.codigo}`;
  $('order-result-message').textContent = whatsappOpened
    ? `Registrado por ${money(registeredOrder.total)}. Caja lo revisará antes de enviarlo a Cocina.`
    : `Registrado por ${money(registeredOrder.total)}. WhatsApp fue bloqueado; usa el botón para abrirlo.`;
  $('order-result').hidden = false;
  $('confirm-order').classList.add('order-complete');
  $('confirmation-cancel').hidden = true;
  $('confirmation-send').hidden = true;
  cart = [];
  pendingOrderAttempt = null;
  paintCart();
  finishSubmission();
  toast(`Pedido ${registeredOrder.codigo} registrado en Caja`);
};
$('retry-whatsapp').onclick = () => {
  if (!registeredOrder) return;
  const result = retryWhatsApp(registeredOrder, { phone: window.HARVEST_WHATSAPP, open: window.open.bind(window) });
  if (!result.opened) toast('El navegador bloqueó WhatsApp. Copia el mensaje y ábrelo manualmente.');
};
$('copy-order-message').onclick = async () => {
  if (!registeredOrder) return;
  try { await navigator.clipboard.writeText(buildWhatsAppMessage(registeredOrder)); toast('Mensaje copiado'); }
  catch { toast('No pudimos copiar. Usa el botón Abrir WhatsApp.'); }
};
$('booking-form').onsubmit = event => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.target)); const message = `Hola Harvest, deseo reservar ${data.tipo === 'salon' ? 'el salón completo' : 'una mesa'}.\nNombre: ${data.nombre}\nCelular: ${data.telefono}\nFecha: ${data.fecha} · ${data.hora}\nPersonas: ${data.personas}\nDetalle: ${data.detalle || '—'}`; window.open(`https://wa.me/${window.HARVEST_WHATSAPP}?text=${encodeURIComponent(message)}`, '_blank', 'noopener'); };
const catalogClient = window.supabase && window.HARVEST_SUPABASE_URL && window.HARVEST_SUPABASE_ANON_KEY
  ? window.supabase.createClient(window.HARVEST_SUPABASE_URL, window.HARVEST_SUPABASE_ANON_KEY)
  : null;
initializeCatalog(catalogClient).then(result => {
  paint();
  if (result.source === 'fallback') toast('Mostramos la carta de respaldo mientras reconectamos');
});
paintCart();
const cartPanel = $('cart'), cartHead = cartPanel.querySelector('.cart-head'), checkoutButton = $('send-order'), cartHint = cartPanel.querySelector(':scope > small');
const cartScroller = document.createElement('div'); cartScroller.className = 'cart-scroll';
[...cartPanel.children].filter(element => element !== cartHead && element !== checkoutButton && element !== cartHint).forEach(element => cartScroller.append(element));
cartPanel.insertBefore(cartScroller, checkoutButton);
const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); revealObserver.unobserve(entry.target); } }), { threshold: .14 });
document.querySelectorAll('.menu-top,.menu-grid,.booking>div,.booking form,.mission>div,footer').forEach(element => { element.classList.add('reveal'); revealObserver.observe(element); });
const navLinks = [...document.querySelectorAll('header nav a')];
const sectionObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) navLinks.forEach(link => link.classList.toggle('is-active', link.getAttribute('href') === `#${entry.target.id}`)); }), { rootMargin: '-35% 0px -55%', threshold: 0 });
document.querySelectorAll('main section[id]').forEach(section => sectionObserver.observe(section));
if (!localStorage.getItem('harvest-cookie-consent')) {
  document.body.insertAdjacentHTML('beforeend', `<aside class="cookie-consent" id="cookie-consent" role="dialog" aria-label="Cookies"><h2>Tu privacidad importa</h2><p>Usamos cookies esenciales para que la carta y tu pedido funcionen correctamente. Al continuar, aceptas nuestros <a href="terminos.html">Términos y condiciones</a> y la <a href="privacidad.html">Política de privacidad</a>.</p><div><button id="accept-cookies">Aceptar y continuar</button><button class="cookie-essential" id="essential-cookies">Solo esenciales</button></div></aside>`);
  const saveConsent = value => { localStorage.setItem('harvest-cookie-consent', value); $('cookie-consent').remove(); };
  $('accept-cookies').onclick = () => saveConsent('accepted');
  $('essential-cookies').onclick = () => saveConsent('essential');
}
const menuToggle = $('menu-toggle');
const mobileNav = $('mobile-nav');

if (menuToggle && mobileNav) {
  const setMobileMenu = isOpen => {
    mobileNav.classList.toggle('open', isOpen);
    menuToggle.classList.toggle('is-open', isOpen);
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación');
  };

  menuToggle.addEventListener('click', () => setMobileMenu(!mobileNav.classList.contains('open')));
  mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMobileMenu(false)));
  document.addEventListener('keydown', event => { if (event.key === 'Escape') setMobileMenu(false); });
  document.addEventListener('click', event => {
    if (mobileNav.classList.contains('open') && !event.target.closest('header')) setMobileMenu(false);
  });
  window.matchMedia('(min-width: 761px)').addEventListener('change', event => { if (event.matches) setMobileMenu(false); });
}
}
