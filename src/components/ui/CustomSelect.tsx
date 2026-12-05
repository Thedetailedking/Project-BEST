"use client";

import {
  Listbox,
  ListboxButton,
  ListboxOption,
  ListboxOptions,
} from "@headlessui/react";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
}

interface CustomSelectProps<T extends string> {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SelectOption<T>>;
  disabled?: boolean;
}

export function CustomSelect<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled = false,
}: CustomSelectProps<T>) {
  const selected = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--muted)]">
        {label}
      </span>
      <Listbox value={value} onChange={onChange} disabled={disabled}>
        {({ open }) => (
          <div className="relative">
            <ListboxButton className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] px-3 text-left text-sm font-medium text-[var(--ink)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)]">
              <span className="block min-w-0 truncate">{selected?.label ?? "Select"}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                  open ? "rotate-180" : ""
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </ListboxButton>

            <ListboxOptions
              transition
              anchor="bottom start"
              className="z-50 mt-1.5 max-h-64 w-[var(--button-width)] min-w-[180px] origin-top overflow-y-auto overscroll-contain rounded-xl border border-[var(--hairline-strong)] bg-[var(--surface)] p-1 shadow-xl transition-[transform,opacity] duration-180 ease-[cubic-bezier(0.23,1,0.32,1)] focus:outline-none data-[closed]:scale-95 data-[closed]:opacity-0"
            >
              {options.map((option) => (
                <ListboxOption
                  key={option.value}
                  value={option.value}
                  className="group flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-[var(--body)] transition-colors duration-100 data-[focus]:bg-[var(--canvas-soft)] data-[focus]:text-[var(--ink)] data-[selected]:font-medium data-[selected]:text-[var(--ink)]"
                >
                  <span className="block min-w-0 truncate">{option.label}</span>
                  <Check
                    className="h-4 w-4 shrink-0 text-[var(--primary-ink)] opacity-0 group-data-[selected]:opacity-100"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </ListboxOption>
              ))}
            </ListboxOptions>
          </div>
        )}
      </Listbox>
    </div>
  );
}
