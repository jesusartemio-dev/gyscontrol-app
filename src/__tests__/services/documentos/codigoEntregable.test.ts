import {
  sugerirCodigo,
  siguienteCorrelativo,
  estandarDelProyecto,
  anchoCorrelativo,
  type ProyectoParaCodigo,
} from '@/lib/documentos/codigoEntregable'

/** CJM50, con todo cargado correctamente. */
const CJM50: ProyectoParaCodigo = {
  codigo: 'CJM50',
  codigoPEP: 'I790126035',
  etapa: 'FEL3',
  areaSeccion: '0375',
  cliente: { nombre: 'NEXA RESOURCES CAJAMARQUILLA S.A.' },
}

/** CJM51, con el PEP mal cargado: tiene el código del proyecto. */
const CJM51: ProyectoParaCodigo = {
  codigo: 'CJM51', codigoPEP: 'CJM51', etapa: 'FEL3', areaSeccion: '0240',
  cliente: { nombre: 'NEXA RESOURCES CAJAMARQUILLA S.A.' },
}

const QRM15: ProyectoParaCodigo = {
  codigo: 'QRM15', codigoPEP: null, etapa: null, areaSeccion: null,
  cliente: { nombre: 'QROMA S.A.' },
}

const CJM48: ProyectoParaCodigo = {
  codigo: 'CJM48', codigoPEP: null, etapa: null, areaSeccion: null,
  cliente: { nombre: 'NEXA RESOURCES CAJAMARQUILLA S.A.' },
}

describe('estandarDelProyecto', () => {
  it('Nexa usa el suyo; todo lo demás, incluida Qroma, usa el de GYS', () => {
    expect(estandarDelProyecto(CJM50)).toBe('nexa')
    expect(estandarDelProyecto(QRM15)).toBe('gys')
    expect(estandarDelProyecto({ ...QRM15, cliente: { nombre: 'MINERA YANACOCHA' } })).toBe('gys')
    expect(estandarDelProyecto({ ...QRM15, cliente: null })).toBe('gys')
  })
})

describe('sugerirCodigo', () => {
  it('reproduce el plano real de CJM50: DW-I790126035-3GYS-0375ELE0001-RB', () => {
    const r = sugerirCodigo({ proyecto: CJM50, tipo: 'DW', disciplina: 'ELE', correlativo: '1', revision: 'B' })
    expect(r.codigo).toBe('DW-I790126035-3GYS-0375ELE0001-RB')
    expect(r.estandar).toBe('nexa')
    expect(r.faltantes).toEqual([])
    expect(r.avisos).toEqual([])
  })

  it('para un cliente que no es Nexa arma el código propio de GYS', () => {
    const r = sugerirCodigo({ proyecto: QRM15, tipo: 'FC', disciplina: 'AUT', correlativo: '1', revision: 'B' })
    expect(r.codigo).toBe('GYS-QRM15-AUT-FC-001-RB')
    expect(r.estandar).toBe('gys')
    // No necesita PEP ni etapa ni área: por eso sirve para todos.
    expect(r.faltantes).toEqual([])
  })

  it('en Nexa, sin los datos del proyecto no inventa un código: dice qué falta', () => {
    const r = sugerirCodigo({ proyecto: CJM48, tipo: 'DW', disciplina: 'ELE', correlativo: '1', revision: 'A' })
    expect(r.codigo).toBeNull()
    expect(r.faltantes).toHaveLength(3)
    expect(r.faltantes.join(' ')).toContain('PEP')
    expect(r.faltantes.join(' ')).toContain('etapa')
    expect(r.faltantes.join(' ')).toContain('área')
  })

  it('avisa cuando el PEP no tiene el formato de Nexa, pero igual compone', () => {
    const r = sugerirCodigo({ proyecto: CJM51, tipo: 'OR', disciplina: 'COR', correlativo: '1', revision: '0' })
    // Es el código que CJM51 tiene emitido hoy, con el PEP equivocado.
    expect(r.codigo).toBe('OR-CJM51-3GYS-0240COR0001-R0')
    expect(r.avisos.join(' ')).toContain('no tiene el formato de Nexa')
  })

  it('avisa cuando el área no son dígitos', () => {
    const r = sugerirCodigo({
      proyecto: { ...CJM50, areaSeccion: 'Monoestireno' },
      tipo: 'DW', disciplina: 'ELE', correlativo: '1', revision: 'A',
    })
    expect(r.avisos.join(' ')).toContain('no son dígitos')
  })
})

describe('siguienteCorrelativo', () => {
  const usados = [
    { tipo: 'DW', disciplina: 'ELE', correlativo: '0001' },
    { tipo: 'DW', disciplina: 'ELE', correlativo: '0002' },
    { tipo: 'DW', disciplina: 'CIV', correlativo: '0001' },
    { tipo: 'LD', disciplina: 'ELE', correlativo: '0001' },
  ]

  it('sigue la cuenta dentro del mismo tipo y disciplina', () => {
    expect(siguienteCorrelativo(usados, 'DW', 'ELE', 'nexa')).toBe('0003')
  })

  it('se reinicia al cambiar de disciplina o de tipo', () => {
    expect(siguienteCorrelativo(usados, 'DW', 'INS', 'nexa')).toBe('0001')
    expect(siguienteCorrelativo(usados, 'MC', 'ELE', 'nexa')).toBe('0001')
  })

  it('usa 3 dígitos en el formato GYS y 4 en el de Nexa', () => {
    expect(anchoCorrelativo('gys')).toBe(3)
    expect(anchoCorrelativo('nexa')).toBe(4)
    expect(siguienteCorrelativo([], 'DW', 'ELE', 'gys')).toBe('001')
  })

  it('no se descuadra con correlativos no numéricos', () => {
    expect(siguienteCorrelativo([{ tipo: 'DW', disciplina: 'ELE', correlativo: 'XXXX' }], 'DW', 'ELE', 'nexa')).toBe('0001')
  })
})
