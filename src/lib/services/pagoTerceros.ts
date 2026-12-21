// ===================================================
// Liquidación de personal tercero (personal eventual, pago por día)
//
// Días de oficina (marcaje en una sede tipo oficina, sin jornada) se pagan
// aparte por ese marcaje: ver "Días de oficina" más abajo.
//
// Toma las horas ya APROBADAS de campo de gente con Empleado.tipoPersonal
// = 'tercero' en un rango de fechas, las agrupa por persona+proyecto+DÍA (no
// por todo el periodo junto), y calcula lo que corresponde pagar según su
// tarifa/día — misma conversión día↔hora que usa costoHoraSnapshot.ts, para
// que el "costo devengado" del proyecto (por horas) y lo que aquí se
// liquida (para pagar) coincidan.
//
// Cada día se cruza con el marcaje real (Asistencia, vía JornadaAsistencia)
// de esa jornada de campo: las horas de tarea son lo que alguien tipeó al
// registrar avance, el marcaje es el ingreso/salida por QR. Pueden no
// coincidir — un supervisor puede cargar horas de una jornada sin ingreso
// registrado, por ejemplo — así que se muestran ambas y es la persona quien
// decide si paga ese día o lo revisa antes.
//
// Este cálculo es la fuente única para el endpoint de preview y el de
// confirmación: el de confirmación vuelve a correrlo server-side en vez de
// confiar en lo que mandó el cliente, así nunca liquida horas que ya se
// liquidaron entre que el usuario abrió el preview y confirmó.
// ===================================================

import { prisma } from '@/lib/prisma'
import { obtenerParametros } from '@/lib/utils/costoHoraSnapshot'

export type EstadoAsistenciaDia =
  | 'completo' // tiene ingreso y salida marcados
  | 'sin_ingreso' // tiene salida pero no ingreso
  | 'sin_salida' // tiene ingreso pero no salida (jornada sin cerrar)
  | 'sin_marcaje' // la jornada tiene sesión de asistencia pero ningún marcaje
  | 'sin_sesion' // la jornada de campo no tiene ninguna sesión de asistencia vinculada

export interface LineaPagoTercero {
  usuarioId: string
  nombre: string
  proyectoId: string
  proyectoCodigo: string
  proyectoNombre: string
  /** YYYY-MM-DD — un día de trabajo, no todo el periodo. */
  fecha: string
  horas: number
  dias: number
  /** Qué hizo ese día: nombres de las tareas de la jornada, sin la de asistencia. */
  actividades: string[]
  tarifaDia: number | null
  monedaTarifa: string
  /** Monto sugerido en PEN (tarifaDia convertida × días). */
  subtotal: number
  /** true si el tercero no tiene tarifaDia cargada — subtotal sale en 0. */
  sinTarifa: boolean
  /** RegistroHoras.id incluidos en este día — se marcan liquidados al confirmar. */
  registroIds: string[]
  // Cruce con el marcaje real de esa jornada (Asistencia vía JornadaAsistencia)
  estadoAsistencia: EstadoAsistenciaDia
  horaIngreso: string | null
  horaSalida: string | null
  /** Horas entre ingreso y salida marcados — para comparar contra `horas` (de tarea). */
  horasMarcadas: number | null
  /**
   * true = la jornada de campo de ese día aún NO está aprobada (sin cerrar o
   * pendiente): no hay horas aprobadas, se paga 1 día completo por el marcaje.
   * Al aprobarse, esas horas salen ya liquidadas (ver PagoTerceroDia).
   */
  provisional: boolean
  /** Solo provisionales: estado de la jornada y su supervisor, para el aviso. */
  jornadaEstado: string | null
  supervisorNombre: string | null
  /**
   * La persona YA cobra ese mismo día en otro proyecto → esto sería pagar dos
   * veces la misma fecha. Provisionales: si hay otro día ese día (aprobado o
   * provisional). Aprobados: si las horas de todos sus proyectos ese día suman
   * más de una jornada (se marca el de menos horas). Sale sin marcar, con
   * aviso. Valor = código del proyecto que sí se paga.
   */
  mismoDiaEn: string | null
  /**
   * campo = sale de una jornada de campo; oficina = marcó en una sede de tipo
   * oficina (sin jornada): se paga 1 día por ese marcaje, cargado al proyecto
   * donde puso sus horas de timesheet ese día (que nunca se aprueban).
   */
  tipoDia: 'campo' | 'oficina'
}

