/**
 * PUT /api/horas-hombre/jornada/[id]/cerrar-admin
 *
 * Cierre administrativo de una jornada abandonada. Solo admin y gerente.
 *
 * Por qué existe aparte de `cerrar`: el cierre normal es del responsable y le
 * pide el informe del día —horas por persona, progreso de tareas, avance—
 * porque es él quien estuvo ahí. Eso deja atascadas dos clases de jornada:
 *
 *   - La que el responsable nunca cerró y ya no va a cerrar. En producción hay
 *     una de mayo con 0 horas y siete meses abierta: escribirle hoy un "avance
 *     del día" sería inventar.
 *   - La que NADIE puede cerrar, ni su propio responsable, porque el cierre
 *     exige al menos una tarea real y la jornada solo tiene la tarea
 *     automática del QR de asistencia. Son cinco en producción.
 *
 * Esta ruta no pide informe y no lo inventa: pide un motivo, lo deja escrito
 * con nombre y fecha de quien cerró, y manda la jornada a 'pendiente' como
 * cualquier otra jornada cerrada. De ahí sale por el camino normal de
 * aprobación o de rechazo; no se salta la revisión, solo el informe que nadie
 * puede escribir.
 *
 * No toca horas ni progreso del cronograma, a diferencia de `cerrar`. Una
 * jornada que nadie reportó no tiene avance que propagar, y sumar progreso
 * inventado al libro mayor de tareas sería mucho peor que dejarla abierta.
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { tieneRol } from '@/lib/auth/roles'

/** Cerrar sin informe es una decisión que alguien firma: solo estos dos roles. */
const ROLES_CIERRE_ADMIN = ['admin', 'gerente'] as const

const MIN_MOTIVO = 10

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
    }
    if (!tieneRol(session, ROLES_CIERRE_ADMIN)) {
      return NextResponse.json(
        { error: 'Solo un administrador o gerente puede cerrar una jornada sin informe' },
        { status: 403 },
      )
    }

    const { id } = await context.params
    const body = (await request.json()) as { motivo?: string }
    const motivo = body?.motivo?.trim() ?? ''

    if (motivo.length < MIN_MOTIVO) {
      return NextResponse.json(
        { error: `Explica por qué se cierra sin informe (mínimo ${MIN_MOTIVO} caracteres)` },
        { status: 400 },
      )
    }

    const jornada = await prisma.registroHorasCampo.findUnique({
      where: { id },
      select: {
        id: true,
        estado: true,
        fechaTrabajo: true,
        avanceDia: true,
        proyecto: { select: { codigo: true } },
        supervisor: { select: { name: true, email: true } },
      },
    })

    if (!jornada) {
      return NextResponse.json({ error: 'Jornada no encontrada' }, { status: 404 })
    }
    if (jornada.estado !== 'iniciado') {
      return NextResponse.json(
        { error: `La jornada ya no está abierta (estado: ${jornada.estado})` },
        { status: 400 },
      )
    }

    const quien = session.user.name || session.user.email || 'un administrador'
    const hoy = new Date()
    const fecha = `${String(hoy.getDate()).padStart(2, '0')}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${hoy.getFullYear()}`

    // El motivo va en avanceDia porque es el campo que la pantalla de detalle y
    // el reporte semanal ya muestran. Con el prefijo delante nadie lo confunde
    // con trabajo reportado, y así no hace falta una columna nueva —ni una
    // migración— para seis filas.
    const nota = `[Cierre administrativo por ${quien} el ${fecha}] ${motivo}`

    await prisma.registroHorasCampo.update({
      where: { id },
      data: {
        estado: 'pendiente',
        fechaCierre: hoy,
        avanceDia: jornada.avanceDia ? `${jornada.avanceDia}\n\n${nota}` : nota,
        motivoRechazo: null,
      },
    })

    const dias = Math.floor((hoy.getTime() - jornada.fechaTrabajo.getTime()) / 86_400_000)
    console.log(
      `🔒 JORNADA CAMPO: cierre administrativo de ${id} (${jornada.proyecto.codigo}, ${dias} días abierta) por ${quien}`,
    )

    return NextResponse.json({
      success: true,
      message: 'Jornada cerrada. Queda pendiente de aprobación como cualquier otra.',
      data: { id, estado: 'pendiente', diasAbierta: dias, nota },
    })
  } catch (error) {
    console.error('❌ JORNADA CAMPO Error en cierre administrativo:', error)
    return NextResponse.json(
      { error: 'Error al cerrar la jornada: ' + (error instanceof Error ? error.message : 'desconocido') },
      { status: 500 },
    )
  }
}
