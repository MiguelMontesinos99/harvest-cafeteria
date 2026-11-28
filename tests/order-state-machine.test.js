import test from 'node:test';
import assert from 'node:assert/strict';

import { ORDER_TRANSITIONS, canTransition, normalizeOrder } from '../public/order-domain.js';

test('define el recorrido operativo completo sin saltos ni retrocesos', () => {
  assert.deepEqual(ORDER_TRANSITIONS, {
    pendiente_caja: ['aprobado', 'rechazado', 'cancelado'],
    aprobado: ['en_cocina', 'cancelado'],
    en_cocina: ['preparando', 'cancelado'],
    preparando: ['listo', 'cancelado'],
    listo: ['entregado', 'cancelado'],
    rechazado: [], entregado: [], cancelado: []
  });
  assert.equal(canTransition('pendiente_caja', 'aprobado', 'cajero'), true);
  assert.equal(canTransition('aprobado', 'en_cocina', 'cajero'), true);
  assert.equal(canTransition('en_cocina', 'preparando', 'cocina'), true);
  assert.equal(canTransition('preparando', 'listo', 'cocina'), true);
  assert.equal(canTransition('listo', 'entregado', 'cajero'), true);
  assert.equal(canTransition('pendiente_caja', 'en_cocina', 'cajero'), false);
  assert.equal(canTransition('listo', 'preparando', 'cocina'), false);
  assert.equal(canTransition('aprobado', 'aprobado', 'cajero'), false);
});

test('separa autorización de Caja, Cocina y superadmin', () => {
  assert.equal(canTransition('pendiente_caja', 'aprobado', 'cocina'), false);
  assert.equal(canTransition('en_cocina', 'preparando', 'cajero'), false);
  assert.equal(canTransition('en_cocina', 'preparando', 'superadmin'), true);
  assert.equal(canTransition('preparando', 'listo', 'superadmin'), true);
  assert.equal(canTransition('listo', 'entregado', 'superadmin'), true);
});

test('normaliza un pedido sin confiar en valores ausentes', () => {
  assert.deepEqual(normalizeOrder({ id: 7, codigo: null, total: '22.50', clientes: null, estado: null }), {
    id: '7', codigo: '', total: 22.5, clientes: 1, estado: 'pendiente_caja', estado_pago: 'pendiente',
    metodo_pago: null, canal: 'para_llevar', mesa: null, cliente_nombre: '', cliente_telefono: '',
    observacion_cliente: '', created_at: null
  });
});
