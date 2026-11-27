import test from 'node:test';
import assert from 'node:assert/strict';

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
