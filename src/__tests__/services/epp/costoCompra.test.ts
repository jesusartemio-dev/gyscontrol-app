import { costoDeCompra } from '@/lib/epp/costoCompra'

describe('el costo de la compra', () => {
  it('el costo real manda sobre el presupuestado', () => {
    // GYS-PED-043: presupuestado 10.2941, pagado 35.
    expect(costoDeCompra({
      costoRealUnitario: 35, costoRealMoneda: 'PEN',
      precioUnitario: 10.2941, precioUnitarioMoneda: 'PEN',
    })).toEqual({ costoUnitario: 35, costoMoneda: 'PEN' })
  })

  it('sin costo real usa el precio del pedido', () => {
    // Es el caso de 1213 de los 1353 ítems.
    expect(costoDeCompra({
      costoRealUnitario: null, precioUnitario: 23, precioUnitarioMoneda: 'PEN',
    })).toEqual({ costoUnitario: 23, costoMoneda: 'PEN' })
  })

  it('un precio en 0 no es un precio: devuelve null', () => {
    // 305 ítems tienen precioUnitario = 0, que significa «no se cargó».
    expect(costoDeCompra({ costoRealUnitario: null, precioUnitario: 0 }).costoUnitario).toBeNull()
  })

  it('con todo vacío devuelve null y la moneda por defecto', () => {
    expect(costoDeCompra({})).toEqual({ costoUnitario: null, costoMoneda: 'PEN' })
  })

  it('conserva la moneda declarada aunque no haya importe', () => {
    expect(costoDeCompra({ precioUnitario: 0, precioUnitarioMoneda: 'USD' }))
      .toEqual({ costoUnitario: null, costoMoneda: 'USD' })
  })

  it('respeta la moneda del costo real, que puede diferir de la del pedido', () => {
    expect(costoDeCompra({
      costoRealUnitario: 137.5, costoRealMoneda: 'USD',
      precioUnitario: 500, precioUnitarioMoneda: 'PEN',
    })).toEqual({ costoUnitario: 137.5, costoMoneda: 'USD' })
  })
})