/** Marcó en oficina pero no cargó horas ese día: no se sabe a qué proyecto cargarlo. */
export interface DiaOficinaSinHoras {
  usuarioId: string
  nombre: string
  fecha: string
}

/** Roles que pueden pagar días con la jornada sin aprobar. */
export const ROLES_PAGO_PROVISIONAL = ['admin', 'gerente', 'coordinador']

export interface CalcularGruposParams {
  fechaDesde: Date
  fechaHasta: Date
  proyectoId?: string
  /** Incluir días con jornada sin aprobar (pago provisional por asistencia). */
  incluirProvisionales?: boolean
}

function formatHoraLocal(fecha: Date): string {
  return fecha.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Lima' })
}

/** YYYY-MM-DD del día en Lima (UTC-5) de un marcaje. */
function diaLima(fecha: Date): string {
  return new Date(fecha.getTime() - 5 * 3_600_000).toISOString().slice(0, 10)
}

/** Ingreso/salida de UNA persona en una sesión de QR grupal. */
function cruzarAsistencia(
  jornada: { asistencias: { userId: string; tipo: string; fechaHora: Date }[] } | null,
  usuarioId: string,
): Pick<LineaPagoTercero, 'estadoAsistencia' | 'horaIngreso' | 'horaSalida' | 'horasMarcadas'> {
  if (!jornada) return { estadoAsistencia: 'sin_sesion', horaIngreso: null, horaSalida: null, horasMarcadas: null }
  const propias = jornada.asistencias.filter((a) => a.userId === usuarioId)
  if (propias.length === 0) return { estadoAsistencia: 'sin_marcaje', horaIngreso: null, horaSalida: null, horasMarcadas: null }
  const ingreso = propias.filter((a) => a.tipo === 'ingreso').sort((a, b) => a.fechaHora.getTime() - b.fechaHora.getTime())[0] ?? null
  const salida = propias.filter((a) => a.tipo === 'salida').sort((a, b) => b.fechaHora.getTime() - a.fechaHora.getTime())[0] ?? null
  return {
    estadoAsistencia: ingreso && salida ? 'completo' : salida ? 'sin_ingreso' : 'sin_salida',
    horaIngreso: ingreso ? formatHoraLocal(ingreso.fechaHora) : null,
    horaSalida: salida ? formatHoraLocal(salida.fechaHora) : null,
    horasMarcadas: ingreso && salida
      ? Math.round(((salida.fechaHora.getTime() - ingreso.fechaHora.getTime()) / 3_600_000) * 100) / 100
      : null,
  }
}

/** Días ya pagados (persona::proyecto::fecha) — incluye los pagados provisionalmente. */
export async function diasTercerosPagados(fechaDesde: Date, fechaHasta: Date): Promise<Set<string>> {
  const pagados = await prisma.pagoTerceroDia.findMany({
    where: {
      fecha: { gte: new Date(fechaDesde.toISOString().slice(0, 10)), lte: new Date(fechaHasta.toISOString().slice(0, 10)) },
    },
    select: { usuarioId: true, proyectoId: true, fecha: true },
  })
  return new Set(pagados.map((p) => `${p.usuarioId}::${p.proyectoId}::${p.fecha.toISOString().slice(0, 10)}`))
}

/**
 * Nombre de la actividad de una tarea de jornada, para la descripción que la
 * persona copia en su Recibo por Honorarios. La tarea placeholder de
 * asistencia (`esAutoAsistencia`) no es trabajo real: no cuenta.
 */
function nombreActividad(t: {
  esAutoAsistencia?: boolean | null
  nombreTareaExtra?: string | null
  proyectoTarea?: { nombre: string } | null
} | null | undefined): string | null {
  if (!t || t.esAutoAsistencia) return null
  const n = t.proyectoTarea?.nombre ?? t.nombreTareaExtra ?? null
  return n && n.trim() ? n.trim() : null
}

