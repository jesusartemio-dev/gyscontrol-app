'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import {
  Package,
  Wrench,
  Receipt,
  Calendar,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  Truck,
  Users,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  CheckSquare,
  CheckCircle,
  FileWarning,
  Banknote,
  Pencil,
  Save,
  X,
  Loader2,
  Target,
  Clock,
  ShieldCheck,
  HardHat,
  GitBranch,
  MessageSquare,
  FileText,
  Mail,
  BookOpen,
  FileCheck,
} from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import toast from 'react-hot-toast'

import { useProyectoContext } from './ProyectoContext'
import SeccionContrato from '@/components/proyectos/SeccionContrato'
import SeccionIdentificacionDocumental from '@/components/proyectos/SeccionIdentificacionDocumental'

// Utility function
const formatCurrency = (amount: number): string => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount)
}

// Calculate progress percentage (real vs plan)
const calcularProgreso = (real: number, plan: number): { porcentaje: number; estado: 'ok' | 'warning' | 'danger' } => {
  if (plan === 0) return { porcentaje: 0, estado: 'ok' }
  const porcentaje = Math.min((real / plan) * 100, 150) // Cap at 150%

  let estado: 'ok' | 'warning' | 'danger' = 'ok'
  if (porcentaje > 100) estado = 'danger'
  else if (porcentaje > 80) estado = 'warning'

  return { porcentaje, estado }
}

// Get progress color classes
const getProgressColor = (estado: 'ok' | 'warning' | 'danger'): string => {
  switch (estado) {
    case 'danger': return 'bg-red-500'
    case 'warning': return 'bg-amber-500'
    default: return 'bg-emerald-500'
  }
}

type ProyectoCondExcl = {
  condiciones: { id: string; descripcion: string; tipo?: string | null; orden?: number | null }[]
  exclusiones: { id: string; descripcion: string; orden?: number | null }[]
}

