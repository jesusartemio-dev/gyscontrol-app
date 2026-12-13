'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import {
  Clock,
  RefreshCw,
  Save,
  User,
  AlertCircle,
  CheckCircle,
  PlusCircle,
  Info,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Plus
} from 'lucide-react'
import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'

const COLOR_PRIORIDAD: Record<string, string> = {
  critica: 'text-red-600 bg-red-100',
  alta: 'text-orange-600 bg-orange-100',
  media: 'text-yellow-600 bg-yellow-100',
  baja: 'text-green-600 bg-green-100',
}

/** Solo tiene sentido al cerrar la tarea: antes, comparar plan contra real engaña. */
function calcularEficiencia(horasPlan: number, horasReales: number, estado: string): number | null {
  if (estado !== 'completada') return null
  if (horasPlan <= 0 || horasReales <= 0) return null
  return Math.round((horasPlan / horasReales) * 100)
}

interface TareaAsignada {
  id: string
  nombre: string
  tipo: 'proyecto_tarea' | 'tarea'
  proyectoId: string
  proyectoNombre: string
  proyectoEdtId?: string | null
  edtNombre: string
  responsableId?: string
  horasPlan: number
  horasReales: number
  progreso: number
  estado: string
  // Ficha de la tarea: vive en la sección plegable "Detalle de la tarea".
  descripcion?: string
  actividadNombre?: string | null
  fechaInicio?: Date | string
  fechaFin?: Date | string
  prioridad?: 'baja' | 'media' | 'alta' | 'critica'
  diasRestantes?: number
}

interface RegistroHora {
  id: string
  fecha: string
  usuarioId: string | null
  usuarioNombre: string
  horas: number
  descripcion: string
  origen: string
}

interface Props {
  tarea: TareaAsignada | null
  open: boolean
  onClose: () => void
  userId: string
  onActualizado: () => void
}

