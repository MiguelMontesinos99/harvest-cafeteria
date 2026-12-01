const PAYMENT_STATES = new Set(['pagado', 'pago_al_entregar']);
const PAYMENT_METHODS = new Set(['efectivo', 'yape_plin', 'tarjeta']);

export function normalizePaymentDetails(values = {}) {
  const estadoPago = String(values.estado_pago || '').trim().toLowerCase();
  const metodoPago = String(values.metodo_pago || '').trim().toLowerCase();
  if (!PAYMENT_STATES.has(estadoPago)) throw new Error('Selecciona el estado de pago');
  if (!PAYMENT_METHODS.has(metodoPago)) throw new Error('Selecciona un método de pago válido');
  return { estadoPago, metodoPago };
}

export function requestPaymentDetails(dialog, readValues = () => Object.fromEntries(new FormData(dialog.querySelector('form')))) {
  return new Promise(resolve => {
    const cancelButtons = dialog.querySelectorAll?.('[data-payment-cancel]') || [];
    const errorBox = dialog.querySelector?.('[data-payment-error]');
    const finish = value => {
      dialog.onsubmit = null;
      dialog.oncancel = null;
      for (const button of cancelButtons) button.onclick = null;
      dialog.close();
      resolve(value);
    };
    dialog.onsubmit = event => {
      event.preventDefault();
      try {
        if (errorBox) errorBox.textContent = '';
        finish(normalizePaymentDetails(readValues()));
      } catch (error) {
        if (errorBox) errorBox.textContent = error.message;
      }
    };
    dialog.oncancel = event => {
      event.preventDefault();
      finish(null);
    };
    for (const button of cancelButtons) button.onclick = () => finish(null);
    dialog.showModal();
  });
}
