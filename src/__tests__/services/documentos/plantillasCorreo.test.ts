/**
 * Los casos salen de correos reales de CJM51, para que lo que genere la app
 * se parezca a lo que ya se manda.
 */
import {
  PLANTILLAS_CORREO, asuntoDe, cuerpoHtmlParaPegar, pepConPuntos, plantillaPorId,
  enlaceGmail, enlaceMailto, type DatosCorreo,
} from '@/lib/documentos/plantillasCorreo'

const CJM51: DatosCorreo = {
  pep: 'I790125081',
  oc: '4520202459',
  proyectoNombre: 'SISTEMA DE EXTRACCION DE TANQUES CABEZAS',
  proyectoCodigo: 'CJM51',
  destinatario: 'César',
  remitente: 'Ing. Jesús Mamani Velásquez',
  documentos: [],
}

describe('pepConPuntos', () => {
  it('devuelve el PEP como se escribe en el asunto', () => {
    // En el código va I790125081; en el asunto, P.I.7901.25.081
    expect(pepConPuntos('I790125081')).toBe('P.I.7901.25.081')
    expect(pepConPuntos('I790126035')).toBe('P.I.7901.26.035')
  })
  it('deja igual lo que no tiene ese formato', () => {
    expect(pepConPuntos('CJM51')).toBe('CJM51')
  })
})

describe('asuntoDe', () => {
  it('arma el asunto como el de los correos reales', () => {
    const plantilla = plantillaPorId('valorizacion')!
    const asunto = asuntoDe(plantilla, { ...CJM51, detalle: '2 — actualizada' })
    expect(asunto).toBe(
      'P.I.7901.25.081 // OC: 4520202459 // CJM51 // SISTEMA DE EXTRACCION DE TANQUES CABEZAS // Valorización 2',
    )
  })

  it('el código interno va después de la OC y antes del nombre', () => {
    // El cliente busca por PEP y por OC, así que esos van primero; el código
    // interno viaja pegado al nombre, que es lo que identifica al proyecto.
    const asunto = asuntoDe(plantillaPorId('rfi')!, CJM51)
    expect(asunto.indexOf('OC: 4520202459')).toBeLessThan(asunto.indexOf('CJM51'))
    expect(asunto.indexOf('CJM51')).toBeLessThan(asunto.indexOf('SISTEMA DE EXTRACCION'))
  })

  it('no repite el código cuando está cargado como si fuera el PEP', () => {
    // Hay proyectos con `codigoPEP = "CJM51"` a falta del PEP real de Nexa.
    const asunto = asuntoDe(plantillaPorId('rfi')!, { ...CJM51, pep: 'CJM51' })
    expect(asunto).toBe('CJM51 // OC: 4520202459 // SISTEMA DE EXTRACCION DE TANQUES CABEZAS // RFI')
  })

  it('omite el PEP y la OC cuando el proyecto no los tiene', () => {
    const plantilla = plantillaPorId('rfi')!
    const asunto = asuntoDe(plantilla, {
      ...CJM51, pep: null, oc: null, proyectoCodigo: 'CJM47', proyectoNombre: 'PROYECTO SIN DATOS DE NEXA',
    })
    expect(asunto).toBe('CJM47 // PROYECTO SIN DATOS DE NEXA // RFI')
  })

  it('un solo documento nombra el documento en el asunto', () => {
    const plantilla = plantillaPorId('aprobacion')!
    const asunto = asuntoDe(plantilla, {
      ...CJM51,
      documentos: [{ codigo: 'DW-I790125081-3GYS-0240ELE0004-RB', titulo: 'Típico de montaje de instrumentos', tipo: 'DW' }],
    })
    expect(asunto).toContain('Plano - Típico de montaje de instrumentos')
  })
})

