/**
 * 🎯 Equipment Orders Page - Minimalist Version
 * Focuses on showing orders clearly
 */

'use client'

import { useEffect, useState, useMemo, memo } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import {
  PedidoEquipo,
  PedidoEquipoPayload,
  PedidoEquipoUpdatePayload,
  PedidoEquipoItemUpdatePayload,
  PedidoEquipoItemPayload,
  ListaEquipo,
  Proyecto,
} from '@/types'
import {
  getPedidoEquipos,
  createPedidoEquipo,
  updatePedidoEquipo,
  reordenarPedidosEquipo,
} from '@/lib/services/pedidoEquipo'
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
import {
  createPedidoEquipoItem,
  updatePedidoEquipoItem,
  deletePedidoEquipoItem,
} from '@/lib/services/pedidoEquipoItem'
import { getListaEquiposPorProyecto } from '@/lib/services/listaEquipo'
import { getProyectoById } from '@/lib/services/proyecto'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  ArrowLeft,
  Package,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertCircle,
  Truck,
  Eye,
  Trash2,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ShoppingCart,
  Zap,
  Send,
  X,
  GripVertical,
  AlignJustify,
  List,
  Sparkles,
} from 'lucide-react'
import { useVistaCompacta, CONTENEDOR_TABLA_SCROLL, CABECERA_FIJA, CABECERA_FIJA_PAGINA } from '@/hooks/useVistaCompacta'
import { BarraAvance } from '@/components/shared/BarraAvance'
import { abreviarNombre, hoyComoFechaSola } from '@/lib/utils'

/** Nombre a mostrar del pedido: el suyo o, si no tiene, el de la lista de la que salió. */
const nombrePedido = (p: any): string | null => p?.nombre || p?.lista?.nombre || p?.listaEquipo?.nombre || null

/** Cuántos ítems llegaron completos, de cuántos tiene el pedido. */
function avanceEntrega(items: any[] = []) {
  const total = items.length
  const entregados = items.filter(
    (i: any) => (i.cantidadPedida || 0) > 0 && (i.cantidadAtendida || 0) >= i.cantidadPedida
  ).length
  return { entregados, total }
}

/**
 * Lo que logística tiene que decir sobre la entrega, sacado de los ítems.
 *
 * La cabecera del pedido tiene `fechaEntregaReal`, pero casi nunca se llena:
 * de 62 pedidos entregados o parciales, 56 la tenían vacía mientras sus ítems
 * sí traían la fecha. El dato real vive en el ítem —909 de 1266 lo tienen—,
 * así que se deriva de ahí y se usa la cabecera solo como respaldo.
 *
 * `fechaEntregaEstimada` no entra: está vacía en los 1266 ítems y los 98
 * pedidos abiertos porque no hay ninguna pantalla donde escribirla.
 */
function entregaDeLogistica(pedido: any) {
  const items = pedido.items || []
  const { entregados, total } = avanceEntrega(items)

  const fechas = items
    .map((i: any) => i.fechaEntregaReal)
    .filter(Boolean)
    .map((f: string | Date) => new Date(f))
    .sort((a: Date, b: Date) => b.getTime() - a.getTime())
  const ultima: Date | null = fechas[0] ?? (pedido.fechaEntregaReal ? new Date(pedido.fechaEntregaReal) : null)

  if (total > 0 && entregados >= total) {
    return { tono: 'completo' as const, fecha: ultima, parcial: null, diasVencido: null }
  }
  if (entregados > 0) {
    return { tono: 'parcial' as const, fecha: ultima, parcial: `${entregados} de ${total}`, diasVencido: null }
  }

  // Nada entregado: lo único que se puede decir es si ya se pasó de la fecha.
  //
  // Las dos fechas se comparan como DÍA y no como instante. `fechaNecesaria` se
  // guarda a medianoche UTC y `Date.now()` es un instante: pasadas las 19:00 de
  // Lima ese instante ya cayó en el día UTC siguiente, y un pedido urgente
  // creado para hoy aparecía "vencido hace 1 d" la misma tarde en que se creó.
  //
  // Y la fecha se vence al terminar el día, no al empezarlo: un pedido para el
  // 6 no está vencido el 6. Por eso 0 es "vence hoy" y no "vencido hace 0 d".
  const necesaria = pedido.fechaNecesaria ? new Date(pedido.fechaNecesaria) : null
  const diasVencido = necesaria
    ? Math.round(
        (hoyComoFechaSola().getTime() -
          Date.UTC(necesaria.getUTCFullYear(), necesaria.getUTCMonth(), necesaria.getUTCDate())) /
          86400000,
      )
    : null
  return {
    tono: diasVencido !== null && diasVencido > 0 ? ('vencido' as const) : ('pendiente' as const),
    fecha: null,
    parcial: null,
    diasVencido,
  }
}
import Link from 'next/link'
import PedidoEquipoModalCrear from '@/components/equipos/PedidoEquipoModalCrear'
import ModalPedidoUrgente from '@/components/logistica/ModalPedidoUrgente'
import { PedidoDesdeArchivoModal } from '@/components/equipos/PedidoDesdeArchivoModal'
import { ROLES_ITEM_PEDIDO } from '@/lib/pedidos/rolesPedidoArchivo'
import { tieneRol } from '@/lib/auth/roles'
import { useDeleteWithValidation } from '@/hooks/useDeleteWithValidation'
import { DeleteWithValidationDialog } from '@/components/DeleteWithValidationDialog'

