/**
 * API para cerrar una jornada de campo
 * PUT /api/horas-hombre/jornada/[id]/cerrar
 *
 * Cambia el estado de 'iniciado' a 'pendiente' y registra
 * el avance del día, bloqueos y plan siguiente
 */

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { ProgresoService } from '@/lib/services/progresoService'
import { registrarAvanceTarea } from '@/lib/services/avanceTarea'
import { horasYaCargadasEnElDia, horasPorDiaVigente } from '@/lib/services/jornadaCampo'

interface Bloqueo {
  tipoBloqueoId?: string
  tipoBloqueoNombre?: string
  descripcion: string
  impacto?: string
  accion?: string
}

interface ProgresoTarea {
  proyectoTareaId: string
  porcentaje: number
}

interface HorasMiembro {
  miembroId: string
  horas: number
}

interface CerrarJornadaPayload {
  avanceDia: string
  bloqueos?: Bloqueo[]
  planSiguiente?: string
  progresoTareas?: ProgresoTarea[]
  horasMiembros?: HorasMiembro[]
  /** El supervisor ya vio el aviso de sobre-horas y confirma que trabajaron eso. */
  confirmarSobreHoras?: boolean
}

interface RouteContext {
  params: Promise<{ id: string }>
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    // Verificar autenticación
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'No autorizado - debe iniciar sesión' },
        { status: 401 }
      )
    }

    const { id: jornadaId } = await context.params
    const body: CerrarJornadaPayload = await request.json()

    const { avanceDia, bloqueos, planSiguiente, progresoTareas, horasMiembros, confirmarSobreHoras } = body

    // Verificar que la jornada existe
    let jornada = await prisma.registroHorasCampo.findUnique({
      where: { id: jornadaId },
      include: {
        proyecto: { select: { id: true, codigo: true, nombre: true } },
        tareas: {
          include: {
            miembros: true
          }
        }
      }
    })

    if (!jornada) {
      return NextResponse.json(
        { error: 'Jornada no encontrada' },
        { status: 404 }
      )
    }

    // Verificar que el usuario es el supervisor de la jornada
    if (jornada.supervisorId !== session.user.id) {
      return NextResponse.json(
        { error: 'No tienes permiso para cerrar esta jornada' },
        { status: 403 }
      )
    }

    // Verificar estado
    if (jornada.estado !== 'iniciado') {
      return NextResponse.json(
        { error: 'Solo se pueden cerrar jornadas en estado "iniciado"' },
        { status: 400 }
      )
    }

    // Validar que tiene al menos una tarea real (la placeholder de asistencia,
    // esAutoAsistencia=true, no cuenta como trabajo reportado)
    const tareasRealesIniciales = jornada.tareas.filter(t => !t.esAutoAsistencia)
    if (tareasRealesIniciales.length === 0) {
      return NextResponse.json(
        { error: 'No se puede cerrar una jornada sin tareas registradas' },
        { status: 400 }
      )
    }

    // Validar que las tareas reales tienen miembros
    const tareasSinMiembros = tareasRealesIniciales.filter(t => t.miembros.length === 0)
    if (tareasSinMiembros.length > 0) {
      return NextResponse.json(
        { error: 'Todas las tareas deben tener al menos un miembro asignado' },
        { status: 400 }
      )
    }

    // Validar avance del día
    if (!avanceDia || avanceDia.trim().length === 0) {
      return NextResponse.json(
        { error: 'El avance del día es requerido para cerrar la jornada' },
        { status: 400 }
      )
    }

    // Validar bloqueos si se proporcionan
    if (bloqueos && bloqueos.length > 0) {
      for (const bloqueo of bloqueos) {
        if (!bloqueo.descripcion || bloqueo.descripcion.trim().length === 0) {
          return NextResponse.json(
            { error: 'Cada bloqueo debe tener una descripción' },
            { status: 400 }
          )
        }
      }
    }

    // Las horas del día se REPARTEN entre las tareas y entre los proyectos, no se
    // suman. Sin este aviso cada tarea y cada jornada carga el día completo: hay
    // 297 persona-día por encima de la jornada en el histórico (19 h es el patrón
    // típico: dos tareas a 9.5 h), y el 26-nov-2026 tres personas con 21.5 h entre
    // CJM50 y CJM51. Se avisa antes de escribir nada y el supervisor puede confirmar.
    if (!confirmarSobreHoras) {
      const horasPorMiembro = new Map(
        (horasMiembros ?? []).map(h => [h.miembroId, h.horas]),
      )
      const horasEnEstaJornada = new Map<string, number>()
      for (const t of jornada.tareas) {
        for (const m of t.miembros) {
          const horas = horasPorMiembro.get(m.id) ?? m.horas
          horasEnEstaJornada.set(m.usuarioId, (horasEnEstaJornada.get(m.usuarioId) ?? 0) + horas)
        }
      }

      const yaCargadas = await horasYaCargadasEnElDia(
        jornada.fechaTrabajo,
        [...horasEnEstaJornada.keys()],
        jornadaId,
      )
      const horasDia = await horasPorDiaVigente()
      const excedidos = [...horasEnEstaJornada.entries()]
        .map(([usuarioId, estaJornada]) => ({
          usuarioId,
          estaJornada,
          previas: yaCargadas.get(usuarioId) ?? 0,
        }))
        .filter(x => x.previas + x.estaJornada > horasDia)

      if (excedidos.length > 0) {
        const nombres = await prisma.user.findMany({
          where: { id: { in: excedidos.map(e => e.usuarioId) } },
          select: { id: true, name: true },
        })
        return NextResponse.json(
          {
            error: 'Hay personas que superan las horas del día',
            detalle: 'Estas personas superan la jornada laboral ese día. Reparte las horas del día entre las tareas y los proyectos en vez de cargar el día completo en cada una, o confirma si de verdad trabajaron más.',
            horasPorDia: horasDia,
            personas: excedidos.map(e => ({
              usuarioId: e.usuarioId,
              nombre: nombres.find(n => n.id === e.usuarioId)?.name ?? 'Sin nombre',
              horasPrevias: e.previas,
              horasNuevas: e.estaJornada,
              total: Math.round((e.previas + e.estaJornada) * 10) / 10,
            })),
            requiereConfirmacion: true,
          },
          { status: 409 },
        )
      }
    }

    // Actualizar horas de miembros (enviadas desde el modal de cierre)
    if (horasMiembros && horasMiembros.length > 0) {
      for (const { miembroId, horas } of horasMiembros) {
        if (horas > 0 && horas <= 24) {
          await prisma.registroHorasCampoMiembro.update({
            where: { id: miembroId },
            data: { horas }
          })
        }
      }

      // Re-fetch jornada con horas actualizadas para cálculos correctos
      jornada = await prisma.registroHorasCampo.findUnique({
        where: { id: jornadaId },
        include: {
          proyecto: { select: { id: true, codigo: true, nombre: true } },
          tareas: {
            include: {
              miembros: true
            }
          }
        }
      }) as typeof jornada
    }

    // Calcular estadísticas. cantidadMiembros/totalHoras sobre TODAS las tareas
    // (incluida la placeholder de asistencia); cantidadTareas la excluye.
    const cantidadTareas = jornada.tareas.filter(t => !t.esAutoAsistencia).length
    const cantidadMiembros = new Set(
      jornada.tareas.flatMap(t => t.miembros.map(m => m.usuarioId))
    ).size
    const totalHoras = jornada.tareas.reduce(
      (sum, t) => sum + t.miembros.reduce((s, m) => s + m.horas, 0),
      0
    )

    // Filtrar bloqueos válidos
    const bloqueosValidos = bloqueos?.filter(b => b.descripcion?.trim()) || []

    // Actualizar la jornada
    await prisma.registroHorasCampo.update({
      where: { id: jornadaId },
      data: {
        estado: 'pendiente',
        avanceDia: avanceDia.trim(),
        bloqueos: bloqueosValidos.length > 0 ? bloqueosValidos : undefined,
        planSiguiente: planSiguiente?.trim() || null,
        fechaCierre: new Date(),
        // Limpiar motivo de rechazo previo: si esta jornada fue devuelta y ahora
        // se reenvía, no debe arrastrar la nota de rechazo anterior.
        motivoRechazo: null
      }
    })

    // Ojo: aquí NO se cierra la sesión de asistencia (el QR). Esta jornada se
    // cierra cuando el supervisor termina de llenar avances, que puede ser 2 o
    // 3 días después del trabajo — demasiado tarde para el QR. De eso se
    // encarga el cron cerrar-asistencia la misma noche.

    // Calcular horas por tarea del cronograma
    const horasPorTarea: Record<string, number> = {}
    for (const tarea of jornada.tareas) {
      if (tarea.proyectoTareaId) {
        const horasTarea = tarea.miembros.reduce((sum, m) => sum + m.horas, 0)
        horasPorTarea[tarea.proyectoTareaId] = (horasPorTarea[tarea.proyectoTareaId] || 0) + horasTarea
      }
    }

    // Construir mapa de progreso: progresoTareas enviado por el supervisor
    const progresoMap = new Map<string, number>()
    if (progresoTareas && progresoTareas.length > 0) {
      for (const { proyectoTareaId, porcentaje } of progresoTareas) {
        if (proyectoTareaId && porcentaje >= 0 && porcentaje <= 100) {
          progresoMap.set(proyectoTareaId, Math.round(porcentaje))
        }
      }
    }

    // Guardar porcentajeFinal en RegistroHorasCampoTarea para todos los que tengan progreso
    for (const [proyectoTareaId, porcentaje] of progresoMap.entries()) {
      await prisma.registroHorasCampoTarea.updateMany({
        where: { registroCampoId: jornadaId, proyectoTareaId },
        data: { porcentajeFinal: porcentaje }
      })
    }

    // Actualizar ProyectoTarea: progreso + horas al cerrar.
    // El avance se fecha con la fechaTrabajo de la jornada, NO con hoy: más de la mitad de
    // las jornadas se cierran con días de retraso y el avance pertenece al día trabajado.
    // Las APIs de listado ya solo devuelven tareas de ejecucion, así que siempre es ejecucion.
    const tareasConProgreso = new Set<string>()
    for (const [proyectoTareaId, porcentaje] of progresoMap.entries()) {
      // El % pasa por el libro mayor (registrarAvanceTarea deja el caché coherente); aquí
      // solo se suman las horas. Fallo aislado: no corta el loop ni el cierre.
      try {
        await registrarAvanceTarea(prisma, {
          proyectoTareaId,
          porcentaje,
          fechaEfecto: jornada.fechaTrabajo,
          origen: 'campo',
          usuarioId: session.user.id,
        })
        tareasConProgreso.add(proyectoTareaId)
      } catch (e) {
        console.error(`[cerrar-jornada] registrar avance tarea ${proyectoTareaId}:`, e)
      }

      const horasIncremento = horasPorTarea[proyectoTareaId] || 0
      if (horasIncremento > 0) {
        await prisma.proyectoTarea.update({
          where: { id: proyectoTareaId },
          data: { horasReales: { increment: horasIncremento }, updatedAt: new Date() },
        })
      }
    }

    // Incrementar horas para tareas sin progreso enviado (solo horas, sin tocar porcentaje)
    for (const [proyectoTareaId, horas] of Object.entries(horasPorTarea)) {
      if (!tareasConProgreso.has(proyectoTareaId) && horas > 0) {
        await prisma.proyectoTarea.update({
          where: { id: proyectoTareaId },
          data: { horasReales: { increment: horas }, updatedAt: new Date() }
        })
      }
    }

    // Propagar progreso hacia arriba: Actividad → EDT → Fase → Proyecto
    // Recolectar todas las tareas afectadas (con progreso o con horas) para obtener sus actividadId
    const todasTareasAfectadas = [
      ...Array.from(tareasConProgreso),
      ...Object.keys(horasPorTarea).filter(id => !tareasConProgreso.has(id))
    ]
    if (todasTareasAfectadas.length > 0) {
      const tareasConActividad = await prisma.proyectoTarea.findMany({
        where: { id: { in: todasTareasAfectadas } },
        select: { proyectoActividadId: true }
      })
      const actividadesUnicas = [...new Set(
        tareasConActividad.map(t => t.proyectoActividadId).filter(Boolean) as string[]
      )]
      for (const actividadId of actividadesUnicas) {
        try {
          await ProgresoService.actualizarProgresoActividad(actividadId)
        } catch (err) {
          console.error(`⚠️ Error propagando progreso para actividad ${actividadId}:`, err)
        }
      }
    }

    // Obtener la jornada actualizada con relaciones
    const jornadaCerrada = await prisma.registroHorasCampo.findUnique({
      where: { id: jornadaId },
      include: {
        proyecto: { select: { id: true, codigo: true, nombre: true } },
        proyectoEdt: { select: { id: true, nombre: true, edt: { select: { id: true, nombre: true } } } },
        supervisor: { select: { id: true, name: true, email: true } },
        tareas: {
          include: {
            proyectoTarea: {
              select: {
                id: true,
                nombre: true,
                proyectoActividad: { select: { id: true, nombre: true } }
              }
            },
            miembros: {
              include: {
                usuario: { select: { id: true, name: true, email: true } }
              }
            }
          }
        }
      }
    })

    console.log(`✅ JORNADA CAMPO: Cerrada jornada ${jornadaId} - ${cantidadTareas} tareas, ${cantidadMiembros} personas, ${totalHoras}h total`)

    // TODO: Notificar a gestores que hay una jornada pendiente de aprobación

    return NextResponse.json({
      success: true,
      message: `Jornada cerrada y enviada a aprobación (${cantidadTareas} tareas, ${cantidadMiembros} personas, ${totalHoras}h)`,
      data: {
        id: jornadaCerrada?.id,
        proyecto: jornadaCerrada?.proyecto,
        edt: jornadaCerrada?.proyectoEdt,
        fechaTrabajo: jornadaCerrada?.fechaTrabajo,
        estado: jornadaCerrada?.estado,
        objetivosDia: jornadaCerrada?.objetivosDia,
        avanceDia: jornadaCerrada?.avanceDia,
        bloqueos: jornadaCerrada?.bloqueos,
        planSiguiente: jornadaCerrada?.planSiguiente,
        fechaCierre: jornadaCerrada?.fechaCierre,
        cantidadTareas,
        cantidadMiembros,
        totalHoras
      }
    })

  } catch (error) {
    console.error('❌ JORNADA CAMPO Error al cerrar:', error)
    return NextResponse.json(
      {
        error: 'Error cerrando jornada de campo',
        details: error instanceof Error ? error.message : 'Error desconocido'
      },
      { status: 500 }
    )
  }
}
