/**
 * 한국어 토큰화 + 조사 분리 + stopword 처리.
 *
 * 주의: 이는 간이 토큰화다 (KoNLPy/Mecab 같은 형태소 분석기가 아님).
 * 브라우저/Worker 환경에서 외부 의존성 없이 동작해야 하므로 트레이드오프로 채택.
 */

/**
 * 한국어 조사 목록.
 * stripParticle 사용 시 항상 긴 것부터 매칭해야 'ㄴ다' 같은 짧은 조사로 잘못 잘리지 않는다.
 */
const PARTICLES: readonly string[] = [
  // 3음절
  '에서는',
  '에서도',
  '으로는',
  '으로도',
  '으로써',
  '으로서',
  // 2음절
  '에서',
  '에게',
  '한테',
  '으로',
  '에는',
  '에도',
  '이나',
  '이라',
  '이야',
  '까지',
  '부터',
  '마다',
  '조차',
  '하고',
  // 1음절
  '은',
  '는',
  '이',
  '가',
  '을',
  '를',
  '의',
  '에',
  '와',
  '과',
  '도',
  '만',
  '로',
  '야',
  '아',
  '들',
];

/**
 * 의미 없는 빈도 높은 단어. (대명사, be 동사 등)
 * 30~50개 정도 유지. 지나치게 늘리면 의미 있는 단어가 잘려나갈 수 있음.
 */
const STOPWORDS: ReadonlySet<string> = new Set([
  // 대명사
  '그',
  '저',
  '이',
  '나',
  '너',
  '우리',
  '저희',
  '당신',
  '그것',
  '이것',
  '저것',
  '여기',
  '거기',
  '저기',
  '이거',
  '저거',
  '그거',
  // be / do 류 어간
  '있',
  '없',
  '하',
  '되',
  '있다',
  '없다',
  '하다',
  '되다',
  '이다',
  '아니',
  '아니다',
  // 접속/부사
  '그리고',
  '그래서',
  '그래도',
  '그런데',
  '근데',
  '그래',
  '그럼',
  '그럼요',
  '그치',
  '하지만',
  '그러나',
  '또',
  '또한',
  '또는',
  '혹은',
  '즉',
  '바로',
  // 정도/강조 부사
  '진짜',
  '정말',
  '너무',
  '아주',
  '매우',
  '엄청',
  '굉장히',
  '되게',
  '꽤',
  '좀',
  '조금',
  '약간',
  // 자주 쓰이는 chat noise
  '응',
  '네',
  '예',
  '아니오',
  '아니요',
  '음',
  '어',
  '아',
  '오',
  '와',
  '헐',
  '흠',
  '뭐',
  '왜',
  '뭐야',
  '뭔가',
  '그냥',
  '근데요',
  '있어',
  '없어',
  '있어요',
  '없어요',
  // 시간 표현
  '오늘',
  '내일',
  '어제',
  '지금',
  '아까',
  '나중',
  '먼저',
  '이미',
  '벌써',
  // 의문/감탄
  '어떻게',
  '어디',
  '언제',
  '누구',
  '어느',
]);

/**
 * 단어 끝의 조사를 제거.
 * 잘라낸 결과가 너무 짧아지면(< 2글자) 잘라내지 않는다.
 */
export function stripParticle(word: string): string {
  // 조사는 사전에 길이순 정렬되어 있어야 한다.
  // 모듈 로드 시 한 번만 정렬.
  for (const p of SORTED_PARTICLES) {
    if (word.endsWith(p) && word.length - p.length >= 2) {
      return word.slice(0, -p.length);
    }
  }
  return word;
}

const SORTED_PARTICLES = [...PARTICLES].sort((a, b) => b.length - a.length);

/**
 * 텍스트를 토큰 배열로 변환.
 * - NFKC 정규화 (전각/반각 통일)
 * - 특수문자/이모지/구두점은 공백으로 변환
 * - 공백 split 후 조사 분리
 * - 길이 1 단어 또는 stopword 제외
 *
 * \p{L}\p{N}만 허용하여 이모지/특수문자 제거.
 */
const KOREAN_CHAR = /[가-힣]/;

/** 한글을 포함하지 않는 단어는 제외 (영어 단어, 숫자만인 토큰 등 필터) */
function hasKorean(word: string): boolean {
  return KOREAN_CHAR.test(word);
}

export function tokenize(text: string): string[] {
  if (!text) return [];
  return text
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => stripParticle(w))
    .filter((w) => w.length >= 2 && hasKorean(w) && !STOPWORDS.has(w));
}

/** 테스트/디버그용 export */
export const __internals = { PARTICLES, STOPWORDS, SORTED_PARTICLES };
