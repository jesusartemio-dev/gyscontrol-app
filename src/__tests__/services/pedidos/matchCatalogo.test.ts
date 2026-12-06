import {
  tokenizar,
  construirIndice,
  emparejarLinea,
  emparejarLineas,
  type EquipoCatalogo,
  type LineaExtraida,
} from '@/lib/pedidos/matchCatalogo'

const eq = (
  id: string,
  codigo: string,
  descripcion: string,
  marca = 'SIN-MARCA',
  categoriaNombre = 'Eléctrico',
): EquipoCatalogo => ({
  id, codigo, descripcion, marca, categoriaNombre,
  unidadNombre: 'und', precioInterno: 10, precioLogistica: null,
})

/**
 * Catálogo de prueba con los vecinos peligrosos de verdad: el mismo material
 * en varias medidas, que es donde un emparejado flojo compra lo que no era.
 */
const CATALOGO: EquipoCatalogo[] = [
  eq('e1', 'GYS-PRE-NPT-34-B', 'Prensaestopa 3/4" NPT color negro'),
  eq('e2', 'GYS-PRE-NPT-12-B', 'Prensaestopa 1/2" NPT color negro'),
  eq('e3', 'CAB-NYY-3X16', 'Cable NYY 3x16 mm2 1kV', 'INDECO', 'Cables'),
  eq('e4', 'CAB-NYY-3X10', 'Cable NYY 3x10 mm2 1kV', 'INDECO', 'Cables'),
  eq('e5', 'RXM4AB1F7', 'Relé enchufable miniatura Zelio 4 contactos 120 VAC', 'SCHNEIDER'),
  eq('e6', 'CINTA-33-19', 'Cinta aislante Scotch 33+ 19mm x 20m', '3M', 'Consumibles'),
  eq('e7', 'TUB-CONDUIT-34', 'Tubo conduit EMT 3/4" x 3m galvanizado', 'TUPEMESA'),
]

const linea = (p: Partial<LineaExtraida>): LineaExtraida => ({
  descripcion: '', cantidad: 1, unidad: null, marca: null, codigo: null,
  confianzaLectura: 'alta', ...p,
})

describe('tokenizar', () => {
  it('quita acentos, mayúsculas y palabras que no distinguen nada', () => {
    expect(tokenizar('Relé DE prueba para el tablero')).toEqual(['rele', 'prueba', 'tablero'])
  })

  it('deja las fracciones enteras: 3/4 no son dos números', () => {
    expect(tokenizar('Tubo 3/4"')).toContain('3/4')
  })

  it('separa el número de la unidad, no los pega', () => {
    // Si los pegara, "3x16 mm2" sería un token único que no casa con el
    // "3x16" que escribe el de campo.
    expect(tokenizar('Cable NYY 3x16 mm2')).toContain('3x16')
  })

  it('unifica las formas de escribir una pulgada', () => {
    const a = tokenizar('prensaestopa 3/4"')
    const b = tokenizar('prensaestopa 3/4 pulg')
    const c = tokenizar('prensaestopa 3/4in')
    expect(a).toEqual(b)
    expect(b).toEqual(c)
  })

  it('unifica mm2, mm² y mm 2', () => {
    expect(tokenizar('cable 16mm2')).toEqual(tokenizar('cable 16 mm²'))
  })
})

