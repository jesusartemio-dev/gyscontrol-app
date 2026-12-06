/**
 * Lee una lista de materiales de campo y la convierte en líneas estructuradas.
 *
 * Acepta lo que el personal tiene a mano: una foto del cuaderno, una captura
 * de WhatsApp, un PDF o un Excel. Lo que NO hace es emparejar con el catálogo
 * —eso se resuelve en código, ver `matchCatalogo.ts`— ni crear nada.
 *
 * El Excel no va al modelo como archivo: se pasa a texto con SheetJS y se
 * manda el texto, que es mucho más barato y más fiable que pedirle a un modelo
 * que interprete celdas. La foto y el PDF sí van al modelo, porque leer letra
 * manuscrita es precisamente lo que no se puede hacer en código.
 */

import Anthropic from '@anthropic-ai/sdk'
import * as XLSX from 'xlsx'
import { getModelForTask } from '@/lib/agente/models'
import { trackUsage } from '@/lib/agente/usageTracker'
import type { LineaExtraida } from './matchCatalogo'

export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const
export const TIPOS_EXCEL = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
] as const
export const TIPO_PDF = 'application/pdf'

/** 20 MB es el techo de Claude Vision; una foto de celular pesa mucho menos. */
export const MAX_TAMANO = 20 * 1024 * 1024

type TipoImagen = (typeof TIPOS_IMAGEN)[number]

export type FuenteArchivo = 'imagen' | 'pdf' | 'excel'

export function clasificarArchivo(mime: string, nombre: string): FuenteArchivo | null {
  if ((TIPOS_IMAGEN as readonly string[]).includes(mime)) return 'imagen'
  if (mime === TIPO_PDF) return 'pdf'
  if ((TIPOS_EXCEL as readonly string[]).includes(mime)) return 'excel'
  // Algunos navegadores de Android mandan los .xlsx como octet-stream.
  if (/\.(xlsx|xlsm|xls|csv)$/i.test(nombre)) return 'excel'
  return null
}

const SYSTEM_PROMPT = `Eres un asistente que transcribe pedidos de materiales de obra para una empresa peruana de instalaciones eléctricas e instrumentación industrial (GYS).

Recibes una lista de materiales escrita por personal de campo: puede ser una foto de una hoja de cuaderno escrita a mano, una pizarra, una captura de pantalla de WhatsApp, un PDF o el texto de un Excel. Tu única tarea es TRANSCRIBIR lo que pide, línea por línea.

Para cada ítem pedido devuelve:
- descripcion: lo que pide, lo más completo que se lea. Conserva medidas, calibres, tensiones y marcas EXACTAMENTE como están escritos (3/4", 16mm2, AWG 12, 220V). Son lo que distingue un material de otro.
- cantidad: número. Si no se indica cantidad, usa 1.
- unidad: la unidad si se lee (und, m, rollo, caja, kg, gl, juego). null si no aparece.
- marca: la marca si se menciona (Schneider, Bticino, Indeco, 3M...). null si no.
- codigo: solo si la lista trae un código o part number explícito. null si no. NO lo inventes ni lo deduzcas.
- confianzaLectura: "alta" si la línea se lee sin dudas; "media" si alguna palabra es dudosa; "baja" si estás adivinando parte del texto.

Reglas que importan:
- Transcribe, no interpretes. Si dice "cable vulcanizado 3x16" no lo "corrijas" a un producto de catálogo.
- NO inventes ítems que no están en la lista. NO completes la lista con lo que "suele pedirse".
- Si una palabra es ilegible, escribe lo que alcances y marca confianzaLectura "baja". Es mejor una línea dudosa marcada como dudosa que una línea inventada.
- Expande abreviaturas de obra solo cuando son inequívocas: "cj" → caja, "tub" → tubo, "mts" → metros, "u" o "und" → unidad.
- Ignora encabezados, firmas, fechas, nombres de personas, números de página y notas que no son materiales.
- Si en la imagen no hay ninguna lista de materiales, devuelve un array vacío.
- Una línea que pide varias cosas ("2 cajas y 3 tubos") se separa en dos ítems.

Devuelve ÚNICAMENTE un JSON array válido, sin markdown, sin backticks, sin texto antes o después.`

const FORMATO = `Devuelve SOLO este JSON array:
[{ "descripcion": "...", "cantidad": number, "unidad": "..."|null, "marca": "..."|null, "codigo": "..."|null, "confianzaLectura": "alta"|"media"|"baja" }]`

export interface ResultadoExtraccion {
  lineas: LineaExtraida[]
  modelo: string
  fuente: FuenteArchivo
  /** Texto del Excel que se le mandó al modelo. Solo para depurar. */
  textoPlano?: string
}

// ── Parseo tolerante ─────────────────────────────────────────

