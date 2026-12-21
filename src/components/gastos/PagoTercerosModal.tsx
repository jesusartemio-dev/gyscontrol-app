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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import SelectorAsignacion, { type AsignacionValue } from '@/components/shared/SelectorAsignacion'
import { Loader2, Users, DollarSign, AlertTriangle, ShieldAlert, QrCode, Clock, CheckCircle2, ArrowRight, Plus, X, PenLine, Building2, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import {
  previsualizarPagoTerceros,
  crearPagoTerceros,
  type LineaPagoTercero,
  type EstadoAsistenciaDia,
  type HojaCreadaPagoTercero,
  type TerceroActivo,
  type DiaManualPagoTercero,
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

/** Día agregado a mano (capacitación…), con lo necesario para mostrarlo. */
interface DiaManual extends DiaManualPagoTercero {
  id: string
  nombre: string
  destino: string
}

interface FormManual {
  /** null = hay que elegir a la persona (botón de abajo, "otra persona"). */
  usuarioFijo: string | null
  usuarioId: string
  fecha: string
  asignacion: AsignacionValue
  destino: string
  monto: string
  motivo: string
}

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

// Los montos se escriben, no se suben de a un centavo: las flechitas del input
// numérico solo estorban al corregir una cifra. Se van, pero el campo sigue
// siendo `number` (teclado numérico en el celular, y el punto decimal entra).
const SIN_FLECHAS =
  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'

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
/**
 * Deja el nombre de una tarea en la actividad en limpio. Los nombres de
 * cronograma traen delante el equipo o tramo ("Bomba - ", "T1-D2112 - ") y
 * detrás el tag del instrumento ("(Nivel) LT-005"): eso le dice al supervisor
 * dónde fue, pero en un Recibo por Honorarios sobra.
 */
function limpiarActividad(nombre: string): string {
  let t = nombre.trim()
  const guion = t.indexOf(' - ')
  if (guion > 0 && guion <= 24) t = t.slice(guion + 3)
  t = t.replace(/\([^)]*\)/g, ' ')
  t = t.replace(/\b[A-Z]{1,4}-?\d{2,}[A-Z0-9/\-]*\b/g, ' ')
  t = t.replace(/\s+/g, ' ').replace(/^[\s\-–—.,;:]+|[\s\-–—.,;:]+$/g, '')
  // Los nombres de cronograma vienen en Mayúscula Inicial Por Palabra; dentro
  // de una frase eso se lee mal. Se bajan todas menos las siglas (NEXA, FO,
  // MCC) y lo que lleva número (320K, Tramo12).
  return t
    .split(' ')
    .map((w) => (/\d/.test(w) || w === w.toUpperCase() ? w : w.toLowerCase()))
    .join(' ')
}

/** Actividades distintas, en limpio y acotadas: una semana puede traer quince. */
function resumirActividades(nombres: string[], max = 4): { lista: string[]; hayMas: boolean } {
  const vistas = new Map<string, string>()
  for (const n of nombres) {
    const limpio = limpiarActividad(n)
    if (!limpio) continue
    const k = limpio.toLowerCase()
    if (!vistas.has(k)) vistas.set(k, limpio)
  }
  const todas = [...vistas.values()]
  return { lista: todas.slice(0, max), hayMas: todas.length > max }
}

/** "CJM50 y CJM52", "CJM43, CJM50 y CJM52". */
function enumerar(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * El texto que la persona copia en su Recibo por Honorarios. Describe EL
 * TRABAJO, no la liquidación: sale de las tareas de sus jornadas y termina
 * enumerando los proyectos. Antes decía "Honorarios Fulano — CJM50 — 16, 18,
 * 19 dic — Adjuntar Recibo por Honorarios", que no le sirve a nadie para
 * emitir el recibo.
 */
function descripcionSugerida(dias: LineaEditable[]): string {
  const proyectos = [...new Set(dias.map((d) => d.proyectoCodigo))].sort()
  const preposicion = proyectos.length > 1 ? 'para los proyectos' : 'para el proyecto'
  const { lista, hayMas } = resumirActividades(dias.flatMap((d) => d.actividades ?? []))
  if (lista.length === 0) {
    const fechas = dias.map((d) => d.fecha).sort().map(formatFechaCompacta)
    return `Servicios prestados ${preposicion} ${enumerar(proyectos)} — ${enumerar(fechas)}`
  }
  const texto = hayMas ? `${lista.join(', ')} y otros trabajos` : enumerar(lista)
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)} ${preposicion} ${enumerar(proyectos)}`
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
  const [paso, setPaso] = useState<'periodo' | 'resumen' | 'confirmar' | 'listo'>('periodo')
  const [{ desde, hasta }, setRango] = useState(rangoMesActual())
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [lineas, setLineas] = useState<LineaEditable[]>([])
  const [descripciones, setDescripciones] = useState<Record<string, string>>({})
  const [descripcionesTocadas, setDescripcionesTocadas] = useState<Set<string>>(new Set())
  const [creando, setCreando] = useState(false)
  const [hojasCreadas, setHojasCreadas] = useState<HojaCreadaPagoTercero[]>([])
  const [terceros, setTerceros] = useState<TerceroActivo[]>([])
  const [manuales, setManuales] = useState<DiaManual[]>([])
  const [formManual, setFormManual] = useState<FormManual | null>(null)
  const [oficinaSinHoras, setOficinaSinHoras] = useState<Array<{ usuarioId: string; nombre: string; fecha: string }>>([])
  const puedeManual = terceros.length > 0

  const abrirFormManual = (usuarioId: string | null) => {
    const t = usuarioId ? terceros.find((x) => x.usuarioId === usuarioId) : undefined
    setFormManual({
      usuarioFijo: usuarioId,
      usuarioId: usuarioId ?? '',
      fecha: hasta,
      asignacion: { proyectoId: null, centroCostoId: null },
      destino: '',
      monto: t?.tarifaDiaPEN ? String(t.tarifaDiaPEN) : '',
      motivo: '',
    })
  }

  const agregarManual = () => {
    if (!formManual) return
    const f = formManual
    const t = terceros.find((x) => x.usuarioId === f.usuarioId)
    const monto = Number(f.monto)
    if (!t) return toast.error('Elige a la persona')
    if (!f.fecha) return toast.error('Pon la fecha')
    if (!f.asignacion.proyectoId && !f.asignacion.centroCostoId) return toast.error('Elige a qué se carga (proyecto o centro de costo)')
    if (!Number.isFinite(monto) || monto <= 0) return toast.error('El monto debe ser mayor a 0')
    if (!f.motivo.trim()) return toast.error('Escribe el motivo (ej. Capacitación SCTR)')
    if (f.asignacion.proyectoId) {
      const choca =
        lineas.some((l) => l.incluido && l.usuarioId === t.usuarioId && l.proyectoId === f.asignacion.proyectoId && l.fecha === f.fecha) ||
        manuales.some((m) => m.usuarioId === t.usuarioId && m.proyectoId === f.asignacion.proyectoId && m.fecha === f.fecha)
      if (choca) return toast.error('Ese día ya se le paga en ese proyecto en esta liquidación')
    }
    setManuales((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${prev.length}`,
        usuarioId: t.usuarioId,
        nombre: t.nombre,
        fecha: f.fecha,
        proyectoId: f.asignacion.proyectoId,
        centroCostoId: f.asignacion.centroCostoId,
        destino: f.destino || 'Sin nombre',
        monto,
        motivo: f.motivo.trim(),
      },
    ])
    setFormManual(null)
  }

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
      const { lineas: data, terceros: tercerosActivos = [], oficinaSinHoras: sinHoras = [] } =
        await previsualizarPagoTerceros({ fechaDesde: desde, fechaHasta: hasta })
      setOficinaSinHoras(sinHoras)
      // Sin días de jornada igual se puede seguir si se pueden agregar días manuales.
      if (data.length === 0 && tercerosActivos.length === 0) {
        toast.info('No hay días de terceros por pagar en ese rango')
        return
      }
      setTerceros(tercerosActivos)
      setManuales([])
      setFormManual(null)
      // Provisionales (jornada sin aprobar): marcados solo si tienen ingreso y
      // salida; si falta algún marcaje, sin marcar para que se decida a mano.
      const editables = data.map((l) => {
        // Provisionales y días de oficina se pagan por el marcaje: marcados solo
        // si tienen ingreso y salida.
        const porMarcaje = l.provisional || l.tipoDia === 'oficina'
        // Ya cobra ese día en otro proyecto: nunca sale marcado.
        const incluido = !l.mismoDiaEn && (!porMarcaje || l.estadoAsistencia === 'completo')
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
      // La descripción es de la PERSONA, no de cada proyecto: es lo que va a
      // copiar en su recibo, y ahí los proyectos se enumeran dentro del texto.
      // Se guarda igual bajo cada grupo persona+proyecto porque la liquidación
      // sigue creando una línea por proyecto.
      const porPersonaDesc = new Map<string, LineaEditable[]>()
      for (const l of editables) {
        if (!porPersonaDesc.has(l.usuarioId)) porPersonaDesc.set(l.usuarioId, [])
        porPersonaDesc.get(l.usuarioId)!.push(l)
      }
      const desc: Record<string, string> = {}
      for (const [, dias] of porPersonaDesc) {
        const incluidos = dias.filter((d) => d.incluido)
        const texto = descripcionSugerida(incluidos.length ? incluidos : dias)
        for (const k of new Set((incluidos.length ? incluidos : dias).map(claveGrupo))) desc[k] = texto
      }
      for (const [k] of porGrupo) desc[k] ??= ''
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
  const refrescarDescripciones = (next: LineaEditable[], usuarioIds: Set<string>) => {
    const cambios: Record<string, string> = {}
    for (const usuarioId of usuarioIds) {
      if (descripcionesTocadas.has(usuarioId)) continue
      const diasIncluidos = next.filter((l) => l.usuarioId === usuarioId && l.incluido)
      if (diasIncluidos.length === 0) continue
      const texto = descripcionSugerida(diasIncluidos)
      for (const k of new Set(diasIncluidos.map(claveGrupo))) cambios[k] = texto
    }
    if (Object.keys(cambios).length > 0) setDescripciones((prevDesc) => ({ ...prevDesc, ...cambios }))
  }

  const toggleIncluido = (key: string) => {
    setLineas((prev) => {
      const next = prev.map((l) => (claveLinea(l) === key ? { ...l, incluido: !l.incluido } : l))
      const linea = next.find((l) => claveLinea(l) === key)
      if (linea) refrescarDescripciones(next, new Set([linea.usuarioId]))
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

  /** Un texto por persona, replicado en cada línea (proyecto) suya. */
  const actualizarDescripcion = (usuarioId: string, texto: string) => {
    const grupoKeys = new Set(lineas.filter((l) => l.usuarioId === usuarioId).map(claveGrupo))
    setDescripciones((prev) => {
      const next = { ...prev }
      for (const k of grupoKeys) next[k] = texto
      return next
    })
    setDescripcionesTocadas((prev) => (prev.has(usuarioId) ? prev : new Set(prev).add(usuarioId)))
  }

  /** Lo que impide seguir, igual antes de revisar que antes de crear. */
  const motivoParaNoSeguir = () => {
    if (lineas.filter((l) => l.incluido).length === 0 && manuales.length === 0) {
      return 'Selecciona al menos un día'
    }
    if (formManual) return 'Termina de agregar el día manual (o cancélalo) antes de seguir'
    return null
  }

  const irAConfirmar = () => {
    const problema = motivoParaNoSeguir()
    if (problema) {
      toast.error(problema)
      return
    }
    setPaso('confirmar')
  }

  const submit = async () => {
    const problema = motivoParaNoSeguir()
    if (problema) {
      toast.error(problema)
      return
    }
    const seleccionadas = lineas.filter((l) => l.incluido)
    try {
      setCreando(true)
      const resultado = await crearPagoTerceros({
        fechaDesde: desde,
        fechaHasta: hasta,
        dias: seleccionadas.map((l) => ({ usuarioId: l.usuarioId, proyectoId: l.proyectoId, fecha: l.fecha, monto: l.monto })),
        manuales: manuales.map(({ usuarioId, fecha, proyectoId, centroCostoId, monto, motivo }) => ({
          usuarioId, fecha, proyectoId, centroCostoId, monto, motivo,
        })),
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
      setManuales([])
      setFormManual(null)
      setOficinaSinHoras([])
    }
  }

  const totalGeneral =
    lineas.filter((l) => l.incluido).reduce((sum, l) => sum + (Number(l.monto) || 0), 0) +
    manuales.reduce((sum, m) => sum + m.monto, 0)
  const personasSinTarifa = new Set(lineas.filter((l) => l.sinTarifa).map((l) => l.usuarioId)).size
  const diasConProblema = lineas.filter((l) => !l.provisional && l.tipoDia !== 'oficina' && l.estadoAsistencia !== 'completo').length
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
    for (const m of manuales) map.set(m.usuarioId, (map.get(m.usuarioId) ?? 0) + m.monto)
    return map
  }, [lineas, manuales])

  // Una tarjeta por persona con lo que se va a crear: la misma foto que queda al
  // final, pero ANTES de crear nada. Hasta ahora esa foto recién se veía con las
  // hojas ya emitidas, y para corregir un monto o sumar un día de capacitación
  // había que anularlas.
  const porPersona = useMemo(() => {
    const m = new Map<string, { usuarioId: string; nombre: string; dias: number; destinos: Set<string>; total: number }>()
    const entrada = (usuarioId: string, nombre: string) => {
      let e = m.get(usuarioId)
      if (!e) { e = { usuarioId, nombre, dias: 0, destinos: new Set(), total: 0 }; m.set(usuarioId, e) }
      return e
    }
    for (const l of lineas) {
      if (!l.incluido) continue
      const e = entrada(l.usuarioId, l.nombre)
      e.dias++
      e.destinos.add(l.proyectoCodigo)
      e.total += Number(l.monto) || 0
    }
    for (const d of manuales) {
      const e = entrada(d.usuarioId, d.nombre)
      e.dias++
      if (d.destino) e.destinos.add(d.destino)
      e.total += d.monto
    }
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  }, [lineas, manuales])

  // Personas que solo tienen días manuales (no salen en las jornadas del periodo).
  const usuariosConLineas = useMemo(() => new Set(lineas.map((l) => l.usuarioId)), [lineas])
  const manualesSueltos = useMemo(() => {
    const m = new Map<string, DiaManual[]>()
    for (const d of manuales) {
      if (usuariosConLineas.has(d.usuarioId)) continue
      if (!m.has(d.usuarioId)) m.set(d.usuarioId, [])
      m.get(d.usuarioId)!.push(d)
    }
    return [...m.entries()]
  }, [manuales, usuariosConLineas])

  const formManualDe = (usuarioFijo: string | null) =>
    formManual && formManual.usuarioFijo === usuarioFijo ? formManual : null

  // Cierre del bloque de una persona: sus días manuales y su subtotal.
  const pieUsuario = (usuarioId: string, nombre: string, sinJornadas = false) => {
    const tieneManuales = manuales.some((m) => m.usuarioId === usuarioId)
    return (
      <>
        {bloqueManual(usuarioId)}
        {(!sinJornadas || tieneManuales) && (
          <div className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground pt-1 pr-1">
            Subtotal {nombre}:
            <span className="font-semibold text-foreground">S/ {(subtotalesPorUsuario.get(usuarioId) ?? 0).toFixed(2)}</span>
          </div>
        )}
      </>
    )
  }

  // Días manuales de una persona + su botón / formulario para agregar otro.
  const bloqueManual = (usuarioId: string | null) => {
    const suyos = usuarioId ? manuales.filter((m) => m.usuarioId === usuarioId) : []
    const form = formManualDe(usuarioId)
    if (!puedeManual && suyos.length === 0) return null
    return (
      <div className="mt-1.5 space-y-1.5">
        {suyos.map((m) => (
          <div key={m.id} className="border border-violet-300 bg-violet-50/50 rounded-md p-2.5 flex items-start gap-3">
            <PenLine className="h-4 w-4 text-violet-600 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium capitalize">{formatFechaCorta(m.fecha)}</span>
                <Badge variant="outline" className="text-[10px] text-violet-700 border-violet-300 bg-violet-50">día manual</Badge>
                <Badge variant="outline" className="text-[10px]">{m.destino}</Badge>
              </div>
              <div className="text-xs text-muted-foreground mt-0.5 break-words">{m.motivo}</div>
            </div>
            <span className="text-sm font-medium shrink-0">S/ {m.monto.toFixed(2)}</span>
            <button
              type="button"
              onClick={() => setManuales((prev) => prev.filter((x) => x.id !== m.id))}
              disabled={creando}
              className="text-muted-foreground hover:text-red-600 shrink-0"
              aria-label="Quitar día manual"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
        {form ? (
          <div className="border border-violet-300 rounded-md p-3 space-y-2.5 bg-background">
            <p className="text-xs font-medium text-violet-700">
              Día manual — no sale de una jornada (capacitación, examen médico…)
            </p>
            {form.usuarioFijo === null && (
              <div className="space-y-1">
                <Label className="text-xs">Persona</Label>
                <Select
                  value={form.usuarioId}
                  onValueChange={(v) => {
                    const t = terceros.find((x) => x.usuarioId === v)
                    setFormManual({ ...form, usuarioId: v, monto: t?.tarifaDiaPEN ? String(t.tarifaDiaPEN) : form.monto })
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Elegir persona (personal tercero)" /></SelectTrigger>
                  <SelectContent>
                    {terceros.map((t) => (
                      <SelectItem key={t.usuarioId} value={t.usuarioId}>{t.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Fecha</Label>
                <Input type="date" value={form.fecha} onChange={(e) => setFormManual({ ...form, fecha: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monto (S/)</Label>
                <Input type="number" min={0} step="0.01" className={SIN_FLECHAS} value={form.monto} onChange={(e) => setFormManual({ ...form, monto: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Se carga a</Label>
              <SelectorAsignacion
                value={form.asignacion}
                onChange={(v, etiqueta) => setFormManual({ ...form, asignacion: v, destino: etiqueta ?? '' })}
                placeholder="Proyecto o centro de costo (ej. GYS.SEG)"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Motivo</Label>
              <Input value={form.motivo} onChange={(e) => setFormManual({ ...form, motivo: e.target.value })} placeholder="Ej. Capacitación SCTR / Trabajos en altura" />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setFormManual(null)}>Cancelar</Button>
              <Button type="button" size="sm" onClick={agregarManual}>Agregar</Button>
            </div>
          </div>
        ) : (
          puedeManual && usuarioId && (
            <button
              type="button"
              onClick={() => abrirFormManual(usuarioId)}
              disabled={creando || !!formManual}
              className="flex items-center gap-1 text-xs text-violet-700 hover:underline disabled:opacity-50 disabled:no-underline"
            >
              <Plus className="h-3.5 w-3.5" /> Día manual (capacitación, etc.)
            </button>
          )
        )}
      </div>
    )
  }

  // Cabeceras por persona+proyecto, para no repetir nombre y código en cada
  // fila de día — las líneas ya vienen ordenadas por nombre/fecha del backend.
  // `esUltimoDeUsuario` marca dónde pintar el subtotal: al cierre del bloque
  // de esa persona (después de su último proyecto/día), no de cada proyecto.
  // Una persona = un bloque plegable. Antes todos los días de todos iban
  // desplegados en una sola lista: con seis o siete personas había que hacer
  // scroll a ciegas para saber a cuántas se les está pagando.
  const grupos = useMemo(() => {
    const m = new Map<string, { usuarioId: string; nombre: string; lineas: LineaEditable[] }>()
    for (const l of lineas) {
      let g = m.get(l.usuarioId)
      if (!g) { g = { usuarioId: l.usuarioId, nombre: l.nombre, lineas: [] }; m.set(l.usuarioId, g) }
      g.lineas.push(l)
    }
    return [...m.values()]
  }, [lineas])

  const [abiertos, setAbiertos] = useState<Set<string>>(new Set())
  const alternar = (usuarioId: string) =>
    setAbiertos((prev) => {
      const s = new Set(prev)
      if (s.has(usuarioId)) s.delete(usuarioId)
      else s.add(usuarioId)
      return s
    })
  const todosAbiertos = grupos.length > 0 && grupos.every((g) => abiertos.has(g.usuarioId))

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
            {paso === 'confirmar' &&
              'Esto es lo que se va a crear: una liquidación por persona. Si falta un día o un monto no cuadra, vuelve atrás y corrígelo — una vez creadas, hay que anularlas.'}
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
              con la jornada sin cerrar o sin aprobar (pago provisional por asistencia, con aviso), y pueden agregar
              días manuales (capacitación, etc.) cargados a un proyecto o centro de costo.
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
            {oficinaSinHoras.length > 0 && (
              <div className="space-y-1 rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-800">
                <p className="flex items-center gap-1.5 font-medium">
                  <Building2 className="h-3.5 w-3.5 shrink-0" />
                  Marcaron en oficina pero no cargaron horas ese día — no se sabe a qué proyecto cargarlo:
                </p>
                <ul className="list-disc pl-5">
                  {oficinaSinHoras.map((d) => (
                    <li key={`${d.usuarioId}${d.fecha}`}><strong>{d.nombre}</strong>: {formatFechaCompacta(d.fecha)}</li>
                  ))}
                </ul>
                <p>Agrégalos como día manual (eligiendo proyecto o centro de costo) o pide que carguen sus horas.</p>
              </div>
            )}
            {diasConProblema > 0 && (
              <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                {diasConProblema} día{diasConProblema !== 1 && 's'} con horas de tarea pero sin marcaje completo — revisa si corresponde pagarlo antes de confirmar.
              </div>
            )}
            {grupos.length > 0 && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-medium text-foreground">
                    {grupos.filter((g) => (diasPorUsuario.get(g.usuarioId)?.incluidos ?? 0) > 0).length} de {grupos.length}
                  </span>
                  {' '}persona{grupos.length !== 1 && 's'} se les paga
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 text-xs"
                  onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(grupos.map((g) => g.usuarioId)))}
                >
                  {todosAbiertos ? 'Contraer todo' : 'Ver el detalle de todos'}
                </Button>
              </div>
            )}
            <div className="space-y-2">
              {grupos.map((g) => {
                const persona = diasPorUsuario.get(g.usuarioId) ?? { incluidos: 0, total: 0 }
                const personaFuera = persona.incluidos === 0
                const abierto = abiertos.has(g.usuarioId)
                const subtotal = subtotalesPorUsuario.get(g.usuarioId) ?? 0
                const tieneManuales = manuales.some((m) => m.usuarioId === g.usuarioId)
                const proyectos = [...new Set(g.lineas.filter((l) => l.incluido).map((l) => l.proyectoCodigo))]
                const nProvisional = g.lineas.filter((l) => l.incluido && l.provisional).length
                const nSinTarifa = g.lineas.filter((l) => l.incluido && l.sinTarifa).length
                const nRepetido = g.lineas.filter((l) => l.incluido && l.mismoDiaEn).length
                // Por dia, no por proyecto: es como se revisa una semana de trabajo.
                const diasOrdenados = [...g.lineas].sort(
                  (a, b) => a.fecha.localeCompare(b.fecha) || a.proyectoCodigo.localeCompare(b.proyectoCodigo),
                )
                // Una linea de liquidacion por proyecto, aunque los dias ya no se agrupen.
                const gruposDescripcion = [
                  ...new Map(
                    diasOrdenados
                      .filter((l) => l.incluido)
                      .map((l) => [claveGrupo(l), { grupoKey: claveGrupo(l), proyectoCodigo: l.proyectoCodigo }]),
                  ).values(),
                ]
                return (
                  <div key={g.usuarioId} className={`rounded-md border ${personaFuera ? 'bg-muted/40' : 'bg-teal-50/40 border-teal-200'}`}>
                    {/* Cabecera: es el resumen de la persona y a la vez el disparador
                        del acordeón. Plegada se ve a cuánta gente se le paga de un
                        vistazo; desplegada, el detalle día por día. */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => alternar(g.usuarioId)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(g.usuarioId) } }}
                      className="flex items-center gap-2 px-2.5 py-2 cursor-pointer select-none"
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${abierto ? 'rotate-90' : ''}`} />
                      {/* El check no debe plegar ni desplegar. */}
                      <span onClick={(e) => e.stopPropagation()} className="flex items-center">
                        <Checkbox
                          checked={personaFuera ? false : persona.incluidos === persona.total ? true : 'indeterminate'}
                          onCheckedChange={() => togglePersona(g.usuarioId)}
                          disabled={creando}
                          aria-label={`Pagar a ${g.nombre}`}
                        />
                      </span>
                      <span className={`text-sm font-semibold truncate ${personaFuera ? 'text-muted-foreground line-through' : ''}`}>{g.nombre}</span>
                      {!personaFuera && proyectos.map((pc) => (
                        <Badge key={pc} variant="outline" className="text-[10px] shrink-0">{pc}</Badge>
                      ))}
                      {nProvisional > 0 && (
                        <Badge variant="outline" className="text-[10px] gap-1 shrink-0 text-orange-700 border-orange-300 bg-orange-50" title={`${nProvisional} día(s) con la jornada sin aprobar`}>
                          <AlertTriangle className="h-3 w-3" />{nProvisional}
                        </Badge>
                      )}
                      {nSinTarifa > 0 && (
                        <Badge variant="outline" className="text-[10px] shrink-0 text-amber-600 border-amber-300">sin tarifa</Badge>
                      )}
                      {nRepetido > 0 && (
                        <Badge variant="outline" className="text-[10px] gap-1 shrink-0 text-red-700 border-red-300 bg-red-50" title={`${nRepetido} día(s) que ya cobra en otra liquidación`}>
                          <ShieldAlert className="h-3 w-3" />{nRepetido}
                        </Badge>
                      )}
                      <span className="ml-auto flex items-center gap-2 shrink-0 text-xs text-muted-foreground">
                        {personaFuera
                          ? tieneManuales ? 'solo días manuales' : 'no se paga ahora'
                          : `${persona.incluidos} de ${persona.total} día${persona.total !== 1 ? 's' : ''}`}
                        {!personaFuera && <span className="font-semibold text-foreground">S/ {subtotal.toFixed(2)}</span>}
                      </span>
                    </div>
                    {abierto && (
                      <div className="space-y-2 border-t bg-background/60 px-2.5 pb-2.5 pt-2">
                        {!personaFuera && diasOrdenados.map((l) => {
                          const key = claveLinea(l)
                          const info = ASISTENCIA_INFO[l.estadoAsistencia]
                          const Icono = info.icon
                          return (
                            <div key={key}>
                              <div className={`border rounded-md p-2.5 flex items-start gap-3 ${l.provisional ? 'border-orange-300 bg-orange-50/40' : 'bg-background'} ${l.incluido ? '' : 'opacity-50'}`}>
                                <Checkbox checked={l.incluido} onCheckedChange={() => toggleIncluido(key)} disabled={creando} className="mt-0.5" />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-medium capitalize">{formatFechaCorta(l.fecha)}</span>
                                    {/* El proyecto va en el dia: la cuadrilla salta de
                                        proyecto dentro de la misma semana y agrupando
                                        por proyecto los dias quedaban desordenados. */}
                                    <Badge variant="outline" className="text-[10px] font-mono">{l.proyectoCodigo}</Badge>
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
                                    {l.tipoDia === 'oficina' && (
                                      <Badge variant="outline" className="text-[10px] gap-1 text-sky-700 border-sky-300 bg-sky-50">
                                        <Building2 className="h-3 w-3" />
                                        oficina
                                      </Badge>
                                    )}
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
                                      {l.provisional
                                        ? 'día completo (provisional)'
                                        : l.tipoDia === 'oficina'
                                          ? `día de oficina por marcación (${l.horas}h en timesheet)`
                                          : `${l.horas}h tarea`} ·{l.dias}d × {l.tarifaDia ?? 0} {l.monedaTarifa} = S/ {l.subtotal.toFixed(2)}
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
                                  className={`w-28 shrink-0 ${SIN_FLECHAS}`}
                                />
                              </div>
                            </div>
                          )
                        })}
                        {!personaFuera && gruposDescripcion.length > 0 && (
                          <div className="space-y-1.5 rounded-md border border-dashed bg-muted/30 p-2">
                            <p className="text-xs font-medium text-muted-foreground">
                              Concepto del Recibo por Honorarios — es lo que {g.nombre.split(' ')[0]} verá en el
                              requerimiento y copiará en su recibo:
                            </p>
                            <Textarea
                              value={descripciones[gruposDescripcion[0].grupoKey] ?? ''}
                              onChange={(e) => actualizarDescripcion(g.usuarioId, e.target.value)}
                              disabled={creando}
                              rows={2}
                              className="text-xs resize-none bg-background"
                              placeholder="Qué trabajo hizo y en qué proyectos"
                            />
                            {gruposDescripcion.length > 1 && (
                              <p className="text-[11px] text-muted-foreground">
                                Se crean {gruposDescripcion.length} líneas (una por proyecto:{' '}
                                {gruposDescripcion.map((x) => x.proyectoCodigo).join(', ')}) y todas llevan este mismo
                                concepto.
                              </p>
                            )}
                          </div>
                        )}
                        {pieUsuario(g.usuarioId, g.nombre, personaFuera)}
                      </div>
                    )}
                  </div>
                )
              })}
              {/* Personas que solo tienen días manuales en esta liquidación. */}
              {manualesSueltos.map(([usuarioId, dias]) => (
                <div key={usuarioId}>
                  <div className="mt-4 flex items-center gap-2.5 rounded-md border px-2.5 py-2 bg-violet-50/60 border-violet-200">
                    <PenLine className="h-4 w-4 text-violet-600" />
                    <span className="text-sm font-semibold">{dias[0].nombre}</span>
                    <span className="ml-auto text-xs text-muted-foreground">solo días manuales</span>
                  </div>
                  {pieUsuario(usuarioId, dias[0].nombre)}
                </div>
              ))}
              {puedeManual && (
                <div className="pt-2">
                  {formManualDe(null) ? (
                    bloqueManual(null)
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => abrirFormManual(null)} disabled={creando || !!formManual} className="w-full border-dashed text-violet-700">
                      <Plus className="h-4 w-4 mr-1" /> Día manual para otra persona
                    </Button>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
              <span className="flex items-center gap-1.5 text-muted-foreground font-normal">
                <Users className="h-3.5 w-3.5" />
                {lineas.filter((l) => l.incluido).length} de {lineas.length} días
                {manuales.length > 0 && ` + ${manuales.length} manual${manuales.length !== 1 ? 'es' : ''}`} · {subtotalesPorUsuario.size} persona{subtotalesPorUsuario.size !== 1 && 's'}
              </span>
              <span>Total S/ {totalGeneral.toFixed(2)}</span>
            </div>
          </div>
        )}

        {paso === 'confirmar' && (
          <div className="space-y-2 overflow-y-auto pr-1 py-1">
            {provisionalesIncluidos.length > 0 && (
              <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  {provisionalesIncluidos.length} día{provisionalesIncluidos.length !== 1 && 's'} se pagan de forma
                  provisional: la jornada de campo todavía no está aprobada.
                </span>
              </div>
            )}
            {porPersona.map((p) => (
              <div key={p.usuarioId} className="flex items-center justify-between gap-3 border rounded-md p-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{p.nombre}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {p.dias} día{p.dias !== 1 && 's'}
                    {p.destinos.size > 0 && ` · ${[...p.destinos].join(', ')}`}
                  </div>
                </div>
                <span className="text-sm font-semibold shrink-0">S/ {p.total.toFixed(2)}</span>
              </div>
            ))}
            <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
              <span className="flex items-center gap-1.5 text-muted-foreground font-normal">
                <Users className="h-3.5 w-3.5" />
                {porPersona.length} liquidación{porPersona.length !== 1 && 'es'}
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
          {(paso === 'resumen' || paso === 'confirmar') && (
            <Button
              variant="outline"
              onClick={() => setPaso(paso === 'confirmar' ? 'resumen' : 'periodo')}
              disabled={creando}
            >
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
            <Button onClick={irAConfirmar} className="bg-teal-600 hover:bg-teal-700">
              Revisar
            </Button>
          )}
          {paso === 'confirmar' && (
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
