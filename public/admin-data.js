const toCents = value => Math.round(Number(value || 0) * 100);
const limaParts = value => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
}).formatToParts(new Date(value)).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
const limaDate = value => { const p = limaParts(value); return `${p.year}-${p.month}-${p.day}`; };
const limaHour = value => Number(limaParts(value).hour);

const groupSorted = (items, keyOf, valueOf) => {
  const grouped = new Map();
  for (const item of items) {
    const key = keyOf(item);
    grouped.set(key, (grouped.get(key) || 0) + valueOf(item));
  }
  return [...grouped.entries()].sort(([a], [b]) => String(a).localeCompare(String(b)));
};

export function buildDashboardMetrics(dataset = {}) {
  const ventas = dataset.ventas || [];
  const detalles = dataset.detalles || [];
  const movimientos = dataset.movimientos || [];
  const ventasCentimos = ventas.reduce((sum, venta) => sum + toCents(venta.total), 0);
  const egresosCentimos = movimientos
    .filter(movimiento => movimiento.tipo === 'egreso')
    .reduce((sum, movimiento) => sum + toCents(movimiento.monto), 0);
  const clientes = ventas.reduce((sum, venta) => sum + Number(venta.clientes || 0), 0);

  const productos = new Map();
  for (const detalle of detalles) {
    const current = productos.get(detalle.producto_id) || {
      id: detalle.producto_id,
      nombre: detalle.producto?.nombre || detalle.producto_nombre || 'Producto',
      cantidad: 0,
      ventasCentimos: 0
    };
    current.cantidad += Number(detalle.cantidad || 0);
    current.ventasCentimos += toCents(detalle.subtotal);
    productos.set(detalle.producto_id, current);
  }

  const mesas = new Map();
  for (const venta of ventas.filter(item => item.canal !== 'para_llevar' && item.mesa != null)) {
    const current = mesas.get(Number(venta.mesa)) || { mesa: Number(venta.mesa), pedidos: 0, clientes: 0, ventasCentimos: 0 };
    current.pedidos += 1;
    current.clientes += Number(venta.clientes || 0);
    current.ventasCentimos += toCents(venta.total);
    mesas.set(current.mesa, current);
  }

  const metodosPago = {};
  for (const venta of ventas) {
    const metodo = venta.metodo_pago || 'sin especificar';
    metodosPago[metodo] = (metodosPago[metodo] || 0) + 1;
  }

  return {
    ventasCentimos,
    pedidos: ventas.length,
    clientes,
    ticketPromedioCentimos: ventas.length ? Math.round(ventasCentimos / ventas.length) : 0,
    egresosCentimos,
    utilidadCentimos: ventasCentimos - egresosCentimos,
    metodosPago,
    productos: [...productos.values()].sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre)),
    mesas: [...mesas.values()].sort((a, b) => b.pedidos - a.pedidos || a.mesa - b.mesa),
    ventasPorDia: groupSorted(ventas, venta => venta.created_at ? limaDate(venta.created_at) : '', venta => toCents(venta.total))
      .filter(([fecha]) => fecha)
      .map(([fecha, totalCentimos]) => ({ fecha, totalCentimos })),
    ventasPorHora: groupSorted(ventas, venta => limaHour(venta.created_at), () => 1)
      .map(([hora, pedidos]) => ({ hora: Number(hora), pedidos }))
  };
}

export function filterSales(dataset = {}, filters = {}) {
  return [...(dataset.ventas || [])].filter(venta => {
    if (filters.fecha && (!venta.created_at || limaDate(venta.created_at) !== filters.fecha)) return false;
    if (filters.metodoPago && venta.metodo_pago !== filters.metodoPago) return false;
    if (filters.mesa != null && Number(venta.mesa) !== Number(filters.mesa)) return false;
    return true;
  });
}

export async function loadAdminDataset(client, profile) {
  const allPages = async makeQuery => {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const result = await makeQuery().range(from, from + 999);
      if (result.error) return result;
      rows.push(...(result.data || []));
      if ((result.data || []).length < 1000) return { data: rows, error: null };
    }
  };
  const requests = [
    allPages(() => client.from('productos').select('*').order('nombre')),
    allPages(() => client.from('ventas').select('*').eq('es_demo', true).gte('created_at', '2026-11-02T00:00:00-05:00').lt('created_at', '2026-11-25T00:00:00-05:00').order('created_at', { ascending: false })),
    allPages(() => client.from('detalle_ventas').select('*, producto:productos(nombre)').eq('es_demo', true).gte('created_at', '2026-11-02T00:00:00-05:00').lt('created_at', '2026-11-25T00:00:00-05:00').order('created_at', { ascending: false }))
  ];
  if (profile?.rol === 'superadmin') {
    requests.push(
      allPages(() => client.from('proveedores').select('*').eq('es_demo', true).order('nombre')),
      allPages(() => client.from('trabajadores').select('*').eq('es_demo', true).order('nombre')),
      allPages(() => client.from('movimientos_financieros').select('*').eq('es_demo', true).gte('fecha', '2026-11-02').lte('fecha', '2026-11-24').order('fecha', { ascending: false }))
    );
  }
  const results = await Promise.all(requests);
  const failure = results.find(result => result.error);
  if (failure) {
    const missingSchema = /detalle_ventas|column|relation/i.test(failure.error.message || '');
    const error = new Error(missingSchema ? 'Falta aplicar la migración del entorno demo.' : 'No pudimos cargar los datos administrativos.');
    error.code = missingSchema ? 'SCHEMA_PENDING' : 'DATA_UNAVAILABLE';
    error.cause = failure.error;
    throw error;
  }
  const [productos, ventas, detalles, proveedores, trabajadores, movimientos] = results.map(result => result.data || []);
  return { productos, ventas, detalles, proveedores, trabajadores, movimientos };
}
