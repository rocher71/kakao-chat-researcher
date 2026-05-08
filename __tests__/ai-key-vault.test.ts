/**
 * BYOK key-vault 검증.
 *
 * vitest의 환경은 'node' (window 없음). localStorage를 직접 mocking 한다.
 * 모듈 import 전에 globalThis.window를 세팅해야 lib/ai/key-vault의
 * `typeof window === 'undefined'` 가드가 false가 된다.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

class MockStorage {
  private data: Record<string, string> = {};
  getItem(k: string): string | null {
    return Object.prototype.hasOwnProperty.call(this.data, k)
      ? this.data[k]
      : null;
  }
  setItem(k: string, v: string): void {
    this.data[k] = v;
  }
  removeItem(k: string): void {
    delete this.data[k];
  }
  clear(): void {
    this.data = {};
  }
}

const mockStorage = new MockStorage();

beforeAll(() => {
  // import 전에 window를 가짜로 만들어둠
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).window = { localStorage: mockStorage };
});

beforeEach(() => {
  mockStorage.clear();
});

afterEach(() => {
  mockStorage.clear();
});

describe('lib/ai/key-vault', () => {
  it('isValidShape: rejects empty/short/no-prefix keys', async () => {
    const { isValidShape } = await import('@/lib/ai/key-vault');
    expect(isValidShape('')).toBe(false);
    expect(isValidShape('sk-ant-abc')).toBe(false); // too short after prefix
    expect(isValidShape('A1234567890abcdefghij1234567890')).toBe(false); // no prefix
    expect(isValidShape('sk-foo-A1234567890abcdefghij')).toBe(false);
  });

  it('isValidShape: accepts well-formed sk-ant- keys', async () => {
    const { isValidShape } = await import('@/lib/ai/key-vault');
    expect(isValidShape('sk-ant-A1234567890abcdefghij')).toBe(true);
    expect(isValidShape('sk-ant-api03_AAA111-222BBB333')).toBe(true);
  });

  it('setKey throws on invalid shape and does not write', async () => {
    const { setKey, getKey } = await import('@/lib/ai/key-vault');
    expect(() => setKey('invalid')).toThrowError(/잘못된/);
    expect(getKey()).toBeNull();
  });

  it('setKey stores valid key; getKey roundtrips', async () => {
    const { setKey, getKey, hasKey } = await import('@/lib/ai/key-vault');
    const k = 'sk-ant-A1234567890abcdefghij';
    setKey(k);
    expect(getKey()).toBe(k);
    expect(hasKey()).toBe(true);
  });

  it('setKey trims whitespace before validation/storage', async () => {
    const { setKey, getKey } = await import('@/lib/ai/key-vault');
    const k = 'sk-ant-A1234567890abcdefghij';
    setKey(`   ${k}\n`);
    expect(getKey()).toBe(k);
  });

  it('clearKey removes the stored value', async () => {
    const { setKey, clearKey, getKey, hasKey } = await import(
      '@/lib/ai/key-vault'
    );
    setKey('sk-ant-A1234567890abcdefghij');
    clearKey();
    expect(getKey()).toBeNull();
    expect(hasKey()).toBe(false);
  });

  it('maskKey: long key shows first 8 + ... + last 4', async () => {
    const { maskKey } = await import('@/lib/ai/key-vault');
    const k = 'sk-ant-A1234567890abcdefXYZ1';
    expect(maskKey(k)).toBe('sk-ant-A...XYZ1');
  });

  it('maskKey: short input falls back to ***', async () => {
    const { maskKey } = await import('@/lib/ai/key-vault');
    expect(maskKey('short')).toBe('***');
    expect(maskKey('')).toBe('***');
  });
});

describe('lib/ai/schema', () => {
  it('validateIntent: empty → default', async () => {
    const { validateIntent } = await import('@/lib/ai/schema');
    expect(validateIntent('')).toContain('전반적인 패턴');
    expect(validateIntent('   ')).toContain('전반적인 패턴');
  });

  it('validateIntent: trims to <= 500 chars + 안내', async () => {
    const { validateIntent } = await import('@/lib/ai/schema');
    const long = 'ㄱ'.repeat(800);
    const out = validateIntent(long);
    // 잘림 안내 메시지를 포함해도 본문은 500자 컷
    expect(out.startsWith('ㄱ'.repeat(500))).toBe(true);
    expect(out).toContain('500자');
  });

  it('validateKey: thin wrapper for isValidShape', async () => {
    const { validateKey } = await import('@/lib/ai/schema');
    expect(validateKey('sk-ant-A1234567890abcdefghij')).toBe(true);
    expect(validateKey('nope')).toBe(false);
  });
});

describe('lib/ai/prompts', () => {
  it('buildSystemPrompt: includes hallucination guard rules', async () => {
    const { buildSystemPrompt } = await import('@/lib/ai/prompts');
    const sys = buildSystemPrompt();
    expect(sys).toContain('수치만 사용');
    expect(sys).toContain('알 수 없습니다');
    expect(sys).toContain('한국어');
    expect(sys).toContain('마크다운');
  });

  it('buildUserPrompt: includes summary + intent + sparse hint when totalMessages<50', async () => {
    const { buildUserPrompt } = await import('@/lib/ai/prompts');
    const stats = makeStats(10);
    const out = buildUserPrompt(stats, '시간대별 패턴');
    expect(out).toContain('[채팅 통계 요약]');
    expect(out).toContain('[사용자 분석 목표]');
    expect(out).toContain('시간대별 패턴');
    expect(out).toContain('데이터가 빈약');
  });

  it('buildUserPrompt: skips sparse hint when totalMessages>=50', async () => {
    const { buildUserPrompt } = await import('@/lib/ai/prompts');
    const stats = makeStats(200);
    const out = buildUserPrompt(stats, '');
    expect(out).not.toContain('데이터가 빈약');
    expect(out).toContain('전반적인 패턴');
  });
});

// 테스트용 미니 ChatStats 빌더
function makeStats(totalMessages: number) {
  return {
    metadata: {
      totalMessages,
      totalUsers: 2,
      dateRange: { from: 0, to: 0 },
      sampled: false,
    },
    hourly: Array.from({ length: 7 }, () => Array(24).fill(0)),
    users: [],
    sessions: {
      count: 0,
      avgDurationMin: 0,
      avgMessagesPerSession: 0,
      longestSession: { startTs: 0, endTs: 0, messageCount: 0 },
    },
    words: [],
    responseLatency: [],
  };
}
