/**
 * 카카오톡 CSV 파서 진입점.
 *
 * - 4종 변형 자동 감지 (standard / split / standard-noheader / split-noheader)
 * - papaparse로 멀티라인/따옴표 escape 처리 (직접 split 금지)
 * - BOM 자동 제거
 * - 한국어 시간 표기(오전/오후) 파싱
 * - 시스템/미디어 메시지 자동 마킹
 *
 * 시그니처는 _workspace/contracts.md §6-1과 일치해야 한다.
 */

import Papa from 'papaparse';
import type { KakaoMessage, ParseResult, Variant } from './types';
import { buildMessage, stripBOM } from './normalizer';

// ──────────────────────────────────────────────────────────
// 변형 감지
// ──────────────────────────────────────────────────────────

const HEADER_STANDARD_RE = /^\s*date\s*,\s*user\s*,\s*message\s*$/i;
const HEADER_SPLIT_RE = /^\s*date\s*,\s*time\s*,\s*user\s*,\s*message\s*$/i;

/**
 * 첫 비어있지 않은 줄을 보고 변형을 결정.
 *
 * 헤더가 없으면 첫 데이터 라인의 컬럼 수로 판별:
 *  - 3 cols: standard-noheader
 *  - 4 cols: split-noheader
 *
 * 헤더가 있어도 컬럼 수가 안 맞으면 standard로 폴백 (warning).
 */
export function detectVariant(rawText: string): Variant {
  const stripped = stripBOM(rawText);
  // 첫 비어있지 않은 라인 추출
  const firstLine = (() => {
    const idx = stripped.search(/\S/);
    if (idx < 0) return '';
    const sub = stripped.slice(idx);
    const nl = sub.search(/\r?\n/);
    return nl < 0 ? sub : sub.slice(0, nl);
  })();

  if (HEADER_STANDARD_RE.test(firstLine)) return 'standard';
  if (HEADER_SPLIT_RE.test(firstLine)) return 'split';

  // 헤더 없음 — 컬럼 수로 판별
  // papaparse를 짧게 돌려서 첫 데이터 행의 길이 측정
  const probe = Papa.parse<string[]>(firstLine, {
    skipEmptyLines: true,
  });
  const cols = probe.data?.[0]?.length ?? 0;
  return cols >= 4 ? 'split-noheader' : 'standard-noheader';
}

// ──────────────────────────────────────────────────────────
// 파서 본체
// ──────────────────────────────────────────────────────────

const MAX_WARNINGS = 50; // 너무 많은 경고 방지

/**
 * 카카오톡 CSV 원문을 파싱하여 정규화된 메시지 배열로 반환.
 *
 * 파싱 실패 라인은 throw하지 않고 warnings에 누적된다.
 */
export function parseKakaoCSV(rawText: string): ParseResult {
  const warnings: string[] = [];

  if (!rawText || !rawText.trim()) {
    return { messages: [], warnings: ['빈 입력'], variant: 'standard' };
  }

  const stripped = stripBOM(rawText);
  const variant = detectVariant(stripped);
  const hasHeader = variant === 'standard' || variant === 'split';
  const isSplit = variant === 'split' || variant === 'split-noheader';

  // papaparse는 멀티라인/quote escape를 처리한다. 직접 split 금지.
  // header: false로 받아 row[]를 직접 매핑 (헤더 변형마다 컬럼명 달라 헷갈림 방지).
  const parsed = Papa.parse<string[]>(stripped, {
    header: false,
    skipEmptyLines: true,
    // newline은 자동 감지
  });

  const pushWarn = (msg: string) => {
    if (warnings.length < MAX_WARNINGS) warnings.push(msg);
  };

  for (const err of parsed.errors ?? []) {
    pushWarn(`CSV parse error (row ${err.row ?? '?'}): ${err.message}`);
  }

  const rows = parsed.data ?? [];
  const messages: KakaoMessage[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;

    // 첫 행이 헤더인 경우 스킵
    if (i === 0 && hasHeader) continue;

    let dateRaw: string;
    let userRaw: string;
    let textRaw: string;

    if (isSplit) {
      if (row.length < 4) {
        pushWarn(`row ${i}: 컬럼 부족 (4 expected, got ${row.length})`);
        continue;
      }
      // 메시지에 콤마가 있어 4개 이상으로 split됐을 수 있음
      // → 4번째부터 끝까지 합치기
      const tail = row.slice(3).join(',');
      dateRaw = `${row[0] ?? ''} ${row[1] ?? ''}`.trim();
      userRaw = row[2] ?? '';
      textRaw = tail;
    } else {
      if (row.length < 3) {
        pushWarn(`row ${i}: 컬럼 부족 (3 expected, got ${row.length})`);
        continue;
      }
      // 메시지에 콤마 → 3번째부터 끝까지 합치기
      const tail = row.slice(2).join(',');
      dateRaw = row[0] ?? '';
      userRaw = row[1] ?? '';
      textRaw = tail;
    }

    const msg = buildMessage(dateRaw, userRaw, textRaw);
    if (!msg) {
      pushWarn(`row ${i}: 시간 파싱 실패 ("${dateRaw}")`);
      continue;
    }
    messages.push(msg);
  }

  // 시간순 정렬 (대부분 이미 정렬되어 있지만 보장).
  messages.sort((a, b) => a.ts - b.ts);

  return { messages, warnings, variant };
}
