/**
 * El caso de referencia es la fila real del Excel que seguridad le envía a
 * Nexa, hoja `Julio.2026`:
 *
 *   1 | S/115.00 | PEN | 74899720 | CRUZ CHAVARRIA MIGUEL ANGEL |
 *   SUPERVISOR DE PROYECTO | ZAPATO DIELECTRICO FAG T 41 | EPP |
 *   CALZADO DE SEGURIDAD | PURIFICACIÓN | G Y S CONTROL INDUSTRIAL
 */
import {
  areaParaReporte, armarFilasConsumoEpp, clavePuesto, COLUMNAS_NEXA,
  EMPRESA_GYS, filaComoArreglo, nombreEppEntregado, SUBTIPO_NEXA,
} from '@/lib/epp/reporteConsumoEpp'
import type { ItemEntregado } from '@/lib/epp/reporteConsumoEpp'

const MIGUEL: ItemEntregado = {
  cantidad: 1,
  costoUnitario: 115,
  costoMoneda: 'PEN',
  talla: '41',
  fechaEntrega: new Date('2026-07-15T12:00:00Z'),
  catalogoEpp: {
    codigo: 'ZAPATO DIELECTRICO', descripcion: 'Protección de pies',
    marca: 'FAG', subcategoria: 'pies',
  },
  entrega: {
    numero: 'EPP-260715-001',
    empleado: {
      documentoIdentidad: '74899720',
      apellidos: 'CRUZ CHAVARRIA',
      nombres: 'MIGUEL ANGEL',
      user: { id: 'u-miguel', name: 'MIGUEL CRUZ' },
      cargo: { nombre: 'INGENIERO DE GESTION DE PROYECTOS Y PRESUPUESTOS' },
    },
    proyecto: { id: 'p-cjm51', codigo: 'CJM51', areaSeccion: '0250' },
    centroCosto: null,
  },
}

const PUESTOS = new Map([[clavePuesto('p-cjm51', 'u-miguel'), 'SUPERVISOR DE PROYECTO']])

describe('la fila que espera Nexa', () => {
  it('reproduce la fila de ejemplo, columna por columna', () => {
    const [f] = armarFilasConsumoEpp([MIGUEL], PUESTOS)
    expect(filaComoArreglo(f)).toEqual([
      1, 115, 'PEN', '74899720', 'CRUZ CHAVARRIA MIGUEL ANGEL',
      'SUPERVISOR DE PROYECTO', 'ZAPATO DIELECTRICO FAG T 41', 'EPP',
      'CALZADO DE SEGURIDAD', 'PURIFICACIÓN', 'G Y S CONTROL INDUSTRIAL',
    ])
  })

  it('las once columnas van en el orden del formato', () => {
    expect(COLUMNAS_NEXA).toHaveLength(11)
    expect(filaComoArreglo(armarFilasConsumoEpp([MIGUEL], PUESTOS)[0])).toHaveLength(11)
  })

  it('el importe es cantidad por costo unitario', () => {
    const tres = { ...MIGUEL, cantidad: 3 }
    expect(armarFilasConsumoEpp([tres], PUESTOS)[0].importeML).toBe(345)
  })

  it('con dos decimales, sin arrastrar el error del float', () => {
    // 7.3529 es un costo real de producción (TYVEK-ALPHATEC, GYS-PED-057).
    const raro: ItemEntregado = { ...MIGUEL, costoUnitario: 7.3529, cantidad: 3 }
    expect(armarFilasConsumoEpp([raro], PUESTOS)[0].importeML).toBe(22.06)
  })
})

