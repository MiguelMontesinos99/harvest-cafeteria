import test from 'node:test';
import assert from 'node:assert/strict';
import { renderSummary, renderSales, renderProducts, renderInventory, renderSuppliers, renderWorkers, renderPayroll, renderFinances } from '../public/admin-render.js';

const metrics = {
  ventasCentimos: 125050,
  pedidos: 42,
  clientes: 88,
  ticketPromedioCentimos: 2977,
  egresosCentimos: 40000,
  utilidadCentimos: 85050,
  metodosPago: { efectivo: 10, yape: 20, tarjeta: 12 },
  productos: [{ id: 'p1', nombre: 'Flat white', cantidad: 30, ventasCentimos: 36000 }],
  mesas: [{ mesa: 4, pedidos: 8, clientes: 20, ventasCentimos: 24000 }],
  ventasPorDia: [{ fecha: '2026-11-02', totalCentimos: 125050 }],
  ventasPorHora: [{ hora: 12, pedidos: 10 }]
};

const dataset = {
  ventas: [{ id: 'v1', created_at: '2026-11-02T12:30:00-05:00', mesa: 4, clientes: 2, metodo_pago: 'yape', total: 30 }],
  detalles: [{ venta_id: 'v1', cantidad: 2, producto: { nombre: 'Flat white' } }],
  productos: [{ id: 'p1', nombre: 'Flat white', categoria: 'Café', precio: 12, stock_actual: 4, stock_minimo: 5, disponible: true }],
  proveedores: [{ nombre: 'Café Norte', contacto: 'Ana', telefono: '999 111 222', activo: true }],
  trabajadores: [{ nombre: 'Lucía', cargo: 'Barista', sueldo: 1500, activo: true }],
  movimientos: [{ fecha: '2026-11-02', tipo: 'egreso', concepto: 'Leche', monto: 40 }]
};

test('resumen muestra identidad demo e indicadores decisivos', () => {
  const html = renderSummary(metrics);
  assert.match(html, /Entorno demo/);
  assert.match(html, /24\/11\/2026/);
  assert.match(html, /S\/ 1,250\.50/);
  assert.match(html, /42/);
  assert.match(html, /88/);
  assert.match(html, /S\/ 850\.50/);
  assert.match(html, /Flat white/);
  assert.match(html, /Mesa 4/);
});

test('resumen de cajero no presenta utilidad sin cargar egresos', () => {
  const html = renderSummary(metrics, { showFinancials: false });
  assert.doesNotMatch(html, /Utilidad estimada/);
  assert.match(html, /Ventas acumuladas/);
});

test('ventas muestra fecha, mesa, consumos, pago y total', () => {
  const html = renderSales(dataset);
  assert.match(html, /02\/11\/2026/);
  assert.match(html, /Mesa 4/);
  assert.match(html, /2 × Flat white/);
  assert.match(html, /Yape/);
  assert.match(html, /S\/ 30\.00/);
});

test('ventas escapa nombres de productos provenientes del catálogo', () => {
  const html = renderSales({ ventas: [{ id: 'v1', created_at: '2026-11-02T12:00:00-05:00', total: 10 }], detalles: [
    { venta_id: 'v1', cantidad: 1, producto: { nombre: '<img src=x onerror=alert(1)>' } }
  ] });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('todas las secciones administrativas renderizan datos reales', () => {
  assert.match(renderProducts(dataset.productos), /Flat white/);
  assert.match(renderInventory(dataset.productos), /Stock bajo/);
  assert.match(renderSuppliers(dataset.proveedores), /Café Norte/);
  assert.match(renderWorkers(dataset.trabajadores), /Lucía/);
  assert.match(renderPayroll(dataset.trabajadores), /S\/ 1,500\.00/);
  assert.match(renderFinances(dataset.movimientos, metrics), /Leche/);
});

test('las listas vacías explican el estado sin romper la vista', () => {
  assert.match(renderSales({ ventas: [], detalles: [] }), /Aún no hay ventas/);
  assert.match(renderProducts([]), /Aún no hay productos/);
  assert.match(renderSuppliers([]), /Aún no hay proveedores/);
});
