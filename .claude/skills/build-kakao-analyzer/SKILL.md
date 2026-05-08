---
name: build-kakao-analyzer
description: 카카오톡 채팅 CSV 분석 웹앱(Next.js + Vercel + BYOK)을 처음부터 끝까지 구축·재실행·부분 수정하는 오케스트레이터. "kakao-chat-researcher 만들어줘", "카카오 채팅 분석 웹앱 구축", "카톡 분석기 빌드", "이 프로젝트 다시 빌드", "스캐폴드부터 시작", "재실행", "업데이트", "보완", "특정 phase만 다시", "AI 부분만 수정" 같은 요청에서 즉시 트리거. 빈 디렉토리 신규 구축, 기존 산출물 일부 재실행, 사용자 피드백 기반 보완 모두 처리.
---

# Build Kakao Analyzer — 오케스트레이터

이 스킬은 **6개 전문 에이전트로 구성된 팀**을 phase 게이트로 조율해 카카오톡 채팅 분석 웹앱을 만든다. 모든 에이전트는 `model: opus`로 호출한다.

## 산출물 한 줄 요약

Next.js 16 + Tailwind + shadcn/ui로 만든 정적 웹앱. CSV를 브라우저에서 파싱·분석하고, 옵션으로 사용자 자기 Anthropic API 키로 AI 인사이트 리포트를 스트리밍. 창작자 인프라 비용 0, 데이터 우리 서버 미전송.

---

## Phase 0: 컨텍스트 확인 (가장 먼저)

워크플로우 시작 시 반드시 다음을 확인한다.

1. **`_workspace/` 디렉토리 존재 여부**
2. **`package.json` 존재 여부 + Next.js 의존성**
3. **사용자 메시지에서 부분 재실행 단서**

| 상태 | 모드 | 동작 |
|------|------|------|
| `_workspace/` 미존재 + 빈 디렉토리 | **신규 구축** | Phase 1부터 전체 실행 |
| `_workspace/` 존재 + 사용자가 "AI만 다시" 등 부분 요청 | **부분 재실행** | 해당 Phase만 재실행, 다른 Phase 결과 유지 |
| `_workspace/` 존재 + 사용자가 새 요구사항 제시 | **보완 실행** | 사용자 피드백을 `_workspace/user-feedback.md`에 기록 후 영향받는 Phase부터 재실행 |
| 의도가 모호 | 사용자에게 질문 | AskUserQuestion으로 (a) 신규 / (b) 보완 / (c) 부분 재실행 중 선택 |

**보완 실행 진입 시**: 기존 `_workspace/`를 `_workspace_prev_{timestamp}/`로 백업한 뒤 진행한다. 이전 산출물을 추적할 수 있도록.

---

## 실행 모드

**하이브리드.** 오케스트레이터가 phase 게이트로 진행하고, 각 phase 안에서는 필요 시 서브 에이전트를 병렬 호출한다 (특히 Phase 3에서 ui-builder ∥ qa-validator 병렬).

데이터 전달은 **파일 기반(`_workspace/`)** + **반환값 기반(서브 에이전트 결과)** 혼합. 메시지 기반 통신은 사용하지 않는다 (팀이 아닌 서브 에이전트 호출 패턴이므로).

---

## Phase별 워크플로우

### Phase 1: Scaffold + Contracts (architect 단독)

**호출:** `Agent({ subagent_type: "general-purpose", model: "opus", prompt: "<.claude/agents/architect.md 내용을 따라 Phase 1 수행. 빈 디렉토리에서 Next.js 16 스캐폴드, shadcn init, 핵심 의존성 설치, lib/parser/types.ts와 _workspace/contracts.md 작성.>" })`

**산출 검증:**
- `package.json`에 `next`, `react`, `tailwindcss`, `@ai-sdk/anthropic`, `ai`, `papaparse`, `recharts` 존재
- `lib/parser/types.ts`에 `KakaoMessage`, `ChatStats` export
- `_workspace/contracts.md` 존재

**게이트 실패 시:** 1회 재시도. 실패 지속 시 사용자에게 상세 보고.

