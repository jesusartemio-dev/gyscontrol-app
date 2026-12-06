// src/lib/agente/models.ts
// Centralized AI model configuration — choose models by task type to optimize cost

// Los IDs van SIN sufijo de fecha: los fechados se retiran (claude-sonnet-4-5-20250929
// murió el 30-nov-2026 y tumbó todas las funciones de IA con un 404).
export const MODELS = {
  // Sonnet: $2/$10 por M tokens — razonamiento, chat, análisis de TDR
  sonnet: 'claude-sonnet-5-5',
  // Haiku: $0.10/$0.50 por M tokens — extracción estructurada, OCR, tareas simples
  haiku: 'claude-haiku-5-5',
} as const

export type AITask =
  | 'chat'              // Complex chat: TDR analysis, cotización creation, multi-tool
  | 'chat-simple'       // Simple chat: greetings, short questions, catalog lookups
  | 'excel-extraction'  // Excel CSV → JSON structured data
  | 'pdf-extraction'    // PDF proposal → JSON structured data
  | 'pdf-extraction-cotizacion' // Propuesta económica → JSON clasificado por categoría (requiere juicio semántico)
  | 'ocr'               // Receipt/invoice OCR → JSON
  | 'ssoma-iperc'       // SSOMA: matriz de riesgos IPERC (50 filas, razonamiento complejo)
  | 'ssoma-document'    // SSOMA: PETS, PAR, PLAN_EMERGENCIA (procedimientos técnicos)
  | 'ssoma-epp'         // SSOMA: MATRIZ_EPP (listas de EPP por rol, formulaico)
  | 'cronograma-planificacion-ia' // Cronograma: propuesta de zonas CON / familias PRO / cantidades sugeridas
  | 'pedido-campo'       // Foto de lista a mano / Excel → ítems de pedido urgente

const TASK_DEFAULTS: Record<AITask, string> = {
  'chat': MODELS.sonnet,
  'chat-simple': MODELS.haiku,
  'excel-extraction': MODELS.haiku,
  'pdf-extraction': MODELS.haiku,
  'pdf-extraction-cotizacion': MODELS.sonnet, // clasificación semántica de líneas equipos/servicios/gastos
  'ocr': MODELS.haiku,
  'ssoma-iperc': MODELS.sonnet,    // IPERC alto riesgo (EJECUCIÓN): Sonnet + paralelismo 3 → ~140s (override: AI_SSOMA_IPERC_MODEL)
  'ssoma-document': MODELS.sonnet, // Procedimientos técnicos de seguridad → Sonnet
  'ssoma-epp': MODELS.haiku,       // Listas de EPP por rol (referencia estándar) → Haiku
  'cronograma-planificacion-ia': MODELS.sonnet, // Agrupación de zonas/familias → razonamiento, no solo extracción
  // Sonnet y no Haiku: lo que se lee es letra manuscrita de obra, con medidas y
  // calibres donde un dígito mal leído compra el material equivocado. Es el
  // caso donde ahorrar en el modelo sale caro. (override: AI_PEDIDO_CAMPO_MODEL)
  'pedido-campo': MODELS.sonnet,
}

// Environment variable overrides (change model without redeploying)
const ENV_OVERRIDES: Record<AITask, string | undefined> = {
  'chat': process.env.AI_CHAT_MODEL,
  'chat-simple': process.env.AI_CHAT_SIMPLE_MODEL,
  'excel-extraction': process.env.AI_EXTRACT_MODEL,
  'pdf-extraction': process.env.AI_EXTRACT_MODEL,
  'pdf-extraction-cotizacion': process.env.AI_PDF_COTIZACION_MODEL,
  'ocr': process.env.AI_OCR_MODEL,
  'ssoma-iperc': process.env.AI_SSOMA_IPERC_MODEL,
  'ssoma-document': process.env.AI_SSOMA_DOCUMENT_MODEL,
  'ssoma-epp': process.env.AI_SSOMA_EPP_MODEL,
  'cronograma-planificacion-ia': process.env.AI_CRONOGRAMA_MODEL,
  'pedido-campo': process.env.AI_PEDIDO_CAMPO_MODEL,
}

/**
 * Returns the appropriate model for a given task.
 * Override via environment variables: AI_CHAT_MODEL, AI_EXTRACT_MODEL, AI_OCR_MODEL
 */
export function getModelForTask(task: AITask): string {
  return ENV_OVERRIDES[task] || TASK_DEFAULTS[task]
}

/**
 * Cuánto razona el modelo antes de contestar.
 *
 * Los modelos 5.x piensan por defecto (Sonnet arranca en `high`, Haiku en
 * `medium`) y esos tokens de razonamiento salen del MISMO `max_tokens` que la
 * respuesta: dejarlo al default haría que una extracción con 2048 tokens de
 * techo se quede sin presupuesto a mitad del JSON. Los modelos anteriores no
 * pensaban en absoluto, así que lo más parecido a como venía funcionando esto
 * —y lo más barato— es `low`, que en los modelos nuevos rinde parecido o mejor
 * que la generación anterior a tope de esfuerzo. Se sube solo donde el trabajo
 * es de criterio y no de transcripción.
 */
export type AIEffort = 'low' | 'medium' | 'high'

const TASK_EFFORT: Record<AITask, AIEffort> = {
  'chat': 'medium',                        // elige herramientas y encadena pasos
  'chat-simple': 'low',
  'excel-extraction': 'low',
  'pdf-extraction': 'low',
  'pdf-extraction-cotizacion': 'medium',   // clasificar equipos/servicios/gastos es criterio
  'ocr': 'low',
  'ssoma-iperc': 'medium',                 // matriz de riesgos: razonamiento, no transcripción
  'ssoma-document': 'medium',
  'ssoma-epp': 'low',
  'cronograma-planificacion-ia': 'medium',
  'pedido-campo': 'low',                   // transcribir letra de obra, no interpretarla
}

export function getEffortForTask(task: AITask): AIEffort {
  return TASK_EFFORT[task]
}

/**
 * Modelo + esfuerzo listos para desparramar en `messages.create`.
 * Úsalo en vez de pasar `model` suelto, así el esfuerzo nunca se olvida.
 */
export function opcionesModelo(task: AITask) {
  return { model: getModelForTask(task), output_config: { effort: getEffortForTask(task) } }
}
