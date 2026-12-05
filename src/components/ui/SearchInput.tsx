"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";

interface SearchInputProps {
  label: string;
  value: string;
  onDebouncedChange: (value: string) => void;
  placeholder?: string;
  delayMs?: number;
}

export function SearchInput({
  label,
  value,
  onDebouncedChange,
  placeholder = "Search name, email, phone, or ID",
  delayMs = 200,
}: SearchInputProps) {
  const [prevPropValue, setPrevPropValue] = useState(value);
  const [localValue, setLocalValue] = useState(value);

  if (value !== prevPropValue) {
    setPrevPropValue(value);
    setLocalValue(value);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (localValue !== value) {
        onDebouncedChange(localValue);
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, localValue, onDebouncedChange, value]);

  function handleClear() {
    setLocalValue("");
    onDebouncedChange("");
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label
        htmlFor="participant-search"
        className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]"
      >
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--muted)]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          id="participant-search"
          type="text"
          inputMode="search"
          value={localValue}
          onChange={(event) => setLocalValue(event.target.value)}
          placeholder={placeholder}
          className="h-11 w-full rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] pr-12 pl-10 text-base text-[var(--ink)] placeholder:text-[var(--muted)] transition-colors duration-150 focus:border-[var(--primary)] focus:outline-none sm:text-sm"
        />
        {localValue.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="absolute top-1/2 right-0 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--muted)] transition-colors duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