describe('cuerpos', () => {
  it('el de aprobación lista los códigos de los documentos marcados', () => {
    const plantilla = plantillaPorId('aprobacion')!
    const cuerpo = plantilla.cuerpo({
      ...CJM51,
      documentos: [
        { codigo: 'DW-I790125081-3GYS-0240ELE0004-RB', titulo: 'Típico de montaje', tipo: 'DW' },
        { codigo: 'ET-I790125081-3GYS-0240ELE0001-RB', titulo: 'Especificación de tableros', tipo: 'ET' },
      ],
    })
    expect(cuerpo).toContain('Estimado César,')
    expect(cuerpo).toContain('DW-I790125081-3GYS-0240ELE0004-RB')
    expect(cuerpo).toContain('ET-I790125081-3GYS-0240ELE0001-RB')
    expect(cuerpo).toContain('revisión y/o aprobación')
    expect(cuerpo).toContain('Ing. Jesús Mamani Velásquez')
  })

  it('lista el código antes del título, con los dos puntos alineados', () => {
    // El código va primero porque es lo que el cliente busca en su bandeja, y
    // porque así las descripciones arrancan todas en la misma columna.
    const cuerpo = plantillaPorId('aprobacion')!.cuerpo({
      ...CJM51,
      documentos: [
        { codigo: 'DW-I790126035-3GYS-0375ELE0001-RD', titulo: 'Soporte de Tablero HDPE-CONDUIT', tipo: 'DW' },
        { codigo: 'DW-I790126035-3GYS-0375ELE0002-RD', titulo: 'Bandejas FRP y Soportes - Zona Torre', tipo: 'DW' },
      ],
    })
    expect(cuerpo).toContain('• DW-I790126035-3GYS-0375ELE0001-RD  :  Soporte de Tablero HDPE-CONDUIT')
    const columnas = cuerpo
      .split('\n')
      .filter(l => l.includes('  :  '))
      .map(l => l.indexOf('  :  '))
    expect(new Set(columnas).size).toBe(1)
  })

  it('alinea aunque un documento no tenga código', () => {
    const cuerpo = plantillaPorId('aprobacion')!.cuerpo({
      ...CJM51,
      documentos: [
        { codigo: 'DW-I790126035-3GYS-0375ELE0001-RD', titulo: 'Con código', tipo: 'DW' },
        { codigo: null, titulo: 'Sin código todavía', tipo: 'DW' },
      ],
    })
    const columnas = cuerpo
      .split('\n')
      .filter(l => l.includes('  :  '))
      .map(l => l.indexOf('  :  '))
    expect(new Set(columnas).size).toBe(1)
    expect(cuerpo).toContain('(sin código)')
  })

  it('el de valorización incluye la OC, como en el correo real', () => {
    const cuerpo = plantillaPorId('valorizacion')!.cuerpo({
      ...CJM51,
      detalle: '2',
      documentos: [{ codigo: 'VL-I790125081-3GYS-0240COR0002', titulo: 'Valorización', tipo: 'VL' }],
    })
    expect(cuerpo).toContain('VL-I790125081-3GYS-0240COR0002')
    expect(cuerpo).toContain('OC 4520202459')
    expect(cuerpo).toContain('HES')
  })

  it('el RFI numera cada punto pedido', () => {
    const cuerpo = plantillaPorId('rfi')!.cuerpo({
      ...CJM51,
      detalle: 'Backup del PLC\nDirección IP del módulo\nSetpoints de alarmas',
    })
    expect(cuerpo).toContain('1. Backup del PLC')
    expect(cuerpo).toContain('2. Dirección IP del módulo')
    expect(cuerpo).toContain('3. Setpoints de alarmas')
  })

  it('sin documentos marcados lo dice en vez de dejar un hueco', () => {
    const cuerpo = plantillaPorId('aprobacion')!.cuerpo(CJM51)
    expect(cuerpo).toContain('marca los documentos')
  })

  it('un documento sin código no finge tenerlo', () => {
    const cuerpo = plantillaPorId('aprobacion')!.cuerpo({
      ...CJM51,
      documentos: [{ codigo: null, titulo: 'Plano sin codificar', tipo: 'DW' }],
    })
    expect(cuerpo).toContain('(sin código)')
  })
})

