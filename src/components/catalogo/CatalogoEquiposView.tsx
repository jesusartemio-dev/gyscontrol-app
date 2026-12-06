'use client'

import { normalizeStr, coincideBusqueda, relevanciaBusqueda } from '@/lib/utils'

import { useEffect, useState, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useSession } from 'next-auth/react'
import { toast } from 'sonner'
import Link from 'next/link'
import { tieneRol } from '@/lib/auth/roles'
import CatalogoEquipoForm from '@/components/catalogo/CatalogoEquipoForm'
import DescripcionExpandible from '@/components/shared/DescripcionExpandible'
import { BotonesImportExport } from '@/components/catalogo/BotonesImportExport'
import { ModalExportarCatalogo } from '@/components/catalogo/ModalExportarCatalogo'
import { ModalRevisionImport, type ItemNuevoRevision, type ItemDuplicadoRevision } from '@/components/catalogo/ModalRevisionImport'
import { importarEquiposDesdeExcel, descargarPlantillaCatalogoEquipo } from '@/lib/utils/equiposExcel'
import { importarEquiposDesdeExcelValidado } from '@/lib/utils/equiposImportUtils'
import { recalcularCatalogoEquipo } from '@/lib/utils/recalculoCatalogoEquipo'
import { getCategoriasEquipo } from '@/lib/services/categoriaEquipo'
import { getUnidades } from '@/lib/services/unidad'
import { getCatalogoEquipos, getCatalogoEquiposParaImport, createCatalogoEquipo, updateCatalogoEquipo, deleteCatalogoEquipo } from '@/lib/services/catalogoEquipo'
import { getVistaConfig, getCatalogoEquiposVista, updateEquipoVista, type Vista, type VistaConfig } from '@/lib/services/catalogoEquipoVista'
import CatalogoEquipoPrecioHistorial from '@/components/catalogo/CatalogoEquipoPrecioHistorial'
import ImportarPdfDialog from '@/components/catalogo/ImportarPdfDialog'
import type { CatalogoEquipo, CatalogoEquipoPayload, CategoriaEquipo, Unidad } from '@/types'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Card, CardContent } from '@/components/ui/card'
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Tooltip, TooltipContent, TooltipProvider, TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Plus, Search, Package, Pencil, Trash2, X, Loader2, AlertCircle,
  CheckCircle, Clock, XCircle, ChevronDown, ChevronUp,
  ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  BarChart3, Filter, Sparkles, BookOpen,
} from 'lucide-react'

type CatalogoEquipoConId = CatalogoEquipoPayload & { id: string }

const VISTA_LABELS: Record<Vista, string> = {
  admin: 'Catálogo Equipos',
  comercial: 'Catálogo Equipos',
  logistica: 'Catálogo Equipos',
  proyectos: 'Catálogo Equipos',
}

const ALL_COLUMNS = [
  { key: 'codigo', label: 'Código / Descripción', align: 'left' as const },
  { key: 'catUndMarca', label: 'Cat / Und / Marca', align: 'left' as const },
  { key: 'uso', label: 'Uso', align: 'center' as const },
  { key: 'precioLogistica', label: 'Precio\nLogística', align: 'right' as const },
  { key: 'precioReal', label: 'Precio\nReal', align: 'right' as const },
  { key: 'precioGerencia', label: 'Precio\nGerencia', align: 'right' as const },
  { key: 'precioLista', label: 'Precio\nLista', align: 'right' as const },
  { key: 'factores', label: 'Factor\nC / V', align: 'center' as const },
  { key: 'precioInterno', label: 'Precio\nInterno', align: 'right' as const },
  { key: 'precioVenta', label: 'Precio\nVenta', align: 'right' as const },
  { key: 'estado', label: 'Estado', align: 'left' as const },
  { key: 'updatedInfo', label: 'Actualización', align: 'left' as const },
] as const

type ColumnKey = typeof ALL_COLUMNS[number]['key']

const formatCurrency = (amount: number | undefined): string => {
  if (amount == null) return '—'
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2
  }).format(amount)
}

// --- Animation variants ---
const rowVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.2 } },
  exit: { opacity: 0, x: -10, transition: { duration: 0.15 } }
}

// --- Status config with icons ---
const STATUS_CONFIG: Record<string, { icon: typeof CheckCircle; color: string; bg: string }> = {
  activo:    { icon: CheckCircle, color: 'text-emerald-700', bg: 'bg-emerald-50 border-emerald-200' },
  aprobado:  { icon: CheckCircle, color: 'text-blue-700', bg: 'bg-blue-50 border-blue-200' },
  pendiente: { icon: Clock, color: 'text-amber-700', bg: 'bg-amber-50 border-amber-200' },
  rechazado: { icon: XCircle, color: 'text-red-700', bg: 'bg-red-50 border-red-200' },
}

// --- Pagination ---
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const
const DEFAULT_PAGE_SIZE = 25

interface CatalogoEquiposViewProps {
  vista: Vista
}

