import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const data = await prisma.gastoLinea.findUnique({
      where: { id },
      include: {
        adjuntos: true,
        categoriaGasto: true,
        proyecto: { select: { id: true, nombre: true, codigo: true } },
        centroCosto: { select: { id: true, nombre: true } },
      pagadoAPersonal: { select: { id: true, name: true } },
      },
    })
    if (!data) {
      return NextResponse.json({ error: 'Línea de gasto no encontrada' }, { status: 404 })
    }
    return NextResponse.json(data)
  } catch (error) {
    console.error('Error al obtener línea de gasto:', error)
    return NextResponse.json({ error: 'Error al obtener línea de gasto' }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { id } = await params
    const payload = await req.json()

    const existing = await prisma.gastoLinea.findUnique({
      where: { id },
      include: { hojaDeGastos: true },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Línea de gasto no encontrada' }, { status: 404 })
    }
    if (!['borrador', 'rechazado', 'aprobado', 'depositado'].includes(existing.hojaDeGastos.estado)) {
      return NextResponse.json({ error: 'No se pueden editar líneas en este estado' }, { status: 400 })
    }

    const updateData: any = { updatedAt: new Date() }
    if (payload.categoriaGastoId !== undefined) updateData.categoriaGastoId = payload.categoriaGastoId
    if (payload.descripcion !== undefined) updateData.descripcion = payload.descripcion
    if (payload.fecha !== undefined) {
      const [y, m, d] = payload.fecha.split('-').map(Number)
      updateData.fecha = new Date(y, m - 1, d, 12, 0, 0)
    }
    if (payload.monto !== undefined) updateData.monto = payload.monto
    if (payload.moneda !== undefined) updateData.moneda = payload.moneda
    if (payload.tipoComprobante !== undefined) updateData.tipoComprobante = payload.tipoComprobante
    if (payload.numeroComprobante !== undefined) updateData.numeroComprobante = payload.numeroComprobante
    if (payload.proveedorNombre !== undefined) updateData.proveedorNombre = payload.proveedorNombre
    if (payload.proveedorRuc !== undefined) updateData.proveedorRuc = payload.proveedorRuc
    if (payload.sunatVerificado !== undefined) updateData.sunatVerificado = payload.sunatVerificado
    if (payload.observaciones !== undefined) updateData.observaciones = payload.observaciones
    if (payload.proyectoId !== undefined) updateData.proyectoId = payload.proyectoId
    if (payload.centroCostoId !== undefined) updateData.centroCostoId = payload.centroCostoId
    if (payload.categoriaCosto !== undefined) updateData.categoriaCosto = payload.categoriaCosto
    if (payload.pagadoPor !== undefined) {
      updateData.pagadoPor = payload.pagadoPor || 'yo'
      // La persona solo tiene sentido cuando el pago va hacia ella.
      updateData.pagadoAPersonalId = payload.pagadoPor === 'personal'
        ? (payload.pagadoAPersonalId || null)
        : null
    }

    const data = await prisma.gastoLinea.update({
      where: { id },
      data: updateData,
      include: {
        adjuntos: true,
        categoriaGasto: true,
        proyecto: { select: { id: true, nombre: true, codigo: true } },
        centroCosto: { select: { id: true, nombre: true } },
      pagadoAPersonal: { select: { id: true, name: true } },
      },
    })

    // Recalcular montoGastado si cambió el monto o quién lo pagó: pasar una
    // línea a "la paga administración" la saca de la cuenta del dueño aunque
    // el importe no se haya tocado.
    if (payload.monto !== undefined || payload.pagadoPor !== undefined) {
      const totalResult = await prisma.gastoLinea.aggregate({
        where: { hojaDeGastosId: existing.hojaDeGastosId, pagadoPor: 'yo' },
        _sum: { monto: true },
      })
      const montoGastado = totalResult._sum.monto || 0
      await prisma.hojaDeGastos.update({
        where: { id: existing.hojaDeGastosId },
        data: {
          montoGastado,
          saldo: existing.hojaDeGastos.montoDepositado - montoGastado,
          updatedAt: new Date(),
        },
      })
    }

    return NextResponse.json(data)
  } catch (error) {
    console.error('Error al actualizar línea de gasto:', error)
    return NextResponse.json({ error: 'Error al actualizar línea de gasto' }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { id } = await params
    const existing = await prisma.gastoLinea.findUnique({
      where: { id },
      include: { hojaDeGastos: true },
    })
    if (!existing) {
      return NextResponse.json({ error: 'Línea de gasto no encontrada' }, { status: 404 })
    }
    if (!['borrador', 'rechazado', 'aprobado', 'depositado'].includes(existing.hojaDeGastos.estado)) {
      return NextResponse.json({ error: 'No se pueden eliminar líneas en este estado' }, { status: 400 })
    }

    // Si el ítem paga días de terceros, al borrarlo esos días se liberan para
    // volver a pagarse: sus filas de pago_tercero_dia caen por cascade y las
    // horas que esta hoja liquidó esos días vuelven a quedar sin liquidar.
    await prisma.$transaction(async (tx) => {
      const diasLinea = await tx.pagoTerceroDia.findMany({
        where: { gastoLineaId: id },
        select: { usuarioId: true, fecha: true },
      })

      await tx.gastoLinea.delete({ where: { id } })

      for (const d of diasLinea) {
        // Otro ítem de la misma hoja puede seguir pagando a esa persona ese
        // día (p. ej. otro proyecto): entonces sus horas siguen liquidadas.
        const sigue = await tx.pagoTerceroDia.count({
          where: { hojaDeGastosId: existing.hojaDeGastosId, usuarioId: d.usuarioId, fecha: d.fecha },
        })
        if (sigue > 0) continue
        const desde = d.fecha
        const hasta = new Date(d.fecha.getTime() + 24 * 3_600_000)
        await tx.registroHoras.updateMany({
          where: {
            liquidadoEnHojaId: existing.hojaDeGastosId,
            usuarioId: d.usuarioId,
            fechaTrabajo: { gte: desde, lt: hasta },
          },
          data: { liquidadoEnHojaId: null },
        })
      }
    })

    // Recalcular montoGastado
    const totalResult = await prisma.gastoLinea.aggregate({
      where: { hojaDeGastosId: existing.hojaDeGastosId, pagadoPor: 'yo' },
      _sum: { monto: true },
    })
    const montoGastado = totalResult._sum.monto || 0
    await prisma.hojaDeGastos.update({
      where: { id: existing.hojaDeGastosId },
      data: {
        montoGastado,
        saldo: existing.hojaDeGastos.montoDepositado - montoGastado,
        updatedAt: new Date(),
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error al eliminar línea de gasto:', error)
    return NextResponse.json({ error: 'Error al eliminar línea de gasto' }, { status: 500 })
  }
}
