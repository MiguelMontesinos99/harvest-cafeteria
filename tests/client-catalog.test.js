import test from 'node:test';
import assert from 'node:assert/strict';

import { initializeCatalog, refreshCartForCheckout, validateCart } from '../public/client.js';

const available = {
  id: '10000000-0000-4000-8000-000000000001',
  nombre: 'Café americano',
  categoria: 'Café',
  descripcion: 'Espresso intenso.',
  precio: 10,
  stock_actual: 3,
  disponible: true,
  personalizable: true
};

function catalogClient(rows, error = null) {
  return {
    from(table) {
      assert.equal(table, 'productos');
      return {
        select(columns) {
          assert.match(columns, /stock_actual/);
          return {
            order: async () => ({ data: rows, error })
          };
        }
      };
    }
  };
}

test('initializeCatalog conserva IDs y precios recibidos desde Supabase', async () => {
  const result = await initializeCatalog(catalogClient([available]));

  assert.equal(result.source, 'supabase');
  assert.deepEqual(result.products.map(({ id, precio }) => ({ id, precio })), [
    { id: available.id, precio: 10 }
  ]);
});

test('initializeCatalog usa el respaldo cuando Supabase no responde', async () => {
  const result = await initializeCatalog(catalogClient(null, { message: 'network error' }));

  assert.equal(result.source, 'fallback');
  assert.equal(result.products.length, 6);
  assert.equal(result.products[0].id, available.id);
});

test('validateCart bloquea productos ocultos o agotados', () => {
  const cart = [{ id: available.id, nombre: available.nombre, price: 10, qty: 1 }];

  const hidden = validateCart([{ ...available, disponible: false }], cart);
  const soldOut = validateCart([{ ...available, stock_actual: 0 }], cart);

  assert.equal(hidden.valid, false);
  assert.equal(soldOut.valid, false);
  assert.equal(hidden.issues[0].type, 'unavailable');
  assert.equal(soldOut.issues[0].type, 'unavailable');
});

test('validateCart actualiza el carrito cuando cambia el precio oficial', () => {
  const cart = [{ id: available.id, nombre: available.nombre, price: 10, qty: 2 }];

  const result = validateCart([{ ...available, precio: 12 }], cart);

  assert.equal(result.valid, false);
  assert.equal(result.issues[0].type, 'price_changed');
  assert.equal(result.cart[0].price, 12);
  assert.equal(result.cart[0].qty, 2);
});

test('refreshCartForCheckout conserva el carrito ante un fallo transitorio', async () => {
  const cart = [{ id: available.id, nombre: available.nombre, price: 10, qty: 1 }];

  const result = await refreshCartForCheckout(catalogClient(null, { message: 'timeout' }), cart);

  assert.equal(result.status, 'offline');
  assert.deepEqual(result.cart, cart);
});

test('refreshCartForCheckout exige reconfirmar cuando cambia disponibilidad o precio', async () => {
  const cart = [{ id: available.id, nombre: available.nombre, price: 10, qty: 1 }];

  const result = await refreshCartForCheckout(catalogClient([{ ...available, precio: 12 }]), cart);

  assert.equal(result.status, 'changed');
  assert.equal(result.cart[0].price, 12);
  assert.equal(result.issues[0].type, 'price_changed');
});

test('validateCart suma variantes y bloquea cantidades mayores al stock', () => {
  const cart = [
    { id: available.id, nombre: available.nombre, price: 10, qty: 1, key: 'small' },
    { id: available.id, nombre: available.nombre, price: 12, qty: 2, key: 'large' }
  ];
  const result = validateCart([{ ...available, stock_actual: 2 }], cart);
  assert.equal(result.valid, false);
  assert.equal(result.issues[0].type, 'insufficient_stock');
});
