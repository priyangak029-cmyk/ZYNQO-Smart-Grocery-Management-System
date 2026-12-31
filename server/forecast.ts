import { GoogleGenAI } from '@google/genai';
import { db } from './db.ts';

export type ForecastUrgency = 'out_of_stock' | 'critical' | 'high' | 'medium' | 'healthy' | 'slow_mover';

export interface VelocityForecastItem {
  product_id: number;
  product_code: string;
  name: string;
  category: string;
  supplier: string;
  unit: string;
  current_stock: number;
  low_stock_limit: number;
  expiry_date: string;
  days_until_expiry: number | null;
  units_sold: number;
  daily_velocity: number;
  stock_runway_days: number | null;
  recommended_reorder_qty: number;
  urgency: ForecastUrgency;
  expiry_risk_warning: string | null;
  selling_price: number;
  purchase_price?: number;
  estimated_reorder_cost?: number;
  capital_tied_up_cost?: number;
}

export interface VelocityForecastResponse {
  meta: {
    as_of_date: string;
    lookback_days: number;
    observation_days: number;
    coverage_days: number;
    safety_days: number;
    bills_analyzed: number;
    role: 'owner' | 'employee';
    currency_symbol: string;
  };
  summary: {
    total_skus: number;
    out_of_stock_count: number;
    critical_count: number;
    high_risk_count: number;
    at_risk_total: number;
    slow_mover_count: number;
    total_reorder_units: number;
    estimated_reorder_budget?: number;
  };
  items: VelocityForecastItem[];
}