### Phase 2: Parser + Stats Engine (csv-analyst 단독)

**호출:** `Agent({ subagent_type: "general-purpose", model: "opus", prompt: "<.claude/agents/csv-analyst.md 내용을 따라 Phase 2 수행. lib/parser/, lib/stats/, lib/utils/ 작성. 단위 테스트 포함. _workspace/sample-output.json과 stats-schema.json 생성.>" })`

**산출 검증:**
- 단위 테스트 통과 (`npm test`)
- `_workspace/sample-output.json` 존재 + 정상 JSON

**병렬 검증 (qa-validator):** Phase 2 완료 직후 qa-validator를 호출해 incremental QA 실행. 발견된 버그가 작으면 직접 수정, 크면 csv-analyst 재호출.

### Phase 3: UI 구축 (ui-builder ∥ qa-validator 병렬)

**병렬 호출:**
```
[
  Agent({ subagent_type: "general-purpose", model: "opus", run_in_background: true, prompt: "<ui-builder Phase 3>" }),
  Agent({ subagent_type: "general-purpose", model: "opus", run_in_background: true, prompt: "<qa-validator: ui-builder 산출물 incremental 검증>" })
]
```

ui-builder가 컴포넌트를 만들 때마다 qa-validator가 stats↔chart shape 매칭을 확인. ui-builder가 모킹 데이터로 작업하므로 실제 파싱과 무관하게 진행 가능.

**산출 검증:**
- `app/page.tsx`, 4종 차트 컴포넌트, `DropZone`, `StatsReport`, `AIReport` placeholder 존재
- `next dev` 정상 기동, 메인 페이지 200 응답
- 한국어 라벨 적용 확인

### Phase 4: AI 통합 (ai-integrator + qa-validator)

**호출 (순차):**
1. ai-integrator: BYOK 키 볼트, AI 클라이언트, 프롬프트, ApiKeyVault.tsx, AIReport.tsx 본체 채우기
2. qa-validator: BYOK 시나리오 검증 (키 입력→호출→삭제, 키 없는 fallback, 키 마스킹, 네트워크 검증)

**산출 검증:**
- `lib/ai/key-vault.ts`에 getKey/setKey/clearKey/maskKey export
- `components/settings/ApiKeyVault.tsx` 존재 + 마스킹 UI
- `components/report/AIReport.tsx` 키 미설정 시 잠금 UI 표시
- `_workspace/ai-prompts.md`에 system prompt 전문 기록

### Phase 5: 문서화 + 최종 QA (docs-writer ∥ qa-validator 병렬)

**병렬 호출:** docs-writer (README ko/en, LICENSE, deploy 버튼) + qa-validator (e2e 검증, `next build`, 타입 검사).

**산출 검증:**
- `README.md`, `README.en.md` 존재 + 보안 메시지 첫 화면
- `LICENSE` (MIT)
- `next build` 성공
- `_workspace/qa-report-final.md`에 모든 체크리스트 통과 표시

### Phase 6: 배포 (선택)

사용자가 명시적으로 "배포해줘"라고 하면 `vercel:deploy` 스킬 호출. 그렇지 않으면 README의 "Deploy to Vercel" 버튼 안내로 마무리.

---

## 데이터 흐름 (`_workspace/`)

```
_workspace/
├── contracts.md             # architect → 모두
├── decisions.md             # architect (선택)
├── stats-schema.json        # csv-analyst → ai-integrator
├── sample-output.json       # csv-analyst → ui-builder, qa-validator
├── ui-contracts.md          # ui-builder → ai-integrator
├── ai-prompts.md            # ai-integrator → qa-validator, docs-writer
├── qa-report-2.md           # qa-validator (Phase 2 후)
├── qa-report-3.md           # qa-validator (Phase 3 후)
├── qa-report-4.md           # qa-validator (Phase 4 후)
├── qa-report-final.md       # qa-validator (Phase 5)
└── user-feedback.md         # 사용자 피드백 (보완 실행 시)
```

`_workspace/`는 `.gitignore`에 추가한다 (architect가 처리).

---

## 에러 핸들링

