/**
 * Claude Code SDK를 활용한 로컬 카카오톡 채팅 분석 CLI.
 * Claude Code 로그인 세션(Claude Max/Pro)을 사용하므로 별도 API 키 불필요.
 *
 * 사용법: npm run analyze -- <csv파일경로> [분석의도]
 * 예시:   npm run analyze -- chat.csv "누가 제일 많이 말해?"
 *
 * Run: npx tsx scripts/analyze.ts <csv파일경로> [분석의도]
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { parseKakaoCSV } from '../lib/parser/kakao-csv';
import { computeAllStats, summarizeForLLM } from '../lib/stats/index';
import { buildSystemPrompt, buildUserPrompt } from '../lib/ai/prompts';
import { statsToMarkdown } from '../lib/export/markdown';

function runClaude(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('claude', ['-p', '--output-format', 'stream-json', '--verbose', prompt], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let lineBuffer = '';
    let aiReport = '';

    proc.stdout.on('data', (chunk: Buffer) => {
      lineBuffer += chunk.toString();
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const event = JSON.parse(trimmed) as {
            type: string;
            message?: { content?: { type: string; text?: string }[] };
          };
          if (event.type === 'assistant') {
            for (const block of event.message?.content ?? []) {
              if (block.type === 'text' && block.text) {
                process.stdout.write(block.text);
                aiReport += block.text;
              }
            }
          }
        } catch {
          // non-JSON lines — skip silently
        }
      }
    });

    proc.stderr.on('data', (chunk: Buffer) => {
      process.stderr.write(chunk);
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve(aiReport);
      } else {
        reject(new Error(`claude exited with code ${code}`));
      }
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') {
        reject(
          new Error(
            'claude 명령어를 찾을 수 없습니다.\n' +
              '설치: npm install -g @anthropic-ai/claude-code\n' +
              '로그인: claude',
          ),
        );
      } else {
        reject(err);
      }
    });
  });
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.error('사용법: npm run analyze -- <csv파일경로> [분석의도]');
    console.error('예시:   npm run analyze -- chat.csv "누가 제일 많이 말해?"');
    process.exit(1);
  }

  const csvPath = resolve(process.cwd(), args[0]);
  const intent = args.slice(1).join(' ');

  // 1. CSV 읽기
  let raw: string;
  try {
    raw = readFileSync(csvPath, 'utf-8');
  } catch {
    console.error(`파일을 읽을 수 없습니다: ${csvPath}`);
    process.exit(1);
  }

  // 2. 파싱
  const parsed = parseKakaoCSV(raw);

  if (parsed.warnings.length > 0) {
    process.stderr.write(`경고 ${parsed.warnings.length}건:\n`);
    parsed.warnings.slice(0, 5).forEach(w => process.stderr.write(`  ${w}\n`));
    if (parsed.warnings.length > 5) {
      process.stderr.write(`  ... 외 ${parsed.warnings.length - 5}건\n`);
    }
  }

  if (parsed.messages.length === 0) {
    console.error('파싱된 메시지가 없습니다. CSV 파일 형식을 확인해주세요.');
    console.error('지원 형식: date,user,message (헤더 있음/없음, 날짜/시간 분리형 포함)');
    process.exit(1);
  }

  // 3. 통계 계산 + 출력
  const stats = computeAllStats(parsed.messages);
  const summary = summarizeForLLM(stats);

  console.log('\n── 채팅 통계 요약 ──────────────────────────────');
  console.log(summary);
  console.log('────────────────────────────────────────────────\n');

  // 4. claude -p로 AI 인사이트 생성
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(stats, intent);
  const fullPrompt = `${systemPrompt}\n\n---\n\n${userPrompt}`;

  console.log('── AI 인사이트 리포트 ──────────────────────────\n');

  let aiReport = '';
  try {
    aiReport = await runClaude(fullPrompt);
    console.log('\n\n────────────────────────────────────────────────');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('\n' + msg);
    process.exit(1);
  }

  // 5. MD 파일 저장
  const md = statsToMarkdown(stats, aiReport || undefined);
  const outName = `kakao-analysis-${new Date().toISOString().slice(0, 10)}.md`;
  const outPath = resolve(process.cwd(), outName);
  writeFileSync(outPath, md, 'utf-8');
  console.log(`\n저장됨: ${outPath}`);
}

main();