describe('el nombre: apellidos y nombres, no la forma corta', () => {
  it('usa el nombre legal cuando está cargado', () => {
    expect(armarFilasConsumoEpp([MIGUEL], PUESTOS)[0].nombreTrabajador)
      .toBe('CRUZ CHAVARRIA MIGUEL ANGEL')
  })

  it('cae a la forma corta si RRHH todavía no lo completó, y lo avisa', () => {
    const sinLegal: ItemEntregado = {
      ...MIGUEL,
      entrega: { ...MIGUEL.entrega, empleado: { ...MIGUEL.entrega.empleado, apellidos: null, nombres: null } },
    }
    const [f] = armarFilasConsumoEpp([sinLegal], PUESTOS)
    expect(f.nombreTrabajador).toBe('MIGUEL CRUZ')
    expect(f._faltantes).toContain('apellidos y nombres')
  })
})

describe('el puesto: el del organigrama, no el cargo de RRHH', () => {
  it('toma el puesto que ve el cliente', () => {
    expect(armarFilasConsumoEpp([MIGUEL], PUESTOS)[0].puestoTrabajo).toBe('SUPERVISOR DE PROYECTO')
  })

  it('si la persona no está en el organigrama de ese proyecto, usa el cargo', () => {
    const [f] = armarFilasConsumoEpp([MIGUEL], new Map())
    expect(f.puestoTrabajo).toBe('INGENIERO DE GESTION DE PROYECTOS Y PRESUPUESTOS')
  })

  it('sin proyecto imputado busca el puesto de la persona en cualquier organigrama', () => {
    const sinProyecto: ItemEntregado = {
      ...MIGUEL,
      entrega: { ...MIGUEL.entrega, proyecto: null, centroCosto: { nombre: 'GYS.SEG' } },
    }
    const puestos = new Map([[clavePuesto(null, 'u-miguel'), 'SUPERVISOR DE PROYECTO']])
    expect(armarFilasConsumoEpp([sinProyecto], puestos)[0].puestoTrabajo).toBe('SUPERVISOR DE PROYECTO')
  })
})

describe('el área Nexa', () => {
  it('traduce el código a la sección, que es lo que lleva la columna', () => {
    // 0250 es HIDROMETALURGIA / Purificación, y Nexa escribe «PURIFICACIÓN».
    expect(areaParaReporte('0250')).toBe('PURIFICACIÓN')
    expect(areaParaReporte('250')).toBe('PURIFICACIÓN')
    expect(areaParaReporte('0260')).toBe('PLANTA DE CADMIO')
  })

  it('cuando la sección es «General» usa el nombre de la planta', () => {
    expect(areaParaReporte('0200')).toBe('HIDROMETALURGIA')
    expect(areaParaReporte('0300')).toBe('ELECTRÓLISIS')
  })

  it('el texto libre pasa en mayúsculas', () => {
    // Es lo único cargado hoy, en QRM18.
    expect(areaParaReporte('Monoestireno')).toBe('MONOESTIRENO')
  })

  it('vacío queda vacío y se avisa como faltante', () => {
    expect(areaParaReporte(null)).toBe('')
    const sinArea: ItemEntregado = {
      ...MIGUEL,
      entrega: { ...MIGUEL.entrega, proyecto: { id: 'p', codigo: 'QRM16', areaSeccion: null } },
    }
    expect(armarFilasConsumoEpp([sinArea], PUESTOS)[0]._faltantes).toContain('área Nexa')
  })
})

describe('el EPP entregado', () => {
  it('junta producto, marca y talla', () => {
    expect(nombreEppEntregado({ codigo: 'ZAPATO DIELECTRICO', marca: 'FAG' }, '41'))
      .toBe('ZAPATO DIELECTRICO FAG T 41')
  })

  it('sin marca ni talla no deja espacios de sobra', () => {
    expect(nombreEppEntregado({ codigo: 'BARBIQUEJO', marca: null }, null)).toBe('BARBIQUEJO')
  })
})

