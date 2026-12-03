/**
 * El catálogo es el real de producción (43 entradas, acá las que aparecen en
 * los pedidos) y las descripciones son las que escribió el SSOMA.
 */
import { sugerirCatalogoEpp } from '@/lib/epp/sugerirCatalogoEpp'
import type { EntradaCatalogo } from '@/lib/epp/sugerirCatalogoEpp'

const CATALOGO: EntradaCatalogo[] = [
  { id: 'hyflex', codigo: 'GUANTES HYFLEX', descripcion: 'Trabajos mecánicos', marca: 'ANSELL' },
  { id: 'instrum', codigo: 'GUANTES DE INSTRUMENTACIÓN', descripcion: 'Actividades ligera', marca: 'KIMBERLY - CLARK' },
  { id: 'cuero-am', codigo: 'GUANTE DE CUERO AMARRILLO', descripcion: 'Trabajos en mecánico', marca: 'ISM SAFETY' },
  { id: 'pvc', codigo: 'GUANTE SEG PVC RUGOSO', descripcion: 'Prevención con salpicadura con soluciones acidas', marca: 'ANSELL' },
  { id: 'dielec', codigo: 'GUANTE DIELECTRICO', descripcion: 'Guantes aislantes', marca: 'REGELTEX' },
  { id: 'sobreguante', codigo: 'SOBREGUANTE DE CUERO', descripcion: 'Accesorio para guantes aislante', marca: 'REGELTEX' },
  { id: 'barbiquejo', codigo: 'BARBIQUEJO', descripcion: 'BARBIQUEJO-ESTÁNDAR', marca: null },
  { id: 'casco-azul', codigo: 'CASCO-AZUL', descripcion: 'CASCO DE SEGURIDAD-ESTÁNDAR', marca: 'MSA' },
  { id: 'casco-blanco', codigo: 'CASCO-BLANCO', descripcion: 'CASCO DE SEGURIDAD-ESTÁNDAR', marca: 'MSA' },
  { id: 'altimeter', codigo: 'GAFAS ALTIMETER', descripcion: 'LENTES GOGGLE', marca: 'MSA' },
  { id: 'master', codigo: 'LENTES MASTER', descripcion: 'LENTES GOGGLE', marca: 'MSA' },
  { id: 'hydroblast', codigo: 'LENTES HYDROBLAST-2', descripcion: 'LENTES GOGGLE', marca: 'MCR' },
  { id: 'calzado', codigo: 'CALZADO -120 PU', descripcion: 'Protección de pies', marca: null },
  { id: 'respirador', codigo: 'RESPIRADOR MEDIA CARA', descripcion: 'Protección ante inhalación de particulas', marca: 'MSA' },
  { id: 'fullface', codigo: 'RESPIRADOR FULL FACE', descripcion: 'Protección ante inhalación de material particulado', marca: 'MSA' },
  { id: 'tapon', codigo: 'TAPON AUDITIVO', descripcion: 'Tapones auditivos con cordón trenzado', marca: 'CLUTE' },
  { id: 'orejas', codigo: 'OREJAS', descripcion: 'PROTECTOR DE OIDO PARA CASCO', marca: 'MSA' },
  { id: 'tyvek2000', codigo: 'TYVEK-ALPHATEC 2000', descripcion: 'Traje descartable impermeable a liquidos y particulas', marca: 'ANSELL' },
  { id: 'traje3en1', codigo: 'TRAJE 3 EN 1', descripcion: 'Protección amtíacifo, antiflama y dielectrico', marca: 'OBL ASOCIADOS' },
  { id: 'camisa-mf', codigo: 'CAMISA-METAL-FUNDIDO', descripcion: 'Camisa protección salpicaduras metal fundido', marca: 'REPEL-TEK' },
  { id: 'rodillera', codigo: 'RODILLERA', descripcion: 'Protección a impactos y cortes', marca: 'STEELPRO' },
]

