import test from 'node:test';
import assert from 'node:assert/strict';

import { loadKitchenOrders, subscribeKitchenOrders, updateKitchenOrder } from '../public/kitchen-data.js';

test('Cocina consulta únicamente estados visibles y ordena los más antiguos primero', async () => {
  const calls = [];
  const rows = await loadKitchenOrders({ rpc: async name => { calls.push(['rpc', name]); return { data: [{ id: '2', estado: 'listo', created_at: '2026-11-29T11:00:00Z' }, { id: '1', estado: 'en_cocina', created_at: '2026-11-29T10:00:00Z' }], error: null }; } });
  assert.deepEqual(rows.map(row => row.estado), ['en_cocina', 'listo']);
  assert.deepEqual(calls, [['rpc', 'cargar_pedidos_cocina']]);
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
