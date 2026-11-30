import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOrderPayload,
  buildWhatsAppMessage,
  createCustomerOrder,
  retryWhatsApp,
  reuseOrderAttempt
} from '../public/customer-order.js';

test('construye un payload seguro, sin confiar en precios del navegador', () => {
  const cart = [
    { id: 'cafe-1', nombre: 'Latte', qty: 1, price: 99, precio: 88, options: { size: 'Grande', milk: 'Leche vegetal', hidden: 'no' } },
    { id: 'cafe-1', nombre: 'Latte', qty: 2, price: 1, options: { milk: 'Leche vegetal', size: 'Grande', hidden: 'tampoco' } },
    { id: 'cafe-1', nombre: 'Latte', qty: 1, price: 1, options: { size: 'Mediano', milk: 'Leche entera' } }
  ];

  const payload = buildOrderPayload(cart, {
    service: 'En mesa', table: '04', payment: 'Yape', name: ' Ana ', phone: ' 999 111 222 ', observation: ' Sin sorbete '
  });

  assert.equal(payload.canal, 'mesa');
  assert.equal(payload.mesa, '04');
  assert.equal(payload.cliente_nombre, 'Ana');
  assert.equal(payload.cliente_telefono, '999 111 222');
  assert.equal(payload.observacion, 'Sin sorbete');
  assert.equal(payload.metodo_pago_sugerido, 'Yape');
  assert.equal(payload.items.length, 2);
  assert.equal(payload.items[0].cantidad, 3);
  assert.deepEqual(payload.items[0].personalizacion, { size: 'Grande', milk: 'Leche vegetal' });
  assert.equal(JSON.stringify(payload).includes('price'), false);
  assert.equal(JSON.stringify(payload).includes('precio'), false);
  assert.equal(Object.hasOwn(payload, 'total'), false);
});

test('reutiliza la clave idempotente mientras el carrito y formulario no cambien', () => {
  let generated = 0;
  const createKey = () => `key-${++generated}`;
  const first = reuseOrderAttempt(null, 'same-order', createKey);
  const retry = reuseOrderAttempt(first, 'same-order', createKey);
  const changed = reuseOrderAttempt(retry, 'changed-order', createKey);
  assert.equal(retry.key, first.key);
  assert.equal(changed.key, 'key-2');
});

test('crea el pedido con una clave idempotente y conserva la respuesta oficial', async () => {
  const calls = [];
  const client = { rpc: async (name, params) => {
    calls.push({ name, params });
    return { data: [{ pedido_id: 'p-1', codigo: 'H-0042', total: '31.50', estado: 'pendiente_caja' }], error: null };
  } };
  const payload = { canal: 'para_llevar', items: [{ producto_id: 'x', cantidad: 1 }] };

  const order = await createCustomerOrder(client, payload, 'idem-123');

  assert.deepEqual(calls, [{ name: 'crear_pedido_publico', params: { payload, p_idempotency_key: 'idem-123' } }]);
  assert.equal(order.codigo, 'H-0042');
  assert.equal(order.total, 31.5);
  assert.equal(order.payload, payload);
});

test('el mensaje usa código y total oficiales e incluye el detalle del cliente', () => {
  const message = buildWhatsAppMessage({
    codigo: 'H-0042', total: 31.5,
    payload: {
      canal: 'mesa', mesa: '04', cliente_nombre: 'Ana', cliente_telefono: '999111222', metodo_pago_sugerido: 'Yape',
      items: [{ nombre: 'Latte', cantidad: 2, personalizacion: { size: 'Grande', extras: ['Shot extra'] } }]
    }
  });

  assert.match(message, /H-0042/);
  assert.match(message, /S\/ 31\.50/);
  assert.match(message, /Mesa 04/);
  assert.match(message, /2 × Latte/);
  assert.match(message, /Grande/);
  assert.match(message, /Caja/);
});

test('si WhatsApp está bloqueado, reintenta sin volver a crear el pedido', async () => {
  let rpcCalls = 0;
  const client = { rpc: async () => {
    rpcCalls++;
    return { data: { pedido_id: 'p-1', codigo: 'H-0042', total: 10 }, error: null };
  } };
  const order = await createCustomerOrder(client, { canal: 'para_llevar', items: [] }, 'same-key');
  const blocked = retryWhatsApp(order, { phone: '51999999999', open: () => null });
  const opened = retryWhatsApp(order, { phone: '51999999999', open: url => ({ location: url }) });

  assert.equal(blocked.opened, false);
  assert.equal(opened.opened, true);
  assert.match(opened.url, /^https:\/\/wa\.me\/51999999999\?text=/);
  assert.equal(rpcCalls, 1);
});

test('propaga errores de Supabase sin inventar un pedido', async () => {
  const client = { rpc: async () => ({ data: null, error: { message: 'Sin stock' } }) };
  await assert.rejects(() => createCustomerOrder(client, { items: [] }, 'key'), /Sin stock/);
});