const sugerir = (d: string) => sugerirCatalogoEpp(d, CATALOGO)

describe('empareja el texto libre con el SKU', () => {
  it.each([
    ['Guantes Hyflex', 'hyflex'],
    ['GUANTES HYFLEX_Alejandro Pretel y Edy Aguilar', 'hyflex'],
    ['Guantes de instrumentación', 'instrum'],
    ['Guantes Instrumentación de KimberlyKlar talla8', 'instrum'],
    ['Barbiquejo MSA', 'barbiquejo'],
    ['Barbiquejo   -- JAVIER', 'barbiquejo'],
    ['Casco blanco  - Nelson Llontop', 'casco-blanco'],
    ['Casco azul MSA,   ---  ANTONY VALENTE', 'casco-azul'],
    ['Lentes Altimeter MSA  -- JAVIER', 'altimeter'],
    ['Lentes MASTER MSA - ALONSO', 'master'],
    ['LENTES GOGGLE MCR_Benjamin', 'hydroblast'],
    ['Tapones auditivos', 'tapon'],
    ['RESPIRADOR MEDIA CARA/MSA-Tall M__JOSETH VALVERDE', 'respirador'],
    ['TYVEK-ALPHATEC 2000-TALLA L', 'tyvek2000'],
    ['Traje triple protección (3 en 1) - Talla S - Anthony', 'traje3en1'],
    ['CALZADO -120 PU-Talla 40_JOSETH VALVERDE', 'calzado'],
    ['Guantes de seg PVC Rugoso Azul EDGE 14-663', 'pvc'],
    ['Sobreguante de cuero para guantes aislante', 'sobreguante'],
    ['Camisa protección salpicaduras metal fundido - Zinc. Arco 25 cal/cm² Clase 3. REPEL-TEK (talla L)', 'camisa-mf'],
  ])('«%s» → %s', (texto, id) => {
    expect(sugerir(texto)?.catalogoEppId).toBe(id)
  })
})

describe('aguanta los typos que están en los datos', () => {
  it('«Hiflex» por «HYFLEX»', () => {
    expect(sugerir('Guantes Hiflex   -- ANTONY')?.catalogoEppId).toBe('hyflex')
  })

  it('«ALTIMTER» por «ALTIMETER»', () => {
    expect(sugerir('Lentes ALTIMTER MSA')?.catalogoEppId).toBe('altimeter')
  })

  it('singular contra plural', () => {
    expect(sugerir('Guante dielectrico')?.catalogoEppId).toBe('dielec')
  })
})

describe('no fuerza un emparejamiento que no existe', () => {
  it.each([
    'Guantes de Badana',
    'Sobrelentes MCR',
    'Linternas de Cascos',
    'Trajes descartables Microgard 2000  (talla: 5L y 5 M)',
  ])('deja «%s» sin sugerencia, para que lo elija el SSOMA', texto => {
    const s = sugerir(texto)
    // O no sugiere, o lo hace con un puntaje que la pantalla muestra como flojo.
    expect(s === null || s.puntaje < 0.75).toBe(true)
  })

  it('con texto sin palabras útiles devuelve null', () => {
    expect(sugerir('de la y para')).toBeNull()
    expect(sugerir('')).toBeNull()
  })

  it('distingue los dos respiradores, que comparten casi todo el nombre', () => {
    expect(sugerir('RESPIRADOR FULL FACE MSA')?.catalogoEppId).toBe('fullface')
    expect(sugerir('Respirador media cara talla L')?.catalogoEppId).toBe('respirador')
  })

  it('distingue los tres lentes por su modelo', () => {
    expect(sugerir('Sobre Lentes MASTER MSA o MCR- para Benjamin')?.catalogoEppId).toBe('master')
    expect(sugerir('LENTES HYDROBLAST-2 MCR')?.catalogoEppId).toBe('hydroblast')
  })
})
