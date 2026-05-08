/**
 * 산출물 생성 테스트.
 *
 * 통계 결과를 _workspace/sample-output.json 으로,
 * ChatStats JSON Schema 를 _workspace/stats-schema.json 으로 직렬화한다.
 *
 * 다른 에이전트:
 *  - ui-builder: sample-output.json을 mock 데이터로 사용
 *  - ai-integrator: stats-schema.json을 LLM 컨텍스트 직렬화 검증에 사용
 */

import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { parseKakaoCSV } from '@/lib/parser/kakao-csv';
import { computeAllStats, summarizeForLLM } from '@/lib/stats/index';

const ROOT = resolve(__dirname, '..');
const csvPath = resolve(ROOT, '__tests__/fixtures/standard.csv');
const samplePath = resolve(ROOT, '_workspace/sample-output.json');
const schemaPath = resolve(ROOT, '_workspace/stats-schema.json');

function ensureDir(filePath: string) {
  mkdirSync(dirname(filePath), { recursive: true });
}

describe('artifact generation', () => {
  it('generates _workspace/sample-output.json', () => {
    const raw = readFileSync(csvPath, 'utf-8');
    const parsed = parseKakaoCSV(raw);
    expect(parsed.warnings).toEqual([]);

    const stats = computeAllStats(parsed.messages);
    const summary = summarizeForLLM(stats);

    const nonSystem = parsed.messages.filter((m) => m.type !== 'system').length;
    expect(stats.metadata.totalMessages).toBe(nonSystem);

    const payload = {
      source: '__tests__/fixtures/standard.csv',
      generatedAt: new Date().toISOString(),
      variant: parsed.variant,
      parsedMessageCount: parsed.messages.length,
      stats,
      summaryForLLM: summary,
    };

    ensureDir(samplePath);
    writeFileSync(samplePath, JSON.stringify(payload, null, 2), 'utf-8');

    // 다시 읽어서 유효 JSON 확인
    const round = JSON.parse(readFileSync(samplePath, 'utf-8'));
    expect(round.stats.metadata.totalMessages).toBe(nonSystem);
    expect(round.stats.users.length).toBeGreaterThan(0);
    expect(round.stats.hourly.length).toBe(7);
  });

  it('generates _workspace/stats-schema.json (manual JSON Schema for ChatStats)', () => {
    // 수동으로 작성한 ChatStats JSON Schema.
    // 타입과 1:1 매핑. 추가 필드 추가 시 함께 갱신할 것.
    const schema = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      $id: 'https://kakao-chat-researcher.local/schemas/chat-stats.json',
      title: 'ChatStats',
      description:
        'Aggregate, deterministic statistics over a normalized KakaoMessage[] array. Used both for UI charts and as LLM context.',
      type: 'object',
      additionalProperties: false,
      required: ['metadata', 'hourly', 'users', 'sessions', 'words', 'responseLatency'],
      properties: {
        metadata: {
          type: 'object',
          additionalProperties: false,
          required: ['totalMessages', 'totalUsers', 'dateRange', 'sampled'],
          properties: {
            totalMessages: { type: 'integer', minimum: 0 },
            totalUsers: { type: 'integer', minimum: 0 },
            dateRange: {
              type: 'object',
              additionalProperties: false,
              required: ['from', 'to'],
              properties: {
                from: { type: 'integer', description: 'epoch ms' },
                to: { type: 'integer', description: 'epoch ms' },
              },
            },
            sampled: { type: 'boolean' },
          },
        },
        hourly: {
          type: 'array',
          description:
            '7×24 grid: hourly[dayOfWeek 0-6][hour 0-23] = message count. dayOfWeek 0 = Sunday.',
          minItems: 7,
          maxItems: 7,
          items: {
            type: 'array',
            minItems: 24,
            maxItems: 24,
            items: { type: 'integer', minimum: 0 },
          },
        },
        users: {
          type: 'array',
          description: 'Sorted desc by messageCount.',
          items: {
            type: 'object',
            additionalProperties: false,
            required: [
              'user',
              'messageCount',
              'charCount',
              'mediaCount',
              'avgMessageLength',
              'firstSeen',
              'lastSeen',
            ],
            properties: {
              user: { type: 'string' },
              messageCount: { type: 'integer', minimum: 0 },
              charCount: { type: 'integer', minimum: 0 },
              mediaCount: { type: 'integer', minimum: 0 },
              avgMessageLength: { type: 'number', minimum: 0 },
              firstSeen: { type: 'integer', description: 'epoch ms' },
              lastSeen: { type: 'integer', description: 'epoch ms' },
            },
          },
        },
        sessions: {
          type: 'object',
          additionalProperties: false,
          required: [
            'count',
            'avgDurationMin',
            'avgMessagesPerSession',
            'longestSession',
          ],
          properties: {
            count: { type: 'integer', minimum: 0 },
            avgDurationMin: { type: 'number', minimum: 0 },
            avgMessagesPerSession: { type: 'number', minimum: 0 },
            longestSession: {
              type: 'object',
              additionalProperties: false,
              required: ['startTs', 'endTs', 'messageCount'],
              properties: {
                startTs: { type: 'integer' },
                endTs: { type: 'integer' },
                messageCount: { type: 'integer', minimum: 0 },
              },
            },
          },
        },
        words: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['user', 'topWords'],
            properties: {
              user: { type: 'string' },
              topWords: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['word', 'count'],
                  properties: {
                    word: { type: 'string' },
                    count: { type: 'integer', minimum: 1 },
                  },
                },
              },
            },
          },
        },
        responseLatency: {
          type: 'array',
          description: 'Sorted asc by medianMs (faster responders first).',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['user', 'medianMs', 'p95Ms'],
            properties: {
              user: { type: 'string' },
              medianMs: { type: 'integer', minimum: 0 },
              p95Ms: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    };

    ensureDir(schemaPath);
    writeFileSync(schemaPath, JSON.stringify(schema, null, 2), 'utf-8');

    // 유효 JSON 확인
    const round = JSON.parse(readFileSync(schemaPath, 'utf-8'));
    expect(round.title).toBe('ChatStats');
    expect(round.required).toContain('metadata');
    expect(round.properties.hourly.minItems).toBe(7);
  });
});
