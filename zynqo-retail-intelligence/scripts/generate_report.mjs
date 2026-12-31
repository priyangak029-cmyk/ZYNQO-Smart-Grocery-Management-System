#!/usr/bin/env node
import { loadBills, loadProducts, parseArgs, writeSafeOutput } from './lib/data_loader.mjs';
import { analyzeStore, validateStoreData } from './lib/analytics.mjs';

function fmtMoney(currency, val) {
  return `${currency}${Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function buildEnglishReport(data, storeName) {
  const c = data.meta.currency;
  const isOwner = data.meta.role === 'owner';
  const lines = [];

  lines.push(`# ${storeName} — Retail Intelligence Report`);
  lines.push('');
  lines.push(
    `**Date:** ${data.meta.as_of_date} | **Role:** ${isOwner ? 'Store Owner' : 'Employee'} | **Expiry Window:** ${data.meta.expiry_window_days} days | **Forecast Coverage:** ${data.meta.forecast_coverage_days} days`
  );
  lines.push('');

  lines.push('## 1. Executive Summary');
  lines.push('');
  lines.push(`- **Active SKUs:** ${data.inventory_summary.total_skus} (${data.inventory_summary.total_units} total units)`);
  lines.push(`- **Expired Items:** ${data.inventory_summary.expired_count}`);
  lines.push(`- **Expiring Soon (${data.meta.expiry_window_days}d):** ${data.inventory_summary.expiring_soon_count}`);
  lines.push(`- **Low Stock / Out of Stock:** ${data.inventory_summary.low_stock_count} low / ${data.inventory_summary.out_of_stock_count} out`);

  if (isOwner && data.sales_summary?.available) {
    lines.push(`- **Stock Valuation (Cost / Retail):** ${fmtMoney(c, data.inventory_summary.inventory_cost_value)} / ${fmtMoney(c, data.inventory_summary.inventory_retail_value)}`);
    lines.push(`- **Sales Revenue (${data.meta.observation_days}d):** ${fmtMoney(c, data.sales_summary.total_revenue)} across ${data.sales_summary.total_bills} bill(s)`);
    lines.push(`- **Gross Profit:** ${fmtMoney(c, data.sales_summary.gross_profit)} (${data.sales_summary.profit_margin_pct}% margin)`);
  } else if (isOwner) {
    lines.push(`- **Stock Valuation (Cost / Retail):** ${fmtMoney(c, data.inventory_summary.inventory_cost_value)} / ${fmtMoney(c, data.inventory_summary.inventory_retail_value)}`);
  } else {
    lines.push(`- *${data.access_notice}*`);
  }
  lines.push('');

  lines.push('## 2. Priority Action Plan');
  lines.push('');
  if (data.recommendations.length === 0) {
    lines.push('No urgent alerts found. Inventory and expiry status look healthy.');
  } else {
    for (const rec of data.recommendations) {
      lines.push(`- **[${rec.priority.toUpperCase()}] ${rec.title}** — ${rec.detail}`);
    }
  }
  lines.push('');

  lines.push('## 3. Expiry Risk & Clearance Plan');
  lines.push('');
  if (isOwner) {
    lines.push(
      `Total stock cost at risk: **${fmtMoney(c, data.expiry_intelligence.total_value_at_risk_cost)}** (Expired: ${fmtMoney(c, data.expiry_intelligence.expired_value_at_risk_cost)} · Near-expiry: ${fmtMoney(c, data.expiry_intelligence.expiring_soon_value_at_risk_cost)}).`
    );
    lines.push('');
  }

  if (data.expiry_intelligence.expired_items.length > 0) {
    lines.push('### Expired — Remove Immediately');
    lines.push('| SKU | Product | Qty | Expiry Date | Days Overdue | Action |');
    lines.push('| --- | --- | ---: | --- | ---: | --- |');
    for (const it of data.expiry_intelligence.expired_items) {
      lines.push(`| ${it.product_code} | ${it.name} | ${it.quantity} ${it.unit} | ${it.expiry_date} | ${Math.abs(it.days_left)} | ${it.recommended_action} |`);
    }
    lines.push('');
  }

  if (data.expiry_intelligence.expiring_soon_items.length > 0) {
    lines.push('### Near Expiry — Clearance Suggestions');
    lines.push('| SKU | Product | Qty | Days Left | Discount | Clearance Price |');
    lines.push('| --- | --- | ---: | ---: | ---: | ---: |');
    for (const it of data.expiry_intelligence.expiring_soon_items) {
      lines.push(`| ${it.product_code} | ${it.name} | ${it.quantity} ${it.unit} | ${it.days_left} | ${it.recommended_discount_pct}% | ${fmtMoney(c, it.suggested_clearance_price)} |`);
    }
    lines.push('');
  }

  lines.push('## 4. Demand Forecast & Reorder Plan');
  lines.push('');
  lines.push(data.demand_forecast.note);
  lines.push('');
  if (data.demand_forecast.reorder_plan.length > 0) {
    lines.push('| SKU | Product | Stock | Daily Sales | Runway (d) | Reorder Qty | Urgency |');
    lines.push('| --- | --- | ---: | ---: | ---: | ---: | --- |');
    for (const r of data.demand_forecast.reorder_plan) {
      lines.push(`| ${r.product_code} | ${r.name} | ${r.current_stock} ${r.unit} | ${r.daily_velocity}/d | ${r.stock_runway_days} | ${r.recommended_reorder_qty} ${r.unit} | ${r.urgency} |`);
    }
    lines.push('');
  } else if (data.demand_forecast.available) {
    lines.push('No SKUs require immediate replenishment for the selected coverage window.');
    lines.push('');
  }

  if (isOwner && data.sales_summary?.available && data.sales_summary.top_products.length > 0) {
    lines.push('## 5. Top Revenue & Profit Products (ABC Analysis)');
    lines.push('');
    lines.push('| Class | SKU | Product | Units Sold | Revenue | Profit | Margin |');
    lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: |');
    for (const tp of data.sales_summary.top_products) {
      lines.push(`| ${tp.abc_class} | ${tp.product_code} | ${tp.product_name} | ${tp.units_sold} | ${fmtMoney(c, tp.revenue)} | ${fmtMoney(c, tp.profit)} | ${tp.margin_pct}% |`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('*Generated offline by ZYNQO Retail Intelligence Agent Skill. Customer personal information excluded.*');
  return lines.join('\n');
}

function translateRecommendationTa(rec, data, currency, isOwner) {
  switch (rec.area) {
    case 'expiry': {
      const risk = data.expiry_intelligence.expired_value_at_risk_cost ?? 0;
      return {
        priority: 'அவசரம்',
        title: `${data.expiry_intelligence.expired_items.length} காலாவதியான பொருள் தொகுப்புகளை உடனே அகற்றவும்`,
        detail: isOwner
          ? `காலாவதியான சரக்கு மதிப்பு சுமார் ${fmtMoney(currency, risk)}. சேதமடைந்ததை கழித்து சப்ளையர் திருப்பி அனுப்ப வாய்ப்பு உள்ளதா என சரிபார்க்கவும்.`
          : 'காலாவதியான பொருட்களை உடனே அகற்றி Expiry Management பகுதியில் பதிவு செய்யவும்.',
      };
    }
    case 'inventory':
      return {
        priority: 'அவசரம்',
        title: `${data.stock_alerts.out_of_stock_items.length} காலியான பொருட்களை உடனே நிரப்பவும்`,
        detail: `இருப்பில் இல்லாதவை: ${data.stock_alerts.out_of_stock_items.slice(0, 5).map((p) => p.name).join(', ')}.`,
      };
    case 'clearance': {
      const urgent = data.expiry_intelligence.expiring_soon_items.filter((p) => p.days_left <= 5);
      const risk = urgent.reduce((s, p) => s + (p.value_at_risk_cost ?? 0), 0);
      return {
        priority: 'உயர் முன்னுரிமை',
        title: `5 நாட்களில் காலாவதியாகும் ${urgent.length} பொருட்களுக்கு தள்ளுபடி அறிவிக்கவும்`,
        detail: isOwner
          ? `25%–40% தள்ளுபடி மூலம் சுமார் ${fmtMoney(currency, risk)} சரக்கு மதிப்பை மீட்கலாம்.`
          : `${urgent.length} அவசர பொருட்களை முன் வரிசையில் வைத்து விரைந்து விற்பனை செய்யவும்.`,
      };
    }
    case 'procurement': {
      const est = data.demand_forecast.reorder_plan.reduce((s, r) => s + (r.estimated_reorder_cost ?? 0), 0);
      return {
        priority: rec.priority === 'high' ? 'உயர் முன்னுரிமை' : 'நடுத்தர முன்னுரிமை',
        title: `${data.demand_forecast.reorder_plan.length} வேகமாக விற்கும் பொருட்களுக்கு ஆர்டர் போடவும்`,
        detail: isOwner
          ? `${data.meta.forecast_coverage_days} நாட்கள் + ${data.meta.safety_buffer_days} நாட்கள் பாதுகாப்பு இருப்புக்கு சுமார் ${fmtMoney(currency, est)} தேவைப்படும்.`
          : `அடுத்த ${data.meta.forecast_coverage_days} நாட்களில் தீர்ந்துவிடும் ${data.demand_forecast.reorder_plan.length} பொருட்களுக்கு பட்டியல் தயாரிக்கவும்.`,
      };
    }
    case 'merchandising':
      return {
        priority: 'குறைந்த முன்னுரிமை',
        title: `மெதுவாக விற்கும் ${data.demand_forecast.slow_movers.length} பொருட்களை மறுஆய்வு செய்யவும்`,
        detail: isOwner
          ? 'அடுத்த ஆர்டர் அளவைக் குறைக்கவும் அல்லது அதிகம் விற்கும் பொருட்களுடன் இணைத்து (bundle) விற்கவும்.'
          : 'மெதுவாக விற்கும் பொருட்களின் அலமாரி இடம் மற்றும் புதுத்தன்மையை சரிபார்க்கவும்.',
      };
    default:
      return {
        priority: rec.priority.toUpperCase(),
        title: rec.title,
        detail: rec.detail,
      };
  }
}

function buildTamilReport(data, storeName) {
  const c = data.meta.currency;
  const isOwner = data.meta.role === 'owner';
  const lines = [];

  lines.push(`# ${storeName} — வணிக நுண்ணறிவு அறிக்கை`);
  lines.push('');
  lines.push(
    `**தேதி:** ${data.meta.as_of_date} | **பங்கு:** ${isOwner ? 'கடை உரிமையாளர்' : 'பணியாளர்'} | **காலாவதி சாளரம்:** ${data.meta.expiry_window_days} நாட்கள்`
  );
  lines.push('');

  lines.push('## 1. சுருக்கமான மேலோட்டம்');
  lines.push('');
  lines.push(`- **மொத்த பொருள் வகைகள் (SKUs):** ${data.inventory_summary.total_skus} (${data.inventory_summary.total_units} அலகுகள்)`);
  lines.push(`- **காலாவதியான பொருட்கள்:** ${data.inventory_summary.expired_count}`);
  lines.push(`- **விரைவில் காலாவதியாகும் பொருட்கள் (${data.meta.expiry_window_days} நாட்கள்):** ${data.inventory_summary.expiring_soon_count}`);
  lines.push(`- **குறைந்த / காலியான சரக்கு:** ${data.inventory_summary.low_stock_count} குறைவு / ${data.inventory_summary.out_of_stock_count} காலி`);

  if (isOwner && data.sales_summary?.available) {
    lines.push(`- **சரக்கு மதிப்பு (அடக்க விலை / விற்பனை விலை):** ${fmtMoney(c, data.inventory_summary.inventory_cost_value)} / ${fmtMoney(c, data.inventory_summary.inventory_retail_value)}`);
    lines.push(`- **மொத்த விற்பனை (${data.meta.observation_days} நாட்கள்):** ${fmtMoney(c, data.sales_summary.total_revenue)} (${data.sales_summary.total_bills} பில்கள்)`);
    lines.push(`- **மொத்த லாபம்:** ${fmtMoney(c, data.sales_summary.gross_profit)} (${data.sales_summary.profit_margin_pct}% விகிதம்)`);
  } else if (isOwner) {
    lines.push(`- **சரக்கு மதிப்பு (அடக்க விலை / விற்பனை விலை):** ${fmtMoney(c, data.inventory_summary.inventory_cost_value)} / ${fmtMoney(c, data.inventory_summary.inventory_retail_value)}`);
  } else {
    lines.push('- *ரகசிய விற்பனை, அடக்க விலை மற்றும் லாப விவரங்கள் கடை உரிமையாளருக்கு மட்டுமே.*');
  }
  lines.push('');

  lines.push('## 2. முக்கிய செயல் திட்டம்');
  lines.push('');
  if (data.recommendations.length === 0) {
    lines.push('அவசர எச்சரிக்கைகள் எதுவும் இல்லை. கடை சரக்கு நல்ல நிலையில் உள்ளது.');
  } else {
    for (const rec of data.recommendations) {
      const tr = translateRecommendationTa(rec, data, c, isOwner);
      lines.push(`- **[${tr.priority}] ${tr.title}** — ${tr.detail}`);
    }
  }
  lines.push('');

  lines.push('## 3. காலாவதி & தள்ளுபடி திட்டம்');
  lines.push('');
  if (isOwner) {
    lines.push(
      `ஆபத்தில் உள்ள மொத்த சரக்கு மதிப்பு: **${fmtMoney(c, data.expiry_intelligence.total_value_at_risk_cost)}** (காலாவதி: ${fmtMoney(c, data.expiry_intelligence.expired_value_at_risk_cost)} · விரைவில் காலாவதி: ${fmtMoney(c, data.expiry_intelligence.expiring_soon_value_at_risk_cost)}).`
    );
    lines.push('');
  }
  if (data.expiry_intelligence.expired_items.length > 0) {
    lines.push('### உடனே அகற்ற வேண்டியவை (காலாவதி)');
    for (const it of data.expiry_intelligence.expired_items) {
      lines.push(`- **${it.name}** (${it.product_code}) — ${it.quantity} ${it.unit} · காலாவதி: ${it.expiry_date}`);
    }
    lines.push('');
  }
  if (data.expiry_intelligence.expiring_soon_items.length > 0) {
    lines.push('### விரைவில் காலாவதி (பரிந்துரைக்கப்பட்ட தள்ளுபடி)');
    for (const it of data.expiry_intelligence.expiring_soon_items) {
      lines.push(`- **${it.name}** (${it.product_code}) — ${it.days_left} நாட்கள் மீதி · **${it.recommended_discount_pct}% தள்ளுபடி** → ${fmtMoney(c, it.suggested_clearance_price)}`);
    }
    lines.push('');
  }

  lines.push('## 4. மறுஆர்டர் (Reorder) பரிந்துரைகள்');
  lines.push('');
  if (data.demand_forecast.reorder_plan.length > 0) {
    for (const r of data.demand_forecast.reorder_plan) {
      lines.push(`- **${r.name}** (${r.product_code}): கையிருப்பு ${r.current_stock} ${r.unit} · மீதி ${r.stock_runway_days} நாட்கள் · பரிந்துரைக்கப்படும் ஆர்டர்: **${r.recommended_reorder_qty} ${r.unit}**`);
    }
  } else if (data.demand_forecast.available) {
    lines.push('தற்போது அவசர மறுஆர்டர் தேவைப்படும் பொருட்கள் இல்லை.');
  } else {
    lines.push('பில் (விற்பனை) தரவு வழங்கப்படவில்லை; மறுஆர்டர் அளவு கணக்கிடப்படவில்லை.');
  }
  lines.push('');

  if (isOwner && data.sales_summary?.available && data.sales_summary.top_products.length > 0) {
    lines.push('## 5. அதிக விற்பனை & லாபப் பொருட்கள் (ABC பகுப்பாய்வு)');
    lines.push('');
    lines.push('| வகை | SKU | பொருள் | விற்றவை | விற்பனை | லாபம் | விகிதம் |');
    lines.push('| --- | --- | --- | ---: | ---: | ---: | ---: |');
    for (const tp of data.sales_summary.top_products) {
      lines.push(`| ${tp.abc_class} | ${tp.product_code} | ${tp.product_name} | ${tp.units_sold} | ${fmtMoney(c, tp.revenue)} | ${fmtMoney(c, tp.profit)} | ${tp.margin_pct}% |`);
    }
    lines.push('');
  }

  lines.push('---');
  lines.push('*ZYNQO Retail Intelligence Agent Skill மூலம் ஆஃப்லைனில் உருவாக்கப்பட்டது. வாடிக்கையாளர் தனிப்பட்ட தகவல்கள் சேர்க்கப்படவில்லை.*');
  return lines.join('\n');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.products) {
    console.error(
      'Usage: node scripts/generate_report.mjs --products <path> [--bills <path>] [--store-name "ZYNQO Store"] [--lang en|ta] [--format md|json] [--role owner|employee] [--as-of YYYY-MM-DD] [--out <path>]'
    );
    process.exit(1);
  }

  const products = loadProducts(args.products);
  let bills = [];
  let redacted = 0;

  if (args.bills) {
    const loaded = loadBills(args.bills);
    bills = loaded.bills;
    redacted = loaded.redactedFields;
  }

  const validation = validateStoreData(products, bills, redacted);
  if (!validation.valid) {
    console.error(JSON.stringify({ error: 'Validation failed', validation }, null, 2));
    process.exit(2);
  }

  const data = analyzeStore(products, bills, {
    asOf: args['as-of'],
    expiryDays: args['expiry-days'],
    forecastDays: args['forecast-days'],
    safetyDays: args['safety-days'],
    currency: args.currency,
    role: args.role,
    top: args.top,
  });

  const storeName = args['store-name'] || 'ZYNQO Grocery Store';
  const lang = args.lang === 'ta' ? 'ta' : 'en';
  const format = args.format === 'json' ? 'json' : 'md';

  const output =
    format === 'json'
      ? JSON.stringify(data, null, 2)
      : lang === 'ta'
        ? buildTamilReport(data, storeName)
        : buildEnglishReport(data, storeName);

  if (args.out) {
    const saved = writeSafeOutput(args.out, output + '\n');
    console.log(JSON.stringify({ saved: true, path: saved, lang, format }));
  } else {
    console.log(output);
  }
}

try {
  main();
} catch (err) {
  console.error(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
  process.exit(1);
}
