/**
 * POST /api/pedido-equipo/desde-archivo/confirmar
 *
 * Crea de golpe los ítems que la persona revisó en la pantalla de propuesta.
 * Una sola request y una sola transacción: en obra la conexión se cae a media
 * carga, y 15 requests sueltas dejan el pedido a medio llenar sin que nadie
 * sepa cuáles entraron.
 *
 * Esta ruta NO usa IA. Solo escribe lo que ya pasó por ojo humano.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'
import { prisma } from '@/lib/prisma'
import { randomUUID } from 'crypto'
import { ROLES_ITEM_PEDIDO } from '@/lib/pedidos/rolesPedidoArchivo'

export interface LineaConfirmada {
  descripcion: string
  cantidad: number
  unidad: string
  marca?: string | null
  /** Ítem del catálogo elegido. Si viene, manda el catálogo y no el texto leído. */
  catalogoEquipoId?: string | null
  /** Código manual. Si falta y no hay catálogo, se asigna uno TEMP. */
  codigo?: string | null
  precioUnitario?: number | null
  /** Alta en el catálogo central. Opt-in explícito, nunca por defecto. */
  crearEnCatalogo?: { categoriaId: string; unidadId: string } | null
}

interface Body {
  pedidoId: string
  lineas: LineaConfirmada[]
}

/** Tope por tanda: una lista de obra no pasa de unas decenas de líneas. */
const MAX_LINEAS = 100

/**
 * Prefijo del día para los códigos temporales. Es la misma forma que ya usa
 * «+ Item libre» (`TEMP-YYYYMMDD-NNN`), para no inventar una segunda
 * convención. Se arma con getters locales y no con toISOString, que pasa a UTC
 * y en Perú adelanta la fecha cinco horas antes de medianoche.
 */
