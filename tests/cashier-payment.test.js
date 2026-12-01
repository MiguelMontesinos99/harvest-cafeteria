import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizePaymentDetails, requestPaymentDetails } from '../public/cashier-payment.js';

test('normaliza una selección visible de cobro para aprobar el pedido', () => {
  assert.deepEqual(normalizePaymentDetails({ estado_pago: 'pagado', metodo_pago: 'YAPE_PLIN' }), {
    estadoPago: 'pagado',
    metodoPago: 'yape_plin'
  });
  assert.throws(() => normalizePaymentDetails({ estado_pago: '', metodo_pago: 'efectivo' }), /estado de pago/i);
  assert.throws(() => normalizePaymentDetails({ estado_pago: 'pagado', metodo_pago: 'bitcoin' }), /método de pago/i);
});

test('el cobro espera el formulario visible y devuelve la selección al enviarlo', async () => {
  const dialog = {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; }
  };
  const pending = requestPaymentDetails(dialog, () => ({ estado_pago: 'pagado', metodo_pago: 'efectivo' }));

  assert.equal(dialog.open, true);
  let prevented = false;
  dialog.onsubmit({ preventDefault() { prevented = true; } });

  assert.equal(prevented, true);
  assert.deepEqual(await pending, { estadoPago: 'pagado', metodoPago: 'efectivo' });
  assert.equal(dialog.open, false);
});

test('cerrar el formulario cancela sin intentar aprobar', async () => {
  const dialog = {
    showModal() {},
    close() {}
  };
  const pending = requestPaymentDetails(dialog, () => ({ estado_pago: 'pagado', metodo_pago: 'efectivo' }));
  dialog.oncancel({ preventDefault() {} });
  assert.equal(await pending, null);
});
