export const FALLBACK_PRODUCTS = [
  ['10000000-0000-4000-8000-000000000001', 'Café americano', 'Café', 10, 'Espresso intenso, agua caliente y el toque que tú elijas.', true],
  ['10000000-0000-4000-8000-000000000002', 'Flat white', 'Café', 12, 'Espresso doble y leche texturizada.', true],
  ['10000000-0000-4000-8000-000000000003', 'Cold brew', 'Café', 14, 'Café de extracción lenta, fresco y suave.', true],
  ['10000000-0000-4000-8000-000000000004', 'Panini caprese', 'Brunch', 19, 'Pan artesanal, mozzarella y pesto.', false],
  ['10000000-0000-4000-8000-000000000005', 'Pancakes de frutos', 'Brunch', 22, 'Fruta fresca, yogurt y miel.', false],
  ['10000000-0000-4000-8000-000000000006', 'Keke de plátano', 'Dulces', 10, 'Horneado en casa cada día.', false]
].map(([id, nombre, categoria, precio, descripcion, personalizable]) => ({
  id, nombre, categoria, precio, descripcion, personalizable,
  stock_actual: 1,
  disponible: true
}));

export function normalizeProduct(row) {
  return {
    id: String(row.id),
    nombre: String(row.nombre ?? ''),
    categoria: String(row.categoria ?? ''),
    descripcion: String(row.descripcion ?? ''),
    precio: Number(row.precio),
    stock_actual: Number(row.stock_actual),
    disponible: row.disponible === true,
    personalizable: row.personalizable === true
  };
}

export function isPurchasable(product) {
  return product?.disponible === true && Number(product.stock_actual) > 0;
}

export async function loadPublicCatalog(client) {
  try {
    if (!client) throw new Error('Supabase no configurado');
    const { data, error } = await client
      .from('productos')
      .select('id,nombre,categoria,descripcion,precio,stock_actual,disponible,personalizable')
      .order('nombre');
    if (error) throw error;
    const products = (data ?? []).map(normalizeProduct).filter(isPurchasable);
    if (!products.length) throw new Error('Catálogo remoto vacío');
    return { products, source: 'supabase' };
  } catch (error) {
    return { products: FALLBACK_PRODUCTS.map(product => ({ ...product })), source: 'fallback', error };
  }
}
