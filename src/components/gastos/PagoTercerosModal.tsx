'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Loader2, Users, DollarSign, AlertTriangle, ShieldAlert, QrCode, Clock, CheckCircle2, ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import {
  previsualizarPagoTerceros,
  crearPagoTerceros,
  type LineaPagoTercero,
  type EstadoAsistenciaDia,
  type HojaCreadaPagoTercero,
} from '@/lib/services/hojaDeGastos'

interface PagoTercerosModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}

interface LineaEditable extends LineaPagoTercero {
  incluido: boolean
  /** Cómo venía marcado al calcular: se restaura al volver a marcar a la persona. */
  incluidoPorDefecto: boolean
  monto: number
}

const claveLinea = (l: Pick<LineaPagoTercero, 'usuarioId' | 'proyectoId' | 'fecha'>) =>
  `${l.usuarioId}::${l.proyectoId}::${l.fecha}`
const claveGrupo = (l: Pick<LineaPagoTercero, 'usuarioId' | 'proyectoId'>) => `${l.usuarioId}::${l.proyectoId}`

// Cómo se ve cada estado de asistencia frente a las horas de tarea: el marcaje
// (QR) es una fuente independiente de la persona que carga horas de tarea, y
// pueden no coincidir — esto es para que la persona que liquida lo vea y decida,
// no para bloquear nada automáticamente.
const ASISTENCIA_INFO: Record<EstadoAsistenciaDia, { label: string; className: string; icon: typeof QrCode }> = {
  completo: { label: 'con marcaje', className: 'text-emerald-700 border-emerald-300 bg-emerald-50', icon: QrCode },
  sin_ingreso: { label: 'sin ingreso marcado', className: 'text-amber-700 border-amber-300 bg-amber-50', icon: AlertTriangle },
  sin_salida: { label: 'jornada sin cerrar', className: 'text-amber-700 border-amber-300 bg-amber-50', icon: AlertTriangle },
  sin_marcaje: { label: 'sin ningún marcaje', className: 'text-red-700 border-red-300 bg-red-50', icon: ShieldAlert },
  sin_sesion: { label: 'sin sesión de asistencia', className: 'text-slate-600 border-slate-300 bg-slate-50', icon: ShieldAlert },
}

function formatFechaCorta(fecha: string) {
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'short', day: '2-digit', month: 'short' })
}

function formatFechaCompacta(fecha: string) {
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
}

// Mismo texto que generaría el servidor si se deja en blanco — se muestra ya
// escrito (no como placeholder) para que la persona vea exactamente qué va a
// quedar y lo edite si hace falta, en vez de adivinar qué pasa si no toca nada.
function descripcionSugerida(dias: LineaEditable[]): string {
  const primero = dias[0]
  const fechas = dias.map((d) => d.fecha).sort()
  const totalDias = Math.round(dias.reduce((s, d) => s + d.dias, 0) * 100) / 100
  return `Honorarios ${primero.nombre} — ${primero.proyectoCodigo} — ${fechas.map(formatFechaCompacta).join(', ')} (${totalDias}d) — Adjuntar Recibo por Honorarios`
}

// Primer y último día del mes calendario en curso, en formato YYYY-MM-DD —
// el rango más común para liquidar (quincena/mes).
function rangoMesActual() {
  const hoy = new Date()
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), 1)
  const fin = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  return { desde: iso(inicio), hasta: iso(fin) }
}

