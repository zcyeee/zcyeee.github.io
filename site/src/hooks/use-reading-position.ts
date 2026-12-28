import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { createBrowserRouter, useLocation, useViewTransitionState, type Location } from 'react-router-dom';
import { isReactSnapPrerender } from '@/lib/prerender';

export interface ReadingSource {
  section: '/' | '/archive';
  scrollKey: string;
  id: string;
  blogSearch?: string;
}

// 浏览器后退复用原历史条目；导航栏会新建条目，但应取回同一份列表位置。
export function getScrollKey(location: Location): string {
  return location.state?.restoreKey ?? (location.key === 'default'
    ? `default:${location.pathname}${location.search}${location.hash}`
    : location.key);
}

let nativeReturnKey: string | undefined;

export function createReadingRouter(...args: Parameters<typeof createBrowserRouter>) {
  // window 本身是 popstate 的目标。必须先于路由注册，不能靠 capture 抢在它前面。
  const onPopState = (event: PopStateEvent) => {
    const source: ReadingSource | undefined = router.state.location.state?.readingSource;
    nativeReturnKey = event.hasUAVisualTransition ? source?.scrollKey : undefined;
  };
  window.addEventListener('popstate', onPopState);
  const router = createBrowserRouter(...args);

  // React Router 7.13 会为 POP 重放之前登记的过渡，但不会传递 hasUAVisualTransition。
  // 仅在原生手势回到原列表时同步提交，保留 ScrollRestoration，跳过重复快照。
  const { subscribe, dispose } = router;
  router.subscribe = notify => subscribe((state, options) => {
    if (state.navigation.state !== 'idle') return notify(state, options);
    if (state.historyAction !== 'POP') nativeReturnKey = undefined;
    const nativeReturn = nativeReturnKey && nativeReturnKey === getScrollKey(state.location);
    notify(state, nativeReturn ? { ...options, viewTransitionOpts: undefined, flushSync: true } : options);
  });
  router.dispose = () => {
    window.removeEventListener('popstate', onPopState);
    dispose();
  };
  return router;
}

let titleOrigin: { href: string; rect: DOMRect; fontSize: number } | undefined;

/** Only capture the title for a same-tab article navigation. */
export function rememberTitleOrigin(event: MouseEvent<HTMLAnchorElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.currentTarget;
  const title = link.querySelector('[data-post-title]') ?? link;
  titleOrigin = { href: link.pathname, rect: title.getBoundingClientRect(), fontSize: parseFloat(getComputedStyle(title).fontSize) };
}

export function titleInView(title: HTMLElement) {
  const rect = title.getBoundingClientRect();
  const navBottom = document.getElementById('site-header')?.getBoundingClientRect().bottom ?? 0;
  return rect.width > 0 && rect.top >= navBottom && rect.bottom <= window.innerHeight;
}

// 标记随文章卸载的容器，而不是两页共用的 main，避免新页面也被整屏捕获。
const ARTICLE_PAGE = 'main[data-article] > :first-child';

// 入场结束时读者可能已经在滚动。停稳后再找空闲时间，新的滚动会撤销排队的任务。
function deferExitPreparation(article: Element, body: HTMLElement) {
  let timer: number | undefined;
  let idle: number | undefined;

  function cancel() {
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  }
  function cleanup() {
    cancel();
    body.removeEventListener('animationend', onEntryEnd);
    window.removeEventListener('scroll', schedule, true);
  }
  function prepare() {
    if (document.documentElement.classList.contains('theme-reveal')) {
      schedule();
      return;
    }
    cleanup();
    article.classList.add('article-exit');
  }
  function schedule() {
    cancel();
    timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        idle = window.requestIdleCallback(prepare);
      } else {
        prepare();
      }
    }, 200);
  }
  function onEntryEnd(event: AnimationEvent) {
    if (event.animationName !== 'enterUp') return;
    body.removeEventListener('animationend', onEntryEnd);
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    schedule();
  }
  body.addEventListener('animationend', onEntryEnd);
  return cleanup;
}

export function useReadingPosition() {
  const location = useLocation();
  const readingSource: ReadingSource | undefined = location.state?.readingSource;
  const previousSource = useRef<ReadingSource | undefined>(undefined);
  const articleTransition = useViewTransitionState('/blog/:slug');
  const sharedTitle = useRef<HTMLElement | null>(null);

  // WebKit 更换根元素的快照名会重算长文样式，避开入场、阅读滚动和主题过渡。
  useEffect(() => {
    if (articleTransition || isReactSnapPrerender() || !document.startViewTransition) return;
    const article = document.querySelector(ARTICLE_PAGE);
    const body = article?.querySelector<HTMLElement>('[data-article-body]');
    if (article && body) return deferExitPreparation(article, body);
  }, [articleTransition, location.key]);

  // 立即返回或未收到入场事件时，在旧页快照前补上标记。
  useLayoutEffect(() => {
    if (!articleTransition) return;
    const article = document.querySelector(ARTICLE_PAGE);
    if (!article) return;
    const heading = article.querySelector('h1');
    if (previousSource.current && heading && titleInView(heading)) {
      heading.classList.add('return-title');
      sharedTitle.current = heading;
    }
    article.classList.add('article-exit');
    return () => {
      article.classList.remove('article-exit');
      sharedTitle.current?.classList.remove('return-title');
      sharedTitle.current = null;
    };
  }, [articleTransition]);

  // ScrollRestoration 已在子组件的 layout effect 中完成定位。这里仅负责动画。
  useLayoutEffect(() => {
    const returning = previousSource.current;
    previousSource.current = readingSource;
    const source = titleOrigin;
    titleOrigin = undefined;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (returning && returning.scrollKey === getScrollKey(location)) {
      const list = document.querySelector('main > :first-child');
      list?.classList.add('listing-return');
      if (reduced || returning.scrollKey === nativeReturnKey) return;
      const row = document.getElementById(returning.id);
      // 同一篇文章可能同时出现在精选和近期博客中，必须按入口配对。
      const title = row?.querySelector<HTMLElement>('[data-post-title]');
      if (sharedTitle.current && title && titleInView(title)) {
        list?.classList.add('title-return');
        title.classList.add('return-title');
        sharedTitle.current = title;
      } else {
        list?.classList.add('listing-reveal');
        row?.animate?.([
          { backgroundColor: 'hsl(var(--primary) / .09)' },
          { backgroundColor: 'transparent' },
        ], { duration: 1100, easing: 'ease-out' });
      }
      return;
    }

    // Measure after scroll reset; the outgoing and incoming titles share the same left baseline.
    if (!source || source.href !== location.pathname || reduced) return;
    const title = document.querySelector('main h1');
    if (!title || !title.animate) return;
    const rect = title.getBoundingClientRect();
    const style = getComputedStyle(title);
    const scale = source.fontSize / parseFloat(style.fontSize);
    const easing = style.getPropertyValue('--ease-travel').trim() || 'ease-in-out';
    title.animate([
      { transform: `translate(${source.rect.left - rect.left}px, ${source.rect.top - rect.top}px) scale(${scale})` },
      { transform: 'none' },
    ], { duration: 440, easing });
  }, [location, readingSource]);

  return readingSource;
}