function prefijoTemp(hoy = new Date()): string {
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  return `TEMP-${y}${m}${d}`
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_ITEM_PEDIDO)) {
      return NextResponse.json(
        { error: 'No tienes permiso para agregar ítems a un pedido' },
        { status: 403 },
      )
    }

    const userId = session.user.id
    const body = (await request.json()) as Body

    if (!body?.pedidoId) {
      return NextResponse.json({ error: 'Falta pedidoId' }, { status: 400 })
    }
    if (!Array.isArray(body.lineas) || body.lineas.length === 0) {
      return NextResponse.json({ error: 'No hay ítems que agregar' }, { status: 400 })
    }
    if (body.lineas.length > MAX_LINEAS) {
      return NextResponse.json(
        { error: `Son ${body.lineas.length} ítems; el máximo por tanda es ${MAX_LINEAS}. Divídelo en dos.` },
        { status: 400 },
      )
    }

    const pedido = await prisma.pedidoEquipo.findUnique({
      where: { id: body.pedidoId },
      select: { id: true },
    })
    if (!pedido) {
      return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 })
    }

    // Validación por línea antes de abrir la transacción, para que un error de
    // la línea 12 no deje creadas las 11 anteriores.
    const errores: string[] = []
    body.lineas.forEach((l, i) => {
      const n = i + 1
      if (!l.descripcion?.trim()) errores.push(`Línea ${n}: falta la descripción`)
      if (!(typeof l.cantidad === 'number' && l.cantidad > 0)) errores.push(`Línea ${n}: cantidad inválida`)
      if (!l.catalogoEquipoId && !l.unidad?.trim()) errores.push(`Línea ${n}: falta la unidad`)
      if (l.crearEnCatalogo && l.catalogoEquipoId) {
        errores.push(`Línea ${n}: no se puede crear en el catálogo un ítem que ya salió del catálogo`)
      }
      if (l.crearEnCatalogo && (!l.crearEnCatalogo.categoriaId || !l.crearEnCatalogo.unidadId)) {
        errores.push(`Línea ${n}: para crear en el catálogo hacen falta categoría y unidad`)
      }
    })
    if (errores.length > 0) {
      return NextResponse.json({ error: errores.join('. ') }, { status: 400 })
    }

    // Los ítems del catálogo se releen de la BD: el cliente manda el id, no los
    // datos. Así un precio o una descripción editados en el navegador no
    // entran al pedido por la puerta de atrás.
    const idsCatalogo = [...new Set(body.lineas.map(l => l.catalogoEquipoId).filter((v): v is string => !!v))]
    const equipos = idsCatalogo.length
      ? await prisma.catalogoEquipo.findMany({
          where: { id: { in: idsCatalogo } },
          select: {
            id: true, codigo: true, descripcion: true, marca: true,
            precioInterno: true, precioLogistica: true,
            unidad: { select: { nombre: true } },
            categoriaEquipo: { select: { nombre: true } },
          },
        })
      : []
    const porId = new Map(equipos.map(e => [e.id, e]))
    const faltantes = idsCatalogo.filter(id => !porId.has(id))
    if (faltantes.length > 0) {
      return NextResponse.json(
        { error: `Hay ${faltantes.length} ítem(s) del catálogo que ya no existen. Vuelve a leer el archivo.` },
        { status: 409 },
      )
    }

    const prefijo = prefijoTemp()
    const now = new Date()

    const resultado = await prisma.$transaction(async tx => {
      const maxOrden = await tx.pedidoEquipoItem.aggregate({
        where: { pedidoId: pedido.id },
        _max: { orden: true },
      })
      let orden = (maxOrden._max.orden ?? -1) + 1

      // El correlativo TEMP se cuenta sobre los ítems de pedido, que es donde
      // estos códigos viven de verdad: en el catálogo no hay ninguno.
      const tempUsados = await tx.pedidoEquipoItem.count({
        where: { codigo: { startsWith: prefijo } },
      })
      let correlativo = tempUsados

      const creados: { id: string; codigo: string; descripcion: string }[] = []
      let sumaPresupuesto = 0
      let altasCatalogo = 0

      for (const linea of body.lineas) {
        const equipo = linea.catalogoEquipoId ? porId.get(linea.catalogoEquipoId)! : null

        let codigo: string
        let descripcion: string
        let unidad: string
        let marca: string | null
        let categoria: string | null
        let catalogoEquipoId: string | null
        let precioUnitario: number | null

        if (equipo) {
          codigo = equipo.codigo
          descripcion = equipo.descripcion
          unidad = equipo.unidad?.nombre ?? 'und'
          marca = equipo.marca || null
          categoria = equipo.categoriaEquipo?.nombre ?? null
          catalogoEquipoId = equipo.id
          // precioLogistica es el precio real de compra; precioInterno es el de
          // presupuesto. Para un pedido manda el real cuando existe.
          precioUnitario = linea.precioUnitario ?? equipo.precioLogistica ?? equipo.precioInterno ?? null
        } else {
          descripcion = linea.descripcion.trim()
          unidad = linea.unidad.trim()
          marca = linea.marca?.trim() || null
          categoria = null
          catalogoEquipoId = null
          precioUnitario = linea.precioUnitario ?? null
          codigo = linea.codigo?.trim() || ''
          if (!codigo) {
            correlativo++
            codigo = `${prefijo}-${String(correlativo).padStart(3, '0')}`
          }

          if (linea.crearEnCatalogo) {
            const yaExiste = await tx.catalogoEquipo.findUnique({
              where: { codigo },
              select: { id: true },
            })
            if (yaExiste) {
              // El código ya está tomado: el ítem entra al pedido igual y se
              // engancha al que existe, en vez de romper toda la tanda.
              catalogoEquipoId = yaExiste.id
            } else {
              const nuevo = await tx.catalogoEquipo.create({
                data: {
                  id: randomUUID(),
                  codigo,
                  descripcion,
                  marca: marca ?? 'SIN-MARCA',
                  categoriaId: linea.crearEnCatalogo.categoriaId,
                  unidadId: linea.crearEnCatalogo.unidadId,
                  precioLista: precioUnitario ?? 0,
                  precioInterno: precioUnitario ?? 0,
                  precioVenta: precioUnitario ?? 0,
                  // 'pendiente' y no 'activo': lo creó campo a la carrera y
                  // todavía le falta revisión de logística.
                  estado: 'pendiente',
                  createdById: userId,
                  updatedAt: now,
                },
                select: { id: true },
              })
              catalogoEquipoId = nuevo.id
              altasCatalogo++
            }
          }
        }

        const cantidad = linea.cantidad
        const costoTotal = precioUnitario !== null ? precioUnitario * cantidad : null
        if (costoTotal) sumaPresupuesto += costoTotal

        const item = await tx.pedidoEquipoItem.create({
          data: {
            id: randomUUID(),
            pedidoId: pedido.id,
            orden: orden++,
            responsableId: userId,
            codigo,
            descripcion,
            unidad,
            marca,
            categoria,
            catalogoEquipoId,
            cantidadPedida: cantidad,
            precioUnitario,
            costoTotal,
            estado: 'pendiente',
            estadoEntrega: 'pendiente',
            tipoItem: 'equipo',
            updatedAt: now,
          },
          select: { id: true, codigo: true, descripcion: true },
        })
        creados.push(item)
      }

      if (sumaPresupuesto > 0) {
        await tx.pedidoEquipo.update({
          where: { id: pedido.id },
          data: {
            presupuestoTotal: { increment: sumaPresupuesto },
            updatedAt: now,
          },
        })
      }

      return { creados, altasCatalogo }
    })

    return NextResponse.json({
      ok: true,
      itemsCreados: resultado.creados.length,
      altasCatalogo: resultado.altasCatalogo,
      items: resultado.creados,
    })
  } catch (error) {
    console.error('[pedido-desde-archivo/confirmar] error:', error)
    return NextResponse.json(
      { error: 'Error al agregar los ítems: ' + String(error) },
      { status: 500 },
    )
  }
}
