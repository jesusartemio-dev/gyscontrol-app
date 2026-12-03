/**
 * Todos los casos son texto real de los pedidos de EPP de 2026 en producción,
 * copiados tal cual — con sus typos, sus separadores y sus dobles espacios.
 */
import { leerDetalle, leerTalla, quitarPersonas } from '@/lib/epp/personaEnDetalle'
import type { PersonaBuscable } from '@/lib/epp/personaEnDetalle'

/** Las fichas que aparecen en esos pedidos, con el `User.name` que tienen hoy. */
const PLANILLA: PersonaBuscable[] = [
  { empleadoId: 'tito', nombre: 'TITO ALVAREZ' },
  { empleadoId: 'antony', nombre: 'ANTONY VALENTE' },
  { empleadoId: 'nelson', nombre: 'NELSON LLONTOP' },
  { empleadoId: 'benjamin', nombre: 'BENJAMIN AMESQUITA' },
  { empleadoId: 'claous', nombre: 'CLAOUS MARRUJO' },
  { empleadoId: 'javier', nombre: 'JAVIER SINCHE' },
  { empleadoId: 'joseth', nombre: 'JOSETH VALVERDE' },
  { empleadoId: 'alejandro', nombre: 'ALEJANDRO PRETEL' },
  { empleadoId: 'edy', nombre: 'EDY AGUILAR' },
  { empleadoId: 'rafael', nombre: 'RAFAEL BERROSPI' },
  { empleadoId: 'roly', nombre: 'ROLY SEGUNDO' },
  { empleadoId: 'yony', nombre: 'YONY APAZA' },
  { empleadoId: 'alonso', nombre: 'ALONSO PISCOYA' },
  { empleadoId: 'jesson', nombre: 'Jesson Astudillo' },
  { empleadoId: 'miguel', nombre: 'MIGUEL CRUZ' },
  // Las dos fichas con el mismo nombre de pila — la ambigüedad real.
  { empleadoId: 'jesus-m', nombre: 'JESUS MAMANI' },
  { empleadoId: 'jesus-c', nombre: 'JESUS CARRION' },
]

const leer = (d: string) => leerDetalle(d, PLANILLA)
const ids = (d: string) => leer(d).personas.map(p => p.empleadoId).sort()

describe('los ocho separadores que usa el SSOMA', () => {
  it('guión simple con nombre completo', () => {
    expect(ids('Casco blanco de seguridad - Claous Marrujo')).toEqual(['claous'])
  })

  it('guión doble con solo el nombre de pila', () => {
    expect(ids('Guantes Hiflex  -- TITO')).toEqual(['tito'])
  })

  it('guión triple y coma de sobra', () => {
    expect(ids('Casco azul MSA,   ---  ANTONY VALENTE')).toEqual(['antony'])
  })

  it('doble guión bajo pegado al nombre', () => {
    expect(ids('RESPIRADOR MEDIA CARA/MSA-Tall M__JOSETH VALVERDE')).toEqual(['joseth'])
  })

  it('guión bajo simple', () => {
    expect(ids('LENTES GOGGLE MCR_Benjamin')).toEqual(['benjamin'])
  })

  it('doble slash entre paréntesis y talla', () => {
    expect(ids('UNIFORME TRIPE PROTECCIÓN (ANTIÁCIDO, ANTIFLAMA, DIELÉCTRICO) // ALEJANDRO PRETEL// TALLA S'))
      .toEqual(['alejandro'])
  })

  it('slash simple', () => {
    expect(ids('clip para guantes/CLAOUS')).toEqual(['claous'])
  })

  it('la palabra «para»', () => {
    expect(ids('Sobre Lentes MASTER MSA o MCR- para Benjamin')).toEqual(['benjamin'])
  })
})

describe('varias personas en una sola línea', () => {
  it('unidas por «y»', () => {
    expect(ids('GUANTES HYFLEX_Alejandro Pretel y Edy Aguilar')).toEqual(['alejandro', 'edy'])
  })

  it('separadas por coma dentro de paréntesis', () => {
    // La línea pide 4 unidades, una por cada uno.
    expect(ids('PINZA SUJETA GUANTES (Nelson,Antony,Yony,Alonso)'))
      .toEqual(['alonso', 'antony', 'nelson', 'yony'])
  })
})

describe('no adivina cuando el nombre no alcanza', () => {
  it('un nombre de pila compartido queda ambiguo, con los dos candidatos', () => {
    // «Jesus» son dos fichas: Mamani y Carrión.
    const r = leer('CARTUCHO GMC P100 (Jesus, Alejandro)')
    const ambiguo = r.personas.find(p => p.confianza === 'ambiguo')
    expect(ambiguo?.coincidencia).toBe('JESUS')
    expect(ambiguo?.otros).toHaveLength(1)
    // Alejandro sí es inequívoco y se resuelve igual.
    expect(r.personas.some(p => p.empleadoId === 'alejandro')).toBe(true)
  })

  it('sin nombre en el texto no devuelve a nadie', () => {
    expect(leer('Guantes Hyflex').personas).toEqual([])
    expect(leer('Barbiquejo').personas).toEqual([])
    expect(leer('Lentes transparentes estandar').personas).toEqual([])
  })

  it('un apellido que es palabra corriente no arrastra a su dueño', () => {
    // «porta guantes» no habla de Roly SEGUNDO, ni la cruz de nadie.
    expect(leer('Pinza Porta guantes - segundo juego').personas).toEqual([])
  })

  it('el nombre completo manda sobre el de pila, sin duplicar la persona', () => {
    const r = leer('Lentes MASTER MSA - NELSON LLONTOP')
    expect(r.personas).toHaveLength(1)
    expect(r.personas[0].confianza).toBe('exacto')
  })
})

