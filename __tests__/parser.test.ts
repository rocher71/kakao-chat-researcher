import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  parseKakaoCSV,
  detectVariant,
} from '@/lib/parser/kakao-csv';
import {
  parseKoreanDateTime,
  classifyMessage,
  normalizeUser,
  stripBOM,
} from '@/lib/parser/normalizer';

const fx = (name: string) =>
  readFileSync(resolve(__dirname, 'fixtures', name), 'utf-8');

describe('detectVariant', () => {
  it('detects standard 3-col header', () => {
    expect(detectVariant('date,user,message\n2024-03-15 14:00:00,홍,hi')).toBe(
      'standard',
    );
  });

  it('detects split 4-col header', () => {
    expect(
      detectVariant('date,time,user,message\n2024-03-15,14:00:00,홍,hi'),
    ).toBe('split');
  });

  it('detects standard-noheader (3 cols, first row is data)', () => {
    expect(detectVariant('2024-03-15 14:00:00,홍,hi\n')).toBe(
      'standard-noheader',
    );
  });

  it('detects split-noheader (4 cols)', () => {
    expect(detectVariant('2024-03-15,14:00:00,홍,hi\n')).toBe('split-noheader');
  });

  it('strips BOM before detecting', () => {
    const withBom = '﻿date,user,message\n';
    expect(detectVariant(withBom)).toBe('standard');
  });
});

describe('parseKakaoCSV — variants', () => {
  it('parses standard.csv', () => {
    const r = parseKakaoCSV(fx('standard.csv'));
    expect(r.variant).toBe('standard');
    expect(r.warnings).toEqual([]);
    expect(r.messages.length).toBeGreaterThan(30);
    // 첫 메시지 확인
    expect(r.messages[0].user).toBe('홍길동');
    expect(r.messages[0].text).toBe('월요일 출근했어요');
    expect(r.messages[0].type).toBe('message');
  });

  it('parses korean-time.csv with 오전/오후', () => {
    const r = parseKakaoCSV(fx('korean-time.csv'));
    expect(r.variant).toBe('standard');
    expect(r.warnings).toEqual([]);
    // "2024-03-11 오전 9:12" → 09:12
    const first = r.messages[0];
    const d = new Date(first.ts);
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(12);
    // 멀티라인 메시지가 한 메시지로 합쳐졌는지
    const multi = r.messages.find((m) => m.text.includes('\n'));
    expect(multi).toBeDefined();
    expect(multi!.text.split('\n').length).toBeGreaterThanOrEqual(2);
  });

  it('parses split.csv (4-col)', () => {
    const r = parseKakaoCSV(fx('split.csv'));
    expect(r.variant).toBe('split');
    expect(r.warnings).toEqual([]);
    expect(r.messages[0].user).toBe('홍길동');
    const d = new Date(r.messages[0].ts);
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(12);
    expect(d.getSeconds()).toBe(3);
  });

  it('parses noheader.csv', () => {
    const r = parseKakaoCSV(fx('noheader.csv'));
    expect(r.variant).toBe('standard-noheader');
    expect(r.warnings).toEqual([]);
    // 첫 줄이 데이터로 처리되어야 함
    expect(r.messages[0].text).toBe('헤더 없이 시작하는 파일이에요');
  });

  it('classifies media (사진/이모티콘) as media type', () => {
    const r = parseKakaoCSV(fx('standard.csv'));
    const photo = r.messages.find((m) => m.text === '사진');
    expect(photo?.type).toBe('media');
    const emoji = r.messages.find((m) => m.text === '이모티콘');
    expect(emoji?.type).toBe('media');
  });

  it('returns empty result + warning on empty input', () => {
    const r = parseKakaoCSV('');
    expect(r.messages).toEqual([]);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('sorts messages by ts ascending', () => {
    const csv =
      'date,user,message\n' +
      '2024-03-15 14:00:00,B,second\n' +
      '2024-03-15 12:00:00,A,first\n';
    const r = parseKakaoCSV(csv);
    expect(r.messages[0].text).toBe('first');
    expect(r.messages[1].text).toBe('second');
  });

  it('handles message containing comma (correct quoting)', () => {
    const csv =
      'date,user,message\n2024-03-15 14:00:00,홍길동,"안녕, 반가워요"\n';
    const r = parseKakaoCSV(csv);
    expect(r.messages[0].text).toBe('안녕, 반가워요');
  });

  it('classifies system messages (입장/퇴장)', () => {
    const csv =
      'date,user,message\n' +
      '2024-03-15 14:00:00,홍길동,홍길동님이 들어왔습니다.\n' +
      '2024-03-15 14:05:00,김영희,김영희님이 나갔습니다\n';
    const r = parseKakaoCSV(csv);
    expect(r.messages[0].type).toBe('system');
    expect(r.messages[1].type).toBe('system');
  });
});

describe('parseKoreanDateTime', () => {
  it('parses 24h ISO format', () => {
    const ms = parseKoreanDateTime('2024-03-15 14:23:01');
    expect(ms).not.toBeNull();
    const d = new Date(ms!);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(23);
    expect(d.getSeconds()).toBe(1);
  });

  it('parses 오전 12:30 as 0:30', () => {
    const ms = parseKoreanDateTime('2024-03-15 오전 12:30');
    const d = new Date(ms!);
    expect(d.getHours()).toBe(0);
    expect(d.getMinutes()).toBe(30);
  });

  it('parses 오후 12:30 as 12:30 (noon)', () => {
    const ms = parseKoreanDateTime('2024-03-15 오후 12:30');
    const d = new Date(ms!);
    expect(d.getHours()).toBe(12);
    expect(d.getMinutes()).toBe(30);
  });

  it('parses 오후 2:23 as 14:23', () => {
    const ms = parseKoreanDateTime('2024-03-15 오후 2:23');
    const d = new Date(ms!);
    expect(d.getHours()).toBe(14);
    expect(d.getMinutes()).toBe(23);
  });

  it('parses dotted format "2024. 3. 15. 오후 2:23"', () => {
    const ms = parseKoreanDateTime('2024. 3. 15. 오후 2:23');
    expect(ms).not.toBeNull();
    const d = new Date(ms!);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(2);
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(14);
  });

  it('returns null for invalid input', () => {
    expect(parseKoreanDateTime('not a date')).toBeNull();
    expect(parseKoreanDateTime('')).toBeNull();
  });
});

describe('classifyMessage', () => {
  it('classifies plain text', () => {
    expect(classifyMessage('안녕하세요')).toBe('message');
  });

  it('classifies media patterns', () => {
    expect(classifyMessage('사진')).toBe('media');
    expect(classifyMessage('사진 3장')).toBe('media');
    expect(classifyMessage('이모티콘')).toBe('media');
    expect(classifyMessage('동영상')).toBe('media');
    expect(classifyMessage('파일: report.pdf')).toBe('media');
    expect(classifyMessage('보이스톡 5분')).toBe('media');
  });

  it('classifies system patterns', () => {
    expect(classifyMessage('홍길동님이 들어왔습니다.')).toBe('system');
    expect(classifyMessage('김영희님이 나갔습니다')).toBe('system');
    expect(classifyMessage('삭제된 메시지입니다.')).toBe('system');
  });
});

describe('helpers', () => {
  it('stripBOM removes leading BOM', () => {
    expect(stripBOM('﻿hi')).toBe('hi');
    expect(stripBOM('hi')).toBe('hi');
  });

  it('normalizeUser trims and removes BOM', () => {
    expect(normalizeUser('  홍길동  ')).toBe('홍길동');
    expect(normalizeUser('﻿김영희')).toBe('김영희');
  });
});
