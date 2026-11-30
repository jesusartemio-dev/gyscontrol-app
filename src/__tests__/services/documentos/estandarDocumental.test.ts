/**
 * Los casos salen de la hoja "Ejemplos" de docs/Codificaciones_GYS_Nexa_Qroma.xlsx
 * y de códigos emitidos de verdad, para que el generador no se aleje del
 * estándar sin que nadie lo note.
 */
import {
  componerCodigoGys,
  grupoDe,
  siguienteRevision,
  tipoPorSigla,
  DISCIPLINAS,
  TIPOS_DOCUMENTO,
  esDisciplinaValida,
  ENTREGABLES_SUGERIDOS,
  normalizarPepNexa,
  validarFormatoPepNexa,
  estadoDeRevision,
} from '@/lib/documentos/estandarDocumental'

describe('componerCodigoGys', () => {
  it('reproduce los ejemplos del Excel', () => {
    const caso = (disciplina: string, tipoDocumento: string, revision: string) =>
      componerCodigoGys({ proyecto: 'QRM13', disciplina, tipoDocumento, correlativo: '001', revision })

    expect(caso('AUT', 'FC', 'B')).toBe('GYS-QRM13-AUT-FC-001-RB')
    expect(caso('ELE', 'DW', 'B')).toBe('GYS-QRM13-ELE-DW-001-RB')
    expect(caso('INS', 'LI', 'B')).toBe('GYS-QRM13-INS-LI-001-RB')
    expect(caso('MEC', 'LE', 'B')).toBe('GYS-QRM13-MEC-LE-001-RB')
    expect(caso('COR', 'CR', 'B')).toBe('GYS-QRM13-COR-CR-001-RB')
    expect(caso('COR', 'AR', '0')).toBe('GYS-QRM13-COR-AR-001-R0')
  })

  it('rellena el correlativo a 3 dígitos', () => {
    const codigo = componerCodigoGys({
      proyecto: 'CJM52', disciplina: 'ELE', tipoDocumento: 'DW', correlativo: '7', revision: 'A',
    })
    expect(codigo).toBe('GYS-CJM52-ELE-DW-007-RA')
  })
})

describe('grupoDe', () => {
  it('un plano es plano sin importar la disciplina', () => {
    expect(grupoDe('DW', 'ELE')).toBe('planos')
    expect(grupoDe('DW', 'CIV')).toBe('planos')
  })
  it('la disciplina SEG manda sobre el resto', () => {
    // El IPERC real de CJM51 es MT-I790125081-3GYS-0240SEG####
    expect(grupoDe('MT', 'SEG')).toBe('seguridad')
    expect(grupoDe('PD', 'SEG')).toBe('seguridad')
  })
  it('COR y GRL son gestión', () => {
    expect(grupoDe('OR', 'COR')).toBe('gestion')
    expect(grupoDe('CK', 'GRL')).toBe('gestion')
  })
  it('el resto es ingeniería', () => {
    expect(grupoDe('LI', 'INS')).toBe('ingenieria')
    expect(grupoDe('ET', 'ELE')).toBe('ingenieria')
  })
})

describe('siguienteRevision', () => {
  it('arranca en A cuando no hay nada', () => {
    expect(siguienteRevision(null)).toBe('A')
    expect(siguienteRevision('')).toBe('A')
  })
  it('A interna → B primera emisión al cliente', () => {
    // Hoja Correcciones, punto 6: varias primeras emisiones salieron RA.
    expect(siguienteRevision('A')).toBe('B')
    expect(siguienteRevision('B')).toBe('C')
  })
  it('la Z cierra el ciclo alfabético y pasa a numérica', () => {
    expect(siguienteRevision('Z')).toBe('0')
    expect(siguienteRevision('0')).toBe('1')
    expect(siguienteRevision('1')).toBe('2')
  })
  it('no se confunde con minúsculas ni espacios', () => {
    expect(siguienteRevision(' a ')).toBe('B')
  })
})