describe('enlaces', () => {
  const args = {
    para: ['cesar@nexaresources.com'],
    cc: ['heber@gyscontrol.com', 'nelson@gyscontrol.com'],
    asunto: 'P.I.7901.25.081 // OC: 4520202459 // PROYECTO // RFI',
    cuerpo: 'Estimado César,\n\nTexto del correo.',
  }

  it('mailto lleva destinatarios, copia, asunto y cuerpo', () => {
    const url = enlaceMailto(args)
    expect(url.startsWith('mailto:cesar@nexaresources.com?')).toBe(true)
    expect(url).toContain('cc=heber%40gyscontrol.com%2Cnelson%40gyscontrol.com')
    // Los espacios como %20 y no como +, que algunos clientes muestran literal.
    expect(url).not.toContain('+')
    expect(decodeURIComponent(url)).toContain('Estimado César,')
  })

  it('el de Gmail abre la ventana de redacción', () => {
    const url = enlaceGmail(args)
    expect(url).toContain('mail.google.com')
    expect(url).toContain('view=cm')
    expect(decodeURIComponent(url)).toContain('cesar@nexaresources.com')
  })

  it('no pide pantalla completa: el redactor va dentro del Gmail de siempre', () => {
    expect(enlaceGmail(args)).not.toContain('fs=1')
  })

  it('sin cuerpo no manda body, que es lo que deja a Gmail poner la firma', () => {
    const url = enlaceGmail({ para: args.para, cc: args.cc, asunto: args.asunto })
    expect(url).not.toContain('body=')
    // Lo demás sigue yendo: lo único que se cede es el cuerpo.
    expect(decodeURIComponent(url)).toContain('cesar@nexaresources.com')
    expect(decodeURIComponent(url)).toContain('RFI')
  })
})

describe('cuerpoHtmlParaPegar', () => {
  const cuerpo = plantillaPorId('aprobacion')!.cuerpo({
    ...CJM51,
    documentos: [
      { codigo: 'DW-I790126035-3GYS-0375ELE0001-RD', titulo: 'Soporte de Tablero HDPE-CONDUIT', tipo: 'DW' },
      { codigo: 'DW-I790126035-3GYS-0375ELE0003-RD', titulo: 'Tubería HDPE', tipo: 'DW' },
    ],
  })

  it('pone el código en negrita y suelta el relleno de alineación', () => {
    const html = cuerpoHtmlParaPegar(cuerpo)
    expect(html).toContain('• <strong>DW-I790126035-3GYS-0375ELE0001-RD</strong>: Soporte de Tablero HDPE-CONDUIT')
    // En la fuente proporcional de Gmail los espacios no alinean nada.
    expect(html).not.toContain('   :  ')
  })

  it('conserva el resto del texto y los saltos de línea', () => {
    const html = cuerpoHtmlParaPegar(cuerpo)
    expect(html).toContain('Estimado César,')
    expect(html).toContain('revisión y/o aprobación')
    expect(html).toContain('<br>')
  })

  it('escapa el HTML en vez de dejarlo interpretar', () => {
    const html = cuerpoHtmlParaPegar('Plano <b>falso</b> & cía')
    expect(html).toContain('&lt;b&gt;falso&lt;/b&gt;')
    expect(html).toContain('&amp;')
  })
})

describe('catálogo de plantillas', () => {
  it('no hay ids repetidos', () => {
    const ids = PLANTILLAS_CORREO.map(p => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
  it('todas producen asunto y cuerpo sin reventar con datos vacíos', () => {
    const vacio: DatosCorreo = {
      pep: null, oc: null, proyectoNombre: 'X', proyectoCodigo: 'X', documentos: [],
    }
    for (const p of PLANTILLAS_CORREO) {
      expect(typeof asuntoDe(p, vacio)).toBe('string')
      expect(p.cuerpo(vacio).length).toBeGreaterThan(20)
    }
  })
})
