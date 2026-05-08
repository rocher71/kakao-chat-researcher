import type { ChatStats } from "@/lib/parser/types";

function formatDate(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function formatDuration(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
}

function hourLabel(h: number): string {
  if (h === 0) return "자정";
  if (h < 12) return `오전 ${h}시`;
  if (h === 12) return "정오";
  return `오후 ${h - 12}시`;
}

function topHours(hourly: number[][]): string {
  const flat: { day: number; hour: number; count: number }[] = [];
  hourly.forEach((row, day) =>
    row.forEach((count, hour) => flat.push({ day, hour, count }))
  );
  return flat
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map(({ hour, count }) => `${hourLabel(hour)} (${count}개)`)
    .join(", ");
}

const DAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

function activeDays(hourly: number[][]): string {
  return hourly
    .map((row, d) => ({ day: d, total: row.reduce((s, n) => s + n, 0) }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 3)
    .map(({ day, total }) => `${DAY_KO[day]}요일 (${total}개)`)
    .join(", ");
}

export function statsToMarkdown(stats: ChatStats, aiReport?: string): string {
  const { metadata, users, hourly, sessions, words, responseLatency } = stats;

  const lines: string[] = [];

  lines.push(`# 카카오톡 채팅 분석 리포트`);
  lines.push(`> 생성일: ${formatDate(Date.now())}`);
  lines.push("");

  // 개요
  lines.push("## 📊 개요");
  lines.push("");
  lines.push(`| 항목 | 내용 |`);
  lines.push(`|------|------|`);
  lines.push(`| 분석 기간 | ${formatDate(metadata.dateRange.from)} ~ ${formatDate(metadata.dateRange.to)} |`);
  lines.push(`| 총 메시지 | ${metadata.totalMessages.toLocaleString()}개 |`);
  lines.push(`| 참여자 수 | ${metadata.totalUsers}명 |`);
  lines.push(`| 총 세션 수 | ${sessions.count}개 |`);
  lines.push(`| 평균 세션 길이 | ${formatDuration(sessions.avgDurationMin * 60000)} |`);
  lines.push("");

  // 참여자별 통계
  lines.push("## 👥 참여자별 통계");
  lines.push("");
  lines.push(`| 이름 | 메시지 | 비율 | 평균 길이 |`);
  lines.push(`|------|--------|------|----------|`);
  users.forEach((u) => {
    const pct = ((u.messageCount / metadata.totalMessages) * 100).toFixed(1);
    lines.push(`| ${u.user} | ${u.messageCount.toLocaleString()}개 | ${pct}% | ${Math.round(u.avgMessageLength)}자 |`);
  });
  lines.push("");

  // 활동 시간대
  lines.push("## ⏰ 활동 시간대");
  lines.push("");
  lines.push(`- **가장 활발한 시간**: ${topHours(hourly)}`);
  lines.push(`- **가장 활발한 요일**: ${activeDays(hourly)}`);
  lines.push("");

  // 응답 속도
  if (responseLatency.length > 0) {
    lines.push("## ⚡ 응답 속도 (중간값)");
    lines.push("");
    lines.push(`| 이름 | 중간값 | 상위 5% |`);
    lines.push(`|------|--------|---------|`);
    responseLatency.forEach((r) => {
      lines.push(`| ${r.user} | ${formatDuration(r.medianMs)} | ${formatDuration(r.p95Ms)} |`);
    });
    lines.push("");
  }

  // 자주 쓰는 단어
  if (words.length > 0) {
    lines.push("## 💬 자주 쓰는 단어");
    lines.push("");
    words.slice(0, 5).forEach((w) => {
      const top = w.topWords.slice(0, 10).map((t) => `${t.word}(${t.count})`).join(", ");
      lines.push(`**${w.user}**: ${top}`);
      lines.push("");
    });
  }

  // AI 리포트
  if (aiReport) {
    lines.push("---");
    lines.push("");
    lines.push("## 🤖 AI 인사이트");
    lines.push("");
    lines.push(aiReport);
    lines.push("");
  }

  lines.push("---");
  lines.push("*생성: [카톡 분석기](https://github.com/) — 데이터는 브라우저를 떠나지 않습니다*");

  return lines.join("\n");
}

export function downloadMarkdown(content: string, filename?: string): void {
  const name = filename ?? `kakao-analysis-${new Date().toISOString().slice(0, 10)}.md`;
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
