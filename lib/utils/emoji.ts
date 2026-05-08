/**
 * 이모지 그래핌 클러스터 처리.
 *
 * 가족 이모지(👨‍👩‍👧‍👦), 깃발, skin tone modifier 등은
 * code point로는 여러 개지만 시각적으로 1글자다.
 * Intl.Segmenter 사용 (Node 16+, 모든 모던 브라우저 지원).
 */

let segmenter: Intl.Segmenter | null = null;

function getSegmenter(): Intl.Segmenter {
  if (!segmenter) {
    segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
  }
  return segmenter;
}

/** 그래핌 클러스터 단위로 분할. 빈 문자열은 빈 배열. */
export function splitGraphemes(text: string): string[] {
  if (!text) return [];
  const seg = getSegmenter();
  const out: string[] = [];
  for (const { segment } of seg.segment(text)) {
    out.push(segment);
  }
  return out;
}

/** 그래핌 단위 길이. (이모지 1개 = 1) */
export function graphemeLength(text: string): number {
  return splitGraphemes(text).length;
}

/**
 * 메시지에서 이모지만 추출.
 * 매우 단순한 휴리스틱: 그래핌 중 하나 이상의 코드 포인트가
 * Extended_Pictographic 범위인 경우 이모지로 간주.
 */
const EMOJI_TEST = /\p{Extended_Pictographic}/u;

export function extractEmojis(text: string): string[] {
  return splitGraphemes(text).filter((g) => EMOJI_TEST.test(g));
}

/** 이모지 카운트 (그래핌 기준). */
export function countEmojis(text: string): number {
  return extractEmojis(text).length;
}
