import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

type Tx = Omit<typeof prisma, '$transaction' | '$connect' | '$disconnect' | '$on' | '$extends'>

/**
 * Punto ÚNICO de creación de una jornada de campo.
 *
 * Toda jornada nace con sus dos evidencias (seguridad y avance). Antes solo las
 * creaba la ruta de asistencia; las otras dos puertas —iniciar jornada de campo y
 * registrar horas en diferido— no, y esos días aparecían como "sin evidencia" sin
 * motivo aparente: 117 de 263 jornadas en producción.
 */
export async function crearJornadaDeCampo(
  tx: Tx,
  data: Prisma.RegistroHorasCampoUncheckedCreateInput,
  creadoPorId: string,
) {
  const jornada = await tx.registroHorasCampo.create({ data })

  await tx.evidenciaSeguridad.create({
    data: { registroHorasCampoId: jornada.id, creadoPorId, estado: 'abierta' },
  })
  await tx.evidenciaAvance.create({
    data: { registroHorasCampoId: jornada.id, creadoPorId },
  })

  return jornada
}

/**
 * Horas que cada persona ya tiene cargadas ese día en OTRAS jornadas de campo.
 *
 * Una asistencia puede cubrir varios proyectos del mismo día, y las horas se
 * reparten entre ellos — no se suman. Sin este control, el 26-nov-2026 tres
 * personas terminaron con 21.5 h en un día: la jornada del segundo proyecto les
 * cargó la jornada completa encima de la que ya tenían en el primero.
 */
export async function horasYaCargadasEnElDia(
  fechaTrabajo: Date,
  usuarioIds: string[],
  excluirJornadaId?: string,
): Promise<Map<string, number>> {
  if (usuarioIds.length === 0) return new Map()

  const inicio = new Date(Date.UTC(
    fechaTrabajo.getUTCFullYear(), fechaTrabajo.getUTCMonth(), fechaTrabajo.getUTCDate(), 0, 0, 0,
  ))
  const fin = new Date(Date.UTC(
    fechaTrabajo.getUTCFullYear(), fechaTrabajo.getUTCMonth(), fechaTrabajo.getUTCDate(), 23, 59, 59, 999,
  ))

  const miembros = await prisma.registroHorasCampoMiembro.findMany({
    where: {
      usuarioId: { in: usuarioIds },
      registroCampoTarea: {
        registroCampo: {
          fechaTrabajo: { gte: inicio, lte: fin },
          ...(excluirJornadaId ? { id: { not: excluirJornadaId } } : {}),
        },
      },
    },
    select: { usuarioId: true, horas: true },
  })

  const porPersona = new Map<string, number>()
  for (const m of miembros) {
    porPersona.set(m.usuarioId, Math.round(((porPersona.get(m.usuarioId) ?? 0) + m.horas) * 10) / 10)
  }
  return porPersona
}

/** Horas de la jornada laboral según el calendario activo (9.5 h en el setup actual). */
export async function horasPorDiaVigente(): Promise<number> {
  const calendario = await prisma.calendarioLaboral.findFirst({
    where: { activo: true },
    select: { horasPorDia: true },
  })
  return calendario?.horasPorDia ?? 9.5
}
