#!/usr/bin/env node
import { loadBills, loadProducts, parseArgs } from './lib/data_loader.mjs';
import { validateStoreData } from './lib/analytics.mjs';

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.products) {
    console.error('Usage: node scripts/validate_data.mjs --products <path> [--bills <path>]');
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

  const report = validateStoreData(products, bills, redacted);
  console.log(JSON.stringify(report, null, 2));

  if (!report.valid) {
    process.exit(2);
  }
}

try {
  main();
} catch (err) {
  console.error(JSON.stringify({ valid: false, error: err instanceof Error ? err.message : String(err) }, null, 2));
  process.exit(1);
}