export async function calcularGruposPagoTerceros(
  params: CalcularGruposParams,
): Promise<{ lineas: LineaPagoTercero[]; horasPorDia: number; tipoCambio: number; oficinaSinHoras: DiaOficinaSinHoras[] }> {
  const { fechaDesde, fechaHasta, proyectoId, incluirProvisionales } = params

  // Días ya pagados (también los provisionales): sus horas, si se aprobaron
  // después, no se vuelven a pagar.
  const pagados = await diasTercerosPagados(fechaDesde, fechaHasta)

  const registros = await prisma.registroHoras.findMany({
    where: {
      fechaTrabajo: { gte: fechaDesde, lte: fechaHasta },
      aprobado: true,
      liquidadoEnHojaId: null,
      ...(proyectoId ? { proyectoId } : {}),
      user: { empleado: { tipoPersonal: 'tercero' } },
    },
    select: {
      id: true,
      usuarioId: true,
      proyectoId: true,
      fechaTrabajo: true,
      horasTrabajadas: true,
      user: {
        select: {
          name: true,
          empleado: { select: { tarifaDia: true, monedaTarifa: true } },
        },
      },
      proyecto: { select: { codigo: true, nombre: true } },
      // Cadena hasta la jornada de campo y su sesión de asistencia (si la tiene).
      // OJO: una JornadaAsistencia es una sesión de QR GRUPAL — toda la
      // cuadrilla que escanea ese día comparte la misma; cruzarAsistencia()
      // se queda solo con las marcas de la persona que se liquida.
      origenCampoMiembro: {
        select: {
          registroCampoTarea: {
            select: {
              // De aqui sale la descripcion que la persona copia en su Recibo
              // por Honorarios: que hizo, no "honorarios de fulano".
              nombreTareaExtra: true,
              esAutoAsistencia: true,
              proyectoTarea: { select: { nombre: true } },
              registroCampo: {
                select: {
                  jornadaAsistencia: {
                    select: { id: true, asistencias: { select: { userId: true, tipo: true, fechaHora: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  const { horasDia, tipoCambio } = await obtenerParametros()

  // Marcajes de terceros en sedes de oficina (sin sesión de campo), por
  // persona::día. Sirven para cruzar las horas de oficina y para pagar los
  // días de oficina por marcación.
  const marcasOficina = await prisma.asistencia.findMany({
    where: {
      fechaHora: { gte: new Date(fechaDesde.getTime() + 5 * 3_600_000), lte: new Date(fechaHasta.getTime() + 5 * 3_600_000) },
      jornadaAsistenciaId: null,
      ubicacion: { tipo: 'oficina' },
      user: { empleado: { tipoPersonal: 'tercero' } },
    },
    select: {
      userId: true,
      tipo: true,
      fechaHora: true,
      user: { select: { name: true, empleado: { select: { tarifaDia: true, monedaTarifa: true } } } },
    },
  })
  const oficinaPorDia = new Map<string, typeof marcasOficina>()
  for (const a of marcasOficina) {
    const k = `${a.userId}::${diaLima(a.fechaHora)}`
    if (!oficinaPorDia.has(k)) oficinaPorDia.set(k, [])
    oficinaPorDia.get(k)!.push(a)
  }
  const sesionOficina = (usuarioId: string, fecha: string) => {
    const asistencias = oficinaPorDia.get(`${usuarioId}::${fecha}`)
    return asistencias ? { asistencias } : null
  }

  type Grupo = Omit<LineaPagoTercero, 'dias' | 'subtotal'> & { tarifaDiaRaw: number | null; diaCompleto: boolean }
  // Clave = persona + proyecto + DÍA (no todo el periodo junto).
  const grupos = new Map<string, Grupo>()

  for (const r of registros) {
    const fechaKey = r.fechaTrabajo.toISOString().slice(0, 10)
    const key = `${r.usuarioId}::${r.proyectoId}::${fechaKey}`
    if (pagados.has(key)) continue // ya se pagó (provisionalmente) ese día
    const tarifaDia = r.user.empleado?.tarifaDia ?? null

    const actividad = nombreActividad(r.origenCampoMiembro?.registroCampoTarea)

    const existente = grupos.get(key)
    if (existente) {
      existente.horas += r.horasTrabajadas
      existente.registroIds.push(r.id)
      if (actividad && !existente.actividades.includes(actividad)) existente.actividades.push(actividad)
      continue
    }

    // Horas de oficina (sin jornada de campo): se cruzan con el marcaje de oficina.
    const esOficina = !r.origenCampoMiembro
    const jornada = esOficina
      ? sesionOficina(r.usuarioId, fechaKey)
      : r.origenCampoMiembro?.registroCampoTarea?.registroCampo?.jornadaAsistencia ?? null
    grupos.set(key, {
      tipoDia: esOficina ? 'oficina' : 'campo',
      diaCompleto: false,
      usuarioId: r.usuarioId,
      nombre: r.user.name || 'Sin nombre',
      proyectoId: r.proyectoId,
      proyectoCodigo: r.proyecto.codigo,
      proyectoNombre: r.proyecto.nombre,
      fecha: fechaKey,
      horas: r.horasTrabajadas,
      actividades: actividad ? [actividad] : [],
      tarifaDia,
      tarifaDiaRaw: tarifaDia,
      monedaTarifa: r.user.empleado?.monedaTarifa ?? 'PEN',
      sinTarifa: !tarifaDia,
      registroIds: [r.id],
      ...cruzarAsistencia(jornada, r.usuarioId),
      provisional: false,
      jornadaEstado: null,
      supervisorNombre: null,
      mismoDiaEn: null,
    })
  }

  // Provisionales: días con jornada de campo sin aprobar (sin cerrar o
  // pendiente). No hay horas aprobadas: se paga 1 día completo por persona
  // según el marcaje de asistencia, con aviso.
  const provisionales = new Map<string, Grupo>()
  if (incluirProvisionales) {
    const jornadas = await prisma.registroHorasCampo.findMany({
      where: {
        estado: { in: ['iniciado', 'pendiente'] },
        fechaTrabajo: { gte: fechaDesde, lte: fechaHasta },
        ...(proyectoId ? { proyectoId } : {}),
      },
      select: {
        proyectoId: true,
        fechaTrabajo: true,
        estado: true,
        proyecto: { select: { codigo: true, nombre: true } },
        supervisor: { select: { name: true } },
        jornadaAsistencia: { select: { asistencias: { select: { userId: true, tipo: true, fechaHora: true } } } },
        tareas: {
          select: {
            nombreTareaExtra: true,
            esAutoAsistencia: true,
            proyectoTarea: { select: { nombre: true } },
            miembros: {
              where: { usuario: { empleado: { tipoPersonal: 'tercero' } } },
              select: {
                usuarioId: true,
                horas: true,
                usuario: { select: { name: true, empleado: { select: { tarifaDia: true, monedaTarifa: true } } } },
              },
            },
          },
        },
      },
    })

    for (const j of jornadas) {
      const fechaKey = j.fechaTrabajo.toISOString().slice(0, 10)
      for (const { tarea, miembro: m } of j.tareas.flatMap((t) => t.miembros.map((miembro) => ({ tarea: t, miembro })))) {
        const actividad = nombreActividad(tarea)
        const key = `${m.usuarioId}::${j.proyectoId}::${fechaKey}`
        // Ya pagado, o ese día ya tiene horas aprobadas en otra jornada: no duplicar.
        if (pagados.has(key) || grupos.has(key)) continue
        const existente = provisionales.get(key)
        if (existente) {
          existente.horas += m.horas // misma persona en varias tareas de la jornada
          if (actividad && !existente.actividades.includes(actividad)) existente.actividades.push(actividad)
          continue
        }
        const tarifaDia = m.usuario.empleado?.tarifaDia ?? null
        provisionales.set(key, {
          tipoDia: 'campo',
          diaCompleto: true,
          usuarioId: m.usuarioId,
          nombre: m.usuario.name || 'Sin nombre',
          proyectoId: j.proyectoId,
          proyectoCodigo: j.proyecto.codigo,
          proyectoNombre: j.proyecto.nombre,
          fecha: fechaKey,
          horas: m.horas,
          actividades: actividad ? [actividad] : [],
          tarifaDia,
          tarifaDiaRaw: tarifaDia,
          monedaTarifa: m.usuario.empleado?.monedaTarifa ?? 'PEN',
          sinTarifa: !tarifaDia,
          registroIds: [],
          ...cruzarAsistencia(j.jornadaAsistencia, m.usuarioId),
          provisional: true,
          jornadaEstado: j.estado,
          supervisorNombre: j.supervisor?.name ?? null,
          mismoDiaEn: null,
        })
      }
    }
  }

  // Días de oficina: marcó en una sede de oficina y ese día no tiene nada de
  // campo (ni pagado, ni aprobado, ni jornada abierta). Se paga 1 día por el
  // marcaje, cargado al proyecto donde cargó más horas de timesheet ese día;
  // esas horas quedan liquidadas con la hoja. Sin horas cargadas no hay a qué
  // proyecto cargarlo: se avisa para que se agregue como día manual.
  const oficina = new Map<string, Grupo>()
  const oficinaSinHoras: DiaOficinaSinHoras[] = []
  if (oficinaPorDia.size > 0) {
    const ocupado = new Set<string>()
    for (const k of pagados) {
      const [u, , f] = k.split('::')
      ocupado.add(`${u}::${f}`)
    }
    for (const g of [...grupos.values(), ...provisionales.values()]) ocupado.add(`${g.usuarioId}::${g.fecha}`)

    const horasOficina = await prisma.registroHoras.findMany({
      where: {
        usuarioId: { in: [...new Set(marcasOficina.map((a) => a.userId))] },
        origen: 'oficina',
        aprobado: false, // las aprobadas ya entraron arriba como horas
        liquidadoEnHojaId: null,
        fechaTrabajo: { gte: fechaDesde, lte: fechaHasta },
      },
      select: { id: true, usuarioId: true, proyectoId: true, fechaTrabajo: true, horasTrabajadas: true, proyecto: { select: { codigo: true, nombre: true } } },
    })
    const horasPorDia = new Map<string, typeof horasOficina>()
    for (const h of horasOficina) {
      const k = `${h.usuarioId}::${h.fechaTrabajo.toISOString().slice(0, 10)}`
      if (!horasPorDia.has(k)) horasPorDia.set(k, [])
      horasPorDia.get(k)!.push(h)
    }

    for (const [k, marcas] of oficinaPorDia) {
      if (ocupado.has(k)) continue
      const [usuarioId, fecha] = k.split('::')
      const nombre = marcas[0].user.name || 'Sin nombre'
      const horas = horasPorDia.get(k) ?? []
      if (horas.length === 0) {
        oficinaSinHoras.push({ usuarioId, nombre, fecha })
        continue
      }
      const porProyecto = new Map<string, number>()
      for (const h of horas) porProyecto.set(h.proyectoId, (porProyecto.get(h.proyectoId) ?? 0) + h.horasTrabajadas)
      const [principalId] = [...porProyecto.entries()].sort((a, b) => b[1] - a[1])[0]
      if (proyectoId && principalId !== proyectoId) continue
      const principal = horas.find((h) => h.proyectoId === principalId)!
      const tarifaDia = marcas[0].user.empleado?.tarifaDia ?? null
      oficina.set(`${usuarioId}::${principalId}::${fecha}`, {
        tipoDia: 'oficina',
        diaCompleto: true,
        usuarioId,
        nombre,
        proyectoId: principalId,
        proyectoCodigo: principal.proyecto.codigo,
        proyectoNombre: principal.proyecto.nombre,
        fecha,
        horas: Math.round(horas.reduce((s, h) => s + h.horasTrabajadas, 0) * 100) / 100,
        // Un día de oficina no sale de una jornada de campo: no hay tareas de
        // las que sacar la actividad.
        actividades: [],
        tarifaDia,
        tarifaDiaRaw: tarifaDia,
        monedaTarifa: marcas[0].user.empleado?.monedaTarifa ?? 'PEN',
        sinTarifa: !tarifaDia,
        // Todas las horas de oficina del día (de cualquier proyecto): se pagan con este día.
        registroIds: horas.map((h) => h.id),
        ...cruzarAsistencia({ asistencias: marcas }, usuarioId),
        provisional: false,
        jornadaEstado: null,
        supervisorNombre: null,
        mismoDiaEn: null,
      })
    }
  }

  // Un día completo por persona y fecha: si alguien aparece ese día en otro
  // proyecto (horas aprobadas, u otra jornada sin aprobar), el provisional extra
  // se marca `mismoDiaEn` y sale sin marcar. Entre provisionales se prefiere la
  // jornada ya cerrada (pendiente, con horas) y luego la de más horas marcadas.
  // Horas aprobadas en varios proyectos el mismo día: si suman más de una
  // jornada, no es un día repartido sino el mismo día cargado dos veces (p. ej.
  // la tarea automática del QR en un proyecto + la jornada real cargada luego
  // en otro). Se queda el proyecto con más horas; los demás salen sin marcar
  // con aviso. Si suman una jornada o menos (5 h + 4.5 h), se pagan ambos.
  const aprobadosPorDia = new Map<string, Grupo[]>()
  for (const g of grupos.values()) {
    const k = `${g.usuarioId}::${g.fecha}`
    if (!aprobadosPorDia.has(k)) aprobadosPorDia.set(k, [])
    aprobadosPorDia.get(k)!.push(g)
  }
  const conDiaAprobado = new Map<string, string>() // usuario::fecha → proyecto principal
  for (const [k, lista] of aprobadosPorDia) {
    lista.sort((a, b) => b.horas - a.horas)
    conDiaAprobado.set(k, lista[0].proyectoCodigo)
    const totalHoras = lista.reduce((s, g) => s + g.horas, 0)
    if (lista.length > 1 && horasDia > 0 && totalHoras > horasDia + 0.01) {
      lista.slice(1).forEach((g) => { g.mismoDiaEn = lista[0].proyectoCodigo })
    }
  }
  const porPersonaDia = new Map<string, Grupo[]>()
  for (const p of provisionales.values()) {
    const k = `${p.usuarioId}::${p.fecha}`
    if (!porPersonaDia.has(k)) porPersonaDia.set(k, [])
    porPersonaDia.get(k)!.push(p)
  }
  for (const [k, lista] of porPersonaDia) {
    lista.sort((a, b) =>
      Number(b.jornadaEstado === 'pendiente') - Number(a.jornadaEstado === 'pendiente') ||
      (b.horasMarcadas ?? 0) - (a.horasMarcadas ?? 0))
    const aprobadoEn = conDiaAprobado.get(k)
    lista.forEach((p, i) => {
      if (aprobadoEn) p.mismoDiaEn = aprobadoEn
      else if (i > 0) p.mismoDiaEn = lista[0].proyectoCodigo
    })
  }

  const aLinea = (g: Grupo): LineaPagoTercero => {
    // Provisional y oficina = día completo (decisión: así se les paga a los terceros).
    const dias = g.diaCompleto ? 1 : horasDia > 0 ? g.horas / horasDia : 0
    const tarifaDiaPEN = g.tarifaDiaRaw
      ? (g.monedaTarifa === 'USD' ? g.tarifaDiaRaw * tipoCambio : g.tarifaDiaRaw)
      : 0
    const { tarifaDiaRaw, diaCompleto, ...resto } = g
    return {
      ...resto,
      dias: Math.round(dias * 100) / 100,
      subtotal: Math.round(dias * tarifaDiaPEN * 100) / 100,
    }
  }

  const lineas = [...grupos.values(), ...provisionales.values(), ...oficina.values()].map(aLinea)
  // Por persona primero: el modal arma un bloque por persona (todos sus días
  // seguidos), con su check para marcarla o desmarcarla entera.
  lineas.sort((a, b) =>
    a.nombre.localeCompare(b.nombre) || a.proyectoCodigo.localeCompare(b.proyectoCodigo) || a.fecha.localeCompare(b.fecha))

  oficinaSinHoras.sort((a, b) => a.nombre.localeCompare(b.nombre) || a.fecha.localeCompare(b.fecha))
  return { lineas, horasPorDia: horasDia, tipoCambio, oficinaSinHoras }
}

export interface TerceroActivo {
  usuarioId: string
  nombre: string
  /** Tarifa/día en PEN (convertida si está en USD); 0 si no tiene. */
  tarifaDiaPEN: number
}

/**
 * Personal tercero: a quién se le puede agregar un día manual
 * (capacitación, examen médico…) que no sale de una jornada de campo.
 */
export async function listarTercerosActivos(): Promise<TerceroActivo[]> {
  const { tipoCambio } = await obtenerParametros()
  const empleados = await prisma.empleado.findMany({
    // Sin filtrar por `activo`: a terceros eventuales se les marca inactivos
    // entre contrataciones y aun así siguen saliendo en jornadas.
    where: { tipoPersonal: 'tercero' },
    select: { userId: true, tarifaDia: true, monedaTarifa: true, user: { select: { name: true } } },
  })
  return empleados
    .map((e) => ({
      usuarioId: e.userId,
      nombre: e.user.name ?? 'Sin nombre',
      tarifaDiaPEN: e.tarifaDia
        ? Math.round((e.monedaTarifa === 'USD' ? e.tarifaDia * tipoCambio : e.tarifaDia) * 100) / 100
        : 0,
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
}