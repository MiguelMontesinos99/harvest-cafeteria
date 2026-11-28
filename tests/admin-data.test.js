import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDashboardMetrics, filterSales, loadAdminDataset } from '../public/admin-data.js';

const dataset = {
  ventas: [
    { id: 'v1', total: 30, clientes: 2, mesa: 1, metodo_pago: 'yape', created_at: '2026-11-02T12:30:00-05:00', es_demo: true },
    { id: 'v2', total: 22, clientes: 1, mesa: 2, metodo_pago: 'efectivo', created_at: '2026-11-02T18:15:00-05:00', es_demo: true },
    { id: 'v3', total: 48, clientes: 3, mesa: 1, metodo_pago: 'tarjeta', created_at: '2026-11-06T19:00:00-05:00', es_demo: true }
  ],
  detalles: [
    { venta_id: 'v1', producto_id: 'p1', cantidad: 3, precio_unitario: 10, subtotal: 30, producto: { nombre: 'Café americano' } },
    { venta_id: 'v2', producto_id: 'p2', cantidad: 1, precio_unitario: 22, subtotal: 22, producto: { nombre: 'Pancakes de frutos' } },
    { venta_id: 'v3', producto_id: 'p1', cantidad: 2, precio_unitario: 10, subtotal: 20, producto: { nombre: 'Café americano' } },
    { venta_id: 'v3', producto_id: 'p3', cantidad: 2, precio_unitario: 14, subtotal: 28, producto: { nombre: 'Cold brew' } }
  ],
  movimientos: [
    { tipo: 'egreso', monto: 20, fecha: '2026-11-02', es_demo: true }
  ]
};

test('calcula indicadores administrativos con dinero exacto', () => {
  const metrics = buildDashboardMetrics(dataset);
  assert.equal(metrics.ventasCentimos, 10000);
  assert.equal(metrics.pedidos, 3);
  assert.equal(metrics.clientes, 6);
  assert.equal(metrics.ticketPromedioCentimos, 3333);
  assert.equal(metrics.egresosCentimos, 2000);
  assert.equal(metrics.utilidadCentimos, 8000);
  assert.deepEqual(metrics.metodosPago, { yape: 1, efectivo: 1, tarjeta: 1 });
  assert.deepEqual(metrics.productos[0], { id: 'p1', nombre: 'Café americano', cantidad: 5, ventasCentimos: 5000 });
  assert.deepEqual(metrics.mesas[0], { mesa: 1, pedidos: 2, clientes: 5, ventasCentimos: 7800 });
});

test('filtra ventas por fecha, pago y mesa sin mutar el dataset', () => {
  const original = structuredClone(dataset.ventas);
  assert.deepEqual(filterSales(dataset, { fecha: '2026-11-02' }).map(v => v.id), ['v1', 'v2']);
  assert.deepEqual(filterSales(dataset, { metodoPago: 'tarjeta' }).map(v => v.id), ['v3']);
  assert.deepEqual(filterSales(dataset, { mesa: 1 }).map(v => v.id), ['v1', 'v3']);
  assert.deepEqual(dataset.ventas, original);
});

test('devuelve métricas seguras para un dataset vacío', () => {
  const metrics = buildDashboardMetrics({ ventas: [], detalles: [], movimientos: [] });
  assert.equal(metrics.ventasCentimos, 0);
  assert.equal(metrics.ticketPromedioCentimos, 0);
  assert.deepEqual(metrics.ventasPorDia, []);
  assert.deepEqual(metrics.productos, []);
});

test('agrupa fechas y horas en America Lima aunque Supabase entregue UTC', () => {
  const metrics = buildDashboardMetrics({ ventas: [
    { total: 10, clientes: 1, mesa: 1, canal: 'mesa', created_at: '2026-11-09T03:30:00Z' }
  ], detalles: [], movimientos: [] });
  assert.deepEqual(metrics.ventasPorDia, [{ fecha: '2026-11-08', totalCentimos: 1000 }]);
  assert.deepEqual(metrics.ventasPorHora, [{ hora: 22, pedidos: 1 }]);
});

test('loadAdminDataset pagina más de mil ventas y limita el escenario demo', async () => {
  const tables = {
    productos: [{ id: 'p1' }],
    ventas: Array.from({ length: 1034 }, (_, index) => ({ id: `v${index}`, es_demo: true })),
    detalle_ventas: Array.from({ length: 1608 }, (_, index) => ({ id: `d${index}`, es_demo: true }))
  };
  const calls = [];
  const client = { from(table) { const filters = []; return {
    select() { return this; }, order() { return this; }, eq(...args) { filters.push(['eq', ...args]); return this; },
    gte(...args) { filters.push(['gte', ...args]); return this; }, lt(...args) { filters.push(['lt', ...args]); return this; },
    async range(from, to) { calls.push({ table, from, to, filters }); return { data: tables[table].slice(from, to + 1), error: null }; }
  }; } };
  const result = await loadAdminDataset(client, { rol: 'cajero' });
  assert.equal(result.ventas.length, 1034);
  assert.equal(result.detalles.length, 1608);
  assert.ok(calls.some(call => call.table === 'ventas' && call.from === 1000));
  assert.ok(calls.filter(call => call.table === 'ventas').every(call => call.filters.some(filter => filter[0] === 'eq' && filter[1] === 'es_demo' && filter[2] === true)));
});
