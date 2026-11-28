"use client";

import { useEffect, useRef } from "react";
import { MAX_CLUE_LENGTH } from "@/lib/antiCheese";

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy: boolean;
  autoFocusKey: number;
}

export default function GuessInput({ value, onChange, onSubmit, busy, autoFocusKey }: Props) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [autoFocusKey]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy) onSubmit();
      }}
      className="flex gap-1.5"
    >
      <input
        ref={ref}
        value={value}
        // One word: spaces simply can't be typed.
        onChange={(e) => onChange(e.target.value.replace(/\s/g, ""))}
        maxLength={MAX_CLUE_LENGTH}
        placeholder="Your word"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-label="Your one-word clue"
        className="h-12 min-w-0 flex-1 border-2 border-line bg-surface px-3 text-base font-semibold uppercase tracking-wide outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-muted focus:border-strong"
      />
      <button
        type="submit"
        disabled={busy || !value}
        className="h-12 shrink-0 bg-fg px-5 text-sm font-bold uppercase tracking-wider text-bg transition-opacity disabled:opacity-25"
      >
        {busy ? "…" : "Enter"}
      </button>
    </form>
  );
}
