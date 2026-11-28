import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import { FALLBACK_PRODUCTS, isPurchasable, loadPublicCatalog, normalizeProduct } from '../public/catalog.js';

test('normaliza productos y conserva el contrato público', () => {
  const product = normalizeProduct({
    id: 'abc', nombre: 'Flat white', categoria: 'Café', descripcion: 'Leche texturizada',
    precio: '12.00', stock_actual: 4, disponible: true, personalizable: true
  });

  assert.deepEqual(product, {
    id: 'abc', nombre: 'Flat white', categoria: 'Café', descripcion: 'Leche texturizada',
    precio: 12, stock_actual: 4, disponible: true, personalizable: true
  });
});

test('solo permite comprar productos visibles y con stock', () => {
  assert.equal(isPurchasable({ disponible: true, stock_actual: 1 }), true);
  assert.equal(isPurchasable({ disponible: false, stock_actual: 1 }), false);
  assert.equal(isPurchasable({ disponible: true, stock_actual: 0 }), false);
});

test('carga seis productos de respaldo ante un error remoto', async () => {
  const result = await loadPublicCatalog({
    from: () => ({ select: () => ({ order: async () => ({ data: null, error: { message: 'offline' } }) }) })
  });

  assert.equal(result.source, 'fallback');
  assert.equal(result.products.length, 6);
  assert.deepEqual(result.products.map(product => product.precio), [10, 12, 14, 19, 22, 10]);
  assert.equal(FALLBACK_PRODUCTS.length, 6);
});

test('una carta remota vacía permanece vacía y no activa el respaldo', async () => {
  const result = await loadPublicCatalog({
    from: () => ({ select: () => ({ order: async () => ({ data: [], error: null }) }) })
  });
  assert.equal(result.source, 'supabase');
  assert.deepEqual(result.products, []);
});

test('la política administrativa de productos no ejecuta is_superadmin para anon', async () => {
  const sql = await readFile(new URL('../supabase/migrations/003_catalogo_y_operacion_demo.sql', import.meta.url), 'utf8');

  assert.match(sql, /drop policy if exists productos_admin on public\.productos/i);
  assert.match(sql, /create policy productos_admin on public\.productos for all to authenticated/i);
  assert.doesNotMatch(sql, /update public\.productos set id=/i);
  assert.match(sql, /on conflict\(id\) do nothing/i);
  assert.match(sql, /create table if not exists public\.configuracion_harvest/i);
  assert.match(sql, /select superadmin_email from public\.configuracion_harvest/i);
});