export default function ProyectoHubPage() {
  const router = useRouter()
  const { proyecto, cronogramaStats, costosReales, setProyecto } = useProyectoContext()
  const [condExcl, setCondExcl] = useState<ProyectoCondExcl | null>(null)
  const [showCondExcl, setShowCondExcl] = useState(false)

  // Adelanto editing state
  const [editingAdelanto, setEditingAdelanto] = useState(false)
  const [savingAdelanto, setSavingAdelanto] = useState(false)
  const [editAdelantoPct, setEditAdelantoPct] = useState('0')
  const [editAdelantoMonto, setEditAdelantoMonto] = useState('0')

  const startEditingAdelanto = () => {
    if (!proyecto) return
    setEditAdelantoPct((proyecto.adelantoPorcentaje ?? 0).toString())
    setEditAdelantoMonto((proyecto.adelantoMonto ?? 0).toString())
    setEditingAdelanto(true)
  }

  const handleAdelantoPctChange = (val: string) => {
    setEditAdelantoPct(val)
    const pct = parseFloat(val) || 0
    const totalCliente = proyecto?.totalCliente || proyecto?.grandTotal || 0
    setEditAdelantoMonto((Math.round(totalCliente * (pct / 100) * 100) / 100).toString())
  }

  const handleAdelantoMontoChange = (val: string) => {
    setEditAdelantoMonto(val)
    const monto = parseFloat(val) || 0
    const totalCliente = proyecto?.totalCliente || proyecto?.grandTotal || 0
    if (totalCliente > 0) {
      setEditAdelantoPct((Math.round((monto / totalCliente) * 100 * 100) / 100).toString())
    }
  }

  const saveAdelanto = async () => {
    if (!proyecto) return
    setSavingAdelanto(true)
    try {
      const res = await fetch(`/api/proyecto/${proyecto.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adelantoPorcentaje: parseFloat(editAdelantoPct) || 0,
          adelantoMonto: parseFloat(editAdelantoMonto) || 0,
        }),
      })
      if (!res.ok) throw new Error('Error al actualizar')
      const updated = await res.json()
      setProyecto({
        ...proyecto,
        adelantoPorcentaje: updated.adelantoPorcentaje,
        adelantoMonto: updated.adelantoMonto,
      })
      setEditingAdelanto(false)
      toast.success('Adelanto actualizado')
    } catch {
      toast.error('Error al guardar adelanto')
    } finally {
      setSavingAdelanto(false)
    }
  }

  // Vigencia (fechaInicio/fechaFin del proyecto) — controla qué fechas se pueden planificar
  const [editingVigencia, setEditingVigencia] = useState(false)
  const [savingVigencia, setSavingVigencia] = useState(false)
  const [editFechaInicio, setEditFechaInicio] = useState('')
  const [editFechaFin, setEditFechaFin] = useState('')

  const toDateInput = (v: string | Date | null | undefined) =>
    v ? new Date(v).toISOString().slice(0, 10) : ''

  const startEditingVigencia = () => {
    if (!proyecto) return
    setEditFechaInicio(toDateInput(proyecto.fechaInicio))
    setEditFechaFin(toDateInput(proyecto.fechaFin))
    setEditingVigencia(true)
  }

  const saveVigencia = async () => {
    if (!proyecto) return
    if (!editFechaInicio) {
      toast.error('La fecha de inicio es obligatoria')
      return
    }
    if (editFechaFin && editFechaFin <= editFechaInicio) {
      toast.error('La fecha de fin debe ser posterior a la de inicio')
      return
    }
    setSavingVigencia(true)
    try {
      const res = await fetch(`/api/proyectos/${proyecto.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fechaInicio: editFechaInicio,
          fechaFin: editFechaFin || null,
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || `Error ${res.status}`)
      }
      const { data } = await res.json()
      setProyecto({ ...proyecto, fechaInicio: data.fechaInicio, fechaFin: data.fechaFin })
      setEditingVigencia(false)
      toast.success('Vigencia del proyecto actualizada')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar vigencia')
    } finally {
      setSavingVigencia(false)
    }
  }

  // Costo planificado de equipos (montoEstimado de listas)
  const [costoPlanificadoEquipos, setCostoPlanificadoEquipos] = useState(0)

  useEffect(() => {
    if (!proyecto?.id) return
    fetch(`/api/lista-equipo?proyectoId=${proyecto.id}`)
      .then(r => r.ok ? r.json() : [])
      .then((listas: any[]) => {
        const total = listas.reduce((sum: number, l: any) => sum + (l.montoEstimado || 0), 0)
        setCostoPlanificadoEquipos(total)
      })
      .catch(() => {})
  }, [proyecto?.id])

  useEffect(() => {
    if (!proyecto?.id) return
    fetch(`/api/proyectos/${proyecto.id}/condiciones-exclusiones`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setCondExcl(data) })
      .catch(() => {})
  }, [proyecto?.id])

  // Estado de verificación de la cotización origen (para el badge del card)
  const [cotizacionDoc, setCotizacionDoc] = useState<{ estadoVerificacion: string | null } | null>(null)

  useEffect(() => {
    if (!proyecto?.id) return
    fetch(`/api/proyecto/${proyecto.id}/cotizacion-documento`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setCotizacionDoc(data) })
      .catch(() => {})
  }, [proyecto?.id])

  if (!proyecto) return null

  const totalCond = condExcl?.condiciones?.length || 0
  const totalExcl = condExcl?.exclusiones?.length || 0

  // Calculate statistics
  const totalEquipos = proyecto.equipos?.length || 0
  const totalEquiposItems = proyecto.equipos?.reduce((acc, e) => acc + (e.items?.length || 0), 0) || 0
  const totalEquiposInterno = proyecto.equipos?.reduce((acc, e) => acc + (e.subtotalInterno || 0), 0) || 0
  const totalEquiposReal = proyecto.equipos?.reduce((acc, e) => acc + (e.subtotalReal || 0), 0) || 0
  // Progreso: ítems cotizados ya gestionados (en_lista, reemplazado, descartado)
  const equiposItemsEnLista = proyecto.equipos?.reduce((acc, e) =>
    acc + (e.items?.filter((i: any) => i.estado && i.estado !== 'pendiente').length || 0), 0) || 0
  const progresoCobertura = totalEquiposItems > 0
    ? { porcentaje: (equiposItemsEnLista / totalEquiposItems) * 100, estado: 'ok' as const }
    : null
  const totalServicios = proyecto.servicios?.length || 0
  const totalServiciosItems = proyecto.servicios?.reduce((acc, s) => acc + (s.items?.length || 0), 0) || 0
  const totalServiciosInterno = proyecto.servicios?.reduce((acc, s) => acc + (s.subtotalInterno || 0), 0) || 0
  const totalServiciosReal = proyecto.servicios?.reduce((acc, s) => acc + (s.subtotalReal || 0), 0) || 0
  const totalGastos = proyecto.gastos?.length || 0
  const totalGastosItems = proyecto.gastos?.reduce((acc, g) => acc + (g.items?.length || 0), 0) || 0
  const totalGastosInterno = proyecto.gastos?.reduce((acc, g) => acc + (g.subtotalInterno || 0), 0) || 0
  const totalGastosReal = proyecto.gastos?.reduce((acc, g) => acc + (g.subtotalReal || 0), 0) || 0
  const totalListas = proyecto.listaEquipos?.length || 0
  const itemsDeListas: any[] = proyecto.listaEquipos?.flatMap((l: any) => l.listaEquipoItem || []) || []
  const totalListasItems = itemsDeListas.length

  /**
   * El monto de las listas, con el mismo criterio que /api/lista-equipo: el
   * precio cerrado con el proveedor y, si todavía no hay, el más barato que se
   * haya cotizado.
   *
   * Antes esto sumaba `item.presupuesto` y sin multiplicar por la cantidad, así
   * que un ítem de 500 m a $4.50 aportaba $4.50. En CJM50 la tarjeta decía
   * $11,037.66 y la página de listas $13,211.78 por lo mismo.
   */
  const totalListasPresupuesto = itemsDeListas.reduce((acc: number, i: any) => {
    const cotizados: number[] = (i.cotizacionProveedorItems || []).map((c: any) => c.precioUnitario || 0)
    const minimo = cotizados.length ? Math.min(...cotizados) : 0
    const unitario = (i.precioElegido ?? 0) > 0 ? i.precioElegido : minimo
    return acc + unitario * (i.cantidad || 0)
  }, 0)

  // Ítems con precio ya cerrado con un proveedor: es lo que dice si el proyecto
  // está en condiciones de comprar, más que cuántas listas se firmaron.
  const itemsCotizados = itemsDeListas.filter((i: any) => i.cotizacionSeleccionadaId).length
  // La cola de trabajo de logística: ni siquiera se pidió una cotización.
  const itemsSinCotizar = itemsDeListas.filter(
    (i: any) => (i.cotizacionProveedorItems?.length || 0) === 0
  ).length
  const listasVencidas = proyecto.listaEquipos?.filter((l: any) => {
    if (!l.fechaNecesaria || new Date(l.fechaNecesaria).getTime() >= Date.now()) return false
    return (l.listaEquipoItem || []).some((i: any) => (i.cantidad || 0) > (i.cantidadEntregada || 0))
  }).length || 0
  const progresoListas = totalListasItems > 0
    ? {
        porcentaje: (itemsCotizados / totalListasItems) * 100,
        estado: 'ok' as const,
      }
    : null

  // Totales de pedidos. Para pedidos directos (pedido.proyectoId === proyecto.id) se
  // descuentan los items con override saliente; para pedidos externos (override hacia
  // este proyecto) se suman solo los items con override entrante. Los conteos de
  // "entregados" y "urgentes" siguen contando solo los pedidos directos para evitar
  // inflar métricas con pedidos que sólo contribuyen parcialmente.
  const pedidosDirectos = proyecto.pedidos?.filter((p: any) => !p._overrideExterno) || []
  const totalPedidos = pedidosDirectos.length
  const pedidosUrgentes = pedidosDirectos.filter(p => p.esUrgente).length
  const itemPerteneceAEsteProyecto = (item: any, padreProyectoId: string | null | undefined) => {
    if (item.proyectoId === proyecto.id) return true
    if (item.proyectoId === null && item.centroCostoId === null && padreProyectoId === proyecto.id) return true
    return false
  }
  const pedidosCostoReal = (proyecto.pedidos || []).reduce((acc: number, p: any) => {
    const items = p.items || p.pedidoEquipoItem || []
    return acc + items.reduce((s: number, item: any) => {
      if (!itemPerteneceAEsteProyecto(item, p.proyectoId)) return s
      return s + ((item.precioUnitario ?? 0) * (item.cantidadAtendida ?? 0))
    }, 0)
  }, 0)
  const pedidosPresupuesto = (proyecto.pedidos || []).reduce((acc: number, p: any) => {
    const items = p.items || p.pedidoEquipoItem || []
    return acc + items.reduce((s: number, item: any) => {
      if (!itemPerteneceAEsteProyecto(item, p.proyectoId)) return s
      return s + (item.costoTotal ?? 0)
    }, 0)
  }, 0)
  /**
   * La entrega se mide por ítem, no por pedido: contando documentos, uno con
   * 15 de 16 ítems recibidos pesa igual que uno con cero. En CJM50 los 10
   * pedidos salían como "0 entregados" sin distinguir nada.
   */
  const itemsDePedidos: any[] = pedidosDirectos.flatMap((p: any) => p.items || p.pedidoEquipoItem || [])
  const itemsPedidosEntregados = itemsDePedidos.filter(
    (i: any) => (i.cantidadPedida || 0) > 0 && (i.cantidadAtendida || 0) >= i.cantidadPedida
  ).length
  // Pedidos que pasaron su fecha y todavía tienen algo sin recibir. "Entrega 0%"
  // se lee como "aún no empieza"; esto dice que lleva semanas atrasado.
  const pedidosVencidos = pedidosDirectos.filter((p: any) => {
    if (!p.fechaNecesaria || new Date(p.fechaNecesaria).getTime() >= Date.now()) return false
    const items = p.items || p.pedidoEquipoItem || []
    return items.some((i: any) => (i.cantidadAtendida || 0) < (i.cantidadPedida || 0))
  })
  const diasMasAtrasado = pedidosVencidos.length
    ? Math.max(...pedidosVencidos.map((p: any) =>
        Math.floor((Date.now() - new Date(p.fechaNecesaria).getTime()) / 86400000)))
    : 0
  const progresoPedidosEntrega = itemsDePedidos.length > 0
    ? { porcentaje: (itemsPedidosEntregados / itemsDePedidos.length) * 100, estado: 'ok' as const }
    : null
  const progresoPedidosCosto = calcularProgreso(pedidosCostoReal, pedidosPresupuesto)

  // Calculate progress using transactional real costs (from OC, horas, gastos)
  const progresoEquiposEjec = costosReales.loading ? null : calcularProgreso(costosReales.equipos, totalEquiposInterno)
  const progresoServiciosEjec = costosReales.loading ? null : calcularProgreso(costosReales.servicios, totalServiciosInterno)
  const progresoGastosEjec = costosReales.loading ? null : calcularProgreso(costosReales.gastos, totalGastosInterno)

  // Planificación vs Presupuesto — equipos (listas) y servicios (cronograma)
  const progresoEquiposPlan = totalEquiposInterno > 0
    ? (() => {
        const porcentaje = costoPlanificadoEquipos > 0
          ? (costoPlanificadoEquipos / totalEquiposInterno) * 100
          : 0
        const estado: 'ok' | 'warning' | 'danger' = porcentaje > 100 ? 'danger' : porcentaje > 80 ? 'warning' : 'ok'
        return { porcentaje, estado }
      })()
    : null

  const progresoServiciosPlan = totalServiciosInterno > 0
    ? (() => {
        const porcentaje = cronogramaStats.costoPlanificado > 0
          ? (cronogramaStats.costoPlanificado / totalServiciosInterno) * 100
          : 0
        const estado: 'ok' | 'warning' | 'danger' = porcentaje > 100 ? 'danger' : porcentaje > 80 ? 'warning' : 'ok'
        return { porcentaje, estado }
      })()
    : null

  const baseUrl = `/proyectos/${proyecto.id}`

  // Tareas progress
  const progresoTareas = cronogramaStats.tareas > 0
    ? { porcentaje: (cronogramaStats.tareasCompletadas / cronogramaStats.tareas) * 100, estado: 'ok' as const }
    : null

  // Cronograma hours progress
  const progresoHoras = calcularProgreso(cronogramaStats.horasReales, cronogramaStats.horasPlan)

  // Cronograma duration
  const duracionPlanDias = cronogramaStats.fechaInicioPlan && cronogramaStats.fechaFinPlan
    ? Math.ceil((new Date(cronogramaStats.fechaFinPlan).getTime() - new Date(cronogramaStats.fechaInicioPlan).getTime()) / (1000 * 60 * 60 * 24))
    : null
  const diasTranscurridos = proyecto.fechaInicio
    ? Math.max(0, Math.ceil((Date.now() - new Date(proyecto.fechaInicio).getTime()) / (1000 * 60 * 60 * 24)))
    : null

  // Grid order: row by row (3 cols)
  // Row 1: Equipos | Servicios | Gastos
  // Row 2: Listas  | Cronograma | Personal
  // Row 3: Pedidos | Tareas    |
  const navigationCards = [
    // Row 1 — Cotizados
    {
      id: 'equipos',
      title: 'Equipos',
      description: 'Gestionar equipos del proyecto',
      icon: Package,
      color: 'text-blue-500',
      bgColor: 'bg-blue-50',
      hoverBg: 'hover:bg-blue-50',
      borderColor: 'border-blue-200',
      href: `${baseUrl}/equipos`,
      stats: [
        { label: 'Grupos', value: totalEquipos },
        { label: 'Items', value: totalEquiposItems },
        { label: 'En listas', value: equiposItemsEnLista },
      ],
      total: totalEquiposInterno,
      progreso: progresoEquiposEjec,
      real: costosReales.equipos,
      plan: totalEquiposInterno,
      realLabel: costosReales.loading ? 'Cargando...' : `Real: ${formatCurrency(costosReales.equipos)}`,
      cotizado: totalEquiposReal,
      cobertura: progresoCobertura,
      // Planificación layer (costo de listas de equipos)
      planificado: costoPlanificadoEquipos,
      progresoPlanificado: progresoEquiposPlan,
      planificadoLabel: totalEquiposInterno > 0
        ? `Plan: ${formatCurrency(costoPlanificadoEquipos)}`
        : undefined,
    },
    {
      id: 'servicios',
      title: 'Servicios',
      description: 'Gestionar servicios del proyecto',
      icon: Wrench,
      color: 'text-indigo-500',
      bgColor: 'bg-indigo-50',
      hoverBg: 'hover:bg-indigo-50',
      borderColor: 'border-indigo-200',
      href: `${baseUrl}/servicios`,
      stats: [
        { label: 'Grupos', value: totalServicios },
        { label: 'Items', value: totalServiciosItems },
      ],
      total: totalServiciosInterno,
      progreso: progresoServiciosEjec,
      real: costosReales.servicios,
      plan: totalServiciosInterno,
      realLabel: costosReales.loading ? 'Cargando...' : `Real: ${formatCurrency(costosReales.servicios)}`,
      cotizado: totalServiciosReal,
      // Planificación layer
      planificado: cronogramaStats.costoPlanificado,
      progresoPlanificado: progresoServiciosPlan,
      planificadoLabel: totalServiciosInterno > 0
        ? `Plan: ${formatCurrency(cronogramaStats.costoPlanificado)}`
        : undefined,
    },
    {
      id: 'gastos',
      title: 'Gastos',
      description: 'Gestionar gastos del proyecto',
      icon: Receipt,
      color: 'text-orange-500',
      bgColor: 'bg-orange-50',
      hoverBg: 'hover:bg-orange-50',
      borderColor: 'border-orange-200',
      href: `${baseUrl}/gastos`,
      stats: [
        { label: 'Grupos', value: totalGastos },
        { label: 'Items', value: totalGastosItems },
      ],
      total: totalGastosInterno,
      progreso: progresoGastosEjec,
      real: costosReales.gastos,
      plan: totalGastosInterno,
      realLabel: costosReales.loading ? 'Cargando...' : `Real: ${formatCurrency(costosReales.gastos)}`,
      cotizado: totalGastosReal
    },
    // Row 2
    {
      id: 'listas',
      title: 'Listas',
      description: 'Gestionar listas técnicas',
      icon: ClipboardList,
      color: 'text-emerald-500',
      bgColor: 'bg-emerald-50',
      hoverBg: 'hover:bg-emerald-50',
      borderColor: 'border-emerald-200',
      href: `${baseUrl}/listas`,
      stats: [
        { label: 'Listas', value: totalListas },
        { label: 'Items', value: totalListasItems },
        // Solo cuando hay algo que mirar, como ya hace "Urgentes" en pedidos:
        // un proyecto al día no se llena de avisos.
        ...(itemsSinCotizar > 0 ? [{ label: 'sin cotizar', value: itemsSinCotizar, tono: 'alerta' as const }] : []),
        ...(listasVencidas > 0 ? [{ label: 'vencidas', value: listasVencidas, tono: 'critico' as const }] : []),
      ],
      total: totalListasPresupuesto,
      cobertura: progresoListas,
      coberturaLabel: `Cotizado ${itemsCotizados}/${totalListasItems}`,
    },
    {
      id: 'cronograma',
      title: 'Cronograma',
      description: 'Fases, EDTs y actividades',
      icon: Calendar,
      color: 'text-purple-500',
      bgColor: 'bg-purple-50',
      hoverBg: 'hover:bg-purple-50',
      borderColor: 'border-purple-200',
      href: `${baseUrl}/cronograma`,
      stats: [
        { label: 'Fases', value: cronogramaStats.fases },
        { label: 'Activas', value: cronogramaStats.fasesEnProgreso },
        { label: 'EDTs', value: cronogramaStats.edts },
      ],
      total: cronogramaStats.costoPlanificado,
      duracionLabel: duracionPlanDias !== null && diasTranscurridos !== null
        ? `${diasTranscurridos}d / ${duracionPlanDias}d`
        : undefined,
      duracionProgreso: duracionPlanDias && diasTranscurridos !== null
        ? calcularProgreso(diasTranscurridos, duracionPlanDias)
        : undefined,
      progreso: progresoHoras,
      real: cronogramaStats.horasReales,
      plan: cronogramaStats.horasPlan,
      realLabel: `${Math.round(cronogramaStats.horasReales)}h / ${Math.round(cronogramaStats.horasPlan)}h`,
      cobertura: cronogramaStats.tareas > 0
        ? { porcentaje: (cronogramaStats.tareasConRecurso / cronogramaStats.tareas) * 100, estado: 'ok' as const }
        : undefined,
      coberturaLabel: `Recursos ${cronogramaStats.tareasConRecurso}/${cronogramaStats.tareas}`,
      badge: cronogramaStats.activeCronograma?.nombre || 'Cronograma'
    },
    {
      id: 'personal',
      title: 'Personal',
      description: 'Equipo de trabajo del proyecto',
      icon: Users,
      color: 'text-teal-500',
      bgColor: 'bg-teal-50',
      hoverBg: 'hover:bg-teal-50',
      borderColor: 'border-teal-200',
      href: `${baseUrl}/personal`,
      stats: [
        { label: 'Gestor de Proyectos', value: proyecto.gestor?.name ? 1 : 0 },
        { label: 'Supervisor de Campo', value: proyecto.supervisor?.name ? 1 : 0 },
      ],
      badge: proyecto.gestor?.name || 'Sin asignar'
    },
    // Row 3
    {
      id: 'pedidos',
      title: 'Pedidos',
      description: 'Gestionar pedidos de compra',
      icon: Truck,
      color: 'text-cyan-500',
      bgColor: 'bg-cyan-50',
      hoverBg: 'hover:bg-cyan-50',
      borderColor: 'border-cyan-200',
      href: `${baseUrl}/pedidos`,
      stats: [
        { label: 'Pedidos', value: totalPedidos },
        { label: 'Items', value: itemsDePedidos.length },
        ...(pedidosUrgentes > 0 ? [{ label: 'Urgentes', value: pedidosUrgentes }] : []),
        ...(pedidosVencidos.length > 0
          ? [{ label: `vencidos · máx ${diasMasAtrasado} d`, value: pedidosVencidos.length, tono: 'critico' as const }]
          : []),
      ],
      cobertura: progresoPedidosEntrega,
      coberturaLabel: `Entregado ${itemsPedidosEntregados}/${itemsDePedidos.length}`,
      progreso: progresoPedidosCosto,
      real: pedidosCostoReal,
      plan: pedidosPresupuesto
    },
    {
      id: 'tareas',
      title: 'Tareas',
      description: 'Seguimiento de tareas del proyecto',
      icon: CheckSquare,
      color: 'text-amber-500',
      bgColor: 'bg-amber-50',
      hoverBg: 'hover:bg-amber-50',
      borderColor: 'border-amber-200',
      href: `${baseUrl}/tareas`,
      badge: cronogramaStats.tareasExtra > 0
        ? `Plan: ${cronogramaStats.tareas - cronogramaStats.tareasExtra} | Ejec: ${cronogramaStats.tareas}`
        : `Plan: ${cronogramaStats.tareas}`,
      stats: [
        { label: 'En progreso', value: cronogramaStats.tareasEnProgreso },
        { label: 'Completadas', value: cronogramaStats.tareasCompletadas },
        ...(cronogramaStats.tareasExtra > 0 ? [{ label: 'Extras', value: cronogramaStats.tareasExtra }] : []),
        ...(cronogramaStats.tareasVencidas > 0 ? [{ label: '⚠ Vencidas', value: cronogramaStats.tareasVencidas }] : []),
      ],
      cobertura: progresoTareas,
      coberturaLabel: `Avance ${cronogramaStats.tareasCompletadas}/${cronogramaStats.tareas}`,
      coberturaSecundaria: cronogramaStats.tareas > 0
        ? { porcentaje: (cronogramaStats.tareasConResponsable / cronogramaStats.tareas) * 100, estado: 'ok' as const }
        : undefined,
      coberturaSecundariaLabel: `Responsables ${cronogramaStats.tareasConResponsable}/${cronogramaStats.tareas}`,
    },
    {
      id: 'recursos',
      title: 'Recursos',
      description: 'Manlift, Andamios, Herramientas',
      icon: HardHat,
      color: 'text-lime-600',
      bgColor: 'bg-lime-50',
      hoverBg: 'hover:bg-lime-50',
      borderColor: 'border-lime-200',
      href: `${baseUrl}/recursos`,
      stats: [],
      badge: 'Ejecución'
    },
    {
      id: 'cotizacion',
      title: 'Cotización',
      description: 'Propuesta económica origen y verificación de totales',
      icon: FileCheck,
      color: 'text-teal-600',
      bgColor: 'bg-teal-50',
      hoverBg: 'hover:bg-teal-50',
      borderColor: 'border-teal-200',
      href: `${baseUrl}/cotizacion`,
      stats: [],
      badge: cotizacionDoc?.estadoVerificacion === 'coincide'
        ? 'Coincide'
        : cotizacionDoc?.estadoVerificacion === 'no_coincide'
          ? '⚠ No coincide'
          : 'Cotización',
    },
    {
      id: 'entregables',
      title: 'Entregables',
      description: 'Documentos comprometidos al cliente, con su código y revisión',
      icon: FileText,
      color: 'text-indigo-600',
      bgColor: 'bg-indigo-50',
      hoverBg: 'hover:bg-indigo-50',
      borderColor: 'border-indigo-200',
      href: `${baseUrl}/entregables`,
      stats: [],
      badge: proyecto.cliente?.nombre?.toLowerCase().includes('nexa') ? 'Código Nexa' : 'Código GYS',
    },
    {
      id: 'correos',
      title: 'Correos al cliente',
      description: 'Borradores listos para enviar desde Gmail o tu correo',
      icon: Mail,
      color: 'text-sky-600',
      bgColor: 'bg-sky-50',
      hoverBg: 'hover:bg-sky-50',
      borderColor: 'border-sky-200',
      href: `${baseUrl}/correos`,
      stats: [],
      badge: 'Plantillas',
    },
    {
      id: 'organigrama',
      title: 'Organigrama',
      description: 'Estructura del equipo del proyecto',
      icon: GitBranch,
      color: 'text-indigo-500',
      bgColor: 'bg-indigo-50',
      hoverBg: 'hover:bg-indigo-50',
      borderColor: 'border-indigo-200',
      href: `${baseUrl}/organigrama`,
      stats: [],
      badge: 'Equipo'
    },
    {
      id: 'matriz-comunicacion',
      title: 'Matriz de Comunicaciones',
      description: 'Plan de comunicación del proyecto (GYS-GPR-MAC)',
      icon: MessageSquare,
      color: 'text-blue-500',
      bgColor: 'bg-blue-50',
      hoverBg: 'hover:bg-blue-50',
      borderColor: 'border-blue-200',
      href: `${baseUrl}/matriz-comunicacion`,
      stats: [],
      badge: 'Comunicación'
    },
    {
      id: 'tdr',
      title: 'Análisis TDR',
      description: 'Snapshot del análisis de Términos de Referencia',
      icon: FileText,
      color: 'text-violet-600',
      bgColor: 'bg-violet-50',
      hoverBg: 'hover:bg-violet-50',
      borderColor: 'border-violet-200',
      href: `${baseUrl}/tdr`,
      stats: [],
      badge: 'Referencia'
    },
    {
      id: 'plan-trabajo',
      title: 'Plan de Trabajo',
      description: 'Documento técnico de planificación del proyecto',
      icon: BookOpen,
      color: 'text-rose-600',
      bgColor: 'bg-rose-50',
      hoverBg: 'hover:bg-rose-50',
      borderColor: 'border-rose-200',
      href: `${baseUrl}/plan-trabajo`,
      stats: [],
      badge: 'Planificación'
    },
    {
      id: 'iperc',
      title: 'IPERC',
      description: 'Identificación de Peligros y Evaluación de Riesgos',
      icon: AlertTriangle,
      color: 'text-orange-500',
      bgColor: 'bg-orange-50',
      hoverBg: 'hover:bg-orange-50',
      borderColor: 'border-orange-200',
      href: `${baseUrl}/iperc`,
      stats: [],
      badge: 'SSOMA'
    },
    {
      id: 'mpp',
      title: 'MPP',
      description: 'Matriz de Puestos y Personal — EPPs por puesto de trabajo',
      icon: ShieldCheck,
      color: 'text-cyan-600',
      bgColor: 'bg-cyan-50',
      hoverBg: 'hover:bg-cyan-50',
      borderColor: 'border-cyan-200',
      href: `${baseUrl}/mpp`,
      stats: [],
      badge: 'SSOMA'
    },
    {
      id: 'pets',
      title: 'PETS',
      description: 'Procedimiento Escrito de Trabajo Seguro',
      icon: ClipboardList,
      color: 'text-emerald-600',
      bgColor: 'bg-emerald-50',
      hoverBg: 'hover:bg-emerald-50',
      borderColor: 'border-emerald-200',
      href: `${baseUrl}/pets`,
      stats: [],
      badge: 'SSOMA'
    },
  ]

  return (
    <div className="space-y-4">
      {/* Navigation Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {navigationCards.map((card, index) => (
          <motion.div
            key={card.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: index * 0.05 }}
          >
            <Card
              className={`cursor-pointer transition-all duration-200 hover:shadow-md ${card.hoverBg} group border-l-4 ${card.borderColor}`}
              onClick={() => router.push(card.href)}
            >
              <CardContent className="p-3 space-y-2">
                {/* Row 1: Icon + Title + Amount/Badge + Chevron */}
                <div className="flex items-center gap-2">
                  <div className={`p-1.5 rounded-md ${card.bgColor}`}>
                    <card.icon className={`h-4 w-4 ${card.color}`} />
                  </div>
                  <span className="font-semibold text-sm group-hover:text-primary flex-1">
                    {card.title}
                  </span>
                  {card.badge && (
                    <span className="text-[10px] text-muted-foreground truncate max-w-[120px]">
                      {card.badge}
                    </span>
                  )}
                  {card.total !== undefined && card.total > 0 && (
                    <span className="text-xs font-semibold text-gray-600">
                      {formatCurrency(card.total)}
                    </span>
                  )}
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors flex-shrink-0" />
                </div>

                {/* Row 2: Stats */}
                <div className="flex items-center flex-wrap gap-x-3 gap-y-0.5 text-xs">
                  {card.stats && card.stats.length > 0 ? (
                    card.stats.map((stat, i) => {
                      // Los conteos normales van en gris; los que piden acción
                      // —ítems sin cotizar, documentos vencidos— se tiñen para
                      // que se vean sin tener que leer la tarjeta entera.
                      const tono = (stat as { tono?: 'alerta' | 'critico' }).tono
                      return (
                        <div key={i} className="flex items-center gap-1">
                          <span className={
                            tono === 'critico' ? 'font-semibold text-red-600'
                            : tono === 'alerta' ? 'font-semibold text-amber-600'
                            : 'font-semibold text-gray-900'
                          }>
                            {stat.value}
                          </span>
                          <span className={
                            tono === 'critico' ? 'text-red-600'
                            : tono === 'alerta' ? 'text-amber-600'
                            : 'text-muted-foreground'
                          }>
                            {stat.label}
                          </span>
                        </div>
                      )
                    })
                  ) : (
                    <span className="text-muted-foreground">Ver detalles</span>
                  )}
                </div>

                {/* Duration bar (cronograma) */}
                {card.duracionLabel && card.duracionProgreso && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3 text-purple-500" />
                        Duración {card.duracionLabel}
                      </span>
                      <span className={`font-medium ${
                        card.duracionProgreso.estado === 'danger' ? 'text-red-600' :
                        card.duracionProgreso.estado === 'warning' ? 'text-amber-600' :
                        'text-emerald-600'
                      }`}>
                        {card.duracionProgreso.porcentaje.toFixed(0)}%
                      </span>
                    </div>
                    <div className="relative h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full transition-all ${getProgressColor(card.duracionProgreso.estado)}`}
                        style={{ width: `${Math.min(card.duracionProgreso.porcentaje, 100)}%` }}
                      />
                      {card.duracionProgreso.porcentaje > 100 && (
                        <div
                          className="absolute inset-y-0 bg-red-300 rounded-full"
                          style={{ left: '100%', width: `${Math.min(card.duracionProgreso.porcentaje - 100, 50)}%` }}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Planificación bar (only for servicios) */}
                {card.progresoPlanificado && card.planificadoLabel && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-indigo-600 flex items-center gap-1">
                        <Target className="h-3 w-3" />
                        {card.planificadoLabel}
                      </span>
                      <span className={`font-medium ${
                        card.progresoPlanificado.estado === 'danger' ? 'text-red-600' :
                        card.progresoPlanificado.estado === 'warning' ? 'text-amber-600' :
                        'text-emerald-600'
                      }`}>
                        {card.progresoPlanificado.porcentaje.toFixed(0)}% ppto
                      </span>
                    </div>
                    <div className="relative h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="absolute inset-y-0 left-0 rounded-full transition-all bg-indigo-400"
                        style={{ width: `${Math.min(card.progresoPlanificado.porcentaje, 100)}%` }}
                      />
                      {card.progresoPlanificado.porcentaje > 100 && (
                        <div
                          className="absolute inset-y-0 bg-red-300 rounded-full"
                          style={{ left: '100%', width: `${Math.min(card.progresoPlanificado.porcentaje - 100, 50)}%` }}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Progress bar for cost tracking (Real vs Ppto) */}
                {card.progreso && card.plan && card.plan > 0 && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground flex items-center gap-1">
                        {card.progreso.estado === 'danger' ? (
                          <TrendingUp className="h-3 w-3 text-red-500" />
                        ) : card.progreso.estado === 'warning' ? (
                          <TrendingUp className="h-3 w-3 text-amber-500" />
                        ) : (
                          <TrendingDown className="h-3 w-3 text-emerald-500" />
                        )}
                        {card.realLabel || `Real: ${formatCurrency(card.real || 0)}`}
                      </span>
                      <span className={`font-medium ${
                        card.progreso.estado === 'danger' ? 'text-red-600' :
                        card.progreso.estado === 'warning' ? 'text-amber-600' :
                        'text-emerald-600'
                      }`}>
                        {card.progreso.porcentaje.toFixed(0)}%
                      </span>
                    </div>
                    <div className="relative h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full transition-all ${getProgressColor(card.progreso.estado)}`}
                        style={{ width: `${Math.min(card.progreso.porcentaje, 100)}%` }}
                      />
                      {card.progreso.porcentaje > 100 && (
                        <div
                          className="absolute inset-y-0 bg-red-300 rounded-full"
                          style={{ left: '100%', width: `${Math.min(card.progreso.porcentaje - 100, 50)}%` }}
                        />
                      )}
                    </div>
                  </div>
                )}

                {/* Secondary: cotizado real (from supply lists / service items) */}
                {card.cotizado !== undefined && card.cotizado > 0 && (
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>Cotizado:</span>
                    <span className="font-medium">{formatCurrency(card.cotizado)}</span>
                  </div>
                )}

                {/* Coverage progress bar */}
                {card.cobertura && card.cobertura.porcentaje >= 0 && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <ClipboardList className="h-3 w-3 text-blue-500" />
                        {card.coberturaLabel || 'Progreso'}
                      </span>
                      <span className={`font-medium ${
                        card.cobertura.porcentaje >= 100 ? 'text-emerald-600' :
                        card.cobertura.porcentaje >= 50 ? 'text-blue-600' :
                        'text-gray-500'
                      }`}>
                        {card.cobertura.porcentaje.toFixed(0)}%
                      </span>
                    </div>
                    <div className="relative h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full transition-all ${
                          card.cobertura.porcentaje >= 100 ? 'bg-emerald-500' :
                          card.cobertura.porcentaje >= 50 ? 'bg-blue-500' :
                          'bg-blue-300'
                        }`}
                        style={{ width: `${Math.min(card.cobertura.porcentaje, 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Secondary coverage bar (e.g., responsables) */}
                {card.coberturaSecundaria && card.coberturaSecundaria.porcentaje >= 0 && (
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground flex items-center gap-1">
                        <Users className="h-3 w-3 text-purple-500" />
                        {card.coberturaSecundariaLabel || 'Cobertura'}
                      </span>
                      <span className={`font-medium ${
                        card.coberturaSecundaria.porcentaje >= 100 ? 'text-emerald-600' :
                        card.coberturaSecundaria.porcentaje >= 50 ? 'text-purple-600' :
                        'text-gray-500'
                      }`}>
                        {card.coberturaSecundaria.porcentaje.toFixed(0)}%
                      </span>
                    </div>
                    <div className="relative h-1 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className={`absolute inset-y-0 left-0 rounded-full transition-all ${
                          card.coberturaSecundaria.porcentaje >= 100 ? 'bg-emerald-500' :
                          card.coberturaSecundaria.porcentaje >= 50 ? 'bg-purple-500' :
                          'bg-purple-300'
                        }`}
                        style={{ width: `${Math.min(card.coberturaSecundaria.porcentaje, 100)}%` }}
                      />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Adelanto del Cliente */}
      {((proyecto.adelantoMonto ?? 0) > 0 || editingAdelanto) && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.3 }}
        >
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  <span className="text-sm font-semibold">Adelanto del Cliente</span>
                </div>
                {!editingAdelanto ? (
                  <Button variant="ghost" size="sm" className="h-7 px-2" onClick={startEditingAdelanto}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                ) : (
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="sm" className="h-7 px-2 text-green-700" onClick={saveAdelanto} disabled={savingAdelanto}>
                      {savingAdelanto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEditingAdelanto(false)} disabled={savingAdelanto}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>

              {editingAdelanto ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Porcentaje (%)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={editAdelantoPct}
                      onChange={e => handleAdelantoPctChange(e.target.value)}
                      className="h-8 text-sm"
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Monto</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editAdelantoMonto}
                      onChange={e => handleAdelantoMontoChange(e.target.value)}
                      className="h-8 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-4 gap-3 text-sm">
                    <div>
                      <div className="text-xs text-muted-foreground">Porcentaje</div>
                      <div className="font-semibold">{(proyecto.adelantoPorcentaje ?? 0).toFixed(2)}%</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Monto Total</div>
                      <div className="font-semibold">{formatCurrency(proyecto.adelantoMonto ?? 0)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Amortizado</div>
                      <div className="font-semibold text-orange-600">{formatCurrency(proyecto.adelantoAmortizado ?? 0)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">Saldo</div>
                      <div className="font-semibold text-emerald-600">
                        {formatCurrency((proyecto.adelantoMonto ?? 0) - (proyecto.adelantoAmortizado ?? 0))}
                      </div>
                    </div>
                  </div>
                  {(proyecto.adelantoMonto ?? 0) > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Progreso de amortización</span>
                        <span className="font-medium">
                          {((proyecto.adelantoMonto ?? 0) > 0
                            ? ((proyecto.adelantoAmortizado ?? 0) / (proyecto.adelantoMonto ?? 1) * 100).toFixed(1)
                            : '0'
                          )}%
                        </span>
                      </div>
                      <div className="relative h-1.5 bg-gray-100 rounded-full overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-emerald-500 transition-all"
                          style={{
                            width: `${Math.min(
                              ((proyecto.adelantoAmortizado ?? 0) / Math.max(proyecto.adelantoMonto ?? 1, 1)) * 100,
                              100
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Botón para configurar adelanto si no está configurado */}
      {!editingAdelanto && (proyecto.adelantoMonto ?? 0) === 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, delay: 0.3 }}
        >
          <Button
            variant="ghost"
            size="sm"
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={startEditingAdelanto}
          >
            <Banknote className="h-3.5 w-3.5 mr-1" />
            Configurar adelanto del cliente
          </Button>
        </motion.div>
      )}

      {/* Vigencia del Proyecto (controla la planificación) */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, delay: 0.32 }}
      >
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-blue-600" />
                <span className="text-sm font-semibold">Vigencia del Proyecto</span>
                <span className="text-xs text-muted-foreground">(define qué fechas se pueden planificar)</span>
              </div>
              {!editingVigencia ? (
                <Button variant="ghost" size="sm" className="h-7 px-2" onClick={startEditingVigencia}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <div className="flex items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-green-700" onClick={saveVigencia} disabled={savingVigencia}>
                    {savingVigencia ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  </Button>
                  <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => setEditingVigencia(false)} disabled={savingVigencia}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>

            {editingVigencia ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs">Inicio *</Label>
                  <Input type="date" value={editFechaInicio} onChange={e => setEditFechaInicio(e.target.value)} className="h-8 text-sm" />
                </div>
                <div>
                  <Label className="text-xs">Fin</Label>
                  <Input type="date" value={editFechaFin} onChange={e => setEditFechaFin(e.target.value)} className="h-8 text-sm" />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-xs text-muted-foreground">Inicio</div>
                  <div className="font-semibold">
                    {proyecto.fechaInicio ? new Date(proyecto.fechaInicio).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Fin</div>
                  <div className="font-semibold">
                    {proyecto.fechaFin ? new Date(proyecto.fechaFin).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Sin definir'}
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* Contrato y Cartas Fianza */}
      <SeccionContrato
        proyecto={proyecto}
        onUpdateProyecto={(updated: Partial<typeof proyecto>) => setProyecto({ ...proyecto, ...updated })}
      />

      {/* Identificación Documental (sede/etapa/código PEP/área-sección) */}
      <SeccionIdentificacionDocumental
        proyecto={proyecto}
        onUpdateProyecto={(updated: Partial<typeof proyecto>) => setProyecto({ ...proyecto, ...updated })}
      />

      {/* Condiciones y Exclusiones del Proyecto */}
      {(totalCond > 0 || totalExcl > 0) && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.35 }}
        >
          <Card>
            <CardContent className="p-0">
              <button
                className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
                onClick={() => setShowCondExcl(!showCondExcl)}
              >
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-emerald-500" />
                    <span className="text-sm font-medium">Condiciones</span>
                    <Badge variant="secondary" className="h-5 px-1.5 text-xs">{totalCond}</Badge>
                  </div>
                  <span className="text-muted-foreground">·</span>
                  <div className="flex items-center gap-2">
                    <FileWarning className="h-4 w-4 text-amber-500" />
                    <span className="text-sm font-medium">Exclusiones</span>
                    <Badge variant="secondary" className="h-5 px-1.5 text-xs">{totalExcl}</Badge>
                  </div>
                </div>
                <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${showCondExcl ? 'rotate-180' : ''}`} />
              </button>
              {showCondExcl && (
                <div className="border-t px-4 py-3 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {totalCond > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-2">Condiciones</h4>
                      <ul className="space-y-1.5">
                        {condExcl!.condiciones.map((c, i) => (
                          <li key={c.id} className="flex items-start gap-2 text-sm">
                            <span className="text-emerald-500 font-medium shrink-0">{i + 1}.</span>
                            <span className="text-gray-700">{c.descripcion}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {totalExcl > 0 && (
                    <div>
                      <h4 className="text-xs font-semibold text-amber-700 uppercase tracking-wide mb-2">Exclusiones</h4>
                      <ul className="space-y-1.5">
                        {condExcl!.exclusiones.map((e, i) => (
                          <li key={e.id} className="flex items-start gap-2 text-sm">
                            <span className="text-amber-500 font-medium shrink-0">{i + 1}.</span>
                            <span className="text-gray-700">{e.descripcion}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Status Alert for new projects */}
      {proyecto.estado === 'creado' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, delay: 0.4 }}
        >
          <Card className="border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50">
            <CardContent className="px-4 py-3">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                <div className="flex-1">
                  <span className="font-medium text-amber-900 text-sm">Proyecto recién creado</span>
                  <span className="text-amber-700 text-xs ml-2">
                    Comienza creando listas técnicas para organizar los equipos.
                  </span>
                </div>
                <ChevronRight
                  className="h-4 w-4 text-amber-600 cursor-pointer hover:text-amber-800"
                  onClick={() => router.push(`${baseUrl}/listas`)}
                />
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </div>
  )
}
