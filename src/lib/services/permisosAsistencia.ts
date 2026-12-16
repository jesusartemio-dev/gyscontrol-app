import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'

/**
 * Quién puede operar una asistencia de campo: enseñar el QR, cambiarle el
 * horario, transferirla o cerrarla.
 *
 * No basta con ser el dueño. Una asistencia se puede abrir desde la oficina y
 * asignarle otro responsable, que es el que de verdad está en obra con la
 * cuadrilla. Mientras solo contó el dueño, al responsable no le aparecía por
 * ningún lado: creía que no existía, abría una segunda asistencia en paralelo
 * y la gente del día quedaba repartida entre las dos.
 *
 * Cuenta como responsable el de la jornada principal y el de cualquiera de los
 * otros proyectos del día, porque todos están trabajando bajo ese mismo QR.
 */
export async function puedeOperarAsistencia(
  jornadaAsistenciaId: string,
  userId: string,
): Promise<boolean> {
  const j = await prisma.jornadaAsistencia.findUnique({
    where: { id: jornadaAsistenciaId },
    select: {
      supervisorId: true,
      registroHorasCampo: { select: { supervisorId: true } },
      jornadas: { select: { supervisorId: true } },
    },
  })
  if (!j) return false
  if (j.supervisorId === userId) return true
  if (j.registroHorasCampo?.supervisorId === userId) return true
  return j.jornadas.some((x) => x.supervisorId === userId)
}

/**
 * Condición equivalente para usar dentro de un `where` de Prisma, cuando hay
 * que listar las asistencias de alguien en vez de comprobar una sola.
 */
export function esMiAsistencia(userId: string): Prisma.JornadaAsistenciaWhereInput {
  return {
    OR: [
      { supervisorId: userId },
      { registroHorasCampo: { supervisorId: userId } },
      { jornadas: { some: { supervisorId: userId } } },
    ],
  }
}
