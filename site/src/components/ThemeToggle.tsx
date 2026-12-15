import { useEffect, type MouseEvent } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'site-theme';

const readStoredTheme = (): Theme | null => {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : null;
  } catch {
    return null;
  }
};

const writeStoredTheme = (theme: Theme) => {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Theme still applies for the current session if storage is unavailable.
  }
};

const getAppliedTheme = (): Theme => {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
};

const applyTheme = (theme: Theme) => {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.documentElement.style.colorScheme = theme;
};

export function ThemeToggle() {
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (event: MediaQueryListEvent) => {
      if (readStoredTheme()) return;
      const nextTheme = event.matches ? 'dark' : 'light';
      applyTheme(nextTheme);
    };

    mediaQuery.addEventListener('change', handleSystemThemeChange);
    return () => {
      mediaQuery.removeEventListener('change', handleSystemThemeChange);
    };
  }, []);

  const toggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const nextTheme = getAppliedTheme() === 'dark' ? 'light' : 'dark';
    const commit = () => {
      applyTheme(nextTheme);
      writeStoredTheme(nextTheme);
    };
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      commit();
      return;
    }
    if (root.classList.contains('theme-reveal')) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    // Stop at the farthest corner so the visible reveal lasts the full duration.
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--theme-origin', `${x}px ${y}px`);
    root.style.setProperty('--theme-radius', `${Math.ceil(radius)}px`);
    root.classList.add('theme-reveal');
    const transition = document.startViewTransition(commit);
    transition.finished.finally(() => {
      root.classList.remove('theme-reveal');
      root.style.removeProperty('--theme-origin');
      root.style.removeProperty('--theme-radius');
    });
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="切换主题"
      className="theme-toggle inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors focus-visible:outline-primary focus-visible:-outline-offset-2"
    >
      <span className="relative size-[17px]" aria-hidden="true">
        <Sun className="theme-icon absolute inset-0 size-full dark:-rotate-90 dark:scale-50 dark:opacity-0" />
        <Moon className="theme-icon absolute inset-0 size-full rotate-90 scale-50 opacity-0 dark:rotate-0 dark:scale-100 dark:opacity-100" />
      </span>
    </button>
  );
}
