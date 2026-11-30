import test from 'node:test';
import assert from 'node:assert/strict';

import { limaDayBounds, loadOperationsReport, buildOperationsMetrics, renderOrderTimeline, renderAuditLog } from '../public/operations-report.js';

test('calcula límites inclusivos del día en America/Lima', () => {
  assert.deepEqual(limaDayBounds('2026-11-29'), {
    desde: '2026-11-29T00:00:00-05:00',
    hastaExclusiva: '2026-11-30T00:00:00-05:00'
  });
});

function pagedClient(tablePages) {
  const calls = [];
  return { calls, client: { from(table) {
    const query = {
      select(value) { calls.push([table, 'select', value]); return this; },
      eq(column, value) { calls.push([table, 'eq', column, value]); return this; },
      gte(column, value) { calls.push([table, 'gte', column, value]); return this; },
      lt(column, value) { calls.push([table, 'lt', column, value]); return this; },
      ilike(column, value) { calls.push([table, 'ilike', column, value]); return this; },
      order(column, options) { calls.push([table, 'order', column, options]); return this; },
      range(from, to) { calls.push([table, 'range', from, to]); return Promise.resolve({ data: (tablePages[table] || []).shift() || [], error: null }); }
    };
    return query;
  } } };
}

test('carga pedidos y bitácora paginados con filtros históricos', async () => {
  const thousand = Array.from({ length: 1000 }, (_, i) => ({ id: `${i}`, estado: 'entregado' }));
  const { client, calls } = pagedClient({ pedidos: [thousand, [{ id: 'last' }]], bitacora_operacion: [[{ id: 1 }]] });
  const report = await loadOperationsReport(client, { desde: '2026-11-01', hasta: '2026-11-29', estado: 'entregado', codigo: 'H-1' });
  assert.equal(report.pedidos.length, 1001);
  assert.equal(report.eventos.length, 1);
  assert.ok(calls.some(call => call[0] === 'pedidos' && call[1] === 'eq' && call[2] === 'estado'));
  assert.ok(calls.some(call => call[0] === 'pedidos' && call[1] === 'ilike'));
  assert.equal(calls.filter(call => call[0] === 'pedidos' && call[1] === 'range').length, 2);
});

test('calcula métricas monetarias y tiempos sin errores de coma flotante', () => {
  const metrics = buildOperationsMetrics({ pedidos: [
    { total: '10.10', venta_id: 'v1', estado: 'entregado', estado_pago: 'pagado', created_at: '2026-11-29T10:00:00Z', aprobado_at: '2026-11-29T10:02:00Z', enviado_cocina_at: '2026-11-29T10:03:00Z', listo_at: '2026-11-29T10:13:00Z', detalle_pedidos: [{ producto_id: 'a', producto_nombre: 'Latte', cantidad: 2, subtotal: '10.10' }] },
    { total: '0.20', estado: 'rechazado', estado_pago: 'anulado', created_at: '2026-11-29T11:00:00Z', detalle_pedidos: [] }
  ] });
  assert.equal(metrics.ventasCentimos, 1010);
  assert.equal(metrics.ticketPromedioCentimos, 1010);
  assert.equal(metrics.rechazados, 1);
  assert.equal(metrics.tiempoCajaPromedioMs, 120000);
  assert.equal(metrics.tiempoCocinaPromedioMs, 600000);
  assert.equal(metrics.productos[0].cantidad, 2);
});

test('no contabiliza como venta un pago aprobado que todavía no generó venta', () => {
  const metrics = buildOperationsMetrics({ pedidos: [{ total: 50, estado: 'aprobado', estado_pago: 'pagado', venta_id: null }] });
  assert.equal(metrics.ventasCentimos, 0);
  assert.equal(metrics.pagados, 0);
});

test('timeline y bitácora escapan datos y preservan actor, transición y motivo', () => {
  const events = [{ id: 1, created_at: '2026-11-29T10:00:00Z', accion: '<aprobar>', estado_anterior: 'pendiente_caja', estado_nuevo: 'aprobado', actor_email: '<admin@x>', actor_rol: 'superadmin', motivo: '<ok>' }];
  const timeline = renderOrderTimeline({ codigo: 'H-1' }, events);
  const audit = renderAuditLog(events);
  assert.match(timeline, /pendiente_caja/);
  assert.match(audit, /&lt;admin@x&gt;/);
  assert.match(audit, /&lt;ok&gt;/);
  assert.doesNotMatch(audit, /<admin@x>/);
});
