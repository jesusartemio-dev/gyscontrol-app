import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { prisma } from '@/lib/prisma'
import { costoDeCompra } from '@/lib/epp/costoCompra'

/**
 * POST /api/seguridad/epp/asignar
 *
 * Convierte EPP comprado en entregas registradas: una fila por persona y
 * unidad, que es la forma en que Nexa pide el consumo.
 *
 * No pasa por POST /api/entrega-epp a propósito, aunque haga lo mismo en el
 * fondo. Ese endpoint exige stock disponible en el almacén y descuenta la
 * salida, y acá eso no corresponde: el EPP de 2026 se compró y se entregó
 * directo en campo sin pasar por el almacén en el sistema. Si se descontara,
 * el stock quedaría en negativo por 523 unidades que nunca se registraron
 * entrando. Esas filas van marcadas con `sinMovimientoStock` para que el
 * cuadre de inventario sepa distinguirlas.
 *
 * Tampoco exige que el empleado esté activo: hay EPP entregado a gente que
 * después cesó (Raúl Limpe, junio) y el histórico tiene que poder nombrarla.
 */

interface Asignacion {
  pedidoItemId: string
  catalogoEppId: string
  empleadoId: string
  cantidad: number
  talla?: string | null
  /** Si el SSOMA sabe la fecha real por sus apuntes; si no, la del pedido. */
  fechaEntrega?: string | null
  observaciones?: string | null
}

