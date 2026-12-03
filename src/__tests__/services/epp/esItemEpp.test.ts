/**
 * Los dos lados son descripciones reales de pedidos de producción: las que son
 * EPP y las eléctricas que se le parecen.
 */
import { esItemEpp } from '@/lib/epp/esItemEpp'

describe('lo que sí es EPP', () => {
  it.each([
    'Guantes Hyflex - Benjamin',
    'Casco blanco de seguridad - Claous Marrujo',
    'Zapatos 120PU ó Botin Ranger 1181005 -- talla 41  --TITO',
    'Barbiquejo MSA',
    'RESPIRADOR MEDIA CARA/MSA-Tall M__JOSETH VALVERDE',
    'TYVEK-ALPHATEC 2000-TALLA L',
    'Trajes descartables Microgard 2000  (talla: 5L y 5 M)',
    'Polo  Manga Larga  Talla M   --- ANGEL P.',
    'Lentes ALTIMTER MSA',
    'Sobrelentes MCR',
    'Careta transparente MSA',
    'Mentonera de Careta transparente MSA',
    'Guantes de Badana',
    'CARTUCHO GMC P100 (Jesus, Alejandro)',
    'Filtro GMC-P100 MSA   --ANTONY',
    'PINZA SUJETA GUANTES (Jesus,Nelson,Antony,Yony)',
    'Linea de vida retractil MSA',
    'UNIFORME TRIPE PROTECCIÓN (ANTIÁCIDO, ANTIFLAMA, DIELÉCTRICO) // ALEJANDRO PRETEL// TALLA S',
    'Camisa protección salpicaduras metal fundido - Zinc. Arco 25 cal/cm² Clase 3. REPEL-TEK (talla L)',
    'Zapatos dieléctrico con punta acrílica sin pasador - Talla 41',
    'Sobreguante de cuero para guantes aislante',
  ])('«%s»', d => expect(esItemEpp(d)).toBe(true))

  it('si apunta al catálogo de EPP no se discute, aunque el texto no diga nada', () => {
    // Pasa de verdad: el detalle quedó con el texto de riesgo del catálogo.
    expect(esItemEpp('Trabajos mecánicos', 'cat-epp-123')).toBe(true)
    expect(esItemEpp('Actividades ligera', 'cat-epp-123')).toBe(true)
    expect(esItemEpp('Para bloqueo de energía', 'cat-epp-123')).toBe(true)
  })
})

describe('lo eléctrico que se le parece', () => {
  it.each([
    'Interruptor termomagnetico Automaticos Acti 9, 2 polos protegidos',
    'INTERRUPTOR AUTOMÁTICO 40A ICU=35KA  480V 3 POLOS',
    'Mecanismo de desconexión, disyuntor, profundidad variable, 600 A, 3 polos, solo operador, para disyuntores PowerPacT D y L',
    'XVB7C25 UNIDAD LUMINOSA FIJA, HARMONY XVB7, Ø70MM, LENTE DE COLOR NARANJA',
    'MÓDULO DE PROTECCIÓN RC PARA BASE RXZE, 110–240 VAC (filtro RC de la bobina)',
    'Toma de tornillo equipada con LED y circuito de protección, 12-24 VDC',
    'Cartucho de impresora panduit',
    'MÓDULO DE PROTECCIÓN DIFERENCIAL AUXILIAR VIGI PARA',
    'TAPÓN PLG 1/2" cabeza hueca - Acero zincado - NEC Clase I, II y III',
    'CARTUCHO QUÍMICO HS-200 31.8 OZ. ATC. INCLUYE BOQUILLA MEZCLADORA',
  ])('descarta «%s»', d => expect(esItemEpp(d)).toBe(false))

  it('tampoco cuela un material cualquiera', () => {
    expect(esItemEpp('Cable NH-80 2.5mm2')).toBe(false)
    expect(esItemEpp('Tablero de distribución')).toBe(false)
    expect(esItemEpp('')).toBe(false)
  })
})