describe('emparejarLinea', () => {
  const indice = construirIndice(CATALOGO)

  it('un código del catálogo gana sin discutir', () => {
    const r = emparejarLinea(linea({ descripcion: 'relé cualquiera', codigo: 'RXM4AB1F7' }), indice)
    expect(r.nivel).toBe('exacto')
    expect(r.sugeridoId).toBe('e5')
  })

  it('el código se compara sin importar mayúsculas', () => {
    const r = emparejarLinea(linea({ descripcion: 'relé', codigo: 'rxm4ab1f7' }), indice)
    expect(r.sugeridoId).toBe('e5')
  })

  it('un código inventado no arrastra: se cae al texto', () => {
    const r = emparejarLinea(
      linea({ descripcion: 'cinta aislante scotch 33+ 19mm', codigo: 'NO-EXISTE-123' }),
      indice,
    )
    expect(r.sugeridoId).toBe('e6')
  })

  it('empareja una línea escrita a mano contra la descripción', () => {
    const r = emparejarLinea(linea({ descripcion: 'prensaestopa 3/4 npt negro' }), indice)
    expect(r.sugeridoId).toBe('e1')
    expect(['exacto', 'probable']).toContain(r.nivel)
  })

  it('la medida decide entre dos ítems por lo demás idénticos', () => {
    const tresCuartos = emparejarLinea(linea({ descripcion: 'prensaestopa 3/4 npt negro' }), indice)
    const media = emparejarLinea(linea({ descripcion: 'prensaestopa 1/2 npt negro' }), indice)
    expect(tresCuartos.sugeridoId).toBe('e1')
    expect(media.sugeridoId).toBe('e2')
  })

  it('cable 3x16 no se confunde con cable 3x10', () => {
    const r = emparejarLinea(linea({ descripcion: 'cable nyy 3x16' }), indice)
    expect(r.sugeridoId).toBe('e3')
    const otro = emparejarLinea(linea({ descripcion: 'cable nyy 3x10' }), indice)
    expect(otro.sugeridoId).toBe('e4')
  })

  it('una línea genérica sin medida no se preselecciona: queda para que la vea alguien', () => {
    const r = emparejarLinea(linea({ descripcion: 'cable' }), indice)
    expect(r.sugeridoId).toBeNull()
    expect(['dudoso', 'sin_match']).toContain(r.nivel)
  })

  it('lo que no está en el catálogo se marca sin match y sin candidatos', () => {
    const r = emparejarLinea(linea({ descripcion: 'soga de nylon para andamio' }), indice)
    expect(r.nivel).toBe('sin_match')
    expect(r.sugeridoId).toBeNull()
    expect(r.candidatos).toHaveLength(0)
  })

  it('cuando no preselecciona, igual ofrece candidatos para elegir', () => {
    const r = emparejarLinea(linea({ descripcion: 'cable nyy' }), indice)
    if (r.sugeridoId === null && r.nivel === 'dudoso') {
      expect(r.candidatos.length).toBeGreaterThan(0)
    }
  })

  it('la marca escrita en la línea ayuda a acertar', () => {
    const r = emparejarLinea(
      linea({ descripcion: 'rele enchufable zelio 4 contactos', marca: 'Schneider' }),
      indice,
    )
    expect(r.sugeridoId).toBe('e5')
  })

  it('no devuelve más de 5 candidatos por línea', () => {
    const r = emparejarLinea(linea({ descripcion: 'cable nyy mm2 1kv indeco cables' }), indice)
    expect(r.candidatos.length).toBeLessThanOrEqual(5)
  })

  it('conserva intacto lo que se leyó, para poder mostrarlo al revisar', () => {
    const original = linea({ descripcion: 'prensaestopa 3/4 npt', cantidad: 7, unidad: 'und', confianzaLectura: 'baja' })
    const r = emparejarLinea(original, indice)
    expect(r.cantidad).toBe(7)
    expect(r.unidad).toBe('und')
    expect(r.confianzaLectura).toBe('baja')
    expect(r.descripcion).toBe('prensaestopa 3/4 npt')
  })

  it('una descripción vacía no empareja con nada', () => {
    const r = emparejarLinea(linea({ descripcion: '' }), indice)
    expect(r.sugeridoId).toBeNull()
  })

  it('una medida que el catálogo no tiene impide preseleccionar', () => {
    // El caso que apareció con el catálogo real: "tablero inox 300x200x150"
    // se quedaba con "tablero" e "inox" —palabras que lleva cualquier
    // tablero—, puntuaba 1.000 y preseleccionaba uno de 190x350x205.
    const catalogo = [
      eq('t1', 'STX2-315', 'Tablero de acero inoxidable 300x200x150 mm IP66'),
      eq('t2', 'TB-MURAL', 'Tablero mural inoxidable 190x350x205 mm naranja'),
    ]
    const r = emparejarLinea(
      linea({ descripcion: 'tablero inoxidable 999x888x777' }),
      construirIndice(catalogo),
    )
    expect(r.sugeridoId).toBeNull()
  })

  it('encuentra el código cuando viene suelto dentro de la descripción', () => {
    const r = emparejarLinea(linea({ descripcion: 'llave de prueba RXM4AB1F7 urgente' }), indice)
    expect(r.nivel).toBe('exacto')
    expect(r.sugeridoId).toBe('e5')
  })

  it('coincidir solo en un número no alcanza', () => {
    // Los guantes son EPP y viven en otro catálogo. Antes el "9" los
    // emparejaba con cualquier equipo que llevara un 9.
    const r = emparejarLinea(linea({ descripcion: 'guantes de badana talla 9' }), indice)
    expect(r.sugeridoId).toBeNull()
    expect(r.candidatos).toHaveLength(0)
  })

  it('un código demasiado corto no se usa como código', () => {
    // "12" aparecería en cualquier parte; tratarlo como código sería ruido.
    const r = emparejarLinea(linea({ descripcion: 'prensaestopa 1/2 npt negro', codigo: '12' }), indice)
    expect(r.sugeridoId).toBe('e2')
  })
})

