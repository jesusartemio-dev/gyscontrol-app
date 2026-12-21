// src/lib/utils/honorarios.ts
// Textos de la liquidación de terceros: el concepto que la persona copia en su
// Recibo por Honorarios y el detalle de cada día. Vive acá —y no en el
// servicio— porque lo usan los dos lados: el modal (cliente) para mostrar lo
// que se va a crear, y la ruta que crea la hoja (servidor) para el texto final
// cuando no se editó a mano. Si los dos no generan lo mismo, la persona
// confirma una cosa y se guarda otra.

/** Lo mínimo que necesita un día para armar sus textos. */
export interface DiaHonorarios {
  fecha: string // YYYY-MM-DD
  proyectoCodigo: string
  actividades?: string[]
  provisional?: boolean
  tipoDia?: 'campo' | 'oficina'
  /** Horas pasadas de 10.5 en planta ese día — van dichas en el detalle. */
  horasExtra?: number
}

export function formatFechaCompacta(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })
}

/**
 * Deja el nombre de una tarea en la actividad en limpio. Los nombres de
 * cronograma traen delante el equipo o tramo ("Bomba - ", "T1-D2112 - ") y
 * detrás el tag del instrumento ("(Nivel) LT-005"): eso le dice al supervisor
 * dónde fue, pero en un Recibo por Honorarios sobra.
 */
export function limpiarActividad(nombre: string): string {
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
export function resumirActividades(nombres: string[], max = 4): { lista: string[]; hayMas: boolean } {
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
export function enumerar(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`
}

/**
 * El texto que la persona copia en su Recibo por Honorarios: UNO por persona,
 * para todo el periodo. Describe EL TRABAJO, no la liquidación — sale de las
 * tareas de sus jornadas y termina enumerando los proyectos.
 */
export function conceptoHonorarios(dias: DiaHonorarios[]): string {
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

/**
 * El detalle de UN día, que es lo que se lee en el requerimiento y en el texto
 * de WhatsApp: `• 16 dic. 2026 — CJM50 — canalización de bandejas — S/ 232.11`.
 * El proyecto va acá, en el día, y no agrupando líneas: así se comprueba día
 * por día contra el parte de campo.
 */
export function detalleDiaHonorarios(dia: DiaHonorarios): string {
  const { lista } = resumirActividades(dia.actividades ?? [], 2)
  const partes = [dia.proyectoCodigo]
  if (lista.length) partes.push(lista.join(', '))
  if (dia.horasExtra) partes.push(`+${dia.horasExtra} h extra`)
  if (dia.provisional) partes.push('PROVISIONAL (jornada sin aprobar)')
  if (dia.tipoDia === 'oficina') partes.push('OFICINA (por marcación)')
  return partes.join(' — ')
}
