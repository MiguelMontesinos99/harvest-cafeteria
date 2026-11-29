import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

async function sql() {
  const directory = new URL('../supabase/migrations/', import.meta.url);
  const name = (await readdir(directory)).find(file => /pedidos_caja_cocina_bitacora\.sql$/.test(file));
  return readFile(new URL(name, directory), 'utf8');
}

const functions = ['crear_pedido_publico', 'aprobar_pedido', 'rechazar_pedido', 'enviar_pedido_cocina', 'actualizar_estado_cocina', 'entregar_pedido', 'cancelar_pedido'];

test('expone solo las RPC a los roles necesarios con search_path fijo', async () => {
  const source = await sql();
  for (const name of functions) {
    assert.match(source, new RegExp(`create or replace function public\\.${name}\\(`, 'i'));
    assert.match(source, new RegExp(`${name}[\\s\\S]+security definer[\\s\\S]+set search_path = public`, 'i'));
    assert.match(source, new RegExp(`revoke execute on function public\\.${name}[^;]+ from public`, 'i'));
  }
  assert.match(source, /grant execute on function public\.crear_pedido_publico\(jsonb, uuid\) to anon, authenticated/i);
  assert.doesNotMatch(source, /grant execute on function public\.(aprobar|rechazar|enviar|actualizar|entregar|cancelar)[^;]+ to anon/i);
});

test('creación pública es idempotente y calcula precios desde productos', async () => {
  const source = await sql();
  assert.match(source, /where idempotency_key = p_idempotency_key/i);
  assert.match(source, /from public\.productos[\s\S]+for update/i);
  assert.match(source, /precio_unitario[\s\S]+producto\.precio/i);
  assert.match(source, /sum\(subtotal\)[\s\S]+update public\.pedidos/i);
  assert.doesNotMatch(source, /payload[^;]+->>\s*'total'/i);
});

test('la creación pública califica columnas que colisionan con su tabla de retorno', async () => {
  const directory = new URL('../supabase/migrations/', import.meta.url);
  const name = (await readdir(directory)).find(file => /fix_crear_pedido_columnas_ambiguas\.sql$/.test(file));
  assert.ok(name, 'falta una migración correctiva para las columnas ambiguas de crear_pedido_publico');
  const source = await readFile(new URL(name, directory), 'utf8');
  assert.match(source, /from public\.productos\s+(?:as\s+)?p\s+where p\.id=/i);
  assert.doesNotMatch(source, /from public\.productos\s+where id=/i);
});

test('transiciones validan actor, bloquean pedido y escriben bitácora', async () => {
  const source = await sql();
  for (const name of functions.slice(1)) {
    const start = source.search(new RegExp(`create or replace function public\\.${name}\\(`, 'i'));
    const end = source.indexOf('$$;', start) + 3;
    const body = source.slice(start, end);
    assert.match(body, /auth\.uid\(\)/i, `${name} debe identificar al actor`);
    assert.match(body, /for update/i, `${name} debe bloquear el pedido`);
    assert.match(body, /insert into public\.bitacora_operacion/i, `${name} debe auditar`);
  }
});

test('envío a Cocina agrega stock, descuenta una vez y crea venta exacta', async () => {
  const source = await sql();
  const start = source.search(/create or replace function public\.enviar_pedido_cocina\(/i);
  const body = source.slice(start, source.indexOf('$$;', start) + 3);
  assert.match(body, /sum\(cantidad\)[\s\S]+group by producto_id/i);
  assert.match(body, /stock_actual < requerido/i);
  assert.match(body, /update public\.productos[\s\S]+stock_actual = stock_actual - requerido/i);
  assert.match(body, /insert into public\.ventas/i);
  assert.match(body, /insert into public\.detalle_ventas/i);
  assert.match(body, /venta_id = nueva_venta_id/i);
});

test('cancelación posterior restaura stock y registra ajuste pagado', async () => {
  const source = await sql();
  const start = source.search(/create or replace function public\.cancelar_pedido\(/i);
  const body = source.slice(start, source.indexOf('$$;', start) + 3);
  assert.match(body, /stock_actual = stock_actual \+ devuelto/i);
  assert.match(body, /insert into public\.movimientos_financieros/i);
  assert.match(body, /estado_pago = 'pagado'/i);
});
