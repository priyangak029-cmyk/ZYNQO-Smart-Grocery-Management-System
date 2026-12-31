#!/usr/bin/env node
import { loadBills, loadProducts, parseArgs, writeSafeOutput } from './lib/data_loader.mjs';
import { analyzeStore, validateStoreData } from './lib/analytics.mjs';

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.products) {
    console.error(
      'Usage: node scripts/analyze_store.mjs --products <path> [--bills <path>] [--as-of YYYY-MM-DD] [--expiry-days 15] [--forecast-days 14] [--safety-days 3] [--currency ₹] [--role owner|employee] [--top 10] [--out <path>]'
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

  const result = analyzeStore(products, bills, {
    asOf: args['as-of'],
    expiryDays: args['expiry-days'],
    forecastDays: args['forecast-days'],
    safetyDays: args['safety-days'],
    currency: args.currency,
    role: args.role,
    top: args.top,
  });

  if (validation.warnings.length > 0) {
    result.validation_warnings = validation.warnings;
  }

  const output = JSON.stringify(result, null, 2);
  if (args.out) {
    const savedPath = writeSafeOutput(args.out, output + '\n');
    console.log(JSON.stringify({ saved: true, path: savedPath }));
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
