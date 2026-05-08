/**
 * 도메인 타입 단일 출처 (Single Source of Truth)
 *
 * 이 모듈은 다음 에이전트들의 작업 기반이 됩니다:
 *  - csv-analyst   : KakaoMessage, ParseResult, ChatStats를 생성
 *  - ui-builder    : ChatStats, HourlyHeatmap, UserStat을 차트로 시각화
 *  - ai-integrator : ChatStats, AnalysisIntent, AIReportRequest를 LLM 호출에 사용
 *
 * 변경 시 반드시 _workspace/contracts.md도 함께 갱신할 것.
 */

// ──────────────────────────────────────────────────────────
// 1) 카카오톡 CSV 정규화 메시지
// ──────────────────────────────────────────────────────────

/**
 * 정규화된 카카오톡 메시지.
 * 모든 변형(variant)은 파서를 통과하면 이 형태로 변환된다.
 */
export type KakaoMessage = {
  /** Unix epoch ms */
  ts: number;
  /** 닉네임 (trim, BOM 제거됨) */
  user: string;
  /** 본문 (멀티라인은 \n으로 합침) */
  text: string;
  /**
   * - 'message': 일반 텍스트 메시지
   * - 'system' : 입장/퇴장/이름변경 등 (분석에서 제외)
   * - 'media'  : 사진/이모티콘/파일 등 (카운트는 하되 텍스트 분석 제외)
   */
  type: 'message' | 'system' | 'media';
};

// ──────────────────────────────────────────────────────────
// 2) CSV 변형(Variant) enum
// ──────────────────────────────────────────────────────────

/**
 * 카카오톡 CSV의 4종 변형.
 * 자세한 설명은 .claude/skills/kakao-csv-spec/SKILL.md 참조.
 *
 *  - 'standard'           : 헤더 'date,user,message' 3컬럼
 *  - 'split'              : 헤더 'date,time,user,message' 4컬럼 (날짜/시간 분리)
 *  - 'standard-noheader'  : 헤더 없음, 3컬럼
 *  - 'split-noheader'     : 헤더 없음, 4컬럼
 */
export type Variant =
  | 'standard'
  | 'split'
  | 'standard-noheader'
  | 'split-noheader';

// ──────────────────────────────────────────────────────────
// 3) 파서 결과
// ──────────────────────────────────────────────────────────

/**
 * parseKakaoCSV(rawText: string)의 반환 타입.
 * 파싱 실패한 라인은 throw하지 않고 warnings에 누적한다.
 */
export type ParseResult = {
  messages: KakaoMessage[];
  warnings: string[];
  variant: Variant;
};

// ──────────────────────────────────────────────────────────
// 4) 시간대 히트맵 (24×7)
// ──────────────────────────────────────────────────────────

/**
 * grid[dayOfWeek][hour] = 메시지 수.
 *  - dayOfWeek: 0=일요일 ~ 6=토요일 (JavaScript Date 컨벤션)
 *  - hour     : 0~23
 *
 * 시각화 시 한국어 라벨 매핑: ['일','월','화','수','목','금','토']
 */
export type HourlyHeatmap = number[][];

// ──────────────────────────────────────────────────────────
// 5) 사용자별 통계
// ──────────────────────────────────────────────────────────

export type UserStat = {
  user: string;
  messageCount: number;
  charCount: number;
  /** 사진/이모티콘 등 (type === 'media') */
  mediaCount: number;
  avgMessageLength: number;
  /** epoch ms */
  firstSeen: number;
  /** epoch ms */
  lastSeen: number;
};

// ──────────────────────────────────────────────────────────
// 6) 세션 요약
// ──────────────────────────────────────────────────────────

/**
 * 30분 이상 gap을 기준으로 분리된 세션의 요약.
 */
export type SessionSummary = {
  count: number;
  avgDurationMin: number;
  avgMessagesPerSession: number;
  longestSession: {
    startTs: number;
    endTs: number;
    messageCount: number;
  };
};

// ──────────────────────────────────────────────────────────
// 7) ChatStats — UI/AI 양쪽이 공유하는 통합 통계
// ──────────────────────────────────────────────────────────

/**
 * computeAllStats(messages)의 결과.
 * UI 차트와 LLM 컨텍스트의 단일 소스.
 */
export type ChatStats = {
  metadata: {
    totalMessages: number;
    totalUsers: number;
    /** epoch ms */
    dateRange: { from: number; to: number };
    /** >50MB 입력 시 true (샘플링 적용 여부) */
    sampled: boolean;
  };
  hourly: HourlyHeatmap;
  /** messageCount 기준 내림차순 정렬 */
  users: UserStat[];
  sessions: SessionSummary;
  /** 사용자별 상위 단어 (간이 한글 토큰화 기반) */
  words: {
    user: string;
    topWords: { word: string; count: number }[];
  }[];
  /** 응답 latency. 같은 user 연속 메시지는 무시. */
  responseLatency: {
    user: string;
    medianMs: number;
    p95Ms: number;
  }[];
};

// ──────────────────────────────────────────────────────────
// 8) AI 분석 의도
// ──────────────────────────────────────────────────────────

/**
 * 사용자가 자연어로 입력한 분석 요청.
 * category는 시스템이 의도 분류한 결과 (선택).
 */
export type AnalysisIntent = {
  /** 사용자가 입력한 원문 자연어 */
  raw: string;
  /** 시스템이 분류한 카테고리 (선택) */
  category?: 'time' | 'users' | 'flow' | 'topics' | 'relations';
};

// ──────────────────────────────────────────────────────────
// 9) AI 리포트 요청 페이로드
// ──────────────────────────────────────────────────────────

/**
 * /api/ai/report 또는 클라이언트 BYOK 호출 시 전달되는 페이로드.
 * stats는 결정적 통계 결과, intent는 사용자 자연어 의도.
 * LLM은 stats 외의 수치를 만들어내지 않는다.
 */
export type AIReportRequest = {
  stats: ChatStats;
  intent: AnalysisIntent;
};
