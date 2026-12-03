'use client'

import React, { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import clsx from 'clsx'
import Image from 'next/image'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  Minimize2,
  Settings,
  Package,
  FolderOpen,
  Truck,
  BarChart3,
  Users,
  Building2,
  Wrench,
  FileText,
  Calculator,
  User,
  LogOut,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  CreditCard,
  PieChart,
  ShoppingCart,
  PackageCheck,
  Receipt,
  AlertCircle,
  Clock,
  Activity,
  CheckSquare,
  GitBranch,
  Calendar,
  FileCheck,
  Target,
  Shield,
  UserCheck,
  History,
  Briefcase,
  MapPin,
  HardHat,
  ClipboardList,
  HardDrive,
  ShieldAlert,
  LayoutDashboard,
  FileSpreadsheet,
  ArrowDownCircle,
  ArrowUpCircle,
  Landmark,
  CheckCircle2,
  DollarSign,
  Home,
  ArrowLeftRight,
  RotateCcw,
  Warehouse,
  QrCode,
  ClipboardCheck,
  FileBarChart,
  Sparkles,
  CalendarOff,
  CalendarDays,
  CalendarRange,
  Wallet,
  Images,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import LogoutButton from './LogoutButton'
import NotificacionesBell from './NotificacionesBell'
import { useNotifications } from '@/lib/hooks/useNotifications'
import type { RolUsuario, SidebarSection, SidebarLink, NotificationBadgeType } from '@/types/modelos'
import { rolesDe } from '@/lib/auth/roles'

/**
 * ¿Este link (o sublink) es visible para alguno de los roles del usuario?
 * `roles` allowlist: basta con UNO. `excludeRoles` denylist: solo oculta si
 * TODOS los roles del usuario están excluidos — así un rol extra legítimo
 * no pierde el link por culpa de otro rol restringido.
 */
function esLinkVisible(link: SidebarLink, roles: string[]): boolean {
  if (link.roles && !roles.some(r => (link.roles as string[]).includes(r))) {
    return false
  }
  if (link.excludeRoles && roles.length > 0 &&
      roles.every(r => (link.excludeRoles as string[]).includes(r))) {
    return false
  }
  return true
}

export default function Sidebar() {
  const { data: session, update: updateSession } = useSession()
  const pathname = usePathname()
  const { getBadgeCount, hasNotifications } = useNotifications()

  // Refresh sectionAccess from DB on window focus (picks up admin changes)
  useEffect(() => {
    const onFocus = () => updateSession()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [updateSession])

  const [collapsed, setCollapsed] = useState(false)
  const [openSubmenus, setOpenSubmenus] = useState<Record<string, boolean>>({})
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    configuracion: false,
    comercial: false,
    crm: false,
    proyectos: false,
    documentos: false,
    'mi-trabajo': false,
    supervision: false,
    rrhh: false,
    logistica: false,
    aprovisionamiento: false,
    gastos: false,
    administracion: false,
    gestion: false,
  })

  // ✅ Nuevos estados para las mejoras del sidebar
  const [sectionsCollapsed, setSectionsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('sidebar-sections-collapsed') === 'true'
    }
    return false
  })
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const activeSectionRef = React.useRef<string | null>(null)

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }))

  const toggleSubmenu = (linkHref: string) => {
    setOpenSubmenus(prev => ({
      ...prev,
      [linkHref]: !prev[linkHref]
    }))
  }

  const toggleSidebar = () => setCollapsed((prev) => !prev)

  // ✅ Nuevas funciones para las mejoras del sidebar
  const collapseAllSections = () => {
    setOpenSections(prev => {
      const collapsed = Object.keys(prev).reduce((acc, key) => {
        acc[key] = false
        return acc
      }, {} as Record<string, boolean>)
      return collapsed
    })
    setSectionsCollapsed(true)
    if (typeof window !== 'undefined') {
      localStorage.setItem('sidebar-sections-collapsed', 'true')
    }
  }

  const expandActiveSection = (sectionKey: string) => {
    setOpenSections(prev => {
      const updated = Object.keys(prev).reduce((acc, key) => {
        acc[key] = key === sectionKey
        return acc
      }, {} as Record<string, boolean>)
      return updated
    })
    setActiveSection(sectionKey)
    setSectionsCollapsed(false)
    if (typeof window !== 'undefined') {
      localStorage.setItem('sidebar-sections-collapsed', 'false')
    }
  }

  const allSections: SidebarSection[] = [
    // 1. Comercial - Inicio del flujo de negocio
    {
      key: 'comercial',
      title: 'Comercial',
      icon: Package,
      color: 'text-green-400',
      roles: ['admin', 'gerente', 'comercial', 'presupuestos'],
      links: [
        { href: '/comercial/plantillas', label: 'Plantillas', icon: FileText },
        { href: '/comercial/cotizaciones', label: 'Cotizaciones', icon: Calculator, badge: 'cotizaciones-pendientes' as NotificationBadgeType },
        { href: '/comercial/equipos', label: 'Equipos Cotizados', icon: Package },
        { href: '/comercial/servicios', label: 'Servicios Cotizados', icon: ClipboardList },
        { href: '/comercial/ventas-equipos', label: 'Ventas de Equipos', icon: ShoppingCart },
        { href: '/comercial/catalogo', label: 'Catálogo Equipos', icon: Wrench },
      ],
    },
    // 1.1. CRM - Gestión de Relaciones con Clientes
    {
      key: 'crm',
      title: 'CRM',
      icon: Users,
      color: 'text-blue-400',
      roles: ['admin', 'gerente', 'comercial'],
      links: [
        { href: '/crm', label: 'Dashboard', icon: Target },
        { href: '/crm/oportunidades', label: 'Oportunidades', icon: Target },
        { href: '/crm/clientes', label: 'Clientes', icon: Building2 },
        { href: '/crm/actividades', label: 'Actividades', icon: Activity },
        { href: '/crm/reportes', label: 'Reportes', icon: BarChart3 },
      ],
    },
    // 2. Proyectos - Ejecución del negocio
    {
      key: 'proyectos',
      title: 'Proyectos',
      icon: FolderOpen,
      color: 'text-purple-400',
      roles: ['admin', 'gerente', 'proyectos', 'coordinador', 'gestor', 'seguridad'],
      // `seguridad` entra a esta sección solo por el detalle del proyecto:
      // ahí viven el Plan de Trabajo, IPERC, PETS y MPP. El resto de links es
      // procura (costos) o evidencia técnica, que su rol no puede consumir.
      links: [
        { href: '/proyectos', label: 'Ver Proyectos', icon: FolderOpen, badge: 'proyectos-activos' as NotificationBadgeType },
        { href: '/proyectos/equipos', label: 'Equipos', icon: Wrench, excludeRoles: ['seguridad'] as any },
        { href: '/proyectos/listas', label: 'Listas', icon: FileText, excludeRoles: ['seguridad'] as any },
        { href: '/proyectos/pedidos', label: 'Pedidos', icon: ShoppingCart, badge: 'pedidos-pendientes' as NotificationBadgeType, excludeRoles: ['seguridad'] as any },
        { href: '/proyectos/evidencias', label: 'Evidencias técnicas', icon: ClipboardCheck },
        { href: '/proyectos/reportes-semanales', label: 'Reportes de avance', icon: FileBarChart },
        { href: '/proyectos/catalogo', label: 'Catálogo', icon: Wrench, excludeRoles: ['seguridad'] as any },
      ],
    },
    // 2.5. Documentos - Google Drive
    {
      key: 'documentos',
      title: 'Documentos',
      icon: HardDrive,
      color: 'text-indigo-400',
      roles: ['admin', 'gerente', 'proyectos', 'coordinador', 'gestor', 'logistico', 'coordinador_logistico', 'comercial', 'administracion', 'seguridad'],
      links: [
        { href: '/documentos', label: 'GYS.PROYECTOS', icon: FolderOpen },
        { href: '/documentos/administracion', label: 'GYS.ADMINISTRACION', icon: Building2 },
      ],
    },
    // 2.1. Mi Trabajo - Registro personal de horas y tareas (para todos)
    {
      key: 'mi-trabajo',
      title: 'Mi Trabajo',
      icon: Clock,
      color: 'text-emerald-400',
      roles: ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos', 'colaborador', 'comercial', 'seguridad', 'presupuestos', 'logistico', 'coordinador_logistico', 'terceros'],
      // `terceros` (personal eventual) solo marca asistencia: ver el submenu
      // de Asistencia y los excludeRoles de cada link/sublink de abajo.
      links: [
        {
          href: '#asistencia-mi-trabajo',
          label: 'Asistencia',
          icon: ClipboardList,
          submenu: [
            { href: '/mi-trabajo/marcar', label: 'Marcar Asistencia', icon: MapPin },
            { href: '/mi-trabajo/asistencia-campo', label: 'Abrir Asistencia de Campo', icon: QrCode, excludeRoles: ['terceros'] as any },
            { href: '/mi-trabajo/mi-asistencia', label: 'Mi Asistencia', icon: Clock, badge: 'asistencia-abierta' as NotificationBadgeType },
            { href: '/mi-trabajo/sede-remota', label: 'Mi Sede Remota', icon: Home, excludeRoles: ['terceros'] as any },
            { href: '/mi-trabajo/solicitudes-remoto', label: 'Solicitudes Remoto', icon: Home, excludeRoles: ['terceros'] as any },
          ],
        },
        { href: '/mi-trabajo/ausencias', label: 'Mis Ausencias', icon: CalendarOff, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/mi-planificacion', label: 'Mi planificación', icon: CalendarRange, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/timesheet', label: 'Mi Timesheet', icon: Calendar, badge: 'timesheet-no-enviado' as NotificationBadgeType, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/mi-jornada', label: 'Mi Jornada', icon: HardHat, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/tareas', label: 'Mis Tareas', icon: CheckSquare, badge: 'tareas-vencidas' as NotificationBadgeType, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/mis-pedidos', label: 'Mis Pedidos', icon: ShoppingCart, badge: 'recepciones-por-confirmar' as NotificationBadgeType, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/progreso', label: 'Mi Progreso', icon: TrendingUp, excludeRoles: ['terceros'] as any },
        { href: '/mi-trabajo/herramientas', label: 'Mis Herramientas', icon: Wrench, excludeRoles: ['terceros'] as any },
      ]
    },
    // 2.2. Supervisión - Vista de equipo y análisis (solo supervisores)
    {
      key: 'supervision',
      title: 'Supervisión',
      icon: Users,
      color: 'text-red-400',
      roles: ['admin', 'gerente', 'gestor', 'coordinador', 'proyectos'],
      links: [
        {
          href: '#asistencia-supervision',
          label: 'Asistencia',
          icon: ClipboardList,
          submenu: [
            { href: '/mi-trabajo/asistencia-campo', label: 'QR del Día', icon: QrCode },
            { href: '/supervision/asistencia', label: 'Asistencia por Proyecto', icon: ClipboardList },
            { href: '/supervision/asistencia/dispositivos', label: 'Aprobar Dispositivos', icon: ShieldAlert },
            { href: '/supervision/solicitudes-remoto', label: 'Solicitudes Remoto', icon: Home, badge: 'solicitudes-remoto-pendientes' as NotificationBadgeType },
          ],
        },
        { href: '/supervision/ausencias', label: 'Aprobar Ausencias', icon: CalendarOff, badge: 'ausencias-pendientes' as NotificationBadgeType },
        { href: '/supervision/timesheet', label: 'Timesheet', icon: ClipboardList, badge: 'timesheet-pendientes-aprobacion' as NotificationBadgeType },
        { href: '/supervision/jornada-campo', label: 'Jornada Campo', icon: MapPin },
        { href: '/supervision/bloqueos-campo', label: 'Bloqueos Campo', icon: ShieldAlert },
        { href: '/supervision/tareas', label: 'Gestión de Tareas', icon: CheckSquare },
        { href: '/supervision/equipo', label: 'Vista de Equipo', icon: Users },
        { href: '/supervision/edts', label: 'Gestión de EDTs', icon: GitBranch },
        { href: '/supervision/planificacion', label: 'Planificación', icon: CalendarDays },
        { href: '/supervision/saldos-equipo', label: 'Saldos del equipo', icon: Wallet },
        { href: '/supervision/listas-equipo', label: 'Listas Equipo', icon: ClipboardList },
        { href: '/supervision/resumen', label: 'Resumen Proyectos', icon: BarChart3 },
        { href: '/supervision/analisis-edt', label: 'Análisis EDT', icon: Target },
      ]
    },
    // 2.3. RRHH - Personal, asistencia y cumplimiento (RRHH / Administración)
    {
      key: 'rrhh',
      title: 'RRHH',
      icon: UserCheck,
      color: 'text-pink-400',
      roles: ['admin', 'gerente', 'administracion', 'rrhh'],
      links: [
        { href: '/rrhh/asistencia/dashboard', label: 'Dashboard Asistencia', icon: BarChart3 },
        { href: '/rrhh/asistencia', label: 'Reporte de Asistencia', icon: ClipboardList },
        { href: '/rrhh/personal', label: 'Personal', icon: UserCheck },
        { href: '/rrhh/cargos', label: 'Cargos', icon: Briefcase },
        { href: '/rrhh/departamentos', label: 'Departamentos', icon: Building2 },
        { href: '/rrhh/saldos-ausencia', label: 'Saldos de Ausencia', icon: CalendarOff },
        { href: '/rrhh/tipos-ausencia', label: 'Tipos de Ausencia', icon: CalendarOff },
      ],
    },
    // 3. Logística - Gestión completa de la cadena logística
    {
      key: 'logistica',
      title: 'Logística',
      icon: Truck,
      color: 'text-orange-400',
      roles: ['admin', 'gerente', 'gestor', 'logistico', 'coordinador_logistico'],
      links: [
        { href: '/logistica/listas', label: 'Listas Técnicas', icon: FileText, badge: 'listas-por-cotizar' as NotificationBadgeType },
        { href: '/logistica/pedidos', label: 'Gestión de Pedidos', icon: Package, badge: 'pedidos-pendientes' as NotificationBadgeType },
        { href: '/logistica/solicitudes-recurso', label: 'Solicitudes Recurso', icon: Wrench },
        { href: '/logistica/catalogo-recursos', label: 'Catálogo Recursos', icon: Wrench },
        { href: '/logistica/ordenes-compra', label: 'Órdenes de Compra', icon: FileText },
        { href: '/logistica/recepciones', label: 'Recepciones', icon: Package, badge: 'recepciones-pendientes' as NotificationBadgeType },
        {
          href: '#almacen-logistica', label: 'Almacén', icon: Warehouse,
          submenu: [
            { href: '/logistica/almacen', label: 'Dashboard', icon: LayoutDashboard },
            { href: '/logistica/almacen/materiales', label: 'Materiales / Equipos', icon: Package },
            { href: '/logistica/almacen/herramientas', label: 'Herramientas', icon: Wrench },
            { href: '/logistica/almacen/prestamos', label: 'Préstamos', icon: ArrowLeftRight },
            { href: '/logistica/almacen/devoluciones', label: 'Devoluciones', icon: RotateCcw },
            { href: '/logistica/almacen/movimientos', label: 'Movimientos (Kardex)', icon: TrendingUp },
          ],
        },
        { href: '/logistica/proveedores', label: 'Proveedores', icon: Building2 },
        { href: '/logistica/cotizaciones', label: 'Cotizaciones Proveedor', icon: Calculator },
        { href: '/logistica/catalogo', label: 'Catálogo Equipos', icon: Wrench },
      ],
    },
    // 4. Aprovisionamiento - Gestión de adquisiciones y compras
    {
      key: 'aprovisionamiento',
      title: 'Aprovisionamiento',
      icon: PackageCheck,
      color: 'text-emerald-400',
      roles: ['admin', 'gerente', 'gestor'],
      links: [
        { href: '/finanzas/aprovisionamiento', label: 'Dashboard', icon: BarChart3 },
        { href: '/finanzas/aprovisionamiento/proyectos', label: 'Proyectos', icon: FolderOpen },
        { href: '/finanzas/aprovisionamiento/listas', label: 'Listas', icon: FileText },
        { href: '/finanzas/aprovisionamiento/pedidos', label: 'Pedidos', icon: Package },
        { href: '/finanzas/aprovisionamiento/timeline', label: 'Timeline', icon: Clock },
      ],
    },
    // 4.1. Gastos - Requerimientos de dinero
    {
      key: 'gastos',
      title: 'Gastos',
      icon: Receipt,
      color: 'text-amber-400',
      roles: ['admin', 'gerente', 'gestor', 'coordinador', 'coordinador_logistico', 'proyectos', 'colaborador', 'logistico', 'administracion', 'seguridad', 'comercial', 'presupuestos'],
      links: [
        { href: '/gastos/mis-requerimientos', label: 'Mis Requerimientos', icon: CreditCard },
        { href: '/gastos/mis-pedidos', label: 'Mis Pedidos Internos', icon: ShoppingCart },
        { href: '/gastos/requerimientos', label: 'Aprobar Requerimientos', icon: CheckCircle2, roles: ['admin', 'gerente', 'gestor', 'coordinador', 'coordinador_logistico', 'administracion'] as any },
      ],
    },
    // 4.5. Seguridad - Gestión de EPPs y SSOMA
    {
      key: 'seguridad',
      title: 'Seguridad',
      icon: HardHat,
      color: 'text-orange-400',
      roles: ['admin', 'gerente', 'gestor', 'seguridad'],
      links: [
        { href: '/seguridad', label: 'Dashboard', icon: LayoutDashboard },
        {
          href: '#seguridad-epps',
          label: 'Gestión de EPPs',
          icon: Package,
          submenu: [
            { href: '/seguridad/catalogo', label: 'Catálogo EPP', icon: Package },
            { href: '/seguridad/stock', label: 'Stock EPP', icon: Warehouse },
            { href: '/seguridad/entregas', label: 'Entregas', icon: ClipboardList },
            { href: '/seguridad/epp/asignar', label: 'Asignar EPP comprado', icon: PackageCheck },
            { href: '/seguridad/epp/reporte-nexa', label: 'Consumo EPP (Nexa)', icon: FileSpreadsheet },
            { href: '/seguridad/reposiciones', label: 'Reposiciones', icon: Clock },
          ],
        },
        { href: '/seguridad/catalogo-iperc', label: 'Catálogo IPERC', icon: ShieldAlert },
        { href: '/seguridad/catalogo-actividades-iperc', label: 'Actividades fijas IPERC', icon: ClipboardList },
        { href: '/seguridad/catalogo-epp-matriz', label: 'Catálogo EPP (Matriz)', icon: HardHat },
        { href: '/seguridad/empleados', label: 'Empleados', icon: Users },
        {
          href: '#seguridad-campo',
          label: 'Registro de campo',
          icon: ClipboardCheck,
          submenu: [
            { href: '/seguridad/evidencias', label: 'Evidencias diarias', icon: ClipboardCheck },
            { href: '/seguridad/reportes-semanales', label: 'Reportes semanales', icon: FileBarChart },
          ],
        },
        { href: '/seguridad/proyectos', label: 'Informes por Proyecto', icon: FileText },
        { href: '/seguridad/reportes', label: 'Reportes EPP', icon: BarChart3 },
      ],
    },
    // 4.6. Administración - Gestión financiera y administrativa
    {
      key: 'administracion',
      title: 'Administración',
      icon: Building2,
      color: 'text-rose-400',
      roles: ['admin', 'gerente', 'administracion'],
      links: [
        { href: '/administracion', label: 'Dashboard', icon: LayoutDashboard },
        { href: '/administracion/situacion-financiera', label: 'Situación Financiera', icon: TrendingUp },
        { href: '/administracion/gastos', label: 'Gestión de Gastos', icon: Receipt },
        { href: '/administracion/gastos/pendientes', label: 'Pendientes', icon: AlertCircle },
        { href: '/administracion/rendiciones', label: 'Rendiciones', icon: FileCheck },
        { href: '/gestion/valorizaciones', label: 'Valorizaciones', icon: FileSpreadsheet },
        { href: '/administracion/facturacion', label: 'Facturación', icon: FileSpreadsheet },
        { href: '/administracion/cuentas-cobrar', label: 'Cuentas por Cobrar', icon: ArrowDownCircle },
        // Administración necesita las OCs para registrar las facturas del
        // proveedor. Solo para ese rol: admin/gerente ya la ven en Logística
        // y se duplicaría el link. Acceso habilitado en RUTAS_MULTISECCION.
        { href: '/logistica/ordenes-compra', label: 'Órdenes de Compra', icon: FileText, roles: ['administracion'] as any },
        { href: '/administracion/cuentas-pagar', label: 'Cuentas por Pagar', icon: ArrowUpCircle },
        { href: '/administracion/compras-mes', label: 'Compras del Mes', icon: ShoppingCart },
        { href: '/administracion/cuentas-bancarias', label: 'Cuentas Bancarias', icon: Landmark },
        { href: '/administracion/proyectos-internos', label: 'Proyectos Internos', icon: Building2 },
      ],
    },
    // 5. Gestión - Análisis y control
    {
      key: 'gestion',
      title: 'Gestión',
      icon: BarChart3,
      color: 'text-cyan-400',
      roles: ['admin', 'gerente', 'gestor'],
      links: [
        { href: '/gestion', label: 'KPIs', icon: PieChart },
        { href: '/gestion/valorizaciones', label: 'Valorizaciones', icon: FileSpreadsheet },
        { href: '/gestion/reportes', label: 'Reportes', icon: BarChart3 },
        { href: '/gestion/reportes/rentabilidad', label: 'Rentabilidad', icon: TrendingUp },
        { href: '/gestion/reportes/pedidos', label: 'Pedidos', icon: Package },
        { href: '/gestion/reportes/curva-s', label: 'Curva S', icon: TrendingUp },
        { href: '/gestion/reportes/curva-s-avance', label: 'Curva S Avance', icon: TrendingUp },
        { href: '/gestion/reportes/aging-cxc', label: 'Aging CxC', icon: Clock },
        { href: '/gestion/reportes/margen-real', label: 'Margen Real', icon: BarChart3 },
        { href: '/gestion/reportes/costos-reales', label: 'Costos Reales', icon: DollarSign },
        { href: '/gestion/cartas-fianza', label: 'Cartas Fianza', icon: Shield },
      ],
    },
    // 6. Configuración - Administración del sistema y catálogos (solo admin y gerente)
    {
      key: 'configuracion',
      title: 'Configuración',
      icon: Settings,
      color: 'text-blue-400',
      roles: ['admin', 'gerente'],
      links: [
        { href: '/configuracion/general', label: 'General', icon: Settings },
        { href: '/admin/usuarios', label: 'Usuarios', icon: Users },
        { href: '/admin/actividad', label: 'Actividad Sistema', icon: Activity },
        { href: '/configuracion/actividad-usuarios', label: 'Actividad Usuarios', icon: Users },
        { href: '/configuracion/notificaciones', label: 'Notificaciones', icon: AlertCircle },
        // 🏢 Entidades maestras del negocio
        { href: '/comercial/clientes', label: 'Clientes', icon: Building2 },
        // 📦 Catálogos de productos y servicios
        { href: '/catalogo/equipos', label: 'Catálogo Equipos', icon: Wrench },
        { href: '/catalogo/servicios', label: 'Catálogo Servicios', icon: FileText },
        { href: '/catalogo/gastos', label: 'Catálogo Gastos', icon: Receipt },
        { href: '/catalogo/categorias-equipo', label: 'Categorías Equipo', icon: FolderOpen },
        { href: '/catalogo/categorias-gasto', label: 'Categorías Gasto', icon: FolderOpen },
        { href: '/catalogo/edts', label: 'EDTs', icon: FolderOpen },
        { href: '/catalogo/unidades', label: 'Unidades Equipos', icon: Calculator },
        { href: '/catalogo/unidades-servicio', label: 'Unidades Servicio', icon: Calculator },
        { href: '/catalogo/recursos', label: 'Recursos HH', icon: Wrench },
        { href: '/catalogo/imagenes', label: 'Biblioteca de Imágenes', icon: Images },
        // 📍 Control de asistencia (administrativo) — el padrón y el
        // dashboard de RRHH viven en la sección RRHH; aquí solo queda la
        // CONFIGURACIÓN, que sigue siendo exclusiva de admin/gerente.
        {
          href: '#asistencia-configuracion',
          label: 'Asistencia',
          icon: ClipboardList,
          submenu: [
            { href: '/admin/asistencia/ubicaciones', label: 'Ubicaciones', icon: MapPin },
            { href: '/admin/asistencia/sedes-remotas', label: 'Sedes Remotas', icon: Home },
            { href: '/admin/asistencia/modalidades', label: 'Modalidades de Trabajo', icon: Home },
          ],
        },
        // 📋 Plantillas para cotizaciones
        { href: '/catalogo/exclusiones', label: 'Exclusiones', icon: FileText },
        { href: '/catalogo/condiciones', label: 'Condiciones', icon: FileCheck },
        { href: '/catalogo/categorias-exclusion', label: 'Categorías Exclusión', icon: FolderOpen },
        { href: '/catalogo/categorias-condicion', label: 'Categorías Condición', icon: FolderOpen },
        // 🏗️ Configuración de fases
        { href: '/configuracion/fases', label: 'Fases por Defecto', icon: GitBranch },
        { href: '/configuracion/plantillas-organigrama', label: 'Plantillas Organigrama', icon: GitBranch },
        // 📅 Configuración de duraciones de cronograma
        { href: '/configuracion/duraciones-cronograma', label: 'Duraciones Cronograma', icon: Calendar },
        // 🗓️ Configuración de calendarios laborales
        { href: '/configuracion/calendario-laboral', label: 'Calendarios Laborales', icon: Calendar },
        // ⚠️ Tipos de bloqueo para jornadas de campo
        { href: '/configuracion/tipos-bloqueo', label: 'Tipos de Bloqueo', icon: ShieldAlert },
        // 💰 Centros de costo
        { href: '/configuracion/centros-costo', label: 'Centros de Costo', icon: CreditCard },
        { href: '/configuracion/tarifas-campo', label: 'Tarifas de Campo', icon: DollarSign },
        // 👁️ Vistas del catálogo
        { href: '/configuracion/catalogo-columnas', label: 'Vistas Catálogo', icon: Wrench },
        // 🤖 IA — monitoreo de uso y costos
        { href: '/admin/uso-ia', label: 'Uso IA', icon: Sparkles },
      ],
    },
  ]

  const role = session?.user.role as RolUsuario | undefined
  const sectionAccess = session?.user?.sectionAccess as string[] | undefined
  // Multi-rol: los permisos son la unión de `role` + `rolesExtra`.
  const roles = useMemo(() => rolesDe(session), [session])
  const rolesKey = roles.join(',')

  const visibleSections = useMemo(() => allSections
    .filter((section) => {
      if (sectionAccess && sectionAccess.length > 0) {
        return sectionAccess.includes(section.key)
      }
      // Fallback: usar roles hardcodeados si no hay sectionAccess
      return roles.some(r => (section.roles as string[]).includes(r))
    })
    .map(section => ({
      ...section,
      links: section.links
        .filter(link => {
          // Filtrar links específicos por rol
          if (link.href === '/admin/actividad' && !roles.includes('admin')) {
            return false
          }
          if (!esLinkVisible(link, roles)) return false
          return true
        })
        // Filtrar también dentro de cada submenú (p.ej. "Asistencia" queda
        // visible como link, pero un tercero solo ve Marcar/Mi Asistencia).
        .map(link => link.submenu
          ? { ...link, submenu: link.submenu.filter(s => esLinkVisible(s, roles)) }
          : link
        )
    }))
    .filter(section => section.links.length > 0), // Remover secciones sin links
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rolesKey, sectionAccess]
  )

  // ✅ Efecto para detectar la sección activa al cargar la página
  React.useEffect(() => {
    const currentSection = allSections.find(section =>
      section.links.some(link =>
        pathname === link.href ||
        pathname.startsWith(link.href + '/') ||
        link.submenu?.some(s => pathname === s.href || pathname.startsWith(s.href + '/'))
      )
    )

    if (currentSection && currentSection.key !== activeSectionRef.current) {
      activeSectionRef.current = currentSection.key
      setActiveSection(currentSection.key)
      // Solo expandir automáticamente si no están colapsadas todas las secciones
      if (!sectionsCollapsed) {
        expandActiveSection(currentSection.key)
      }
    }
  }, [pathname, sectionsCollapsed])

  // ✅ Abrir submenú automáticamente cuando un hijo está activo
  React.useEffect(() => {
    for (const section of allSections) {
      for (const link of section.links) {
        if (link.submenu?.some(s => pathname === s.href || pathname.startsWith(s.href + '/'))) {
          setOpenSubmenus(prev => (prev[link.href] ? prev : { ...prev, [link.href]: true }))
        }
      }
    }
  }, [pathname])

  return (
    <motion.aside 
      initial={{ x: -20, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      transition={{ duration: 0.3 }}
      className={clsx(
        'bg-gradient-to-b from-gray-900 via-gray-900 to-gray-800 text-white h-full flex flex-col transition-all duration-300 shadow-xl border-r border-gray-700/50',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      {/* Header */}
      <motion.div 
        className="p-4 border-b border-gray-700/60 flex justify-between items-center bg-gray-800/50 backdrop-blur-sm"
        layout
      >
        <AnimatePresence mode="wait">
          {!collapsed && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              transition={{ duration: 0.2 }}
              className="flex items-center gap-3"
            >
              <Link href="/" className="relative w-[140px] h-10 cursor-pointer hover:opacity-80 transition-opacity">
                <Image
                  src="/logo.png"
                  alt="Logo GyS"
                  fill
                  priority
                  sizes="140px"
                  className="object-contain"
                />
              </Link>
              <Badge variant="outline" className="text-xs bg-blue-500/20 text-blue-300 border-blue-400/30">
                v2.0
              </Badge>
            </motion.div>
          )}
        </AnimatePresence>
        
        <div className="flex items-center gap-1">
          {!collapsed && (
            <Button
              variant="ghost"
              size="sm"
              onClick={collapseAllSections}
              className="text-gray-400 hover:text-white hover:bg-gray-700/50 p-2 rounded-lg transition-all duration-200"
              title="Contraer todas las secciones"
            >
              <Minimize2 size={16} />
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={toggleSidebar}
            className="text-gray-400 hover:text-white hover:bg-gray-700/50 p-2 rounded-lg transition-all duration-200"
          >
            <motion.div
              animate={{ rotate: collapsed ? 0 : 180 }}
              transition={{ duration: 0.2 }}
            >
              {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
            </motion.div>
          </Button>
        </div>
      </motion.div>

      {/* User Section */}
      <AnimatePresence>
        {!collapsed && session?.user && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, delay: 0.1 }}
            className="px-4 py-3 bg-gray-800/30 border-b border-gray-700/40"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center">
                <User size={16} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-400 mb-0.5">Bienvenido,</p>
                <p className="text-sm font-semibold text-white truncate">{session.user.name}</p>
                <Badge variant="secondary" className="text-xs mt-1 bg-gray-700/50 text-gray-300">
                  {session.user.role}
                </Badge>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto px-2 py-4 min-h-0 custom-scrollbar scroll-smooth">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="space-y-2"
        >
          {visibleSections.map((section, sectionIndex) => {
            const SectionIcon = section.icon
            const isOpen = openSections[section.key]
            
            return (
              <motion.div 
                key={section.key} 
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3, delay: sectionIndex * 0.1 }}
                className="mb-4"
              >
                {/* Section Header */}
                {!collapsed && (
                  <div className="mb-3">
                    <Button
                      variant="ghost"
                      onClick={() => toggleSection(section.key)}
                      className={clsx(
                        'w-full justify-between text-xs uppercase font-bold mb-2 px-3 py-2.5 rounded-lg transition-all duration-200',
                        'bg-gray-800/60 border border-gray-700/40 hover:bg-gray-700/60 text-gray-300 hover:text-white group',
                        'shadow-sm hover:shadow-md',
                        activeSection === section.key && 'bg-blue-600/20 border-blue-500/30 text-blue-300'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <SectionIcon size={16} className={clsx('transition-colors font-medium', section.color)} />
                        <span className="tracking-wide">{section.title}</span>
                        {activeSection === section.key && (
                          <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse" />
                        )}
                      </div>
                      <motion.div
                        animate={{ rotate: isOpen ? 180 : 0 }}
                        transition={{ duration: 0.2 }}
                      >
                        <ChevronDown size={14} className="text-gray-400" />
                      </motion.div>
                    </Button>
                    {/* Section divider */}
                    <div className="h-px bg-gradient-to-r from-transparent via-gray-600/30 to-transparent" />
                  </div>
                )}

                {/* Section Links */}
                <AnimatePresence>
                  {(isOpen || collapsed) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="space-y-1 overflow-hidden"
                    >
                      {section.links.map((link, linkIndex) => {
                        const LinkIcon = link.icon
                        const hasSubmenu = link.submenu && link.submenu.length > 0
                        const hasActiveChild = hasSubmenu && link.submenu!.some(
                          s => pathname === s.href || pathname.startsWith(s.href + '/')
                        )
                        // ✅ Fix: More precise route matching to prevent multiple highlights
                        const isActive = pathname === link.href || hasActiveChild
                        const badgeCount = link.badge ? getBadgeCount(link.badge) : 0
                        const submenuOpen = openSubmenus[link.href] || false
                        
                        return (
                          <motion.div
                            key={link.href}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.2, delay: linkIndex * 0.05 }}
                          >
                            {/* Main Link */}
                            {hasSubmenu ? (
                              <Button
                                variant="ghost"
                                onClick={() => toggleSubmenu(link.href)}
                                className={clsx(
                                  'group flex items-center gap-3 px-4 py-2.5 ml-2 rounded-lg text-sm transition-all duration-200 relative overflow-hidden border-l-2 w-full justify-start',
                                  isActive
                                    ? 'bg-gradient-to-r from-blue-600/20 to-purple-600/20 text-white font-medium border-l-blue-400 shadow-lg border border-blue-500/20'
                                    : 'text-gray-400 hover:text-white hover:bg-gray-700/40 border-l-gray-600/50 hover:border-l-gray-400',
                                  collapsed && 'justify-center px-2 ml-0'
                                )}
                                title={collapsed ? link.label : undefined}
                              >
                                {/* Active indicator */}
                                {isActive && (
                                  <motion.div
                                    key={`activeIndicator-${link.href}`}
                                    initial={{ scaleY: 0 }}
                                    animate={{ scaleY: 1 }}
                                    exit={{ scaleY: 0 }}
                                    className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-blue-500 to-purple-600 rounded-r origin-top"
                                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                  />
                                )}
                                
                                <LinkIcon 
                                  size={16} 
                                  className={clsx(
                                    'transition-colors flex-shrink-0',
                                    isActive ? 'text-blue-400' : 'text-gray-400 group-hover:text-white'
                                  )} 
                                />
                                
                                {!collapsed && (
                                  <>
                                    <span className="truncate flex-1">{link.label}</span>
                                    <ChevronDown 
                                      size={14} 
                                      className={clsx(
                                        'transition-transform duration-200',
                                        submenuOpen && 'rotate-180'
                                      )}
                                    />
                                  </>
                                )}
                                
                                {/* 📡 Badge de notificaciones */}
                                {badgeCount > 0 && (
                                  <motion.div
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    transition={{ type: "spring", bounce: 0.4 }}
                                    className="flex-shrink-0"
                                  >
                                    <Badge 
                                      variant={badgeCount > 5 ? "destructive" : "secondary"}
                                      className={clsx(
                                        'text-xs px-1.5 py-0.5 min-w-[18px] h-5 flex items-center justify-center',
                                        badgeCount > 5 
                                          ? 'bg-red-500/90 text-white animate-pulse' 
                                          : 'bg-orange-500/90 text-white',
                                        collapsed && 'absolute -top-1 -right-1 z-10'
                                      )}
                                    >
                                      {badgeCount > 99 ? '99+' : badgeCount}
                                    </Badge>
                                  </motion.div>
                                )}
                              </Button>
                            ) : (
                              <Link
                                href={link.href}
                                className={clsx(
                                  'group flex items-center gap-3 px-4 py-2.5 ml-2 rounded-lg text-sm transition-all duration-200 relative overflow-hidden border-l-2',
                                  isActive
                                    ? 'bg-gradient-to-r from-blue-600/20 to-purple-600/20 text-white font-medium border-l-blue-400 shadow-lg border border-blue-500/20'
                                    : 'text-gray-400 hover:text-white hover:bg-gray-700/40 border-l-gray-600/50 hover:border-l-gray-400',
                                  collapsed && 'justify-center px-2 ml-0'
                                )}
                                title={collapsed ? link.label : undefined}
                              >
                                {/* Active indicator */}
                                {isActive && (
                                  <motion.div
                                    key={`activeIndicator-${link.href}-main`}
                                    initial={{ scaleY: 0 }}
                                    animate={{ scaleY: 1 }}
                                    exit={{ scaleY: 0 }}
                                    className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-blue-500 to-purple-600 rounded-r origin-top"
                                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                  />
                                )}
                                
                                <LinkIcon 
                                  size={16} 
                                  className={clsx(
                                    'transition-colors flex-shrink-0',
                                    isActive ? 'text-blue-400' : 'text-gray-400 group-hover:text-white'
                                  )} 
                                />
                                
                                {!collapsed && (
                                  <span className="truncate flex-1">{link.label}</span>
                                )}
                                
                                {/* 📡 Badge de notificaciones */}
                                {badgeCount > 0 && (
                                  <motion.div
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    transition={{ type: "spring", bounce: 0.4 }}
                                    className="flex-shrink-0"
                                  >
                                    <Badge 
                                      variant={badgeCount > 5 ? "destructive" : "secondary"}
                                      className={clsx(
                                        'text-xs px-1.5 py-0.5 min-w-[18px] h-5 flex items-center justify-center',
                                        badgeCount > 5 
                                          ? 'bg-red-500/90 text-white animate-pulse' 
                                          : 'bg-orange-500/90 text-white',
                                        collapsed && 'absolute -top-1 -right-1 z-10'
                                      )}
                                    >
                                      {badgeCount > 99 ? '99+' : badgeCount}
                                    </Badge>
                                  </motion.div>
                                )}
                                
                                {/* Hover effect */}
                                <motion.div
                                  className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent opacity-0 group-hover:opacity-100"
                                  transition={{ duration: 0.3 }}
                                />
                              </Link>
                            )}
                            
                            {/* Submenu */}
                            {hasSubmenu && !collapsed && (
                              <AnimatePresence>
                                {submenuOpen && (
                                  <motion.div
                                    initial={{ opacity: 0, height: 0 }}
                                    animate={{ opacity: 1, height: 'auto' }}
                                    exit={{ opacity: 0, height: 0 }}
                                    transition={{ duration: 0.2 }}
                                    className="ml-6 mt-1 space-y-1 overflow-hidden"
                                  >
                                    {link.submenu!.map((sublink, sublinkIndex) => {
                                      const SubLinkIcon = sublink.icon
                                      const isSubActive = pathname === sublink.href
                                      const subBadgeCount = sublink.badge ? getBadgeCount(sublink.badge) : 0
                                      
                                      return (
                                        <motion.div
                                          key={sublink.href}
                                          initial={{ opacity: 0, x: -10 }}
                                          animate={{ opacity: 1, x: 0 }}
                                          transition={{ duration: 0.2, delay: sublinkIndex * 0.05 }}
                                        >
                                          <Link
                                            href={sublink.href}
                                            className={clsx(
                                              'group flex items-center gap-3 px-4 py-2 ml-4 rounded-lg text-sm transition-all duration-200 relative overflow-hidden border-l-2',
                                              isSubActive
                                                ? 'bg-gradient-to-r from-purple-600/20 to-blue-600/20 text-white font-medium border-l-purple-400 shadow-lg border border-purple-500/20'
                                                : 'text-gray-500 hover:text-white hover:bg-gray-700/30 border-l-gray-700/50 hover:border-l-gray-500'
                                            )}
                                          >
                                            {/* Active indicator for submenu */}
                                            {isSubActive && (
                                              <motion.div
                                                key={`activeSubIndicator-${sublink.href}`}
                                                initial={{ scaleY: 0 }}
                                                animate={{ scaleY: 1 }}
                                                exit={{ scaleY: 0 }}
                                                className="absolute left-0 top-0 bottom-0 w-1 bg-gradient-to-b from-purple-500 to-blue-600 rounded-r origin-top"
                                                transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                                              />
                                            )}
                                            
                                            <SubLinkIcon 
                                              size={14} 
                                              className={clsx(
                                                'transition-colors flex-shrink-0',
                                                isSubActive ? 'text-purple-400' : 'text-gray-500 group-hover:text-white'
                                              )} 
                                            />
                                            
                                            <span className="truncate flex-1 text-xs">{sublink.label}</span>
                                            
                                            {/* Badge for submenu */}
                                            {subBadgeCount > 0 && (
                                              <motion.div
                                                initial={{ scale: 0 }}
                                                animate={{ scale: 1 }}
                                                transition={{ type: "spring", bounce: 0.4 }}
                                                className="flex-shrink-0"
                                              >
                                                <Badge 
                                                  variant={subBadgeCount > 5 ? "destructive" : "secondary"}
                                                  className={clsx(
                                                    'text-xs px-1.5 py-0.5 min-w-[16px] h-4 flex items-center justify-center',
                                                    subBadgeCount > 5 
                                                      ? 'bg-red-500/90 text-white animate-pulse' 
                                                      : 'bg-orange-500/90 text-white'
                                                  )}
                                                >
                                                  {subBadgeCount > 99 ? '99+' : subBadgeCount}
                                                </Badge>
                                              </motion.div>
                                            )}
                                          </Link>
                                        </motion.div>
                                      )
                                    })}
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            )}
                          </motion.div>
                        )
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )
          })}
        </motion.div>
      </nav>

      <Separator className="bg-gray-700/60" />

      {/* Footer */}
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.4 }}
        className="p-4 bg-gray-800/30"
      >
        {session?.user && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              {!collapsed && (
                <div className="flex items-center gap-1 text-xs text-gray-400">
                  <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
                  <span>Online</span>
                </div>
              )}
              <NotificacionesBell collapsed={collapsed} />
            </div>

            <LogoutButton 
              showIcon={!collapsed}
              className={clsx(
                'w-full py-2.5 rounded-lg text-sm font-medium transition-all duration-200',
                'bg-gradient-to-r from-rose-500/80 to-red-500/80 hover:from-rose-600/90 hover:to-red-600/90',
                'text-white shadow-md hover:shadow-lg border border-rose-400/20',
                'flex justify-center items-center gap-2',
                collapsed && 'px-2'
              )}
            >
              {collapsed ? <LogOut size={16} /> : 'Cerrar Sesión'}
            </LogoutButton>
          </div>
        )}
      </motion.div>
    </motion.aside>
  )
}
