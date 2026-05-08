"use client";

import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ChatStats } from "@/lib/parser/types";
import { cn } from "@/lib/utils";

export type WordCloudProps = {
  words: ChatStats["words"];
  /** 최대 표시 개수 (default 30) */
  topN?: number;
  className?: string;
};

/**
 * 사용자별 상위 단어를 칩 그리드로 표시.
 * 실제 word cloud 라이브러리 대신 단순화 — 빈도에 따라 글자 크기와 색상 강도만 조절.
 */
export function WordCloud({ words, topN = 30, className }: WordCloudProps) {
  if (!words || words.length === 0) {
    return (
      <div
        className={cn(
          "flex h-48 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground",
          className,
        )}
      >
        단어 데이터가 부족해요
      </div>
    );
  }

  return (
    <div className={cn("w-full", className)}>
      <Tabs defaultValue={words[0].user}>
        <TabsList className="flex flex-wrap">
          {words.map((w) => (
            <TabsTrigger key={w.user} value={w.user}>
              {w.user}
            </TabsTrigger>
          ))}
        </TabsList>
        {words.map((w) => {
          const items = w.topWords.slice(0, topN);
          const max = items.reduce((m, x) => (x.count > m ? x.count : m), 0);
          return (
            <TabsContent
              key={w.user}
              value={w.user}
              className="mt-3"
              role="img"
              aria-label={`${w.user}님의 자주 사용하는 단어`}
            >
              {items.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  분석할 단어가 부족해요
                </p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {items.map((item) => {
                    const ratio = max === 0 ? 0 : item.count / max;
                    const intensity = 0.35 + ratio * 0.65;
                    return (
                      <li key={item.word} className="flex-shrink-0">
                        <span
                          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm leading-tight"
                          style={{
                            color: `oklch(0.35 0.12 230 / ${intensity})`,
                            borderColor: `oklch(0.6 0.15 230 / ${0.2 + ratio * 0.5})`,
                            backgroundColor: `oklch(0.96 0.03 230 / ${0.3 + ratio * 0.5})`,
                            fontWeight: ratio > 0.6 ? 600 : 400,
                          }}
                        >
                          {item.word}
                          <span className="text-[10px] opacity-60 tabular-nums">
                            {item.count}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TabsContent>
          );
        })}
      </Tabs>
    </div>
  );
}

export default WordCloud;
