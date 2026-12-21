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
  /** Monto sugerido en PEN: el día completo más sus horas extra. */
  subtotal: number
  /**
   * Horas pasadas de UMBRAL_PLANTA en planta ese día (del marcaje: ingreso a
   * salida, almuerzo incluido). Se pagan a tarifaDia / horasPorDia la hora.
   */
  horasExtra: number
  /** Lo que suman esas horas extra en PEN — ya está dentro de `subtotal`. */
  montoExtra: number
  /**
   * El marcaje da más de MARCAJE_LARGO horas en planta. Se paga igual (una
   * parada de planta puede ser así de larga), pero hay que mirarlo: también
   * sale así cuando una salida quedó colgada del turno anterior.
   */
  marcajeLargo: boolean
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
   * pendiente): las horas de tarea todavía no están revisadas, el día se paga
   * igual por el marcaje. Al aprobarse, esas horas salen ya liquidadas (ver
   * PagoTerceroDia).
   */
  provisional: boolean
  /** Solo provisionales: estado de la jornada y su supervisor, para el aviso. */
  jornadaEstado: string | null
  supervisorNombre: string | null
  /**
   * La persona YA cobra ese mismo día en otro proyecto → esto sería pagar dos
   * veces la misma fecha. Se paga por día, así que el día entero se carga a un
   * solo proyecto (el de más horas) y el resto sale sin marcar, con aviso.
   * Valor = código del proyecto que sí se paga.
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

/**
 * Horas en planta que cubre la tarifa del día: 9.5 h de trabajo más 1 h de
 * almuerzo. De ahí para arriba son horas extra.
 */
export const UMBRAL_PLANTA = 10.5

/** De acá para arriba el marcaje se paga pero se avisa para revisarlo. */
export const MARCAJE_LARGO = 16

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

/**
 * Días ya pagados, clave `usuarioId::fecha` — incluye los pagados
 * provisionalmente. La clave NO lleva proyecto a propósito: un día se le paga
 * una vez a la persona, y si ya se le pagó cargado a un proyecto, el mismo día
 * no puede volver a salir cargado a otro.
 */