export interface AiForecastInsight {
  generated_at: string;
  model: string;
  headline: string;
  executive_summary: string;
  priority_actions: Array<{
    product_code: string;
    product_name: string;
    action_type: 'reorder_now' | 'reorder_soon' | 'watch_expiry' | 'reduce_order';
    suggested_qty: number;
    rationale: string;
  }>;
  expiry_watchout: string;
  cashflow_or_shelf_note: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function isValidIsoDate(val: string): boolean {
  if (!ISO_DATE_RE.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / (1000 * 60 * 60 * 24));
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

/**
 * Computes deterministic low-stock predictions from real SQLite billing history.
 * Strictly strips cost/budget fields when role !== 'owner'.
 */
export function computeBillingVelocityForecast(
  storeId: number,
  role: 'owner' | 'employee',
  options: { lookbackDays?: number; coverageDays?: number; safetyDays?: number } = {}
): VelocityForecastResponse {
  const isOwner = role === 'owner';
  const lookbackDays = Math.max(1, Math.min(180, Number.isFinite(Number(options.lookbackDays)) ? Number(options.lookbackDays) : 14));
  const coverageDays = Math.max(1, Math.min(90, Number.isFinite(Number(options.coverageDays)) ? Number(options.coverageDays) : 14));
  const safetyDays = Math.max(0, Math.min(30, Number.isFinite(Number(options.safetyDays)) ? Number(options.safetyDays) : 3));

  const asOf = new Date().toISOString().slice(0, 10);
  const windowStart = shiftIsoDate(asOf, -(lookbackDays - 1));

  const storeRow = db
    .prepare('SELECT currency_symbol, low_stock_threshold FROM stores WHERE id = ?')
    .get(storeId) as { currency_symbol: string; low_stock_threshold: number } | undefined;
  const currency = storeRow?.currency_symbol || '₹';
  const defaultLimit = Math.max(1, Number(storeRow?.low_stock_threshold) || 10);

  const products = db
    .prepare(
      `SELECT id, product_code, name, category, purchase_price, selling_price,
              quantity, unit, expiry_date, supplier, low_stock_limit
       FROM products WHERE store_id = ? ORDER BY name ASC`
    )
    .all(storeId) as Array<{
    id: number;
    product_code: string;
    name: string;
    category: string;
    purchase_price: number;
    selling_price: number;
    quantity: number;
    unit: string;
    expiry_date: string;
    supplier: string;
    low_stock_limit: number;
  }>;

  const billsStats = db
    .prepare(
      `SELECT COUNT(*) as cnt, MIN(substr(created_at, 1, 10)) as min_day, MAX(substr(created_at, 1, 10)) as max_day
       FROM bills
       WHERE store_id = ? AND substr(created_at, 1, 10) >= ?`
    )
    .get(storeId, windowStart) as { cnt: number; min_day: string | null; max_day: string | null };

  const billsCount = Number(billsStats?.cnt) || 0;
  // Use actual span between earliest bill in window and today (capped by lookbackDays), minimum 1 day
  const observationDays =
    billsCount > 0 && billsStats.min_day && isValidIsoDate(billsStats.min_day)
      ? Math.max(1, Math.min(lookbackDays, daysBetweenIso(billsStats.min_day, asOf) + 1))
      : lookbackDays;

  const soldRows = db
    .prepare(
      `SELECT bi.product_id, SUM(bi.quantity) as total_qty
       FROM bill_items bi
       JOIN bills b ON b.id = bi.bill_id
       WHERE b.store_id = ? AND substr(b.created_at, 1, 10) >= ?
       GROUP BY bi.product_id`
    )
    .all(storeId, windowStart) as Array<{ product_id: number; total_qty: number }>;

  const soldByProductId = new Map<number, number>();
  for (const row of soldRows) {
    soldByProductId.set(Number(row.product_id), Number(row.total_qty) || 0);
  }

  const urgencyRank: Record<ForecastUrgency, number> = {
    out_of_stock: 0,
    critical: 1,
    high: 2,
    medium: 3,
    slow_mover: 4,
    healthy: 5,
  };

  const items: VelocityForecastItem[] = products.map((p) => {
    const qty = Math.max(0, Number(p.quantity) || 0);
    const limit = Math.max(1, Number(p.low_stock_limit) || defaultLimit);
    const unitsSold = round2(soldByProductId.get(p.id) || 0);
    const dailyVelocity = billsCount > 0 ? unitsSold / observationDays : 0;
    const runwayDays = dailyVelocity > 0 ? (qty > 0 ? round2(qty / dailyVelocity) : 0) : null;
    const daysUntilExpiry = isValidIsoDate(p.expiry_date) ? daysBetweenIso(asOf, p.expiry_date) : null;

    let recommendedQty = 0;
    if (dailyVelocity > 0) {
      const targetUnits = Math.ceil(dailyVelocity * (coverageDays + safetyDays));
      recommendedQty = Math.max(0, targetUnits - Math.floor(qty));
    } else if (qty <= limit) {
      // Fallback recommendation based on threshold when no billing history exists yet
      recommendedQty = Math.max(0, Math.ceil(limit * 2 - qty));
    }

    let expiryRiskWarning: string | null = null;
    if (daysUntilExpiry !== null && qty > 0) {
      if (daysUntilExpiry < 0) {
        expiryRiskWarning = `Expired ${Math.abs(daysUntilExpiry)}d ago`;
      } else if (daysUntilExpiry <= 7) {
        expiryRiskWarning = `Expires in ${daysUntilExpiry}d — verify before reordering`;
      } else if (runwayDays !== null && runwayDays > daysUntilExpiry && daysUntilExpiry <= 30) {
        expiryRiskWarning = `Current stock may exceed shelf life (${daysUntilExpiry}d left)`;
      }
    }

    let urgency: ForecastUrgency = 'healthy';
    if (qty <= 0) {
      urgency = 'out_of_stock';
    } else if ((runwayDays !== null && runwayDays <= 3) || (qty <= Math.ceil(limit * 0.4) && qty > 0)) {
      urgency = 'critical';
    } else if ((runwayDays !== null && runwayDays <= 7) || qty <= limit) {
      urgency = 'high';
    } else if (runwayDays !== null && runwayDays <= coverageDays) {
      urgency = 'medium';
    } else if (billsCount > 0 && qty >= Math.max(5, limit) && (unitsSold === 0 || (observationDays >= 7 && dailyVelocity < 0.2))) {
      urgency = 'slow_mover';
    }

    const entry: VelocityForecastItem = {
      product_id: p.id,
      product_code: p.product_code,
      name: p.name,
      category: p.category,
      supplier: p.supplier || '',
      unit: p.unit,
      current_stock: round2(qty),
      low_stock_limit: limit,
      expiry_date: p.expiry_date,
      days_until_expiry: daysUntilExpiry,
      units_sold: unitsSold,
      daily_velocity: round2(dailyVelocity),
      stock_runway_days: runwayDays,
      recommended_reorder_qty: recommendedQty,
      urgency,
      expiry_risk_warning: expiryRiskWarning,
      selling_price: round2(Number(p.selling_price) || 0),
    };

    if (isOwner) {
      const unitCost = Number(p.purchase_price) || 0;
      entry.purchase_price = round2(unitCost);
      entry.estimated_reorder_cost = round2(recommendedQty * unitCost);
      entry.capital_tied_up_cost = round2(qty * unitCost);
    }

    return entry;
  });

  items.sort((a, b) => {
    const rankDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    const ra = a.stock_runway_days ?? 9999;
    const rb = b.stock_runway_days ?? 9999;
    if (ra !== rb) return ra - rb;
    return b.daily_velocity - a.daily_velocity;
  });

  const outOfStockCount = items.filter((i) => i.urgency === 'out_of_stock').length;
  const criticalCount = items.filter((i) => i.urgency === 'critical').length;
  const highRiskCount = items.filter((i) => i.urgency === 'high').length;
  const atRiskTotal = items.filter((i) => i.urgency === 'out_of_stock' || i.urgency === 'critical' || i.urgency === 'high' || i.urgency === 'medium').length;
  const slowMoverCount = items.filter((i) => i.urgency === 'slow_mover').length;
  const totalReorderUnits = items
    .filter((i) => i.urgency !== 'slow_mover' && i.urgency !== 'healthy')
    .reduce((sum, i) => sum + i.recommended_reorder_qty, 0);

  const summary: VelocityForecastResponse['summary'] = {
    total_skus: items.length,
    out_of_stock_count: outOfStockCount,
    critical_count: criticalCount,
    high_risk_count: highRiskCount,
    at_risk_total: atRiskTotal,
    slow_mover_count: slowMoverCount,
    total_reorder_units: totalReorderUnits,
  };

  if (isOwner) {
    summary.estimated_reorder_budget = round2(
      items
        .filter((i) => i.urgency !== 'slow_mover' && i.urgency !== 'healthy')
        .reduce((sum, i) => sum + (i.estimated_reorder_cost || 0), 0)
    );
  }

  return {
    meta: {
      as_of_date: asOf,
      lookback_days: lookbackDays,
      observation_days: observationDays,
      coverage_days: coverageDays,
      safety_days: safetyDays,
      bills_analyzed: billsCount,
      role,
      currency_symbol: currency,
    },
    summary,
    items,
  };
}

let cachedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured. Check your API key in Settings > Secrets.');
  }
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

/**
 * Generates structured AI stock forecast insights using server-side Gemini Interactions API.
 * Never includes customer PII; hides purchase prices/budget when role === 'employee'.
 */
export async function generateAiForecastInsights(
  forecast: VelocityForecastResponse,
  language: 'en' | 'ta'
): Promise<AiForecastInsight> {
  const ai = getGeminiClient();
  const isOwner = forecast.meta.role === 'owner';

  // Keep payload compact and strictly anonymized (zero customer PII)
  const snapshot = {
    meta: forecast.meta,
    summary: forecast.summary,
    items: forecast.items.slice(0, 25).map((it) => ({
      product_code: it.product_code,
      name: it.name,
      category: it.category,
      current_stock: it.current_stock,
      unit: it.unit,
      low_stock_limit: it.low_stock_limit,
      units_sold: it.units_sold,
      daily_velocity: it.daily_velocity,
      stock_runway_days: it.stock_runway_days,
      days_until_expiry: it.days_until_expiry,
      recommended_reorder_qty: it.recommended_reorder_qty,
      urgency: it.urgency,
      expiry_risk_warning: it.expiry_risk_warning,
      ...(isOwner ? { estimated_reorder_cost: it.estimated_reorder_cost } : {}),
    })),
  };

  const langRule =
    language === 'ta'
      ? 'Write headline, executive_summary, rationale, expiry_watchout, and cashflow_or_shelf_note in clear, natural Tamil. Keep SKU codes and numbers exact.'
      : 'Write headline, executive_summary, rationale, expiry_watchout, and cashflow_or_shelf_note in clear, plain English for a busy grocery shop owner.';

  const roleRule = isOwner
    ? 'The reader is the Store Owner. You may reference the estimated reorder budget and working-capital efficiency using only the numbers supplied.'
    : 'The reader is a Store Employee. Do NOT mention purchase prices, cost values, reorder budgets, revenue, or profit margins.';

  const systemInstruction = [
    'You are a practical grocery inventory analyst for ZYNQO.',
    'Analyze ONLY the structured billing-velocity forecast JSON provided. Never invent SKUs or numbers.',
    'Flag perishables whose shelf life is shorter than the suggested coverage window so the store avoids over-ordering.',
    'If bills_analyzed is 0, clearly explain that predictions currently rely on low-stock thresholds and advise recording bills to unlock velocity accuracy.',
    roleRule,
    langRule,
  ].join(' ');

  const model = 'gemini-helium';
  const interaction = await ai.interactions.create({
    model,
    system_instruction: systemInstruction,
    input: JSON.stringify(snapshot),
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          headline: { type: 'string', description: 'Short 1-sentence bottom-line stock status.' },
          executive_summary: { type: 'string', description: '2-3 sentence summary grounded in the velocity data.' },
          priority_actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_code: { type: 'string' },
                product_name: { type: 'string' },
                action_type: {
                  type: 'string',
                  enum: ['reorder_now', 'reorder_soon', 'watch_expiry', 'reduce_order'],
                },
                suggested_qty: { type: 'number' },
                rationale: { type: 'string' },
              },
              required: ['product_code', 'product_name', 'action_type', 'suggested_qty', 'rationale'],
            },
          },
          expiry_watchout: { type: 'string', description: 'Advice about near-expiry items before ordering more stock.' },
          cashflow_or_shelf_note: {
            type: 'string',
            description: 'Note about slow movers / budget (owner) or shelf rotation (employee).',
          },
        },
        required: ['headline', 'executive_summary', 'priority_actions', 'expiry_watchout', 'cashflow_or_shelf_note'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('The AI forecast service returned an empty response. Please try again.');
  }

  let parsed: Omit<AiForecastInsight, 'generated_at' | 'model'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Unable to parse the AI forecast response. Please try again.');
  }

  return {
    generated_at: new Date().toISOString(),
    model,
    headline: String(parsed.headline || ''),
    executive_summary: String(parsed.executive_summary || ''),
    priority_actions: Array.isArray(parsed.priority_actions)
      ? parsed.priority_actions.slice(0, 6).map((a) => ({
          product_code: String(a.product_code || ''),
          product_name: String(a.product_name || ''),
          action_type: ['reorder_now', 'reorder_soon', 'watch_expiry', 'reduce_order'].includes(a.action_type)
            ? a.action_type
            : 'reorder_soon',
          suggested_qty: Number.isFinite(Number(a.suggested_qty)) ? Math.max(0, Math.round(Number(a.suggested_qty))) : 0,
          rationale: String(a.rationale || ''),
        }))
      : [],
    expiry_watchout: String(parsed.expiry_watchout || ''),
    cashflow_or_shelf_note: String(parsed.cashflow_or_shelf_note || ''),
  };
}
