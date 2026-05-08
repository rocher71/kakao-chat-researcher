"use client";

import * as React from "react";
import { UploadCloud, FileText, AlertTriangle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50MB
const ACCEPTED_EXT = [".csv", ".txt"];

export type DropZoneStatus =
  | { kind: "idle" }
  | { kind: "reading"; fileName: string; progress: number }
  | { kind: "parsing"; fileName: string }
  | { kind: "done"; fileName: string }
  | { kind: "error"; message: string };

export type DropZoneProps = {
  /** 파일에서 읽어낸 raw text를 부모로 전달. 부모가 파싱 책임을 진다. */
  onText: (raw: string, fileName: string) => Promise<void> | void;
  /** 외부에서 제어하는 상태 (파싱 결과까지 반영). 미지정 시 내부 상태만 사용. */
  status?: DropZoneStatus;
  /** 외부 상태 사용 시 리셋 핸들러. */
  onReset?: () => void;
  className?: string;
};

function isAcceptedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ACCEPTED_EXT.some((ext) => lower.endsWith(ext));
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * 드래그·클릭 업로드 컴포넌트.
 * - 파일 → text 읽기 (FileReader, 진행률 추적)
 * - text를 onText로 전달, 부모가 파싱
 * - 외부 상태(status)를 받으면 그것을 표시, 없으면 내부 readingStatus만 표시
 */
export function DropZone({
  onText,
  status: externalStatus,
  onReset,
  className,
}: DropZoneProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [internalStatus, setInternalStatus] = React.useState<DropZoneStatus>({
    kind: "idle",
  });
  const [isDragOver, setIsDragOver] = React.useState(false);

  const status = externalStatus ?? internalStatus;
  const isBusy = status.kind === "reading" || status.kind === "parsing";

  const handleFile = React.useCallback(
    async (file: File) => {
      if (!isAcceptedFile(file)) {
        setInternalStatus({
          kind: "error",
          message:
            "CSV 또는 TXT 파일만 업로드할 수 있어요. 카카오톡 내보내기 파일을 선택해주세요.",
        });
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setInternalStatus({
          kind: "error",
          message: `파일이 너무 커요 (${formatBytes(file.size)}). 최대 50MB까지 지원해요.`,
        });
        return;
      }

      setInternalStatus({
        kind: "reading",
        fileName: file.name,
        progress: 0,
      });

      const reader = new FileReader();
      reader.onprogress = (ev) => {
        if (ev.lengthComputable) {
          const ratio = Math.round((ev.loaded / ev.total) * 100);
          setInternalStatus({
            kind: "reading",
            fileName: file.name,
            progress: ratio,
          });
        }
      };
      reader.onload = async () => {
        const raw = String(reader.result ?? "");
        setInternalStatus({ kind: "parsing", fileName: file.name });
        try {
          await onText(raw, file.name);
          setInternalStatus({ kind: "done", fileName: file.name });
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "알 수 없는 오류가 발생했어요.";
          setInternalStatus({ kind: "error", message: msg });
        }
      };
      reader.onerror = () => {
        setInternalStatus({
          kind: "error",
          message:
            "파일을 읽을 수 없어요. 파일이 손상되지 않았는지 확인해주세요.",
        });
      };
      reader.readAsText(file, "utf-8");
    },
    [onText],
  );

  const onDrop = React.useCallback(
    (ev: React.DragEvent<HTMLDivElement>) => {
      ev.preventDefault();
      setIsDragOver(false);
      const file = ev.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  const onDragOver = React.useCallback(
    (ev: React.DragEvent<HTMLDivElement>) => {
      ev.preventDefault();
      setIsDragOver(true);
    },
    [],
  );

  const onDragLeave = React.useCallback(
    (_ev: React.DragEvent<HTMLDivElement>) => {
      setIsDragOver(false);
    },
    [],
  );

  const onPick = () => inputRef.current?.click();

  const onFileChange = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (file) void handleFile(file);
    // 같은 파일 재선택 가능하도록 reset
    ev.target.value = "";
  };

  const reset = () => {
    setInternalStatus({ kind: "idle" });
    onReset?.();
  };

  return (
    <div className={cn("w-full", className)}>
      <div
        role="button"
        tabIndex={0}
        aria-label="카카오톡 CSV 파일 업로드 영역"
        aria-busy={isBusy || undefined}
        onClick={isBusy ? undefined : onPick}
        onKeyDown={(ev) => {
          if (!isBusy && (ev.key === "Enter" || ev.key === " ")) {
            ev.preventDefault();
            onPick();
          }
        }}
        onDrop={onDrop}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        className={cn(
          "relative flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
          "border-border bg-card/40",
          isDragOver && "border-primary bg-primary/5",
          isBusy && "cursor-progress opacity-90",
          !isBusy && "cursor-pointer hover:bg-muted/50",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          onChange={onFileChange}
          tabIndex={-1}
        />

        {status.kind === "idle" && (
          <>
            <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UploadCloud className="size-6" aria-hidden />
            </div>
            <div className="space-y-1">
              <p className="text-base font-medium text-foreground">
                CSV 파일을 여기로 끌어오거나 클릭해서 선택하세요
              </p>
              <p className="text-sm text-muted-foreground">
                카카오톡 PC에서 채팅방 → 메뉴 → 대화 내보내기 (.csv 또는 .txt)
              </p>
              <p className="text-xs text-muted-foreground">
                최대 50MB · 데이터는 브라우저를 떠나지 않습니다
              </p>
            </div>
          </>
        )}

        {status.kind === "reading" && (
          <div className="w-full max-w-md space-y-3">
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <FileText className="size-4" aria-hidden />
              <span className="truncate">{status.fileName}</span>
            </div>
            <Progress value={status.progress} aria-label="파일 읽는 중" />
            <p className="text-xs text-muted-foreground">
              파일을 읽는 중… {status.progress}%
            </p>
          </div>
        )}

        {status.kind === "parsing" && (
          <div className="w-full max-w-md space-y-3">
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <FileText className="size-4" aria-hidden />
              <span className="truncate">{status.fileName}</span>
            </div>
            <Progress value={null} aria-label="파싱 중" className="animate-pulse" />
            <p className="text-xs text-muted-foreground">
              메시지를 분석하고 있어요. 큰 파일은 조금 더 걸릴 수 있어요…
            </p>
          </div>
        )}

        {status.kind === "done" && (
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2 text-sm text-foreground">
              <FileText className="size-4" aria-hidden />
              <span className="font-medium">{status.fileName}</span>
              <span className="text-muted-foreground">분석 완료</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(ev) => {
                ev.stopPropagation();
                reset();
              }}
            >
              <X aria-hidden /> 다른 파일 분석하기
            </Button>
          </div>
        )}

        {status.kind === "error" && (
          <div className="flex flex-col items-center gap-3 text-destructive">
            <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="size-6" aria-hidden />
            </div>
            <p className="max-w-md text-sm font-medium">{status.message}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(ev) => {
                ev.stopPropagation();
                reset();
              }}
            >
              다시 시도하기
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default DropZone;
