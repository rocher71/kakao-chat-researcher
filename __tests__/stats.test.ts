import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { KakaoMessage } from '@/lib/parser/types';
import { parseKakaoCSV } from '@/lib/parser/kakao-csv';
import { computeHourly, topHourSlots } from '@/lib/stats/hourly';
import { computeUsers } from '@/lib/stats/users';
import { computeSessions, SESSION_GAP_MS } from '@/lib/stats/sessions';
import { computeWords } from '@/lib/stats/words';
import { summarizeLatency, computeResponseLatency } from '@/lib/stats/latency';
import { computeAllStats, summarizeForLLM } from '@/lib/stats/index';

const fx = (name: string) =>
  readFileSync(resolve(__dirname, 'fixtures', name), 'utf-8');

/** 로컬 시간 기준 ts 빌더. JS Date 컨벤션 (month: 1-12). */
function ts(y: number, m: number, d: number, h: number, mi: number = 0): number {
  return new Date(y, m - 1, d, h, mi, 0, 0).getTime();
}

const mk = (
  partial: Partial<KakaoMessage> & { ts: number; user: string; text: string },
): KakaoMessage => ({
  type: 'message',
  ...partial,
});

describe('computeHourly', () => {
  it('counts messages by (dow, hour)', () => {
    // 2024-03-15 (Friday = day 5)
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'hi' }),
      mk({ ts: ts(2024, 3, 15, 14, 30), user: 'B', text: 'yo' }),
      mk({ ts: ts(2024, 3, 15, 9, 0), user: 'A', text: 'morning' }),
    ];
    const grid = computeHourly(msgs);
    // 2024-03-15 is Friday → day 5
    expect(grid[5][14]).toBe(2);
    expect(grid[5][9]).toBe(1);
  });

  it('excludes system messages', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'hi' }),
      mk({
        ts: ts(2024, 3, 15, 14, 1),
        user: 'B',
        text: 'B님이 들어왔습니다',
        type: 'system',
      }),
    ];
    const grid = computeHourly(msgs);
    expect(grid[5][14]).toBe(1);
  });

  it('returns 7×24 zero grid for empty input', () => {
    const grid = computeHourly([]);
    expect(grid.length).toBe(7);
    expect(grid[0].length).toBe(24);
    expect(grid[0][0]).toBe(0);
  });

  it('topHourSlots returns sorted busy slots', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'a' }),
      mk({ ts: ts(2024, 3, 15, 14, 30), user: 'B', text: 'b' }),
      mk({ ts: ts(2024, 3, 15, 9, 0), user: 'A', text: 'c' }),
    ];
    const top = topHourSlots(computeHourly(msgs), 2);
    expect(top[0]).toEqual({ dayOfWeek: 5, hour: 14, count: 2 });
  });
});

describe('computeUsers', () => {
  it('counts messages and chars per user; sorted desc', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'hi' }),
      mk({ ts: ts(2024, 3, 15, 14, 1), user: 'A', text: 'hello' }),
      mk({ ts: ts(2024, 3, 15, 14, 2), user: 'B', text: 'sup' }),
    ];
    const users = computeUsers(msgs);
    expect(users[0].user).toBe('A');
    expect(users[0].messageCount).toBe(2);
    expect(users[0].charCount).toBe(7); // 'hi'(2) + 'hello'(5)
    expect(users[1].user).toBe('B');
    expect(users[1].messageCount).toBe(1);
  });

  it('total messageCount == messages.filter(non-system).length', () => {
    const r = parseKakaoCSV(fx('standard.csv'));
    const users = computeUsers(r.messages);
    const sum = users.reduce((acc, u) => acc + u.messageCount, 0);
    const nonSystem = r.messages.filter((m) => m.type !== 'system').length;
    expect(sum).toBe(nonSystem);
  });

  it('mediaCount counts media-typed messages separately', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'hi' }),
      mk({
        ts: ts(2024, 3, 15, 14, 1),
        user: 'A',
        text: '사진',
        type: 'media',
      }),
    ];
    const users = computeUsers(msgs);
    expect(users[0].mediaCount).toBe(1);
    expect(users[0].messageCount).toBe(2); // media도 카운트
    // 텍스트 분석에는 미디어 placeholder 길이 미포함
    expect(users[0].charCount).toBe(2); // 'hi'만
  });

  it('avgMessageLength uses only text messages', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'aaaa' }),
      mk({ ts: ts(2024, 3, 15, 14, 1), user: 'A', text: 'bb' }),
    ];
    const users = computeUsers(msgs);
    expect(users[0].avgMessageLength).toBe(3); // (4+2)/2
  });
});

