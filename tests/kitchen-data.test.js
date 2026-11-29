import test from 'node:test';
import assert from 'node:assert/strict';

import { loadKitchenOrders, subscribeKitchenOrders, updateKitchenOrder } from '../public/kitchen-data.js';

test('Cocina consulta únicamente estados visibles y ordena los más antiguos primero', async () => {
  const calls = [];
  const query = {
    select(value) { calls.push(['select', value]); return this; },
    in(column, values) { calls.push(['in', column, values]); return this; },
    order(column, options) { calls.push(['order', column, options]); return this; },
    range(from, to) { calls.push(['range', from, to]); return Promise.resolve({ data: from === 0 ? [{ id: '1', estado: 'en_cocina' }] : [], error: null }); }
  };
  const rows = await loadKitchenOrders({ from: table => { calls.push(['from', table]); return query; } });
  assert.deepEqual(rows.map(row => row.estado), ['en_cocina']);
  assert.ok(calls.some(call => call[0] === 'in' && JSON.stringify(call[2]) === JSON.stringify(['en_cocina', 'preparando', 'listo'])));
  assert.ok(calls.some(call => call[0] === 'order' && call[2].ascending));
});

test('Realtime de Cocina obliga a resincronizar', () => {
  let handler;
  let count = 0;
  const channel = { on(_event, _filter, callback) { handler = callback; return this; }, subscribe() { return this; } };
  const client = { channel: () => channel, removeChannel() {} };
  const stop = subscribeKitchenOrders(client, () => count++);
  handler({}); stop();
  assert.equal(count, 1);
});

test('actualiza solo a preparando o listo mediante la RPC', async () => {
  const calls = [];
  const client = { rpc: async (name, params) => { calls.push({ name, params }); return { data: { estado: params.p_nuevo_estado }, error: null }; } };
  await updateKitchenOrder(client, 'p1', 'preparando', 'Prioridad');
  await assert.rejects(() => updateKitchenOrder(client, 'p1', 'entregado'), /estado/i);
  assert.deepEqual(calls, [{ name: 'actualizar_estado_cocina', params: { p_pedido_id: 'p1', p_nuevo_estado: 'preparando', p_nota: 'Prioridad' } }]);
});
