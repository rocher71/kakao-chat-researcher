"use client";

import * as React from "react";
import {
  KeyRound,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Eye,
  EyeOff,
  Trash2,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  getKey,
  setKey as saveKey,
  clearKey,
  maskKey,
  isValidShape,
} from "@/lib/ai";

/**
 * ApiKeyVault — BYOK Anthropic API 키 보관 UI.
 *
 * 동작:
 *  - localStorage에 저장된 키가 있으면 마스킹 표시 + 삭제 버튼
 *  - 없으면 입력 폼 + 형식 검증
 *  - onKeyChange로 부모(page.tsx)에 키 존재 여부 알림
 *
 * 보안:
 *  - 입력은 type=password (어깨너머/스크린샷 보호)
 *  - 키는 lib/ai/key-vault를 통해서만 저장/조회
 *  - 콘솔/URL/form action에 키를 노출하지 않음
 *  - 삭제는 사용자 confirm 후 즉시 적용
 */
export type ApiKeyVaultProps = {
  /** 키 저장/삭제 등 상태가 바뀔 때 부모에게 알림. true=키 있음. */
  onKeyChange?: (hasKey: boolean) => void;
  className?: string;
};

export function ApiKeyVault({ onKeyChange, className }: ApiKeyVaultProps) {
  const [draft, setDraft] = React.useState("");
  const [savedMask, setSavedMask] = React.useState<string | null>(null);
  const [showDraft, setShowDraft] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [savedFlash, setSavedFlash] = React.useState(false);

  // onKeyChange를 ref에 보관해 effect 의존성 폭주 방지
  const onKeyChangeRef = React.useRef(onKeyChange);
  React.useEffect(() => {
    onKeyChangeRef.current = onKeyChange;
  }, [onKeyChange]);

  // 마운트 시 localStorage에서 복원
  React.useEffect(() => {
    const existing = getKey();
    if (existing) {
      setSavedMask(maskKey(existing));
      onKeyChangeRef.current?.(true);
    } else {
      onKeyChangeRef.current?.(false);
    }
  }, []);

  const onSave = () => {
    const candidate = draft.trim();
    setError(null);

    if (!candidate) {
      setError("키를 입력해주세요.");
      return;
    }
    if (!isValidShape(candidate)) {
      setError(
        "키 형식이 올바르지 않아요. sk-ant-로 시작해야 하고, 충분히 길어야 해요.",
      );
      return;
    }

    try {
      saveKey(candidate);
      setSavedMask(maskKey(candidate));
      setDraft("");
      setShowDraft(false);
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1800);
      onKeyChangeRef.current?.(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "저장에 실패했어요.");
    }
  };

  const onClear = () => {
    if (typeof window === "undefined") return;
    const ok = window.confirm("저장된 API 키를 삭제할까요?");
    if (!ok) return;
    clearKey();
    setSavedMask(null);
    setError(null);
    onKeyChangeRef.current?.(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onSave();
    }
  };

  return (
    <section
      id="api-key-vault"
      className={cn("rounded-2xl border bg-card p-5", className)}
      aria-label="API 키 보관함"
    >
      <header className="mb-3">
        <h3 className="flex items-center gap-2 text-base font-semibold">
          <KeyRound className="size-4" aria-hidden />
          API 키 보관함
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Anthropic API 키는 이 브라우저(localStorage)에만 저장돼요. 우리 서버나
          외부로 절대 전송되지 않고, 페이지를 닫아도 다음에 다시 쓸 수 있게
          기억돼요. 언제든 아래 삭제 버튼으로 지울 수 있어요.
        </p>
      </header>

      {/* 저장된 키 표시 */}
      {savedMask ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background px-3 py-2.5">
            <div className="flex items-center gap-2 text-sm">
              <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
              <span className="font-mono">{savedMask}</span>
              <span className="text-muted-foreground">저장됨</span>
              {savedFlash && (
                <span className="flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-300">
                  <Check className="size-3" aria-hidden /> 저장 완료
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClear}
              aria-label="저장된 API 키 삭제"
            >
              <Trash2 className="size-3.5" aria-hidden /> 삭제
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="ak-input" className="text-xs">
            Anthropic API 키
          </Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="ak-input"
                type={showDraft ? "text" : "password"}
                placeholder="sk-ant-..."
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  if (error) setError(null);
                }}
                onKeyDown={onKeyDown}
                className="pr-9 font-mono text-sm"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "ak-error" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowDraft((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
                aria-label={showDraft ? "키 숨기기" : "키 보이기"}
                tabIndex={-1}
              >
                {showDraft ? (
                  <EyeOff className="size-4" aria-hidden />
                ) : (
                  <Eye className="size-4" aria-hidden />
                )}
              </button>
            </div>
            <Button type="button" onClick={onSave} disabled={!draft.trim()}>
              저장
            </Button>
          </div>

          {error && (
            <p
              id="ak-error"
              role="alert"
              className="flex items-start gap-1.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              <span>{error}</span>
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <a
          href="https://console.anthropic.com/settings/keys"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
        >
          Anthropic 콘솔에서 키 발급
          <ExternalLink className="size-3" aria-hidden />
        </a>
        <span>비용은 본인 Anthropic 계정에 청구돼요.</span>
      </div>
    </section>
  );
}

export default ApiKeyVault;
