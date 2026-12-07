#!/usr/bin/env node
/**
 * 占位用的題目產生器。
 * 目前不會發明題目，也不會改動 data/。
 * 日後若要自動出題，可在這裡把新題寫入 data/incoming/，
 * 再由 scripts/add_batch.mjs 驗證並收錄。
 */
console.log("generate_batch_stub: 尚未實作自動出題。請把符合 docs/SCHEMA.md 的 JSON 放到 data/incoming/。");
process.exit(0);
