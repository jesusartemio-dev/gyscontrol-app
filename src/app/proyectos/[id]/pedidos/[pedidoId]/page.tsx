/**
 * 📦 Página de Detalle de Pedido
 * Diseño minimalista y compacto
 * @author GYS Team
 */

'use client'

import { tieneRol } from '@/lib/auth/roles'
import { useEffect, useState, useCallback, useMemo } from 'react'
import { notFound, useRouter } from 'next/navigation'
import { getProyectoById } from '@/lib/services/proyecto'
import { getPedidoEquipoById } from '@/lib/services/pedidoEquipo'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Progress } from '@/components/ui/progress'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  ArrowLeft,
  Package,
  Calendar,
  Edit,
  Trash2,
  Truck,
  User,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  PackageCheck,
  X,
  ChevronRight,
  ChevronDown,
  FileText,
  Warehouse,
  History,
  Activity,
  ShoppingCart,
  RefreshCw,
  Wrench,
  List,
  ExternalLink,
  Zap,
  GripVertical,
  Copy,
  MessageCircle,
  AlignJustify,
  Sparkles,
} from 'lucide-react'
import Link from 'next/link'
import type { Proyecto, PedidoEquipo } from '@/types'
import PedidoEquipoHistorial from '@/components/equipos/PedidoEquipoHistorial'
import PedidoEquipoTimeline from '@/components/equipos/PedidoEquipoTimeline'
import PedidoEstadoFlujoBanner from '@/components/equipos/PedidoEstadoFlujoBanner'
import TipoItemBadge from '@/components/shared/TipoItemBadge'
import { CONTENEDOR_TABLA_SCROLL, CABECERA_FIJA, CABECERA_FIJA_PAGINA } from '@/hooks/useVistaCompacta'
import PedidoEquipoEditModal from '@/components/equipos/PedidoEquipoEditModal'
import { PedidoItemDirectoModal } from '@/components/equipos/PedidoItemDirectoModal'
import { PedidoDesdeArchivoModal } from '@/components/equipos/PedidoDesdeArchivoModal'
import { ROLES_ITEM_PEDIDO } from '@/lib/pedidos/rolesPedidoArchivo'
import { AgregarDeListaModal } from '@/components/equipos/AgregarDeListaModal'
import { useDeleteWithValidation } from '@/hooks/useDeleteWithValidation'
import { DeleteWithValidationDialog } from '@/components/DeleteWithValidationDialog'
import { formatCurrency, formatDate } from '@/lib/utils'
import { mensajeCompartirPedido } from '@/lib/utils/compartirWhatsApp'
import { deletePedidoEquipoItem, reordenarPedidoEquipoItems } from '@/lib/services/pedidoEquipoItem'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

interface PageProps {
  params: Promise<{
    id: string
    pedidoId: string
  }>
}

// Con qué se está comprando cada ítem: orden de compra (logística) o
// requerimiento (compra por rendición). Solo para saberlo, sin enlace.
type CompraItem = { tipo: 'OC' | 'REQ'; numero: string; estado: string }

function comprasDeItem(item: any): CompraItem[] {
  const vistas = new Set<string>()
  const out: CompraItem[] = []
  for (const oci of item.ordenCompraItems ?? []) {
    const oc = oci.ordenCompra
    if (oc && !vistas.has(oc.numero)) { vistas.add(oc.numero); out.push({ tipo: 'OC', numero: oc.numero, estado: oc.estado }) }
  }
  for (const rmi of item.requerimientoMaterialItems ?? []) {
    const h = rmi.hojaDeGastos
    if (h && !vistas.has(h.numero)) { vistas.add(h.numero); out.push({ tipo: 'REQ', numero: h.numero, estado: h.estado }) }
  }
  return out
}

