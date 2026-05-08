import { describe, expect, it } from 'vitest';
import { tokenize, stripParticle } from '@/lib/utils/korean';
import {
  splitGraphemes,
  graphemeLength,
  countEmojis,
} from '@/lib/utils/emoji';

describe('tokenize', () => {
  it('strips Korean particles', () => {
    const tokens = tokenize('회의는 오후에 진행됩니다');
    expect(tokens).toContain('회의');
  });

  it('removes stopwords', () => {
    const tokens = tokenize('진짜 너무 좋아요 그래서 갑니다');
    // '진짜', '너무', '그래서'는 stopword
    expect(tokens).not.toContain('진짜');
    expect(tokens).not.toContain('너무');
    expect(tokens).not.toContain('그래서');
  });

  it('skips short tokens', () => {
    const tokens = tokenize('나 너 우리 홍길동');
    // 1글자는 항상 제외
    for (const t of tokens) {
      expect(t.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('handles emoji and English mix', () => {
    const tokens = tokenize('회의는 zoom 으로 진행 🎉🚀');
    // 이모지는 제거되고, 'zoom'은 유지, '회의는' → '회의'
    expect(tokens).toContain('회의');
    expect(tokens).toContain('zoom');
    // 이모지는 토큰에 안 들어감
    for (const t of tokens) {
      expect(t).not.toMatch(/🎉|🚀/);
    }
  });

  it('returns empty array for empty input', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize('   ')).toEqual([]);
  });

  it('counts repeated tokens correctly when used with frequency', () => {
    const tokens = tokenize('파일을 파일을 파일에서 보내주세요');
    const freq = tokens.filter((t) => t === '파일').length;
    // '파일을'×2 + '파일에서'×1 → 모두 '파일'로 정규화
    expect(freq).toBe(3);
  });
});

describe('stripParticle', () => {
  it('strips common particles', () => {
    expect(stripParticle('회의는')).toBe('회의');
    expect(stripParticle('점심을')).toBe('점심');
    expect(stripParticle('학교에서')).toBe('학교');
    expect(stripParticle('친구와')).toBe('친구');
  });

  it('does not strip if remaining word is too short', () => {
    // '나는' → '나' (1자)면 안 자름
    expect(stripParticle('나는')).toBe('나는');
  });

  it('matches longer particle first', () => {
    // '에서는'이 '는'보다 먼저 매칭되어야 함
    expect(stripParticle('학교에서는')).toBe('학교');
  });

  it('returns word unchanged if no particle matches', () => {
    expect(stripParticle('홍길동')).toBe('홍길동');
  });
});

describe('emoji utils', () => {
  it('splits family emoji as single grapheme', () => {
    const g = splitGraphemes('👨‍👩‍👧‍👦');
    expect(g.length).toBe(1);
  });

  it('counts grapheme length correctly', () => {
    expect(graphemeLength('안녕')).toBe(2);
    expect(graphemeLength('hi🎉')).toBe(3);
    expect(graphemeLength('')).toBe(0);
  });

  it('counts emojis', () => {
    expect(countEmojis('회의 🎉🚀 시작')).toBe(2);
    expect(countEmojis('회의')).toBe(0);
  });
});
