'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { CalendarDays, Users, MapPin, Plus, Loader2 } from 'lucide-react'

interface AsistenciaSinJornada {
  id: string
  fecha: string
  activa: boolean
  proyecto: { id: string; codigo: string; nombre: string } | null
  supervisor: { id: string; name: string | null } | null
  ubicacion: { id: string; nombre: string } | null
  marcajes: number
}

/**
 * Asistencias del rango que se quedaron sin jornada de trabajo.
 *
 * Cierra la cadena asistencia → jornada → evidencia. Las listas de evidencias ya
 * avisan cuando hay jornada y falta la evidencia; si la jornada tampoco existe,
 * desaparecían las dos filas y la asistencia quedaba huérfana en silencio: la
 * gente marcó y ese día no contaba en ningún lado.
 *
 * Crear la jornada desde aquí también regenera sus dos evidencias, así que las
 * filas de "falta la evidencia" aparecen solas a continuación.
 */
export function AsistenciasSinJornada({
  fechaDesde,
  fechaHasta,
  proyectoId,
  onCreada,
}: {
  fechaDesde?: string
  fechaHasta?: string
  proyectoId?: string
  onCreada?: () => void
}) {
  const queryClient = useQueryClient()

  const params = new URLSearchParams()
  if (fechaDesde) params.set('fechaDesde', fechaDesde)
  if (fechaHasta) params.set('fechaHasta', fechaHasta)
  if (proyectoId) params.set('proyectoId', proyectoId)
  const qs = params.toString()

  const { data } = useQuery<AsistenciaSinJornada[]>({
    queryKey: ['asistencias-sin-jornada', qs],
    queryFn: async () => {
      const res = await fetch(`/api/asistencia/sin-jornada${qs ? `?${qs}` : ''}`, {
        credentials: 'include',
      })
      if (!res.ok) throw new Error('Error al cargar asistencias sin jornada')
      return res.json()
    },
    staleTime: 30 * 1000,
  })

  const crearJornada = useMutation({
    mutationFn: async (a: AsistenciaSinJornada) => {
      const res = await fetch(`/api/asistencia/jornada/${a.id}/proyectos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ proyectoId: a.proyecto!.id }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.message ?? 'No se pudo crear la jornada')
      return json
    },
    onSuccess: () => {
      toast.success('Jornada creada con sus dos evidencias')
      queryClient.invalidateQueries({ queryKey: ['asistencias-sin-jornada'] })
      onCreada?.()
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Error al crear la jornada'),
  })

  const filas = (data ?? []).filter((a) => a.proyecto)
  if (filas.length === 0) return null

  return (
    <div className="space-y-2">
      {filas.map((a) => (
        <div
          key={a.id}
          className="flex items-center gap-3 rounded-lg border border-dashed border-red-300 bg-red-50/60 px-4 py-3"
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-red-600" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-red-900">
              Hubo asistencia, pero no se creó la jornada
              <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                {a.proyecto!.codigo}
              </span>
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
              <span>
                {new Date(a.fecha).toLocaleDateString('es-PE', {
                  weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC',
                })}
              </span>
              {a.ubicacion && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {a.ubicacion.nombre}
                </span>
              )}
              {a.supervisor?.name && (
                <span className="flex items-center gap-1">
                  <Users className="h-3 w-3" /> {a.supervisor.name}
                </span>
              )}
              <span>{a.marcajes} {a.marcajes === 1 ? 'marcaje' : 'marcajes'}</span>
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="h-8 shrink-0 border-red-400 bg-white text-xs text-red-800 hover:bg-red-100"
            disabled={crearJornada.isPending}
            onClick={() => crearJornada.mutate(a)}
          >
            {crearJornada.isPending ? (
              <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="mr-1 h-3.5 w-3.5" />
            )}
            Crear jornada
          </Button>
        </div>
      ))}
    </div>
  )
}
