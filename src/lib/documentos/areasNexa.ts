/**
 * El catálogo de áreas y secciones de Nexa Cajamarquilla.
 *
 * Son los 4 dígitos del campo `[ÁREA+SECCIÓN]` del código documental:
 * `DW-I790126035-3GYS-`**`0375`**`ELE0001-RB`. Los dos primeros agrupan la
 * planta (03 = electrólisis) y los dos últimos la sección dentro de ella
 * (75 = casa de celdas 3), que es el «SECC. 75» que aparece en el nombre de
 * los proyectos.
 *
 * Lo entregó el usuario (nov-2026) tomado del catálogo de Nexa. Reemplaza a
 * la lista de cuatro códigos del Excel de codificaciones, que solo recogía
 * las áreas que GYS había usado hasta entonces.
 */

export interface AreaNexa {
  /** Los 4 dígitos que van en el código. */
  codigo: string
  /** La planta: GENERAL, TOSTACIÓN, HIDROMETALURGIA, ELECTRÓLISIS… */
  area: string
  /** La sección dentro de esa planta. */
  seccion: string
}

export const AREAS_NEXA: AreaNexa[] = [
  { codigo: '0000', area: 'GENERAL', seccion: 'Área general' },
  { codigo: '0020', area: 'GENERAL', seccion: 'Áreas de influencia' },

  { codigo: '0100', area: 'TOSTACIÓN', seccion: 'General' },
  { codigo: '0110', area: 'TOSTACIÓN', seccion: 'Almacenamiento de concentrados' },
  { codigo: '0120', area: 'TOSTACIÓN', seccion: 'Tostación planta 1' },
  { codigo: '0125', area: 'TOSTACIÓN', seccion: 'Tostación planta 2' },
  { codigo: '0130', area: 'TOSTACIÓN', seccion: 'Ácido sulfúrico planta 1' },
  { codigo: '0132', area: 'TOSTACIÓN', seccion: 'Almacenamiento y distribución de ácido sulfúrico' },
  { codigo: '0134', area: 'TOSTACIÓN', seccion: 'Tratamiento de efluentes (pozas de efluentes y poza de lodos neutros)' },
  { codigo: '0135', area: 'TOSTACIÓN', seccion: 'Ácido sulfúrico planta 2' },

  { codigo: '0200', area: 'HIDROMETALURGIA', seccion: 'General' },
  { codigo: '0234', area: 'HIDROMETALURGIA', seccion: 'Tratamiento de efluentes (pozas de efluentes y poza de lodos neutros)' },
  { codigo: '0240', area: 'HIDROMETALURGIA', seccion: 'Lixiviación (pozas de residuos)' },
  { codigo: '0241', area: 'HIDROMETALURGIA', seccion: 'Flotación Pb / Ag' },
  { codigo: '0242', area: 'HIDROMETALURGIA', seccion: 'Concentrado de indio' },
  { codigo: '0243', area: 'HIDROMETALURGIA', seccion: 'Refinado de indio' },
  { codigo: '0250', area: 'HIDROMETALURGIA', seccion: 'Purificación' },
  { codigo: '0251', area: 'HIDROMETALURGIA', seccion: 'Recuperación de cobre' },
  { codigo: '0260', area: 'HIDROMETALURGIA', seccion: 'Planta de cadmio' },

  { codigo: '0300', area: 'ELECTRÓLISIS', seccion: 'General' },
  { codigo: '0355', area: 'ELECTRÓLISIS', seccion: 'Enfriamiento de solución pura' },
  { codigo: '0370', area: 'ELECTRÓLISIS', seccion: 'Casa de celdas' },
  { codigo: '0371', area: 'ELECTRÓLISIS', seccion: 'Fabricación de ánodos' },
  { codigo: '0373', area: 'ELECTRÓLISIS', seccion: 'Casa de celdas 2 (160K)' },
  { codigo: '0375', area: 'ELECTRÓLISIS', seccion: 'Casa de celdas 3 (320K)' },
  { codigo: '0381', area: 'ELECTRÓLISIS', seccion: 'Fundición y moldeo' },
  { codigo: '0382', area: 'ELECTRÓLISIS', seccion: 'Planta de tratamiento de dross' },
  { codigo: '0383', area: 'ELECTRÓLISIS', seccion: 'Polvo de zinc' },

  { codigo: '0400', area: 'UTILIDADES', seccion: 'General' },
  { codigo: '0491', area: 'UTILIDADES', seccion: 'Energía de la planta' },
  { codigo: '0492', area: 'UTILIDADES', seccion: 'Agua, vapor y combustibles' },
  { codigo: '0493', area: 'UTILIDADES', seccion: 'Agua de enfriamiento' },
  { codigo: '0494', area: 'UTILIDADES', seccion: 'Aire comprimido' },
  { codigo: '0499', area: 'UTILIDADES', seccion: 'Oxígeno' },

  { codigo: '0500', area: 'LABORATORIO CENTRAL', seccion: 'General' },
  { codigo: '0501', area: 'LABORATORIO CENTRAL', seccion: 'Laboratorio químico - T001' },
  { codigo: '0502', area: 'LABORATORIO CENTRAL', seccion: 'Laboratorio muestras y concentrados' },
  { codigo: '0503', area: 'LABORATORIO CENTRAL', seccion: 'Laboratorio hidrometalúrgico' },

  { codigo: '0600', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'General' },
  { codigo: '0601', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Informática (TI)' },
  { codigo: '0602', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Servicios generales' },
  { codigo: '0603', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Seguridad' },
  { codigo: '0604', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Servicio médico' },
  { codigo: '0605', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Medio ambiente' },
  { codigo: '0697', area: 'ADMINISTRACIÓN Y APOYO', seccion: 'Edificios administrativos y sociales' },

  { codigo: '0700', area: 'UNIDADES MÓVILES', seccion: 'General' },
  { codigo: '0798', area: 'UNIDADES MÓVILES', seccion: 'Balanza y equipos móviles' },

  { codigo: '0800', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'General' },
  { codigo: '0802', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Confiabilidad' },
  { codigo: '0803', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Taller metrología' },
  { codigo: '0804', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Taller predictivo' },
  { codigo: '0805', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Oficina gerencia de mantenimiento y PPC' },
  { codigo: '0806', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Taller automatización' },
  { codigo: '0807', area: 'INGENIERÍA DE MANTENIMIENTO', seccion: 'Archivo técnico' },

  { codigo: '0900', area: 'ALMACÉN CENTRAL', seccion: 'General' },
  { codigo: '0903', area: 'ALMACÉN CENTRAL', seccion: 'Ubicaciones técnicas dados de baja' },

  { codigo: '1000', area: 'PLANTAS EXTERNAS', seccion: 'General' },
  { codigo: '1001', area: 'PLANTAS EXTERNAS', seccion: 'Planta piloto' },
]

/** Las plantas en el orden del catálogo, para agrupar el selector. */
export const PLANTAS_NEXA: string[] = [...new Set(AREAS_NEXA.map(a => a.area))]

const PORCODIGO = new Map(AREAS_NEXA.map(a => [a.codigo, a]))

/** El área del catálogo, o null si ese código no está en él. */
export function areaNexaPorCodigo(codigo: string | null | undefined): AreaNexa | null {
  return PORCODIGO.get(normalizarAreaNexa(codigo ?? '')) ?? null
}

/** `ELECTRÓLISIS · Casa de celdas 3 (320K)`, para mostrar junto al número. */
export function describirAreaNexa(codigo: string | null | undefined): string | null {
  const a = areaNexaPorCodigo(codigo)
  return a ? `${a.area} · ${a.seccion}` : null
}

/** El área siempre va a 4 dígitos en el código: `50` guardado a mano es `0050`. */
export function normalizarAreaNexa(area: string): string {
  const limpio = (area ?? '').trim()
  if (!limpio || !/^\d{1,4}$/.test(limpio)) return limpio
  return limpio.padStart(4, '0')
}
