import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { useLocation, useViewTransitionState, type Location } from 'react-router-dom';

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

export function useReadingPosition() {
  const location = useLocation();
  const readingSource: ReadingSource | undefined = location.state?.readingSource;
  const previousSource = useRef<ReadingSource | undefined>(undefined);
  const articleTransition = useViewTransitionState('/blog/:slug');
  const sharedTitle = useRef<HTMLElement | null>(null);

  // 路由过渡开始时旧页面还在。只捕获可见的文章标题，读到正文深处时不从屏外飞回。
  useLayoutEffect(() => {
    if (!articleTransition || !previousSource.current) return;
    const heading = document.querySelector<HTMLElement>('main[data-article] h1');
    if (!heading || !titleInView(heading)) return;
    heading.classList.add('return-title');
    sharedTitle.current = heading;
    return () => {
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
      if (reduced) return;
      const row = document.getElementById(returning.id);
      // 同一篇文章可能同时出现在精选和近期博客中，必须按入口配对。
      const title = row?.querySelector<HTMLElement>('[data-post-title]');
      if (sharedTitle.current && title && titleInView(title)) {
        list?.classList.add('title-return');
        title.classList.add('return-title');
        sharedTitle.current = title;
      } else {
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
