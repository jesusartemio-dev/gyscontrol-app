// src/lib/agente/usageTracker.ts
// Tracks AI API usage (tokens, cost) per call for monitoring and cost control

import { prisma } from '@/lib/prisma'

// ── Cost tables (USD per 1M tokens) ──────────────────────
// Anthropic prompt caching:
//   - cache writes cost 1.25x del input base
//   - cache reads cost 0.10x del input base (90% mas barato)

const CACHE_WRITE_MULTIPLIER = 1.25
const CACHE_READ_MULTIPLIER = 0.10

const MODEL_COSTS: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-5': { input: 2.0, output: 10.0 },
  'claude-haiku-5-5': { input: 0.10, output: 0.50 },
  'claude-opus-5-5': { input: 4.0, output: 20.0 },
  // Retirados: quedan para que el histórico de /admin/uso-ia siga cuadrando.
  'claude-sonnet-4-5-20250929': { input: 3.0, output: 15.0 },
  'claude-haiku-4-5-20251001': { input: 0.80, output: 4.0 },
}

const DEFAULT_COST = { input: 2.0, output: 10.0 } // Si no se conoce, se asume Sonnet

export function calculateCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cacheCreationTokens: number = 0,
  cacheReadTokens: number = 0,
): number {
  const costs = MODEL_COSTS[model] || DEFAULT_COST
  return (
    inputTokens * costs.input +
    cacheCreationTokens * costs.input * CACHE_WRITE_MULTIPLIER +
    cacheReadTokens * costs.input * CACHE_READ_MULTIPLIER +
    outputTokens * costs.output
  ) / 1_000_000
}

// ── Track usage (fire-and-forget) ─────────────────────────

export interface TrackUsageParams {
  userId: string
  tipo: string
  modelo: string
  /** Tokens "frescos" (no leídos ni escritos al cache) */
  tokensInput: number
  tokensOutput: number
  /** Tokens escritos al cache de prompts (cuestan 1.25x del input base) */
  tokensCacheCreation?: number
  /** Tokens leídos del cache de prompts (cuestan 0.10x del input base) */
  tokensCacheRead?: number
  conversacionId?: string | null
  duracionMs?: number
  metadata?: Record<string, unknown>
}

/**
 * Records an AI API call to the database.
 * Runs async without blocking — errors are logged but never thrown.
 */
export function trackUsage(params: TrackUsageParams): void {
  const cacheCreation = params.tokensCacheCreation ?? 0
  const cacheRead = params.tokensCacheRead ?? 0
  const costoEstimado = calculateCost(
    params.modelo,
    params.tokensInput,
    params.tokensOutput,
    cacheCreation,
    cacheRead,
  )

  // Fire and forget — don't await, don't block
  prisma.agenteUsage
    .create({
      data: {
        userId: params.userId,
        tipo: params.tipo,
        modelo: params.modelo,
        tokensInput: params.tokensInput,
        tokensOutput: params.tokensOutput,
        tokensCacheCreation: cacheCreation,
        tokensCacheRead: cacheRead,
        costoEstimado,
        conversacionId: params.conversacionId ?? undefined,
        duracionMs: params.duracionMs ?? undefined,
        metadata: params.metadata ?? undefined,
      },
    })
    .catch((err) => {
      console.error('[usageTracker] Failed to record usage:', err)
    })
}

export interface TrackErrorParams {
  userId: string
  tipo: string
  modelo: string
  duracionMs?: number
  metadata?: Record<string, unknown>
}

/**
 * Records a failed AI API call (tokens = 0, cost = 0).
 * Fire-and-forget — never throws.
 */
export function trackUsageError(params: TrackErrorParams): void {
  prisma.agenteUsage
    .create({
      data: {
        userId: params.userId,
        tipo: params.tipo,
        modelo: params.modelo,
        tokensInput: 0,
        tokensOutput: 0,
        costoEstimado: 0,
        duracionMs: params.duracionMs,
        metadata: { error: true, ...params.metadata },
      },
    })
    .catch((err) => {
      console.error('[usageTracker] Failed to record error:', err)
    })
}