// Skeleton minimalista
function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Skeleton className="h-5 w-5" />
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-5 w-32 ml-auto" />
      </div>
      <div className="flex gap-3">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="border rounded-lg">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex gap-4 p-3 border-b last:border-0">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-5 w-24" />
          </div>
        ))}
      </div>
    </div>
  )
}

function SortablePedidoRow({ pedido, disabled, onClick, children }: {
  pedido: PedidoEquipo;
  disabled: boolean;
  onClick: () => void;
  children: (dragHandle: React.ReactNode) => React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: pedido.id,
    disabled,
  });
  const dragHandle = (
    <TableCell className="w-6 p-0 pl-1" onClick={(e) => e.stopPropagation()}>
      <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1">
        <GripVertical className="h-3.5 w-3.5 text-gray-400 opacity-0 group-hover:opacity-100" />
      </div>
    </TableCell>
  );
  return (
    <TableRow
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="group cursor-pointer hover:bg-muted/50"
      onClick={onClick}
    >
      {children(dragHandle)}
    </TableRow>
  );
}

// Componente de tabla de pedidos
const PedidosTable = memo(function PedidosTable({
  pedidos,
  proyectoId,
  onRefresh,
  loading
}: {
  pedidos: PedidoEquipo[]
  proyectoId: string
  onRefresh: () => void
  loading: boolean
}) {
  const router = useRouter()
  const [search, setSearch] = useState('')
  const [filterEstado, setFilterEstado] = useState('all')
  const [localPedidos, setLocalPedidos] = useState<PedidoEquipo[]>([])
  // Compacta (campo): qué pedido es, ítems, cuándo llega y estado; sin montos ni acciones.
  const [vista, setVista] = useVistaCompacta('proyectoPedidos.vista')

  useEffect(() => {
    setLocalPedidos([...pedidos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)))
  }, [pedidos])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const canDrag = !search && filterEstado === 'all'

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIdx = localPedidos.findIndex(p => p.id === active.id)
    const newIdx = localPedidos.findIndex(p => p.id === over.id)
    if (oldIdx === -1 || newIdx === -1) return
    const reordenados = arrayMove(localPedidos, oldIdx, newIdx).map((p, i) => ({ ...p, orden: i }))
    setLocalPedidos(reordenados)
    try {
      await reordenarPedidosEquipo(reordenados.map(p => ({ id: p.id, orden: p.orden })))
    } catch {
      toast.error('Error al guardar el orden')
      setLocalPedidos([...pedidos].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0)))
    }
  }

  const deleteValidation = useDeleteWithValidation({
    entity: 'pedidoEquipo',
    deleteEndpoint: (id) => `/api/pedido-equipo/${id}`,
    onSuccess: () => {
      toast.success('Pedido eliminado')
      onRefresh()
    },
    onError: (error) => toast.error(error),
  })
  const [sortField, setSortField] = useState<string>('createdAt')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')

  const filteredPedidos = useMemo(() => {
    let result = canDrag ? localPedidos : [...localPedidos]

    if (search) {
      const term = search.toLowerCase()
      result = result.filter(pedido =>
        pedido.codigo?.toLowerCase().includes(term) ||
        (pedido as any).proveedor?.toLowerCase().includes(term) ||
        (pedido as any).descripcion?.toLowerCase().includes(term)
      )
    }

    if (filterEstado !== 'all') {
      result = result.filter(pedido => pedido.estado === filterEstado)
    }

    return result
  }, [localPedidos, search, filterEstado, canDrag])

  const sortedPedidos = useMemo(() => {
    if (canDrag) return filteredPedidos
    return [...filteredPedidos].sort((a, b) => {
      let aVal: any = a[sortField as keyof PedidoEquipo]
      let bVal: any = b[sortField as keyof PedidoEquipo]

      if (['createdAt', 'fechaPedido', 'fechaNecesaria', 'fechaEntregaEstimada', 'fechaEntregaReal'].includes(sortField)) {
        aVal = aVal ? new Date(aVal).getTime() : 0
        bVal = bVal ? new Date(bVal).getTime() : 0
      }

      if (sortField === 'montoTotal') {
        aVal = a.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0
        bVal = b.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0
      }

      if (aVal == null || bVal == null) return 0
      if (aVal < bVal) return sortDir === 'asc' ? -1 : 1
      if (aVal > bVal) return sortDir === 'asc' ? 1 : -1
      return 0
    })
  }, [filteredPedidos, sortField, sortDir, canDrag])

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const SortIcon = ({ field }: { field: string }) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 ml-1 opacity-40" />
    return sortDir === 'asc'
      ? <ArrowUp className="h-3 w-3 ml-1" />
      : <ArrowDown className="h-3 w-3 ml-1" />
  }

  const getEstadoBadge = (estado: string) => {
    const estados: Record<string, { icon: any; className: string; label: string }> = {
      borrador:  { icon: Clock, className: 'bg-gray-100 text-gray-700', label: 'Borrador' },
      enviado:   { icon: Send, className: 'bg-blue-100 text-blue-700', label: 'Enviado' },
      aprobado:  { icon: CheckCircle2, className: 'bg-purple-100 text-purple-700', label: 'Aprobado' },
      atendido:  { icon: CheckCircle2, className: 'bg-amber-100 text-amber-700', label: 'Atendido' },
      parcial:   { icon: Package, className: 'bg-orange-100 text-orange-700', label: 'Parcial' },
      entregado: { icon: Truck, className: 'bg-green-100 text-green-700', label: 'Entregado' },
      cancelado: { icon: X, className: 'bg-red-100 text-red-700', label: 'Cancelado' },
    }

    const config = estados[estado?.toLowerCase()] || { icon: AlertCircle, className: 'bg-gray-100 text-gray-600', label: estado }
    const Icon = config.icon

    return (
      <Badge className={`${config.className} text-xs font-normal`}>
        <Icon className="h-3 w-3 mr-1" />
        {config.label}
      </Badge>
    )
  }

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return '-'
    // Parse as local date to avoid UTC offset shifting the day
    const str = typeof date === 'string' ? date : date.toISOString()
    const [year, month, day] = str.split('T')[0].split('-').map(Number)
    return new Date(year, month - 1, day).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
  }

  const formatCurrency = (amount: number) => {
    return `$${amount.toLocaleString('es-PE', { minimumFractionDigits: 2 })}`
  }

  return (
    <div className="space-y-3">
      {/* Filtros compactos */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar pedido..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-9 text-sm"
          />
        </div>

        <Select value={filterEstado} onValueChange={setFilterEstado}>
          <SelectTrigger className="w-36 h-9 text-sm">
            <SelectValue placeholder="Estado" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="borrador">Borrador</SelectItem>
            <SelectItem value="enviado">Enviado</SelectItem>
            <SelectItem value="aprobado">Aprobado</SelectItem>
            <SelectItem value="atendido">Atendido</SelectItem>
            <SelectItem value="parcial">Parcial</SelectItem>
            <SelectItem value="entregado">Entregado</SelectItem>
            <SelectItem value="cancelado">Cancelado</SelectItem>
          </SelectContent>
        </Select>

        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={loading}
          className="h-9"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>

        <div className="flex items-center border rounded-md">
          <Button
            variant={vista === 'compacta' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setVista('compacta')}
            className="h-7 px-2 rounded-r-none"
            title="Compacta (campo): ítems, cuándo llega y estado"
          >
            <AlignJustify className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant={vista === 'completa' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => setVista('completa')}
            className="h-7 px-2 rounded-l-none"
            title="Completa: con montos, fechas y acciones"
          >
            <List className="h-3.5 w-3.5" />
          </Button>
        </div>

        <span className="text-xs text-muted-foreground ml-auto">
          {sortedPedidos.length} de {pedidos.length} pedidos
        </span>
      </div>

      {/* Tabla */}
      <div className="border rounded-lg overflow-clip">
        {vista === 'compacta' ? (
          <div>
            <table className="w-full text-xs">
              <thead className={CABECERA_FIJA_PAGINA}>
                <tr>
                  <th className="px-2 py-2 text-left font-medium text-gray-600">Pedido</th>
                  <th className="w-16 px-1 py-2 text-center font-medium text-gray-600">Ítems</th>
                  <th className="w-24 px-1 py-2 text-center font-medium text-gray-600">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sortedPedidos.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                      {search || filterEstado !== 'all' ? 'No se encontraron pedidos' : 'Sin pedidos registrados'}
                    </td>
                  </tr>
                ) : sortedPedidos.map((pedido, idx) => {
                  const p = pedido as any
                  const items = pedido.items || []
                  const proveedores = new Set(items.map((i: any) => i.proveedorNombre || i.listaEquipoItem?.proveedor?.nombre).filter(Boolean))
                  const proveedor = proveedores.size === 0 ? null : proveedores.size === 1 ? [...proveedores][0] : 'Varios proveedores'
                  const llegaron = items.filter((i: any) => (i.cantidadPedida || 0) > 0 && (i.cantidadAtendida || 0) >= i.cantidadPedida).length
                  const entregado = pedido.estado === 'entregado'
                  // Cuándo llega: la real si ya llegó; si no, la estimada (en rojo si pasa la necesaria) o la necesaria.
                  const fechaLlegada = p.fechaEntregaReal
                    ? `llegó ${formatDate(p.fechaEntregaReal)}`
                    : p.fechaEntregaEstimada ? `llega ${formatDate(p.fechaEntregaEstimada)}` : p.fechaNecesaria ? `necesaria ${formatDate(p.fechaNecesaria)}` : null
                  const tarde = !entregado && !p.fechaEntregaReal && (
                    (p.fechaEntregaEstimada && p.fechaNecesaria && new Date(p.fechaEntregaEstimada) > new Date(p.fechaNecesaria))
                    || (p.fechaNecesaria && new Date(p.fechaNecesaria).getTime() < Date.now())
                  )
                  return (
                    <tr
                      key={pedido.id}
                      className={`cursor-pointer align-top hover:bg-muted/50 ${idx % 2 === 1 ? 'bg-gray-50/40' : ''}`}
                      onClick={() => router.push(`/proyectos/${proyectoId}/pedidos/${pedido.id}`)}
                    >
                      <td className="px-2 py-2 min-w-0">
                        {/* Nombre: el del pedido o, si no tiene, el de la lista de la que salió. */}
                        <p className="text-xs font-medium text-gray-900 leading-snug">{nombrePedido(p) || proveedor || 'Sin proveedor'}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10px] text-gray-500">
                          <span className="font-mono">{pedido.codigo || '-'}</span>
                          {p.esUrgente && <Badge variant="destructive" className="text-[9px] h-4 px-1">URGENTE</Badge>}
                          {nombrePedido(p) && proveedor && <span>· {proveedor}</span>}
                        </div>
                        {fechaLlegada && (
                          <p className={`mt-0.5 text-[10px] ${p.fechaEntregaReal ? 'text-green-600' : tarde ? 'font-medium text-red-600' : 'text-gray-600'}`}>
                            {fechaLlegada}
                          </p>
                        )}
                      </td>
                      <td className="px-1 py-2 text-center whitespace-nowrap">
                        <div className="font-semibold text-gray-900">{items.length}</div>
                        {items.length > 0 && llegaron > 0 && (
                          <div className={`text-[10px] ${llegaron === items.length ? 'text-green-600' : 'text-blue-600'}`}>llegaron {llegaron}</div>
                        )}
                      </td>
                      <td className="px-1 py-2 text-center">{getEstadoBadge(pedido.estado || 'borrador')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
        <Table wrapperClassName={CONTENEDOR_TABLA_SCROLL}>
          <TableHeader className={CABECERA_FIJA}>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              {canDrag && <TableHead className="w-6 p-0" />}
              <TableHead className="w-[120px]">
                <button
                  onClick={() => handleSort('codigo')}
                  className="flex items-center text-xs font-medium"
                >
                  Código<SortIcon field="codigo" />
                </button>
              </TableHead>
              {/* Sin ancho mínimo, las columnas de ancho fijo la apretaban a "METAL...". */}
              <TableHead className="min-w-[220px]">
                <span className="text-xs font-medium">Nombre / Proveedor</span>
              </TableHead>
              <TableHead className="w-[100px] text-xs font-medium">Responsable</TableHead>
              <TableHead className="w-[70px] text-right text-xs font-medium">Items</TableHead>
              <TableHead className="w-[110px] text-right text-xs font-medium">Entregado</TableHead>
              <TableHead className="w-[100px] text-right">
                <button
                  onClick={() => handleSort('montoTotal')}
                  className="flex items-center justify-end w-full text-xs font-medium"
                >
                  Monto<SortIcon field="montoTotal" />
                </button>
              </TableHead>
              {/* Las dos fechas que pone quien pide, juntas: la de pedido es
                  automática y lo que manda es el "para cuándo". */}
              <TableHead className="w-[100px]">
                <button onClick={() => handleSort('fechaNecesaria')} className="flex items-center text-xs font-medium">
                  Solicitado<SortIcon field="fechaNecesaria" />
                </button>
              </TableHead>
              {/* Lo que responde logística. Antes eran "Estimada" y "Entregado":
                  la primera está vacía en los 98 pedidos abiertos porque no hay
                  dónde escribirla, y la segunda leía una cabecera que casi
                  nunca se llena. Ahora sale de los ítems. */}
              <TableHead className="w-[130px] text-xs font-medium">Entrega</TableHead>
              <TableHead className="w-[100px] text-xs font-medium">Estado</TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedPedidos.length === 0 ? (
              <TableRow>
                <TableCell colSpan={canDrag ? 11 : 10} className="text-center py-8 text-muted-foreground text-sm">
                  {search || filterEstado !== 'all' ? 'No se encontraron pedidos' : 'Sin pedidos registrados'}
                </TableCell>
              </TableRow>
            ) : canDrag ? (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                <SortableContext items={sortedPedidos.map(p => p.id)} strategy={verticalListSortingStrategy}>
                  {sortedPedidos.map((pedido) => {
                const montoTotal = pedido.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0
                const totalItems = pedido.items?.length || 0
                const proveedorNames = new Set(
                  pedido.items?.map(i =>
                    (i as any).proveedorNombre || (i as any).listaEquipoItem?.proveedor?.nombre
                  ).filter(Boolean) || []
                )
                const proveedorLabel = proveedorNames.size === 0
                  ? ((pedido as any).esUrgente ? 'Sin asignar' : 'Sin proveedor')
                  : proveedorNames.size === 1 ? [...proveedorNames][0] : 'Varios'
                return (
                  <SortablePedidoRow
                    key={pedido.id}
                    pedido={pedido}
                    disabled={false}
                    onClick={() => router.push(`/proyectos/${proyectoId}/pedidos/${pedido.id}`)}
                  >
                    {(dragHandle) => (<>
                    {dragHandle}
                    <TableCell className="font-mono text-xs text-muted-foreground py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {pedido.codigo || '-'}
                        {(pedido as any).esUrgente && (
                          <Badge variant="destructive" className="text-[9px] h-4 px-1">URGENTE</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-2">
                      <div>
                        {nombrePedido(pedido) && (
                          <span className="text-sm font-medium line-clamp-2 block" title={nombrePedido(pedido) ?? undefined}>{nombrePedido(pedido)}</span>
                        )}
                        <span className={`text-xs line-clamp-1 ${nombrePedido(pedido) ? 'text-muted-foreground' : `font-medium ${proveedorNames.size === 0 ? 'text-muted-foreground' : ''}`}`} title={proveedorLabel}>
                          {proveedorLabel}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2 text-xs text-muted-foreground">
                      <span className="whitespace-nowrap" title={pedido.responsable?.name ?? undefined}>
                        {pedido.responsable?.name ? abreviarNombre(pedido.responsable.name) : '—'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm py-2">
                      {totalItems}
                    </TableCell>
                    <TableCell className="py-2">
                      {(() => {
                        const av = avanceEntrega(pedido.items || [])
                        return <BarraAvance hechos={av.entregados} total={av.total} concepto="ítems entregados" />
                      })()}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-medium py-2">
                      {formatCurrency(montoTotal)}
                    </TableCell>
                    <TableCell className="text-xs py-2">
                      {(pedido as any).fechaNecesaria ? (
                        <div className="leading-tight">
                          <span className={(() => {
                            const diff = new Date((pedido as any).fechaNecesaria).getTime() - Date.now()
                            if (pedido.estado === 'entregado') return 'text-muted-foreground'
                            if (diff < 0) return 'text-red-600 font-medium'
                            if (diff < 7 * 86400000) return 'text-amber-600 font-medium'
                            return 'text-foreground'
                          })()}>
                            para {formatDate((pedido as any).fechaNecesaria)}
                          </span>
                          <span className="block text-[10px] text-muted-foreground">
                            pedido {formatDate((pedido as any).fechaPedido)}
                          </span>
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-xs py-2">
                      {(() => {
                        const e = entregaDeLogistica(pedido)
                        if (e.tono === 'completo') {
                          return (
                            <span className="font-medium text-green-600 whitespace-nowrap">
                              completo{e.fecha ? ` ${formatDate(e.fecha)}` : ''}
                            </span>
                          )
                        }
                        if (e.tono === 'parcial') {
                          return (
                            <div className="leading-tight text-amber-700">
                              <span className="font-medium whitespace-nowrap">parcial {e.parcial}</span>
                              {e.fecha && (
                                <span className="block text-[10px] text-muted-foreground">último {formatDate(e.fecha)}</span>
                              )}
                            </div>
                          )
                        }
                        if (e.tono === 'vencido') {
                          return (
                            <span className="font-medium text-red-600 whitespace-nowrap">
                              vencido hace {e.diasVencido} d
                            </span>
                          )
                        }
                        if (e.diasVencido === 0) {
                          return (
                            <span className="font-medium text-amber-600 whitespace-nowrap">
                              vence hoy
                            </span>
                          )
                        }
                        if (e.diasVencido !== null) {
                          return (
                            <span className="text-muted-foreground whitespace-nowrap">
                              en {-e.diasVencido} d
                            </span>
                          )
                        }
                        return <span className="text-muted-foreground">sin entregas</span>
                      })()}
                    </TableCell>
                    <TableCell className="py-2">
                      {getEstadoBadge(pedido.estado || 'borrador')}
                    </TableCell>
                    <TableCell className="py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0"
                          onClick={() => router.push(`/proyectos/${proyectoId}/pedidos/${pedido.id}`)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {(pedido.estado === 'borrador' || pedido.estado === 'cancelado') && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                            onClick={() => deleteValidation.requestDelete(pedido.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                    </>)}
                  </SortablePedidoRow>
                )
                  })}
                </SortableContext>
              </DndContext>
            ) : (
              sortedPedidos.map((pedido) => {
                const montoTotal = pedido.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0
                const totalItems = pedido.items?.length || 0
                const proveedorNames = new Set(
                  pedido.items?.map(i =>
                    (i as any).proveedorNombre || (i as any).listaEquipoItem?.proveedor?.nombre
                  ).filter(Boolean) || []
                )
                const proveedorLabel = proveedorNames.size === 0
                  ? ((pedido as any).esUrgente ? 'Sin asignar' : 'Sin proveedor')
                  : proveedorNames.size === 1 ? [...proveedorNames][0] : 'Varios'
                return (
                  <TableRow
                    key={pedido.id}
                    className="group cursor-pointer hover:bg-muted/50"
                    onClick={() => router.push(`/proyectos/${proyectoId}/pedidos/${pedido.id}`)}
                  >
                    <TableCell className="font-mono text-xs text-muted-foreground py-2 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        {pedido.codigo || '-'}
                        {(pedido as any).esUrgente && (
                          <Badge variant="destructive" className="text-[9px] h-4 px-1">URGENTE</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-2">
                      <div>
                        {nombrePedido(pedido) && (
                          <span className="text-sm font-medium line-clamp-2 block" title={nombrePedido(pedido) ?? undefined}>{nombrePedido(pedido)}</span>
                        )}
                        <span className={`text-xs line-clamp-1 ${nombrePedido(pedido) ? 'text-muted-foreground' : `font-medium ${proveedorNames.size === 0 ? 'text-muted-foreground' : ''}`}`} title={proveedorLabel}>
                          {proveedorLabel}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="py-2 text-xs text-muted-foreground">
                      <span className="truncate block max-w-[100px]" title={pedido.responsable?.name ?? undefined}>
                        {pedido.responsable?.name || '—'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm py-2">{totalItems}</TableCell>
                    <TableCell className="text-right font-mono text-sm font-medium py-2">{formatCurrency(montoTotal)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground py-2">{formatDate((pedido as any).fechaPedido)}</TableCell>
                    <TableCell className="text-xs py-2">
                      {(pedido as any).fechaNecesaria ? (
                        <span className={(() => {
                          const diff = new Date((pedido as any).fechaNecesaria).getTime() - Date.now()
                          if (pedido.estado === 'entregado') return 'text-muted-foreground'
                          if (diff < 0) return 'text-red-600 font-medium'
                          if (diff < 7 * 86400000) return 'text-amber-600 font-medium'
                          return 'text-foreground'
                        })()}>
                          {formatDate((pedido as any).fechaNecesaria)}
                        </span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground py-2">{formatDate((pedido as any).fechaEntregaEstimada)}</TableCell>
                    <TableCell className="text-xs py-2">
                      {(pedido as any).fechaEntregaReal ? (
                        <span className="text-green-600 font-medium">{formatDate((pedido as any).fechaEntregaReal)}</span>
                      ) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="py-2">{getEstadoBadge(pedido.estado || 'borrador')}</TableCell>
                    <TableCell className="py-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0"
                          onClick={() => router.push(`/proyectos/${proyectoId}/pedidos/${pedido.id}`)}>
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        {(pedido.estado === 'borrador' || pedido.estado === 'cancelado') && (
                          <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                            onClick={() => deleteValidation.requestDelete(pedido.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
        )}
      </div>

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
    </div>
  )
})

export default function PedidosProyectoPage() {
  const { id: proyectoId } = useParams<{ id: string }>()
  const { data: session } = useSession()
  const router = useRouter()

  const [pedidos, setPedidos] = useState<PedidoEquipo[]>([])
  const [listas, setListas] = useState<ListaEquipo[]>([])
  const [proyecto, setProyecto] = useState<Proyecto | null>(null)
  const [loading, setLoading] = useState(true)
  const [showModalUrgente, setShowModalUrgente] = useState(false)
  const [showUrgenteFoto, setShowUrgenteFoto] = useState(false)

  const cargarDatos = async () => {
    try {
      setLoading(true)
      const [proyectoData, pedidosData, listasData] = await Promise.all([
        getProyectoById(proyectoId),
        getPedidoEquipos(proyectoId),
        getListaEquiposPorProyecto(proyectoId)
      ])
      setProyecto(proyectoData)
      setPedidos(pedidosData || [])
      setListas(listasData || [])
    } catch (err) {
      toast.error('Error al cargar los datos')
    } finally {
      setLoading(false)
    }
  }

  const cargarPedidos = async () => {
    try {
      const data = await getPedidoEquipos(proyectoId)
      setPedidos(data || [])
    } catch {
      toast.error('Error al cargar pedidos')
    }
  }

  const cargarListas = async () => {
    try {
      const data = await getListaEquiposPorProyecto(proyectoId)
      setListas(data || [])
    } catch {
      toast.error('Error al cargar listas')
    }
  }

  useEffect(() => {
    if (proyectoId) cargarDatos()
  }, [proyectoId])

  const handleCreatePedido = async (payload: PedidoEquipoPayload) => {
    const nuevo = await createPedidoEquipo(payload)
    if (nuevo) {
      toast.success('Pedido registrado')
      await cargarPedidos()
      await cargarListas()
      return nuevo
    } else {
      toast.error('Error al registrar pedido')
      return null
    }
  }


  if (loading && !proyecto) return <LoadingSkeleton />

  if (!proyecto) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <Package className="h-12 w-12 text-muted-foreground mb-4" />
        <h3 className="text-lg font-semibold mb-2">Proyecto no encontrado</h3>
        <Button variant="outline" onClick={() => router.push('/proyectos')}>
          Volver a Proyectos
        </Button>
      </div>
    )
  }

  // Stats calculados
  const totalPedidos = pedidos.length
  const pedidosCompletados = pedidos.filter(p => p.estado === 'entregado').length
  const totalItems = pedidos.reduce((total, p) => total + (p.items?.length || 0), 0)
  const montoTotal = pedidos.reduce((total, p) => {
    return total + (p.items?.reduce((sum, item) => sum + (item.costoTotal || 0), 0) || 0)
  }, 0)

  return (
    <div className="space-y-4">
      {/* Header compacto. En móvil las acciones bajan: en una sola fila se
          salían de la pantalla y el botón de crear quedaba cortado. */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 sm:gap-4">
        <div className="space-y-1">
          {/* Volver: lo pone la ruta del layout del proyecto (sube un nivel, al proyecto). */}

          {/* Título con icono */}
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-blue-600" />
            <h1 className="text-lg font-semibold">Pedidos de Equipos</h1>
          </div>

          {/* Stats inline */}
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span>{totalPedidos} pedidos</span>
            <span className="text-green-600">{pedidosCompletados} completados</span>
            <span>{totalItems} items</span>
            <span className="font-mono">${montoTotal.toLocaleString('es-PE', { minimumFractionDigits: 2 })}</span>
          </div>
        </div>

        {/* Acciones */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={() => setShowModalUrgente(true)}
            className="h-8 sm:h-7 text-xs bg-red-600 hover:bg-red-700"
          >
            <Zap className="h-3 w-3 mr-1" />
            Pedido Urgente
          </Button>
          {tieneRol(session, ROLES_ITEM_PEDIDO) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowUrgenteFoto(true)}
              className="h-8 sm:h-7 text-xs border-red-300 text-red-700 hover:bg-red-50"
              title="Crea el pedido urgente y sus ítems leyendo con IA una imagen, un PDF o un Excel de la lista"
            >
              <Sparkles className="h-3 w-3 mr-1" />
              Urgente IA
            </Button>
          )}
          <PedidoEquipoModalCrear
            listas={listas}
            proyectoId={proyectoId}
            responsableId={session?.user.id || ''}
            onCreated={handleCreatePedido}
            onRefresh={cargarListas}
          />
        </div>
      </div>

      {/* Tabla de pedidos - El foco principal */}
      <PedidosTable
        pedidos={pedidos}
        proyectoId={proyectoId}
        onRefresh={cargarDatos}
        loading={loading}
      />

      <PedidoDesdeArchivoModal
        open={showUrgenteFoto}
        onClose={() => setShowUrgenteFoto(false)}
        onCreated={cargarDatos}
        modo="crear"
        proyectoId={proyectoId}
        proyectoNombre={proyecto ? `${proyecto.codigo} — ${proyecto.nombre}` : undefined}
        redirectBase={`/proyectos/${proyectoId}/pedidos`}
      />

      <ModalPedidoUrgente
        isOpen={showModalUrgente}
        onClose={() => setShowModalUrgente(false)}
        onCreated={cargarDatos}
        proyectoId={proyectoId}
        proyectoNombre={proyecto ? `${proyecto.codigo} — ${proyecto.nombre}` : undefined}
        redirectBase={`/proyectos/${proyectoId}/pedidos`}
      />
    </div>
  )
}
