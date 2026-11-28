import test from 'node:test';
import assert from 'node:assert/strict';
import { generateNovemberDemo, renderDemoSql } from '../scripts/demo-noviembre-2026.js';

const demo = generateNovemberDemo();

test('genera actividad solo del 2 al 24 de noviembre sin domingos', () => {
  const dates = demo.ventas.map(item => item.created_at.slice(0, 10));
  assert.equal(dates.at(0), '2026-11-02');
  assert.equal(dates.at(-1), '2026-11-24');
  assert.ok(dates.every(value => new Date(`${value}T12:00:00-05:00`).getDay() !== 0));
  assert.ok(demo.ventas.every(item => item.mesa >= 1 && item.mesa <= 15));
  assert.ok(demo.ventas.every(item => item.clientes >= 1 && item.clientes <= 5));
});

test('viernes y sábado tienen más pedidos que lunes a jueves', () => {
  const counts = Map.groupBy(demo.ventas, item => item.created_at.slice(0, 10));
  const busy = [], regular = [];
  for (const [date, sales] of counts) {
    const day = new Date(`${date}T12:00:00-05:00`).getDay();
    (day === 5 || day === 6 ? busy : regular).push(sales.length);
  }
  const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(average(busy) > average(regular) * 1.35);
});

test('cada venta coincide exactamente con sus detalles', () => {
  const details = Map.groupBy(demo.detalles, item => item.venta_id);
  for (const sale of demo.ventas) {
    const rows = details.get(sale.id) || [];
    assert.ok(rows.length > 0);
    assert.equal(rows.reduce((sum, row) => sum + row.subtotal_centimos, 0), sale.total_centimos);
    assert.ok(rows.every(row => row.subtotal_centimos === row.cantidad * row.precio_unitario_centimos));
  }
});

test('la semilla SQL es determinística e idempotente y no borra datos reales', () => {
  assert.deepEqual(generateNovemberDemo(), demo);
  const sql = renderDemoSql(demo);
  assert.match(sql, /delete from public\.ventas where es_demo = true/);
  assert.doesNotMatch(sql, /delete from public\.ventas\s*;/i);
  assert.match(sql, /2026-11-24/);
  assert.match(sql, /insert into public\.detalle_ventas/);
  assert.match(sql, /created_at at time zone 'America\/Lima'/);
  assert.doesNotMatch(sql, /delete from public\.proveedores where es_demo = true;/i);
  assert.doesNotMatch(sql, /delete from public\.trabajadores where es_demo = true;/i);
});
