'use client'

import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import {
  CheckSquare,
  Clock,
  TrendingUp,
  Calendar,
  Plus,
  RefreshCw,
  Eye,
  LayoutGrid,
  List,
  Zap
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { ProgresoHorasModal } from './ProgresoHorasModal'

interface TareaAsignada {
  id: string
  nombre: string
  descripcion?: string
  tipo: 'proyecto_tarea' | 'tarea'
  proyectoId: string
  proyectoNombre: string
  proyectoEdtId?: string | null
  edtNombre: string
  actividadNombre?: string | null
  responsableId?: string
  responsableNombre?: string
  fechaInicio: Date
  fechaFin: Date
  horasPlan: number
  horasReales: number
  progreso: number
  estado: string
  prioridad: 'baja' | 'media' | 'alta' | 'critica'
  diasRestantes: number
}

interface TareasAsignadasDashboardProps {
  tareas?: TareaAsignada[]
  loading?: boolean
  onRecargar?: () => void
  /**
   * Cambia una fila sin recargar la pantalla. Se usa para todo lo que se edita
   * desde la tabla: recargar entero deja la tabla en esqueleto y hay que volver
   * a encontrar dónde estabas, que es lo que molesta al llenar varias seguidas.
   */
  onTareaActualizada?: (tareaId: string, cambios: Partial<TareaAsignada>) => void
}

export function TareasAsignadasDashboard({
  tareas = [],
  loading = false,
  onRecargar,
  onTareaActualizada
}: TareasAsignadasDashboardProps) {
  const { data: session } = useSession()
  const userId = session?.user?.id ?? ''

  const [filtroPrioridad, setFiltroPrioridad] = useState<string>('todas')
  const [filtroEstado, setFiltroEstado] = useState<string>('activas')
  const [filtroProyecto, setFiltroProyecto] = useState<string>('todos')
  const [filtroEdt, setFiltroEdt] = useState<string>('todos')
  const [vistaActual, setVistaActual] = useState<'tabla' | 'card'>('tabla')
  const [tareaParaProgreso, setTareaParaProgreso] = useState<TareaAsignada | null>(null)
  const [actualizandoEstado, setActualizandoEstado] = useState<string | null>(null)
  const { toast } = useToast()

  // Calcular eficiencia (solo cuando la tarea está completada)
  const calcularEficiencia = (horasPlan: number, horasReales: number, estado: string): number | null => {
    if (estado !== 'completada') return null
    if (horasPlan <= 0 || horasReales <= 0) return null
    return Math.round((horasPlan / horasReales) * 100)
  }

  // El avance ya no se edita desde aquí: va por ProgresoHorasModal, que es el único
  // sitio donde se dice a qué día pertenece el avance (y eso decide en qué semana
  // entra en la curva S). Antes el slider del modal de detalle lo fechaba como hoy.

  // Actualizar estado de tarea
  const actualizarEstado = async (tarea: TareaAsignada, nuevoEstado: string) => {
    try {
      setActualizandoEstado(tarea.id)
      const response = await fetch('/api/tareas/mis-asignadas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tareaId: tarea.id,
          tipo: tarea.tipo,
          estado: nuevoEstado
        })
      })

      if (!response.ok) throw new Error('Error al actualizar')

      const estadoTexto = {
        pendiente: 'Pendiente',
        en_progreso: 'En Progreso',
        completada: 'Completada',
        pausada: 'Pausada'
      }[nuevoEstado] || nuevoEstado

      // Desde la tabla el avance se asienta con fecha de hoy, porque no hay dónde
      // decir otra cosa. Se avisa: si el trabajo se terminó otro día, hay que
      // ponerlo en el modal, que es lo que decide la semana en la curva S.
      toast({
        title: 'Estado actualizado',
        description: nuevoEstado === 'completada'
          ? `Completada al 100% con fecha de hoy (${format(new Date(), 'dd/MM', { locale: es })}). Si terminó otro día, cámbialo en 👁.`
          : estadoTexto,
      })
      // Solo se repinta la fila: la tabla no se vacía ni pierde el scroll mientras
      // se van llenando varias tareas seguidas.
      if (onTareaActualizada) {
        onTareaActualizada(tarea.id, {
          estado: nuevoEstado,
          // El servidor lleva a 100% al completar; aquí se refleja igual.
          progreso: nuevoEstado === 'completada' ? 100 : tarea.progreso,
        })
      } else {
        onRecargar?.()
      }
    } catch {
      toast({ title: 'Error', description: 'No se pudo actualizar el estado', variant: 'destructive' })
    } finally {
      setActualizandoEstado(null)
    }
  }

  // Obtener color del estado
  const getEstadoColor = (estado: string) => {
    switch (estado) {
      case 'completada': return 'bg-green-100 text-green-800'
      case 'en_progreso': return 'bg-blue-100 text-blue-800'
      case 'pendiente': return 'bg-gray-100 text-gray-800'
      case 'pausada': return 'bg-yellow-100 text-yellow-800'
      default: return 'bg-gray-100 text-gray-800'
    }
  }

  // Obtener proyectos únicos para el filtro
  const proyectosUnicos = Array.from(
    new Map(tareas.map(t => [t.proyectoId, { id: t.proyectoId, nombre: t.proyectoNombre }])).values()
  ).sort((a, b) => a.nombre.localeCompare(b.nombre))

  // Ámbito: proyecto + prioridad. Los contadores se cuentan aquí dentro, no sobre
  // todas las tareas del usuario: si filtras por CJM50, el número que ves es el de
  // CJM50. Antes el resumen daba el global y no cuadraba con la tabla.
  const esActiva = (t: TareaAsignada) => t.estado === 'en_progreso' || t.estado === 'pendiente'
  const esAbierta = (t: TareaAsignada) => t.estado !== 'completada' && t.estado !== 'cancelada'
  const esPorVencer = (t: TareaAsignada) => esAbierta(t) && t.diasRestantes >= 0 && t.diasRestantes <= 7
  const esVencida = (t: TareaAsignada) => esAbierta(t) && t.diasRestantes < 0

  const tareasDeProyecto = tareas.filter(t => filtroProyecto === 'todos' || t.proyectoId === filtroProyecto)

  // Los EDT que se ofrecen son los del proyecto que tengas puesto. Si cambias de
  // proyecto, el EDT elegido deja de existir: se cae solo a "todos" en vez de dejar
  // la tabla vacía sin explicar por qué.
  const edtsUnicos = Array.from(
    new Map(
      tareasDeProyecto
        .filter(t => !!t.proyectoEdtId)
        .map(t => [t.proyectoEdtId as string, { id: t.proyectoEdtId as string, nombre: t.edtNombre }]),
    ).values(),
  ).sort((a, b) => a.nombre.localeCompare(b.nombre))
  const edtVigente = edtsUnicos.some(e => e.id === filtroEdt) ? filtroEdt : 'todos'

  const tareasAmbito = tareasDeProyecto
    .filter(t => edtVigente === 'todos' || t.proyectoEdtId === edtVigente)
    .filter(t => filtroPrioridad === 'todas' || t.prioridad === filtroPrioridad)

  const conteos = {
    activas: tareasAmbito.filter(esActiva).length,
    por_vencer: tareasAmbito.filter(esPorVencer).length,
    vencidas: tareasAmbito.filter(esVencida).length,
    completadas: tareasAmbito.filter(t => t.estado === 'completada').length,
    todas: tareasAmbito.length,
  }
  const horasAmbito = Math.round(tareasAmbito.reduce((s, t) => s + t.horasReales, 0) * 10) / 10

  const tareasFiltradas = tareasAmbito.filter(t => {
    switch (filtroEstado) {
      case 'activas': return esActiva(t)
      case 'por_vencer': return esPorVencer(t)
      case 'vencidas': return esVencida(t)
      case 'completadas': return t.estado === 'completada'
      default: return true
    }
  })

  const getColorPrioridad = (prioridad: string) => {
    switch (prioridad) {
      case 'critica': return 'text-red-600 bg-red-100'
      case 'alta': return 'text-orange-600 bg-orange-100'
      case 'media': return 'text-yellow-600 bg-yellow-100'
      case 'baja': return 'text-green-600 bg-green-100'
      default: return 'text-gray-600 bg-gray-100'
    }
  }

  const getPrioridadBadgeClass = (prioridad: string) => {
    switch (prioridad) {
      case 'critica': return 'bg-red-500 text-white'
      case 'alta': return 'bg-orange-500 text-white'
      case 'media': return 'bg-yellow-500 text-white'
      case 'baja': return 'bg-green-500 text-white'
      default: return 'bg-gray-500 text-white'
    }
  }

  // Dias restantes con color
  const getDiasInfo = (diasRestantes: number, estado: string) => {
    if (estado === 'completada') return { texto: '-', color: 'text-gray-400' }
    if (diasRestantes < 0) return { texto: `${Math.abs(diasRestantes)}d vencida`, color: 'text-red-600 font-medium' }
    if (diasRestantes === 0) return { texto: 'Hoy', color: 'text-orange-600 font-medium' }
    if (diasRestantes <= 3) return { texto: `${diasRestantes}d`, color: 'text-orange-500' }
    if (diasRestantes <= 7) return { texto: `${diasRestantes}d`, color: 'text-yellow-600' }
    return { texto: `${diasRestantes}d`, color: 'text-gray-600' }
  }

  if (loading) {
    return (
      /* El esqueleto imita la pantalla real: barra de filtros y filas. Antes
         dibujaba cinco tarjetas grandes que ya no existen. */
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1 rounded-lg border bg-white px-2 py-1.5">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-7 w-24 animate-pulse rounded-md bg-gray-200" />
          ))}
        </div>
        <Card>
          <CardContent className="space-y-2 p-3">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-9 animate-pulse rounded bg-gray-100" />
            ))}
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Una sola barra: contar y filtrar son lo mismo. Los números SON los botones,
          así que no hay una fila de resumen y otra de filtros diciendo lo mismo. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 rounded-lg border bg-white px-2 py-1.5">
        {/* Filtros-contador */}
        <div className="flex flex-wrap items-center gap-1">
          {([
            { key: 'activas', label: 'Activas', n: conteos.activas, color: 'text-blue-700 bg-blue-50 border-blue-200', activo: 'bg-blue-600 text-white border-blue-600' },
            { key: 'vencidas', label: 'Vencidas', n: conteos.vencidas, color: 'text-red-700 bg-red-50 border-red-200', activo: 'bg-red-600 text-white border-red-600' },
            { key: 'por_vencer', label: 'Por vencer', n: conteos.por_vencer, color: 'text-orange-700 bg-orange-50 border-orange-200', activo: 'bg-orange-600 text-white border-orange-600' },
            { key: 'completadas', label: 'Completadas', n: conteos.completadas, color: 'text-green-700 bg-green-50 border-green-200', activo: 'bg-green-600 text-white border-green-600' },
            { key: 'todas', label: 'Todas', n: conteos.todas, color: 'text-gray-600 bg-gray-50 border-gray-200', activo: 'bg-gray-800 text-white border-gray-800' },
          ] as const)
            // Un contador en cero no ocupa sitio, salvo que sea el filtro puesto
            // (si no, al vaciarlo desaparecería el botón para salir de él).
            .filter(c => c.n > 0 || c.key === 'todas' || filtroEstado === c.key)
            .map(c => (
              <button
                key={c.key}
                type="button"
                onClick={() => setFiltroEstado(c.key)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                  filtroEstado === c.key ? c.activo : `${c.color} hover:brightness-95`
                }`}
              >
                <span className="tabular-nums font-semibold">{c.n}</span>
                {c.label}
              </button>
            ))}
        </div>

        <div className="hidden h-5 w-px bg-gray-200 sm:block" />

        {/* Filtro proyecto */}
        <Select value={filtroProyecto} onValueChange={setFiltroProyecto}>
          <SelectTrigger className="h-7 w-[150px] text-xs">
            <SelectValue placeholder="Proyecto" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos los proyectos</SelectItem>
            {proyectosUnicos.map(p => (
              <SelectItem key={p.id} value={p.id}>
                {p.nombre.split(' - ')[0]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Filtro EDT */}
        {edtsUnicos.length > 1 && (
          <Select value={edtVigente} onValueChange={setFiltroEdt}>
            <SelectTrigger className="h-7 w-[170px] text-xs">
              <SelectValue placeholder="EDT" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los EDT</SelectItem>
              {edtsUnicos.map(e => (
                <SelectItem key={e.id} value={e.id}>{e.nombre}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Filtro prioridad */}
        <Select value={filtroPrioridad} onValueChange={setFiltroPrioridad}>
          <SelectTrigger className="h-7 w-[110px] text-xs">
            <SelectValue placeholder="Prioridad" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Toda prioridad</SelectItem>
            <SelectItem value="critica">Crítica</SelectItem>
            <SelectItem value="alta">Alta</SelectItem>
            <SelectItem value="media">Media</SelectItem>
            <SelectItem value="baja">Baja</SelectItem>
          </SelectContent>
        </Select>

        <div className="ml-auto flex items-center gap-1">
          <span className="hidden items-center gap-1 text-xs text-gray-500 sm:inline-flex" title="Horas registradas en las tareas que estás viendo">
            <Clock className="h-3 w-3" />
            {horasAmbito}h
          </span>
          <div className="flex items-center rounded-md border bg-gray-50 p-0.5">
            <Button
              variant={vistaActual === 'tabla' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setVistaActual('tabla')}
              className="h-6 px-2"
              title="Vista tabla"
            >
              <List className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant={vistaActual === 'card' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setVistaActual('card')}
              className="h-6 px-2"
              title="Vista tarjetas"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </Button>
          </div>
          {onRecargar && (
            <Button variant="ghost" size="sm" onClick={onRecargar} className="h-7 px-2" title="Actualizar">
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Vista Tabla */}
      {vistaActual === 'tabla' && (
        <Card>
          <CardContent className="p-0">
            {tareasFiltradas.length === 0 ? (
              <div className="p-8 text-center">
                <CheckSquare className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No hay tareas</h3>
                <p className="text-gray-600">
                  {tareas.length === 0 ? 'Actualmente no tienes tareas asignadas.' : 'No hay tareas con los filtros seleccionados.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gray-50">
                      <TableHead className="font-semibold">Tarea</TableHead>
                      <TableHead className="font-semibold">Proyecto</TableHead>
                      <TableHead className="font-semibold">Estado</TableHead>
                      <TableHead className="font-semibold">Prioridad</TableHead>
                      <TableHead className="font-semibold">Vencimiento</TableHead>
                      <TableHead className="font-semibold">Horas</TableHead>
                      <TableHead className="font-semibold">Eficiencia</TableHead>
                      <TableHead className="font-semibold">Progreso</TableHead>
                      <TableHead className="font-semibold text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {tareasFiltradas.map((tarea) => {
                      const diasInfo = getDiasInfo(tarea.diasRestantes, tarea.estado)
                      const eficiencia = calcularEficiencia(tarea.horasPlan, tarea.horasReales, tarea.estado)
                      return (
                        <TableRow key={tarea.id} className="hover:bg-gray-50">
                          <TableCell>
                            <div className="max-w-[250px]">
                              <p className="font-medium text-sm truncate" title={tarea.nombre}>{tarea.nombre}</p>
                              {tarea.actividadNombre && (
                                <p className="text-xs text-blue-600 truncate" title={tarea.actividadNombre}>{tarea.actividadNombre}</p>
                              )}
                              <p className="text-xs text-gray-500 truncate">{tarea.edtNombre}</p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <p className="text-sm truncate max-w-[150px]" title={tarea.proyectoNombre}>
                              {tarea.proyectoNombre.split(' - ')[0]}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Select
                              value={tarea.estado}
                              onValueChange={(v) => actualizarEstado(tarea, v)}
                              disabled={actualizandoEstado === tarea.id}
                            >
                              <SelectTrigger className={`h-7 w-[110px] text-xs font-medium ${getEstadoColor(tarea.estado)}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="pendiente">Pendiente</SelectItem>
                                <SelectItem value="en_progreso">En Progreso</SelectItem>
                                <SelectItem value="completada">Completada</SelectItem>
                                <SelectItem value="pausada">Pausada</SelectItem>
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell>
                            <Badge className={`text-[10px] ${getPrioridadBadgeClass(tarea.prioridad)}`}>
                              {tarea.prioridad.toUpperCase()}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">
                              <p>{format(new Date(tarea.fechaFin), 'dd/MM/yy')}</p>
                              <p className={`text-xs ${diasInfo.color}`}>{diasInfo.texto}</p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">
                              <span className={tarea.horasReales > 0 ? 'font-medium' : 'text-gray-400'}>
                                {tarea.horasReales}h
                              </span>
                              <span className="text-gray-400">/{tarea.horasPlan}h</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            {eficiencia === null ? (
                              <span className="text-gray-300 text-xs">-</span>
                            ) : (
                              <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${
                                eficiencia >= 100 ? 'text-green-600 bg-green-50' :
                                eficiencia >= 80 ? 'text-yellow-600 bg-yellow-50' :
                                'text-red-600 bg-red-50'
                              }`}>
                                {eficiencia}%
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              <div className="w-16 bg-gray-200 rounded-full h-2">
                                <div
                                  className={`h-2 rounded-full ${tarea.progreso === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
                                  style={{ width: `${tarea.progreso}%` }}
                                />
                              </div>
                              <span className="text-xs w-8">{tarea.progreso}%</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2"
                                title="Abrir: avance, horas y detalle de la tarea"
                                onClick={() => setTareaParaProgreso(tarea)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                              <Link
                                href={`/mi-trabajo/timesheet?tareaId=${tarea.id}&proyectoId=${tarea.proyectoId}${tarea.proyectoEdtId ? `&edtId=${tarea.proyectoEdtId}` : ''}&tipo=${tarea.tipo}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <Button variant="ghost" size="sm" className="h-7 px-2" title="Registrar horas (nueva pestaña)">
                                  <Plus className="h-3.5 w-3.5" />
                                </Button>
                              </Link>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Vista Cards */}
      {vistaActual === 'card' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tareasFiltradas.length === 0 ? (
            <Card className="col-span-full">
              <CardContent className="p-8 text-center">
                <CheckSquare className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">No hay tareas</h3>
                <p className="text-gray-600">
                  {tareas.length === 0 ? 'Actualmente no tienes tareas asignadas.' : 'No hay tareas con los filtros seleccionados.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            tareasFiltradas.map((tarea) => {
              const diasInfo = getDiasInfo(tarea.diasRestantes, tarea.estado)
              const eficiencia = calcularEficiencia(tarea.horasPlan, tarea.horasReales, tarea.estado)
              return (
                <Card key={tarea.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-sm truncate" title={tarea.nombre}>{tarea.nombre}</h3>
                        <p className="text-xs text-gray-500 truncate">{tarea.proyectoNombre.split(' - ')[0]}</p>
                      </div>
                      <Badge className={`text-[10px] shrink-0 ${getPrioridadBadgeClass(tarea.prioridad)}`}>
                        {tarea.prioridad.charAt(0).toUpperCase()}
                      </Badge>
                    </div>

                    {/* Info grid */}
                    <div className="grid grid-cols-2 gap-2 text-xs mb-3">
                      <div className="flex items-center gap-1 text-gray-600">
                        <Zap className="h-3 w-3 shrink-0" />
                        <span className="truncate" title={tarea.actividadNombre ? `${tarea.actividadNombre} · ${tarea.edtNombre}` : tarea.edtNombre}>
                          {tarea.actividadNombre ? tarea.actividadNombre : tarea.edtNombre}
                        </span>
                      </div>
                      <div className={`flex items-center gap-1 ${diasInfo.color}`}>
                        <Calendar className="h-3 w-3" />
                        <span>{format(new Date(tarea.fechaFin), 'dd/MM')} ({diasInfo.texto})</span>
                      </div>
                      <div className="flex items-center gap-1 text-gray-600">
                        <Clock className="h-3 w-3" />
                        <span>{tarea.horasReales}h / {tarea.horasPlan}h</span>
                      </div>
                      {eficiencia !== null && (
                        <div className={`flex items-center gap-1 ${
                          eficiencia >= 100 ? 'text-green-600' : eficiencia >= 80 ? 'text-yellow-600' : 'text-red-600'
                        }`}>
                          <TrendingUp className="h-3 w-3" />
                          <span>{eficiencia}% efic.</span>
                        </div>
                      )}
                    </div>

                    {/* Estado */}
                    <div className="mb-3">
                      <Select
                        value={tarea.estado}
                        onValueChange={(v) => actualizarEstado(tarea, v)}
                        disabled={actualizandoEstado === tarea.id}
                      >
                        <SelectTrigger className={`h-7 w-full text-xs font-medium ${getEstadoColor(tarea.estado)}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pendiente">Pendiente</SelectItem>
                          <SelectItem value="en_progreso">En Progreso</SelectItem>
                          <SelectItem value="completada">Completada</SelectItem>
                          <SelectItem value="pausada">Pausada</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Progreso */}
                    <div className="mb-3">
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-gray-500">Progreso</span>
                        <span className="font-medium">{tarea.progreso}%</span>
                      </div>
                      <Progress value={tarea.progreso} className="h-1.5" />
                    </div>

                    {/* Vencida badge */}
                    {tarea.diasRestantes < 0 && tarea.estado !== 'completada' && (
                      <Badge className="bg-red-600 text-white text-[10px] w-full justify-center mb-3">VENCIDA</Badge>
                    )}

                    {/* Acciones */}
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => setTareaParaProgreso(tarea)} className="flex-1 h-8 text-xs">
                        <Eye className="h-3 w-3 mr-1" />
                        Avance
                      </Button>
                      <Link
                        href={`/mi-trabajo/timesheet?tareaId=${tarea.id}&proyectoId=${tarea.proyectoId}${tarea.proyectoEdtId ? `&edtId=${tarea.proyectoEdtId}` : ''}&tipo=${tarea.tipo}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1"
                      >
                        <Button size="sm" className="w-full h-8 text-xs" title="Registrar horas (nueva pestaña)">
                          <Plus className="h-3 w-3 mr-1" />
                          Horas
                        </Button>
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              )
            })
          )}
        </div>
      )}

      {/* Un solo modal: avance, horas y ficha de la tarea */}
      <ProgresoHorasModal
        tarea={tareaParaProgreso}
        open={!!tareaParaProgreso}
        onClose={() => setTareaParaProgreso(null)}
        userId={userId}
        onActualizado={() => {
          // Sin parche: solo dispara la resincronización silenciosa, sin vaciar la tabla.
          if (onTareaActualizada && tareaParaProgreso) onTareaActualizada(tareaParaProgreso.id, {})
          else onRecargar?.()
          setTareaParaProgreso(null)
        }}
      />
    </div>
  )
}