function ComprasItem({ item, pedidoEstado }: { item: any; pedidoEstado: string }) {
  const compras = comprasDeItem(item)
  if (compras.length === 0) {
    // En borrador todavía no toca; después, que se note que falta comprarlo.
    if (pedidoEstado === 'borrador' || item.tipoItem === 'servicio') return null
    return <p className="mt-0.5 text-[10px] text-gray-400">Sin OC ni REQ</p>
  }
  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {compras.map((c) => {
        const anulada = ['cancelada', 'anulada', 'anulado', 'rechazado'].includes(c.estado)
        return (
          <span
            key={c.numero}
            className={cn(
              'inline-flex items-center gap-1 rounded border px-1.5 py-0 text-[10px] font-medium',
              anulada ? 'border-gray-200 bg-gray-50 text-gray-400 line-through'
                : c.tipo === 'OC' ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-violet-200 bg-violet-50 text-violet-700',
            )}
          >
            <span className="font-mono">{c.numero}</span>
            <span className="font-normal opacity-80">· {c.estado.replace(/_/g, ' ')}</span>
          </span>
        )
      })}
    </div>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4 p-4">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

function SortablePedidoItemRow({ id, children }: { id: string; children: (dragHandle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const dragHandle = (
    <td className="px-1 py-2 w-5" onClick={(e) => e.stopPropagation()}>
      <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-100 transition-opacity">
        <GripVertical className="h-3.5 w-3.5 text-gray-400" />
      </div>
    </td>
  )
  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="hover:bg-gray-50/50 group"
    >
      {children(dragHandle)}
    </tr>
  )
}

export default function ProjectPedidoDetailPage({ params }: PageProps) {
  const { data: session } = useSession()
  const router = useRouter()
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [pedido, setPedido] = useState<PedidoEquipo | null>(null)
  const [loading, setLoading] = useState(true)
  const [proyectoId, setProyectoId] = useState('')
  const [pedidoId, setPedidoId] = useState('')
  const [showEditModal, setShowEditModal] = useState(false)
  const [showItemDirectoModal, setShowItemDirectoModal] = useState(false)
  const [modoItemDirecto, setModoItemDirecto] = useState<'catalogo' | 'libre'>('catalogo')
  const [showDesdeArchivo, setShowDesdeArchivo] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  // Vista de ítems: 'compacta' (campo: qué es, cuánto pedido/llegó y cuándo; sin
  // costos ni acciones) o 'completa'. Se recuerda; la primera vez, en celular arranca compacta.
  const [vistaItems, setVistaItemsState] = useState<'compacta' | 'completa'>('completa')
  useEffect(() => {
    try {
      const guardada = localStorage.getItem('pedidoEquipoItems.vista')
      if (guardada === 'compacta' || guardada === 'completa') setVistaItemsState(guardada)
      else if (window.matchMedia('(max-width: 767px)').matches) setVistaItemsState('compacta')
    } catch {
      // Sin almacenamiento: se queda en la vista por defecto.
    }
  }, [])
  const setVistaItems = (v: 'compacta' | 'completa') => {
    setVistaItemsState(v)
    try { localStorage.setItem('pedidoEquipoItems.vista', v) } catch { /* sin almacenamiento */ }
  }
  const [rechazarDialog, setRechazarDialog] = useState<{ open: boolean; recepcionId: string | null }>({ open: false, recepcionId: null })
  const [rechazarObservaciones, setRechazarObservaciones] = useState('')
  const [procesandoRecepcion, setProcesandoRecepcion] = useState<string | null>(null)
  // Conformidad del proyecto: confirmar cantidad real / reportar problema
  const [conformidadDialog, setConformidadDialog] = useState<{ id: string; cantidad: number; codigo: string; unidad: string } | null>(null)
  const [conformidadCantidad, setConformidadCantidad] = useState('')
  const [conformidadObs, setConformidadObs] = useState('')
  const [disconformidadDialog, setDisconformidadDialog] = useState<string | null>(null)
  const [disconformidadMotivo, setDisconformidadMotivo] = useState('')
  const [rechazoDetalleModal, setRechazoDetalleModal] = useState<any>(null)
  const [revertirRechazo, setRevertirRechazo] = useState<{ confirmando: boolean; motivo: string; procesando: boolean }>({ confirmando: false, motivo: '', procesando: false })
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<{ id: string; codigo: string } | null>(null)
  const [editItem, setEditItem] = useState<{ id: string; codigo: string; descripcion: string; cantidad: number; comentario: string; max?: number | null; unidad?: string } | null>(null)
  const [completando, setCompletando] = useState(false)
  const [editSaving, setEditSaving] = useState(false)
  const [showAgregarDeListaModal, setShowAgregarDeListaModal] = useState(false)
  const [localPedidoItems, setLocalPedidoItems] = useState<any[]>([])

  useEffect(() => {
    if (pedido?.items) {
      setLocalPedidoItems([...pedido.items].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)))
    }
  }, [pedido?.items])

  const dndSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const handleDragEndPedidoItems = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = localPedidoItems.findIndex((i: any) => i.id === active.id)
    const newIdx = localPedidoItems.findIndex((i: any) => i.id === over.id)
    if (oldIdx === -1 || newIdx === -1) return
    const reordenados = arrayMove(localPedidoItems, oldIdx, newIdx).map((item: any, idx: number) => ({ ...item, orden: idx }))
    setLocalPedidoItems(reordenados)
    try {
      await reordenarPedidoEquipoItems(reordenados.map((i: any) => ({ id: i.id, orden: i.orden })))
    } catch {
      toast.error('Error al guardar el orden')
      if (pedido?.items) setLocalPedidoItems([...pedido.items].sort((a: any, b: any) => (a.orden ?? 0) - (b.orden ?? 0)))
    }
  }

  const deleteValidation = useDeleteWithValidation({
    entity: 'pedidoEquipo',
    deleteEndpoint: (id) => `/api/pedido-equipo/${id}`,
    onSuccess: () => {
      toast.success('Pedido eliminado')
      router.push(`/proyectos/${proyectoId}/pedidos`)
    },
    onError: (error) => toast.error(error),
  })

  useEffect(() => {
    params.then((p) => {
      setProyectoId(p.id)
      setPedidoId(p.pedidoId)
    })
  }, [params])

  useEffect(() => {
    if (!proyectoId || !pedidoId) return
    const fetchData = async () => {
      try {
        const [proyectoData, pedidoData] = await Promise.all([
          getProyectoById(proyectoId),
          getPedidoEquipoById(pedidoId),
        ])
        if (!proyectoData || !pedidoData) {
          notFound()
          return
        }
        setProyecto(proyectoData)
        setPedido(pedidoData)
      } catch (error) {
        console.error('Error fetching data:', error)
      } finally {
        setLoading(false)
      }
    }
    fetchData()
  }, [proyectoId, pedidoId])

  // Recepciones pendientes (aplanar desde items)
  const recepcionesPendientes = (pedido?.items || []).flatMap((item: any) =>
    (item.recepcionesPendientes || []).map((r: any) => ({
      ...r,
      itemCodigo: item.codigo,
      itemDescripcion: item.descripcion,
    }))
  )

  const reloadPedido = useCallback(async () => {
    const pedidoData = await getPedidoEquipoById(pedidoId)
    if (pedidoData) setPedido(pedidoData)
  }, [pedidoId])

  const handleDeleteItem = async () => {
    if (!confirmDeleteItem) return
    setDeletingItemId(confirmDeleteItem.id)
    try {
      const ok = await deletePedidoEquipoItem(confirmDeleteItem.id)
      if (ok) {
        toast.success('Item eliminado')
        setConfirmDeleteItem(null)
        await reloadPedido()
      } else {
        toast.error('No se pudo eliminar el item')
      }
    } catch {
      toast.error('Error al eliminar el item')
    } finally {
      setDeletingItemId(null)
    }
  }

  const handleSaveEditItem = async () => {
    if (!editItem) return
    if (!(editItem.cantidad > 0)) { toast.error('Indica una cantidad mayor a 0'); return }
    if (editItem.max != null && editItem.cantidad > editItem.max + 1e-9) {
      toast.error(`Máximo ${editItem.max} ${editItem.unidad ?? ''}: es lo que falta pedir en la lista`)
      return
    }
    setEditSaving(true)
    try {
      const res = await fetch(`/api/pedido-equipo-item/${editItem.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cantidadPedida: editItem.cantidad, comentarioLogistica: editItem.comentario || null }),
      })
      if (!res.ok) {
        const e = await res.json().catch(() => null)
        toast.error(e?.error || 'Error al guardar')
        return
      }
      toast.success('Item actualizado')
      setEditItem(null)
      await reloadPedido()
    } catch {
      toast.error('Error al guardar')
    } finally {
      setEditSaving(false)
    }
  }

  // Borrador: lleva todos los ítems a lo que falta pedir en la lista (un clic,
  // en vez de editar ítem por ítem un pedido que salió "1 de 3").
  const handleCompletarPendiente = async () => {
    if (!pedido) return
    setCompletando(true)
    try {
      const sim = await fetch(`/api/pedido-equipo/${pedido.id}/completar-pendiente`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ simular: true }),
      }).then(r => r.json())
      if (sim.error) { toast.error(sim.error); return }
      const cambios = (sim.cambios ?? []) as { codigo: string; antes: number; despues: number }[]
      if (cambios.length === 0) { toast.info('Todos los ítems ya tienen lo pendiente de la lista'); return }
      const detalle = cambios.slice(0, 8).map(c => `• ${c.codigo}: ${c.antes} → ${c.despues}`).join('\n')
      if (!window.confirm(`Se completarán ${cambios.length} ítem(s) con lo que falta pedir en la lista:\n\n${detalle}${cambios.length > 8 ? `\n… y ${cambios.length - 8} más` : ''}\n\n¿Continuar?`)) return
      const res = await fetch(`/api/pedido-equipo/${pedido.id}/completar-pendiente`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}),
      })
      const r = await res.json().catch(() => null)
      if (!res.ok) { toast.error(r?.error || 'No se pudo completar'); return }
      toast.success(`${cambios.length} ítem(s) completados con lo pendiente`)
      await reloadPedido()
    } catch {
      toast.error('No se pudo completar')
    } finally {
      setCompletando(false)
    }
  }

  const handleConfirmarRecepcion = useCallback(async (recepcionId: string, paso: 'almacen' | 'proyecto' = 'proyecto') => {
    setProcesandoRecepcion(recepcionId)
    try {
      const res = await fetch(`/api/recepcion-pendiente/${recepcionId}/confirmar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paso, observaciones: null }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Error al confirmar')
      }
      toast.success(paso === 'almacen' ? 'Llegada a almacén confirmada' : 'Entrega a proyecto confirmada')
      await reloadPedido()
    } catch (err: any) {
      toast.error(err.message || 'Error al confirmar recepción')
    } finally {
      setProcesandoRecepcion(null)
    }
  }, [reloadPedido])

  const handleRechazarRecepcion = useCallback(async () => {
    if (!rechazarDialog.recepcionId || !rechazarObservaciones.trim()) return
    setProcesandoRecepcion(rechazarDialog.recepcionId)
    try {
      const res = await fetch(`/api/recepcion-pendiente/${rechazarDialog.recepcionId}/rechazar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ observaciones: rechazarObservaciones.trim() }),
      })
      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Error al rechazar')
      }
      toast.success('Recepción rechazada')
      setRechazarDialog({ open: false, recepcionId: null })
      setRechazarObservaciones('')
      await reloadPedido()
    } catch (err: any) {
      toast.error(err.message || 'Error al rechazar recepción')
    } finally {
      setProcesandoRecepcion(null)
    }
  }, [rechazarDialog.recepcionId, rechazarObservaciones, reloadPedido])

  // ── Conformidad del proyecto (último paso del ciclo) ──
  const handleConformidad = useCallback(async (recepcionId: string, cantidadConfirmada?: number, obs?: string) => {
    setProcesandoRecepcion(recepcionId)
    try {
      const res = await fetch(`/api/recepcion-pendiente/${recepcionId}/confirmar-proyecto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cantidadConfirmada, observaciones: obs || null }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al confirmar')
      toast.success(data.faltante > 0 ? 'Conformidad parcial registrada' : 'Recepción confirmada')
      setConformidadDialog(null)
      await reloadPedido()
    } catch (err: any) {
      toast.error(err.message || 'Error al confirmar conformidad')
    } finally {
      setProcesandoRecepcion(null)
    }
  }, [reloadPedido])

  const handleDisconformidad = useCallback(async () => {
    if (!disconformidadDialog || !disconformidadMotivo.trim()) return
    setProcesandoRecepcion(disconformidadDialog)
    try {
      const res = await fetch(`/api/recepcion-pendiente/${disconformidadDialog}/rechazar-proyecto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ observaciones: disconformidadMotivo.trim() }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al reportar')
      toast.success('Disconformidad enviada a Logística')
      setDisconformidadDialog(null)
      setDisconformidadMotivo('')
      await reloadPedido()
    } catch (err: any) {
      toast.error(err.message || 'Error al reportar disconformidad')
    } finally {
      setProcesandoRecepcion(null)
    }
  }, [disconformidadDialog, disconformidadMotivo, reloadPedido])

  const userRole = session?.user?.role || ''
  const puedeConfirmarRecepcion = tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador'])

  // Conformidad final: la autoriza la PERTENENCIA (soy quien pidió, o gestiono
  // el proyecto), no el rol. El API es la fuente de verdad; esto solo decide si
  // se muestran los botones.
  const puedeDarConformidad =
    !!pedido &&
    (pedido.responsableId === session?.user?.id
      || tieneRol(session, ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos']))

  const ESTADO_LABELS: Record<string, string> = {
    borrador: 'Borrador', enviado: 'Enviado', aprobado: 'Aprobado',
    atendido: 'Atendido', parcial: 'Parcial', entregado: 'Entregado', cancelado: 'Cancelado',
  }

  const buildShareText = useCallback(() => {
    if (!pedido || !proyecto) return ''
    return mensajeCompartirPedido({
      codigo: pedido.codigo,
      nombre: (pedido as any).nombre,
      contexto: { etiqueta: 'Proyecto', valor: proyecto.nombre },
      estado: ESTADO_LABELS[pedido.estado || ''] ?? pedido.estado ?? '',
      // Para quien lo recibe en el grupo de obra, la fecha requerida es el dato
      // que decide si tiene que moverse hoy: va en la cabecera, no en el enlace.
      extras: pedido.fechaNecesaria ? [`Requerido: ${formatDate(pedido.fechaNecesaria)}`] : [],
      items: localPedidoItems.map((i: any) => ({
        codigo: i.codigo,
        descripcion: i.descripcion,
        cantidad: i.cantidadPedida,
        unidad: i.unidad,
      })),
      url: window.location.href,
    })
  }, [pedido, proyecto, localPedidoItems])

  const handleCopiarEnlace = useCallback(() => {
    const text = buildShareText()
    if (!text) return
    navigator.clipboard.writeText(text).then(() => toast.success('Copiado al portapapeles'))
  }, [buildShareText])

  const handleCompartirWhatsApp = useCallback(() => {
    const text = buildShareText()
    if (!text) return
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }, [buildShareText])

  if (loading) return <LoadingSkeleton />
  if (!proyecto || !pedido) notFound()

  // Lo máximo que puede llevar un ítem de este pedido: cantidad de la lista −
  // lo pedido en otros pedidos. null si no viene de una lista.
  const topeItem = (item: any): number | null => {
    const l = item?.listaEquipoItem
    if (!l || l.cantidad == null) return null
    return Math.round((l.cantidad - (l.cantidadPedida || 0) + (item.cantidadPedida || 0)) * 1000) / 1000
  }
  const abrirEditarItem = (item: any) => setEditItem({
    id: item.id, codigo: item.codigo, descripcion: item.descripcion, cantidad: item.cantidadPedida,
    comentario: item.comentarioLogistica || '', max: topeItem(item), unidad: item.unidad,
  })
  const itemsIncompletos = pedido.estado === 'borrador'
    ? (pedido.items || []).filter((i: any) => { const t = topeItem(i); return t != null && t > (i.cantidadPedida || 0) + 1e-9 }).length
    : 0

  const stats = {
    totalItems: pedido.items?.length || 0,
    totalCost: pedido.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0,
    entregados: pedido.items?.filter((i) => i.estado === 'entregado').length || 0,
    parciales: pedido.items?.filter((i) => i.estado === 'parcial').length || 0,
    pendientes: pedido.items?.filter((i) => i.estado === 'pendiente').length || 0,
    progress: pedido.items?.length
      ? Math.min(100, (pedido.items.filter((i) => i.estado === 'entregado').length / pedido.items.length) * 100)
      : 0,
  }

  const getEstadoBadge = (estado: string) => {
    const styles: Record<string, string> = {
      entregado: 'bg-green-100 text-green-700 border-green-200',
      parcial: 'bg-amber-100 text-amber-700 border-amber-200',
      atendido: 'bg-blue-100 text-blue-700 border-blue-200',
      pendiente: 'bg-gray-100 text-gray-700 border-gray-200',
    }
    return styles[estado] || styles.pendiente
  }

  return (
    <div className="min-h-screen bg-gray-50/50">
      {/* Header compacto */}
      <div className="bg-white border-b sticky top-0 z-10">
        <div className="px-4 py-3">
          {/* Breadcrumb */}
          {/* En celular no: el layout ya muestra la ruta del proyecto arriba. */}
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-muted-foreground mb-2">
            <Link href="/proyectos" className="hover:text-foreground">Proyectos</Link>
            <ChevronRight className="h-3 w-3" />
            <Link href={`/proyectos/${proyectoId}`} className="hover:text-foreground">{proyecto.codigo}</Link>
            <ChevronRight className="h-3 w-3" />
            <Link href={`/proyectos/${proyectoId}/pedidos`} className="hover:text-foreground">Pedidos</Link>
            <ChevronRight className="h-3 w-3" />
            <span className="text-foreground font-medium">{pedido.codigo}</span>
          </div>

          {/* Title row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <Button variant="ghost" size="sm" asChild className="h-7 px-2">
                <Link href={`/proyectos/${proyectoId}/pedidos`}>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </Link>
              </Button>
              <div className="flex items-center gap-2">
                <div className="hidden h-8 w-8 rounded-lg bg-blue-100 sm:flex items-center justify-center">
                  <Package className="h-4 w-4 text-blue-600" />
                </div>
                <div>
                  <h1 className="text-base font-semibold">{pedido.codigo}</h1>
                  <p className="max-w-[60vw] truncate text-[10px] text-muted-foreground sm:max-w-none">{proyecto.nombre}</p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="outline" size="sm" onClick={handleCopiarEnlace} className="h-7 text-xs">
                      <Copy className="h-3 w-3 sm:mr-1" />
                      <span className="hidden sm:inline">Copiar</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent className="text-xs">Copia mensaje listo para pegar en WhatsApp</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCompartirWhatsApp}
                className="h-7 text-xs text-green-700 border-green-300 hover:bg-green-50"
              >
                <MessageCircle className="h-3 w-3 sm:mr-1" />
                <span className="hidden sm:inline">WhatsApp</span>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowEditModal(true)} className="h-7 text-xs">
                <Edit className="h-3 w-3 sm:mr-1" />
                <span className="hidden sm:inline">Editar</span>
              </Button>
              {(pedido.estado === 'borrador' || pedido.estado === 'cancelado') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => deleteValidation.requestDelete(pedidoId)}
                  className="h-7 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                >
                  <Trash2 className="h-3 w-3 sm:mr-1" />
                  <span className="hidden sm:inline">Eliminar</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Estado del Pedido */}
        <PedidoEstadoFlujoBanner
          estado={pedido.estado || 'borrador'}
          pedidoId={pedidoId}
          pedidoNombre={pedido.codigo}
          usuarioId={session?.user?.id}
          contexto="proyectos"
          onUpdated={(nuevoEstado) => {
            setPedido((prev) => (prev ? { ...prev, estado: nuevoEstado as any } : null))
          }}
        />

        {/* Banner recepciones — estado "pendiente" (solo informativo en proyectos, logística confirma) */}
        {(() => {
          const pendientes = recepcionesPendientes.filter((r: any) => r.estado === 'pendiente')
          if (pendientes.length === 0) return null
          return (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <PackageCheck className="h-4 w-4 text-blue-600" />
                <span className="text-sm font-semibold text-blue-800">
                  Recepciones reportadas — pendiente confirmación de Logística ({pendientes.length})
                </span>
              </div>
              <div className="space-y-2">
                {pendientes.map((r: any) => (
                  <div key={r.id} className="flex items-center bg-white rounded border px-3 py-2">
                    <span className="text-sm">
                      <strong>{r.cantidadRecibida}</strong> x {r.itemDescripcion}
                      <span className="text-muted-foreground"> ({r.itemCodigo})</span>
                      {' '}desde{' '}
                      <span className="font-medium">{r.ordenCompraItem?.ordenCompra?.numero || 'OC'}</span>
                      {' '}el{' '}
                      <span className="text-muted-foreground">{formatDate(r.fechaRecepcion)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Banner recepciones — estado "en_almacen" (proyectos puede confirmar entrega) */}
        {(() => {
          const enAlmacen = recepcionesPendientes.filter((r: any) => r.estado === 'en_almacen')
          if (enAlmacen.length === 0 || !puedeConfirmarRecepcion) return null
          return (
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <Warehouse className="h-4 w-4 text-green-600" />
                <span className="text-sm font-semibold text-green-800">
                  En almacén — confirmar entrega a proyecto ({enAlmacen.length})
                </span>
              </div>
              <div className="space-y-2">
                {enAlmacen.map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between bg-white rounded border px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <span className="text-sm">
                        <CheckCircle2 className="h-3.5 w-3.5 text-green-500 inline mr-1" />
                        <strong>{r.cantidadRecibida}</strong> x {r.itemDescripcion}
                        <span className="text-muted-foreground"> ({r.itemCodigo})</span>
                        {' — '}
                        <span className="text-muted-foreground">
                          Recibido en almacén{r.confirmadoPor?.name && ` por ${r.confirmadoPor.name}`}
                          {' el '}{formatDate(r.fechaConfirmacion || r.fechaRecepcion)}
                        </span>
                      </span>
                      {/* Volvió a almacén porque el proyecto lo devolvió: sin esta
                          marca parecería un ítem que nunca salió. */}
                      {r.fechaRechazoProyecto && (
                        <div className="text-xs text-red-700 mt-1">
                          <AlertTriangle className="h-3 w-3 inline mr-1" />
                          <span className="font-medium">Devuelto por disconformidad</span>
                          {r.observacionesConformidad && `: ${r.observacionesConformidad}`}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 ml-3 flex-shrink-0">
                      <Button
                        size="sm"
                        variant="default"
                        className="h-7 text-xs bg-green-600 hover:bg-green-700"
                        disabled={procesandoRecepcion === r.id}
                        onClick={() => handleConfirmarRecepcion(r.id, 'proyecto')}
                      >
                        <Package className="h-3 w-3 mr-1" />
                        Confirmar entrega a proyecto
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                        disabled={procesandoRecepcion === r.id}
                        onClick={() => {
                          setRechazarDialog({ open: true, recepcionId: r.id })
                          setRechazarObservaciones('')
                        }}
                      >
                        <X className="h-3 w-3 mr-1" />
                        Rechazar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Banner recepciones — estado "entregado_proyecto": esperando MI conformidad.
            Último paso del ciclo: Logística ya despachó, falta que el proyecto
            confirme que recibió lo que pidió. */}
        {(() => {
          const porConfirmar = recepcionesPendientes.filter((r: any) => r.estado === 'entregado_proyecto')
          if (porConfirmar.length === 0) return null
          return (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-1">
                <PackageCheck className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-semibold text-amber-900">
                  Entregado — confirma que lo recibiste ({porConfirmar.length})
                </span>
              </div>
              <p className="text-xs text-amber-800 mb-3">
                {puedeDarConformidad
                  ? 'Logística despachó estos ítems. Confirma la recepción para cerrar el pedido.'
                  : 'Logística despachó estos ítems. El solicitante del pedido debe confirmar la recepción.'}
              </p>
              <div className="space-y-2">
                {porConfirmar.map((r: any) => (
                  <div key={r.id} className="bg-white border border-amber-200 rounded p-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs">
                      <span className="font-medium">{r.cantidadRecibida} x {r.itemCodigo}</span>
                      {' — '}
                      <span className="text-muted-foreground">
                        Despachado{r.entregadoPor?.name && ` por ${r.entregadoPor.name}`}
                        {r.fechaEntregaProyecto && ` el ${formatDate(r.fechaEntregaProyecto)}`}
                      </span>
                    </span>
                    {puedeDarConformidad && (
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="h-7 text-xs bg-green-600 hover:bg-green-700"
                          disabled={procesandoRecepcion === r.id}
                          onClick={() => handleConformidad(r.id)}
                        >
                          <PackageCheck className="h-3 w-3 mr-1" />
                          Recibí todo
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          disabled={procesandoRecepcion === r.id}
                          onClick={() => {
                            setConformidadDialog({ id: r.id, cantidad: r.cantidadRecibida, codigo: r.itemCodigo, unidad: r.unidad || 'und' })
                            setConformidadCantidad(String(r.cantidadRecibida))
                            setConformidadObs('')
                          }}
                        >
                          Recibí menos
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                          disabled={procesandoRecepcion === r.id}
                          onClick={() => { setDisconformidadDialog(r.id); setDisconformidadMotivo('') }}
                        >
                          Problema
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Dialog conformidad parcial */}
        <Dialog open={!!conformidadDialog} onOpenChange={(open) => { if (!open) setConformidadDialog(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Confirmar cantidad recibida</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              Se despacharon <strong>{conformidadDialog?.cantidad} {conformidadDialog?.unidad}</strong> de {conformidadDialog?.codigo}.
              Indica cuánto llegó realmente; la diferencia vuelve a quedar pendiente en el pedido.
            </p>
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="conformidadCantidad">Cantidad recibida</Label>
                <Input
                  id="conformidadCantidad"
                  type="number"
                  min="0"
                  step="any"
                  max={conformidadDialog?.cantidad}
                  value={conformidadCantidad}
                  onChange={(e) => setConformidadCantidad(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="conformidadObs">Observaciones</Label>
                <Textarea
                  id="conformidadObs"
                  placeholder="Ej: llegaron 8 de 10, faltaron 2 unidades"
                  value={conformidadObs}
                  onChange={(e) => setConformidadObs(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConformidadDialog(null)}>Cancelar</Button>
              <Button
                disabled={procesandoRecepcion !== null}
                onClick={() => {
                  const cant = parseFloat(conformidadCantidad)
                  if (!Number.isFinite(cant) || cant <= 0) { toast.error('Indica una cantidad válida'); return }
                  if (conformidadDialog && cant > conformidadDialog.cantidad) {
                    toast.error(`No puede superar lo entregado (${conformidadDialog.cantidad})`); return
                  }
                  if (conformidadDialog && cant < conformidadDialog.cantidad && !conformidadObs.trim()) {
                    toast.error('Explica por qué recibiste menos'); return
                  }
                  if (conformidadDialog) handleConformidad(conformidadDialog.id, cant, conformidadObs.trim() || undefined)
                }}
              >
                Confirmar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dialog disconformidad */}
        <Dialog open={!!disconformidadDialog} onOpenChange={(open) => { if (!open) setDisconformidadDialog(null) }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Reportar problema con la entrega</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              El ítem vuelve a la cola de Logística y el stock regresa al almacén.
              Úsalo si no llegó, llegó dañado o no corresponde a lo pedido.
            </p>
            <div className="space-y-1">
              <Label htmlFor="disconformidadMotivo">Motivo (obligatorio)</Label>
              <Textarea
                id="disconformidadMotivo"
                placeholder="Ej: el material llegó dañado / nunca llegó a obra"
                value={disconformidadMotivo}
                onChange={(e) => setDisconformidadMotivo(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setDisconformidadDialog(null)}>Cancelar</Button>
              <Button
                variant="destructive"
                disabled={!disconformidadMotivo.trim() || procesandoRecepcion !== null}
                onClick={handleDisconformidad}
              >
                Reportar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Dialog rechazar recepción */}
        <Dialog open={rechazarDialog.open} onOpenChange={(open) => { if (!open) setRechazarDialog({ open: false, recepcionId: null }) }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Rechazar recepción</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Indica el motivo del rechazo. Esta acción no actualizará las cantidades del pedido.
              </p>
              <Textarea
                placeholder="Motivo del rechazo (obligatorio)..."
                value={rechazarObservaciones}
                onChange={(e) => setRechazarObservaciones(e.target.value)}
                rows={3}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setRechazarDialog({ open: false, recepcionId: null })}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={!rechazarObservaciones.trim() || procesandoRecepcion !== null}
                onClick={handleRechazarRecepcion}
              >
                Rechazar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Banner recepciones rechazadas */}
        {(() => {
          const rechazadas = recepcionesPendientes.filter((r: any) => r.estado === 'rechazado')
          if (rechazadas.length === 0) return null
          return (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <AlertCircle className="h-4 w-4 text-red-600" />
                <span className="text-sm font-semibold text-red-800">
                  {rechazadas.length} item{rechazadas.length !== 1 ? 's' : ''} rechazado{rechazadas.length !== 1 ? 's' : ''} en recepción — requieren atención
                </span>
              </div>
              <div className="space-y-2">
                {rechazadas.map((r: any) => (
                  <div key={r.id} className="flex items-center justify-between bg-white rounded border px-3 py-2">
                    <span className="text-sm text-red-700">
                      <strong>{r.cantidadRecibida}</strong> x {r.itemDescripcion}
                      <span className="text-muted-foreground"> ({r.itemCodigo})</span>
                      {' — '}{r.motivoRechazo || r.observaciones || 'Sin motivo'}
                    </span>
                    <button
                      onClick={() => setRechazoDetalleModal(r)}
                      className="text-[10px] text-red-600 hover:text-red-800 underline ml-2 flex-shrink-0"
                    >
                      Ver detalle
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )
        })()}

        {/* Stats: en celular una sola tira (las 4 tarjetas ocupaban media pantalla). */}
        <div className="md:hidden rounded-lg border bg-white px-3 py-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span><span className="font-semibold">{stats.totalItems}</span> ítems</span>
            <span className="font-semibold text-emerald-600">{formatCurrency(stats.totalCost)}</span>
            <span><span className="font-semibold text-green-600">{stats.entregados}</span> entregados</span>
            <span className="font-medium">{stats.progress.toFixed(0)}%</span>
          </div>
          <Progress value={stats.progress} className="mt-1.5 h-1.5" />
        </div>
        <div className="hidden md:grid grid-cols-4 gap-3">
          <div className="bg-white rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Items</span>
              <Package className="h-3.5 w-3.5 text-blue-500" />
            </div>
            <p className="text-xl font-bold mt-1">{stats.totalItems}</p>
          </div>
          <div className="bg-white rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Costo Total</span>
              <span className="text-[10px] text-emerald-600">$</span>
            </div>
            <p className="text-xl font-bold mt-1 text-emerald-600">{formatCurrency(stats.totalCost)}</p>
          </div>
          <div className="bg-white rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Entregados</span>
              <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
            </div>
            <p className="text-xl font-bold mt-1 text-green-600">{stats.entregados}</p>
          </div>
          <div className="bg-white rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Progreso</span>
              <span className="text-[10px] font-medium">{stats.progress.toFixed(0)}%</span>
            </div>
            <Progress value={stats.progress} className="h-2 mt-2" />
          </div>
        </div>

        {/* 🟤 Alerta: items entregados sin costo */}
        {!['entregado', 'cancelado'].includes(pedido.estado) && (() => {
          const sinCosto = (pedido.items || []).filter((i: any) => (i.cantidadAtendida || 0) > 0 && (!i.costoTotal || i.costoTotal === 0))
          if (sinCosto.length === 0) return null
          return (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
              <div className="flex items-start gap-2 text-[11px]">
                <AlertTriangle className="h-3.5 w-3.5 text-yellow-600 mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-medium text-yellow-800">
                    {sinCosto.length} item{sinCosto.length !== 1 ? 's' : ''} entregado{sinCosto.length !== 1 ? 's' : ''} sin costo registrado — el costo del proyecto puede estar subestimado
                  </p>
                  <div className="mt-1.5 space-y-0.5">
                    {sinCosto.map((i: any) => (
                      <div key={i.id} className="text-yellow-700">
                        {i.codigo} — {i.descripcion}
                      </div>
                    ))}
                  </div>
                  <Link
                    href={`/logistica/pedidos/${pedidoId}`}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-yellow-700 hover:text-yellow-900 underline mt-1.5"
                  >
                    Registrar costos en Logística
                  </Link>
                </div>
              </div>
            </div>
          )
        })()}

        {/* Info del pedido */}
        <div className="bg-white rounded-lg border p-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
            <div className="flex items-center gap-2">
              <User className="h-3.5 w-3.5 text-gray-400" />
              <div>
                <span className="text-muted-foreground">Responsable</span>
                <p className="font-medium">{pedido.responsable?.name || 'Sin asignar'}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5 text-gray-400" />
              <div>
                <span className="text-muted-foreground">Fecha Pedido</span>
                <p className="font-medium">{formatDate(pedido.fechaPedido)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-gray-400" />
              <div>
                <span className="text-muted-foreground">Fecha Necesaria</span>
                <p className="font-medium">{pedido.fechaNecesaria ? formatDate(pedido.fechaNecesaria) : '—'}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Truck className="h-3.5 w-3.5 text-gray-400" />
              <div>
                <span className="text-muted-foreground">Entrega Estimada</span>
                <p className="font-medium">{pedido.fechaEntregaEstimada ? formatDate(pedido.fechaEntregaEstimada) : '—'}</p>
              </div>
            </div>
            {(pedido as any).lista && (
              <div className="flex items-center gap-2">
                <List className="h-3.5 w-3.5 text-gray-400" />
                <div>
                  <span className="text-muted-foreground">Lista Origen</span>
                  <Link
                    href={`/proyectos/${proyectoId}/listas/${(pedido as any).lista.id}`}
                    className="font-medium text-blue-600 hover:underline flex items-center gap-1"
                  >
                    {(pedido as any).lista.codigo || (pedido as any).lista.nombre}
                    <ExternalLink className="h-2.5 w-2.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>

          {pedido.observacion && (
            <div className="mt-3 pt-3 border-t">
              <div className="flex items-start gap-2 text-xs">
                <FileText className="h-3.5 w-3.5 text-gray-400 mt-0.5" />
                <p className="text-muted-foreground">{pedido.observacion}</p>
              </div>
            </div>
          )}
        </div>

        {/* Items del pedido */}
        <div className="bg-white rounded-lg border">
          <div className="px-4 py-3 border-b bg-gray-50/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-blue-600" />
              <span className="text-sm font-medium">Items del Pedido</span>
              <div className="flex items-center border rounded-md">
                <Button
                  variant={vistaItems === 'compacta' ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setVistaItems('compacta')}
                  className="h-6 px-2 rounded-r-none"
                  title="Compacta (campo): qué es, cuánto pedido/llegó y cuándo"
                >
                  <AlignJustify className="h-3 w-3" />
                </Button>
                <Button
                  variant={vistaItems === 'completa' ? 'secondary' : 'ghost'}
                  size="sm"
                  onClick={() => setVistaItems('completa')}
                  className="h-6 px-2 rounded-l-none"
                  title="Completa: con costos y acciones"
                >
                  <List className="h-3 w-3" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="text-[10px] h-5">
                {stats.entregados} entregados
              </Badge>
              <Badge variant="outline" className="text-[10px] h-5">
                {stats.pendientes} pendientes
              </Badge>
              {pedido.estado !== 'borrador' && (() => {
                const comprables = (pedido.items || []).filter((i: any) => i.tipoItem !== 'servicio')
                if (comprables.length === 0) return null
                const conCompra = comprables.filter((i: any) => comprasDeItem(i).length > 0).length
                const completo = conCompra === comprables.length
                return (
                  <Badge
                    variant="outline"
                    className={cn('text-[10px] h-5', completo ? 'border-blue-200 bg-blue-50 text-blue-700' : conCompra > 0 ? 'border-amber-200 bg-amber-50 text-amber-700' : 'text-gray-500')}
                    title="Ítems que ya tienen orden de compra o requerimiento"
                  >
                    {conCompra}/{comprables.length} con OC o REQ
                  </Badge>
                )
              })()}
              <Button
                variant="outline"
                size="sm"
                className="h-6 text-[10px] gap-1"
                onClick={() => setShowAgregarDeListaModal(true)}
              >
                + Item de Lista
              </Button>
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] gap-1"
                        onClick={() => { setModoItemDirecto('catalogo'); setShowItemDirectoModal(true) }}
                        disabled={!tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador', 'proyectos'])}
                      >
                        + Item de Catálogo
                      </Button>
                    </span>
                  </TooltipTrigger>
                  {!tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador', 'proyectos']) && (
                    <TooltipContent>
                      <p className="text-xs">No tienes permiso para agregar ítems directos</p>
                    </TooltipContent>
                  )}
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] gap-1 border-amber-300 text-amber-700 hover:bg-amber-50"
                        onClick={() => { setModoItemDirecto('libre'); setShowItemDirectoModal(true) }}
                        disabled={!tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador', 'proyectos'])}
                      >
                        + Item libre
                      </Button>
                    </span>
                  </TooltipTrigger>
                  {!tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador', 'proyectos']) && (
                    <TooltipContent>
                      <p className="text-xs">No tienes permiso para agregar ítems directos</p>
                    </TooltipContent>
                  )}
                  {tieneRol(session, ['admin', 'gerente', 'logistico', 'coordinador_logistico', 'gestor', 'coordinador', 'proyectos']) && (
                    <TooltipContent>
                      <p className="text-xs">Algo que no está en ninguna lista ni en el catálogo</p>
                    </TooltipContent>
                  )}
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] gap-1 border-blue-300 text-blue-700 hover:bg-blue-50"
                        onClick={() => setShowDesdeArchivo(true)}
                        disabled={!tieneRol(session, ROLES_ITEM_PEDIDO)}
                      >
                        <Sparkles className="h-3 w-3" /> Agregar con IA
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="text-xs">
                      {tieneRol(session, ROLES_ITEM_PEDIDO)
                        ? 'La IA lee una lista escrita a mano, una captura, un PDF o un Excel y arma los ítems'
                        : 'No tienes permiso para agregar ítems'}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </div>
          </div>

          {itemsIncompletos > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="flex-1 min-w-[12rem]">
                {itemsIncompletos} ítem(s) llevan menos de lo que falta pedir en la lista.
              </span>
              <Button size="sm" className="h-7 text-xs" onClick={handleCompletarPendiente} disabled={completando}>
                {completando ? 'Completando…' : 'Completar con lo pendiente'}
              </Button>
            </div>
          )}

          {pedido.items && pedido.items.length > 0 && vistaItems === 'compacta' ? (
            /* Vista compacta (campo): qué es, cuánto se pidió / llegó y cuándo llega.
               Sin costos ni acciones. 4 columnas: entra sin scroll horizontal en el celular. */
            <div /* sin scroll interno: baja con la página y la cabecera se pega arriba */>
              <table className="w-full text-xs">
                <thead className={CABECERA_FIJA_PAGINA}>
                  <tr>
                    <th className="w-7 px-1 py-1.5 text-center font-medium text-gray-400">#</th>
                    <th className="px-2 py-1.5 text-left font-medium text-gray-600">Ítem</th>
                    <th className="w-16 px-1 py-1.5 text-center font-medium text-gray-600" title="Pedido / llegó">Cant.</th>
                    <th className="w-24 px-1 py-1.5 text-center font-medium text-gray-600">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {localPedidoItems.map((item: any, idx: number) => {
                    const pedida = item.cantidadPedida || 0
                    const llego = item.cantidadAtendida || 0
                    const fReal = item.fechaEntregaReal
                    const fEstimada = item.fechaEntregaEstimada
                    const atrasada = !fReal && fEstimada && pedido.fechaNecesaria && new Date(fEstimada) > new Date(pedido.fechaNecesaria)
                    const refPlano = item.listaEquipoItem?.comentarioRevision
                    return (
                      <tr key={item.id} className={cn('align-top', idx % 2 === 1 && 'bg-gray-50/40')}>
                        <td className="px-1 py-1.5 text-center text-[10px] text-gray-400 tabular-nums">{idx + 1}</td>
                        <td className="px-2 py-1.5 min-w-0">
                          <p className="text-xs text-gray-900 leading-snug">{item.descripcion}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-gray-500">
                            <span className="font-mono">{item.codigo}</span>
                            {item.marca && item.marca !== 'SIN-MARCA' && <span>· {item.marca}</span>}
                          </div>
                          <ComprasItem item={item} pedidoEstado={pedido.estado} />
                          {refPlano && (
                            <p className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-blue-700" title={refPlano}>{refPlano}</p>
                          )}
                          {item.comentarioLogistica && (
                            <p className="mt-0.5 line-clamp-2 text-[10px] italic leading-tight text-amber-700" title={item.comentarioLogistica}>{item.comentarioLogistica}</p>
                          )}
                        </td>
                        <td className="px-1 py-1.5 text-center whitespace-nowrap">
                          {(() => {
                            const tope = topeItem(item)
                            const deLista = item.listaEquipoItem?.cantidad
                            const corto = pedido.estado === 'borrador' && tope != null && tope > pedida + 1e-9
                            const contenido = (
                              <>
                                <div>
                                  <span className={cn('font-semibold', corto ? 'text-amber-700' : 'text-gray-900')}>{pedida}</span>
                                  {deLista != null && deLista !== pedida && <span className="text-[10px] text-gray-500"> de {deLista}</span>}
                                  {' '}<span className="text-[10px] text-gray-500">{item.unidad}</span>
                                </div>
                                {pedido.estado === 'borrador' ? (
                                  <div className="text-[10px] text-blue-600">✏️ editar</div>
                                ) : (
                                  <div className={cn('text-[10px] tabular-nums', llego >= pedida && pedida > 0 ? 'text-green-600' : llego > 0 ? 'text-blue-600' : 'text-gray-400')}>
                                    llegó {llego}
                                  </div>
                                )}
                              </>
                            )
                            // En borrador la cantidad se toca para editar (en el celular
                            // el lápiz de la vista completa queda fuera de la pantalla).
                            return pedido.estado === 'borrador' ? (
                              <button type="button" className="w-full rounded px-1 py-0.5 hover:bg-blue-50" onClick={() => abrirEditarItem(item)}>
                                {contenido}
                              </button>
                            ) : contenido
                          })()}
                        </td>
                        <td className="px-1 py-1.5 text-center">
                          {item.tipoItem === 'servicio' ? (
                            <Badge className={cn('text-[10px] px-1.5 py-0', item.estadoEntrega === 'entregado' ? 'bg-purple-100 text-purple-700 hover:bg-purple-100 border-purple-200' : 'bg-purple-50 text-purple-600 hover:bg-purple-50 border-purple-200')}>
                              {item.estadoEntrega === 'entregado' ? 'Ejecutado' : 'Pend. ejecución'}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0', getEstadoBadge(item.estado))}>
                              {item.estado}
                            </Badge>
                          )}
                          {(fReal || fEstimada) && (
                            <div className={cn('mt-0.5 text-[10px]', fReal ? 'text-green-600' : atrasada ? 'font-medium text-red-600' : 'text-gray-500')}>
                              {fReal ? `llegó ${formatDate(fReal)}` : `llega ${formatDate(fEstimada)}`}
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : pedido.items && pedido.items.length > 0 ? (
            /* Vista completa: scrollea por dentro para que la cabecera quede fija al bajar
               (y en el celular la tabla se desplaza de lado sin mover la página). */
            <div className={CONTENEDOR_TABLA_SCROLL}>
              <table className="w-full text-xs">
                <thead className={CABECERA_FIJA}>
                  <tr className="border-b">
                    <th className="w-5 p-0" />
                    <th className="px-2 py-2 text-center font-medium text-gray-400 w-7">#</th>
                    <th className="px-3 py-2 text-left font-medium text-gray-600">Código</th>
                    <th className="px-3 py-2 text-left font-medium text-gray-600">Descripción / Proveedor</th>
                    <th className="px-3 py-2 text-center font-medium text-gray-600">Unidad</th>
                    <th className="px-3 py-2 text-center font-medium text-gray-600 w-20">Cant.</th>
                    <th className="px-3 py-2 text-center font-medium text-gray-600">Estado</th>
                    <th className="px-3 py-2 text-center font-medium text-gray-600 w-24">Entrega</th>
                    <th className="px-3 py-2 text-right font-medium text-gray-600">Costo</th>
                    {pedido.estado === 'borrador' && <th className="px-3 py-2 w-8" />}
                  </tr>
                </thead>
                <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleDragEndPedidoItems}>
                  <SortableContext items={localPedidoItems.map((i: any) => i.id)} strategy={verticalListSortingStrategy}>
                <tbody className="divide-y">
                  {localPedidoItems.map((item: any, idx: number) => (
                    <SortablePedidoItemRow key={item.id} id={item.id}>
                    {(dragHandle) => (<>
                      {dragHandle}
                      <td className="px-2 py-2 text-center text-[10px] text-gray-400 w-7 select-none">{idx + 1}</td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium">{item.codigo}</span>
                          <TipoItemBadge tipoItem={(item as any).tipoItem} catalogoEquipoId={(item as any).catalogoEquipoId} />
                        </div>
                      </td>
                      <td className="px-3 py-2 text-gray-600 max-w-[240px]">
                        <p className="line-clamp-2 leading-snug text-xs">{item.descripcion}</p>
                        {(item as any).marca && (
                          <p className="text-[10px] text-muted-foreground/60 mt-0.5 truncate">
                            {(item as any).marca}
                          </p>
                        )}
                        {((item as any).proveedorNombre || (item as any).listaEquipoItem?.proveedor?.nombre) && (
                          <p className="text-[10px] text-muted-foreground/70 mt-0.5 truncate">
                            {(item as any).proveedorNombre || (item as any).listaEquipoItem?.proveedor?.nombre}
                          </p>
                        )}
                        <ComprasItem item={item} pedidoEstado={pedido.estado} />
                        {(item as any).comentarioLogistica && (
                          <p className="text-[10px] text-amber-600/80 italic mt-0.5 truncate">
                            {(item as any).comentarioLogistica}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center text-gray-500">{item.unidad}</td>
                      <td className="px-3 py-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <span className="font-medium text-blue-600">{item.cantidadPedida}</span>
                          <span className="text-gray-300 text-xs">/</span>
                          <span className="font-medium text-green-600">{item.cantidadAtendida || 0}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-center">
                        {(item as any).tipoItem === 'servicio' && (item as any).estadoEntrega === 'entregado' ? (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Badge className="text-[10px] px-1.5 py-0 bg-purple-100 text-purple-700 hover:bg-purple-100 border-purple-200">
                                  <Wrench className="h-2.5 w-2.5 mr-0.5" />
                                  Ejecutado
                                </Badge>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p className="text-xs">
                                  Servicio ejecutado{(item as any).fechaEntregaReal ? ` el ${formatDate((item as any).fechaEntregaReal)}` : ''}
                                </p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        ) : (item as any).tipoItem === 'servicio' && (!item.estado || item.estado === 'pendiente') ? (
                          <Badge className="text-[10px] px-1.5 py-0 bg-purple-50 text-purple-600 hover:bg-purple-50 border-purple-200">
                            <Clock className="h-2.5 w-2.5 mr-0.5" />
                            Pend. ejecución
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className={cn('text-[10px] px-1.5 py-0', getEstadoBadge(item.estado))}
                          >
                            {item.estado}
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        {(() => {
                          const ted = (item as any).tiempoEntregaDias
                          const te = (item as any).tiempoEntrega
                          const fEstimada = (item as any).fechaEntregaEstimada
                          const fReal = (item as any).fechaEntregaReal
                          const hasTiempo = ted != null || !!te
                          const hasFecha = !!fReal || !!fEstimada
                          if (!hasTiempo && !hasFecha) return <span className="text-gray-400">—</span>
                          return (
                            <div className="space-y-0.5">
                              {hasTiempo && (
                                <div className="text-[10px] text-gray-600">
                                  {ted != null ? `${ted} día${ted !== 1 ? 's' : ''}` : te}
                                </div>
                              )}
                              {hasFecha && (
                                <div className={cn('text-[10px]',
                                  fReal ? 'text-green-600' :
                                  pedido.fechaNecesaria && fEstimada && new Date(fEstimada) > new Date(pedido.fechaNecesaria)
                                    ? 'font-medium text-red-600' : 'text-gray-600'
                                )}>
                                  {formatDate(fReal || fEstimada)}
                                </div>
                              )}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="px-3 py-2 text-right font-medium text-emerald-600">
                        {item.costoTotal ? formatCurrency(item.costoTotal) : '—'}
                        {!item.costoTotal && (item as any).catalogoEquipo?.precioLogistica && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <div className="flex items-center justify-end gap-0.5 text-[10px] text-amber-600 cursor-help mt-0.5">
                                <Zap className="h-2.5 w-2.5" />
                                <span>Ref: {formatCurrency((item as any).catalogoEquipo.precioLogistica * ((item as any).cantidadPedida || 1))}</span>
                              </div>
                            </TooltipTrigger>
                            <TooltipContent side="left" className="text-xs max-w-[200px]">
                              <p className="font-medium">Precio de referencia (catálogo)</p>
                              <p className="text-muted-foreground text-[10px]">Último precio logístico: {formatCurrency((item as any).catalogoEquipo.precioLogistica)} × {(item as any).cantidadPedida || 1}</p>
                              {(item as any).catalogoEquipo?.fechaActualizacion && (
                                <p className="text-muted-foreground text-[10px] mt-0.5">
                                  Actualizado: {formatDate((item as any).catalogoEquipo.fechaActualizacion)}
                                </p>
                              )}
                              <p className="text-amber-600 text-[10px] mt-1">Sin cotización confirmada.</p>
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </td>
                      {pedido.estado === 'borrador' && (
                        <td className="px-2 py-2">
                          <div className="flex items-center gap-0.5">
                            <button
                              onClick={() => abrirEditarItem(item)}
                              className="p-1 rounded hover:bg-blue-50 text-gray-400 hover:text-blue-500 transition-colors"
                              title="Editar item"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setConfirmDeleteItem({ id: item.id, codigo: item.codigo })}
                              disabled={deletingItemId === item.id}
                              className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"
                              title="Eliminar item"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </>)}
                    </SortablePedidoItemRow>
                  ))}
                </tbody>
                  </SortableContext>
                </DndContext>
              </table>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Package className="h-10 w-10 text-gray-300 mb-3" />
              <p className="text-sm text-muted-foreground">No hay items en este pedido</p>
            </div>
          )}

          {/* Resumen footer */}
          {pedido.items && pedido.items.length > 0 && (
            <div className="px-4 py-3 border-t bg-gray-50">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-green-500" />
                    <span className="text-muted-foreground">Entregados:</span>
                    <span className="font-medium">{stats.entregados}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500" />
                    <span className="text-muted-foreground">Parciales:</span>
                    <span className="font-medium">{stats.parciales}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-gray-400" />
                    <span className="text-muted-foreground">Pendientes:</span>
                    <span className="font-medium">{stats.pendientes}</span>
                  </span>
                </div>
                {/* El costo es de compras: en la vista compacta (campo) no se muestra. */}
                {vistaItems === 'completa' && (
                  <span className="font-medium text-emerald-600">
                    Total: {formatCurrency(stats.totalCost)}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Historial Colapsable */}
        <div className="space-y-1 pt-3 border-t">
          <Collapsible open={showHistory} onOpenChange={setShowHistory}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="w-full justify-between h-8 px-2 text-xs">
                <span className="flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5 text-orange-600" />
                  Historial de Cambios
                </span>
                <ChevronRight className={cn('h-3.5 w-3.5 transition-transform', showHistory && 'rotate-90')} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <PedidoEquipoHistorial pedidoId={pedidoId} className="w-full" />
            </CollapsibleContent>
          </Collapsible>
        </div>

        {/* Timeline de Trazabilidad */}
        {(pedido as any)?.eventosTrazabilidad?.length > 0 && (
          <PedidoEquipoTimeline eventos={(pedido as any).eventosTrazabilidad} />
        )}
      </div>

      {/* Modal de edición */}
      <PedidoEquipoEditModal
        pedido={pedido}
        open={showEditModal}
        onOpenChange={setShowEditModal}
        onUpdated={(pedidoActualizado) => setPedido(pedidoActualizado)}
        fields={['nombre', 'fechaNecesaria', 'observacion']}
      />

      {/* Modal de item directo */}
      <PedidoItemDirectoModal
        open={showItemDirectoModal}
        onClose={() => setShowItemDirectoModal(false)}
        pedidoId={pedidoId}
        modo={modoItemDirecto}
        onCreated={async () => {
          // Refresh pedido data
          const pedidoData = await getPedidoEquipoById(pedidoId)
          if (pedidoData) setPedido(pedidoData)
        }}
      />

      {/* Lista de materiales leída de una foto, un PDF o un Excel */}
      <PedidoDesdeArchivoModal
        open={showDesdeArchivo}
        onClose={() => setShowDesdeArchivo(false)}
        modo="agregar"
        pedidoId={pedidoId}
        onCreated={async () => {
          const pedidoData = await getPedidoEquipoById(pedidoId)
          if (pedidoData) setPedido(pedidoData)
        }}
      />

      {/* Modal detalle de rechazo */}
      <Dialog open={!!rechazoDetalleModal} onOpenChange={(open) => { if (!open) { setRechazoDetalleModal(null); setRevertirRechazo({ confirmando: false, motivo: '', procesando: false }) } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-medium flex items-center gap-2 text-red-700">
              <AlertCircle className="h-4 w-4" />
              Recepción Rechazada
            </DialogTitle>
          </DialogHeader>
          {rechazoDetalleModal && (
            <div className="space-y-3 text-xs">
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 space-y-2">
                <div>
                  <span className="text-muted-foreground">Item rechazado</span>
                  <p className="font-medium">{rechazoDetalleModal.cantidadRecibida} x {rechazoDetalleModal.itemCodigo} — {rechazoDetalleModal.itemDescripcion}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Motivo del rechazo</span>
                  <p className="font-medium text-red-700">{rechazoDetalleModal.motivoRechazo || rechazoDetalleModal.observaciones || 'Sin motivo registrado'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-muted-foreground">Rechazado por</span>
                  <p className="font-medium">{rechazoDetalleModal.rechazadoPor?.name || 'No registrado'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Fecha de rechazo</span>
                  <p className="font-medium">{rechazoDetalleModal.fechaRechazo ? formatDate(rechazoDetalleModal.fechaRechazo) : 'No registrada'}</p>
                </div>
              </div>
              <div>
                <span className="text-muted-foreground">Desde OC</span>
                <p className="font-medium">{rechazoDetalleModal.ordenCompraItem?.ordenCompra?.numero || 'N/A'}</p>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <p className="text-[10px] font-medium text-amber-800 mb-1">Posibles acciones:</p>
                <ul className="text-[10px] text-amber-700 space-y-0.5 list-disc list-inside">
                  <li>Contactar proveedor para reenvío</li>
                  <li>Solicitar nuevo pedido</li>
                  <li>Gestionar garantía / devolución</li>
                </ul>
              </div>
              {/* Revertir rechazo — solo admin/gerente */}
              {tieneRol(session, ['admin', 'gerente']) && (
                <>
                  {!revertirRechazo.confirmando ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full h-8 text-xs text-amber-700 border-amber-300 hover:bg-amber-50"
                      onClick={() => setRevertirRechazo({ confirmando: true, motivo: '', procesando: false })}
                    >
                      <RefreshCw className="h-3 w-3 mr-1" />
                      Revertir rechazo
                    </Button>
                  ) : (
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
                      <p className="text-[11px] font-medium text-amber-800">
                        ¿Revertir este rechazo? El item volverá a estado pendiente.
                      </p>
                      <Textarea
                        placeholder="Motivo de reversión (opcional)..."
                        value={revertirRechazo.motivo}
                        onChange={(e) => setRevertirRechazo(prev => ({ ...prev, motivo: e.target.value }))}
                        rows={2}
                        className="text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-[10px]"
                          disabled={revertirRechazo.procesando}
                          onClick={() => setRevertirRechazo({ confirmando: false, motivo: '', procesando: false })}
                        >
                          Cancelar
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 text-[10px] bg-amber-600 hover:bg-amber-700"
                          disabled={revertirRechazo.procesando}
                          onClick={async () => {
                            setRevertirRechazo(prev => ({ ...prev, procesando: true }))
                            try {
                              const res = await fetch(`/api/recepcion-pendiente/${rechazoDetalleModal.id}/revertir`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ observaciones: revertirRechazo.motivo }),
                              })
                              if (!res.ok) {
                                const data = await res.json()
                                throw new Error(data.error || 'Error al revertir')
                              }
                              toast.success('Rechazo revertido. Item vuelve a pendiente.')
                              setRechazoDetalleModal(null)
                              setRevertirRechazo({ confirmando: false, motivo: '', procesando: false })
                              await reloadPedido()
                            } catch (err: any) {
                              toast.error(err.message || 'Error al revertir rechazo')
                              setRevertirRechazo(prev => ({ ...prev, procesando: false }))
                            }
                          }}
                        >
                          Confirmar reversión
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => { setRechazoDetalleModal(null); setRevertirRechazo({ confirmando: false, motivo: '', procesando: false }) }}>
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog de confirmación de eliminación */}
      <DeleteWithValidationDialog
        open={deleteValidation.dialogOpen}
        onOpenChange={(open) => !open && deleteValidation.cancelDelete()}
        checking={deleteValidation.checking}
        deleting={deleteValidation.deleting}
        allowed={deleteValidation.canDeleteResult?.allowed ?? null}
        blockers={deleteValidation.canDeleteResult?.blockers ?? []}
        message={deleteValidation.canDeleteResult?.message ?? ''}
        onConfirm={deleteValidation.confirmDelete}
        onCancel={deleteValidation.cancelDelete}
        entityLabel="pedido"
      />

      {/* Modal agregar de lista */}
      <AgregarDeListaModal
        open={showAgregarDeListaModal}
        onClose={() => setShowAgregarDeListaModal(false)}
        pedidoId={pedidoId}
        proyectoId={proyectoId}
        listaIdPrincipal={(pedido as any).listaId}
        onCreated={reloadPedido}
      />

      {/* Dialog editar item */}
      <Dialog open={!!editItem} onOpenChange={(open) => { if (!open && !editSaving) setEditItem(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm">Editar item</DialogTitle>
          </DialogHeader>
          {editItem && (
            <div className="space-y-3 py-1">
              <p className="text-xs text-muted-foreground font-mono truncate">{editItem.codigo} — {editItem.descripcion}</p>
              <div>
                <label className="text-[10px] text-muted-foreground font-medium">Cantidad *</label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min={0}
                    max={editItem.max ?? undefined}
                    value={editItem.cantidad}
                    onChange={(e) => setEditItem({ ...editItem, cantidad: Number(e.target.value) })}
                    className="w-full h-8 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {editItem.max != null && editItem.max !== editItem.cantidad && (
                    <Button type="button" variant="outline" size="sm" className="h-8 shrink-0 text-xs" onClick={() => setEditItem({ ...editItem, cantidad: editItem.max! })}>
                      Todo ({editItem.max})
                    </Button>
                  )}
                </div>
                {editItem.max != null && (
                  <p className={cn('mt-1 text-[10px]', editItem.cantidad > editItem.max + 1e-9 ? 'text-red-600 font-medium' : 'text-muted-foreground')}>
                    Máx. {editItem.max} {editItem.unidad}: lo que falta pedir de este ítem en la lista.
                  </p>
                )}
              </div>
              <div>
                <label className="text-[10px] text-muted-foreground font-medium">Comentario</label>
                <input
                  type="text"
                  value={editItem.comentario}
                  onChange={(e) => setEditItem({ ...editItem, comentario: e.target.value })}
                  placeholder="Comentario adicional..."
                  className="mt-1 w-full h-8 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" className="text-xs h-8" onClick={() => setEditItem(null)} disabled={editSaving}>
              Cancelar
            </Button>
            <Button size="sm" className="text-xs h-8" onClick={handleSaveEditItem} disabled={editSaving || !editItem?.cantidad}>
              {editSaving ? 'Guardando...' : 'Guardar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog confirmar eliminar item */}
      <Dialog open={!!confirmDeleteItem} onOpenChange={(open) => { if (!open) setConfirmDeleteItem(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Eliminar item</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            ¿Eliminar el item <span className="font-mono font-medium text-foreground">{confirmDeleteItem?.codigo}</span>? Esta acción no se puede deshacer.
          </p>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteItem(null)} disabled={!!deletingItemId}>
              Cancelar
            </Button>
            <Button variant="destructive" size="sm" onClick={handleDeleteItem} disabled={!!deletingItemId}>
              {deletingItemId ? 'Eliminando...' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
