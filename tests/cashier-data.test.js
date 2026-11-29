import test from 'node:test';
import assert from 'node:assert/strict';

import { loadCashierOrders, subscribeCashierOrders, runCashierAction } from '../public/cashier-data.js';

function queryClient(pages) {
  const calls = [];
  const query = {
    select(value) { calls.push(['select', value]); return this; },
    in(column, values) { calls.push(['in', column, values]); return this; },
    eq(column, value) { calls.push(['eq', column, value]); return this; },
    gte(column, value) { calls.push(['gte', column, value]); return this; },
    lte(column, value) { calls.push(['lte', column, value]); return this; },
    ilike(column, value) { calls.push(['ilike', column, value]); return this; },
    order(column, options) { calls.push(['order', column, options]); return this; },
    range(from, to) { calls.push(['range', from, to]); return Promise.resolve({ data: pages.shift() || [], error: null }); }
  };
  return { client: { from(table) { calls.push(['from', table]); return query; } }, calls };
}

test('carga Caja paginada, por antigüedad y aplica filtros oficiales', async () => {
  const first = Array.from({ length: 1000 }, (_, index) => ({ id: `${index}`, created_at: `2026-11-29T10:${String(index % 60).padStart(2, '0')}:00Z` }));
  const { client, calls } = queryClient([first, [{ id: 'last', created_at: '2026-11-29T09:00:00Z' }]]);
  const rows = await loadCashierOrders(client, { estado: 'pendiente_caja', codigo: 'H-10', desde: '2026-11-29T00:00:00Z' });

  assert.equal(rows.length, 1001);
  assert.deepEqual(calls.filter(call => call[0] === 'range'), [['range', 0, 999], ['range', 1000, 1999]]);
  assert.ok(calls.some(call => call[0] === 'eq' && call[1] === 'estado' && call[2] === 'pendiente_caja'));
  assert.ok(calls.some(call => call[0] === 'ilike' && call[2] === '%H-10%'));
  assert.ok(calls.some(call => call[0] === 'order' && call[1] === 'created_at' && call[2].ascending === true));
});

test('Realtime solicita resincronización oficial y se puede cerrar', () => {
  let handler;
  let removed = null;
  let changes = 0;
  const channel = { on(_type, _filter, callback) { handler = callback; return this; }, subscribe() { return this; } };
  const client = { channel: () => channel, removeChannel(value) { removed = value; } };
  const stop = subscribeCashierOrders(client, () => changes++);
  handler({ eventType: 'UPDATE' });
  stop();
  assert.equal(changes, 1);
  assert.equal(removed, channel);
});

test('mapea acciones de Caja a RPC y exige motivo al rechazar', async () => {
  const calls = [];
  const client = { rpc: async (name, params) => { calls.push({ name, params }); return { data: { id: 'p1' }, error: null }; } };
  await runCashierAction(client, 'aprobar', 'p1', { estadoPago: 'pagado', metodoPago: 'yape_plin', nota: '' });
  await runCashierAction(client, 'enviar', 'p1');
  await assert.rejects(() => runCashierAction(client, 'rechazar', 'p1', { motivo: ' ' }), /motivo/i);
  assert.deepEqual(calls.map(call => call.name), ['aprobar_pedido', 'enviar_pedido_cocina']);
});
