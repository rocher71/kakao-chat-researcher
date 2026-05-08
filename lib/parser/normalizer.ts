/**
 * 정규화 헬퍼: 시스템 메시지/미디어 분류, 닉네임/텍스트 trim, BOM 제거,
 * 한국어 datetime 파싱.
 */

import type { KakaoMessage } from './types';

const BOM = '﻿';

/** 텍스트 시작의 BOM 제거. */
export function stripBOM(s: string): string {
  if (!s) return s;
  return s.startsWith(BOM) ? s.slice(1) : s;
}

/** 닉네임 정규화: BOM 제거 + trim + 양쪽 따옴표 제거 (papaparse가 대부분 처리하지만 방어). */
export function normalizeUser(raw: string): string {
  if (!raw) return '';
  let s = stripBOM(raw).trim();
  // 외부 따옴표 (드물게 papaparse가 못 벗기는 경우)
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

/** 메시지 본문 정규화: BOM 제거 + 우측 trim만 (좌측은 의미 있는 인덴트일 수 있음). */
export function normalizeText(raw: string): string {
  if (raw == null) return '';
  return stripBOM(String(raw)).replace(/\s+$/g, '');
}

// ──────────────────────────────────────────────────────────
// 시스템 메시지 / 미디어 분류
// ──────────────────────────────────────────────────────────

/**
 * 시스템 메시지 정규식. (분석에서 제외)
 * 패턴은 .claude/skills/kakao-csv-spec/SKILL.md 와 일치.
 */
const SYSTEM_PATTERNS: readonly RegExp[] = [
  /^.+님이 들어왔습니다\.?$/,
  /^.+님이 나갔습니다\.?$/,
  /^.+님이 채팅방 이름을 .+으?로 변경했습니다\.?$/,
  /^.+님이 .+님을 초대했습니다\.?$/,
  /^.+님이 .+님을 내보냈습니다\.?$/,
  /^삭제된 메시지(입니다)?\.?$/,
  /^채팅방에 .+님이 .+$/,
];

/**
 * 미디어 메시지 정규식. (카운트는 하되 텍스트 분석에선 제외)
 */
const MEDIA_PATTERNS: readonly RegExp[] = [
  /^사진$/,
  /^사진 \d+장$/,
  /^동영상$/,
  /^이모티콘$/,
  /^파일: .+$/,
  /^음성메시지$/,
  /^지도: .+$/,
  /^연락처: .+$/,
  /^선물:.+$/,
  /^(보이스톡|페이스톡)( \d+분)?$/,
  /^(보이스톡|페이스톡) 거절$/,
];

export function classifyMessage(text: string): 'message' | 'system' | 'media' {
  for (const re of SYSTEM_PATTERNS) {
    if (re.test(text)) return 'system';
  }
  for (const re of MEDIA_PATTERNS) {
    if (re.test(text)) return 'media';
  }
  return 'message';
}

// ──────────────────────────────────────────────────────────
// 한국어 datetime 파싱
// ──────────────────────────────────────────────────────────

/**
 * 다양한 카카오톡 datetime 표기를 epoch ms로 변환.
 *
 * 지원 포맷:
 *  - "2024-03-15 14:23:01"          (ISO-like, 24h)
 *  - "2024-03-15 14:23"             (초 생략)
 *  - "2024-03-15 오후 2:23"         (한국어 12h)
 *  - "2024-03-15 오전 12:30"        (자정 = 0시)
 *  - "2024-03-15 오후 12:30"        (정오 = 12시)
 *  - "2024. 3. 15. 오후 2:23"       (점/공백 구분)
 *  - "2024/03/15 14:23"             (슬래시 구분)
 *
 * 실패 시 null 반환 (호출자가 warning 처리).
 */
export function parseKoreanDateTime(input: string): number | null {
  if (!input) return null;
  const s = stripBOM(input).trim();

  // 1) date / time 분리
  // "2024. 3. 15. 오후 2:23" → "2024.3.15." 다음에 시간
  // 정규식으로 날짜 부분과 시간 부분 추출
  const dateRe = /^(\d{4})[\-./\s]*\.?\s*(\d{1,2})[\-./\s]*\.?\s*(\d{1,2})\.?/;
  const dm = dateRe.exec(s);
  if (!dm) return null;

  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const rest = s.slice(dm[0].length).trim();

  if (!rest) {
    // 날짜만 있고 시간 없음 → 자정으로
    return makeLocalMs(year, month, day, 0, 0, 0);
  }

  // 2) 시간 파싱
  // 한국어 12h: "오전/오후 H:M[:S]"
  const koreanRe = /^(오전|오후)\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/;
  const km = koreanRe.exec(rest);
  if (km) {
    const ampm = km[1];
    let h = Number(km[2]);
    const mi = Number(km[3]);
    const sec = km[4] ? Number(km[4]) : 0;
    if (ampm === '오전') {
      if (h === 12) h = 0; // 오전 12시 = 0시
    } else {
      if (h !== 12) h += 12; // 오후 12시는 그대로
    }
    return makeLocalMs(year, month, day, h, mi, sec);
  }

  // 24h: "HH:MM[:SS]"
  const h24Re = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/;
  const hm = h24Re.exec(rest);
  if (hm) {
    const h = Number(hm[1]);
    const mi = Number(hm[2]);
    const sec = hm[3] ? Number(hm[3]) : 0;
    return makeLocalMs(year, month, day, h, mi, sec);
  }

  return null;
}

function makeLocalMs(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
): number | null {
  if (
    !Number.isFinite(y) ||
    !Number.isFinite(mo) ||
    !Number.isFinite(d) ||
    mo < 1 ||
    mo > 12 ||
    d < 1 ||
    d > 31 ||
    h < 0 ||
    h > 23 ||
    mi < 0 ||
    mi > 59 ||
    s < 0 ||
    s > 59
  ) {
    return null;
  }
  const dt = new Date(y, mo - 1, d, h, mi, s, 0);
  const t = dt.getTime();
  return Number.isFinite(t) ? t : null;
}

// ──────────────────────────────────────────────────────────
// KakaoMessage 빌더
// ──────────────────────────────────────────────────────────

/** raw cells → KakaoMessage. 시간 파싱 실패 시 null. */
export function buildMessage(
  rawDateTime: string,
  rawUser: string,
  rawText: string,
): KakaoMessage | null {
  const ts = parseKoreanDateTime(rawDateTime);
  if (ts == null) return null;
  const user = normalizeUser(rawUser);
  const text = normalizeText(rawText);
  const type = classifyMessage(text);
  return { ts, user, text, type };
}
