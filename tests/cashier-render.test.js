import test from 'node:test';
import assert from 'node:assert/strict';

import { renderCashierBoard } from '../public/cashier-render.js';

const order = estado => ({
  id: 'p1', codigo: '<H-01>', estado, total: 25.5, canal: 'mesa', mesa: 4, cliente_nombre: '<Ana>', cliente_telefono: '999', created_at: '2026-11-29T14:00:00Z',
  detalle_pedidos: [{ cantidad: 2, producto_nombre: '<Latte>', personalizacion: { size: 'Grande' } }]
});

test('renderiza carga, error y vacío de Caja', () => {
  assert.match(renderCashierBoard({ loading: true }), /Cargando pedidos/);
  assert.match(renderCashierBoard({ error: 'falló' }), /falló/);
  assert.match(renderCashierBoard({ orders: [] }), /No hay pedidos/);
});

test('muestra detalle escapado y acciones válidas por estado', () => {
  const pending = renderCashierBoard({ orders: [order('pendiente_caja')], role: 'cajero' });
  assert.match(pending, /&lt;H-01&gt;/);
  assert.match(pending, /&lt;Latte&gt;/);
  assert.match(pending, /data-action="aprobar"/);
  assert.match(pending, /data-action="rechazar"/);
  assert.doesNotMatch(pending, /data-action="enviar"/);

  const approved = renderCashierBoard({ orders: [order('aprobado')], role: 'cajero' });
  assert.match(approved, /data-action="enviar"/);
  const ready = renderCashierBoard({ orders: [order('listo')], role: 'superadmin' });
  assert.match(ready, /data-action="entregar"/);
});

test('oculta controles a roles no autorizados', () => {
  const html = renderCashierBoard({ orders: [order('pendiente_caja')], role: 'cocina' });
  assert.doesNotMatch(html, /data-action="(aprobar|rechazar|enviar|entregar|cancelar)"/);
});
