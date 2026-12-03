import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { registrarMovimiento } from '@/lib/services/almacen'

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }

    const { id } = await ctx.params
    const data = await prisma.entregaEPP.findUnique({
      where: { id },
      include: {
        empleado: {
          select: {
            id: true,
            documentoIdentidad: true,
            telefono: true,
            tallaCamisa: true,
            tallaPantalon: true,
            tallaCalzado: true,
            tallaCasco: true,
            cargo: { select: { nombre: true } },
            departamento: { select: { nombre: true } },
            user: { select: { id: true, name: true, email: true } },
          },
        },
        almacen: { select: { id: true, nombre: true } },
        proyecto: { select: { id: true, codigo: true, nombre: true } },
        centroCosto: { select: { id: true, nombre: true } },
        entregadoPor: { select: { id: true, name: true } },
        items: {
          include: {
            catalogoEpp: {
              include: { unidad: { select: { nombre: true } } },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    })
    if (!data) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })
    return NextResponse.json(data)
  } catch (error) {
    console.error('Error al obtener entrega EPP:', error)
    return NextResponse.json({ error: 'Error al obtener entrega EPP' }, { status: 500 })
  }
}

/**
 * PUT /api/entrega-epp/[id]
 *
 * Corrige una entrega ya registrada: a quién fue, cuándo, contra qué proyecto
 * y la talla de cada ítem. Es lo que hace falta cuando se asignó al trabajador
 * equivocado, que es el error típico al cargar el histórico desde las compras.
 *
 * Deliberadamente NO cambia la cantidad ni el EPP del catálogo: eso mueve
 * stock y cambia el importe del reporte, y conviene que sea un borrar y rehacer
 * explícito antes que una edición que deja el almacén descuadrado sin que nadie
 * lo note.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ['admin', 'gerente', 'seguridad'])) {
      return NextResponse.json({ error: 'Sin permisos para corregir entregas de EPP' }, { status: 403 })
    }

    const { id } = await ctx.params
    const body = await req.json()

    const entrega = await prisma.entregaEPP.findUnique({
      where: { id },
      select: { id: true, items: { select: { id: true } } },
    })
    if (!entrega) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })

    if (body.proyectoId && body.centroCostoId) {
      return NextResponse.json(
        { error: 'Imputación: proyecto O centro de costo, no ambos' },
        { status: 400 }
      )
    }

    if (body.empleadoId) {
      // Sin exigir que esté activo: hay EPP entregado a gente que después cesó.
      const existe = await prisma.empleado.findUnique({ where: { id: body.empleadoId }, select: { id: true } })
      if (!existe) return NextResponse.json({ error: 'La ficha de empleado no existe' }, { status: 404 })
    }

    const fecha = body.fechaEntrega ? new Date(body.fechaEntrega) : null
    if (fecha && Number.isNaN(fecha.getTime())) {
      return NextResponse.json({ error: 'Fecha de entrega inválida' }, { status: 400 })
    }

    // Claves condicionales: lo que el cuerpo no trae se deja como está, en vez
    // de borrarlo con un null.
    const data = {
      ...(body.empleadoId !== undefined && { empleadoId: body.empleadoId }),
      ...(fecha && { fechaEntrega: fecha }),
      ...(body.observaciones !== undefined && { observaciones: body.observaciones?.trim() || null }),
      ...(body.proyectoId !== undefined && { proyectoId: body.proyectoId || null }),
      ...(body.centroCostoId !== undefined && { centroCostoId: body.centroCostoId || null }),
      // Imputar a un proyecto limpia el centro de costo y al revés: son
      // excluyentes y dejar los dos puestos descuadraría el reporte por área.
      ...(body.proyectoId ? { centroCostoId: null } : {}),
      ...(body.centroCostoId ? { proyectoId: null } : {}),
      updatedAt: new Date(),
    }

    const idsItems = new Set(entrega.items.map(i => i.id))
    const itemsAjenos = (body.items ?? []).filter((i: any) => !idsItems.has(i.id))
    if (itemsAjenos.length) {
      return NextResponse.json({ error: 'Algún ítem no pertenece a esta entrega' }, { status: 400 })
    }

    await prisma.$transaction(async tx => {
      await tx.entregaEPP.update({ where: { id }, data })

      for (const item of body.items ?? []) {
        await tx.entregaEPPItem.update({
          where: { id: item.id },
          data: {
            ...(item.talla !== undefined && { talla: item.talla?.trim() || null }),
            ...(item.observaciones !== undefined && { observaciones: item.observaciones?.trim() || null }),
            // La fecha del ítem sigue a la de la entrega: el reporte de consumo
            // agrupa por mes con la del ítem, y si quedaran distintas la fila
            // caería en la hoja equivocada.
            ...(fecha && { fechaEntrega: fecha }),
            updatedAt: new Date(),
          },
        })
      }

      if (fecha && !(body.items ?? []).length) {
        await tx.entregaEPPItem.updateMany({
          where: { entregaId: id },
          data: { fechaEntrega: fecha, updatedAt: new Date() },
        })
      }
    })

    return NextResponse.json({ message: 'Entrega corregida' })
  } catch (error: any) {
    console.error('Error al corregir entrega EPP:', error)
    return NextResponse.json({ error: error?.message || 'Error al corregir la entrega' }, { status: 500 })
  }
}

/**
 * DELETE /api/entrega-epp/[id]
 *
 * Borra una entrega registrada por error, con su stock.
 *
 * Es un borrado real y no un estado `dada_baja` porque una entrega equivocada
 * no pasó nunca: si quedara marcada, habría que acordarse de filtrarla en el
 * reporte de Nexa, en el consumo mensual y en la ficha del empleado, y tarde o
 * temprano alguien le manda al cliente una fila con la persona equivocada.
 *
 * Lo que sí queda es el rastro en el almacén: devolver el stock se registra
 * como un movimiento `devolucion_epp`, y los movimientos originales sobreviven
 * con su vínculo en null (la relación es SetNull), así que el kardex sigue
 * cuadrando. Los ítems cargados desde una compra (`sinMovimientoStock`) nunca
 * descontaron nada, así que tampoco devuelven nada.
 */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ['admin', 'gerente', 'seguridad'])) {
      return NextResponse.json({ error: 'Sin permisos para borrar entregas de EPP' }, { status: 403 })
    }

    const { id } = await ctx.params
    const entrega = await prisma.entregaEPP.findUnique({
      where: { id },
      select: {
        id: true, numero: true, almacenId: true,
        items: {
          select: {
            id: true, catalogoEppId: true, cantidad: true,
            costoUnitario: true, costoMoneda: true, sinMovimientoStock: true,
            reemplazos: { select: { id: true } },
          },
        },
      },
    })
    if (!entrega) return NextResponse.json({ error: 'No encontrado' }, { status: 404 })

    // Si otro ítem dice que reemplazó a uno de estos, borrarlos dejaría esa
    // cadena apuntando al vacío. Mejor avisar que romperla por detrás.
    const conReemplazos = entrega.items.filter(i => i.reemplazos.length > 0)
    if (conReemplazos.length) {
      return NextResponse.json(
        {
          error: `Esta entrega tiene ${conReemplazos.length} ${conReemplazos.length === 1 ? 'ítem que ya fue renovado' : 'ítems que ya fueron renovados'} por entregas posteriores. Borra primero esas renovaciones.`,
        },
        { status: 409 }
      )
    }

    const devueltos = entrega.items.filter(i => !i.sinMovimientoStock)

    await prisma.$transaction(async tx => {
      for (const item of devueltos) {
        await registrarMovimiento(
          {
            almacenId: entrega.almacenId,
            tipo: 'devolucion_epp',
            catalogoEppId: item.catalogoEppId,
            cantidad: item.cantidad,
            costoUnitario: item.costoUnitario ?? undefined,
            costoMoneda: item.costoMoneda,
            usuarioId: session.user.id!,
            observaciones: `Anulación de la entrega ${entrega.numero}`,
          },
          tx as any
        )
      }
      // Los ítems se van en cascada; los movimientos del almacén quedan con el
      // vínculo en null y su fila intacta.
      await tx.entregaEPP.delete({ where: { id } })
    })

    return NextResponse.json({
      message: devueltos.length
        ? `Entrega ${entrega.numero} borrada; ${devueltos.length} ${devueltos.length === 1 ? 'ítem devuelto' : 'ítems devueltos'} al almacén`
        : `Entrega ${entrega.numero} borrada`,
    })
  } catch (error: any) {
    console.error('Error al borrar entrega EPP:', error)
    return NextResponse.json({ error: error?.message || 'Error al borrar la entrega' }, { status: 500 })
  }
}
