'use client'

import { tieneRol } from '@/lib/auth/roles'
import { Suspense, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  Gauge,
  HardHat,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  Lock,
  LockOpen,
  MoreVertical,
  Plus,
  Trash2,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { useSession } from 'next-auth/react'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RangosRapidosFecha } from '@/components/common/RangosRapidosFecha'
import { SelectorJornada, type JornadaActiva } from '@/components/proyectos/evidencias/SelectorJornada'
import { TIPO_REGISTRO_AVANCE_LABELS, type TipoRegistroAvance } from '@/lib/validators/registroAvance'
import { ROLES_PERMITIDOS } from '@/lib/auth/rolesEvidenciaProyecto'
import { cn } from '@/lib/utils'
import { AsistenciasSinJornada } from '@/components/evidencias/AsistenciasSinJornada'

interface JornadaResumen {
  id: string
  fechaTrabajo: string
  estado: string
  ubicacion: string | null
  proyecto: { id: string; codigo: string; nombre: string }
  supervisor: { id: string; name: string | null }
}

interface EvidenciaEmbebida {
  id: string
  estado: 'abierta' | 'cerrada'
  observaciones: string | null
  fechaCierre: string | null
  createdAt: string
  updatedAt: string
  creadoPor: { id: string; name: string | null }
  registrosCount: number
  fotosCount: number
  tipoCount: Partial<Record<TipoRegistroAvance, number>>
  /** Lo que se documentó ese día (hasta 3), para distinguir las fichas sin desplegarlas. */
  descripciones: string[]
}

// Una entrada por jornada del rango: con evidencia (igual que antes) o sin
// ella todavía ("posible evidencia" — jornada real sin evidencia creada).
interface JornadaConEvidencia {
  jornada: JornadaResumen
  evidencia: EvidenciaEmbebida | null
}

interface ProyectoOpt {
  id: string
  codigo: string
  nombre: string
}

interface RegistroListaItem {
  id: string
  tipo: TipoRegistroAvance
  descripcion: string
  disciplina: string | null
  porcentajeAvance: number | null
  fotos: Array<{ id: string; nombreArchivo: string }>
}

const TIPO_COLOR: Record<TipoRegistroAvance, string> = {
  avance_general: 'bg-blue-100 text-blue-700 border-blue-200',
  montaje_instalacion: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  conexionado_electrico: 'bg-amber-100 text-amber-700 border-amber-200',
  instrumentacion: 'bg-violet-100 text-violet-700 border-violet-200',
  pruebas_comisionamiento: 'bg-teal-100 text-teal-700 border-teal-200',
  inspeccion_calidad: 'bg-rose-100 text-rose-700 border-rose-200',
}

const TIPO_BORDER: Record<TipoRegistroAvance, string> = {
  avance_general: 'border-l-blue-500',
  montaje_instalacion: 'border-l-emerald-500',
  conexionado_electrico: 'border-l-amber-500',
  instrumentacion: 'border-l-violet-500',
  pruebas_comisionamiento: 'border-l-teal-500',
  inspeccion_calidad: 'border-l-rose-500',
}

