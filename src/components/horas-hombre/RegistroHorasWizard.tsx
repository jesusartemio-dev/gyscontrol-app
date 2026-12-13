'use client'

/**
 * RegistroHorasWizard - Formulario de registro de horas estructurado
 * 
 * Flujo de 5 pasos:
 * 1. Seleccionar Proyecto
 * 2. Seleccionar EDT
 * 3. Seleccionar Nivel
 * 4. Seleccionar Elemento
 * 5. Completar Registro
 * 
 * Garantiza que siempre se registre bajo un EDT con estructura jerárquica
 */

import React, { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import {
  Clock,
  FolderOpen,
  Wrench,
  CheckSquare,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Building,
  AlertCircle
} from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useToast } from '@/hooks/use-toast'
import { useSession } from 'next-auth/react'
import { format } from 'date-fns'

interface RegistroHorasWizardProps {
  onSuccess: () => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  fechaInicial?: string
  // Pre-selección: cuando estos 3 vienen definidos, el wizard salta directo al paso 5
  // con la tarea ya elegida (viene del flujo "Registrar Horas" desde el detalle de una tarea).
  preselectTareaId?: string
  preselectProyectoId?: string
  preselectEdtId?: string
  preselectTipo?: 'proyecto_tarea' | 'tarea'
}

interface Proyecto {
  id: string
  nombre: string
  codigo: string
  estado: string
  responsableNombre: string
  fechaInicio?: string
  fechaFin?: string
  esInterno?: boolean
}

interface Edt {
  id: string
  nombre: string
  categoriaNombre: string
  responsableNombre: string
  horasPlan: number
  horasReales: number
  estado: string
  progreso: number
}

interface Elemento {
  id: string
  nombre: string
  tipo: 'actividad' | 'tarea'
  responsableId?: string | null
  responsableNombre: string
  horasPlan: number
  horasReales: number
  estado: string
  progreso: number
  descripcion?: string
}

interface Paso {
  id: number
  titulo: string
  descripcion: string
  icono: React.ComponentType<any>
  validacion: (datos: any) => boolean
}