async function generarNumero(tx: any, fecha: Date): Promise<string> {
  const yy = String(fecha.getFullYear()).slice(-2)
  const mm = String(fecha.getMonth() + 1).padStart(2, '0')
  const dd = String(fecha.getDate()).padStart(2, '0')
  const prefijo = `EPP-${yy}${mm}${dd}`
  const ultimo = await tx.entregaEPP.findFirst({
    where: { numero: { startsWith: prefijo } },
    orderBy: { numero: 'desc' },
    select: { numero: true },
  })
  const correlativo = ultimo ? parseInt(ultimo.numero.split('-').pop()!, 10) + 1 : 1
  return `${prefijo}-${String(correlativo).padStart(3, '0')}`
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ['admin', 'gerente', 'seguridad'])) {
      return NextResponse.json({ error: 'Sin permisos para registrar entregas de EPP' }, { status: 403 })
    }

    const body = await req.json() as { asignaciones?: Asignacion[]; almacenId?: string }
    const asignaciones = body.asignaciones ?? []
    if (!asignaciones.length) {
      return NextResponse.json({ error: 'No se recibió ninguna asignación' }, { status: 400 })
    }
    for (const a of asignaciones) {
      if (!a.pedidoItemId || !a.catalogoEppId || !a.empleadoId || !(a.cantidad > 0)) {
        return NextResponse.json(
          { error: 'Cada asignación necesita pedidoItemId, catalogoEppId, empleadoId y cantidad > 0' },
          { status: 400 }
        )
      }
    }

    // El almacén es obligatorio en el modelo aunque acá no se mueva stock.
    const almacen = body.almacenId
      ? await prisma.almacen.findUnique({ where: { id: body.almacenId } })
      : await prisma.almacen.findFirst({ where: { activo: true }, orderBy: { createdAt: 'asc' } })
    if (!almacen) {
      return NextResponse.json({ error: 'No hay ningún almacén activo' }, { status: 400 })
    }

    const idsItems = [...new Set(asignaciones.map(a => a.pedidoItemId))]
    const items = await prisma.pedidoEquipoItem.findMany({
      where: { id: { in: idsItems } },
      select: {
        id: true, descripcion: true,
        cantidadPedida: true, cantidadAtendida: true,
        precioUnitario: true, precioUnitarioMoneda: true,
        costoRealUnitario: true, costoRealMoneda: true,
        proyectoId: true, centroCostoId: true,
        pedidoEquipo: { select: { codigo: true, fechaPedido: true, proyectoId: true, centroCostoId: true } },
        entregasEppItems: { select: { cantidad: true } },
      },
    })
    const porId = new Map(items.map(i => [i.id, i]))

    const faltantes = idsItems.filter(id => !porId.has(id))
    if (faltantes.length) {
      return NextResponse.json({ error: `Ítems de pedido inexistentes: ${faltantes.join(', ')}` }, { status: 404 })
    }

    // No asignar más unidades de las que se compraron, contando lo ya cargado
    // en una corrida anterior.
    for (const id of idsItems) {
      const it = porId.get(id)!
      const comprada = it.cantidadAtendida ?? it.cantidadPedida
      const ya = it.entregasEppItems.reduce((s, x) => s + x.cantidad, 0)
      const pide = asignaciones.filter(a => a.pedidoItemId === id).reduce((s, a) => s + a.cantidad, 0)
      if (ya + pide > comprada) {
        return NextResponse.json(
          {
            error: `«${it.descripcion}» (${it.pedidoEquipo.codigo}): se compraron ${comprada}, ya hay ${ya} asignadas y se intentan ${pide} más`,
          },
          { status: 400 }
        )
      }
    }

    const empleados = await prisma.empleado.findMany({
      where: { id: { in: [...new Set(asignaciones.map(a => a.empleadoId))] } },
      select: { id: true },
    })
    if (empleados.length !== new Set(asignaciones.map(a => a.empleadoId)).size) {
      return NextResponse.json({ error: 'Alguna ficha de empleado no existe' }, { status: 404 })
    }

    const catalogos = await prisma.catalogoEPP.findMany({
      where: { id: { in: [...new Set(asignaciones.map(a => a.catalogoEppId))] } },
      select: { id: true, vidaUtilDias: true, requiereTalla: true },
    })
    const catPorId = new Map(catalogos.map(c => [c.id, c]))
    if (catPorId.size !== new Set(asignaciones.map(a => a.catalogoEppId)).size) {
      return NextResponse.json({ error: 'Algún EPP del catálogo no existe' }, { status: 404 })
    }

    /** La fecha que corresponde a una asignación: la que dio el SSOMA o la del pedido. */
    const fechaDe = (a: Asignacion) => {
      if (a.fechaEntrega) return new Date(a.fechaEntrega)
      return porId.get(a.pedidoItemId)!.pedidoEquipo.fechaPedido
    }

    // Una EntregaEPP por persona, fecha e imputación: así un pedido que cubre a
    // tres personas no queda como una entrega con los EPP de todas mezclados.
    const grupos = new Map<string, Asignacion[]>()
    for (const a of asignaciones) {
      const it = porId.get(a.pedidoItemId)!
      const proyectoId = it.proyectoId ?? it.pedidoEquipo.proyectoId ?? null
      const centroCostoId = it.proyectoId ? null : (it.centroCostoId ?? it.pedidoEquipo.centroCostoId ?? null)
      const clave = [a.empleadoId, proyectoId ?? '', centroCostoId ?? '', fechaDe(a).toISOString().slice(0, 10)].join('|')
      grupos.set(clave, [...(grupos.get(clave) ?? []), a])
    }

    const creadas = await prisma.$transaction(async tx => {
      const numeros: string[] = []

      for (const [clave, lote] of grupos) {
        const [empleadoId, proyectoId, centroCostoId] = clave.split('|')
        const fecha = fechaDe(lote[0])
        const numero = await generarNumero(tx, fecha)

        const entrega = await tx.entregaEPP.create({
          data: {
            numero,
            empleadoId,
            almacenId: almacen.id,
            proyectoId: proyectoId || null,
            centroCostoId: centroCostoId || null,
            fechaEntrega: fecha,
            entregadoPorId: session.user.id,
            observaciones: `Cargada desde la compra (${[...new Set(lote.map(a => porId.get(a.pedidoItemId)!.pedidoEquipo.codigo))].join(', ')})`,
            estado: 'vigente',
            updatedAt: new Date(),
          },
        })

        for (const a of lote) {
          const it = porId.get(a.pedidoItemId)!
          const cat = catPorId.get(a.catalogoEppId)!
          const { costoUnitario, costoMoneda } = costoDeCompra(it)

          await tx.entregaEPPItem.create({
            data: {
              entregaId: entrega.id,
              catalogoEppId: a.catalogoEppId,
              pedidoEquipoItemId: a.pedidoItemId,
              cantidad: a.cantidad,
              // Se guarda la talla venga o no marcada como obligatoria en el
              // catálogo: el detalle del pedido la trae en uno de cada cuatro
              // casos y es dato útil aunque el SKU no la exija.
              talla: a.talla?.trim() || null,
              costoUnitario,
              costoMoneda,
              fechaEntrega: fecha,
              fechaReposicionEstimada: cat.vidaUtilDias
                ? new Date(fecha.getTime() + cat.vidaUtilDias * 86_400_000)
                : null,
              estado: 'vigente',
              sinMovimientoStock: true,
              observaciones: a.observaciones?.trim() || null,
              updatedAt: new Date(),
            },
          })
        }

        numeros.push(numero)
      }

      return numeros
    })

    return NextResponse.json({
      message: `${asignaciones.length} ${asignaciones.length === 1 ? 'asignación' : 'asignaciones'} en ${creadas.length} ${creadas.length === 1 ? 'entrega' : 'entregas'}`,
      entregas: creadas,
    })
  } catch (error: any) {
    console.error('Error al asignar EPP comprado:', error)
    return NextResponse.json({ error: error?.message || 'Error al registrar las entregas' }, { status: 500 })
  }
}
