"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Moon, Sun } from "lucide-react";

export type ThemeMode = "dark" | "light";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "best-event-hub-theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Always initialize to "dark" on SSR and initial hydration pass so server and client HTML match.
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const hydrated = useRef(false);

  useEffect(() => {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") {
      // Sync DOM attribute set by THEME_INIT_SCRIPT once on mount without hydration mismatch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setThemeState(attr);
    }
    hydrated.current = true;
  }, []);

  useEffect(() => {
    if (!hydrated.current) {
      return;
    }
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures in restricted browser modes.
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    hydrated.current = true;
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    hydrated.current = true;
    setThemeState((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const nextLabel = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={nextLabel}
      className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-medium whitespace-nowrap text-[var(--body)] transition-[transform,color,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--muted)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-[var(--ink)]"
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4 shrink-0 text-[var(--accent-warm)]" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0 text-[var(--primary-ink)]" strokeWidth={1.75} aria-hidden="true" />
      )}
      <span className="hidden font-mono text-xs whitespace-nowrap sm:inline">
        {theme === "dark" ? "Dark" : "Light"}
      </span>
    </button>
  );
}