describe('aguanta los typos del detalle', () => {
  it('con el nombre mal escrito, el apellido lo rescata', () => {
    // «BEJAMIEN» por Benjamín: el nombre de pila no pega, AMESQUITA sí.
    const r = leer('UNIFORME TRIPE PROTECCIÓN (ANTIÁCIDO, ANTIFLAMA, DIELÉCTRICO) // BEJAMIEN AMESQUITA// TALLA L')
    expect(r.personas.map(p => p.empleadoId)).toEqual(['benjamin'])
    expect(r.personas[0].confianza).toBe('probable')
  })

  it('«Jasson» por «Jesson» también se rescata por el apellido', () => {
    expect(ids('EPP. Jasson Astudillo_Tercero')).toEqual(['jesson'])
  })

  it('no se confunde con un nombre metido dentro de otra palabra', () => {
    // ANGEL no debe salir de «ANGELES», ni TITO de «REPETITODO».
    expect(leer('Guantes para los ANGELES del REPETITODO').personas).toEqual([])
  })
})

describe('la talla, como la escriben', () => {
  it.each([
    ['Zapatos 120PU Talla 40 - Nelson Llontop', '40'],
    ['CALZADO -120 PU-Talla 40_JOSETH VALVERDE', '40'],
    ['Zapatos 120PU ó Botín Ranger 1181005 -- talla 43 --Javier', '43'],
    ['RESPIRADOR MEDIA CARA/MSA-Tall M__JOSETH VALVERDE', 'M'],
    ['UNIFORME TRIPE PROTECCIÓN (…) // ALEJANDRO PRETEL// TALLA S', 'S'],
    ['Guantes Instrumentación de KimberlyKlar talla8', '8'],
    ['Guantes Ansell Alphatec - talla 9', '9'],
    ['TYVEK-ALPHATEC 2000-TALLA L', 'L'],
    ['Traje triple protección (3 en 1) - Talla S - Anthony', 'S'],
  ])('«%s» → %s', (texto, esperada) => {
    expect(leerTalla(texto)).toBe(esperada)
  })

  it('sin la palabra talla no inventa una', () => {
    // «120 PU» y «GMC-P100» son códigos de producto, no tallas.
    expect(leerTalla('CALZADO -120 PU')).toBeNull()
    expect(leerTalla('Filtro GMC-P100 MSA')).toBeNull()
    expect(leerTalla('Guantes Hyflex')).toBeNull()
  })
})

describe('personal de contrata', () => {
  it.each([
    'LENTES GOGGLE-MCR/Javier personal tercero',
    'EPP. Jasson Astudillo_Tercero',
    'Renovación de EPP de contrata',
  ])('reconoce la marca de tercero en «%s»', texto => {
    expect(leer(texto).marcadoTercero).toBe(true)
  })

  it('no la pone donde no está', () => {
    expect(leer('Casco blanco de seguridad - Claous Marrujo').marcadoTercero).toBe(false)
  })
})

describe('quitarPersonas deja solo el producto', () => {
  const limpiar = (d: string) => quitarPersonas(d, leer(d))

  it('saca el nombre del final', () => {
    expect(limpiar('TRAJE 3 EN 1-TALLA M_Edy Aguilar')).toBe('TRAJE 3 EN 1-TALLA M')
    expect(limpiar('Casco blanco de seguridad - Claous Marrujo')).toBe('CASCO BLANCO DE SEGURIDAD')
  })

  it('saca a las dos personas de una línea compartida', () => {
    expect(limpiar('GUANTES HYFLEX_Alejandro Pretel y Edy Aguilar')).toBe('GUANTES HYFLEX_ Y')
  })

  it('saca el nombre del medio sin partir el producto', () => {
    expect(limpiar('Zapatos 120PU Talla 40 - Nelson Llontop')).toBe('ZAPATOS 120PU TALLA 40')
  })

  it('no toca el texto cuando no hay nombre', () => {
    expect(limpiar('Guantes Hyflex')).toBe('GUANTES HYFLEX')
  })

  it('quita el nombre completo antes que el de pila, sin dejar el apellido suelto', () => {
    // Si se quitara «EDY» primero, quedaría «AGUILAR» dando vueltas.
    expect(limpiar('Polo manga larga talla L - Aguilar Edy')).not.toMatch(/AGUILAR/)
  })
})

describe('el nombre legal, cuando RRHH ya lo cargó', () => {
  // La fila de ejemplo del Excel de Nexa: «CRUZ CHAVARRIA MIGUEL ANGEL».
  const conLegal: PersonaBuscable[] = [
    { empleadoId: 'miguel', nombre: 'MIGUEL CRUZ', apellidos: 'CRUZ CHAVARRIA', nombres: 'MIGUEL ANGEL' },
  ]

  it('reconoce la forma oficial, apellidos primero', () => {
    const r = leerDetalle('Zapato dieléctrico T 41 - CRUZ CHAVARRIA MIGUEL ANGEL', conLegal)
    expect(r.personas.map(p => p.empleadoId)).toEqual(['miguel'])
    expect(r.personas[0].confianza).toBe('exacto')
  })

  it('y sigue reconociendo la corta que usa el sistema', () => {
    const r = leerDetalle('Zapato dieléctrico T 41 - MIGUEL CRUZ', conLegal)
    expect(r.personas[0].confianza).toBe('exacto')
  })
})