export function RegistroHorasWizard({
  onSuccess,
  open,
  onOpenChange,
  fechaInicial,
  preselectTareaId,
  preselectProyectoId,
  preselectEdtId,
  preselectTipo
}: RegistroHorasWizardProps) {
  console.log('🧙 WIZARD: Props recibidas:', { open, fechaInicial, preselectTareaId })
  
  const { data: session } = useSession()
  const [pasoActual, setPasoActual] = useState(1)
  const [fecha, setFecha] = useState(fechaInicial || format(new Date(), 'yyyy-MM-dd'))
  const [horas, setHoras] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [loading, setLoading] = useState(false)
  // Actualizar avance desde el wizard (solo para el responsable de la tarea)
  const [progresoNuevo, setProgresoNuevo] = useState<number>(0)
  const [marcarCompletada, setMarcarCompletada] = useState(false)
  const [loadingData, setLoadingData] = useState(false)
  const [semanaValidando, setSemanaValidando] = useState(false)
  const [semanaError, setSemanaError] = useState<string | null>(null)

  // Datos seleccionados
  const [proyectoSeleccionado, setProyectoSeleccionado] = useState<Proyecto | null>(null)
  const [edtSeleccionado, setEdtSeleccionado] = useState<Edt | null>(null)
  const [nivelSeleccionado, setNivelSeleccionado] = useState<'actividad' | 'tarea' | ''>('')
  const [elementoSeleccionado, setElementoSeleccionado] = useState<Elemento | null>(null)

  // Inicializar controles de avance cuando cambia la tarea seleccionada
  useEffect(() => {
    if (elementoSeleccionado) {
      setProgresoNuevo(elementoSeleccionado.progreso ?? 0)
      setMarcarCompletada(elementoSeleccionado.estado === 'completada')
    } else {
      setProgresoNuevo(0)
      setMarcarCompletada(false)
    }
  }, [elementoSeleccionado?.id, elementoSeleccionado?.progreso, elementoSeleccionado?.estado])
  
  // Nuevos estados para jerarquía mejorada
  const [actividadSeleccionada, setActividadSeleccionada] = useState<any>(null)
  const [tareasDeActividad, setTareasDeActividad] = useState<Elemento[]>([])
  
  // Estados para creación de nueva tarea
  const [creandoTarea, setCreandoTarea] = useState(false)
  const [nombreNuevaTarea, setNombreNuevaTarea] = useState('')
  const [descripcionNuevaTarea, setDescripcionNuevaTarea] = useState('')
  const [fechaInicioTarea, setFechaInicioTarea] = useState('')
  const [fechaFinTarea, setFechaFinTarea] = useState('')
  const [horasEstimadasNuevaTarea, setHorasEstimadasNuevaTarea] = useState('')
  const [responsableNuevaTarea, setResponsableNuevaTarea] = useState<string>('') // '' = sin responsable
  const [personalProyecto, setPersonalProyecto] = useState<{ id: string; name: string }[]>([])

  // Datos disponibles
  const [proyectos, setProyectos] = useState<Proyecto[]>([])
  const [edts, setEdts] = useState<Edt[]>([])
  const [sinCronograma, setSinCronograma] = useState(false)
  const [actividades, setActividades] = useState<any[]>([])
  const [tareasDirectas, setTareasDirectas] = useState<Elemento[]>([])
  const [elementos, setElementos] = useState<Elemento[]>([])

  const { toast } = useToast()

  // Configuración de pasos
  const pasos: Paso[] = [
    {
      id: 1,
      titulo: 'Seleccionar Proyecto',
      descripcion: 'Elige el proyecto donde registras las horas',
      icono: Building,
      validacion: (datos) => !!datos.proyectoSeleccionado
    },
    {
      id: 2,
      titulo: 'Seleccionar EDT',
      descripcion: 'Selecciona la estructura de descomposición del trabajo',
      icono: FolderOpen,
      validacion: (datos) => !!datos.edtSeleccionado
    },
    {
      id: 3,
      titulo: 'Tipo de Registro',
      descripcion: 'Elige si registras en Actividad o Tarea',
      icono: Wrench,
      validacion: (datos) => !!datos.nivelSeleccionado
    },
    {
      id: 4,
      titulo: 'Seleccionar Tarea',
      descripcion: 'Selecciona la tarea donde registras',
      icono: CheckSquare,
      validacion: (datos) => !!datos.elementoSeleccionado
    },
    {
      id: 5,
      titulo: 'Completar',
      descripcion: 'Ingresa las horas y descripción del trabajo',
      icono: Clock,
      validacion: (datos) => !!datos.horas && !!datos.descripcion && !!datos.fecha
    }
  ]

  const progreso = (pasoActual / pasos.length) * 100

  // Convierte YYYY-MM-DD a formato ISO semana (YYYY-Www)
  const toISOWeek = (dateStr: string): string => {
    const d = new Date(dateStr + 'T12:00:00')
    d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7))
    const week1 = new Date(d.getFullYear(), 0, 4)
    const weekNum = 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7)
    return `${d.getFullYear()}-W${String(weekNum).padStart(2, '0')}`
  }

  const validarSemana = async (dateStr: string) => {
    if (!dateStr) return
    try {
      setSemanaValidando(true)
      setSemanaError(null)
      const semana = toISOWeek(dateStr)
      const res = await fetch(`/api/horas-hombre/timesheet-aprobacion/estado?semana=${semana}`)
      if (!res.ok) return
      const data = await res.json()
      if (data.estado === 'enviado') {
        setSemanaError('Esta semana ya fue enviada para aprobación. Contacta a tu coordinador o administrador para modificarla.')
      } else if (data.estado === 'aprobado') {
        setSemanaError('Esta semana ya está aprobada. No se pueden registrar más horas.')
      }
    } catch {
      // no bloquear si falla la validación
    } finally {
      setSemanaValidando(false)
    }
  }

  // Validar semana cuando cambia la fecha en el paso 5
  useEffect(() => {
    if (pasoActual === 5 && fecha) {
      validarSemana(fecha)
    }
  }, [fecha, pasoActual])

  // Cargar proyectos al montar el componente
  useEffect(() => {
    console.log('🔍 REACT: useEffect ejecutado', { open })
    cargarProyectos()
  }, [])

  // ✅ CORREGIDO: Combinar useEffects para manejar apertura/cierre correctamente
  // Esto evita race conditions donde la fecha no se actualiza al abrir
  useEffect(() => {
    console.log('🔄 REACT: useEffect open/fechaInicial ejecutado', { open, fechaInicial })
    if (open) {
      // Cuando se ABRE el wizard, siempre establecer la fecha desde fechaInicial
      if (fechaInicial) {
        console.log('🔄 REACT: Wizard abierto, estableciendo fecha:', fechaInicial)
        setFecha(fechaInicial)
      }
    } else {
      // Cuando se CIERRA el wizard, limpiar todo
      console.log('🔄 REACT: Wizard cerrado, limpiando formulario')
      limpiarFormulario()
    }
  }, [open, fechaInicial])

  // ✅ Preselección: cuando llegan params (tareaId, proyectoId, edtId) desde URL,
  // pre-cargamos proyecto + EDT + tarea y saltamos al paso 5 (Registrar horas)
  useEffect(() => {
    if (!open || !preselectTareaId || !preselectProyectoId || !preselectEdtId) return

    let cancelado = false
    const init = async () => {
      try {
        setLoadingData(true)

        // 1. Cargar EDTs del proyecto y elegir el que viene
        const edtsResp = await fetch(`/api/edts-proyecto-simple?proyectoId=${preselectProyectoId}`)
        const edtsData = await edtsResp.json()
        if (cancelado) return
        if (!edtsData?.success || !edtsData.edts?.length) {
          toast({ title: 'Error', description: 'No se pudieron cargar los EDTs del proyecto.', variant: 'destructive' })
          return
        }
        const targetEdt = edtsData.edts.find((e: any) => e.id === preselectEdtId)
        if (!targetEdt) {
          toast({ title: 'Error', description: 'No se encontró el EDT de la tarea.', variant: 'destructive' })
          return
        }

        // 2. Buscar datos de la tarea: nombre, horas, avance y de quién es.
        // La ruta responde { success, data: { tareas, metricas } }. Leer
        // `misData.tareas` devolvía siempre undefined, y con eso la cabecera
        // decía literalmente "Tarea: Tarea", el proyecto salía en blanco y el
        // avance quedaba bloqueado por no saber quién era el responsable.
        let tareaFull: any = null
        try {
          const misResp = await fetch('/api/tareas/mis-asignadas')
          if (misResp.ok) {
            const misData = await misResp.json()
            const list = Array.isArray(misData)
              ? misData
              : (misData?.data?.tareas || misData?.tareas || [])
            tareaFull = list.find((t: any) => t.id === preselectTareaId)
          }
        } catch { /* no-op: el stub alcanza */ }

        if (cancelado) return

        // 3. Construir estado y saltar al paso 5
        const nombreProyecto: string = tareaFull?.proyectoNombre || ''
        const proyectoStub: Proyecto = {
          id: preselectProyectoId,
          nombre: nombreProyecto,
          // La cabecera muestra el código; la ruta de tareas solo manda el
          // nombre completo ("CJM50 - OVERHAUL DE..."), cuyo prefijo es el código.
          codigo: nombreProyecto.split(' - ')[0] || '',
          estado: 'en_progreso',
          responsableNombre: ''
        }
        const elemento: Elemento = {
          id: preselectTareaId,
          nombre: tareaFull?.nombre || 'Tarea',
          tipo: 'tarea',
          // Sin esto el wizard no sabe de quién es la tarea y le dice al propio
          // responsable que solo el responsable puede mover el avance.
          responsableId: tareaFull?.responsableId ?? null,
          responsableNombre: tareaFull?.responsableNombre || '',
          horasPlan: Number(tareaFull?.horasPlan || 0),
          horasReales: Number(tareaFull?.horasReales || 0),
          estado: tareaFull?.estado || 'en_progreso',
          progreso: Number(tareaFull?.progreso || 0),
          descripcion: tareaFull?.descripcion || ''
        }

        setProyectoSeleccionado(proyectoStub)
        setEdts(edtsData.edts)
        setEdtSeleccionado(targetEdt)
        setNivelSeleccionado('tarea')
        setTareasDirectas([elemento])
        setElementoSeleccionado(elemento)
        setCreandoTarea(false)
        setPasoActual(5)
      } catch (error) {
        console.error('❌ Error en preselección de tarea:', error)
      } finally {
        if (!cancelado) setLoadingData(false)
      }
    }
    init()
    return () => { cancelado = true }
  }, [open, preselectTareaId, preselectProyectoId, preselectEdtId])

  const cargarProyectos = async () => {
    try {
      console.log('🔍 REACT: Inicio de carga de proyectos')
      console.log('🔍 REACT: Componente montado, iniciando fetch...')
      
      setLoadingData(true)
      console.log('🔍 REACT: Loading data activado')

      const url = '/api/proyectos?includeInternos=true'
      console.log('🔍 REACT: URL de la API:', url)

      const response = await fetch(url)
      console.log('🔍 REACT: Response received', {
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        headers: Object.fromEntries(response.headers.entries())
      })

      if (!response.ok) {
        console.error('❌ REACT: Response no ok', {
          status: response.status,
          statusText: response.statusText
        })
        throw new Error(`Error cargando proyectos: ${response.status} ${response.statusText}`)
      }

      console.log('🔍 REACT: Intentando parsear JSON...')
      const data = await response.json()
      console.log('🔍 REACT: JSON parseado exitosamente', {
        data: data,
        hasData: !!data.data,
        dataLength: data.data?.length || 0,
        dataArray: Array.isArray(data.data),
        success: data.success
      })

      // Mapear datos de la API /api/proyectos al formato esperado
      const proyectos = (data.data || []).map((proyecto: any) => ({
        id: proyecto.id,
        nombre: proyecto.nombre,
        codigo: proyecto.codigo,
        estado: proyecto.estado,
        responsableNombre: proyecto.comercial?.name || proyecto.gestor?.name || 'Sin responsable',
        fechaInicio: proyecto.fechaInicio,
        fechaFin: proyecto.fechaFin,
        esInterno: proyecto.esInterno ?? false,
      }))
      console.log('🔍 REACT: Configurando proyectos en estado', {
        proyectosCount: proyectos.length,
        proyectosData: proyectos
      })

      setProyectos(proyectos)
      console.log('✅ REACT: Proyectos configurados en estado')

      console.log('📊 REACT: Estado final de proyectos:', proyectos)

    } catch (error) {
      console.error('❌ REACT: Error en cargarProyectos', {
        error: error,
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined
      })
      
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los proyectos',
        variant: 'destructive'
      })
    } finally {
      setLoadingData(false)
      console.log('🔍 REACT: Loading data desactivado')
    }
  }

  const cargarPersonalProyecto = async (proyectoId: string) => {
    try {
      const response = await fetch(`/api/proyecto/${proyectoId}/personal`)
      if (!response.ok) return
      const data = await response.json()
      const rolesFijos = data?.data?.rolesFijos || {}
      const personalDinamico = data?.data?.personalDinamico || []
      // Combinar roles fijos (comercial, gestor, supervisor, lider) y personal dinámico
      const usuarios = new Map<string, { id: string; name: string }>()
      for (const rolFijo of Object.values(rolesFijos) as any[]) {
        if (rolFijo?.id && rolFijo?.name) {
          usuarios.set(rolFijo.id, { id: rolFijo.id, name: rolFijo.name })
        }
      }
      for (const pd of personalDinamico) {
        if (pd?.user?.id && pd?.user?.name) {
          usuarios.set(pd.user.id, { id: pd.user.id, name: pd.user.name })
        }
      }
      setPersonalProyecto(Array.from(usuarios.values()).sort((a, b) => a.name.localeCompare(b.name)))
    } catch (error) {
      console.error('Error cargando personal del proyecto:', error)
      setPersonalProyecto([])
    }
  }

  const cargarEdts = async (proyectoId: string) => {
    try {
      setLoadingData(true)
      console.log('🔍 REACT: Cargando EDTs para proyecto:', proyectoId)
      
      // Usar la API de EDTs sin autenticación
      const response = await fetch(`/api/edts-proyecto-simple?proyectoId=${proyectoId}`)
      console.log('🔍 REACT: Respuesta EDTs:', { ok: response.ok, status: response.status })
      
      if (!response.ok) {
        throw new Error(`Error cargando EDTs: ${response.status} ${response.statusText}`)
      }

      const data = await response.json()
      console.log('🔍 REACT: Datos EDTs recibidos:', { success: data.success, edtsLength: data.edts?.length || 0, hasCronogramaEjecucion: data.hasCronogramaEjecucion })

      if (data.success) {
        if (data.hasCronogramaEjecucion === false) {
          setSinCronograma(true)
          setEdts([])
        } else {
          setSinCronograma(false)
          setEdts(data.edts || [])
        }
        setElementos([]) // Limpiar elementos del EDT anterior
        console.log('✅ REACT: EDTs configurados:', data.edts?.length || 0)
      } else {
        console.error('❌ REACT: Error en respuesta EDTs:', data)
        throw new Error(data.error || 'Error en respuesta de API')
      }
    } catch (error) {
      console.error('❌ REACT: Error cargando EDTs:', error)
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los EDTs del proyecto',
        variant: 'destructive'
      })
    } finally {
      setLoadingData(false)
    }
  }

  const cargarElementos = async (edtId: string) => {
    try {
      setLoadingData(true)
      
      if (nivelSeleccionado === 'actividad') {
        // Cargar actividades con sus tareas
        console.log('🏗️ WIZARD: Cargando actividades con tareas para EDT:', edtId)
        const response = await fetch(`/api/horas-hombre/actividades-edt/${edtId}`)
        if (!response.ok) throw new Error('Error cargando actividades')

        const data = await response.json()
        if (data.success && data.actividades) {
          setActividades(data.actividades)
          setTareasDeActividad([])
          setElementos([])
          setTareasDirectas([])
          console.log('✅ WIZARD: Actividades cargadas:', data.actividades.length)
        } else {
          throw new Error(data.error || 'Error en respuesta de API')
        }
      } else if (nivelSeleccionado === 'tarea') {
        // Cargar tareas directas del EDT
        console.log('🎯 WIZARD: Cargando tareas directas para EDT:', edtId)
        const response = await fetch(`/api/horas-hombre/tareas-directas-edt/${edtId}`)
        if (!response.ok) throw new Error('Error cargando tareas directas')

        const data = await response.json()
        if (data.success && data.tareas) {
          setTareasDirectas(data.tareas)
          setElementos(data.tareas)
          setActividades([])
          setTareasDeActividad([])
          console.log('✅ WIZARD: Tareas directas cargadas:', data.tareas.length)
        } else {
          throw new Error(data.error || 'Error en respuesta de API')
        }
      }
    } catch (error) {
      console.error('❌ WIZARD: Error cargando elementos:', error)
      toast({
        title: 'Error',
        description: 'No se pudieron cargar los elementos',
        variant: 'destructive'
      })
    } finally {
      setLoadingData(false)
    }
  }

  const cargarTareasDeActividad = async (actividadId: string) => {
    try {
      setLoadingData(true)
      const actividad = actividades.find(a => a.id === actividadId)
      if (actividad && actividad.tareas) {
        setTareasDeActividad(actividad.tareas)
        setElementos(actividad.tareas)
        setActividadSeleccionada(actividad)
        console.log('✅ WIZARD: Tareas de actividad cargadas:', actividad.tareas.length)
      }
    } catch (error) {
      console.error('❌ WIZARD: Error cargando tareas de actividad:', error)
      toast({
        title: 'Error',
        description: 'No se pudieron cargar las tareas de la actividad',
        variant: 'destructive'
      })
    } finally {
      setLoadingData(false)
    }
  }

  const crearNuevaTarea = async () => {
    if (!nombreNuevaTarea || !descripcionNuevaTarea || !fechaInicioTarea || !fechaFinTarea || !horasEstimadasNuevaTarea || !edtSeleccionado || !proyectoSeleccionado) {
      toast({
        title: 'Campos requeridos',
        description: 'Complete todos los campos de la nueva tarea',
        variant: 'destructive'
      })
      return
    }

    try {
      setLoading(true)

      // Crear la nueva tarea
      const horasEst = horasEstimadasNuevaTarea ? parseFloat(horasEstimadasNuevaTarea) : 8
      const response = await fetch('/api/tareas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nombreNuevaTarea,
          descripcion: descripcionNuevaTarea,
          fechaInicio: fechaInicioTarea,
          fechaFin: fechaFinTarea,
          proyectoEdtId: edtSeleccionado.id,
          proyectoId: proyectoSeleccionado.id,
          horasEstimadas: horasEst,
          estado: 'pendiente',
          responsableId: responsableNuevaTarea || null
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => null)
        console.error('❌ WIZARD: Respuesta de error:', response.status, response.statusText, errorData)
        throw new Error(errorData?.error || `Error ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()
      console.log('✅ WIZARD: Nueva tarea creada:', data)

      // Establecer la nueva tarea como elemento seleccionado
      const nuevaTarea = {
        id: data.id,
        nombre: nombreNuevaTarea,
        tipo: 'tarea' as const,
        responsableNombre: 'Usuario actual',
        horasPlan: horasEst,
        horasReales: 0,
        estado: 'pendiente',
        progreso: 0,
        descripcion: descripcionNuevaTarea
      }

      setElementoSeleccionado(nuevaTarea)
      setCreandoTarea(false)
      toast({
        title: 'Tarea creada',
        description: `Nueva tarea "${nombreNuevaTarea}" creada exitosamente`
      })

    } catch (error) {
      console.error('❌ WIZARD: Error creando tarea completo:', error)
      let errorMessage = 'No se pudo crear la nueva tarea'
      
      if (error instanceof Error) {
        errorMessage = error.message
      }
      
      toast({
        title: 'Error',
        description: errorMessage,
        variant: 'destructive'
      })
    } finally {
      setLoading(false)
    }
  }

  const limpiarFormulario = () => {
    setPasoActual(1)
    setProyectoSeleccionado(null)
    setEdtSeleccionado(null)
    setNivelSeleccionado('')
    setElementoSeleccionado(null)
    setActividadSeleccionada(null)
    setEdts([])
    setSinCronograma(false)
    setActividades([])
    setTareasDirectas([])
    setElementos([])
    setTareasDeActividad([])
    setFecha(format(new Date(), 'yyyy-MM-dd'))
    setHoras('')
    setDescripcion('')
    setSemanaError(null)
    setCreandoTarea(false)
    setNombreNuevaTarea('')
    setDescripcionNuevaTarea('')
    setFechaInicioTarea('')
    setFechaFinTarea('')
  }

  const esInterno = proyectoSeleccionado?.esInterno ?? false

  const datosActuales = {
    proyectoSeleccionado,
    edtSeleccionado,
    nivelSeleccionado,
    elementoSeleccionado,
    horas,
    descripcion,
    fecha
  }

  const puedeAvanzar = () => {
    return pasos[pasoActual - 1].validacion(datosActuales)
  }

  const puedeRetroceder = () => {
    return pasoActual > 1
  }

  const avanzarPaso = async () => {
    if (puedeAvanzar() && pasoActual < pasos.length) {
      // Proyectos internos: desde paso 1 saltar todo, auto-seleccionar EDT GEN + tarea Trabajo General, ir a paso 5
      if (esInterno && pasoActual === 1 && proyectoSeleccionado) {
        try {
          setLoadingData(true)

          // 1. Obtener el EDT GEN del proyecto interno
          const edtsResp = await fetch(`/api/edts-proyecto-simple?proyectoId=${proyectoSeleccionado.id}`)
          const edtsData = await edtsResp.json()
          if (!edtsData.success || !edtsData.edts?.length) {
            toast({ title: 'Error', description: 'No se encontró cronograma en este proyecto interno', variant: 'destructive' })
            return
          }
          const genEdt = edtsData.edts[0]
          setEdts(edtsData.edts)
          setEdtSeleccionado(genEdt)
          setNivelSeleccionado('tarea')

          // 2. Cargar tareas bajo ese EDT
          const tareasResp = await fetch(`/api/horas-hombre/tareas-directas-edt/${genEdt.id}`)
          const tareasData = await tareasResp.json()
          const tareasList = tareasData.tareas ?? []

          // 3. Si no hay tareas, crear "Trabajo General" automáticamente
          if (tareasList.length === 0) {
            const hoy = new Date().toISOString().split('T')[0]
            const finAnio = `${new Date().getFullYear()}-12-31`
            const createResp = await fetch('/api/tareas', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                nombre: 'Trabajo General',
                descripcion: 'Tarea genérica para registro de horas internas',
                fechaInicio: hoy,
                fechaFin: finAnio,
                proyectoEdtId: genEdt.id,
                proyectoId: proyectoSeleccionado.id,
                horasEstimadas: 9999,
                estado: 'en_progreso'
              })
            })
            const createData = await createResp.json()
            const nuevaTarea = {
              id: createData.id,
              nombre: createData.nombre,
              tipo: 'tarea' as const,
              responsableNombre: 'Interno',
              horasPlan: 9999,
              horasReales: 0,
              estado: 'en_progreso',
              progreso: 0,
              descripcion: ''
            }
            setTareasDirectas([nuevaTarea])
            setElementoSeleccionado(nuevaTarea)
            setCreandoTarea(false)
            setPasoActual(5)
          } else if (tareasList.length === 1) {
            // 4a. Solo 1 tarea → auto-seleccionar y saltar a Completar
            setTareasDirectas(tareasList)
            setElementoSeleccionado(tareasList[0])
            setCreandoTarea(false)
            setPasoActual(5)
          } else {
            // 4b. Múltiples tareas → mostrar selector (paso 4)
            setTareasDirectas(tareasList)
            setElementos(tareasList)
            setElementoSeleccionado(null)
            setCreandoTarea(false)
            setPasoActual(4)
          }
        } catch {
          toast({ title: 'Error', description: 'Error al preparar el registro interno', variant: 'destructive' })
        } finally {
          setLoadingData(false)
        }
        return
      }

      let nuevoPaso = pasoActual + 1

      // Proyectos no-internos: saltar paso 3 si ya se eligió nivel (no aplica a internos)
      // Cargar datos necesarios para el siguiente paso
      if (nuevoPaso === 2 && proyectoSeleccionado) {
        cargarEdts(proyectoSeleccionado.id)
        cargarPersonalProyecto(proyectoSeleccionado.id)
      } else if (nuevoPaso === 4 && edtSeleccionado) {
        cargarElementos(edtSeleccionado.id)
        setCreandoTarea(false)
        setElementoSeleccionado(null)
      }

      setPasoActual(nuevoPaso)
    }
  }

  const retrocederPaso = () => {
    if (puedeRetroceder()) {
      let pasoPrevio = pasoActual - 1
      if (esInterno) {
        if (pasoActual === 5 && tareasDirectas.length <= 1) {
          // 1 tarea (auto-seleccionada) → volver directo a paso 1
          pasoPrevio = 1
          setEdtSeleccionado(null)
          setElementoSeleccionado(null)
          setNivelSeleccionado('')
        } else if (pasoActual === 4 || (pasoActual === 5 && tareasDirectas.length > 1)) {
          // múltiples tareas → desde paso 4 o 5 volver a paso 1
          pasoPrevio = pasoActual === 5 ? 4 : 1
          if (pasoActual === 4) {
            setEdtSeleccionado(null)
            setElementoSeleccionado(null)
            setNivelSeleccionado('')
          } else {
            setElementoSeleccionado(null)
          }
        }
      }
      setPasoActual(pasoPrevio)
    }
  }

  const registrarHoras = async () => {
    if (!elementoSeleccionado || !horas || !descripcion || !fecha) {
      toast({
        title: 'Campos requeridos',
        description: 'Complete todos los campos obligatorios',
        variant: 'destructive'
      })
      return
    }

    // ✅ LOG: Verificar qué fecha se está enviando
    console.log('📅 REGISTRO: Fecha a enviar:', fecha, '| fechaInicial:', fechaInicial)

    try {
      setLoading(true)

      const response = await fetch('/api/horas-hombre/registrar-simple', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha,
          horas: parseFloat(horas),
          descripcion,
          proyectoId: proyectoSeleccionado?.id,
          proyectoEdtId: edtSeleccionado?.id,
          proyectoTareaId: elementoSeleccionado.tipo === 'tarea' ? elementoSeleccionado.id : null,
          elementoTipo: elementoSeleccionado.tipo
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => null)
        throw new Error(errorData?.error || 'Error registrando horas')
      }

      const data = await response.json()

      // Si el usuario es responsable de la tarea y cambió el avance, persistirlo.
      // Se hace después del registro de horas: si falla, las horas ya quedaron guardadas
      // y solo mostramos advertencia (no se revierte).
      const esResponsableDeEsta =
        !!session?.user?.id &&
        !!elementoSeleccionado?.responsableId &&
        session.user.id === elementoSeleccionado.responsableId
      const estadoActual = elementoSeleccionado.estado
      const progresoActual = elementoSeleccionado.progreso ?? 0
      const estadoSiCompleta = marcarCompletada ? 'completada' : null
      const cambioProgreso = !marcarCompletada && progresoNuevo !== progresoActual
      const cambioACompletada = marcarCompletada && estadoActual !== 'completada'
      const debeActualizarAvance =
        esResponsableDeEsta &&
        elementoSeleccionado.tipo === 'tarea' &&
        (cambioProgreso || cambioACompletada)

      if (debeActualizarAvance) {
        try {
          const patchBody: Record<string, unknown> = {
            tareaId: elementoSeleccionado.id,
            tipo: 'proyecto_tarea',
            // El avance pertenece al mismo día que las horas que se acaban de registrar,
            // no al día en que se teclea: si el jueves cargas lo del martes, el avance
            // tiene que entrar en la semana del martes en la curva S.
            fechaAvance: fecha,
          }
          if (estadoSiCompleta) {
            patchBody.estado = estadoSiCompleta
          } else {
            patchBody.progreso = progresoNuevo
          }
          const patchRes = await fetch('/api/tareas/mis-asignadas', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patchBody),
          })
          if (!patchRes.ok) {
            const err = await patchRes.json().catch(() => ({}))
            throw new Error(err?.error || 'No se pudo actualizar el avance')
          }
        } catch (updateError) {
          console.warn('⚠️ Registro guardado, pero falló el update de avance:', updateError)
          toast({
            title: 'Horas guardadas — avance no actualizado',
            description: updateError instanceof Error ? updateError.message : 'Vuelve a intentar el avance desde Mis Tareas.',
            variant: 'destructive',
          })
          limpiarFormulario()
          onSuccess()
          onOpenChange?.(false)
          return
        }
      }

      toast({
        title: 'Horas registradas',
        description: debeActualizarAvance
          ? `Se registraron ${horas}h y se actualizó el avance de ${elementoSeleccionado.nombre}`
          : `Se registraron ${horas}h en ${elementoSeleccionado.nombre}`,
      })

      limpiarFormulario()
      onSuccess()
      onOpenChange?.(false)
    } catch (error) {
      console.error('Error registrando horas:', error)
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'No se pudieron registrar las horas',
        variant: 'destructive'
      })
    } finally {
      setLoading(false)
    }
  }

  // Log del estado de proyectos
  useEffect(() => {
    console.log('🎨 REACT: Estado de proyectos actualizado:', {
      proyectosLength: proyectos.length,
      proyectos: proyectos,
      proyectoSeleccionado: proyectoSeleccionado,
      loadingData,
      isProyectosArray: Array.isArray(proyectos)
    })
  }, [proyectos, proyectoSeleccionado, loadingData])

  const renderPaso1 = () => {
    console.log('🎨 REACT: Renderizando Paso 1 - Estado actual:', {
      pasoActual,
      loadingData,
      proyectosLength: proyectos.length,
      proyectos: proyectos,
      proyectoSeleccionado: proyectoSeleccionado
    })

    return (
      <div className="space-y-4">
        <Label>Selecciona un proyecto *</Label>
        {loadingData ? (
          <div className="flex items-center gap-2 p-4">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Cargando proyectos...</span>
          </div>
        ) : (
          <Select
            value={proyectoSeleccionado?.id || ''}
            onValueChange={(value) => {
              const proyecto = proyectos.find(p => p.id === value)
              setProyectoSeleccionado(proyecto || null)
              setEdtSeleccionado(null)
              setEdts([])
              setNivelSeleccionado('')
              setSinCronograma(false)
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Seleccionar proyecto..." />
            </SelectTrigger>
            <SelectContent>
              {proyectos.length === 0 ? (
                <SelectItem value="__empty__" disabled>
                  <div className="text-sm text-gray-500">No hay proyectos disponibles</div>
                </SelectItem>
              ) : (
                <>
                  {/* Proyectos de cliente */}
                  {proyectos.filter(p => !p.esInterno).length > 0 && (
                    <>
                      <div className="px-2 py-1 text-xs font-semibold text-gray-400 uppercase tracking-wide">Proyectos</div>
                      {proyectos.filter(p => !p.esInterno).map((proyecto) => (
                        <SelectItem key={proyecto.id} value={proyecto.id}>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-blue-700">{proyecto.codigo}</span>
                            <span className="text-xs text-gray-500">- {proyecto.nombre}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </>
                  )}
                  {/* Proyectos internos */}
                  {proyectos.filter(p => p.esInterno).length > 0 && (
                    <>
                      <div className="px-2 py-1 text-xs font-semibold text-emerald-600 uppercase tracking-wide border-t mt-1 pt-2">Internos</div>
                      {proyectos.filter(p => p.esInterno).map((proyecto) => (
                        <SelectItem key={proyecto.id} value={proyecto.id}>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-emerald-700">{proyecto.codigo}</span>
                            <span className="text-xs text-gray-500">- {proyecto.nombre}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </>
                  )}
                </>
              )}
            </SelectContent>
          </Select>
        )}
        {proyectoSeleccionado && (
          <Card className="bg-blue-50 border-blue-200">
            <CardContent className="p-3">
              <div className="flex items-center gap-3">
                <Building className="h-5 w-5 text-blue-600 shrink-0" />
                <div className="min-w-0">
                  <div className="font-mono font-bold text-blue-800 text-lg">{proyectoSeleccionado.codigo} - {proyectoSeleccionado.nombre}</div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  const renderPaso2 = () => {
    const labelEdt = esInterno ? 'Selecciona un Área *' : 'Selecciona un EDT *'
    const placeholderEdt = esInterno ? 'Seleccionar área...' : 'Seleccionar EDT...'
    const cardColor = esInterno ? 'bg-emerald-50 border-emerald-200' : 'bg-purple-50 border-purple-200'
    const iconColor = esInterno ? 'text-emerald-600' : 'text-purple-600'
    return (
    <div className="space-y-4">
      <Label>{labelEdt}</Label>
      {!proyectoSeleccionado ? (
        <div className="text-sm text-gray-600 p-4 bg-gray-50 rounded">
          Selecciona primero un proyecto
        </div>
      ) : loadingData ? (
        <div className="flex items-center gap-2 p-4">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{esInterno ? 'Cargando áreas...' : 'Cargando EDTs...'}</span>
        </div>
      ) : sinCronograma ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Este proyecto no tiene un <strong>Cronograma de Ejecución</strong>. Debes crearlo en la sección de Cronograma del proyecto antes de poder registrar horas.
          </AlertDescription>
        </Alert>
      ) : (
        <Select
          value={edtSeleccionado?.id || ''}
          onValueChange={(value) => {
            const edt = edts.find(e => e.id === value)
            setEdtSeleccionado(edt || null)
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder={placeholderEdt} />
          </SelectTrigger>
          <SelectContent>
            {edts.map((edt) => (
              <SelectItem key={edt.id} value={edt.id}>
                <div className="flex flex-col">
                  <span className="font-medium">
                    {esInterno ? edt.nombre : (edt.categoriaNombre && edt.categoriaNombre !== edt.nombre ? `${edt.categoriaNombre} - ${edt.nombre}` : edt.nombre)}
                  </span>
                  {!esInterno && (
                    <span className="text-sm text-gray-600">
                      {edt.responsableNombre} • {edt.horasReales}h/{edt.horasPlan}h
                    </span>
                  )}
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {edtSeleccionado && (
        <Card className={cardColor}>
          <CardContent className="p-3">
            <div className="flex items-center gap-2">
              <FolderOpen className={`h-4 w-4 ${iconColor}`} />
              <div>
                <div className="font-medium">
                  {esInterno ? edtSeleccionado.nombre : (edtSeleccionado.categoriaNombre && edtSeleccionado.categoriaNombre !== edtSeleccionado.nombre ? `${edtSeleccionado.categoriaNombre} - ${edtSeleccionado.nombre}` : edtSeleccionado.nombre)}
                </div>
                {!esInterno && (
                  <div className="text-sm text-gray-600">
                    {edtSeleccionado.responsableNombre} • {edtSeleccionado.horasReales}h/{edtSeleccionado.horasPlan}h
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
    )
  }

  const handleNivelChange = (value: 'actividad' | 'tarea') => {
    setNivelSeleccionado(value)
    setElementoSeleccionado(null)
    setActividadSeleccionada(null)
    setElementos([])
    setActividades([])
    setTareasDirectas([])
    setTareasDeActividad([])
    setCreandoTarea(false)
    setNombreNuevaTarea('')
    setDescripcionNuevaTarea('')
    setFechaInicioTarea('')
    setFechaFinTarea('')
  }

  const renderPaso3 = () => (
    <div className="space-y-3">
      <Label className="text-sm">Selecciona el tipo de registro *</Label>
      <div className="space-y-2">
        {/* Opción Actividad → Tarea */}
        <div
          onClick={() => handleNivelChange('actividad')}
          className={`flex items-start gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all select-none ${
            nivelSeleccionado === 'actividad'
              ? 'border-green-500 bg-green-50'
              : 'border-gray-200 hover:border-green-300 hover:bg-green-50/50'
          }`}
        >
          <div className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
            nivelSeleccionado === 'actividad'
              ? 'border-green-500 bg-green-500'
              : 'border-gray-300'
          }`}>
            {nivelSeleccionado === 'actividad' && (
              <div className="w-2 h-2 rounded-full bg-white" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-green-600 shrink-0" />
              <span className="font-medium text-green-800">Actividad → Tarea</span>
            </div>
            <p className="text-xs text-gray-600 mt-1">
              Selecciona primero la actividad, luego la tarea específica
            </p>
          </div>
        </div>

        {/* Opción Tarea Extra */}
        <div
          onClick={() => handleNivelChange('tarea')}
          className={`flex items-start gap-3 p-4 border-2 rounded-lg cursor-pointer transition-all select-none ${
            nivelSeleccionado === 'tarea'
              ? 'border-orange-500 bg-orange-50'
              : 'border-gray-200 hover:border-orange-300 hover:bg-orange-50/50'
          }`}
        >
          <div className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
            nivelSeleccionado === 'tarea'
              ? 'border-orange-500 bg-orange-500'
              : 'border-gray-300'
          }`}>
            {nivelSeleccionado === 'tarea' && (
              <div className="w-2 h-2 rounded-full bg-white" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-orange-600 shrink-0" />
              <span className="font-medium text-orange-800">Tarea Extra</span>
            </div>
            <p className="text-xs text-gray-600 mt-1">
              Crea o selecciona una tarea fuera del cronograma planificado
            </p>
          </div>
        </div>
      </div>
    </div>
  )

  const renderPaso4 = () => {
    console.log('🏗️ WIZARD: Renderizando Paso 4 - Estado:', {
      nivelSeleccionado,
      actividades: actividades.length,
      tareasDirectas: tareasDirectas.length,
      tareasDeActividad: tareasDeActividad.length,
      elementoSeleccionado: elementoSeleccionado?.nombre
    })

    return (
      <div className="space-y-4">
        <Label>Selecciona el elemento específico *</Label>
        
        {!edtSeleccionado || !nivelSeleccionado ? (
          <div className="text-sm text-gray-600 p-4 bg-gray-50 rounded">
            Selecciona primero un EDT y un nivel
          </div>
        ) : nivelSeleccionado === 'actividad' ? (
          // LÓGICA PARA ACTIVIDAD: Mostrar actividades primero
          <div className="space-y-4">
            <div className="text-sm text-blue-600 font-medium">
              🎯 Paso 1: Selecciona la Actividad
            </div>
            {!actividadSeleccionada ? (
              loadingData ? (
                <div className="flex items-center gap-2 p-4">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Cargando actividades...</span>
                </div>
              ) : (
                <Select
                  value={actividadSeleccionada?.id || ''}
                  onValueChange={(value) => {
                    console.log('🎯 WIZARD: Actividad seleccionada:', value)
                    cargarTareasDeActividad(value)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar actividad..." />
                  </SelectTrigger>
                  <SelectContent>
                    {actividades.map((actividad) => (
                      <SelectItem key={actividad.id} value={actividad.id}>
                        <div className="flex flex-col">
                          <span className="font-medium">{actividad.nombre}</span>
                          <span className="text-sm text-gray-600">
                            {actividad.responsableNombre} • {actividad.tareas?.length || 0} tareas • {actividad.estado}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            ) : (
              // MOSTRAR TAREA DE LA ACTIVIDAD SELECCIONADA
              <div className="space-y-4">
                <div className="text-sm text-green-600 font-medium">
                  ✓ Actividad: {actividadSeleccionada.nombre}
                </div>
                {loadingData ? (
                  <div className="flex items-center gap-2 p-4">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Cargando tareas de la actividad...</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label>🎯 Paso 2: Selecciona la Tarea específica</Label>
                    <Select
                      value={elementoSeleccionado?.id || ''}
                      onValueChange={(value) => {
                        const elemento = tareasDeActividad.find(e => e.id === value)
                        console.log('🎯 WIZARD: Tarea de actividad seleccionada:', value, elemento)
                        setElementoSeleccionado(elemento || null)
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Seleccionar tarea de la actividad..." />
                      </SelectTrigger>
                      <SelectContent>
                        {tareasDeActividad.map((tarea) => (
                          <SelectItem key={tarea.id} value={tarea.id}>
                            <div className="flex flex-col">
                              <span className="font-medium">{tarea.nombre}</span>
                              <span className="text-sm text-gray-600">
                                {tarea.responsableNombre} • {tarea.horasReales}h/{tarea.horasPlan}h • {tarea.estado}
                              </span>
                            </div>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : nivelSeleccionado === 'tarea' ? (
          // LÓGICA PARA TAREA DIRECTA: Mostrar tareas existentes o crear nueva
          <div className="space-y-4">
            <div className="text-sm text-orange-600 font-medium">
              Selecciona una tarea directa del EDT
            </div>
            {loadingData ? (
              <div className="flex items-center gap-2 p-4">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Cargando tareas...</span>
              </div>
            ) : tareasDirectas.length > 0 && !creandoTarea ? (
              // Hay tareas directas disponibles
              <div className="space-y-3">
                <Select
                  value={elementoSeleccionado?.id || ''}
                  onValueChange={(value) => {
                    const tarea = tareasDirectas.find(t => t.id === value)
                    console.log('🎯 WIZARD: Tarea directa seleccionada:', value, tarea)
                    setElementoSeleccionado(tarea || null)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Seleccionar tarea..." />
                  </SelectTrigger>
                  <SelectContent>
                    {tareasDirectas.map((tarea) => (
                      <SelectItem key={tarea.id} value={tarea.id}>
                        <div className="flex flex-col">
                          <span className="font-medium">{tarea.nombre}</span>
                          <span className="text-sm text-gray-600">
                            {tarea.responsableNombre} • {tarea.horasReales}h/{tarea.horasPlan}h • {tarea.estado}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="text-center">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCreandoTarea(true)}
                    className="text-orange-600 border-orange-300 hover:bg-orange-50"
                  >
                    + Crear tarea nueva
                  </Button>
                </div>
              </div>
            ) : !creandoTarea && !elementoSeleccionado ? (
              <div className="text-center p-6 border-2 border-dashed border-orange-300 rounded-lg bg-orange-50">
                <div className="text-orange-600 font-medium mb-2">
                  No hay tareas directas en este EDT
                </div>
                <div className="text-sm text-gray-600 mb-4">
                  Crea una nueva tarea para registrar tus horas
                </div>
                <Button
                  onClick={() => setCreandoTarea(true)}
                  className="bg-orange-600 hover:bg-orange-700"
                >
                  + Crear Nueva Tarea
                </Button>
              </div>
            ) : creandoTarea ? (
              // FORMULARIO DE CREACIÓN DE TAREA
              <div className="space-y-3 p-4 border rounded-lg bg-blue-50">
                <div className="text-sm font-medium text-blue-800">
                  📝 Datos de la nueva tarea
                </div>

                {/* Nombre - full width */}
                <div>
                  <Label htmlFor="nombreTarea" className="text-xs text-gray-600">Nombre *</Label>
                  <Input
                    id="nombreTarea"
                    value={nombreNuevaTarea}
                    onChange={(e) => setNombreNuevaTarea(e.target.value)}
                    placeholder="Ej: Revisión de código módulo PLC"
                    className="mt-1 h-9"
                  />
                </div>

                {/* Descripción - full width, compact */}
                <div>
                  <Label htmlFor="descripcionTarea" className="text-xs text-gray-600">Descripción *</Label>
                  <Textarea
                    id="descripcionTarea"
                    value={descripcionNuevaTarea}
                    onChange={(e) => setDescripcionNuevaTarea(e.target.value)}
                    placeholder="Describa brevemente la tarea..."
                    className="mt-1 resize-none"
                    rows={2}
                  />
                </div>

                {/* Fechas y Horas - 3 columnas */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label htmlFor="fechaInicioTarea" className="text-xs text-gray-600">Fecha inicio *</Label>
                    <Input
                      id="fechaInicioTarea"
                      type="date"
                      value={fechaInicioTarea}
                      onChange={(e) => setFechaInicioTarea(e.target.value)}
                      className="mt-1 h-9"
                    />
                  </div>
                  <div>
                    <Label htmlFor="fechaFinTarea" className="text-xs text-gray-600">Fecha fin *</Label>
                    <Input
                      id="fechaFinTarea"
                      type="date"
                      value={fechaFinTarea}
                      onChange={(e) => setFechaFinTarea(e.target.value)}
                      className="mt-1 h-9"
                    />
                  </div>
                  <div>
                    <Label htmlFor="horasEstimadasTarea" className="text-xs text-gray-600">Horas est. *</Label>
                    <Input
                      id="horasEstimadasTarea"
                      type="number"
                      min="1"
                      step="0.5"
                      value={horasEstimadasNuevaTarea}
                      onChange={(e) => setHorasEstimadasNuevaTarea(e.target.value)}
                      placeholder="8"
                      className="mt-1 h-9"
                    />
                  </div>
                </div>

                {/* Responsable (opcional) */}
                <div>
                  <Label htmlFor="responsableTarea" className="text-xs text-gray-600">Responsable (opcional)</Label>
                  <Select value={responsableNuevaTarea || '__none__'} onValueChange={(v) => setResponsableNuevaTarea(v === '__none__' ? '' : v)}>
                    <SelectTrigger id="responsableTarea" className="mt-1 h-9 text-sm">
                      <SelectValue placeholder="Sin responsable" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin responsable</SelectItem>
                      {personalProyecto.map((u) => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Botones */}
                <div className="flex gap-2 pt-1">
                  <Button
                    size="sm"
                    onClick={crearNuevaTarea}
                    disabled={loading || !nombreNuevaTarea || !descripcionNuevaTarea || !fechaInicioTarea || !fechaFinTarea || !horasEstimadasNuevaTarea}
                    className="bg-green-600 hover:bg-green-700"
                  >
                    {loading ? (
                      <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                    ) : (
                      <span className="mr-1">✓</span>
                    )}
                    {loading ? 'Creando...' : 'Crear Tarea'}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCreandoTarea(false)
                      setNombreNuevaTarea('')
                      setDescripcionNuevaTarea('')
                      setFechaInicioTarea('')
                      setFechaFinTarea('')
                      setHorasEstimadasNuevaTarea('')
                      setResponsableNuevaTarea('')
                    }}
                  >
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : elementoSeleccionado ? (
              // TAREA CREADA - MOSTRAR CONFIRMACIÓN
              <div className="p-4 border rounded-lg bg-green-50">
                <div className="text-green-600 font-medium mb-2">
                  ✅ Tarea creada exitosamente
                </div>
                <div className="text-sm text-gray-600">
                  La tarea "<strong>{elementoSeleccionado.nombre}</strong>" ha sido creada y está lista para el registro de horas.
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        
        {elementoSeleccionado && (
          <Card className="bg-green-50 border-green-200">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-green-600" />
                <div>
                  <div className="font-medium">{elementoSeleccionado.nombre}</div>
                  <div className="text-sm text-gray-600">
                    {elementoSeleccionado.responsableNombre} • {elementoSeleccionado.estado}
                  </div>
                  <div className="text-sm text-gray-600">
                    {elementoSeleccionado.horasReales}h registradas de {elementoSeleccionado.horasPlan}h planificadas
                  </div>
                  <div className="text-xs text-green-600 mt-1">
                    {nivelSeleccionado === 'actividad' && actividadSeleccionada
                      ? `📂 EDT: ${edtSeleccionado?.nombre || 'N/A'} → 🎯 Actividad: ${actividadSeleccionada.nombre} → ✅ Tarea: ${elementoSeleccionado.nombre}`
                      : esInterno ? `✅ Tarea: ${elementoSeleccionado.nombre}` : `📂 EDT: ${edtSeleccionado?.nombre || 'N/A'} → ✅ Tarea: ${elementoSeleccionado.nombre}`
                    }
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    )
  }

  const renderPaso5 = () => {
    const horasNum = parseFloat(horas) || 0
    const horasReales = elementoSeleccionado?.horasReales ?? 0
    const horasPlan = elementoSeleccionado?.horasPlan ?? 0
    const horasTotalProyectado = horasReales + horasNum
    const pctActual = horasPlan > 0 ? Math.min(100, (horasReales / horasPlan) * 100) : 0
    const pctProyectado = horasPlan > 0 ? Math.min(100, (horasTotalProyectado / horasPlan) * 100) : 0
    const esResponsable =
      !!session?.user?.id &&
      !!elementoSeleccionado?.responsableId &&
      session.user.id === elementoSeleccionado.responsableId
    const tipoTarea = elementoSeleccionado?.tipo === 'actividad' ? 'actividad' : 'tarea'

    return (
      <div className="space-y-4">
        {/* Resumen compacto de lo seleccionado */}
        <div className="p-3 bg-gray-50 rounded-lg border text-sm">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-gray-700">
            <span><strong>Proyecto:</strong> {proyectoSeleccionado?.codigo}</span>
            {!esInterno && <span><strong>EDT:</strong> {edtSeleccionado?.nombre}</span>}
            <span><strong>Tarea:</strong> {elementoSeleccionado?.nombre}</span>
          </div>
        </div>

        {/* KPI de horas acumuladas + proyección */}
        {elementoSeleccionado && (
          <div className="p-3 bg-blue-50/60 rounded-lg border border-blue-200 text-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-blue-900">
                Horas acumuladas: <strong>{horasReales}h</strong>
                {horasPlan > 0 && <span className="text-blue-700"> / {horasPlan}h</span>}
              </span>
              {horasPlan > 0 && (
                <span className="text-xs text-blue-700">{Math.round(pctActual)}%</span>
              )}
            </div>
            {horasPlan > 0 && <Progress value={pctActual} className="h-1.5" />}
            {horasNum > 0 && (
              <div className="text-xs text-blue-800 pt-1 border-t border-blue-200">
                + Tus horas a registrar: <strong>{horasNum}h</strong>
                {' → '}
                Total tras registrar: <strong>{horasTotalProyectado}h</strong>
                {horasPlan > 0 && <> ({Math.round(pctProyectado)}%)</>}
              </div>
            )}
          </div>
        )}

        {/* Campos de registro */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="fecha" className="text-sm">Fecha *</Label>
            <Input
              id="fecha"
              type="date"
              value={fecha}
              onChange={(e) => { setFecha(e.target.value); setSemanaError(null) }}
              className={`mt-1 ${semanaError ? 'border-red-400' : ''}`}
            />
            {semanaValidando && (
              <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" /> Verificando semana...
              </p>
            )}
            {semanaError && (
              <p className="text-xs text-red-600 mt-1">{semanaError}</p>
            )}
          </div>
          <div>
            <Label htmlFor="horas" className="text-sm">Horas *</Label>
            <Input
              id="horas"
              type="number"
              step="0.5"
              min="0.5"
              max="24"
              placeholder="8"
              value={horas}
              onChange={(e) => setHoras(e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="descripcion" className="text-sm">Descripcion del trabajo *</Label>
          <Textarea
            id="descripcion"
            placeholder="Describe brevemente el trabajo realizado..."
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            rows={3}
            className="mt-1"
          />
        </div>

        {/* Avance de la tarea (solo para el responsable) */}
        {elementoSeleccionado && tipoTarea === 'tarea' && (
          esResponsable ? (
            <div className="p-3 rounded-lg border bg-emerald-50/50 border-emerald-200 space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium text-emerald-900">
                  Avance de la {tipoTarea}
                </Label>
                <span className="text-xs text-emerald-700">
                  {marcarCompletada ? '100%' : `${progresoNuevo}%`}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={marcarCompletada ? 100 : progresoNuevo}
                disabled={marcarCompletada}
                onChange={(e) => setProgresoNuevo(parseInt(e.target.value, 10))}
                className="w-full accent-emerald-600 disabled:opacity-50"
              />
              <label className="flex items-center gap-2 text-sm text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={marcarCompletada}
                  onChange={(e) => setMarcarCompletada(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>Marcar como completada (pone 100% y cierra la tarea)</span>
              </label>
              <p className="text-[11px] text-emerald-700/80">
                Se actualizará al guardar, junto con el registro de horas.
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-lg border bg-gray-50 border-gray-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">Avance actual</span>
                <span className="text-sm font-semibold text-gray-900">
                  {elementoSeleccionado?.progreso ?? 0}%
                </span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className={`h-2 rounded-full ${(elementoSeleccionado?.progreso ?? 0) === 100 ? 'bg-green-500' : 'bg-blue-500'}`}
                  style={{ width: `${elementoSeleccionado?.progreso ?? 0}%` }}
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Solo el responsable de la tarea puede modificar el avance.
              </p>
            </div>
          )
        )}
      </div>
    )
  }

  const renderPasoActual = () => {
    switch (pasoActual) {
      case 1: return renderPaso1()
      case 2: return renderPaso2()
      case 3: return renderPaso3()
      case 4: return renderPaso4()
      case 5: return renderPaso5()
      default: return null
    }
  }

  const content = (
    <div className="space-y-4">
      {/* Header compacto con progreso.
          Cuando se llega con la tarea ya elegida —desde «Mis tareas»— no hubo
          pasos 1 a 4: anunciar "Paso 5/5" hacía pensar que se habían saltado
          cuatro pantallas. Ahí se dice qué tarea es y se calla el contador. */}
      {preselectTareaId && preselectProyectoId && preselectEdtId ? (
        <div className="rounded-lg border bg-blue-50/60 px-3 py-2">
          <p className="text-xs text-blue-700">Registrando horas en</p>
          <p className="text-sm font-semibold text-blue-900">
            {elementoSeleccionado?.nombre || 'Cargando...'}
          </p>
          {proyectoSeleccionado?.nombre && (
            <p className="text-[11px] text-blue-700/80">{proyectoSeleccionado.nombre}</p>
          )}
        </div>
      ) : (() => {
        // Para internos: 2 pasos (1→5) si 1 tarea, 3 pasos (1→4→5) si múltiples tareas
        const internoMultiple = esInterno && tareasDirectas.length > 1
        const totalEfectivo = esInterno ? (internoMultiple ? 3 : 2) : pasos.length
        const pasoEfectivo = esInterno
          ? (pasoActual === 1 ? 1 : pasoActual === 4 ? 2 : internoMultiple ? 3 : 2)
          : pasoActual
        const progresoEfectivo = (pasoEfectivo / totalEfectivo) * 100
        const tituloEfectivo = pasos[pasoActual - 1].titulo
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Paso {pasoEfectivo}/{totalEfectivo}</span>
                <span className="font-medium text-sm">{tituloEfectivo}</span>
              </div>
              <Badge variant="outline" className="text-xs px-2 py-0.5">
                {Math.round(progresoEfectivo)}%
              </Badge>
            </div>
            <Progress value={progresoEfectivo} className="w-full h-1.5" />
          </div>
        )
      })()}

      {/* Contenido del paso */}
      <div className="min-h-[200px]">
        {renderPasoActual()}
      </div>

      {/* Botones de navegación */}
      <div className="flex justify-between pt-2 border-t">
        <Button
          variant="ghost"
          size="sm"
          onClick={retrocederPaso}
          disabled={!puedeRetroceder()}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Anterior
        </Button>

        {pasoActual < pasos.length ? (
          <Button
            size="sm"
            onClick={avanzarPaso}
            disabled={!puedeAvanzar() || loadingData}
          >
            Siguiente
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={registrarHoras}
            disabled={loading || !puedeAvanzar() || !!semanaError || semanaValidando}
            className="bg-green-600 hover:bg-green-700"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <CheckSquare className="h-4 w-4 mr-1" />
                Guardar
              </>
            )}
          </Button>
        )}
      </div>
    </div>
  )

  // Si se pasa open y onOpenChange, usar Dialog
  if (open !== undefined && onOpenChange) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Registro de Horas Estructurado
            </DialogTitle>
          </DialogHeader>
          {content}
        </DialogContent>
      </Dialog>
    )
  }

  // Si no, devolver el contenido directamente
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="h-5 w-5" />
          Registro de Horas Estructurado
        </CardTitle>
      </CardHeader>
      <CardContent>
        {content}
      </CardContent>
    </Card>
  )
}