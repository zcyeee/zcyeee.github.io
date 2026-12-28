import { useEffect, type MouseEvent } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'site-theme';
const darkMode = window.matchMedia('(prefers-color-scheme: dark)');
const getSystemTheme = (): Theme => darkMode.matches ? 'dark' : 'light';

const readStoredTheme = (): Theme | null => {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : null;
  } catch {
    return null;
  }
};

const writeStoredTheme = (theme: Theme | null) => {
  try {
    if (theme === null) window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, theme);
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

// 导航栏和目录抽屉各有一个切换按钮，系统主题只在站点布局中监听一次。
export function SystemThemeSync() {
  useEffect(() => {
    const restoreTheme = (event?: PageTransitionEvent) => {
      // 普通首屏已在挂载时同步；从浏览器前进/后退缓存恢复时才需要重查。
      if (event && !event.persisted) return;
      const system = getSystemTheme();
      const stored = readStoredTheme();
      // 只记住与系统不同的选择。离开期间系统已经切到该颜色时，旧偏好也应失效。
      if (stored === system) writeStoredTheme(null);
      const theme = stored ?? system;
      if (getAppliedTheme() !== theme) applyTheme(theme);
    };
    const followSystem = () => {
      // 即使当前页面已经是这个颜色，也要恢复跟随，避免下次刷新又读到旧偏好。
      writeStoredTheme(null);
      applyTheme(getSystemTheme());
    };

    restoreTheme();
    darkMode.addEventListener('change', followSystem);
    window.addEventListener('pageshow', restoreTheme);
    return () => {
      darkMode.removeEventListener('change', followSystem);
      window.removeEventListener('pageshow', restoreTheme);
    };
  }, []);

  return null;
}

export function ThemeToggle() {
  const toggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    const root = document.documentElement;
    const nextTheme = getAppliedTheme() === 'dark' ? 'light' : 'dark';
    const commit = () => {
      applyTheme(nextTheme);
      writeStoredTheme(nextTheme === getSystemTheme() ? null : nextTheme);
    };
    if (!document.startViewTransition || !('pseudoElement' in KeyframeEffect.prototype)
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      commit();
      return;
    }
    if (root.classList.contains('theme-reveal')) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const origin = `${x}px ${y}px`;
    const radius = Math.ceil(Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y)));
    const easing = getComputedStyle(root).getPropertyValue('--ease-travel').trim();

    // 圆心和半径只给快照用。写成根元素的继承变量会让长文里的每个公式节点也参与重算。
    root.classList.add('theme-reveal');
    const transition = document.startViewTransition(commit);
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${origin})`, `circle(${radius}px at ${origin})`] },
        { duration: 750, easing, pseudoElement: '::view-transition-new(root)' },
      );
    }, () => {
      // 视口变化或过渡被打断时，浏览器仍会提交新主题。
    });
    transition.finished.finally(() => root.classList.remove('theme-reveal'));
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
