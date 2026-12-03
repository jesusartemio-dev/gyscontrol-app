/**
 * Decide si un ítem de pedido es un EPP.
 *
 * Hace falta porque solo 30 de los 234 ítems de EPP de 2026 apuntan al catálogo
 * de EPP; los otros 204 se escribieron a mano como ítem genérico. Sin esto no
 * hay de dónde sacar el histórico.
 *
 * El criterio es: si apunta al catálogo, es EPP y no se discute. Si no, se mira
 * el texto — y ahí la trampa es el mundo eléctrico, que comparte vocabulario
 * con el de seguridad: «2 polos protegidos» no es un polo de trabajo, «lente de
 * color rojo» es una baliza, «cartucho» puede ser de impresora y «módulo de
 * protección RC» no protege a nadie. Por eso los descartes van primero.
 *
 * Es una propuesta, no un veredicto: la pantalla de asignación deja descartar
 * lo que no corresponda.
 */

/**
 * Lo que usa el vocabulario de seguridad y además el eléctrico.
 *
 * Van con guardas a los costados y no con `\b`: las palabras cortas se
 * esconden dentro de las largas — `rele` vive dentro de «sob**rele**ntes», que
 * sí es un EPP — y `\b` no sirve con acentos, porque para JavaScript la «é» no
 * es carácter de palabra.
 */
const DESCARTES = [
  /(?<![a-z])\d+\s*polos?(?![a-z])/i,            // «2 polos protegidos»
  /interruptor|disyuntor|termomagnetico|termomagnético|contactor/i,
  /(?<![a-z])rel[eé]s?(?![a-z])/i,
  /(?<![a-z0-9])icu(?![a-z])|\d+\s*ka(?![a-z])|(?<![a-z])v[ad]c(?![a-z])/i,
  /harmony|xvb|luminosa|baliza|impresora|panduit|biovin|rxze|vigi|bobina/i,
  /(?<![a-z])npt(?![a-z])|zincado|nec clase|boquilla mezcladora|powerpact|acti ?9/i,
  /m[oó]dulo de protecci[oó]n|circuito de protecci[oó]n/i,
]

/**
 * Las palabras que sí nombran un EPP. Van con límite de palabra para que
 * «polo» no salga de «polos» ni «traje» de «trajeta».
 */
const PALABRAS = [
  'guante', 'guantes', 'casco', 'cascos', 'barbiquejo', 'barbiquejos',
  'zapato', 'zapatos', 'botin', 'botín', 'botines', 'calzado',
  'arnes', 'arnés', 'respirador', 'respiradores', 'tyvek', 'careta', 'caretas',
  'mentonera', 'chaleco', 'chalecos', 'mameluco', 'orejera', 'orejeras', 'orejas',
  'sobrelente', 'sobrelentes', 'sobreguante', 'sobreguantes',
  'lente', 'lentes', 'gafas', 'goggle', 'rodillera', 'rodilleras',
  'escarpin', 'escarpín', 'mandil', 'uniforme', 'traje', 'trajes',
  'polo', 'polos', 'capucha', 'epp', 'epps',
  'hyflex', 'hiflex', 'microgard', 'alphatec', 'badana', 'dielectrico', 'dieléctrico',
]

/** Frases enteras: más específicas que una palabra sola. */
const FRASES = [
  'linea de vida', 'línea de vida', 'tapon auditivo', 'tapón auditivo',
  'tapones auditivos', 'cartucho gmc', 'filtro gmc', 'filtro multigas',
  'clip para guantes', 'clip guantes', 'porta guantes', 'sujeta guantes',
  'pinza porta', 'pinza sujeta', 'proteccion de pies', 'protección de pies',
  'metal fundido', 'triple proteccion', 'triple protección', 'tripe proteccion',
  'tripe protección', 'manga larga', 'punta acrilica', 'punta acrílica',
]

function normalizar(texto: string): string {
  return texto.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export function esItemEpp(descripcion: string, catalogoEppId?: string | null): boolean {
  if (catalogoEppId) return true
  if (!descripcion) return false
  if (DESCARTES.some(r => r.test(descripcion))) return false

  const t = normalizar(descripcion)
  if (FRASES.some(f => t.includes(normalizar(f)))) return true
  return PALABRAS.some(p => new RegExp(`(?<![a-z0-9])${normalizar(p)}(?![a-z0-9])`).test(t))
}