describe('catálogo', () => {
  it('incluye SEG, que el Excel no lista pero Nexa usa', () => {
    expect(esDisciplinaValida('SEG')).toBe(true)
  })
  it('no hay siglas de disciplina repetidas', () => {
    const siglas = DISCIPLINAS.map(d => d.sigla)
    expect(new Set(siglas).size).toBe(siglas.length)
  })
  it('no hay siglas de tipo repetidas', () => {
    const siglas = TIPOS_DOCUMENTO.map(t => t.sigla)
    expect(new Set(siglas).size).toBe(siglas.length)
  })
  it('toda disciplina sugerida existe en el catálogo de disciplinas', () => {
    for (const t of TIPOS_DOCUMENTO) {
      expect(esDisciplinaValida(t.disciplinaSugerida)).toBe(true)
    }
  })
  it('tiene los tipos que ya están emitidos en producción', () => {
    // OR es el del organigrama de CJM50/CJM52, ya en la base.
    expect(tipoPorSigla('OR')?.nombre).toBe('Organigrama')
    expect(tipoPorSigla('DW')?.nombre).toBe('Plano')
  })
})

describe('ENTREGABLES_SUGERIDOS', () => {
  it('todos usan tipos y disciplinas del catálogo', () => {
    for (const e of ENTREGABLES_SUGERIDOS) {
      expect(tipoPorSigla(e.tipo)).toBeDefined()
      expect(esDisciplinaValida(e.disciplina)).toBe(true)
    }
  })
  it('cubre los cuatro grupos del listado de Nexa', () => {
    const grupos = new Set(ENTREGABLES_SUGERIDOS.map(e => grupoDe(e.tipo, e.disciplina)))
    expect([...grupos].sort()).toEqual(['gestion', 'ingenieria', 'planos', 'seguridad'])
  })
  it('los que la app genera apuntan a una sección', () => {
    const conOrigen = ENTREGABLES_SUGERIDOS.filter(e => e.origenSeccion)
    // Organigrama, matriz, cronograma, plan de trabajo, hitos, IPERC, PETS, MEPP.
    expect(conOrigen.length).toBeGreaterThanOrEqual(8)
    for (const e of conOrigen) expect(e.origenSeccion).toMatch(/^[a-z-]+$/)
  })
})

describe('normalizarPepNexa', () => {
  it('acepta el PEP tal como viene en el asunto del correo', () => {
    // El correo de CJM51 dice P.I.7901.25.081 y el código VL-I790125081-...
    expect(normalizarPepNexa('P.I.7901.25.081')).toBe('I790125081')
    expect(normalizarPepNexa('p.i.7901.25.081')).toBe('I790125081')
    expect(normalizarPepNexa('P.I. 7901.25.081')).toBe('I790125081')
  })
  it('deja igual el que ya está bien escrito', () => {
    expect(normalizarPepNexa('I790125081')).toBe('I790125081')
    expect(normalizarPepNexa('i790126035')).toBe('I790126035')
    // La letra la asigna Nexa: CJM47 es L, no I.
    expect(normalizarPepNexa('L758856552')).toBe('L758856552')
  })
  it('quita puntos sin inventar la letra cuando no viene', () => {
    // Nueve dígitos sueltos: no hay forma de saber la letra, se devuelven
    // para que la validación avise en vez de adivinar una I.
    expect(normalizarPepNexa('7901.25.081')).toBe('790125081')
    expect(validarFormatoPepNexa(normalizarPepNexa('7901.25.081'))).toBe(false)
  })
  it('lo normalizado pasa la validación de Nexa', () => {
    expect(validarFormatoPepNexa(normalizarPepNexa('P.I.7901.25.081'))).toBe(true)
  })
})

describe('estadoDeRevision', () => {
  it('A es interna: no ha salido de GYS', () => {
    expect(estadoDeRevision('A')).toBe('interna')
  })
  it('de B en adelante ya la vio el cliente', () => {
    expect(estadoDeRevision('B')).toBe('emitida')
    expect(estadoDeRevision('C')).toBe('emitida')
    expect(estadoDeRevision('Z')).toBe('emitida')
  })
  it('la numérica es la aprobada', () => {
    expect(estadoDeRevision('0')).toBe('aprobada')
    expect(estadoDeRevision('2')).toBe('aprobada')
  })
  it('vacío o raro no se inventa un estado', () => {
    expect(estadoDeRevision('')).toBe('sin_emitir')
    expect(estadoDeRevision(null)).toBe('sin_emitir')
    expect(estadoDeRevision('XX')).toBe('sin_emitir')
  })
  it('acompaña a siguienteRevision en todo el ciclo', () => {
    // A interna → B emitida → ... → Z → 0 aprobada
    expect(estadoDeRevision(siguienteRevision('A'))).toBe('emitida')
    expect(estadoDeRevision(siguienteRevision('Z'))).toBe('aprobada')
  })
})