/**
 * Like trackUsage but awaits the insert and returns the created record's ID.
 * Use when the caller needs to link the usage record to another entity
 * (e.g. SsomaDocumento.agenteUsageId). Throws on database error.
 */
export async function trackUsageAndGetId(params: TrackUsageParams): Promise<string> {
  const cacheCreation = params.tokensCacheCreation ?? 0
  const cacheRead = params.tokensCacheRead ?? 0
  const costoEstimado = calculateCost(
    params.modelo,
    params.tokensInput,
    params.tokensOutput,
    cacheCreation,
    cacheRead,
  )

  const record = await prisma.agenteUsage.create({
    data: {
      userId: params.userId,
      tipo: params.tipo,
      modelo: params.modelo,
      tokensInput: params.tokensInput,
      tokensOutput: params.tokensOutput,
      tokensCacheCreation: cacheCreation,
      tokensCacheRead: cacheRead,
      costoEstimado,
      conversacionId: params.conversacionId ?? undefined,
      duracionMs: params.duracionMs ?? undefined,
      metadata: params.metadata ?? undefined,
    },
    select: { id: true },
  })
  return record.id
}

// ── Monthly usage limit check ────────────────────────────

const DEFAULT_MONTHLY_LIMIT_USD = 25

async function getMonthlyLimit(): Promise<number> {
  try {
    const config = await prisma.configuracionGeneral.findUnique({
      where: { id: 'default' },
      select: { agenteLimiteMensualUsd: true },
    })
    if (config?.agenteLimiteMensualUsd && config.agenteLimiteMensualUsd > 0) {
      return config.agenteLimiteMensualUsd
    }
  } catch {
    // Fallback to env var or default
  }
  const envLimit = process.env.AGENTE_LIMITE_MENSUAL_USD
  if (envLimit) {
    const parsed = parseFloat(envLimit)
    if (!isNaN(parsed) && parsed > 0) return parsed
  }
  return DEFAULT_MONTHLY_LIMIT_USD
}

export interface MonthlyUsage {
  costoTotal: number
  llamadasTotal: number
  limiteMensual: number
  porcentajeUsado: number
  /**
   * Tendencia vs mes anterior en el mismo rango de días (día 1 al día actual).
   * Ausente cuando no aplica (ej. consultas históricas) — la versión per-user
   * no la calcula hoy.
   */
  tendencia?: {
    /** Costo del mes anterior cubriendo del día 1 al mismo día del mes actual */
    costoMesAnteriorMismoRango: number
    /** Cambio porcentual; null si el mes anterior no tuvo gasto (división por cero) */
    cambioPorcentaje: number | null
    /** Mes anterior en formato YYYY-MM (para que la UI lo formatee) */
    mesAnterior: string
  }
}

/**
 * Gets the current month's total IA usage cost for a specific user.
 * Counts every tracked tipo (chat, ocr, excel, pdf, scan, import-catalogo, etc.)
 * — the monthly limit is a global IA budget, not a chat-only cap.
 */
export async function getMonthlyUsage(userId: string): Promise<MonthlyUsage> {
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)

  const [result, limiteMensual] = await Promise.all([
    prisma.agenteUsage.aggregate({
      where: {
        userId,
        createdAt: { gte: monthStart },
      },
      _sum: { costoEstimado: true },
      _count: true,
    }),
    getMonthlyLimit(),
  ])

  const costoTotal = result._sum.costoEstimado ?? 0

  return {
    costoTotal: Math.round(costoTotal * 1000) / 1000,
    llamadasTotal: result._count,
    limiteMensual,
    porcentajeUsado: limiteMensual > 0
      ? Math.round((costoTotal / limiteMensual) * 1000) / 10
      : 0,
  }
}

/**
 * Gets total monthly usage across ALL users (company-wide limit).
 * Counts every tracked tipo so the cap reflects the full IA spend.
 * Incluye `tendencia` con la comparación contra el mismo rango de días del
 * mes anterior — útil para detectar aceleración antes de llegar al cap.
 */
