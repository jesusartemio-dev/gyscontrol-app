/**
 * Arma el código de un entregable según el estándar que corresponda al
 * cliente del proyecto, y lleva el correlativo.
 *
 * Nexa impone el suyo y hace falta su PEP, la etapa y el área. Para todos los
 * demás —Qroma incluida, porque su esquema depende de un CAPEX que asigna su
 * ingeniero de proyecto y de un criterio que se redacta por proyecto— se usa
 * el formato propio de GYS, al que le basta el código del proyecto.
 *
 * El código siempre vuelve como SUGERENCIA: quien lo emite lo puede corregir.
 * Es deliberado — si Nexa asigna el correlativo, la app no tiene cómo saberlo
 * y lo que proponga es solo un punto de partida.
 */
import {
  componerCodigoGys,
  componerCodigoNexa,
  detectarEstandarCliente,
  digitoEtapa,
  validarFormatoPepNexa,
} from './estandarDocumental'

export interface ProyectoParaCodigo {
  codigo: string
  codigoPEP: string | null
  etapa: string | null
  areaSeccion: string | null
  cliente: { nombre: string } | null
}

export interface SugerenciaCodigo {
  /** El código propuesto, o null si falta un dato imprescindible. */
  codigo: string | null
  estandar: 'nexa' | 'gys'
  /** Qué impide componerlo, para decírselo al usuario en vez de callar. */
  faltantes: string[]
  /** Avisos que no impiden componerlo pero conviene mirar. */
  avisos: string[]
}

/** Nexa numera con 4 dígitos; el formato propio de GYS, con 3. */
export const anchoCorrelativo = (estandar: 'nexa' | 'gys') => (estandar === 'nexa' ? 4 : 3)

export function estandarDelProyecto(p: ProyectoParaCodigo): 'nexa' | 'gys' {
  return detectarEstandarCliente(p.cliente?.nombre) === 'nexa' ? 'nexa' : 'gys'
}

export function sugerirCodigo(args: {
  proyecto: ProyectoParaCodigo
  tipo: string
  disciplina: string
  correlativo: string
  revision: string
}): SugerenciaCodigo {
  const { proyecto, tipo, disciplina, revision } = args
  const estandar = estandarDelProyecto(proyecto)
  const correlativo = args.correlativo.padStart(anchoCorrelativo(estandar), '0')
  const faltantes: string[] = []
  const avisos: string[] = []

  if (estandar === 'gys') {
    // El formato propio solo necesita el código del proyecto, que todos tienen.
    return {
      codigo: componerCodigoGys({ proyecto: proyecto.codigo, disciplina, tipoDocumento: tipo, correlativo, revision }),
      estandar,
      faltantes,
      avisos,
    }
  }

  // Nexa: sin PEP, etapa y área no hay código que valga.
  const etapaDig = digitoEtapa(proyecto.etapa)
  if (!proyecto.codigoPEP) faltantes.push('el código PEP del proyecto, que asigna Nexa')
  if (!etapaDig) faltantes.push(`la etapa (FEL1 a FEL3 o E&C)${proyecto.etapa ? ` — hoy dice "${proyecto.etapa}"` : ''}`)
  if (!proyecto.areaSeccion) faltantes.push('el área y sección (4 dígitos: 0240, 0250, 0370, 0375)')

  if (proyecto.codigoPEP && !validarFormatoPepNexa(proyecto.codigoPEP)) {
    avisos.push(`El PEP "${proyecto.codigoPEP}" no tiene el formato de Nexa (una letra y nueve dígitos, como I790126035).`)
  }
  if (proyecto.areaSeccion && !/^\d{1,4}$/.test(proyecto.areaSeccion.trim())) {
    avisos.push(`El área "${proyecto.areaSeccion}" no son dígitos; Nexa usa 0240, 0250, 0370 o 0375.`)
  }

  if (faltantes.length) return { codigo: null, estandar, faltantes, avisos }

  return {
    codigo: componerCodigoNexa({
      pep: proyecto.codigoPEP!,
      etapaDigito: etapaDig!,
      area: proyecto.areaSeccion!,
      correlativo,
      revision,
      tipoDocumento: tipo,
      disciplina,
    }),
    estandar,
    faltantes,
    avisos,
  }
}

/**
 * El siguiente correlativo libre para ese tipo y disciplina.
 *
 * Se reinicia en 1 al cambiar de tipo o de disciplina, que es la regla del
 * formato GYS y lo que se observa en los códigos de Nexa ya emitidos
 * (0375ELE0001 y 0240COR0001 conviven, cada uno desde 1).
 */
export function siguienteCorrelativo(
  usados: Array<{ tipo: string; disciplina: string; correlativo: string }>,
  tipo: string,
  disciplina: string,
  estandar: 'nexa' | 'gys',
): string {
  const mayor = usados
    .filter(u => u.tipo === tipo && u.disciplina === disciplina)
    .map(u => Number.parseInt(u.correlativo, 10))
    .filter(n => Number.isFinite(n))
    .reduce((max, n) => Math.max(max, n), 0)
  return String(mayor + 1).padStart(anchoCorrelativo(estandar), '0')
}