describe('el personal de contrata entra igual que el de planilla', () => {
  it('la empresa es GYS también para un tercero', () => {
    // Para Nexa son trabajadores nuestros: es la regla que fijó el usuario.
    const tercero: ItemEntregado = {
      ...MIGUEL,
      entrega: {
        ...MIGUEL.entrega,
        empleado: {
          documentoIdentidad: null, apellidos: null, nombres: null,
          user: { id: 'u-pretel', name: 'ALEJANDRO PRETEL' },
          cargo: { nombre: 'TÉCNICO JUNIOR B DE CONSTRUCCIÓN' },
        },
      },
    }
    const [f] = armarFilasConsumoEpp([tercero], PUESTOS)
    expect(f.empresa).toBe(EMPRESA_GYS)
    expect(f.nombreTrabajador).toBe('ALEJANDRO PRETEL')
    expect(f._faltantes).toEqual(expect.arrayContaining(['DNI', 'apellidos y nombres']))
  })
})

describe('avisa lo que falta antes de enviar', () => {
  it('una fila completa no tiene faltantes', () => {
    expect(armarFilasConsumoEpp([MIGUEL], PUESTOS)[0]._faltantes).toEqual([])
  })

  it('sin costo no inventa el importe', () => {
    const sinCosto: ItemEntregado = { ...MIGUEL, costoUnitario: null }
    const [f] = armarFilasConsumoEpp([sinCosto], PUESTOS)
    expect(f.importeML).toBeNull()
    expect(f._faltantes).toContain('costo')
  })

  it('un costo en 0 es «sin precio cargado», no un importe de cero', () => {
    // Pasa en 305 ítems de pedido: el precio quedó en 0 y no en null. Si saliera
    // «0» en la columna parecería un dato, y el reporte iría con importes falsos.
    const enCero: ItemEntregado = { ...MIGUEL, costoUnitario: 0 }
    const [f] = armarFilasConsumoEpp([enCero], PUESTOS)
    expect(f.importeML).toBeNull()
    expect(f._faltantes).toContain('costo')
  })
})

describe('el sub tipo', () => {
  it('cubre las diez subcategorías del catálogo', () => {
    const esperadas = ['cabeza', 'manos', 'ojos', 'auditiva', 'respiratoria', 'pies', 'caida', 'ropa', 'visibilidad', 'otro']
    expect(Object.keys(SUBTIPO_NEXA).sort()).toEqual([...esperadas].sort())
  })

  it('una subcategoría desconocida cae en OTROS en vez de salir vacía', () => {
    const raro: ItemEntregado = { ...MIGUEL, catalogoEpp: { ...MIGUEL.catalogoEpp, subcategoria: 'inventada' } }
    expect(armarFilasConsumoEpp([raro], PUESTOS)[0].subTipoEpp).toBe('OTROS EPP')
  })

  it('lo que escribió seguridad manda sobre la subcategoría', () => {
    // El caso que motiva el campo: los dos son `respiratoria` en el catálogo y
    // para Nexa son sub tipos distintos.
    const cartucho: ItemEntregado = {
      ...MIGUEL,
      catalogoEpp: { codigo: 'CARTUCHO GMC-P100', descripcion: '', marca: 'MSA', subcategoria: 'respiratoria', subtipoNexa: 'CARTUCHO' },
    }
    const respirador: ItemEntregado = {
      ...MIGUEL,
      catalogoEpp: { codigo: 'RESPIRADOR MEDIA CARA', descripcion: '', marca: 'MSA', subcategoria: 'respiratoria', subtipoNexa: null },
    }
    expect(armarFilasConsumoEpp([cartucho], PUESTOS)[0].subTipoEpp).toBe('CARTUCHO')
    expect(armarFilasConsumoEpp([respirador], PUESTOS)[0].subTipoEpp).toBe('PROTECCIÓN RESPIRATORIA')
  })

  it('un campo en blanco no deja la columna vacía', () => {
    const vacio: ItemEntregado = { ...MIGUEL, catalogoEpp: { ...MIGUEL.catalogoEpp, subtipoNexa: '   ' } }
    expect(armarFilasConsumoEpp([vacio], PUESTOS)[0].subTipoEpp).toBe('CALZADO DE SEGURIDAD')
  })
})
