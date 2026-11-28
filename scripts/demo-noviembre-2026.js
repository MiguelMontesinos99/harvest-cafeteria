export const PRODUCTS = [
  { id: '10000000-0000-4000-8000-000000000001', nombre: 'Café americano', precioCentimos: 1000, weight: 24 },
  { id: '10000000-0000-4000-8000-000000000002', nombre: 'Flat white', precioCentimos: 1200, weight: 25 },
  { id: '10000000-0000-4000-8000-000000000003', nombre: 'Cold brew', precioCentimos: 1400, weight: 16 },
  { id: '10000000-0000-4000-8000-000000000004', nombre: 'Panini caprese', precioCentimos: 1900, weight: 14 },
  { id: '10000000-0000-4000-8000-000000000005', nombre: 'Pancakes de frutos', precioCentimos: 2200, weight: 11 },
  { id: '10000000-0000-4000-8000-000000000006', nombre: 'Keke de plátano', precioCentimos: 1000, weight: 10 }
];

function randomFactory(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const pick = (random, values) => values[Math.floor(random() * values.length)];
const weightedProduct = random => {
  let point = random() * 100;
  for (const product of PRODUCTS) {
    point -= product.weight;
    if (point < 0) return product;
  }
  return PRODUCTS.at(-1);
};
const uuid = (prefix, number) => `${prefix}0000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

export function generateNovemberDemo(seed = 20261124) {
  const random = randomFactory(seed);
  const ventas = [];
  const detalles = [];
  let saleNumber = 1;
  let detailNumber = 1;
  for (let day = 2; day <= 24; day += 1) {
    const calendar = new Date(`2026-11-${String(day).padStart(2, '0')}T12:00:00-05:00`);
    const weekday = calendar.getDay();
    if (weekday === 0) continue;
    const count = weekday === 6 ? 72 + day % 13 : weekday === 5 ? 62 + day % 11 : 36 + day % 13;
    for (let order = 0; order < count; order += 1) {
      const saleId = uuid('2', saleNumber++);
      const busyDay = weekday === 5 || weekday === 6;
      const hours = busyDay
        ? [9, 10, 11, 12, 12, 13, 13, 14, 15, 16, 17, 18, 18, 19, 19, 20]
        : [8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 16, 17, 18, 18, 19, 19, 20];
      const hour = pick(random, hours);
      const minute = Math.floor(random() * 12) * 5;
      const lineCount = 1 + Math.floor(random() * (busyDay ? 3 : 2));
      const lines = [];
      for (let line = 0; line < lineCount; line += 1) {
        const product = weightedProduct(random);
        const existing = lines.find(item => item.product.id === product.id);
        if (existing) existing.cantidad += 1;
        else lines.push({ product, cantidad: 1 + (random() > 0.82 ? 1 : 0) });
      }
      const totalCentimos = lines.reduce((sum, line) => sum + line.cantidad * line.product.precioCentimos, 0);
      const createdAt = `2026-11-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00-05:00`;
      ventas.push({ id: saleId, created_at: createdAt, mesa: 1 + Math.floor(random() * 15), clientes: 1 + Math.floor(random() * 5), metodo_pago: pick(random, ['efectivo', 'yape/plin', 'yape/plin', 'tarjeta']), canal: random() > 0.9 ? 'para_llevar' : 'mesa', estado: 'completada', total_centimos: totalCentimos, es_demo: true });
      for (const line of lines) {
        detalles.push({ id: uuid('3', detailNumber++), venta_id: saleId, producto_id: line.product.id, cantidad: line.cantidad, precio_unitario_centimos: line.product.precioCentimos, subtotal_centimos: line.cantidad * line.product.precioCentimos, created_at: createdAt, es_demo: true });
      }
    }
  }
  return { ventas, detalles };
}

const quote = value => `'${String(value).replaceAll("'", "''")}'`;
const money = cents => (cents / 100).toFixed(2);

function renderDemoSqlBase(dataset) {
  const saleValues = dataset.ventas.map(item => `(${quote(item.id)},${money(item.total_centimos)},${quote(item.metodo_pago)},${quote(item.estado)},${quote(item.created_at)},${item.mesa},${item.clientes},${quote(item.canal)},true)`).join(',\n');
  const detailValues = dataset.detalles.map(item => `(${quote(item.id)},${quote(item.venta_id)},${quote(item.producto_id)},${item.cantidad},${money(item.precio_unitario_centimos)},${money(item.subtotal_centimos)},${quote(item.created_at)},true)`).join(',\n');
  return `-- Generado por scripts/demo-noviembre-2026.js. No editar manualmente.\nbegin;\n\ndelete from public.ventas where es_demo = true and created_at >= '2026-11-02' and created_at < '2026-11-25';\ndelete from public.movimientos_financieros where es_demo = true and fecha between '2026-11-02' and '2026-11-24';\ndelete from public.proveedores where es_demo = true;\ndelete from public.trabajadores where es_demo = true;\n\ninsert into public.proveedores(id,nombre,telefono,contacto,activo,es_demo) values\n('40000000-0000-4000-8000-000000000001','Café Norte','999 218 410','Andrea Salas',true,true),\n('40000000-0000-4000-8000-000000000002','Lácteos del Valle','988 320 115','Carlos Peña',true,true),\n('40000000-0000-4000-8000-000000000003','Pan Artesano','977 812 430','María León',true,true);\n\ninsert into public.trabajadores(id,nombre,email,cargo,sueldo,activo,es_demo) values\n('50000000-0000-4000-8000-000000000001','Lucía Ramos','lucia@harvest.demo','Barista',1600,true,true),\n('50000000-0000-4000-8000-000000000002','Diego Torres','diego@harvest.demo','Cajero',1450,true,true),\n('50000000-0000-4000-8000-000000000003','Valeria Cruz','valeria@harvest.demo','Cocina',1700,true,true),\n('50000000-0000-4000-8000-000000000004','Mateo Silva','mateo@harvest.demo','Atención de salón',1400,true,true),\n('50000000-0000-4000-8000-000000000005','Camila Ríos','camila@harvest.demo','Administración',2100,true,true);\n\ninsert into public.movimientos_financieros(id,tipo,concepto,monto,fecha,created_at,es_demo) values\n('60000000-0000-4000-8000-000000000001','egreso','Compra de café e insumos',1850,'2026-11-02','2026-11-02T08:00:00-05:00',true),\n('60000000-0000-4000-8000-000000000002','egreso','Lácteos y bebidas vegetales',920,'2026-11-09','2026-11-09T08:00:00-05:00',true),\n('60000000-0000-4000-8000-000000000003','egreso','Panadería y cocina',1250,'2026-11-16','2026-11-16T08:00:00-05:00',true),\n('60000000-0000-4000-8000-000000000004','egreso','Servicios del local',780,'2026-11-20','2026-11-20T08:00:00-05:00',true),\n('60000000-0000-4000-8000-000000000005','egreso','Adelanto de planilla',4125,'2026-11-24','2026-11-24T08:00:00-05:00',true);\n\ninsert into public.ventas(id,total,metodo_pago,estado,created_at,mesa,clientes,canal,es_demo) values\n${saleValues};\n\ninsert into public.detalle_ventas(id,venta_id,producto_id,cantidad,precio_unitario,subtotal,created_at,es_demo) values\n${detailValues};\n\ncommit;\n`;
}

export function renderDemoSql(dataset) {
  return renderDemoSqlBase(dataset)
    .replace("delete from public.ventas where es_demo = true and created_at >= '2026-11-02' and created_at < '2026-11-25';", "delete from public.ventas where es_demo = true and (created_at at time zone 'America/Lima')::date between '2026-11-02' and '2026-11-24';")
    .replace('delete from public.proveedores where es_demo = true;', "delete from public.proveedores where id in ('40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000003') and es_demo = true;")
    .replace('delete from public.trabajadores where es_demo = true;', "delete from public.trabajadores where id in ('50000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000002','50000000-0000-4000-8000-000000000003','50000000-0000-4000-8000-000000000004','50000000-0000-4000-8000-000000000005') and es_demo = true;");
}
