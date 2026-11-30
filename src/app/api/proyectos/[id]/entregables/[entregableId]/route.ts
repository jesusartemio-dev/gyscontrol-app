/**
 * Editar o quitar una fila del listado de entregables.
 *
 * El código se recompone cuando cambia alguna de sus piezas —tipo, disciplina,
 * correlativo o revisión—, salvo que quien edita escriba uno a mano: si Nexa
 * asignó un código que no sigue la regla, manda el que vino de Nexa.
 */
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { sugerirCodigo, type ProyectoParaCodigo } from '@/lib/documentos/codigoEntregable'

const ESTADOS = ['pendiente', 'enviado', 'aceptado', 'observado']

export async function PUT(req: Request, { params }: { params: Promise<{ id: string; entregableId: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const { id, entregableId } = await params
    const body = await req.json()

    const actual = await prisma.proyectoEntregable.findUnique({ where: { id: entregableId } })
    if (!actual || actual.proyectoId !== id) {
      return NextResponse.json({ error: 'Entregable no encontrado' }, { status: 404 })
    }
    if (body.estadoCliente !== undefined && !ESTADOS.includes(body.estadoCliente)) {
      return NextResponse.json({ error: `Estado no válido. Use: ${ESTADOS.join(', ')}` }, { status: 400 })
    }

    const data: Record<string, unknown> = {}
    for (const campo of ['titulo', 'formato', 'transmittal', 'observaciones', 'estadoCliente', 'origenSeccion'] as const) {
      if (body[campo] !== undefined) data[campo] = body[campo]
    }
    for (const campo of ['fechaProgramada', 'fechaEmision', 'fechaRespuesta'] as const) {
      if (body[campo] !== undefined) data[campo] = body[campo] ? new Date(body[campo]) : null
    }

    const tipo = body.tipo ?? actual.tipo
    const disciplina = body.disciplina ?? actual.disciplina
    const correlativo = body.correlativo ?? actual.correlativo
    const revision = body.revision ?? actual.revision
    if (body.tipo !== undefined) data.tipo = tipo
    if (body.disciplina !== undefined) data.disciplina = disciplina
    if (body.correlativo !== undefined) data.correlativo = correlativo
    if (body.revision !== undefined) data.revision = revision

    if (body.codigo !== undefined) {
      // Escrito a mano: se respeta tal cual.
      data.codigo = body.codigo || null
    } else if (body.tipo !== undefined || body.disciplina !== undefined
      || body.correlativo !== undefined || body.revision !== undefined) {
      const proyecto = await prisma.proyecto.findUnique({
        where: { id },
        select: { codigo: true, codigoPEP: true, etapa: true, areaSeccion: true, cliente: { select: { nombre: true } } },
      })
      if (proyecto) {
        const { codigo } = sugerirCodigo({
          proyecto: proyecto as ProyectoParaCodigo, tipo, disciplina, correlativo, revision,
        })
        if (codigo) data.codigo = codigo
      }
    }

    const actualizado = await prisma.proyectoEntregable.update({ where: { id: entregableId }, data })
    return NextResponse.json(actualizado)
  } catch (error) {
    console.error('Error al actualizar entregable:', error)
    return NextResponse.json({ error: 'Error al actualizar entregable' }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; entregableId: string }> }) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })

    const { id, entregableId } = await params
    const actual = await prisma.proyectoEntregable.findUnique({
      where: { id: entregableId },
      select: { proyectoId: true, fechaEmision: true, codigo: true },
    })
    if (!actual || actual.proyectoId !== id) {
      return NextResponse.json({ error: 'Entregable no encontrado' }, { status: 404 })
    }
    // Un documento ya emitido al cliente existe fuera de la app: borrar la fila
    // no lo borra de allá, solo deja el listado mintiendo.
    if (actual.fechaEmision) {
      return NextResponse.json(
        { error: `${actual.codigo ?? 'El entregable'} ya fue emitido al cliente. Márcalo como observado o corrige la fecha, pero no lo borres del listado.` },
        { status: 409 },
      )
    }

    await prisma.proyectoEntregable.delete({ where: { id: entregableId } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Error al eliminar entregable:', error)
    return NextResponse.json({ error: 'Error al eliminar entregable' }, { status: 500 })
  }
}
