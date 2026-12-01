/**
 * Calcado del correo real de CJM51: «… // Ingreso a MCC-CDC-40-01», con el
 * personal que Nexa autorizó para la Sala Eléctrica de la Sección 40.
 */
import {
  CONTROLES_SALA_ELECTRICA, cuerpoIngresoHtml, cuerpoIngresoTexto, datosIngresoVacios,
  type DatosIngresoSala,
} from '@/lib/documentos/correoIngresoSala'
import { asuntoDe, plantillaPorId, type DatosCorreo } from '@/lib/documentos/plantillasCorreo'

const INGRESO: DatosIngresoSala = {
  ...datosIngresoVacios(),
  sala: 'MCC-CDC-01 (primer piso)',
  grupoSalas: 'MCC40',
  seccion: 'Sección 40',
  actividad: 'Instalación y conexión de cubículo para electrobomba descolmatado',
  fechas: '26/11/26',
  horario: 'Turno A',
  horaSolicitada: '9:00 am',
  supervisor: 'LLONTOP ZAPATA NELSON ENRIQUE',
  responsableNexa: 'Rosario Romero',
  personal: [
    { empresa: 'GYS CONTROL INDUSTRIAL', dni: '42948065', nombre: 'LLONTOP ZAPATA NELSON ENRIQUE', cargo: 'Supervisor' },
    { empresa: 'GYS CONTROL INDUSTRIAL', dni: '42196021', nombre: 'APAZA ARPASI YONY', cargo: 'Ingeniero de seguridad' },
    { empresa: 'GYS CONTROL INDUSTRIAL', dni: '73367843', nombre: 'SEGUNDO URBANO ROLY', cargo: 'Tec. Instrumentista' },
    { empresa: 'GYS CONTROL INDUSTRIAL', dni: '43498121', nombre: 'MAMANI VELASQUEZ JESUS ARTEMIO', cargo: 'Residente' },
  ],
}

describe('cuerpoIngresoHtml', () => {
  const html = cuerpoIngresoHtml({ datos: INGRESO, saludoA: 'Rogger' })

  it('reproduce el pedido del correo real', () => {
    expect(html).toContain('Estimado Rogger,')
    expect(html).toContain('Salas MCC40')
    expect(html).toContain('Instalación y conexión de cubículo para electrobomba descolmatado')
    expect(html).toContain('Supervisor Nexa: Rosario Romero')
    expect(html).toContain('<b>Hora solicitada:</b> 9:00 am')
  })

  it('arma las dos tablas con sus cabeceras', () => {
    expect(html).toContain('Salas Eléctricas')
    expect(html).toContain('APELLIDOS Y NOMBRES')
    expect((html.match(/<table/g) ?? []).length).toBe(2)
    // Cuatro personas, cada una en su fila, más las dos de cabecera.
    expect((html.match(/<tr>/g) ?? []).length).toBe(4 + 2 + 1)
  })

  it('lista a las cuatro personas con su DNI y su cargo', () => {
    for (const p of INGRESO.personal) {
      expect(html).toContain(p.dni)
      expect(html).toContain(p.nombre)
      expect(html).toContain(p.cargo)
    }
  })

  it('trae los controles de una sala eléctrica puestos', () => {
    for (const c of CONTROLES_SALA_ELECTRICA) expect(html).toContain(c)
  })

  it('marca los huecos en vez de dejar celdas en blanco', () => {
    const vacio = cuerpoIngresoHtml({ datos: datosIngresoVacios() })
    expect(vacio).toContain('(sección)')
    expect(vacio).toContain('(responsable Nexa)')
    expect(vacio).toContain('marca al personal que entra')
    expect(vacio).toContain('Estimados,')
  })

  it('marca a quien va sin DNI, que es lo que Nexa no acepta', () => {
    const html = cuerpoIngresoHtml({
      datos: { ...INGRESO, personal: [{ ...INGRESO.personal[0], dni: '' }] },
    })
    expect(html).toContain('(sin DNI)')
  })

  it('escapa lo que escribe el usuario', () => {
    const html = cuerpoIngresoHtml({
      datos: { ...INGRESO, actividad: 'Cambio de <b>tablero</b> & cableado' },
    })
    expect(html).toContain('&lt;b&gt;tablero&lt;/b&gt;')
    expect(html).toContain('&amp;')
  })
})

describe('cuerpoIngresoTexto', () => {
  it('conserva los datos aunque las tablas se degraden a listas', () => {
    const texto = cuerpoIngresoTexto({ datos: INGRESO, saludoA: 'Rogger', remitente: 'JESUS MAMANI' })
    expect(texto).toContain('Estimado Rogger,')
    expect(texto).toContain('Salas MCC40')
    expect(texto).not.toContain('<')
    for (const p of INGRESO.personal) {
      expect(texto).toContain(p.dni)
      expect(texto).toContain(p.nombre)
    }
    expect(texto).toContain('JESUS MAMANI')
  })
})

describe('la plantilla dentro del catálogo', () => {
  const base: DatosCorreo = {
    pep: 'I790125081',
    oc: '4520202459',
    proyectoNombre: 'SISTEMA DE EXTRACCION DE TANQUES CABEZAS',
    proyectoCodigo: 'CJM51',
    documentos: [],
    ingreso: INGRESO,
  }

  it('el asunto nombra la sala, como el correo real', () => {
    const plantilla = plantillaPorId('ingreso_sala')!
    expect(asuntoDe(plantilla, base)).toBe(
      'P.I.7901.25.081 // OC: 4520202459 // CJM51 // SISTEMA DE EXTRACCION DE TANQUES CABEZAS // Ingreso a MCC-CDC-01 (primer piso)',
    )
  })

  it('sin sala el asunto no queda cortado a la mitad', () => {
    const plantilla = plantillaPorId('ingreso_sala')!
    expect(asuntoDe(plantilla, { ...base, ingreso: datosIngresoVacios() }))
      .toContain('Ingreso a sala eléctrica')
  })

  it('define cuerpo en HTML, que es lo que la distingue de las demás', () => {
    expect(plantillaPorId('ingreso_sala')!.cuerpoHtml).toBeDefined()
    expect(plantillaPorId('aprobacion')!.cuerpoHtml).toBeUndefined()
  })

  it('no pide documentos: acá lo que se manda es el listado de personal', () => {
    const plantilla = plantillaPorId('ingreso_sala')!
    expect(plantilla.usaDocumentos).toBe(false)
    expect(plantilla.usaIngresoSala).toBe(true)
  })
})
