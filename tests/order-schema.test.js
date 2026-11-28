import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

async function migrationSql() {
  const directory = new URL('../supabase/migrations/', import.meta.url);
  const files = await readdir(directory);
  const name = files.find(file => /pedidos_caja_cocina_bitacora\.sql$/.test(file));
  assert.ok(name, 'falta la migración pedidos_caja_cocina_bitacora');
  return readFile(new URL(name, directory), 'utf8');
}

test('crea pedidos, detalles y bitácora con estados restringidos', async () => {
  const sql = await migrationSql();
  assert.match(sql, /create table public\.pedidos/i);
  assert.match(sql, /create table public\.detalle_pedidos/i);
  assert.match(sql, /create table public\.bitacora_operacion/i);
  for (const state of ['pendiente_caja', 'aprobado', 'rechazado', 'en_cocina', 'preparando', 'listo', 'entregado', 'cancelado']) {
    assert.match(sql, new RegExp(`'${state}'`));
  }
  for (const state of ['pendiente', 'pagado', 'pago_al_entregar', 'anulado']) {
    assert.match(sql, new RegExp(`'${state}'`));
  }
  assert.match(sql, /pedido_id uuid not null references public\.pedidos\(id\) on delete cascade/i);
  assert.match(sql, /producto_id uuid not null references public\.productos\(id\)/i);
  assert.match(sql, /venta_id uuid references public\.ventas\(id\)/i);
});

test('habilita RLS, separa cocina y reserva mutaciones a RPC', async () => {
  const sql = await migrationSql();
  assert.match(sql, /drop constraint if exists perfiles_rol_check/i);
  assert.match(sql, /check\s*\(rol in\s*\('superadmin','cajero','cocina'\)\)/i);
  for (const table of ['pedidos', 'detalle_pedidos', 'bitacora_operacion']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    assert.match(sql, new RegExp(`revoke all on table public\\.${table} from anon, authenticated`, 'i'));
  }
  assert.doesNotMatch(sql, /create policy[^;]+bitacora_operacion[^;]+for\s+(update|delete|all)/i);
  assert.match(sql, /pedidos_cocina_lectura[\s\S]+rol = 'cocina'[\s\S]+estado in\s*\('en_cocina','preparando','listo'\)/i);
  assert.doesNotMatch(sql, /grant\s+(insert|update|delete)[^;]+to anon/i);
});

test('crea índices operativos por estado y fecha', async () => {
  const sql = await migrationSql();
  assert.match(sql, /create index pedidos_estado_created_at_idx on public\.pedidos\(estado, created_at\)/i);
  assert.match(sql, /create index bitacora_entidad_created_at_idx on public\.bitacora_operacion\(entidad, entidad_id, created_at\)/i);
});