describe('emparejarLineas', () => {
  it('procesa la lista completa y respeta el orden', () => {
    const rs = emparejarLineas(
      [
        linea({ descripcion: 'prensaestopa 3/4 npt negro', cantidad: 10 }),
        linea({ descripcion: 'soga de nylon', cantidad: 2 }),
        linea({ descripcion: 'cable nyy 3x16', cantidad: 50 }),
      ],
      CATALOGO,
    )
    expect(rs).toHaveLength(3)
    expect(rs[0].sugeridoId).toBe('e1')
    expect(rs[1].sugeridoId).toBeNull()
    expect(rs[2].sugeridoId).toBe('e3')
  })

  it('con el catálogo vacío nada empareja, pero no revienta', () => {
    const rs = emparejarLineas([linea({ descripcion: 'cualquier cosa' })], [])
    expect(rs[0].nivel).toBe('sin_match')
    expect(rs[0].candidatos).toHaveLength(0)
  })
})

describe('un renglón que pide dos productos', () => {
  const CAT_DESIG: EquipoCatalogo[] = [
    eq('d1', '1201442', 'E/UK — Tope final para riel DIN 35'),
    eq('d2', '1004348', 'KLM-A — Soporte de señalización para bornes'),
  ]

  it('se abre en una fila por producto, y cada una dice que viene partida', () => {
    const rs = emparejarLineas(
      [linea({ descripcion: 'Soporte final + Señalización E/UK / KLM-A', cantidad: 2 })],
      CAT_DESIG,
    )
    expect(rs).toHaveLength(2)
    // Sin esto, en pantalla aparecen dos filas donde se escribió una y parece
    // que el sistema duplicó algo.
    expect(rs.map(r => r.parte)).toEqual([
      { numero: 1, total: 2 },
      { numero: 2, total: 2 },
    ])
    expect(rs.map(r => r.sugeridoId).sort()).toEqual(['d1', 'd2'])
  })

  it('la fila que nombra un solo producto no se parte ni se marca', () => {
    const rs = emparejarLineas([linea({ descripcion: 'Tope final E/UK' })], CAT_DESIG)
    expect(rs).toHaveLength(1)
    expect(rs[0].parte).toBeUndefined()
  })
})
