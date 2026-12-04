import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { ROLES_PERMITIDOS, ROLES_LECTURA, ROLES_BYPASS } from '@/lib/auth/rolesEvidenciaProyecto'

export const EVIDENCIA_AVANCE_INCLUDE = {
  jornada: {
    select: {
      id: true,
      fechaTrabajo: true,
      estado: true,
      ubicacion: true,
      proyecto: { select: { id: true, codigo: true, nombre: true } },
      supervisor: { select: { id: true, name: true } },
      tareas: {
        select: {
          id: true,
          nombreTareaExtra: true,
          proyectoTarea: { select: { id: true, nombre: true, porcentajeCompletado: true } },
          miembros: {
            select: {
              usuarioId: true,
              horas: true,
              usuario: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  },
  creadoPor: { select: { id: true, name: true, email: true } },
  registros: {
    orderBy: { createdAt: 'asc' },
    include: {
      autor: { select: { id: true, name: true } },
      proyectoTarea: { select: { id: true, nombre: true } },
      registroHorasCampoTarea: {
        select: {
          id: true,
          nombreTareaExtra: true,
          proyectoTarea: { select: { id: true, nombre: true } },
        },
      },
      fotos: { orderBy: { orden: 'asc' } },
    },
  },
} as const satisfies Prisma.EvidenciaAvanceInclude

export type EvidenciaAvanceDetalle = Prisma.EvidenciaAvanceGetPayload<{
  include: typeof EVIDENCIA_AVANCE_INCLUDE
}>

/**
 * Find or create idempotente. Si la evidencia ya existe para la jornada, la
 * retorna. Si no, la crea con el usuario indicado como creadoPor.
 *
 * No mira el estado de la jornada. Lo miraba —solo `iniciado` o `pendiente`—
 * y eso ataba el cuaderno técnico al trámite de asistencia: aprobadas las
 * horas del día, nadie de campo podía ya documentar lo que se hizo. En
 * producción eso dejaba fuera 239 de 253 jornadas. El candado del cuaderno es
 * «Cerrar evidencia», que existe para eso y lo decide quien la abrió.
 */
export async function obtenerOCrearEvidencia(
  jornadaId: string,
  userId: string,
  observaciones?: string | null,
): Promise<EvidenciaAvanceDetalle> {
  const existente = await prisma.evidenciaAvance.findUnique({
    where: { registroHorasCampoId: jornadaId },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
  if (existente) return existente

  const jornada = await prisma.registroHorasCampo.findUnique({
    where: { id: jornadaId },
    select: { id: true },
  })
  if (!jornada) throw new Error('Jornada no encontrada')

  return prisma.evidenciaAvance.create({
    data: {
      registroHorasCampoId: jornadaId,
      creadoPorId: userId,
      observaciones: observaciones ?? null,
    },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
}

export async function obtenerEvidenciaPorId(id: string) {
  return prisma.evidenciaAvance.findUnique({
    where: { id },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
}

export async function obtenerEvidenciaPorJornada(jornadaId: string) {
  return prisma.evidenciaAvance.findUnique({
    where: { registroHorasCampoId: jornadaId },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
}

export async function cerrarEvidencia(id: string, observaciones?: string | null) {
  return prisma.evidenciaAvance.update({
    where: { id },
    data: {
      estado: 'cerrada',
      fechaCierre: new Date(),
      ...(observaciones !== undefined ? { observaciones } : {}),
    },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
}

export async function reabrirEvidencia(id: string) {
  return prisma.evidenciaAvance.update({
    where: { id },
    data: { estado: 'abierta', fechaCierre: null },
    include: EVIDENCIA_AVANCE_INCLUDE,
  })
}

/**
 * Determina si un usuario puede agregar/editar registros dentro de una evidencia.
 * Modelo colaborativo: cualquier rol permitido con jornada activa y evidencia abierta.
 * ROLES_BYPASS (admin/gerente/gestor) bypassan los locks (jornada/evidencia cerrada).
 */
/**
 * Quién puede escribir en una evidencia técnica.
 *
 * El único candado para el personal de campo es que la evidencia siga abierta.
 * El estado de la jornada no entra: aprobar las horas es un trámite de
 * asistencia y no tiene por qué cerrar el registro de lo que se hizo ese día.
 */
export function puedeEscribirEvidencia(
  roles: readonly string[] | undefined,
  evidenciaEstado: string,
): boolean {
  if (!roles || roles.length === 0) return false
  if (!roles.some(r => (ROLES_PERMITIDOS as readonly string[]).includes(r))) return false
  if (roles.some(r => (ROLES_BYPASS as readonly string[]).includes(r))) return true
  return evidenciaEstado === 'abierta'
}

export function puedeLeerEvidencia(roles: readonly string[] | undefined): boolean {
  if (!roles || roles.length === 0) return false
  return roles.some(r => (ROLES_LECTURA as readonly string[]).includes(r))
}