export default function CatalogoEquiposView({ vista }: CatalogoEquiposViewProps) {
  const { data: session } = useSession()
  const puedeEditarPreciosSensibles = tieneRol(session, ['admin', 'gerente'])
  const [equipos, setEquipos] = useState<Partial<CatalogoEquipo>[]>([])
  const [loading, setLoading] = useState(true)
  const [vistaConfig, setVistaConfig] = useState<VistaConfig | null>(null)
  const [importando, setImportando] = useState(false)
  const [errores, setErrores] = useState<string[]>([])
  const [revisionNuevos, setRevisionNuevos] = useState<ItemNuevoRevision[]>([])
  const [revisionDuplicados, setRevisionDuplicados] = useState<ItemDuplicadoRevision[]>([])
  const [showRevisionModal, setShowRevisionModal] = useState(false)
  const [submittingRevision, setSubmittingRevision] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showPdfImport, setShowPdfImport] = useState(false)
  const [showExportModal, setShowExportModal] = useState(false)
  const [allCategorias, setAllCategorias] = useState<CategoriaEquipo[]>([])
  const [allUnidades, setAllUnidades] = useState<Unidad[]>([])

  // Filters
  const [searchTerm, setSearchTerm] = useState('')
  const [categoriaFiltro, setCategoriaFiltro] = useState('__ALL__')
  const [estadoFiltro, setEstadoFiltro] = useState('__ALL__')
  const [usoFiltro, setUsoFiltro] = useState('__ALL__')
  const [marcaFiltro, setMarcaFiltro] = useState('__ALL__')

  // Edit state
  const [editTarget, setEditTarget] = useState<Partial<CatalogoEquipo> | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Partial<CatalogoEquipo> | null>(null)
  const [eliminando, setEliminando] = useState(false)

  // Pagination
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE)

  // UI state
  const [filtersExpanded, setFiltersExpanded] = useState(true)
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null)
  const [showCategoriasGuia, setShowCategoriasGuia] = useState(false)
  const [buscarCategoria, setBuscarCategoria] = useState('')

  const hasCol = (key: string) => vistaConfig?.columnas.includes(key) ?? false
  const canCreate = vistaConfig?.permisos.canCreate ?? false
  const canEdit = vistaConfig?.permisos.canEdit ?? false
  const canDelete = vistaConfig?.permisos.canDelete ?? false
  const canImport = vistaConfig?.permisos.canImport ?? false
  const canExport = vistaConfig?.permisos.canExport ?? false
  const camposEditables = vistaConfig?.permisos.camposEditables ?? []
  const showActionsColumn = canEdit || canDelete

  const visibleColumns = useMemo(() =>
    ALL_COLUMNS.filter(col => {
      if (col.key === 'updatedInfo') return true
      if (col.key === 'codigo') return vistaConfig?.columnas.includes('codigo') || vistaConfig?.columnas.includes('descripcion')
      if (col.key === 'catUndMarca') return vistaConfig?.columnas.includes('categoria') || vistaConfig?.columnas.includes('unidad') || vistaConfig?.columnas.includes('marca')
      if (col.key === 'factores') return vistaConfig?.columnas.includes('factorCosto') || vistaConfig?.columnas.includes('factorVenta')
      return vistaConfig?.columnas.includes(col.key)
    }),
    [vistaConfig]
  )

  const cargarDatos = async () => {
    try {
      setLoading(true)
      const [config, data, cats, units] = await Promise.all([
        getVistaConfig(vista),
        getCatalogoEquiposVista(vista),
        getCategoriasEquipo(),
        getUnidades(),
      ])
      setVistaConfig(config)
      setEquipos(data)
      setAllCategorias(cats)
      setAllUnidades(units)
    } catch (err) {
      console.error('Error al cargar datos:', err)
      toast.error('Error al cargar equipos')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    cargarDatos()
  }, [vista])

  // Reset page on filter change
  useEffect(() => {
    setCurrentPage(1)
  }, [searchTerm, categoriaFiltro, estadoFiltro, usoFiltro, marcaFiltro])

  // Memoized filter values
  const categorias = useMemo(() =>
    ([...new Set(equipos.map(eq => eq.categoriaEquipo?.nombre).filter(Boolean))] as string[])
      .sort((a, b) => a.localeCompare(b, 'es')),
    [equipos]
  )

  // Marcas disponibles según los filtros activos (excluyendo el propio filtro de marca)
  const marcasDisponibles = useMemo(() => {
    const base = equipos.filter(eq => {
      const tieneUso = ((eq as any)._count?.cotizacionEquipoItem || 0) + ((eq as any)._count?.proyectoEquipoCotizadoItem || 0) + ((eq as any)._count?.listaEquipoItem || 0) > 0
      return (
        (categoriaFiltro === '__ALL__' || eq.categoriaEquipo?.nombre === categoriaFiltro) &&
        (estadoFiltro === '__ALL__' || eq.estado === estadoFiltro) &&
        (usoFiltro === '__ALL__' || (usoFiltro === 'con_uso' ? tieneUso : !tieneUso)) &&
        coincideBusqueda(`${eq.codigo || ''} ${eq.descripcion || ''} ${eq.marca || ''}`, searchTerm)
      )
    })
    return [...new Set(base.map(eq => eq.marca).filter(Boolean))].sort() as string[]
  }, [equipos, categoriaFiltro, estadoFiltro, usoFiltro, searchTerm])

  const equiposFiltrados = useMemo(() => {
    const base = equipos.filter(eq => {
      const tieneUso = ((eq as any)._count?.cotizacionEquipoItem || 0) + ((eq as any)._count?.proyectoEquipoCotizadoItem || 0) + ((eq as any)._count?.listaEquipoItem || 0) > 0
      return (
        (categoriaFiltro === '__ALL__' || eq.categoriaEquipo?.nombre === categoriaFiltro) &&
        (estadoFiltro === '__ALL__' || eq.estado === estadoFiltro) &&
        (usoFiltro === '__ALL__' || (usoFiltro === 'con_uso' ? tieneUso : !tieneUso)) &&
        (marcaFiltro === '__ALL__' || eq.marca === marcaFiltro) &&
        coincideBusqueda(`${eq.codigo || ''} ${eq.descripcion || ''} ${eq.marca || ''}`, searchTerm)
      )
    })
    if (!searchTerm.trim()) return base
    // Lo que coincide con el código, o arranca con lo buscado, va primero. Si
    // no, el ítem exacto se pierde entre coincidencias a mitad de palabra.
    return base
      .map((eq, orden) => ({
        eq,
        orden,
        rel: relevanciaBusqueda(eq.codigo || '', `${eq.descripcion || ''} ${eq.marca || ''}`, searchTerm),
      }))
      .sort((a, b) => b.rel - a.rel || a.orden - b.orden)
      .map(x => x.eq)
  }, [equipos, categoriaFiltro, estadoFiltro, usoFiltro, marcaFiltro, searchTerm])

  // --- Pagination ---
  const totalPages = Math.max(1, Math.ceil(equiposFiltrados.length / pageSize))
  const paginatedEquipos = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return equiposFiltrados.slice(start, start + pageSize)
  }, [equiposFiltrados, currentPage, pageSize])

  // --- Summary stats ---
  const stats = useMemo(() => {
    const activos = equipos.filter(eq => eq.estado === 'activo').length
    const pendientes = equipos.filter(eq => eq.estado === 'pendiente').length
    const aprobados = equipos.filter(eq => eq.estado === 'aprobado').length
    const rechazados = equipos.filter(eq => eq.estado === 'rechazado').length
    const conUso = equipos.filter(eq => {
      const counts = (eq as any)._count
      return (counts?.cotizacionEquipoItem || 0) + (counts?.proyectoEquipoCotizadoItem || 0) + (counts?.listaEquipoItem || 0) > 0
    }).length
    return { activos, pendientes, aprobados, rechazados, conUso, total: equipos.length }
  }, [equipos])

  // --- Active filters ---
  const activeFilters = useMemo(() => {
    const filters: { key: string; label: string; onClear: () => void }[] = []
    if (searchTerm) filters.push({ key: 'search', label: `"${searchTerm}"`, onClear: () => setSearchTerm('') })
    if (categoriaFiltro !== '__ALL__') filters.push({ key: 'cat', label: categoriaFiltro, onClear: () => setCategoriaFiltro('__ALL__') })
    if (marcaFiltro !== '__ALL__') filters.push({ key: 'marca', label: `Marca: ${marcaFiltro}`, onClear: () => setMarcaFiltro('__ALL__') })
    if (estadoFiltro !== '__ALL__') filters.push({ key: 'estado', label: `Estado: ${estadoFiltro}`, onClear: () => setEstadoFiltro('__ALL__') })
    if (usoFiltro !== '__ALL__') filters.push({ key: 'uso', label: usoFiltro === 'con_uso' ? 'Con uso' : 'Sin uso', onClear: () => setUsoFiltro('__ALL__') })
    return filters
  }, [searchTerm, categoriaFiltro, marcaFiltro, estadoFiltro, usoFiltro])

  const hasActiveFilters = activeFilters.length > 0

  const clearAllFilters = () => {
    setSearchTerm('')
    setCategoriaFiltro('__ALL__')
    setMarcaFiltro('__ALL__')
    setEstadoFiltro('__ALL__')
    setUsoFiltro('__ALL__')
  }

  const handleCreated = () => {
    cargarDatos()
    setShowCreateModal(false)
  }

  const handleOpenPdfImport = async () => {
    if (allCategorias.length === 0 || allUnidades.length === 0) {
      try {
        const [cats, units] = await Promise.all([getCategoriasEquipo(), getUnidades()])
        setAllCategorias(cats)
        setAllUnidades(units)
      } catch {
        toast.error('Error al cargar categorías/unidades')
        return
      }
    }
    setShowPdfImport(true)
  }

  const handleExportar = () => setShowExportModal(true)

  const handleImportar = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportando(true)
    setErrores([])
    try {
      const datos = await importarEquiposDesdeExcel(file)
      const [cats, units, existingEquipos] = await Promise.all([
        getCategoriasEquipo(), getUnidades(), getCatalogoEquiposParaImport()
      ])
      const codigosExistentes = existingEquipos.map(eq => eq.codigo)
      const existentePorCodigo = existingEquipos.reduce((acc, eq) => {
        acc[eq.codigo] = eq; return acc
      }, {} as Record<string, typeof existingEquipos[number]>)

      const { equiposValidos, errores } = await importarEquiposDesdeExcelValidado(datos, cats, units, codigosExistentes)
      if (errores.length > 0) { setErrores(errores); toast.error('Errores en la importación'); return }
      if (equiposValidos.length === 0) { toast('No hay equipos para importar'); return }

      const nuevos: ItemNuevoRevision[] = []
      const duplicados: ItemDuplicadoRevision[] = []

      for (const eq of equiposValidos) {
        const payload: CatalogoEquipoPayload = {
          codigo: eq.codigo, descripcion: eq.descripcion, marca: eq.marca,
          precioLista: eq.precioLista, precioInterno: eq.precioInterno,
          factorCosto: eq.factorCosto, factorVenta: eq.factorVenta,
          precioVenta: eq.precioVenta, categoriaId: eq.categoriaId,
          unidadId: eq.unidadId, estado: eq.estado,
        }
        const categoriaNombre = cats.find((c: CategoriaEquipo) => c.id === eq.categoriaId)?.nombre || ''
        const unidadNombre = units.find((u: Unidad) => u.id === eq.unidadId)?.nombre || ''

        if (codigosExistentes.includes(eq.codigo)) {
          const ex = existentePorCodigo[eq.codigo]
          duplicados.push({
            id: ex.id,
            codigo: eq.codigo,
            nuevo: { descripcion: eq.descripcion, marca: eq.marca, categoriaNombre, unidadNombre, precioLista: eq.precioLista },
            existente: {
              descripcion: ex.descripcion,
              marca: ex.marca,
              categoriaNombre: ex.categoriaEquipo?.nombre || '',
              unidadNombre: ex.unidad?.nombre || '',
              precioLista: ex.precioLista,
            },
            _payload: payload,
          })
        } else {
          nuevos.push({ codigo: eq.codigo, descripcion: eq.descripcion, marca: eq.marca, categoriaNombre, unidadNombre, precioLista: eq.precioLista, _payload: payload })
        }
      }

      setRevisionNuevos(nuevos)
      setRevisionDuplicados(duplicados)
      setShowRevisionModal(true)
    } catch (err) {
      console.error('Error en importación Excel:', err)
      const msg = err instanceof Error ? err.message : 'Error desconocido'
      toast.error(`Error en la importación: ${msg}`)
    }
    finally { setImportando(false); e.target.value = '' }
  }

  const procesarImportacion = async (mantenerPrecios: boolean) => {
    setSubmittingRevision(true)
    try {
      if (revisionNuevos.length > 0) {
        const creados = await Promise.all(
          revisionNuevos.map(item => createCatalogoEquipo(recalcularCatalogoEquipo(item._payload)))
        )
        setEquipos(prev => [...prev, ...creados])
      }
      if (revisionDuplicados.length > 0) {
        await Promise.all(revisionDuplicados.map(item => {
          if (mantenerPrecios) {
            return updateCatalogoEquipo(item.id, {
              descripcion: item._payload.descripcion,
              marca: item._payload.marca,
              categoriaId: item._payload.categoriaId,
              unidadId: item._payload.unidadId,
            })
          }
          return updateCatalogoEquipo(item.id, recalcularCatalogoEquipo(item._payload))
        }))
      }

      const partes = []
      if (revisionNuevos.length > 0) partes.push(`${revisionNuevos.length} creados`)
      if (revisionDuplicados.length > 0) partes.push(`${revisionDuplicados.length} actualizados`)
      toast.success(partes.join(', '))

      setShowRevisionModal(false)
      setRevisionNuevos([])
      setRevisionDuplicados([])
      cargarDatos()
    } catch { toast.error('Error al procesar') }
    finally { setSubmittingRevision(false) }
  }

  const handleUpdated = (actualizado: any) => {
    setEquipos(prev => prev.map(eq => eq.id === actualizado.id ? actualizado : eq))
    setEditTarget(null)
  }

  const handleEditField = async (id: string, field: string, value: string | number) => {
    try {
      const updated = await updateEquipoVista(vista, id, { [field]: value })
      setEquipos(prev => prev.map(eq => eq.id === id ? updated : eq))
    } catch (err: any) {
      toast.error(err.message || 'Error al actualizar')
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget?.id) return
    setEliminando(true)
    try {
      await deleteCatalogoEquipo(deleteTarget.id)
      setEquipos(prev => prev.filter(eq => eq.id !== deleteTarget.id))
      toast.success('Equipo eliminado')
      setDeleteTarget(null)
    } catch { toast.error('Error al eliminar') }
    finally { setEliminando(false) }
  }

  // --- Render helpers ---
  const renderUsageCell = (eq: Partial<CatalogoEquipo>) => {
    const counts = (eq as any)._count
    const c = counts?.cotizacionEquipoItem || 0
    const p = counts?.proyectoEquipoCotizadoItem || 0
    const l = counts?.listaEquipoItem || 0
    if (c + p + l === 0) return <span className="text-muted-foreground text-[10px]">—</span>
    return (
      <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
        {c > 0 && (
          <Tooltip><TooltipTrigger asChild>
            <Link
              href={`/comercial/equipos?tab=consolidado&catalogoEquipoId=${eq.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700 hover:bg-blue-200 cursor-pointer"
            >
              {c}C
            </Link>
          </TooltipTrigger><TooltipContent>{c} ítem{c === 1 ? '' : 's'} en cotizaciones (puede repetirse dentro de una misma cotización)</TooltipContent></Tooltip>
        )}
        {p > 0 && (
          <Tooltip><TooltipTrigger asChild>
            <Link
              href={`/proyectos/equipos?tab=consolidado&catalogoEquipoId=${eq.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700 hover:bg-amber-200 cursor-pointer"
            >
              {p}P
            </Link>
          </TooltipTrigger><TooltipContent>{p} ítem{p === 1 ? '' : 's'} en proyectos (puede repetirse dentro de un mismo proyecto)</TooltipContent></Tooltip>
        )}
        {l > 0 && (
          <Tooltip><TooltipTrigger asChild>
            <Link
              href={`/proyectos/listas?tab=consolidado&catalogoEquipoId=${eq.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-100 text-emerald-700 hover:bg-emerald-200 cursor-pointer"
            >
              {l}L
            </Link>
          </TooltipTrigger><TooltipContent>{l} ítem{l === 1 ? '' : 's'} en listas (puede repetirse dentro de una misma lista)</TooltipContent></Tooltip>
        )}
      </div>
    )
  }

  const formatDate = (date: string | Date | undefined) => {
    if (!date) return '—'
    const d = new Date(date)
    return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  const renderCell = (eq: Partial<CatalogoEquipo>, colKey: ColumnKey) => {
    switch (colKey) {
      case 'codigo':
        return (
          <div className="min-w-[180px]">
            <span className="font-mono text-[11px] font-medium">{eq.codigo}</span>
            {eq.descripcion && (
              <div className="mt-0.5">
                <DescripcionExpandible texto={eq.descripcion} className="text-[10px] text-muted-foreground leading-tight" />
              </div>
            )}
          </div>
        )
      case 'catUndMarca': {
        const catDesc = allCategorias.find(c => c.nombre === eq.categoriaEquipo?.nombre)?.descripcion
        return (
          <div className="space-y-0.5">
            {catDesc ? (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="secondary" className="text-[10px] font-normal cursor-help px-1.5 py-0">{eq.categoriaEquipo?.nombre || '—'}</Badge>
                </TooltipTrigger>
                <TooltipContent side="right" className="max-w-56 text-xs">{catDesc}</TooltipContent>
              </Tooltip>
            ) : (
              <Badge variant="secondary" className="text-[10px] font-normal px-1.5 py-0">{eq.categoriaEquipo?.nombre || '—'}</Badge>
            )}
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
              <span>{eq.unidad?.nombre || '—'}</span>
              <span className="text-muted-foreground/40">·</span>
              <span>{eq.marca || '—'}</span>
            </div>
          </div>
        )
      }
      case 'uso':
        return renderUsageCell(eq)
      case 'precioLogistica':
        return <span className="font-mono text-xs text-muted-foreground">{formatCurrency(eq.precioLogistica)}</span>
      case 'precioReal':
        return <span className="font-mono text-xs text-muted-foreground">{formatCurrency(eq.precioReal)}</span>
      case 'precioGerencia':
        return <span className="font-mono text-xs font-medium text-purple-700">{formatCurrency(eq.precioGerencia)}</span>
      case 'precioLista':
        return <span className="text-muted-foreground font-mono text-xs">{formatCurrency(eq.precioLista)}</span>
      case 'factores':
        return (
          <div className="text-[10px] text-muted-foreground font-mono text-center">
            <span>{(eq.factorCosto ?? 1.00).toFixed(2)}</span>
            <span className="mx-1 text-muted-foreground/40">/</span>
            <span>{(eq.factorVenta ?? 1.15).toFixed(2)}</span>
          </div>
        )
      case 'precioInterno':
        return <span className="font-mono text-xs text-muted-foreground">{formatCurrency(eq.precioInterno)}</span>
      case 'precioVenta':
        return <span className="font-mono text-xs font-medium text-emerald-600">{formatCurrency(eq.precioVenta)}</span>
      case 'estado': {
        const config = STATUS_CONFIG[eq.estado || ''] || STATUS_CONFIG.pendiente
        const StatusIcon = config.icon
        if (canEdit) {
          return (
            <Select value={eq.estado} onValueChange={(value) => eq.id && handleEditField(eq.id, 'estado', value)}>
              <SelectTrigger className={`h-6 w-[100px] text-[10px] border ${config.bg} ${config.color}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(STATUS_CONFIG).map(([value, cfg]) => {
                  const Icon = cfg.icon
                  return (
                    <SelectItem key={value} value={value}>
                      <div className="flex items-center gap-1.5">
                        <Icon className={`h-3 w-3 ${cfg.color}`} />
                        {value.charAt(0).toUpperCase() + value.slice(1)}
                      </div>
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          )
        }
        return (
          <Badge variant="outline" className={`text-[10px] border ${config.bg} ${config.color} gap-1 px-1.5 py-0`}>
            <StatusIcon className="h-3 w-3" />
            {eq.estado}
          </Badge>
        )
      }
      case 'updatedInfo':
        return (
          <div className="space-y-0.5">
            <span className="text-[10px] text-muted-foreground whitespace-nowrap">{formatDate(eq.updatedAt)}</span>
            {eq.updatedByUser?.name && (
              <p className="text-[9px] text-muted-foreground/70 whitespace-nowrap">{eq.updatedByUser.name}</p>
            )}
          </div>
        )
      default:
        return null
    }
  }

  // --- Loading state ---
  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <Skeleton className="h-8 w-48" />
          <div className="flex gap-2"><Skeleton className="h-9 w-24" /><Skeleton className="h-9 w-20" /></div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-16 rounded-lg" />)}
        </div>
        <Skeleton className="h-10 w-full max-w-md" />
        <Card><CardContent className="p-0"><div className="divide-y">
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
            <div key={i} className="flex items-center gap-4 p-3">
              <Skeleton className="h-4 w-20" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div></CardContent></Card>
      </div>
    )
  }

  return (
    <TooltipProvider>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Package className="h-6 w-6 text-primary" />
              <h1 className="text-2xl font-bold tracking-tight">{VISTA_LABELS[vista]}</h1>
            </div>
            <Badge variant="secondary" className="font-normal">
              {hasActiveFilters ? `${equiposFiltrados.length}/` : ''}{equipos.length}
            </Badge>
            {allCategorias.length > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button size="sm" variant="outline" onClick={() => { setBuscarCategoria(''); setShowCategoriasGuia(true) }} className="h-7 w-7 p-0 text-blue-700 border-blue-300 hover:bg-blue-50">
                    <BookOpen className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Guía de categorías</TooltipContent>
              </Tooltip>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Pagination - top right */}
            {equiposFiltrados.length > pageSize && (
              <div className="flex items-center gap-1 mr-2">
                <span className="text-xs text-muted-foreground mr-1">
                  {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, equiposFiltrados.length)} de {equiposFiltrados.length}
                </span>
                <Select value={pageSize.toString()} onValueChange={(v) => { setPageSize(Number(v)); setCurrentPage(1) }}>
                  <SelectTrigger className="h-7 w-[72px] text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAGE_SIZE_OPTIONS.map(n => <SelectItem key={n} value={n.toString()}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" disabled={currentPage === 1}
                  onClick={() => setCurrentPage(1)} className="h-7 w-7 p-0">
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="sm" disabled={currentPage === 1}
                  onClick={() => setCurrentPage(p => p - 1)} className="h-7 w-7 p-0">
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <span className="text-xs px-1 text-muted-foreground">
                  <span className="font-medium text-foreground">{currentPage}</span>/{totalPages}
                </span>
                <Button variant="outline" size="sm" disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(p => p + 1)} className="h-7 w-7 p-0">
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button variant="outline" size="sm" disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(totalPages)} className="h-7 w-7 p-0">
                  <ChevronsRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            {canCreate && (
              <Dialog open={showCreateModal} onOpenChange={setShowCreateModal}>
                <DialogTrigger asChild>
                  <Button size="sm"><Plus className="h-4 w-4 mr-1" />Nuevo</Button>
                </DialogTrigger>
                <DialogContent className="max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Nuevo Equipo</DialogTitle>
                    <DialogDescription>Agrega un equipo al catálogo</DialogDescription>
                  </DialogHeader>
                  <CatalogoEquipoForm
                    vista={vista}
                    camposEditables={camposEditables}
                    camposVisibles={vistaConfig?.columnas}
                    puedeEditarPreciosSensibles={puedeEditarPreciosSensibles}
                    onCreated={handleCreated}
                    onCancel={() => setShowCreateModal(false)}
                  />
                </DialogContent>
              </Dialog>
            )}
            {(canImport || canExport) && (
              <BotonesImportExport
                onExportar={canExport ? handleExportar : undefined}
                onImportar={canImport ? handleImportar : undefined}
                onDescargarPlantilla={(canImport || canExport) ? () => descargarPlantillaCatalogoEquipo().catch(() => toast.error('Error al descargar plantilla')) : undefined}
              />
            )}
            {canImport && (
              <Button size="sm" variant="outline" onClick={handleOpenPdfImport} className="gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-purple-600" />
                Importar PDF
              </Button>
            )}
          </div>
        </div>

        {/* Modal: Exportar */}
        <ModalExportarCatalogo
          isOpen={showExportModal}
          onClose={() => setShowExportModal(false)}
          equiposTotal={equipos as CatalogoEquipo[]}
          equiposFiltrados={equiposFiltrados as CatalogoEquipo[]}
          activeFilters={activeFilters}
        />

        {/* PDF Import Dialog */}
        <ImportarPdfDialog
          open={showPdfImport}
          onClose={() => setShowPdfImport(false)}
          categorias={allCategorias}
          unidades={allUnidades}
          onSuccess={cargarDatos}
        />

        {/* Modal: Guía de categorías */}
        <Dialog open={showCategoriasGuia} onOpenChange={setShowCategoriasGuia}>
          <DialogContent className="sm:max-w-lg max-h-[80vh] flex flex-col">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-blue-700">
                <BookOpen className="h-5 w-5" />
                Guía de Categorías
              </DialogTitle>
              <DialogDescription>
                Referencia de categorías y los tipos de equipos que incluye cada una.
              </DialogDescription>
            </DialogHeader>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Buscar categoría..."
                value={buscarCategoria}
                onChange={e => setBuscarCategoria(e.target.value)}
                className="pl-8 h-8 text-sm"
                autoFocus
              />
            </div>
            <div className="overflow-y-auto flex-1 space-y-2 pr-1">
              {allCategorias
                .filter(c => !buscarCategoria.trim() || normalizeStr(c.nombre).includes(normalizeStr(buscarCategoria)) || normalizeStr(c.descripcion).includes(normalizeStr(buscarCategoria)))
                .map(cat => (
                  <div key={cat.id} className="rounded-lg border p-3 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{cat.nombre}</p>
                    {cat.descripcion ? (
                      <p className="text-xs text-muted-foreground">{cat.descripcion}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground/50 italic">Sin descripción</p>
                    )}
                  </div>
                ))
              }
              {allCategorias.filter(c => !buscarCategoria.trim() || normalizeStr(c.nombre).includes(normalizeStr(buscarCategoria)) || normalizeStr(c.descripcion).includes(normalizeStr(buscarCategoria))).length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">No se encontraron categorías</p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* Stats Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Total', value: stats.total, icon: Package, color: 'text-gray-600' },
            { label: 'Activos', value: stats.activos, icon: CheckCircle, color: 'text-emerald-600' },
            { label: 'Aprobados', value: stats.aprobados, icon: CheckCircle, color: 'text-blue-600' },
            { label: 'Pendientes', value: stats.pendientes, icon: Clock, color: 'text-amber-600' },
            { label: 'Rechazados', value: stats.rechazados, icon: XCircle, color: 'text-red-600' },
            { label: 'Con uso', value: stats.conUso, icon: BarChart3, color: 'text-purple-600' },
          ].map(stat => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center gap-2.5 p-2.5 rounded-lg border bg-card"
            >
              <stat.icon className={`h-4 w-4 shrink-0 ${stat.color}`} />
              <div>
                <p className="text-lg font-semibold leading-none">{stat.value}</p>
                <p className="text-[11px] text-muted-foreground">{stat.label}</p>
              </div>
            </motion.div>
          ))}
        </div>

        {/* Filters Section */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <Button variant="ghost" size="sm" onClick={() => setFiltersExpanded(!filtersExpanded)}
              className="gap-1.5 text-muted-foreground hover:text-foreground -ml-2">
              <Filter className="h-4 w-4" />
              Filtros
              {hasActiveFilters && <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{activeFilters.length}</Badge>}
              {filtersExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </Button>

            {hasActiveFilters && (
              <div className="flex items-center gap-1.5 flex-wrap">
                {activeFilters.map(f => (
                  <Badge key={f.key} variant="secondary" className="gap-1 pr-1 text-xs">
                    {f.label}
                    <button onClick={f.onClear} className="ml-0.5 rounded-full hover:bg-muted-foreground/20 p-0.5">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
                <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-6 px-2 text-xs text-muted-foreground">
                  Limpiar todo
                </Button>
              </div>
            )}
          </div>

          <AnimatePresence>
            {filtersExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="flex flex-wrap items-center gap-3 pb-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input placeholder="Buscar por código, descripción o marca..." value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)} className="pl-9 pr-9 h-9" />
                    {searchTerm && (
                      <Button variant="ghost" size="sm" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7 p-0"
                        onClick={() => setSearchTerm('')}><X className="h-4 w-4" /></Button>
                    )}
                  </div>

                  {hasCol('categoria') && (
                    <Select value={categoriaFiltro} onValueChange={(v) => { setCategoriaFiltro(v); setMarcaFiltro('__ALL__') }}>
                      <SelectTrigger className="w-[180px] h-9">
                        <SelectValue>{categoriaFiltro === '__ALL__' ? 'Categoría: Todas' : categoriaFiltro}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__ALL__">Todas las categorías</SelectItem>
                        {categorias.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}

                  {hasCol('marca') && marcasDisponibles.length > 0 && (
                    <Select value={marcaFiltro} onValueChange={setMarcaFiltro}>
                      <SelectTrigger className="w-[160px] h-9">
                        <SelectValue>{marcaFiltro === '__ALL__' ? 'Marca: Todas' : marcaFiltro}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__ALL__">Todas las marcas</SelectItem>
                        {marcasDisponibles.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}

                  {hasCol('estado') && (
                    <Select value={estadoFiltro} onValueChange={setEstadoFiltro}>
                      <SelectTrigger className="w-[150px] h-9">
                        <SelectValue>{estadoFiltro === '__ALL__' ? 'Estado: Todos' : `Estado: ${estadoFiltro.charAt(0).toUpperCase() + estadoFiltro.slice(1)}`}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__ALL__">Todos los estados</SelectItem>
                        {Object.entries(STATUS_CONFIG).map(([value, cfg]) => {
                          const Icon = cfg.icon
                          return (
                            <SelectItem key={value} value={value}>
                              <div className="flex items-center gap-1.5">
                                <Icon className={`h-3 w-3 ${cfg.color}`} />
                                {value.charAt(0).toUpperCase() + value.slice(1)}
                              </div>
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  )}

                  {hasCol('uso') && (
                    <Select value={usoFiltro} onValueChange={setUsoFiltro}>
                      <SelectTrigger className="w-[140px] h-9">
                        <SelectValue>{usoFiltro === '__ALL__' ? 'Uso: Todos' : usoFiltro === 'con_uso' ? 'Con uso' : 'Sin uso'}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__ALL__">Todos</SelectItem>
                        <SelectItem value="con_uso">Con uso</SelectItem>
                        <SelectItem value="sin_uso">Sin uso</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Import loading */}
        {importando && (
          <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-700">
            <Loader2 className="h-4 w-4 animate-spin" />Importando equipos...
          </div>
        )}

        {/* Import errors */}
        {errores.length > 0 && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-center gap-2 text-sm font-medium text-red-700 mb-2">
              <AlertCircle className="h-4 w-4" />Errores de importación:
            </div>
            <ul className="text-xs text-red-600 space-y-1 ml-6 list-disc">
              {errores.slice(0, 5).map((err, i) => <li key={i}>{err}</li>)}
              {errores.length > 5 && <li>... y {errores.length - 5} más</li>}
            </ul>
          </div>
        )}

        {/* Table */}
        <Card className="shadow-sm">
          <CardContent className="p-0">
            {equiposFiltrados.length === 0 ? (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-center py-16"
              >
                <div className="mx-auto w-20 h-20 bg-muted rounded-full flex items-center justify-center mb-4">
                  <Package className="h-10 w-10 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-2">
                  {equipos.length === 0 ? 'No hay equipos en el catálogo' : 'Sin resultados para estos filtros'}
                </h3>
                <p className="text-sm text-muted-foreground mb-6 max-w-sm mx-auto">
                  {equipos.length === 0
                    ? 'Comienza agregando equipos al catálogo desde el botón "Nuevo" o importando un archivo Excel.'
                    : 'Intenta ajustar los filtros o borrar la búsqueda para encontrar lo que buscas.'}
                </p>
                {hasActiveFilters && (
                  <Button variant="outline" size="sm" onClick={clearAllFilters}>
                    <X className="h-4 w-4 mr-2" />Limpiar filtros
                  </Button>
                )}
                {equipos.length === 0 && canCreate && (
                  <Button variant="outline" size="sm" onClick={() => setShowCreateModal(true)}>
                    <Plus className="h-4 w-4 mr-2" />Crear equipo
                  </Button>
                )}
              </motion.div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b bg-muted/60 backdrop-blur-sm">
                      {visibleColumns.map(col => (
                        <th key={col.key} className={`py-1.5 px-2 text-[10px] font-medium text-muted-foreground uppercase tracking-wider whitespace-pre-line leading-tight ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        } ${col.key === 'codigo' ? 'min-w-[200px]' : ''}`}>
                          {col.label}
                        </th>
                      ))}
                      {showActionsColumn && (
                        <th className="w-20 py-1.5 px-2 text-right text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                          Acciones
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    <AnimatePresence mode="popLayout">
                      {paginatedEquipos.map((eq, index) => (
                        <motion.tr
                          key={eq.id}
                          variants={rowVariants}
                          initial="hidden"
                          animate="visible"
                          exit="exit"
                          transition={{ delay: index * 0.02 }}
                          className="group hover:bg-muted/50 transition-colors cursor-pointer"
                          onClick={() => setExpandedRowId(expandedRowId === (eq.id ?? null) ? null : (eq.id ?? null))}
                        >
                          {visibleColumns.map(col => (
                            <td key={col.key} className={`py-1.5 px-2 align-top ${
                              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                            }`}>
                              {renderCell(eq, col.key)}
                            </td>
                          ))}
                          {showActionsColumn && (
                            <td className="py-1.5 px-2">
                              <div className="flex justify-end gap-1">
                                {canEdit && (
                                  <Tooltip><TooltipTrigger asChild>
                                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                                      onClick={(e) => { e.stopPropagation(); setEditTarget(eq) }}>
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger><TooltipContent>Editar</TooltipContent></Tooltip>
                                )}
                                {canDelete && (
                                  <Tooltip><TooltipTrigger asChild>
                                    <Button size="sm" variant="ghost"
                                      className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                      onClick={(e) => { e.stopPropagation(); setDeleteTarget(eq) }}>
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </TooltipTrigger><TooltipContent>Eliminar</TooltipContent></Tooltip>
                                )}
                              </div>
                            </td>
                          )}
                        </motion.tr>
                      ))}
                    </AnimatePresence>

                    {/* Expanded row detail */}
                    <AnimatePresence>
                      {expandedRowId && paginatedEquipos.find(eq => eq.id === expandedRowId) && (() => {
                        const eq = paginatedEquipos.find(e => e.id === expandedRowId)!
                        return (
                          <motion.tr
                            key={`${expandedRowId}-detail`}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.15 }}
                            className="bg-muted/20"
                          >
                            <td colSpan={visibleColumns.length + (showActionsColumn ? 1 : 0)} className="px-6 py-4">
                              <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-3 text-sm">
                                <div>
                                  <span className="text-muted-foreground text-xs">Categoría</span>
                                  <p className="font-medium">{eq.categoriaEquipo?.nombre || '—'}</p>
                                </div>
                                <div>
                                  <span className="text-muted-foreground text-xs">Unidad</span>
                                  <p className="font-medium">{eq.unidad?.nombre || '—'}</p>
                                </div>
                                <div>
                                  <span className="text-muted-foreground text-xs">Marca</span>
                                  <p className="font-medium">{eq.marca || '—'}</p>
                                </div>
                                <div>
                                  <span className="text-muted-foreground text-xs">Creado por</span>
                                  <p className="font-medium">{(eq as any).createdByUser?.name || '—'}</p>
                                </div>
                                {eq.precioLogistica != null && (
                                  <div>
                                    <span className="text-muted-foreground text-xs">Precio Logística</span>
                                    <p className="font-medium font-mono">{formatCurrency(eq.precioLogistica)}</p>
                                  </div>
                                )}
                                {eq.precioReal != null && (
                                  <div>
                                    <span className="text-muted-foreground text-xs">Precio Real</span>
                                    <p className="font-medium font-mono">{formatCurrency(eq.precioReal)}</p>
                                  </div>
                                )}
                                {eq.precioLista != null && (
                                  <div>
                                    <span className="text-muted-foreground text-xs">Precio Lista</span>
                                    <p className="font-medium font-mono">{formatCurrency(eq.precioLista)}</p>
                                  </div>
                                )}
                                {eq.precioInterno != null && (
                                  <div>
                                    <span className="text-muted-foreground text-xs">Precio Interno</span>
                                    <p className="font-medium font-mono">{formatCurrency(eq.precioInterno)}</p>
                                  </div>
                                )}
                                {eq.precioVenta != null && (
                                  <div>
                                    <span className="text-muted-foreground text-xs">Precio Venta</span>
                                    <p className="font-medium font-mono text-emerald-600">{formatCurrency(eq.precioVenta)}</p>
                                  </div>
                                )}
                                <div>
                                  <span className="text-muted-foreground text-xs">Factor Costo / Venta</span>
                                  <p className="font-medium font-mono">{(eq.factorCosto ?? 1).toFixed(2)} / {(eq.factorVenta ?? 1.15).toFixed(2)}</p>
                                </div>
                              </div>
                              {eq.id && (
                                <div className="mt-3 pt-3 border-t border-gray-200">
                                  <CatalogoEquipoPrecioHistorial equipoId={eq.id} />
                                </div>
                              )}
                            </td>
                          </motion.tr>
                        )
                      })()}
                    </AnimatePresence>
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pagination - bottom (duplicated for convenience) */}
        {equiposFiltrados.length > pageSize && (
          <div className="flex items-center justify-end gap-1 px-1">
            <span className="text-xs text-muted-foreground mr-2">
              {((currentPage - 1) * pageSize) + 1}-{Math.min(currentPage * pageSize, equiposFiltrados.length)} de {equiposFiltrados.length}
            </span>
            <Button variant="outline" size="sm" disabled={currentPage === 1}
              onClick={() => setCurrentPage(1)} className="h-7 w-7 p-0">
              <ChevronsLeft className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)} className="h-7 w-7 p-0">
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="text-xs px-2 text-muted-foreground">
              <span className="font-medium text-foreground">{currentPage}</span>/{totalPages}
            </span>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(p => p + 1)} className="h-7 w-7 p-0">
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button variant="outline" size="sm" disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(totalPages)} className="h-7 w-7 p-0">
              <ChevronsRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}

        {/* Delete confirmation */}
        <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
          <AlertDialogContent>
            {(() => {
              const counts = (deleteTarget as any)?._count
              const c = counts?.cotizacionEquipoItem || 0
              const p = counts?.proyectoEquipoCotizadoItem || 0
              const l = counts?.listaEquipoItem || 0
              const tieneUso = c + p + l > 0
              return (
                <>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{tieneUso ? 'No se puede eliminar' : '¿Eliminar equipo?'}</AlertDialogTitle>
                    <AlertDialogDescription asChild>
                      <div>
                        {tieneUso ? (
                          <div className="space-y-3">
                            <p>El equipo <span className="font-mono font-medium text-foreground">{deleteTarget?.codigo}</span> está siendo usado en:</p>
                            <div className="flex flex-wrap gap-2">
                              {c > 0 && <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm bg-blue-50 text-blue-700 border border-blue-200">{c} cotizaci{c === 1 ? 'ón' : 'ones'}</span>}
                              {p > 0 && <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm bg-amber-50 text-amber-700 border border-amber-200">{p} proyecto{p === 1 ? '' : 's'}</span>}
                              {l > 0 && <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-sm bg-emerald-50 text-emerald-700 border border-emerald-200">{l} lista{l === 1 ? '' : 's'}</span>}
                            </div>
                            <p className="text-sm">Debes desvincular el equipo de estos registros antes de poder eliminarlo.</p>
                          </div>
                        ) : (
                          <p>Se eliminará el equipo &quot;{deleteTarget?.codigo}&quot;. Esta acción no se puede deshacer.</p>
                        )}
                      </div>
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel disabled={eliminando}>{tieneUso ? 'Cerrar' : 'Cancelar'}</AlertDialogCancel>
                    {!tieneUso && (
                      <AlertDialogAction onClick={confirmDelete} disabled={eliminando}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                        {eliminando ? 'Eliminando...' : 'Eliminar'}
                      </AlertDialogAction>
                    )}
                  </AlertDialogFooter>
                </>
              )
            })()}
          </AlertDialogContent>
        </AlertDialog>

        {/* Edit modal */}
        <Dialog open={!!editTarget} onOpenChange={(open) => { if (!open) setEditTarget(null) }}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Editar Equipo</DialogTitle>
              <DialogDescription>Modifica los datos del equipo <span className="font-mono font-medium">{editTarget?.codigo}</span></DialogDescription>
            </DialogHeader>
            {editTarget && (
              <CatalogoEquipoForm
                key={editTarget.id}
                equipo={editTarget}
                vista={vista}
                camposEditables={camposEditables}
                camposVisibles={vistaConfig?.columnas}
                puedeEditarPreciosSensibles={puedeEditarPreciosSensibles}
                onUpdated={handleUpdated}
                onCancel={() => setEditTarget(null)}
              />
            )}
          </DialogContent>
        </Dialog>

        {/* Modal: Revisión de importación */}
        <ModalRevisionImport
          isOpen={showRevisionModal}
          onClose={() => { setShowRevisionModal(false); setRevisionNuevos([]); setRevisionDuplicados([]) }}
          nuevos={revisionNuevos}
          duplicados={revisionDuplicados}
          onConfirmar={procesarImportacion}
          submitting={submittingRevision}
        />
      </div>
    </TooltipProvider>
  )
}
