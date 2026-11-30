import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

test('la migración de cierre bloquea autoalta, minimiza Cocina y concilia pago al entregar', async () => {
  const directory = new URL('../supabase/migrations/', import.meta.url);
  const name = (await readdir(directory)).find(file => /cerrar_brechas_operativas\.sql$/.test(file));
  assert.ok(name, 'falta migración cerrar_brechas_operativas');
  const source = await readFile(new URL(name, directory), 'utf8');
  assert.match(source, /crear_perfil_harvest[\s\S]+superadmin_email[\s\S]+return new/i);
  assert.match(source, /drop policy if exists pedidos_cocina_lectura/i);
  assert.match(source, /create or replace function public\.cargar_pedidos_cocina/i);
  assert.match(source, /create policy ventas_equipo[\s\S]+rol in \('cajero','superadmin'\)/i);
  assert.match(source, /create policy detalle_ventas_equipo_lectura[\s\S]+rol in \('cajero','superadmin'\)/i);
  assert.match(source, /estado_pago\s*=\s*case when estado_pago='pago_al_entregar' then 'pagado'/i);
  assert.match(source, /from public, anon/i);
  assert.match(source, /actor\.id is null or actor\.rol not in/i);
  assert.match(source, /if not found then raise exception ''Pedido no existe''/i);
});