function parsearRespuesta(texto: string): LineaExtraida[] {
  let limpio = texto.trim()
  if (limpio.startsWith('```')) {
    limpio = limpio.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')
  }
  // Si el modelo acompañó el JSON con una frase, rescata el array.
  if (!limpio.startsWith('[')) {
    const desde = limpio.indexOf('[')
    const hasta = limpio.lastIndexOf(']')
    if (desde !== -1 && hasta > desde) limpio = limpio.slice(desde, hasta + 1)
  }

  let crudo: unknown
  try {
    crudo = JSON.parse(limpio)
  } catch {
    throw new Error(`No se pudo interpretar la respuesta de la IA: ${texto.slice(0, 200)}`)
  }
  if (!Array.isArray(crudo)) {
    throw new Error('La IA no devolvió una lista de ítems')
  }

  const niveles = ['alta', 'media', 'baja'] as const
  return crudo
    .map((item): LineaExtraida | null => {
      const r = (item ?? {}) as Record<string, unknown>
      const descripcion = String(r.descripcion ?? '').trim()
      if (!descripcion) return null

      const cantidadCruda = typeof r.cantidad === 'number'
        ? r.cantidad
        : parseFloat(String(r.cantidad ?? '').replace(',', '.'))
      // Una cantidad ilegible o absurda no debe bloquear la línea: entra en 1 y
      // la persona la corrige en la pantalla de revisión.
      const cantidad = Number.isFinite(cantidadCruda) && cantidadCruda > 0 ? cantidadCruda : 1

      const texto = (v: unknown) => {
        const s = String(v ?? '').trim()
        return s && s.toLowerCase() !== 'null' ? s : null
      }

      return {
        descripcion,
        cantidad,
        unidad: texto(r.unidad),
        marca: texto(r.marca),
        codigo: texto(r.codigo),
        confianzaLectura: niveles.includes(r.confianzaLectura as 'alta')
          ? (r.confianzaLectura as 'alta' | 'media' | 'baja')
          : 'media',
      }
    })
    .filter((l): l is LineaExtraida => l !== null)
}

// ── Excel → texto ────────────────────────────────────────────

/**
 * Pasa el libro a texto delimitado. Manda todas las hojas con nombre porque en
 * campo la lista aparece en cualquiera, y se recorta por hoja para que un
 * Excel con miles de filas no desborde el contexto.
 */
export function excelATexto(buffer: Buffer, maxFilasPorHoja = 300): string {
  const libro = XLSX.read(buffer, { type: 'buffer' })
  const partes: string[] = []

  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre]
    if (!hoja) continue
    const filas = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, blankrows: false })
    if (filas.length === 0) continue

    const recortadas = filas.slice(0, maxFilasPorHoja)
    const cuerpo = recortadas
      .map(fila =>
        (fila as unknown[])
          .map(c => (c === null || c === undefined ? '' : String(c).replace(/\s+/g, ' ').trim()))
          .join(' | ')
          .trim(),
      )
      .filter(l => l.replace(/\|/g, '').trim().length > 0)
      .join('\n')

    if (!cuerpo) continue
    const aviso = filas.length > maxFilasPorHoja
      ? `\n[... ${filas.length - maxFilasPorHoja} filas más, no incluidas]`
      : ''
    partes.push(`### Hoja: ${nombre}\n${cuerpo}${aviso}`)
  }

  return partes.join('\n\n')
}

// ── Entrada principal ────────────────────────────────────────

export interface OpcionesExtraccion {
  buffer: Buffer
  mime: string
  nombre: string
  fuente: FuenteArchivo
  userId: string
}

export async function extraerItemsPedido(opts: OpcionesExtraccion): Promise<ResultadoExtraccion> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY no configurada')

  const client = new Anthropic({ apiKey })
  const modelo = getModelForTask('pedido-campo')

  const contenido: Anthropic.Messages.ContentBlockParam[] = []
  let textoPlano: string | undefined

  if (opts.fuente === 'imagen') {
    contenido.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: opts.mime as TipoImagen,
        data: opts.buffer.toString('base64'),
      },
    })
    contenido.push({ type: 'text', text: `Transcribe la lista de materiales de esta imagen.\n\n${FORMATO}` })
  } else if (opts.fuente === 'pdf') {
    contenido.push({
      type: 'document',
      source: {
        type: 'base64',
        media_type: 'application/pdf',
        data: opts.buffer.toString('base64'),
      },
    })
    contenido.push({ type: 'text', text: `Transcribe la lista de materiales de este PDF.\n\n${FORMATO}` })
  } else {
    textoPlano = excelATexto(opts.buffer)
    if (!textoPlano.trim()) throw new Error('El archivo no tiene filas legibles')
    contenido.push({
      type: 'text',
      text: `Transcribe la lista de materiales de este Excel (archivo "${opts.nombre}"):\n\n${textoPlano}\n\n${FORMATO}`,
    })
  }

  const inicio = Date.now()
  const respuesta = await client.messages.create({
    model: modelo,
    max_tokens: 8192,
    output_config: { effort: 'low' as const },
    // El system se cachea: en campo se suben varias fotos seguidas del mismo pedido.
    system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: contenido }],
  })

  const bloque = respuesta.content.find(c => c.type === 'text')
  const texto = bloque && bloque.type === 'text' ? bloque.text : ''

  trackUsage({
    userId: opts.userId,
    tipo: 'pedido-desde-archivo',
    modelo,
    tokensInput: respuesta.usage.input_tokens,
    tokensOutput: respuesta.usage.output_tokens,
    tokensCacheCreation: respuesta.usage.cache_creation_input_tokens ?? 0,
    tokensCacheRead: respuesta.usage.cache_read_input_tokens ?? 0,
    duracionMs: Date.now() - inicio,
    metadata: { fuente: opts.fuente, nombre: opts.nombre, bytes: opts.buffer.length },
  })

  return { lineas: parsearRespuesta(texto), modelo, fuente: opts.fuente, textoPlano }
}
