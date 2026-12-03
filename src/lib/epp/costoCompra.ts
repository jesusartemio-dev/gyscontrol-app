/**
 * El costo unitario de una compra, con su moneda.
 *
 * Existe por un detalle que se come los importes del reporte: en los ítems de
 * pedido, `costoRealUnitario` es null cuando no se cargó (1213 de 1353) pero
 * `precioUnitario` guarda un **0** en 305 ítems, y 0 ahí significa «sin precio
 * cargado», no «gratis». Con `costoRealUnitario ?? precioUnitario` el null cae
 * al 0 y el reporte sale con importes en cero, que es peor que vacío: parece un
 * dato y no lo es.
 *
 * Por eso se toma el primer valor **positivo** y, si no hay ninguno, null — que
 * es lo que deja la fila marcada como incompleta en vez de inventar un importe.
 */

export interface CostoCompra {
  costoUnitario: number | null
  costoMoneda: string
}

export function costoDeCompra(item: {
  costoRealUnitario?: number | null
  costoRealMoneda?: string | null
  precioUnitario?: number | null
  precioUnitarioMoneda?: string | null
}): CostoCompra {
  // El costo real de la compra manda sobre el presupuestado.
  if (item.costoRealUnitario != null && item.costoRealUnitario > 0) {
    return { costoUnitario: item.costoRealUnitario, costoMoneda: item.costoRealMoneda || 'PEN' }
  }
  if (item.precioUnitario != null && item.precioUnitario > 0) {
    return { costoUnitario: item.precioUnitario, costoMoneda: item.precioUnitarioMoneda || 'PEN' }
  }
  // Sin importe, pero la moneda que se haya declarado sigue siendo informativa.
  return {
    costoUnitario: null,
    costoMoneda: item.costoRealMoneda || item.precioUnitarioMoneda || 'PEN',
  }
}
