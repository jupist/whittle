"use client";

import { useEffect, useState } from "react";

export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="rise relative w-full max-w-sm border border-line bg-surface p-6 shadow-[0_4px_23px_rgba(0,0,0,0.2)]"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 p-1 text-lg leading-none text-muted hover:text-fg">
          ✕
        </button>
        <h2 className="mb-4 text-center text-sm font-bold uppercase tracking-widest">{title}</h2>
        {children}
      </div>
    </div>
  );
}

interface StatsProps {
  open: boolean;
  onClose: () => void;
  text: string | null;
  stats: { played: number; average: number; best: number; streak: number };
}

export default function StatsModal({ open, onClose, text, stats }: StatsProps) {
  const [copied, setCopied] = useState(false);

  async function share() {
    if (!text) return;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* user cancelled */
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Statistics">
      <dl className="grid grid-cols-4 gap-2 text-center">
        {(
          [
            ["Played", stats.played],
            ["Average", stats.average],
            ["Best", stats.best],
            ["Streak", stats.streak],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex flex-col-reverse">
            <dt className="text-[11px] text-muted">{k}</dt>
            <dd className="text-3xl font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {text && (
        <button
          onClick={share}
          className="mt-6 h-12 w-full bg-green text-sm font-bold uppercase tracking-wider text-white"
        >
          {copied ? "Copied" : "Share"}
        </button>
      )}
    </Modal>
  );
}
