/**
 * standard.csv를 파싱 + computeAllStats를 돌려서
 * _workspace/sample-output.json을 생성한다.
 *
 * ui-builder가 mock 데이터로 사용한다.
 *
 * Run: . ~/.nvm/nvm.sh && nvm use 20 && npx tsx scripts/generate-sample-output.ts
 * 또는 `npm run gen:sample`
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseKakaoCSV } from '../lib/parser/kakao-csv';
import { computeAllStats, summarizeForLLM } from '../lib/stats/index';

const ROOT = resolve(__dirname, '..');
const csvPath = resolve(ROOT, '__tests__/fixtures/standard.csv');
const outPath = resolve(ROOT, '_workspace/sample-output.json');

const raw = readFileSync(csvPath, 'utf-8');
const parsed = parseKakaoCSV(raw);
if (parsed.warnings.length > 0) {
  console.warn('warnings:', parsed.warnings);
}

const stats = computeAllStats(parsed.messages);
const summary = summarizeForLLM(stats);

const payload = {
  source: '__tests__/fixtures/standard.csv',
  generatedAt: new Date().toISOString(),
  variant: parsed.variant,
  parsedMessageCount: parsed.messages.length,
  stats,
  summaryForLLM: summary,
};

writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf-8');
console.log(`Wrote ${outPath}`);
console.log(`  totalMessages: ${stats.metadata.totalMessages}`);
console.log(`  totalUsers: ${stats.metadata.totalUsers}`);
console.log(
  `  dateRange: ${new Date(stats.metadata.dateRange.from).toISOString()} ~ ${new Date(stats.metadata.dateRange.to).toISOString()}`,
);
