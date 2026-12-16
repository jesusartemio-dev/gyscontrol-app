import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

// Devuelve todas las jornadas de campo activas en las últimas 36h.
// Cualquier trabajador autenticado puede consultarlo para saber si hay
// una jornada abierta en su zona antes de ir a marcar.
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ message: 'No autorizado' }, { status: 401 })

  const hace36h = new Date(Date.now() - 36 * 60 * 60 * 1000)

  const jornadas = await prisma.jornadaAsistencia.findMany({
    where: { iniciadaEn: { gte: hace36h }, activa: true },
    orderBy: { iniciadaEn: 'desc' },
    select: {
      id: true,
      fecha: true,
      iniciadaEn: true,
      horaIngresoOverride: true,
      horaSalidaOverride: true,
      // lat/lon/radio para que el celular sepa si mostrar el botón de marcar sin
      // QR: solo aparece estando dentro de la zona. El servidor lo revalida.
      ubicacion: {
        select: {
          id: true, nombre: true, horaIngreso: true, horaSalida: true,
          latitud: true, longitud: true, radioMetros: true,
        },
      },
      proyecto: { select: { codigo: true, nombre: true } },
      // Quien abrió la asistencia y es dueño del QR. No siempre es quien está
      // en obra: se puede abrir desde la oficina y asignarle otro responsable.
      supervisor: { select: { id: true, name: true } },
      // El responsable de la jornada de trabajo: ese sí está en obra, y es a
      // quien hay que pedirle el QR. Mostrar al creador hizo que un supervisor
      // viera su asistencia a nombre de otro, la tomara por una prueba y
      // abriera una segunda en paralelo.
      registroHorasCampo: { select: { supervisor: { select: { id: true, name: true } } } },
      // Todos los proyectos del día bajo esta asistencia, no solo aquel con el
      // que se abrió: quien va a marcar tiene que ver que la cuadrilla toca dos.
      jornadas: {
        select: { proyecto: { select: { codigo: true, nombre: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
  })

  return NextResponse.json(
    jornadas.map(({ jornadas: delDia, registroHorasCampo, ...j }) => ({
      ...j,
      // El responsable manda; el creador solo aparece si es otra persona.
      responsable: registroHorasCampo?.supervisor ?? j.supervisor,
      creador: j.supervisor,
      proyectos: [
        ...new Map(
          delDia
            .map((d) => d.proyecto)
            .filter((p): p is { codigo: string; nombre: string } => !!p)
            .map((p) => [p.codigo, p]),
        ).values(),
      ],
    })),
  )
}
