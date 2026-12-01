/**
 * Los casos salen del personal real: el correo de ingreso a sala de CJM51 y
 * las fichas de `/rrhh/personal`.
 */
import {
  nombreAbreviado, nombreCorto, nombreOficial, partirNombreCompleto, tieneNombreLegal,
} from '@/lib/personas/nombrePersona'

const NELSON = { apellidos: 'LLONTOP ZAPATA', nombres: 'NELSON ENRIQUE' }
const JESUS = { apellidos: 'MAMANI VELASQUEZ', nombres: 'JESUS ARTEMIO' }

describe('las tres formas del nombre', () => {
  it('el oficial pone los apellidos primero, como lo pide Nexa', () => {
    expect(nombreOficial(NELSON)).toBe('LLONTOP ZAPATA NELSON ENRIQUE')
    expect(nombreOficial(JESUS)).toBe('MAMANI VELASQUEZ JESUS ARTEMIO')
  })

  it('el corto es el primer nombre con el primer apellido', () => {
    // El mismo que ya tienen las 38 fichas en `user.name`.
    expect(nombreCorto(NELSON)).toBe('NELSON LLONTOP')
    expect(nombreCorto(JESUS)).toBe('JESUS MAMANI')
  })

  it('el abreviado deja la inicial del apellido', () => {
    expect(nombreAbreviado(NELSON)).toBe('NELSON L.')
  })

  it('limpia los espacios de más en vez de arrastrarlos', () => {
    const sucio = { apellidos: '  LLONTOP   ZAPATA ', nombres: ' NELSON  ENRIQUE ' }
    expect(nombreOficial(sucio)).toBe('LLONTOP ZAPATA NELSON ENRIQUE')
    expect(nombreCorto(sucio)).toBe('NELSON LLONTOP')
  })
})

describe('cuando el nombre legal no está cargado', () => {
  it('cae al nombre de respaldo en vez de devolver vacío', () => {
    // Es el estado de las 38 fichas hasta que RRHH las complete.
    expect(nombreOficial(null, 'NELSON LLONTOP')).toBe('NELSON LLONTOP')
    expect(nombreCorto({ apellidos: '', nombres: '' }, 'NELSON LLONTOP')).toBe('NELSON LLONTOP')
    expect(nombreAbreviado(undefined, 'NELSON LLONTOP')).toBe('NELSON L.')
  })

  it('con medio nombre cargado tampoco inventa el otro medio', () => {
    expect(tieneNombreLegal({ apellidos: 'LLONTOP ZAPATA', nombres: '' })).toBe(false)
    expect(nombreOficial({ apellidos: 'LLONTOP ZAPATA' }, 'NELSON LLONTOP')).toBe('NELSON LLONTOP')
  })

  it('sin respaldo devuelve vacío, no «undefined» impreso', () => {
    expect(nombreOficial(null)).toBe('')
    expect(nombreCorto(null)).toBe('')
  })

  it('tieneNombreLegal solo es cierto con las dos partes', () => {
    expect(tieneNombreLegal(NELSON)).toBe(true)
    expect(tieneNombreLegal(null)).toBe(false)
    expect(tieneNombreLegal({ apellidos: null, nombres: 'NELSON' })).toBe(false)
  })
})

describe('partirNombreCompleto', () => {
  it('supone dos apellidos, que es la costumbre peruana', () => {
    expect(partirNombreCompleto('LLONTOP ZAPATA NELSON ENRIQUE')).toEqual(NELSON)
    expect(partirNombreCompleto('MAMANI VELASQUEZ JESUS ARTEMIO')).toEqual(JESUS)
  })

  it('con tres palabras deja dos apellidos y un nombre', () => {
    expect(partirNombreCompleto('APAZA ARPASI YONY')).toEqual({ apellidos: 'APAZA ARPASI', nombres: 'YONY' })
  })

  it('con dos palabras reparte una y una', () => {
    expect(partirNombreCompleto('NELSON LLONTOP')).toEqual({ apellidos: 'NELSON', nombres: 'LLONTOP' })
  })

  it('con una sola palabra no inventa el nombre que falta', () => {
    // REMIGIO, que es la única ficha de una palabra.
    expect(partirNombreCompleto('REMIGIO')).toEqual({ apellidos: 'REMIGIO', nombres: '' })
  })

  it('el corte es una conjetura: con apellido compuesto sale mal', () => {
    // Está documentado a propósito. La función es para ahorrar tipeo a quien
    // carga la ficha, no para decidir sola lo que se guarda.
    expect(partirNombreCompleto('DE LA CRUZ PEREZ JUAN')).toEqual({
      apellidos: 'DE LA', nombres: 'CRUZ PEREZ JUAN',
    })
  })
})