describe('computeSessions', () => {
  it('does not split when gap exactly 30 min (boundary)', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'a' }),
      mk({
        ts: ts(2024, 3, 15, 14, 0) + SESSION_GAP_MS,
        user: 'B',
        text: 'b',
      }),
    ];
    const s = computeSessions(msgs);
    expect(s.count).toBe(1);
  });

  it('splits when gap > 30 min', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'a' }),
      mk({
        ts: ts(2024, 3, 15, 14, 0) + SESSION_GAP_MS + 1,
        user: 'B',
        text: 'b',
      }),
    ];
    const s = computeSessions(msgs);
    expect(s.count).toBe(2);
  });

  it('finds longest session correctly', () => {
    // session 1: 3 messages, session 2: 2 messages
    const start = ts(2024, 3, 15, 14, 0);
    const msgs: KakaoMessage[] = [
      mk({ ts: start, user: 'A', text: 'a' }),
      mk({ ts: start + 60_000, user: 'B', text: 'b' }),
      mk({ ts: start + 120_000, user: 'A', text: 'c' }),
      mk({ ts: start + 60 * 60_000 + 60_000, user: 'A', text: 'd' }), // > 30min gap
      mk({ ts: start + 60 * 60_000 + 120_000, user: 'B', text: 'e' }),
    ];
    const s = computeSessions(msgs);
    expect(s.count).toBe(2);
    expect(s.longestSession.messageCount).toBe(3);
  });

  it('returns zero session on empty input', () => {
    const s = computeSessions([]);
    expect(s.count).toBe(0);
    expect(s.longestSession.messageCount).toBe(0);
  });
});

describe('computeWords', () => {
  it('strips particles and stopwords', () => {
    const msgs: KakaoMessage[] = [
      mk({
        ts: ts(2024, 3, 15, 14, 0),
        user: 'A',
        text: '회의는 오후에 진행됩니다',
      }),
      mk({
        ts: ts(2024, 3, 15, 14, 1),
        user: 'A',
        text: '회의 자료 확인 부탁드려요',
      }),
    ];
    const out = computeWords(msgs);
    expect(out.length).toBe(1);
    expect(out[0].user).toBe('A');
    const top = out[0].topWords.find((t) => t.word === '회의');
    expect(top).toBeDefined();
    expect(top!.count).toBe(2);
  });

  it('does not include media or system in word counting', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: '오늘 회의 있어요' }),
      mk({
        ts: ts(2024, 3, 15, 14, 1),
        user: 'A',
        text: '사진',
        type: 'media',
      }),
    ];
    const out = computeWords(msgs);
    // 미디어 메시지의 '사진' 텍스트는 단어 카운트에서 제외
    expect(out.length).toBeGreaterThan(0);
    expect(out[0].topWords.find((w) => w.word === '사진')).toBeUndefined();
  });

  it('respects topN limit', () => {
    const msgs: KakaoMessage[] = [];
    for (let i = 0; i < 30; i++) {
      msgs.push(
        mk({
          ts: ts(2024, 3, 15, 14, 0) + i * 1000,
          user: 'A',
          text: `단어${i} 단어${i}`,
        }),
      );
    }
    const out = computeWords(msgs, 5);
    expect(out[0].topWords.length).toBeLessThanOrEqual(5);
  });
});

describe('response latency', () => {
  it('ignores consecutive same-user messages', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'a1' }),
      mk({ ts: ts(2024, 3, 15, 14, 1), user: 'A', text: 'a2' }),
      mk({ ts: ts(2024, 3, 15, 14, 2), user: 'B', text: 'b1' }),
    ];
    const m = computeResponseLatency(msgs);
    // B가 응답한 것: A's 14:01 → B's 14:02 = 60_000ms
    expect(m.get('B')).toEqual([60_000]);
    // A는 응답 없음
    expect(m.get('A')).toBeUndefined();
  });

  it('drops gaps over 24 hours', () => {
    const msgs: KakaoMessage[] = [
      mk({ ts: ts(2024, 3, 15, 14, 0), user: 'A', text: 'a' }),
      mk({ ts: ts(2024, 3, 17, 14, 0), user: 'B', text: 'b' }),
    ];
    const m = computeResponseLatency(msgs);
    expect(m.get('B')).toBeUndefined();
  });

  it('summarizeLatency returns medianMs and p95Ms', () => {
    const start = ts(2024, 3, 15, 14, 0);
    const msgs: KakaoMessage[] = [
      mk({ ts: start, user: 'A', text: 'a' }),
      mk({ ts: start + 60_000, user: 'B', text: 'b' }),
      mk({ ts: start + 120_000, user: 'A', text: 'c' }),
      mk({ ts: start + 240_000, user: 'B', text: 'd' }),
    ];
    const out = summarizeLatency(msgs);
    const b = out.find((r) => r.user === 'B');
    expect(b).toBeDefined();
    expect(b!.medianMs).toBeGreaterThan(0);
  });
});

describe('computeAllStats integration', () => {
  it('produces complete ChatStats from standard.csv', () => {
    const r = parseKakaoCSV(fx('standard.csv'));
    const stats = computeAllStats(r.messages);
    expect(stats.metadata.totalMessages).toBeGreaterThan(0);
    expect(stats.metadata.totalUsers).toBe(3); // 홍길동, 김영희, 박철수
    expect(stats.hourly.length).toBe(7);
    expect(stats.users.length).toBe(3);
    expect(stats.sessions.count).toBeGreaterThan(0);
    // dateRange는 from < to
    expect(stats.metadata.dateRange.from).toBeLessThanOrEqual(
      stats.metadata.dateRange.to,
    );
  });

  it('summarizeForLLM produces non-empty multi-line text', () => {
    const r = parseKakaoCSV(fx('standard.csv'));
    const stats = computeAllStats(r.messages);
    const summary = summarizeForLLM(stats);
    expect(summary).toContain('총 메시지');
    expect(summary).toContain('사용자');
    expect(summary.split('\n').length).toBeGreaterThan(3);
  });
});