export async function getCompanyMonthlyUsage(): Promise<MonthlyUsage> {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() // 0-indexed
  const dayOfMonth = now.getDate()

  const monthStart = new Date(year, month, 1)

  // Mes anterior, mismo rango: [primer día, día actual + 1) — clamp al último día
  // del mes anterior si éste tiene menos días que el actual.
  const prevMonthStart = new Date(year, month - 1, 1)
  const lastDayPrevMonth = new Date(year, month, 0).getDate()
  const prevMonthEndDay = Math.min(dayOfMonth, lastDayPrevMonth)
  const prevMonthRangeEnd = new Date(year, month - 1, prevMonthEndDay + 1)

  const [current, prevSameRange, limiteMensual] = await Promise.all([
    prisma.agenteUsage.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { costoEstimado: true },
      _count: true,
    }),
    prisma.agenteUsage.aggregate({
      where: { createdAt: { gte: prevMonthStart, lt: prevMonthRangeEnd } },
      _sum: { costoEstimado: true },
    }),
    getMonthlyLimit(),
  ])

  const costoTotal = current._sum.costoEstimado ?? 0
  const costoMesAnteriorMismoRango = prevSameRange._sum.costoEstimado ?? 0

  // Cambio porcentual: si el mes anterior tuvo $0, no es comparable
  let cambioPorcentaje: number | null = null
  if (costoMesAnteriorMismoRango > 0) {
    const pct = ((costoTotal - costoMesAnteriorMismoRango) / costoMesAnteriorMismoRango) * 100
    cambioPorcentaje = Math.round(pct * 10) / 10
  }

  // YYYY-MM del mes anterior (handle wrap a diciembre del año previo)
  const prevDate = new Date(year, month - 1, 1)
  const mesAnterior = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`

  return {
    costoTotal: Math.round(costoTotal * 1000) / 1000,
    llamadasTotal: current._count,
    limiteMensual,
    porcentajeUsado: limiteMensual > 0
      ? Math.round((costoTotal / limiteMensual) * 1000) / 10
      : 0,
    tendencia: {
      costoMesAnteriorMismoRango: Math.round(costoMesAnteriorMismoRango * 1000) / 1000,
      cambioPorcentaje,
      mesAnterior,
    },
  }
}

// ── Query usage stats ────────────────────────────────────

export type UsagePeriod = 'hoy' | 'semana' | 'mes'

function getPeriodStart(period: UsagePeriod): Date {
  const now = new Date()
  switch (period) {
    case 'hoy': {
      const d = new Date(now)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case 'semana': {
      const d = new Date(now)
      d.setDate(d.getDate() - 7)
      d.setHours(0, 0, 0, 0)
      return d
    }
    case 'mes': {
      const d = new Date(now)
      d.setDate(1)
      d.setHours(0, 0, 0, 0)
      return d
    }
  }
}

export interface UsageStats {
  resumen: {
    costoTotal: number
    llamadasTotal: number
    tokensInputTotal: number
    tokensOutputTotal: number
    /** Tokens escritos al cache (1.25x base input) */
    tokensCacheCreationTotal: number
    /** Tokens leidos del cache (0.10x base input) */
    tokensCacheReadTotal: number
    /**
     * Costo USD que se hubiera pagado SIN caching (todos los cache reads
     * cobrados a precio de input normal). Permite calcular el ahorro.
     */
    costoSinCache: number
  }
  /**
   * Daily totals + per-tipo breakdown (so the UI can render a stacked bar
   * without re-querying). `porTipo` keys are the raw `tipo` codes; consumers
   * map them to friendly labels via `getTipoInfo`.
   */
  porDia: Array<{
    fecha: string
    costo: number
    llamadas: number
    porTipo: Record<string, number>
  }>
  porTipo: Array<{
    tipo: string
    costo: number
    llamadas: number
    tokensInput: number
    tokensOutput: number
    /** Promedio de duración en ms (null si ningún registro tenía duracionMs) */
    duracionMsPromedio: number | null
    /** Costo / llamada para esta herramienta */
    costoPromedio: number
    /** Modelos usados por este tipo, con su conteo y costo. Friendly name (Sonnet/Haiku). */
    modelos: Record<string, { llamadas: number; costo: number }>
  }>
  porModelo: Array<{ modelo: string; costo: number; llamadas: number }>
  porUsuario: Array<{ userId: string; nombre: string; costo: number; llamadas: number }>
}

export async function getUsageStats(
  period: UsagePeriod,
  userId?: string,
  /** Optional YYYY-MM to query a specific month instead of the current period */
  mes?: string
): Promise<UsageStats> {
  let since: Date
  let until: Date | undefined

  if (mes && /^\d{4}-\d{2}$/.test(mes)) {
    const [year, month] = mes.split('-').map(Number)
    since = new Date(year, month - 1, 1)
    until = new Date(year, month, 1) // first day of next month
  } else {
    since = getPeriodStart(period)
  }

  const createdAtFilter: Record<string, unknown> = { gte: since }
  if (until) createdAtFilter.lt = until

  const where: Record<string, unknown> = { createdAt: createdAtFilter }
  if (userId) where.userId = userId

  // All records in period
  const records = await prisma.agenteUsage.findMany({
    where,
    select: {
      tipo: true,
      modelo: true,
      tokensInput: true,
      tokensOutput: true,
      tokensCacheCreation: true,
      tokensCacheRead: true,
      costoEstimado: true,
      duracionMs: true,
      createdAt: true,
      userId: true,
    },
    orderBy: { createdAt: 'asc' },
  })

  // Resumen
  const resumen = {
    costoTotal: 0,
    llamadasTotal: records.length,
    tokensInputTotal: 0,
    tokensOutputTotal: 0,
    tokensCacheCreationTotal: 0,
    tokensCacheReadTotal: 0,
    costoSinCache: 0,
  }
  for (const r of records) {
    resumen.costoTotal += r.costoEstimado
    resumen.tokensInputTotal += r.tokensInput
    resumen.tokensOutputTotal += r.tokensOutput
    resumen.tokensCacheCreationTotal += r.tokensCacheCreation
    resumen.tokensCacheReadTotal += r.tokensCacheRead
    // Costo hipotetico sin cache: cada cache read a precio de input normal,
    // y los cache writes pagan input plano (no el 1.25x)
    const costs = MODEL_COSTS[r.modelo] || DEFAULT_COST
    const totalInputEquivalent = r.tokensInput + r.tokensCacheCreation + r.tokensCacheRead
    resumen.costoSinCache +=
      (totalInputEquivalent * costs.input + r.tokensOutput * costs.output) / 1_000_000
  }
  resumen.costoTotal = Math.round(resumen.costoTotal * 1000) / 1000
  resumen.costoSinCache = Math.round(resumen.costoSinCache * 1000) / 1000

  // Por día (con breakdown por tipo para stacked chart)
  const dayMap = new Map<string, { costo: number; llamadas: number; porTipo: Record<string, number> }>()
  for (const r of records) {
    const fecha = r.createdAt.toISOString().split('T')[0]
    const entry = dayMap.get(fecha) || { costo: 0, llamadas: 0, porTipo: {} }
    entry.costo += r.costoEstimado
    entry.llamadas += 1
    entry.porTipo[r.tipo] = (entry.porTipo[r.tipo] ?? 0) + r.costoEstimado
    dayMap.set(fecha, entry)
  }
  const porDia = Array.from(dayMap.entries())
    .map(([fecha, v]) => ({
      fecha,
      costo: Math.round(v.costo * 1000) / 1000,
      llamadas: v.llamadas,
      porTipo: Object.fromEntries(
        Object.entries(v.porTipo).map(([tipo, c]) => [tipo, Math.round(c * 1000) / 1000])
      ),
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))

  // Por tipo (con tokens, duracion promedio y breakdown de modelos)
  interface TipoAcc {
    costo: number
    llamadas: number
    tokensInput: number
    tokensOutput: number
    duracionMsTotal: number
    duracionMsCount: number
    modelos: Map<string, { llamadas: number; costo: number }>
  }
  const tipoMap = new Map<string, TipoAcc>()
  for (const r of records) {
    let entry = tipoMap.get(r.tipo)
    if (!entry) {
      entry = {
        costo: 0,
        llamadas: 0,
        tokensInput: 0,
        tokensOutput: 0,
        duracionMsTotal: 0,
        duracionMsCount: 0,
        modelos: new Map(),
      }
      tipoMap.set(r.tipo, entry)
    }
    entry.costo += r.costoEstimado
    entry.llamadas += 1
    entry.tokensInput += r.tokensInput
    entry.tokensOutput += r.tokensOutput
    // duracion no siempre se registra (campo opcional en el schema)
    if (r.duracionMs != null) {
      entry.duracionMsTotal += r.duracionMs
      entry.duracionMsCount += 1
    }
    const friendly = r.modelo.includes('haiku') ? 'Haiku' : r.modelo.includes('sonnet') ? 'Sonnet' : r.modelo
    const m = entry.modelos.get(friendly) ?? { llamadas: 0, costo: 0 }
    m.llamadas += 1
    m.costo += r.costoEstimado
    entry.modelos.set(friendly, m)
  }
  const porTipo = Array.from(tipoMap.entries())
    .map(([tipo, v]) => ({
      tipo,
      costo: Math.round(v.costo * 1000) / 1000,
      llamadas: v.llamadas,
      tokensInput: v.tokensInput,
      tokensOutput: v.tokensOutput,
      duracionMsPromedio: v.duracionMsCount > 0
        ? Math.round(v.duracionMsTotal / v.duracionMsCount)
        : null,
      costoPromedio: v.llamadas > 0
        ? Math.round((v.costo / v.llamadas) * 10000) / 10000
        : 0,
      modelos: Object.fromEntries(
        Array.from(v.modelos.entries()).map(([m, x]) => [
          m,
          { llamadas: x.llamadas, costo: Math.round(x.costo * 1000) / 1000 },
        ])
      ),
    }))
    .sort((a, b) => b.costo - a.costo)

  // Por modelo (friendly name)
  const modeloMap = new Map<string, { costo: number; llamadas: number }>()
  for (const r of records) {
    const friendlyName = r.modelo.includes('haiku') ? 'Haiku' : r.modelo.includes('sonnet') ? 'Sonnet' : r.modelo
    const entry = modeloMap.get(friendlyName) || { costo: 0, llamadas: 0 }
    entry.costo += r.costoEstimado
    entry.llamadas += 1
    modeloMap.set(friendlyName, entry)
  }
  const porModelo = Array.from(modeloMap.entries())
    .map(([modelo, v]) => ({ modelo, costo: Math.round(v.costo * 1000) / 1000, llamadas: v.llamadas }))
    .sort((a, b) => b.costo - a.costo)

  // Por usuario — fetch names
  const userMap = new Map<string, { costo: number; llamadas: number }>()
  for (const r of records) {
    const entry = userMap.get(r.userId) || { costo: 0, llamadas: 0 }
    entry.costo += r.costoEstimado
    entry.llamadas += 1
    userMap.set(r.userId, entry)
  }
  const userIds = Array.from(userMap.keys())
  const users = userIds.length > 0
    ? await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, name: true, email: true },
      })
    : []
  const userNameMap = new Map(users.map((u) => [u.id, u.name || u.email || u.id]))
  const porUsuario = Array.from(userMap.entries())
    .map(([uid, v]) => ({
      userId: uid,
      nombre: userNameMap.get(uid) || uid,
      costo: Math.round(v.costo * 1000) / 1000,
      llamadas: v.llamadas,
    }))
    .sort((a, b) => b.costo - a.costo)

  return { resumen, porDia, porTipo, porModelo, porUsuario }
}