| 에러 유형 | 대응 |
|----------|------|
| 에이전트 산출물 누락 | 1회 재시도. 재실패 시 사용자에게 상세 로그와 함께 보고. |
| 단위 테스트 실패 | csv-analyst에게 실패 메시지 전달하고 재호출. 동일 실패 2회 시 사용자 개입 요청. |
| `next build` 실패 | 빌드 로그를 qa-validator에게 전달, 영향받는 에이전트(주로 ui-builder/ai-integrator) 재호출. |
| qa-validator가 큰 버그 발견 | 담당 에이전트 재호출. 같은 버그 2회 발생 시 사용자에게 보고하고 다음 phase 진행 여부 확인. |
| 의존성 설치 실패 | 네트워크 이슈 의심. 사용자에게 보고하고 수동 시도 요청. |
| 사용자 의도 모호 | 추측하지 말고 AskUserQuestion으로 명확히 한다. |

**원칙:** 1회 재시도 후 재실패 시 해당 결과 없이 진행하고 보고서에 누락 명시. 상충 데이터는 삭제하지 않고 출처 병기.

---

## 테스트 시나리오

### 정상 흐름 (신규 구축)

1. `/build-kakao-analyzer` (빈 디렉토리)
2. Phase 1: architect가 Next.js 스캐폴드 + shadcn init → `package.json`, `lib/parser/types.ts`, `_workspace/contracts.md` 생성
3. Phase 2: csv-analyst가 파서 + 통계 엔진 작성 + 단위 테스트 → `lib/parser/`, `lib/stats/`, `_workspace/sample-output.json`
4. Phase 3: ui-builder가 페이지/차트/리포트 + qa-validator가 stats↔chart shape 검증
5. Phase 4: ai-integrator가 BYOK + 프롬프트 + 스트리밍 → qa-validator 보안 검증
6. Phase 5: docs-writer가 README + LICENSE + qa-validator 최종 e2e
7. 결과 보고: 빌드 성공, 다음 단계 (`vercel:deploy` 또는 README의 Deploy 버튼) 안내

### 에러 흐름 (단위 테스트 실패)

1. Phase 2 실행 중 csv-analyst의 단위 테스트 1개 실패
2. 오케스트레이터가 실패 출력을 csv-analyst에게 전달하며 재호출
3. 재호출 후 통과 → Phase 3으로 진행
4. 재호출 후 동일 실패 → 사용자에게 "테스트 실패가 반복됩니다. 로그: ..." 보고하고 사용자 개입 요청

### 부분 재실행 흐름

1. 사용자: "AI 리포트 톤이 너무 딱딱해, 더 친근하게"
2. Phase 0이 `_workspace/` 존재 감지 + "AI" 키워드 → 부분 재실행 모드
3. `_workspace/user-feedback.md`에 피드백 기록
4. ai-integrator만 재호출 (lib/ai/prompts.ts 수정)
5. qa-validator가 변경 검증 (수치 환각 없는지)
6. CLAUDE.md 변경 이력에 기록

---

## 사용자 환경 요구사항

오케스트레이터 시작 전 확인:
- Node.js 20+ (`node -v`)
- npm 10+ 또는 pnpm
- 빈 디렉토리 또는 기존 산출물 (Phase 0이 판별)

부족 시 사용자에게 안내 후 중단.

---

## 후속 작업 트리거 키워드

이 description 외에도 다음 키워드로 트리거되어야 한다 (description의 트리거 단서):
- 신규: "만들어줘", "구축", "빌드", "스캐폴드", "from scratch"
- 재실행: "다시", "재실행", "rebuild"
- 부분: "{Phase 이름}만", "AI만", "UI만", "통계만", "문서만"
- 보완: "수정", "보완", "개선", "업데이트", "톤 바꿔", "한 줄 추가"

---

## CLAUDE.md 갱신

각 실행 후 CLAUDE.md의 변경 이력 테이블에 한 줄 추가:

```
| 2026-MM-DD | {변경 내용} | {대상 파일/에이전트} | {사유} |
```

이 갱신은 docs-writer 또는 오케스트레이터 자체가 마지막에 수행.