export async function diasTercerosPagados(fechaDesde: Date, fechaHasta: Date): Promise<Set<string>> {
  const pagados = await prisma.pagoTerceroDia.findMany({
    where: {
      fecha: { gte: new Date(fechaDesde.toISOString().slice(0, 10)), lte: new Date(fechaHasta.toISOString().slice(0, 10)) },
    },
    select: { usuarioId: true, fecha: true },
  })
  return new Set(pagados.map((p) => `${p.usuarioId}::${p.fecha.toISOString().slice(0, 10)}`))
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
                  // `jornadaAsistencia` es la sesión de la que esta jornada es
                  // la PRINCIPAL; `asistencia` es la sesión del día a la que
                  // pertenece aunque no sea la principal (dos cuadrillas abren
                  // jornada el mismo día en la misma sede). Sin el segundo, la
                  // segunda jornada no encuentra ningún marcaje y el día sale
                  // como `sin_sesion`.
                  jornadaAsistencia: {
                    select: { id: true, asistencias: { select: { userId: true, tipo: true, fechaHora: true } } },
                  },
                  asistencia: {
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

  // `dias`, `subtotal` y las extra se calculan al final, en aLinea().
  type Grupo = Omit<LineaPagoTercero, 'dias' | 'subtotal' | 'horasExtra' | 'montoExtra' | 'marcajeLargo'> & {
    tarifaDiaRaw: number | null
  }
  // Clave = persona + proyecto + DÍA (no todo el periodo junto).
  const grupos = new Map<string, Grupo>()

  for (const r of registros) {
    const fechaKey = r.fechaTrabajo.toISOString().slice(0, 10)
    const key = `${r.usuarioId}::${r.proyectoId}::${fechaKey}`
    // Ese día ya se le pagó, da igual en qué proyecto: no se paga de nuevo.
    if (pagados.has(`${r.usuarioId}::${fechaKey}`)) continue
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
      : r.origenCampoMiembro?.registroCampoTarea?.registroCampo?.jornadaAsistencia ??
        r.origenCampoMiembro?.registroCampoTarea?.registroCampo?.asistencia ??
        null
    grupos.set(key, {
      tipoDia: esOficina ? 'oficina' : 'campo',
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
        // Ver la nota de arriba: la jornada que no es la principal de su sesión
        // igual tiene que encontrar los marcajes de ese día.
        asistencia: { select: { asistencias: { select: { userId: true, tipo: true, fechaHora: true } } } },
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
        // Ya pagado ese día (en cualquier proyecto), o ese día ya tiene horas
        // aprobadas en esta misma jornada: no duplicar.
        if (pagados.has(`${m.usuarioId}::${fechaKey}`) || grupos.has(key)) continue
        const existente = provisionales.get(key)
        if (existente) {
          existente.horas += m.horas // misma persona en varias tareas de la jornada
          if (actividad && !existente.actividades.includes(actividad)) existente.actividades.push(actividad)
          continue
        }
        const tarifaDia = m.usuario.empleado?.tarifaDia ?? null
        provisionales.set(key, {
          tipoDia: 'campo',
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
          ...cruzarAsistencia(j.jornadaAsistencia ?? j.asistencia, m.usuarioId),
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
    const ocupado = new Set(pagados)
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

  // UN DÍA SE PAGA UNA VEZ, EN UN SOLO PROYECTO.
  // Al tercero se le paga por día, no por hora: si ese día tocó dos o tres
  // proyectos, el día entero se carga al proyecto donde puso más horas y los
  // demás salen sin marcar con el aviso (`mismoDiaEn`). Antes los días
  // aprobados se repartían en fracciones (9.5 h en uno + 1 h en otro = 1.1
  // días) y eso pagaba más de un día por un día, además de que ninguna línea
  // reflejaba lo que la persona cobró. Entre varias, absorbe la de horas
  // aprobadas (ya revisadas) y, si no hay, la jornada cerrada con más horas.
  const porPersonaDia = new Map<string, Grupo[]>()
  for (const g of [...grupos.values(), ...provisionales.values()]) {
    const k = `${g.usuarioId}::${g.fecha}`
    if (!porPersonaDia.has(k)) porPersonaDia.set(k, [])
    porPersonaDia.get(k)!.push(g)
  }
  for (const lista of porPersonaDia.values()) {
    lista.sort((a, b) =>
      Number(a.provisional) - Number(b.provisional) ||
      Number(b.jornadaEstado === 'pendiente') - Number(a.jornadaEstado === 'pendiente') ||
      b.horas - a.horas ||
      (b.horasMarcadas ?? 0) - (a.horasMarcadas ?? 0))
    // El que absorbe se queda con las horas en planta más altas del día: el
    // marcaje es de la persona, no del proyecto, y la extra se calcula una vez.
    const plantaDelDia = Math.max(...lista.map((g) => g.horasMarcadas ?? 0))
    lista[0].horasMarcadas = plantaDelDia || lista[0].horasMarcadas
    lista.slice(1).forEach((g) => { g.mismoDiaEn = lista[0].proyectoCodigo })
  }

  const aLinea = (g: Grupo): LineaPagoTercero => {
    const tarifaDiaPEN = g.tarifaDiaRaw
      ? (g.monedaTarifa === 'USD' ? g.tarifaDiaRaw * tipoCambio : g.tarifaDiaRaw)
      : 0
    // Día trabajado = tarifa del día, completa. Pasadas las UMBRAL_PLANTA horas
    // en planta (almuerzo incluido), cada hora de más va a tarifaDia / horasDia.
    const planta = g.horasMarcadas ?? 0
    const horasExtra = planta > UMBRAL_PLANTA ? Math.round((planta - UMBRAL_PLANTA) * 100) / 100 : 0
    const costoHora = horasDia > 0 ? tarifaDiaPEN / horasDia : 0
    const montoExtra = Math.round(horasExtra * costoHora * 100) / 100
    const { tarifaDiaRaw, ...resto } = g
    return {
      ...resto,
      dias: 1,
      horasExtra,
      montoExtra,
      marcajeLargo: planta > MARCAJE_LARGO,
      subtotal: Math.round((tarifaDiaPEN + montoExtra) * 100) / 100,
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