export function ProgresoHorasModal({ tarea, open, onClose, userId, onActualizado }: Props) {
  const { toast } = useToast()

  const [registros, setRegistros] = useState<RegistroHora[]>([])
  const [totalHoras, setTotalHoras] = useState(0)
  const [loading, setLoading] = useState(false)

  // Form horas aproximadas (solo si no hay registros y es owner)
  const [fechaSeleccionada, setFechaSeleccionada] = useState<Date | undefined>(undefined)
  const [horasAprox, setHorasAprox] = useState('')
  const [descAprox, setDescAprox] = useState('')
  const [guardandoAprox, setGuardandoAprox] = useState(false)
  const [mostrarFormAprox, setMostrarFormAprox] = useState(false)

  // Horas del mes (para colorear el calendario)
  const [horasMes, setHorasMes] = useState<Record<string, number>>({})
  const [horasPorDia, setHorasPorDia] = useState<number>(9.5)
  const [mesCalendario, setMesCalendario] = useState<Date>(new Date())

  // Horas del día seleccionado (para detectar solapamiento)
  const [horasDia, setHorasDia] = useState<{
    horasRegistradas: number
    horasPorDia: number
    horasDisponibles: number
  } | null>(null)
  const [loadingHorasDia, setLoadingHorasDia] = useState(false)

  // Progreso
  const [progresoEdit, setProgresoEdit] = useState(0)
  const [guardandoProgreso, setGuardandoProgreso] = useState(false)
  const [marcarCompletada, setMarcarCompletada] = useState(false)
  // Fecha de efecto del avance: a qué día pertenece, no cuándo se teclea.
  const [fechaAvance, setFechaAvance] = useState('')

  // Ficha de la tarea: plegada, porque lo que se viene a hacer aquí es avance y horas.
  const [mostrarDetalle, setMostrarDetalle] = useState(false)

  const hoyStr = format(new Date(), 'yyyy-MM-dd')
  // Último día en que ESTA persona imputó horas a la tarea: la mejor pista de cuándo
  // ocurrió el avance que está por registrar.
  const fechaSugerida = registros
    .filter(r => r.usuarioId === userId)
    .map(r => r.fecha.slice(0, 10))
    .sort()
    .pop() ?? null

  const esOwner = !!tarea && !!tarea.responsableId && tarea.responsableId === userId
  const sinRegistros = registros.length === 0

  const cargarHoras = useCallback(async () => {
    if (!tarea || tarea.tipo !== 'proyecto_tarea') return
    setLoading(true)
    try {
      const res = await fetch(`/api/tareas/${tarea.id}/horas`)
      const json = await res.json()
      if (json.success) {
        setRegistros(json.data.registros)
        setTotalHoras(json.data.totalHoras)
      }
    } catch {
      // silencioso
    } finally {
      setLoading(false)
    }
  }, [tarea])

  const fetchHorasDia = useCallback(async (fecha: string) => {
    if (!fecha) return
    setLoadingHorasDia(true)
    try {
      const res = await fetch(`/api/horas-hombre/horas-dia?fecha=${fecha}`)
      const json = await res.json()
      if (json.success) setHorasDia(json.data)
    } catch {
      // silencioso
    } finally {
      setLoadingHorasDia(false)
    }
  }, [])

  const fetchHorasMes = useCallback(async (date: Date) => {
    try {
      const anio = date.getFullYear()
      const mes = date.getMonth() + 1
      const res = await fetch(`/api/horas-hombre/horas-mes?anio=${anio}&mes=${mes}`)
      const json = await res.json()
      if (json.success) {
        setHorasMes(json.data.dias)
        setHorasPorDia(json.data.horasPorDia)
      }
    } catch {
      // silencioso
    }
  }, [])

  useEffect(() => {
    if (open && tarea) {
      const hoy = new Date()
      setProgresoEdit(tarea.progreso)
      setMarcarCompletada(tarea.estado === 'completada')
      setHorasAprox('')
      setDescAprox('')
      setMostrarFormAprox(false)
      setMostrarDetalle(false)
      setHorasDia(null)
      setHorasMes({})
      setFechaSeleccionada(hoy)
      setMesCalendario(hoy)
      setFechaAvance(format(hoy, 'yyyy-MM-dd'))
      cargarHoras()
    }
  }, [open, tarea, cargarHoras])

  // Cuando llegan los registros de horas, proponer su última fecha (el usuario puede
  // cambiarla). Solo mientras siga en el default de hoy: no pisar una elección manual.
  useEffect(() => {
    if (fechaSugerida && fechaAvance === hoyStr) setFechaAvance(fechaSugerida)
  }, [fechaSugerida, fechaAvance, hoyStr])

  // Cargar horas del mes cuando se abre el form o cambia el mes
  useEffect(() => {
    if (mostrarFormAprox) {
      fetchHorasMes(mesCalendario)
    }
  }, [mostrarFormAprox, mesCalendario, fetchHorasMes])

  // Consultar horas del día cada vez que cambia la fecha seleccionada
  useEffect(() => {
    if (mostrarFormAprox && fechaSeleccionada) {
      fetchHorasDia(format(fechaSeleccionada, 'yyyy-MM-dd'))
    }
  }, [fechaSeleccionada, mostrarFormAprox, fetchHorasDia])

  const guardarProgreso = async () => {
    if (!tarea) return
    setGuardandoProgreso(true)
    try {
      const body: Record<string, unknown> = { tareaId: tarea.id, tipo: tarea.tipo }
      if (marcarCompletada) {
        body.estado = 'completada'
      } else {
        body.progreso = progresoEdit
      }
      // Fecha de efecto: el backend la usa para colocar el avance en su semana.
      if (fechaAvance) body.fechaAvance = fechaAvance
      const res = await fetch('/api/tareas/mis-asignadas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      if (!res.ok) throw new Error()
      const cuando = fechaAvance && fechaAvance !== hoyStr
        ? ` · registrado al ${format(new Date(`${fechaAvance}T12:00:00`), "d 'de' MMMM", { locale: es })}`
        : ''
      toast({
        title: 'Avance actualizado',
        description: (marcarCompletada ? 'Tarea marcada como completada' : `${progresoEdit}%`) + cuando,
      })
      onActualizado()
      onClose()
    } catch {
      toast({ title: 'Error', description: 'No se pudo actualizar el avance', variant: 'destructive' })
    } finally {
      setGuardandoProgreso(false)
    }
  }

  const guardarHorasAprox = async () => {
    if (!tarea || !horasAprox || !descAprox.trim() || !fechaSeleccionada) {
      toast({ title: 'Completa todos los campos', variant: 'destructive' })
      return
    }
    const h = parseFloat(horasAprox)
    if (isNaN(h) || h <= 0) {
      toast({ title: 'Ingresa horas válidas', variant: 'destructive' })
      return
    }
    const fechaStr = format(fechaSeleccionada, 'yyyy-MM-dd')
    setGuardandoAprox(true)
    try {
      const res = await fetch('/api/horas-hombre/registrar-simple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha: fechaStr,
          horas: h,
          descripcion: descAprox.trim(),
          proyectoId: tarea.proyectoId,
          proyectoEdtId: tarea.proyectoEdtId ?? undefined,
          proyectoTareaId: tarea.id,
          elementoTipo: 'tarea'
        })
      })
      const json = await res.json()
      if (!res.ok) {
        toast({ title: 'Error', description: json.error || 'No se pudieron guardar las horas', variant: 'destructive' })
        return
      }
      toast({ title: `${h}h registradas correctamente` })
      setHorasAprox('')
      setDescAprox('')
      setMostrarFormAprox(false)
      cargarHoras()
      onActualizado()
    } catch {
      toast({ title: 'Error al registrar horas', variant: 'destructive' })
    } finally {
      setGuardandoAprox(false)
    }
  }

  if (!tarea) return null

  const progresoDisplay = marcarCompletada ? 100 : progresoEdit

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base pr-6">
            <Clock className="h-4 w-4 text-blue-600 shrink-0" />
            <span className="flex-1">{tarea.nombre}</span>
            {tarea.prioridad && (
              <Badge className={`${COLOR_PRIORIDAD[tarea.prioridad] ?? 'text-gray-600 bg-gray-100'} shrink-0 text-[10px]`}>
                {tarea.prioridad.toUpperCase()}
              </Badge>
            )}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            {tarea.proyectoNombre} / {tarea.edtNombre}
            {tarea.actividadNombre ? ` / ${tarea.actividadNombre}` : ''}
          </p>
        </DialogHeader>

        <div className="space-y-5 pt-1">
          {/* Ficha de la tarea — plegada: aquí se viene a mover el avance, no a leer datos */}
          <div className="rounded-lg border">
            <button
              type="button"
              onClick={() => setMostrarDetalle(v => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              <span className="flex items-center gap-1.5">
                <Info className="h-3.5 w-3.5" />
                Detalle de la tarea
              </span>
              <ChevronDown className={cn('h-4 w-4 transition-transform', mostrarDetalle && 'rotate-180')} />
            </button>

            {mostrarDetalle && (
              <div className="space-y-3 border-t px-3 py-3 text-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs font-medium text-gray-500">Fecha inicio</p>
                    <p>{tarea.fechaInicio ? format(new Date(tarea.fechaInicio), 'dd/MM/yyyy', { locale: es }) : '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500">Fecha fin</p>
                    <p>{tarea.fechaFin ? format(new Date(tarea.fechaFin), 'dd/MM/yyyy', { locale: es }) : '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500">Días restantes</p>
                    <p className={cn(
                      'font-semibold',
                      tarea.diasRestantes === undefined ? 'text-gray-400'
                        : tarea.diasRestantes < 0 ? 'text-red-600'
                        : tarea.diasRestantes <= 3 ? 'text-orange-600'
                        : 'text-green-600',
                    )}>
                      {tarea.diasRestantes ?? '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-gray-500">Eficiencia</p>
                    {(() => {
                      const ef = calcularEficiencia(tarea.horasPlan, tarea.horasReales, tarea.estado)
                      if (ef === null) return <p className="text-gray-400">— (al completar)</p>
                      const color = ef >= 100 ? 'text-green-600' : ef >= 80 ? 'text-yellow-600' : 'text-red-600'
                      return <p className={`font-semibold ${color}`}>{ef}%</p>
                    })()}
                  </div>
                </div>
                {tarea.descripcion && (
                  <div>
                    <p className="text-xs font-medium text-gray-500">Descripción</p>
                    <p className="text-sm">{tarea.descripcion}</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Resumen de horas */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg border bg-gray-50 px-3 py-2">
              <div className="text-lg font-bold text-gray-900">{tarea.horasPlan > 0 ? `${tarea.horasPlan}h` : '—'}</div>
              <div className="text-xs text-gray-500">Planificadas</div>
            </div>
            <div className="rounded-lg border bg-blue-50 px-3 py-2">
              <div className="text-lg font-bold text-blue-700">{totalHoras > 0 ? `${totalHoras}h` : `${tarea.horasReales}h`}</div>
              <div className="text-xs text-blue-500">Registradas</div>
            </div>
            <div className="rounded-lg border bg-gray-50 px-3 py-2">
              <div className={`text-lg font-bold ${tarea.horasPlan > 0 && tarea.horasReales > tarea.horasPlan ? 'text-red-600' : 'text-gray-900'}`}>
                {tarea.horasPlan > 0 ? `${Math.max(0, Math.round((tarea.horasPlan - tarea.horasReales) * 10) / 10)}h` : '—'}
              </div>
              <div className="text-xs text-gray-500">Restantes</div>
            </div>
          </div>

          {/* Tabla de registros */}
          {tarea.tipo === 'proyecto_tarea' && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium">Registros de horas</h3>
                <Button variant="ghost" size="sm" onClick={cargarHoras} disabled={loading} className="h-7 text-xs">
                  <RefreshCw className={`h-3 w-3 mr-1 ${loading ? 'animate-spin' : ''}`} />
                  Actualizar
                </Button>
              </div>

              {loading ? (
                <div className="flex items-center justify-center py-8 text-gray-400 text-sm">
                  <RefreshCw className="h-4 w-4 animate-spin mr-2" /> Cargando...
                </div>
              ) : registros.length > 0 ? (
                <div className="rounded-md border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50">
                        <TableHead className="text-xs">Fecha</TableHead>
                        <TableHead className="text-xs">Usuario</TableHead>
                        <TableHead className="text-xs text-right">Horas</TableHead>
                        <TableHead className="text-xs">Descripción</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {registros.map(r => (
                        <TableRow key={r.id}>
                          <TableCell className="text-xs whitespace-nowrap">
                            {format(new Date(r.fecha), 'dd MMM yyyy', { locale: es })}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5">
                              <div className="h-5 w-5 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                                <User className="h-3 w-3 text-blue-600" />
                              </div>
                              <span className="text-xs">{r.usuarioNombre}</span>
                              {r.usuarioId === userId && (
                                <Badge variant="outline" className="text-[10px] py-0 h-4 border-blue-200 text-blue-600">tú</Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-right font-medium">{r.horas}h</TableCell>
                          <TableCell className="text-xs text-gray-600 max-w-[200px] truncate" title={r.descripcion}>
                            {r.descripcion || <span className="text-gray-300">—</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="rounded-md border border-dashed p-4 text-center text-sm text-gray-400">
                  <Clock className="h-5 w-5 mx-auto mb-1 opacity-40" />
                  Sin registros de horas en el timesheet
                </div>
              )}

              {/* Horas aproximadas — solo si no hay registros y es owner */}
              {esOwner && sinRegistros && (
                <div className="mt-3">
                  {!mostrarFormAprox ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full text-xs border-dashed"
                      onClick={() => setMostrarFormAprox(true)}
                    >
                      <PlusCircle className="h-3.5 w-3.5 mr-1.5" />
                      Registrar horas aproximadas
                    </Button>
                  ) : (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-3">
                      <div className="flex items-center gap-1.5 text-xs text-amber-700 font-medium">
                        <AlertCircle className="h-3.5 w-3.5" />
                        Horas aproximadas — se guardan en el timesheet
                      </div>
                      {/* Mini calendario custom */}
                      <div className="space-y-2">
                        {(() => {
                          const hoy = new Date()
                          const año = mesCalendario.getFullYear()
                          const mes = mesCalendario.getMonth() // 0-indexed
                          // Primer día del mes (0=Dom...6=Sáb). Convertir a lunes-primero.
                          const primerDia = new Date(año, mes, 1).getDay()
                          const offset = primerDia === 0 ? 6 : primerDia - 1
                          const diasEnMes = new Date(año, mes + 1, 0).getDate()
                          const celdas: (number | null)[] = [
                            ...Array(offset).fill(null),
                            ...Array.from({ length: diasEnMes }, (_, i) => i + 1),
                          ]
                          while (celdas.length % 7 !== 0) celdas.push(null)
                          const selectedStr = fechaSeleccionada ? format(fechaSeleccionada, 'yyyy-MM-dd') : ''
                          const mesNombre = new Date(año, mes).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' })
                          return (
                            <div className="rounded-md border bg-white p-2 select-none">
                              {/* Navegación mes */}
                              <div className="flex items-center justify-between mb-1.5 px-1">
                                <button
                                  type="button"
                                  onClick={() => setMesCalendario(new Date(año, mes - 1, 1))}
                                  className="p-0.5 rounded hover:bg-gray-100"
                                >
                                  <ChevronLeft className="h-4 w-4 text-gray-500" />
                                </button>
                                <span className="text-xs font-medium capitalize">{mesNombre}</span>
                                <button
                                  type="button"
                                  onClick={() => setMesCalendario(new Date(año, mes + 1, 1))}
                                  disabled={año > hoy.getFullYear() || (año === hoy.getFullYear() && mes >= hoy.getMonth())}
                                  className="p-0.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-default"
                                >
                                  <ChevronRight className="h-4 w-4 text-gray-500" />
                                </button>
                              </div>
                              {/* Cabecera L M M J V S D */}
                              <div className="grid grid-cols-7">
                                {['L','M','M','J','V','S','D'].map((d, i) => (
                                  <div key={i} className="h-7 flex items-center justify-center text-[10px] font-medium text-gray-400">{d}</div>
                                ))}
                              </div>
                              {/* Días */}
                              <div className="grid grid-cols-7">
                                {celdas.map((dia, i) => {
                                  if (!dia) return <div key={i} className="h-8 w-8" />
                                  const dateStr = `${año}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
                                  const horas = horasMes[dateStr] ?? 0
                                  const esFuturo = new Date(año, mes, dia) > hoy
                                  const esSeleccionado = dateStr === selectedStr
                                  const isPartial = horas > 0 && horas < horasPorDia
                                  const isFull = horas >= horasPorDia
                                  return (
                                    <button
                                      key={i}
                                      type="button"
                                      disabled={esFuturo}
                                      onClick={() => { setFechaSeleccionada(new Date(año, mes, dia)); setHorasDia(null) }}
                                      className={cn(
                                        'h-8 w-8 mx-auto relative flex flex-col items-center justify-center rounded-full text-xs transition-colors',
                                        esFuturo ? 'text-gray-200 cursor-default' : 'hover:bg-gray-100',
                                        esSeleccionado ? 'bg-primary text-white hover:bg-primary' : 'text-gray-700'
                                      )}
                                    >
                                      <span className="leading-none">{dia}</span>
                                      {(isPartial || isFull) && (
                                        <span className={cn(
                                          'absolute bottom-0.5 h-1 w-1 rounded-full',
                                          isFull ? 'bg-red-400' : 'bg-amber-400',
                                          esSeleccionado && 'bg-white'
                                        )} />
                                      )}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )
                        })()}

                        {/* Leyenda */}
                        <div className="flex gap-3 text-[10px] text-gray-500">
                          <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />Con horas</span>
                          <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full bg-red-400" />Jornada completa</span>
                        </div>

                        {/* Fila: horas + indicador del día seleccionado */}
                        <div className="flex gap-3 items-start">
                          <div className="w-28 shrink-0">
                            <Label className="text-xs text-gray-600">Horas</Label>
                            <Input
                              type="number"
                              min="0.5"
                              step="0.5"
                              placeholder="8"
                              value={horasAprox}
                              onChange={e => setHorasAprox(e.target.value)}
                              className="h-8 text-xs mt-1"
                            />
                          </div>

                          <div className="flex-1 pt-5">
                            {loadingHorasDia ? (
                              <p className="text-[10px] text-gray-400 flex items-center gap-1">
                                <RefreshCw className="h-2.5 w-2.5 animate-spin" /> Consultando...
                              </p>
                            ) : horasDia ? (
                              <div className={`rounded px-2 py-1.5 text-[10px] flex items-center gap-1 ${
                                horasDia.horasDisponibles <= 0
                                  ? 'bg-red-50 text-red-600 border border-red-200'
                                  : horasDia.horasRegistradas > 0
                                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                    : 'bg-green-50 text-green-700 border border-green-200'
                              }`}>
                                <Info className="h-2.5 w-2.5 shrink-0" />
                                {horasDia.horasDisponibles <= 0
                                  ? `Ya tiene ${horasDia.horasRegistradas}h (jornada completa de ${horasDia.horasPorDia}h)`
                                  : horasDia.horasRegistradas > 0
                                    ? `${horasDia.horasRegistradas}h registradas — quedan ${horasDia.horasDisponibles}h`
                                    : `Sin horas registradas ese día`
                                }
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs text-gray-600">Descripción del trabajo</Label>
                        <Textarea
                          placeholder="Describe brevemente el trabajo realizado..."
                          value={descAprox}
                          onChange={e => setDescAprox(e.target.value)}
                          rows={2}
                          className="text-xs mt-1"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="h-7 text-xs"
                          onClick={guardarHorasAprox}
                          disabled={guardandoAprox}
                        >
                          {guardandoAprox
                            ? <RefreshCw className="h-3 w-3 mr-1 animate-spin" />
                            : <Save className="h-3 w-3 mr-1" />}
                          Guardar
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setMostrarFormAprox(false)}>
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Avance */}
          <div className={`rounded-lg border p-3 space-y-3 ${esOwner ? 'bg-emerald-50/50 border-emerald-200' : 'bg-gray-50 border-gray-200'}`}>
            <div className="flex items-center justify-between">
              <h3 className={`text-sm font-medium ${esOwner ? 'text-emerald-900' : 'text-gray-700'}`}>
                Avance de la tarea
              </h3>
              <span className={`text-sm font-semibold ${esOwner ? 'text-emerald-800' : 'text-gray-800'}`}>
                {progresoDisplay}%
              </span>
            </div>

            <div className="w-full bg-gray-200 rounded-full h-2">
              <div
                className={`h-2 rounded-full transition-all ${progresoDisplay === 100 ? 'bg-green-500' : esOwner ? 'bg-emerald-500' : 'bg-blue-500'}`}
                style={{ width: `${progresoDisplay}%` }}
              />
            </div>

            {esOwner ? (
              <div className="space-y-2">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={progresoDisplay}
                  disabled={marcarCompletada}
                  onChange={e => setProgresoEdit(parseInt(e.target.value, 10))}
                  className="w-full accent-emerald-600 disabled:opacity-40"
                />
                <label className="flex items-center gap-2 text-xs text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={marcarCompletada}
                    onChange={e => setMarcarCompletada(e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <CheckCircle className="h-3.5 w-3.5" />
                  Marcar como completada (100%)
                </label>

                {/* Fecha a la que pertenece el avance. Va prellenada con el último día en
                    que esta persona imputó horas a la tarea: si actualizas el jueves lo que
                    hiciste el martes, el avance debe contar en la semana del martes. */}
                <div className="pt-2 border-t border-emerald-200/60 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="fecha-avance" className="text-xs text-emerald-900">
                      ¿De qué día es este avance?
                    </Label>
                    <Input
                      id="fecha-avance"
                      type="date"
                      max={format(new Date(), 'yyyy-MM-dd')}
                      value={fechaAvance}
                      onChange={e => setFechaAvance(e.target.value)}
                      className="h-7 w-36 text-xs"
                    />
                  </div>
                  <p className="text-[11px] text-emerald-800/80">
                    {fechaSugerida && fechaAvance === fechaSugerida && fechaSugerida !== hoyStr
                      ? `Sugerida: es el último día que registraste horas en esta tarea.`
                      : fechaAvance === hoyStr
                        ? 'Hoy. Cámbialo si el trabajo se hizo otro día.'
                        : 'Determina en qué semana entra el avance en la curva S.'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-gray-500">Solo el responsable puede modificar el avance.</p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t">
          <Button variant="outline" size="sm" onClick={onClose}>Cerrar</Button>
          <Link
            href={`/mi-trabajo/timesheet?tareaId=${tarea.id}&proyectoId=${tarea.proyectoId}${tarea.proyectoEdtId ? `&edtId=${tarea.proyectoEdtId}` : ''}&tipo=${tarea.tipo}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="outline" size="sm" title="Registrar horas con detalle (nueva pestaña)">
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Registrar horas
            </Button>
          </Link>
          {esOwner && (
            <Button
              size="sm"
              onClick={guardarProgreso}
              disabled={guardandoProgreso}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {guardandoProgreso
                ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                : <Save className="h-3.5 w-3.5 mr-1.5" />}
              Guardar avance
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
