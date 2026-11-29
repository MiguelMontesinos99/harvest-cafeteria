import test from 'node:test';
import assert from 'node:assert/strict';

import { groupKitchenOrders, renderKitchenBoard } from '../public/kitchen-render.js';

const orders = [
  { id: '1', codigo: 'H-1', estado: 'en_cocina', canal: 'mesa', mesa: 2, created_at: '2026-11-29T10:00:00Z', detalle_pedidos: [{ cantidad: 1, producto_nombre: '<Latte>', personalizacion: { milk: 'Vegetal' } }] },
  { id: '2', codigo: 'H-2', estado: 'preparando', canal: 'para_llevar', created_at: '2026-11-29T10:05:00Z', detalle_pedidos: [] },
  { id: '3', codigo: 'H-3', estado: 'listo', canal: 'mesa', mesa: 4, created_at: '2026-11-29T10:10:00Z', detalle_pedidos: [] },
  { id: '4', codigo: 'H-4', estado: 'pendiente_caja', detalle_pedidos: [] }
];

test('agrupa solo pedidos visibles en tres columnas', () => {
  const grouped = groupKitchenOrders(orders);
  assert.deepEqual(Object.fromEntries(Object.entries(grouped).map(([key, value]) => [key, value.map(order => order.id)])), { en_cocina: ['1'], preparando: ['2'], listo: ['3'] });
});

test('muestra productos, antigüedad y notas sin datos financieros', () => {
  const html = renderKitchenBoard({ orders, now: new Date('2026-11-29T10:20:00Z') });
  assert.match(html, /Por preparar/);
  assert.match(html, /Preparando/);
  assert.match(html, /Listos/);
  assert.match(html, /&lt;Latte&gt;/);
  assert.match(html, /20 min/);
  assert.match(html, /data-kitchen-action="preparando"/);
  assert.match(html, /data-kitchen-action="listo"/);
  assert.doesNotMatch(html, /S\//);
  assert.doesNotMatch(html, /H-4/);
});