function RegistrosEvidencia({
  jornada,
}: {
  evidenciaId: string
  jornada: JornadaResumen
}) {
  const { data, isLoading } = useQuery<RegistroListaItem[]>({
    queryKey: ['proyectos', 'registros-ev', jornada.id],
    queryFn: async () => {
      const sp = new URLSearchParams({
        proyectoId: jornada.proyecto.id,
        fechaDesde: jornada.fechaTrabajo.slice(0, 10),
        fechaHasta: jornada.fechaTrabajo.slice(0, 10),
      })
      const res = await fetch(`/api/proyectos/registros-evidencia?${sp}`, { credentials: 'include' })
      if (!res.ok) throw new Error('Error')
      return res.json()
    },
    staleTime: 60 * 1000,
  })

  if (isLoading) return (
    <div className="border-t border-gray-100 px-4 py-3 flex items-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando registros…
    </div>
  )
  if (!data?.length) return (
    <div className="border-t border-gray-100 px-4 py-3 text-xs text-muted-foreground">
      Sin registros en esta evidencia.
    </div>
  )

  return (
    <div className="divide-y divide-gray-100 border-t border-gray-200">
      {data.map((r) => (
        <div
          key={r.id}
          className={cn(
            'flex items-center gap-3 px-4 py-2.5 bg-white border-l-4',
            TIPO_BORDER[r.tipo],
          )}
        >
          <div className="h-10 w-10 shrink-0 rounded bg-muted overflow-hidden flex items-center justify-center">
            {r.fotos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={`/api/proyectos/registros-evidencia/fotos/${r.fotos[0].id}/contenido`}
                alt={r.fotos[0].nombreArchivo}
                className="h-full w-full object-cover"
                loading="lazy"
                onError={(e) => { e.currentTarget.style.display = 'none' }}
              />
            ) : (
              <ImageIcon className="h-4 w-4 text-muted-foreground" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className={cn('text-[9px] px-1.5 py-0.5 rounded border font-medium shrink-0', TIPO_COLOR[r.tipo])}>
                {TIPO_REGISTRO_AVANCE_LABELS[r.tipo]}
              </span>
              <span className="text-xs text-gray-700 truncate">{r.descripcion}</span>
            </div>
            {(r.disciplina || r.porcentajeAvance != null) && (
              <p className="text-[10px] text-muted-foreground mt-0.5 flex items-center gap-2">
                {r.disciplina && <span>{r.disciplina}</span>}
                {r.porcentajeAvance != null && (
                  <span className="flex items-center gap-0.5"><Gauge className="h-3 w-3" /> {r.porcentajeAvance}%</span>
                )}
              </p>
            )}
          </div>
          {r.fotos.length > 0 && (
            <span className="flex items-center gap-0.5 text-[10px] text-muted-foreground shrink-0">
              <ImageIcon className="h-3 w-3" /> {r.fotos.length}
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

const formatFecha = (s: string) =>
  new Date(s).toLocaleDateString('es-PE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  })

function hoyISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function hace1MesISO() {
  const d = new Date()
  d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function EvidenciasAvanceListaPage() {
  return (
    <Suspense fallback={<div className="container mx-auto p-4 sm:p-6"><Skeleton className="h-40 w-full rounded-lg" /></div>}>
      <EvidenciasAvanceListaContenido />
    </Suspense>
  )
}

function EvidenciasAvanceListaContenido() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const { data: session } = useSession()
  const esAdmin = tieneRol(session, ['admin'])
  const isBypass = tieneRol(session, ['admin', 'gerente', 'gestor'])
  // `seguridad` entra en solo lectura: consulta el avance técnico para
  // contrastarlo con sus evidencias SSOMA, pero no abre ni captura evidencia.
  const puedeCapturar = tieneRol(session, ROLES_PERMITIDOS)

  // Deep-link params soportados: proyectoId, fechaDesde, fechaHasta, estado
  const proyectoIdParam = searchParams.get('proyectoId') ?? ''
  const fechaDesdeParam = searchParams.get('fechaDesde') ?? ''
  const fechaHastaParam = searchParams.get('fechaHasta') ?? ''
  const estadoParam = searchParams.get('estado')

  const [filtroProyecto, setFiltroProyecto] = useState(proyectoIdParam)
  const [filtroFechaDesde, setFiltroFechaDesde] = useState(fechaDesdeParam || hace1MesISO())
  const [filtroFechaHasta, setFiltroFechaHasta] = useState(fechaHastaParam || hoyISO())

  // Las dos fechas juntas: React las agrupa en un solo render, así el atajo no
  // deja la URL ni la consulta con el rango a medio cambiar.
  const fijarRango = (d: string, h: string) => {
    setFiltroFechaDesde(d)
    setFiltroFechaHasta(h)
  }
  const [filtroEstado, setFiltroEstado] = useState<'todos' | 'abierta' | 'cerrada'>(
    estadoParam === 'abierta' || estadoParam === 'cerrada' ? estadoParam : 'todos',
  )

  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set())
  const toggleExpand = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const [dialogAbrir, setDialogAbrir] = useState(false)
  const [jornadaSel, setJornadaSel] = useState<JornadaActiva | null>(null)
  const [confirmEliminar, setConfirmEliminar] = useState<string | null>(null)
  const [confirmCerrar, setConfirmCerrar] = useState<string | null>(null)

  /**
   * Abre una confirmación desde el menú de acciones, un tick después.
   * El menú y el diálogo bloquean el fondo con `pointer-events: none` en <body>;
   * abiertos a la vez, el que se cierra primero restaura el valor equivocado y el
   * bloqueo se queda puesto. Esperar a que el menú se desmonte lo evita.
   */
  const abrirConfirmacion = (set: (v: string | null) => void, id: string) => {
    setTimeout(() => set(id), 0)
  }

  /**
   * Red de seguridad: si aun así quedara el bloqueo puesto sin ningún diálogo
   * abierto, se quita. Sin esto la única salida es recargar la página.
   */
  useEffect(() => {
    if (confirmCerrar === null && confirmEliminar === null && !dialogAbrir) {
      const t = setTimeout(() => {
        if (document.body.style.pointerEvents === 'none') {
          document.body.style.pointerEvents = ''
        }
      }, 300)
      return () => clearTimeout(t)
    }
  }, [confirmCerrar, confirmEliminar, dialogAbrir])

  const proyectosQuery = useQuery<ProyectoOpt[]>({
    queryKey: ['proyectos', 'lista-min'],
    queryFn: async () => {
      const res = await fetch('/api/proyecto', { credentials: 'include' })
      if (!res.ok) throw new Error('Error al cargar proyectos')
      const data = await res.json()
      return (data as Array<{ id: string; codigo: string; nombre: string; esInterno?: boolean }>)
        .filter((p) => !p.esInterno)
        .map((p) => ({
          id: p.id,
          codigo: p.codigo,
          nombre: p.nombre,
        }))
    },
    staleTime: 5 * 60 * 1000,
  })

  const queryString = useMemo(() => {
    const sp = new URLSearchParams()
    if (filtroProyecto) sp.set('proyectoId', filtroProyecto)
    if (filtroFechaDesde) sp.set('fechaDesde', filtroFechaDesde)
    if (filtroFechaHasta) sp.set('fechaHasta', filtroFechaHasta)
    if (filtroEstado !== 'todos') sp.set('estado', filtroEstado)
    return sp.toString()
  }, [filtroProyecto, filtroFechaDesde, filtroFechaHasta, filtroEstado])

  // Vista día a día: incluye jornadas sin evidencia todavía ("posibles
  // evidencias"), no solo las EvidenciaAvance ya creadas. Query key anidada
  // bajo 'evidencias' para que las invalidaciones existentes (creadas desde
  // el detalle al guardar/cerrar/reabrir) sigan refrescando esta lista.
  const evidenciasQuery = useQuery<JornadaConEvidencia[]>({
    queryKey: ['proyectos', 'evidencias', 'rango', queryString],
    queryFn: async () => {
      const url = `/api/proyectos/evidencias/rango${queryString ? `?${queryString}` : ''}`
      const res = await fetch(url, { credentials: 'include' })
      if (!res.ok) throw new Error('Error al cargar evidencias')
      return res.json()
    },
    staleTime: 30 * 1000,
  })

  const abrirEvidenciaMutation = useMutation({
    mutationFn: async (jornadaId: string) => {
      const res = await fetch('/api/proyectos/evidencias', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ registroHorasCampoId: jornadaId }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? 'No se pudo abrir la evidencia')
      }
      return (await res.json()) as { id: string }
    },
    onSuccess: (ev) => {
      queryClient.invalidateQueries({ queryKey: ['proyectos', 'evidencias'] })
      router.push(`/proyectos/evidencias/${ev.id}`)
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Error al abrir evidencia'),
  })

  const eliminarMutation = useMutation({
    mutationFn: async (evidenciaId: string) => {
      const res = await fetch(`/api/proyectos/evidencias/${evidenciaId}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? 'No se pudo eliminar la evidencia')
      }
    },
    onSuccess: () => {
      toast.success('Evidencia eliminada')
      queryClient.invalidateQueries({ queryKey: ['proyectos', 'evidencias'] })
      setConfirmEliminar(null)
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Error al eliminar'),
  })

  const cerrarMutation = useMutation({
    mutationFn: async (evidenciaId: string) => {
      const res = await fetch(`/api/proyectos/evidencias/${evidenciaId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ estado: 'cerrada' }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error ?? 'No se pudo cerrar la evidencia')
      }
    },
    onSuccess: () => {
      toast.success('Evidencia cerrada')
      queryClient.invalidateQueries({ queryKey: ['proyectos', 'evidencias'] })
      setConfirmCerrar(null)
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Error al cerrar'),
  })

  const evidencias = evidenciasQuery.data ?? []

  return (
    <div className="container mx-auto p-4 sm:p-6 space-y-4 max-w-5xl">
      <div className="flex items-center gap-2 sm:gap-3">
        <Link href="/proyectos">
          <Button variant="ghost" size="icon" className="shrink-0">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-orange-600 shrink-0" />
            <span className="truncate">Evidencias técnicas</span>
          </h1>
          {/* Subtítulo solo en desktop: en celular robaba una línea entera sin aportar. */}
          <p className="hidden sm:block text-sm text-muted-foreground">
            Una evidencia por jornada de campo · agrupa el avance técnico del día
          </p>
        </div>
        {puedeCapturar && (
          <Button
            className="bg-orange-600 hover:bg-orange-700 shrink-0"
            onClick={() => setDialogAbrir(true)}
          >
            <Plus className="h-4 w-4 sm:mr-1" />
            <span className="hidden sm:inline">Nueva evidencia</span>
            <span className="sr-only sm:hidden">Nueva evidencia</span>
          </Button>
        )}
      </div>

      {/* ── Filtros ──────────────────────────────────────── */}
      <Card>
        <CardContent className="p-3 sm:p-4 space-y-3">
          {/* Atajos arriba: las evidencias se revisan por semana y se cierran
              por mes, y tipear las dos fechas para eso era el trabajo. */}
          <RangosRapidosFecha
            desde={filtroFechaDesde}
            hasta={filtroFechaHasta}
            onChange={fijarRango}
            semanas
            todo
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label htmlFor="f-proyecto" className="text-xs">Proyecto</Label>
            <Select
              value={filtroProyecto || 'todos'}
              onValueChange={(v) => setFiltroProyecto(v === 'todos' ? '' : v)}
            >
              <SelectTrigger id="f-proyecto" className="h-9 w-full">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                {(proyectosQuery.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.codigo} — {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="f-desde" className="text-xs">Desde</Label>
            <Input
              id="f-desde"
              type="date"
              value={filtroFechaDesde}
              onChange={(e) => setFiltroFechaDesde(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-hasta" className="text-xs">Hasta</Label>
            <Input
              id="f-hasta"
              type="date"
              value={filtroFechaHasta}
              onChange={(e) => setFiltroFechaHasta(e.target.value)}
              className="h-9"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="f-estado" className="text-xs">Estado</Label>
            <Select
              value={filtroEstado}
              onValueChange={(v) => setFiltroEstado(v as typeof filtroEstado)}
            >
              <SelectTrigger id="f-estado" className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="abierta">Abiertas</SelectItem>
                <SelectItem value="cerrada">Cerradas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Lista ────────────────────────────────────────── */}
      {evidenciasQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-28 w-full rounded-lg" />
          ))}
        </div>
      ) : evidenciasQuery.isError ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          No se pudieron cargar las evidencias.
        </div>
      ) : evidencias.length === 0 ? (
        <div className="py-16 text-center text-sm text-muted-foreground">
          {filtroFechaDesde || filtroFechaHasta
            ? 'No hay jornadas en el rango seleccionado.'
            : 'No hay jornadas registradas.'}
        </div>
      ) : (
        <div className="space-y-2">
          {/* La asistencia existe y la jornada no: sin esto la fila desaparecía
              entera y nadie se enteraba de que ese día quedó huérfano. */}
          <AsistenciasSinJornada
            fechaDesde={filtroFechaDesde}
            fechaHasta={filtroFechaHasta}
            proyectoId={filtroProyecto || undefined}
            onCreada={() => queryClient.invalidateQueries({ queryKey: ['proyectos', 'evidencias'] })}
          />
          {evidencias.map((item) => {
            const { jornada, evidencia: ev } = item

            // Jornada sin evidencia todavía — "posible evidencia": fila liviana con acceso directo a crearla.
            if (!ev) {
              const creandoEsta = abrirEvidenciaMutation.isPending && abrirEvidenciaMutation.variables === jornada.id
              return (
                <div
                  key={jornada.id}
                  className="border border-dashed border-amber-300 rounded-lg bg-amber-50/60 px-4 py-3 flex items-center gap-3"
                >
                  <HardHat className="h-4 w-4 text-amber-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* La evidencia no nace con la jornada: se crea el día que alguien
                          crea la evidencia. Si nadie la creó, no hay nada que listar, y
                          eso es lo que dice esta fila. */}
                      <span className="text-sm font-medium text-amber-900">
                        Hubo jornada, pero nadie creó la evidencia
                      </span>
                      <span
                        className="text-[10px] font-mono text-muted-foreground bg-gray-200 px-1.5 py-0.5 rounded shrink-0"
                        title={jornada.proyecto.nombre}
                      >
                        {jornada.proyecto.codigo}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap mt-1 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />
                        {formatFecha(jornada.fechaTrabajo)}
                      </span>
                      {jornada.supervisor.name && (
                        <span className="flex items-center gap-1">
                          <Users className="h-3 w-3" /> {jornada.supervisor.name}
                        </span>
                      )}
                      <span className="text-amber-600">Sin evidencia</span>
                    </div>
                  </div>
                  {puedeCapturar && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 border-orange-300 text-orange-700 hover:bg-orange-50 shrink-0"
                      disabled={creandoEsta}
                      onClick={() => abrirEvidenciaMutation.mutate(jornada.id)}
                    >
                      {creandoEsta
                        ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> Abriendo…</>
                        : <><Plus className="h-3.5 w-3.5 mr-1" /> Crear evidencia</>}
                    </Button>
                  )}
                </div>
              )
            }

            const isExpanded = expandedIds.has(ev.id)
            const puedeCerrar = ev.estado === 'abierta' && (isBypass || ev.creadoPor.id === session?.user?.id)
            // Supervisor y quien abrió la evidencia casi siempre son la misma
            // persona: escribirla dos veces era media línea desperdiciada.
            const autores = [...new Set(
              [jornada.supervisor.name, ev.creadoPor.name].filter(Boolean) as string[]
            )].join(' · ')
            // Lo que falta tiene que verse de un vistazo, sin desplegar la ficha.
            // Vacía: no hay nada que sustente el día. Sin fotos: se contó lo que se
            // hizo pero no hay con qué probarlo. Antes las dos se veían igual que una
            // ficha completa, porque el chip de fotos simplemente no se dibujaba.
            const sinRegistros = ev.registrosCount === 0
            const sinFotos = !sinRegistros && ev.fotosCount === 0
            return (
              <div
                key={ev.id}
                className={cn(
                  'border rounded-lg overflow-hidden shadow-sm border-l-4',
                  sinRegistros
                    ? 'border-gray-200 border-l-amber-500 bg-amber-50/60'
                    : sinFotos
                      ? 'border-gray-200 border-l-amber-300 bg-white'
                      : 'border-gray-200 border-l-emerald-500 bg-white',
                )}
              >
                {/* ── Cabecera: dos líneas, acciones en el menú ── */}
                <div className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <HardHat className="h-4 w-4 text-orange-600 shrink-0" />
                    {/* El título abre la evidencia. Dice QUÉ se hizo ese día: el nombre
                        del proyecto se repetía idéntico en todas las fichas y no dejaba
                        distinguir una jornada de otra sin desplegarlas una por una. */}
                    <Link
                      href={`/proyectos/evidencias/${ev.id}`}
                      className={cn(
                        'min-w-0 flex-1 text-sm leading-tight truncate hover:text-orange-700 hover:underline',
                        ev.descripciones.length > 0 ? 'font-semibold' : 'font-medium text-amber-700',
                      )}
                      title={
                        ev.descripciones.join(' · ') ||
                        'Nadie registró qué se hizo este día ni subió fotos'
                      }
                    >
                      {ev.descripciones[0] ?? 'Día sin documentar — sin registros ni fotos'}
                    </Link>
                    {ev.registrosCount > 1 && (
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        +{ev.registrosCount - 1}
                      </span>
                    )}
                    <span
                      className="text-[10px] font-mono text-muted-foreground bg-gray-200 px-1.5 py-0.5 rounded shrink-0"
                      title={jornada.proyecto.nombre}
                    >
                      {jornada.proyecto.codigo}
                    </span>
                    <Badge
                      className={cn(
                        'text-[10px] border shrink-0 px-1.5 py-0',
                        ev.estado === 'abierta'
                          ? 'bg-green-100 text-green-700 border-green-200'
                          : 'bg-gray-200 text-gray-700 border-gray-300',
                      )}
                    >
                      {ev.estado === 'abierta' ? (
                        <LockOpen className="h-3 w-3 mr-0.5" />
                      ) : (
                        <Lock className="h-3 w-3 mr-0.5" />
                      )}
                      {ev.estado}
                    </Badge>
                    <button
                      type="button"
                      onClick={() => toggleExpand(ev.id)}
                      className="h-6 w-6 shrink-0 flex items-center justify-center rounded hover:bg-gray-100 transition-colors"
                      title={isExpanded ? 'Ocultar registros' : 'Ver registros'}
                    >
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 text-muted-foreground transition-transform duration-200',
                          isExpanded && 'rotate-180',
                        )}
                      />
                    </button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="h-6 w-6 shrink-0 flex items-center justify-center rounded hover:bg-gray-100 transition-colors"
                          title="Acciones"
                        >
                          <MoreVertical className="h-4 w-4 text-muted-foreground" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="text-xs">
                        <DropdownMenuItem asChild>
                          <Link href={`/proyectos/evidencias/${ev.id}`}>
                            <ExternalLink className="h-3.5 w-3.5 mr-2" /> Abrir evidencia
                          </Link>
                        </DropdownMenuItem>
                        {puedeCerrar && (
                          <DropdownMenuItem
                            className="text-orange-700 focus:text-orange-700"
                            // El diálogo se abre DESPUÉS de que el menú termine de cerrarse.
                            // Si se montan en el mismo tick, los dos se turnan para poner y
                            // quitar `pointer-events: none` en <body> y el último en salir lo
                            // deja puesto: la página queda muerta hasta recargar.
                            onSelect={() => abrirConfirmacion(setConfirmCerrar, ev.id)}
                          >
                            <Lock className="h-3.5 w-3.5 mr-2" /> Cerrar evidencia
                          </DropdownMenuItem>
                        )}
                        {esAdmin && (
                          <DropdownMenuItem
                            className="text-red-600 focus:text-red-600"
                            onSelect={() => abrirConfirmacion(setConfirmEliminar, ev.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-2" /> Eliminar
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Una sola línea de datos: fecha, gente, conteos y tipos */}
                  <div className="flex items-center gap-x-2 gap-y-1 flex-wrap text-[11px] text-muted-foreground pl-6">
                    <span className="flex items-center gap-1">
                      <CalendarDays className="h-3 w-3" />
                      {formatFecha(jornada.fechaTrabajo)}
                    </span>
                    {autores && (
                      <span className="flex items-center gap-1 truncate max-w-[45%] sm:max-w-none">
                        <Users className="h-3 w-3 shrink-0" /> {autores}
                      </span>
                    )}
                    {/* El "0 reg." ya lo dice el título de la ficha; repetirlo era ruido. */}
                    {ev.registrosCount > 0 && <span>{ev.registrosCount} reg.</span>}
                    {ev.fotosCount > 0 ? (
                      <span className="flex items-center gap-1">
                        <ImageIcon className="h-3 w-3" /> {ev.fotosCount}
                      </span>
                    ) : sinFotos ? (
                      <span className="flex items-center gap-1 rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                        <ImageOff className="h-3 w-3" /> Sin fotos
                      </span>
                    ) : null}
                    {(Object.entries(ev.tipoCount) as [TipoRegistroAvance, number][]).map(
                      ([tipo, count]) => (
                        <span
                          key={tipo}
                          className={cn(
                            'text-[9px] px-1.5 py-0.5 rounded border font-medium',
                            TIPO_COLOR[tipo],
                          )}
                        >
                          {TIPO_REGISTRO_AVANCE_LABELS[tipo]}
                          {count > 1 && ` ×${count}`}
                        </span>
                      ),
                    )}
                  </div>
                </div>

                {/* ── Registros expandibles ── */}
                {isExpanded && (
                  <RegistrosEvidencia evidenciaId={ev.id} jornada={jornada} />
                )}
              </div>
            )
          })}
          {evidencias.length >= 300 && (
            // El endpoint corta en 300 jornadas. Sin avisar, "Todo" parecería
            // mostrar toda la historia cuando en realidad son las más recientes.
            <p className="py-2 text-center text-xs text-muted-foreground">
              Se muestran las 300 jornadas más recientes. Acota el rango para ver las anteriores.
            </p>
          )}
        </div>
      )}

      {/* ── AlertDialog: Confirmar cerrar ─────────────────── */}
      <AlertDialog
        open={confirmCerrar !== null}
        onOpenChange={(open) => !open && setConfirmCerrar(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar la evidencia?</AlertDialogTitle>
            <AlertDialogDescription>
              No se podrán agregar, editar ni eliminar más registros. Solo admin, gerente o gestor podrán reabrirla.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cerrarMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                if (confirmCerrar) cerrarMutation.mutate(confirmCerrar)
              }}
              disabled={cerrarMutation.isPending}
              className="bg-orange-600 hover:bg-orange-700"
            >
              {cerrarMutation.isPending ? (
                <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Cerrando…</>
              ) : (
                'Cerrar evidencia'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── AlertDialog: Confirmar eliminar ─────────────── */}
      <AlertDialog
        open={confirmEliminar !== null}
        onOpenChange={(open) => !open && setConfirmEliminar(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta evidencia?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminarán también todos los registros y fotos asociados. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={eliminarMutation.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                if (confirmEliminar) eliminarMutation.mutate(confirmEliminar)
              }}
              disabled={eliminarMutation.isPending}
              className="bg-red-600 hover:bg-red-700"
            >
              {eliminarMutation.isPending ? (
                <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Eliminando…</>
              ) : (
                'Eliminar'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Dialog: Nueva evidencia ──────────────────────── */}
      <Dialog open={dialogAbrir} onOpenChange={setDialogAbrir}>
        <DialogContent className="w-[calc(100%-2rem)] sm:max-w-lg flex flex-col max-h-[90vh]">
          <DialogHeader className="shrink-0">
            <DialogTitle>Abrir evidencia técnica</DialogTitle>
            <DialogDescription>
              Selecciona la jornada de campo. Si ya existe evidencia para esa jornada, te llevamos a ella.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 overflow-y-auto flex-1 min-h-0">
            <SelectorJornada
              value={jornadaSel?.id ?? null}
              onChange={(_id, j) => setJornadaSel(j)}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogAbrir(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-orange-600 hover:bg-orange-700"
              onClick={() => jornadaSel && abrirEvidenciaMutation.mutate(jornadaSel.id)}
              disabled={!jornadaSel || abrirEvidenciaMutation.isPending}
            >
              {abrirEvidenciaMutation.isPending ? (
                <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Abriendo…</>
              ) : jornadaSel?.evidenciaAvance ? (
                <><ExternalLink className="h-4 w-4 mr-1" /> Ir a evidencia</>
              ) : (
                <><Plus className="h-4 w-4 mr-1" /> Abrir evidencia</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