export function PagoTercerosModal({ open, onOpenChange, onCreated }: PagoTercerosModalProps) {
  const [paso, setPaso] = useState<'periodo' | 'resumen' | 'listo'>('periodo')
  const [{ desde, hasta }, setRango] = useState(rangoMesActual())
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [lineas, setLineas] = useState<LineaEditable[]>([])
  const [descripciones, setDescripciones] = useState<Record<string, string>>({})
  const [descripcionesTocadas, setDescripcionesTocadas] = useState<Set<string>>(new Set())
  const [creando, setCreando] = useState(false)
  const [hojasCreadas, setHojasCreadas] = useState<HojaCreadaPagoTercero[]>([])

  const abrirPreview = async () => {
    if (!desde || !hasta) {
      toast.error('Selecciona el rango de fechas')
      return
    }
    if (desde > hasta) {
      toast.error('La fecha desde no puede ser posterior a la fecha hasta')
      return
    }
    try {
      setLoadingPreview(true)
      const { lineas: data } = await previsualizarPagoTerceros({ fechaDesde: desde, fechaHasta: hasta })
      if (data.length === 0) {
        toast.info('No hay días de terceros por pagar en ese rango')
        return
      }
      // Provisionales (jornada sin aprobar): marcados solo si tienen ingreso y
      // salida; si falta algún marcaje, sin marcar para que se decida a mano.
      const editables = data.map((l) => {
        const incluido = !l.provisional || (l.estadoAsistencia === 'completo' && !l.mismoDiaEn)
        return { ...l, incluido, incluidoPorDefecto: incluido, monto: l.subtotal }
      })
      setLineas(editables)
      // Prellenar la descripción sugerida por cada grupo persona+proyecto.
      const porGrupo = new Map<string, LineaEditable[]>()
      for (const l of editables) {
        const k = claveGrupo(l)
        if (!porGrupo.has(k)) porGrupo.set(k, [])
        porGrupo.get(k)!.push(l)
      }
      const desc: Record<string, string> = {}
      for (const [k, dias] of porGrupo) {
        const incluidos = dias.filter((d) => d.incluido)
        desc[k] = descripcionSugerida(incluidos.length ? incluidos : dias)
      }
      setDescripciones(desc)
      setPaso('resumen')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al calcular la liquidación')
    } finally {
      setLoadingPreview(false)
    }
  }

  const actualizarMonto = (key: string, monto: number) => {
    setLineas((prev) => prev.map((l) => (claveLinea(l) === key ? { ...l, monto } : l)))
  }

  // Mientras el usuario no haya escrito su propio texto en la descripción de
  // un grupo, se recalcula sola con los días que van quedando marcados — así
  // "14, 21, 22, 24 jul" pasa a "14 jul" en cuanto desmarcas el resto. En
  // cuanto la edita a mano (actualizarDescripcion), se congela: no se vuelve
  // a pisar aunque siga marcando/desmarcando días de ese grupo.
  const refrescarDescripciones = (next: LineaEditable[], grupoKeys: Set<string>) => {
    const cambios: Record<string, string> = {}
    for (const grupoKey of grupoKeys) {
      if (descripcionesTocadas.has(grupoKey)) continue
      const diasIncluidos = next.filter((l) => claveGrupo(l) === grupoKey && l.incluido)
      if (diasIncluidos.length > 0) cambios[grupoKey] = descripcionSugerida(diasIncluidos)
    }
    if (Object.keys(cambios).length > 0) setDescripciones((prevDesc) => ({ ...prevDesc, ...cambios }))
  }

  const toggleIncluido = (key: string) => {
    setLineas((prev) => {
      const next = prev.map((l) => (claveLinea(l) === key ? { ...l, incluido: !l.incluido } : l))
      const linea = next.find((l) => claveLinea(l) === key)
      if (linea) refrescarDescripciones(next, new Set([claveGrupo(linea)]))
      return next
    })
  }

  // Marca/desmarca a una persona entera (todos sus días y proyectos). Al volver
  // a marcarla se restaura lo que venía marcado por defecto, no todo: los días
  // sin marcaje o duplicados siguen sin marcar.
  const togglePersona = (usuarioId: string) => {
    setLineas((prev) => {
      const suyas = prev.filter((l) => l.usuarioId === usuarioId)
      const algunoIncluido = suyas.some((l) => l.incluido)
      const hayDefecto = suyas.some((l) => l.incluidoPorDefecto)
      const next = prev.map((l) =>
        l.usuarioId !== usuarioId
          ? l
          : { ...l, incluido: algunoIncluido ? false : hayDefecto ? l.incluidoPorDefecto : true }
      )
      refrescarDescripciones(next, new Set(suyas.map(claveGrupo)))
      return next
    })
  }

  const actualizarDescripcion = (grupoKey: string, texto: string) => {
    setDescripciones((prev) => ({ ...prev, [grupoKey]: texto }))
    setDescripcionesTocadas((prev) => (prev.has(grupoKey) ? prev : new Set(prev).add(grupoKey)))
  }

  const submit = async () => {
    const seleccionadas = lineas.filter((l) => l.incluido)
    if (seleccionadas.length === 0) {
      toast.error('Selecciona al menos un día')
      return
    }
    try {
      setCreando(true)
      const resultado = await crearPagoTerceros({
        fechaDesde: desde,
        fechaHasta: hasta,
        dias: seleccionadas.map((l) => ({ usuarioId: l.usuarioId, proyectoId: l.proyectoId, fecha: l.fecha, monto: l.monto })),
        descripciones,
      })
      if (resultado.omitidas.length > 0) {
        toast.warning(`${resultado.omitidas.length} día(s) ya se habían liquidado en otra hoja y se omitieron`)
      }
      toast.success(`${resultado.hojas.length} liquidación${resultado.hojas.length !== 1 ? 'es' : ''} creada${resultado.hojas.length !== 1 ? 's' : ''} y enviada${resultado.hojas.length !== 1 ? 's' : ''}`)
      setHojasCreadas(resultado.hojas)
      onCreated()
      setPaso('listo')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error al crear la liquidación')
    } finally {
      setCreando(false)
    }
  }

  const resetAlCerrar = (v: boolean) => {
    if (creando) return
    onOpenChange(v)
    if (!v) {
      setPaso('periodo')
      setLineas([])
      setDescripciones({})
      setDescripcionesTocadas(new Set())
      setHojasCreadas([])
    }
  }

  const totalGeneral = lineas.filter((l) => l.incluido).reduce((sum, l) => sum + (Number(l.monto) || 0), 0)
  const personasSinTarifa = new Set(lineas.filter((l) => l.sinTarifa).map((l) => l.usuarioId)).size
  const diasConProblema = lineas.filter((l) => !l.provisional && l.estadoAsistencia !== 'completo').length
  // Pago provisional: días cuya jornada de campo aún no está aprobada.
  const provisionalesIncluidos = lineas.filter((l) => l.provisional && l.incluido)
  const jornadasPorCerrar = useMemo(() => {
    const m = new Map<string, Set<string>>() // supervisor → días
    for (const l of lineas.filter((x) => x.provisional)) {
      const s = l.supervisorNombre ?? 'Sin supervisor'
      if (!m.has(s)) m.set(s, new Set())
      m.get(s)!.add(`${l.proyectoCodigo} ${formatFechaCompacta(l.fecha)}`)
    }
    return [...m.entries()]
  }, [lineas])

  // Subtotal por trabajador (suma todos sus días marcados, sin importar en
  // cuántos proyectos — si alguien trabajó en 2, se cuenta igual una vez, ya
  // que ambos proyectos terminan en la MISMA hoja de esa persona).
  const subtotalesPorUsuario = useMemo(() => {
    const map = new Map<string, number>()
    for (const l of lineas) {
      if (!l.incluido) continue
      map.set(l.usuarioId, (map.get(l.usuarioId) ?? 0) + (Number(l.monto) || 0))
    }
    return map
  }, [lineas])

  // Cabeceras por persona+proyecto, para no repetir nombre y código en cada
  // fila de día — las líneas ya vienen ordenadas por nombre/fecha del backend.
  // `esUltimoDeUsuario` marca dónde pintar el subtotal: al cierre del bloque
  // de esa persona (después de su último proyecto/día), no de cada proyecto.
  const conCabeceras = useMemo(() => {
    let anteriorGrupo = ''
    return lineas.map((l, i) => {
      const grupoKey = claveGrupo(l)
      const esNuevoGrupo = grupoKey !== anteriorGrupo
      anteriorGrupo = grupoKey
      const anterior = lineas[i - 1]
      const esPrimeroDeUsuario = !anterior || anterior.usuarioId !== l.usuarioId
      const siguiente = lineas[i + 1]
      const esUltimoDeUsuario = !siguiente || siguiente.usuarioId !== l.usuarioId
      return { linea: l, esNuevoGrupo, esPrimeroDeUsuario, esUltimoDeUsuario, grupoKey }
    })
  }, [lineas])

  // Días marcados / total por persona, para el check de la persona entera.
  const diasPorUsuario = useMemo(() => {
    const map = new Map<string, { incluidos: number; total: number }>()
    for (const l of lineas) {
      const d = map.get(l.usuarioId) ?? { incluidos: 0, total: 0 }
      d.total++
      if (l.incluido) d.incluidos++
      map.set(l.usuarioId, d)
    }
    return map
  }, [lineas])

  return (
    <Dialog open={open} onOpenChange={resetAlCerrar}>
      <DialogContent className="sm:max-w-2xl flex flex-col max-h-[90vh]">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-teal-600" />
            Pago a terceros
          </DialogTitle>
          <DialogDescription>
            {paso === 'periodo' &&
              'Elige el periodo a liquidar. Se junta un día por línea, con las horas de tarea y el marcaje de asistencia de esa jornada.'}
            {paso === 'resumen' &&
              'El dinero va directo a la cuenta de cada persona: se crea una liquidación independiente por persona (una línea por cada proyecto en el que trabajó). Revisa el marcaje, desmarca lo que no corresponda, y ajusta monto o descripción antes de enviar.'}
            {paso === 'listo' && 'Listo. Cada liquidación sigue su propio flujo de aprobación y depósito a partir de aquí.'}
          </DialogDescription>
        </DialogHeader>

        {paso === 'periodo' && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Desde</Label>
                <Input type="date" value={desde} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} disabled={loadingPreview} />
              </div>
              <div className="space-y-1.5">
                <Label>Hasta</Label>
                <Input type="date" value={hasta} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} disabled={loadingPreview} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Se incluyen las horas aprobadas que no se hayan pagado. Admin, gerente y coordinador ven además los días
              con la jornada sin cerrar o sin aprobar (pago provisional por asistencia, con aviso).
            </p>
          </div>
        )}

        {paso === 'resumen' && (
          <div className="space-y-3 overflow-y-auto pr-1">
            {personasSinTarifa > 0 && (
              <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {personasSinTarifa} persona{personasSinTarifa !== 1 && 's'} sin tarifa/día cargada en /rrhh/personal — su monto sale en 0, cárgalo a mano o edítalo ahí primero.
              </div>
            )}
            {jornadasPorCerrar.length > 0 && (
              <div className="space-y-1 rounded-md border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-orange-800">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Pago provisional: {provisionalesIncluidos.length} día(s) marcados con la jornada de campo SIN aprobar
                </p>
                <p>
                  Se pagan como <strong>día completo</strong> según el marcaje de asistencia. Cuando la jornada se apruebe,
                  esas horas saldrán ya pagadas con esta liquidación. Falta cerrar/aprobar:
                </p>
                <ul className="list-disc pl-5">
                  {jornadasPorCerrar.map(([sup, dias]) => (
                    <li key={sup}><strong>{sup}</strong>: {[...dias].join(', ')}</li>
                  ))}
                </ul>
              </div>
            )}
            {diasConProblema > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {diasConProblema} día{diasConProblema !== 1 && 's'} con horas de tarea pero sin marcaje completo — revisa si corresponde pagarlo antes de confirmar.
              </div>
            )}
            <div className="space-y-2">
              {conCabeceras.map(({ linea: l, esNuevoGrupo, esPrimeroDeUsuario, esUltimoDeUsuario, grupoKey }) => {
                const key = claveLinea(l)
                const info = ASISTENCIA_INFO[l.estadoAsistencia]
                const Icono = info.icon
                const persona = diasPorUsuario.get(l.usuarioId) ?? { incluidos: 0, total: 0 }
                const personaFuera = persona.incluidos === 0
                const cabeceraPersona = esPrimeroDeUsuario && (
                  <div className={`mt-4 flex items-center gap-2.5 rounded-md border px-2.5 py-2 ${personaFuera ? 'bg-muted/40' : 'bg-teal-50/60 border-teal-200'}`}>
                    <Checkbox
                      checked={personaFuera ? false : persona.incluidos === persona.total ? true : 'indeterminate'}
                      onCheckedChange={() => togglePersona(l.usuarioId)}
                      disabled={creando}
                      aria-label={`Pagar a ${l.nombre}`}
                    />
                    <span className={`text-sm font-semibold ${personaFuera ? 'text-muted-foreground line-through' : ''}`}>{l.nombre}</span>
                    <span className="ml-auto text-xs text-muted-foreground">
                      {personaFuera ? 'no se paga ahora' : `${persona.incluidos} de ${persona.total} día${persona.total !== 1 ? 's' : ''}`}
                    </span>
                  </div>
                )
                // Persona desmarcada entera: solo su cabecera, sin días ni descripción.
                if (personaFuera) return esPrimeroDeUsuario ? <div key={key}>{cabeceraPersona}</div> : null
                return (
                  <div key={key}>
                    {cabeceraPersona}
                    {esNuevoGrupo && (
                      <div className="mt-2 mb-1.5 space-y-1 pl-1">
                        <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                          Proyecto
                          <Badge variant="outline" className="text-[10px]">{l.proyectoCodigo}</Badge>
                        </div>
                        <Textarea
                          value={descripciones[grupoKey] ?? ''}
                          onChange={(e) => actualizarDescripcion(grupoKey, e.target.value)}
                          disabled={creando}
                          rows={2}
                          className="text-xs resize-none"
                          placeholder="Descripción de esta línea (se le indicará a la persona qué Recibo por Honorarios adjuntar)"
                        />
                      </div>
                    )}
                    <div className={`border rounded-md p-2.5 flex items-start gap-3 ${l.provisional ? 'border-orange-300 bg-orange-50/40' : ''} ${l.incluido ? '' : 'opacity-50'}`}>
                      <Checkbox checked={l.incluido} onCheckedChange={() => toggleIncluido(key)} disabled={creando} className="mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-medium capitalize">{formatFechaCorta(l.fecha)}</span>
                          {l.sinTarifa && (
                            <Badge variant="outline" className="text-[10px] gap-1 text-amber-600 border-amber-300">
                              sin tarifa
                            </Badge>
                          )}
                          {l.provisional ? (
                            <Badge variant="outline" className="text-[10px] gap-1 text-orange-700 border-orange-300 bg-orange-50">
                              <AlertTriangle className="h-3 w-3" />
                              jornada {l.jornadaEstado === 'pendiente' ? 'sin aprobar' : 'sin cerrar'}
                            </Badge>
                          ) : null}
                          {l.mismoDiaEn && (
                            <Badge variant="outline" className="text-[10px] gap-1 text-red-700 border-red-300 bg-red-50">
                              <ShieldAlert className="h-3 w-3" />
                              ya cobra este día en {l.mismoDiaEn}
                            </Badge>
                          )}
                          <Badge variant="outline" className={`text-[10px] gap-1 ${info.className}`}>
                            <Icono className="h-3 w-3" />
                            {l.provisional && l.estadoAsistencia === 'sin_salida' ? 'sin salida marcada' : info.label}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5 flex items-center gap-3 flex-wrap">
                          <span>
                            {l.provisional ? 'día completo (provisional)' : `${l.horas}h tarea`} · {l.dias}d × {l.tarifaDia ?? 0} {l.monedaTarifa} = S/ {l.subtotal.toFixed(2)}
                            {l.monto !== l.subtotal && <span className="text-teal-700 font-medium"> (editado)</span>}
                          </span>
                          {(l.horaIngreso || l.horaSalida) && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {l.horaIngreso ?? '—'} a {l.horaSalida ?? '—'}
                              {l.horasMarcadas != null && ` (${l.horasMarcadas}h marcadas)`}
                            </span>
                          )}
                        </div>
                      </div>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={l.monto}
                        onChange={(e) => actualizarMonto(key, Number(e.target.value))}
                        disabled={creando || !l.incluido}
                        className="w-28 shrink-0"
                      />
                    </div>
                    {esUltimoDeUsuario && (
                      <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground pt-1 pr-1">
                        Subtotal {l.nombre}:
                        <span className="font-semibold text-foreground">
                          S/ {(subtotalesPorUsuario.get(l.usuarioId) ?? 0).toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
              <span className="flex items-center gap-1.5 text-muted-foreground font-normal">
                <Users className="h-3.5 w-3.5" />
                {lineas.filter((l) => l.incluido).length} de {lineas.length} días · {subtotalesPorUsuario.size} persona{subtotalesPorUsuario.size !== 1 && 's'}
              </span>
              <span>Total S/ {totalGeneral.toFixed(2)}</span>
            </div>
          </div>
        )}

        {paso === 'listo' && (
          <div className="space-y-2 py-2">
            {hojasCreadas.map((h) => (
              <Link
                key={h.id}
                href={`/gastos/mis-requerimientos/${h.id}`}
                onClick={() => resetAlCerrar(false)}
                className="flex items-center justify-between gap-3 border rounded-md p-3 hover:bg-muted transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{h.nombre}</div>
                    <div className="text-xs text-muted-foreground">{h.numero}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-semibold">S/ {h.total.toFixed(2)}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
              </Link>
            ))}
          </div>
        )}

        <DialogFooter className="shrink-0 pt-2">
          {paso === 'resumen' && (
            <Button variant="outline" onClick={() => setPaso('periodo')} disabled={creando}>
              Atrás
            </Button>
          )}
          {paso !== 'listo' && (
            <Button variant="outline" onClick={() => resetAlCerrar(false)} disabled={creando || loadingPreview}>
              Cancelar
            </Button>
          )}
          {paso === 'periodo' && (
            <Button onClick={abrirPreview} disabled={loadingPreview} className="bg-teal-600 hover:bg-teal-700">
              {loadingPreview && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Calcular
            </Button>
          )}
          {paso === 'resumen' && (
            <Button onClick={submit} disabled={creando} className="bg-teal-600 hover:bg-teal-700">
              {creando && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Crear y enviar
            </Button>
          )}
          {paso === 'listo' && (
            <Button onClick={() => resetAlCerrar(false)} className="bg-teal-600 hover:bg-teal-700">
              Cerrar
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
