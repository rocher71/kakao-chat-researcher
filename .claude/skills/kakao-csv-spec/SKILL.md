---
name: kakao-csv-spec
description: 카카오톡 채팅 내역 CSV 포맷의 명세, 변형(variants), 시스템 메시지 패턴, 한국어 datetime 정규식, 인코딩/멀티라인 엣지 케이스를 다루는 스킬. 카톡 CSV를 파싱하거나 검증하는 모든 작업에서 반드시 사용. `.csv` 파일이 카카오톡 채팅에서 나왔다는 단서가 있거나, `date,user,message` 헤더를 보면 즉시 트리거.
---

# Kakao Chat CSV Spec — 카톡 CSV 포맷의 모든 것

## 핵심 원칙

**카카오톡 CSV는 단일 포맷이 아니다.** 추출 도구, OS, 카카오톡 버전에 따라 4종 이상의 변형이 존재한다. 코드는 변형을 자동 감지하고 한 가지 정규화된 형태(`KakaoMessage`)로 변환해야 한다.

## 타입 (정규화 후)

```ts
export type KakaoMessage = {
  ts: number;          // Unix epoch ms
  user: string;        // 닉네임 (정규화: trim, BOM 제거)
  text: string;        // 본문 (멀티라인은 \n으로 합침)
  type: 'message' | 'system' | 'media';  // 시스템 메시지/사진/이모티콘 구분
};
```

## 변형 1: 표준 3컬럼 (`date,user,message`)

가장 흔한 형태. 헤더 있음.

```csv
date,user,message
2024-03-15 14:23:01,홍길동,안녕하세요
2024-03-15 14:23:45,김영희,네 반가워요
```

- 날짜 포맷: `YYYY-MM-DD HH:mm:ss`
- 구분자: 콤마. 메시지 내 콤마는 따옴표로 escape.

## 변형 2: 한국어 시간 표기 (`오전/오후`)

```csv
date,user,message
2024-03-15 오후 2:23,홍길동,안녕하세요
```

- `오전` = AM (12시는 0시), `오후` = PM (12시는 그대로, 1~11시는 +12)
- 날짜 변환 시 항상 24시간제로 정규화.

## 변형 3: Date/Time 분리 4컬럼

```csv
date,time,user,message
2024-03-15,14:23:01,홍길동,안녕하세요
```

- 첫 두 컬럼을 합쳐 timestamp 생성.

## 변형 4: 헤더 없이 시작

일부 도구는 첫 줄부터 데이터. 첫 줄이 `date,user,message`면 헤더, 아니면 데이터로 처리.

## 변형 자동 감지 알고리즘

```ts
function detectVariant(rawLines: string[]): Variant {
  const first = rawLines[0];
  if (/^date,user,message/i.test(first)) return 'standard';
  if (/^date,time,user,message/i.test(first)) return 'split';
  // 헤더 없을 때: 첫 데이터 라인의 컬럼 수로 판별
  const cols = first.split(',').length;
  return cols === 3 ? 'standard-noheader' : 'split-noheader';
}
```

## 시스템 메시지 패턴

본문 분석에서 제외해야 하는 메시지들. `type: 'system'`으로 마킹.

| 패턴 | 정규식 |
|------|--------|
| 입장 | `/^.+님이 들어왔습니다\.?$/` |
| 퇴장 | `/^.+님이 나갔습니다\.?$/` |
| 채팅방 이름 변경 | `/^.+님이 채팅방 이름을 .+으?로 변경했습니다\.?$/` |
| 사진 | `/^사진$/` 또는 `/^사진 \d+장$/` |
| 동영상 | `/^동영상$/` |
| 이모티콘 | `/^이모티콘$/` |
| 파일 | `/^파일: .+$/` |
| 보이스톡/페이스톡 | `/^(보이스톡|페이스톡) \d+분$/` |
| 삭제된 메시지 | `/^삭제된 메시지(입니다)?\.?$/` |

사진/이모티콘/파일은 `type: 'media'`로 별도 마킹 (통계에서 카운트는 하되 텍스트 분석에서는 제외).

## 멀티라인 메시지 처리

CSV에서 메시지 내 줄바꿈은 따옴표로 감싸진다:

```csv
2024-03-15 14:23:01,홍길동,"여러 줄
메시지
입니다"
```

- `papaparse`의 기본 동작이 이를 처리. 직접 split 절대 금지 (줄바꿈 split은 멀티라인 메시지를 깨뜨림).

## 인코딩 / 특수 문자

- **BOM**: 첫 바이트가 `﻿`면 제거.
- **CRLF/LF**: papaparse가 자동 처리.
- **이모지**: 그래핌 클러스터 (`👨‍👩‍👧‍👦`는 1글자). `Intl.Segmenter` 사용 권장.
- **전각/반각**: 통계 시 정규화 고려 (`NFKC`).

## 추천 라이브러리

- 파싱: **papaparse** (스트리밍 + 멀티라인 지원). 직접 split 금지.
- 시간 처리: **date-fns** (한국어 datetime 파싱은 커스텀 정규식 + Date 생성).

## 파서 권장 시그니처

```ts
export function parseKakaoCSV(rawText: string): {
  messages: KakaoMessage[];
  warnings: string[];
  variant: Variant;
};
```

- 파싱 실패한 라인은 `warnings`에 추가, throw 금지.
- 알 수 없는 변형이면 `warnings.push('변형 자동 감지 실패, standard로 폴백')` 후 시도.

## 테스트 fixture 권장

`__tests__/fixtures/`에 4종 샘플 CSV 각 50줄 정도 준비. 실제 카톡 export에서 사용자명/내용은 가명화.

## 자주 만나는 함정

1. **따옴표 escape 깨진 CSV** — papaparse의 `quoteChar`/`escapeChar` 옵션 조정 필요할 수 있음.
2. **시간이 자정 넘어가는 세션** — 같은 user의 직전 메시지가 어제, 다음이 오늘이면 동일 세션 유지.
3. **닉네임에 콤마/따옴표** — papaparse가 처리하지만 정규화 시 trim.
4. **빈 message** — 사진/이모티콘 placeholder인 경우가 많음. type으로 분류.
