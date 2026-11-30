const OPTION_KEYS = ['temperature', 'size', 'milk', 'sugar', 'extras'];
const ALLOWED_EXTRAS = new Set(['Shot extra', 'Crema batida']);

const clean = (value, max = 500) => String(value ?? '').trim().slice(0, max);

function cleanOptions(options = {}) {
  const result = {};
  for (const key of OPTION_KEYS) {
    if (!(key in options)) continue;
    if (key === 'extras') {
      const extras = Array.isArray(options.extras)
        ? options.extras.map(value => clean(value, 40)).filter(value => ALLOWED_EXTRAS.has(value))
        : [];
      if (extras.length) result.extras = [...new Set(extras)].sort();
      continue;
    }
    const value = clean(options[key], 40);
    if (value) result[key] = value;
  }
  return result;
}

function stableOptions(options) {
  return JSON.stringify(Object.fromEntries(Object.entries(options).sort(([a], [b]) => a.localeCompare(b))));
}

export function buildOrderPayload(cart, form = {}) {
  const grouped = new Map();
  for (const item of cart || []) {
    const productoId = clean(item.id ?? item.producto_id, 80);
    const cantidad = Math.max(0, Math.trunc(Number(item.qty ?? item.cantidad ?? 0)));
    if (!productoId || !cantidad) continue;
    const personalizacion = cleanOptions(item.options ?? item.personalizacion);
    const key = `${productoId}:${stableOptions(personalizacion)}`;
    const previous = grouped.get(key);
    if (previous) previous.cantidad += cantidad;
    else grouped.set(key, {
      producto_id: productoId,
      nombre: clean(item.nombre, 120),
      cantidad,
      personalizacion
    });
  }

  const service = clean(form.service ?? form.canal, 30).toLowerCase();
  const canal = service === 'en mesa' || service === 'mesa' ? 'mesa' : 'para_llevar';
  return {
    canal,
    mesa: canal === 'mesa' ? clean(form.table ?? form.mesa, 8) : '',
    clientes: Math.max(1, Math.min(5, Math.trunc(Number(form.customers ?? form.clientes ?? 1)) || 1)),
    cliente_nombre: clean(form.name ?? form.cliente_nombre, 100),
    cliente_telefono: clean(form.phone ?? form.cliente_telefono, 30),
    observacion: clean(form.observation ?? form.observacion ?? form.observacion_cliente, 500),
    metodo_pago_sugerido: clean(form.payment ?? form.metodo_pago_sugerido, 30),
    items: [...grouped.values()]
  };
}

export async function createCustomerOrder(client, payload, idempotencyKey) {
  if (!client?.rpc) throw new Error('No hay conexión con Caja. Inténtalo nuevamente.');
  const { data, error } = await client.rpc('crear_pedido_publico', {
    payload,
    p_idempotency_key: idempotencyKey
  });
  if (error) throw new Error(error.message || 'No se pudo registrar el pedido');
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.codigo) throw new Error('Caja no devolvió el código del pedido');
  return {
    ...row,
    id: String(row.id ?? row.pedido_id ?? ''),
    total: Number(row.total || 0),
    payload
  };
}

export function reuseOrderAttempt(previous, fingerprint, createKey = () => crypto.randomUUID()) {
  if (previous?.fingerprint === fingerprint && previous?.key) return previous;
  return { fingerprint, key: createKey() };
}

function optionText(options = {}) {
  return Object.values(options).flat().filter(Boolean).join(' · ');
}

export function buildWhatsAppMessage(order) {
  const payload = order?.payload || {};
  const channel = payload.canal === 'mesa' ? `En mesa${payload.mesa ? ` · Mesa ${payload.mesa}` : ''}` : 'Para llevar';
  const items = (payload.items || []).map(item => {
    const options = optionText(item.personalizacion);
    return `${item.cantidad} × ${item.nombre || 'Producto'}${options ? ` (${options})` : ''}`;
  }).join('\n');
  return [
    `Hola Harvest. Mi pedido ${order.codigo} ya fue registrado y está pendiente de aprobación en Caja.`,
    payload.cliente_nombre ? `Cliente: ${payload.cliente_nombre}` : '',
    payload.cliente_telefono ? `Celular: ${payload.cliente_telefono}` : '',
    `Modalidad: ${channel}`,
    payload.metodo_pago_sugerido ? `Pago indicado: ${payload.metodo_pago_sugerido}` : '',
    '', items, '',
    `Total oficial: S/ ${Number(order.total || 0).toFixed(2)}`,
    'Caja aprobará o rechazará el pedido antes de enviarlo a Cocina.'
  ].filter((line, index, lines) => line !== '' || (index > 0 && lines[index - 1] !== '')).join('\n');
}

export function retryWhatsApp(order, options = {}) {
  const message = buildWhatsAppMessage(order);
  const phone = clean(options.phone ?? globalThis.HARVEST_WHATSAPP, 30).replace(/\D/g, '');
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  const open = options.open ?? globalThis.open?.bind(globalThis);
  const popup = typeof open === 'function' ? open(url, '_blank', 'noopener') : null;
  return { opened: Boolean(popup), popup, url, message };
}
