import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Outlet, ScrollRestoration, useLocation, useViewTransitionState } from 'react-router-dom';
import { BookOpen, Rss } from 'lucide-react';
import { siteConfig } from '@/data/siteConfig';
import { usePostPrefetch } from '@/article/use-post-prefetch';
import { useHydrationSafeSearchParams } from '@/hooks/use-hydration-safe-search-params';
import { getScrollKey, titleInView, useReadingPosition } from '@/hooks/use-reading-position';
import { SectionLink } from '@/components/SectionLink';
import { SystemThemeSync, ThemeToggle } from '@/components/ThemeToggle';
import { getPostBySlug } from '@/content/posts-loader';
import './navigation.css';

function useNavElevation() {
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    // 只在页首的 72px 内更新胶囊，不让滚动触发整个 Layout 重渲染。
    let previous = 0;
    const update = () => {
      const lift = Math.min(1, Math.max(0, window.scrollY / 72));
      if (lift === previous) return;
      previous = lift;
      nav.style.setProperty('--nav-lift', String(lift));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return navRef;
}

function useReadingHeader(articleTitle?: string) {
  const [showTitle, setShowTitle] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const progress = progressRef.current;
    const heading = document.querySelector('main h1');
    const article = document.querySelector('main article');
    if (!articleTitle || !progress || !heading || !article) return;
    const touch = window.matchMedia('(pointer: coarse)');
    // Safari 到达页面两端时可能继续报告越界的 scrollY，回弹不算反向阅读。
    const scrollPosition = () => Math.max(0, Math.min(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    let lastY = scrollPosition();
    let delta = 0;
    let frame = 0;

    const update = () => {
      frame = 0;
      const y = scrollPosition();
      const movement = y - lastY;
      lastY = y;
      // Reach 100% at the end of the article, excluding sharing controls and footer.
      const end = window.scrollY + article.getBoundingClientRect().bottom - window.innerHeight;
      const pastTitle = heading.getBoundingClientRect().bottom <= progress.getBoundingClientRect().bottom;
      const fraction = end > 0 ? Math.min(1, Math.max(0, lastY / end)) : 0;
      progress.style.transform = `scaleX(${fraction})`;
      if (!pastTitle) {
        delta = 0;
        setShowTitle(false);
        return;
      }
      // 触屏下滑需要更明确的阅读意图，上滑则更快唤回导航。窗口大小变化不打断累计。
      if (!movement) return;
      if (Math.sign(movement) !== Math.sign(delta)) delta = 0;
      delta += movement;
      const threshold = touch.matches ? (delta > 0 ? 24 : 16) : 10;
      if (Math.abs(delta) >= threshold) {
        setShowTitle(delta > 0);
        delta = 0;
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(article);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      setShowTitle(false);
    };
  }, [articleTitle]);

  return { showTitle: !!articleTitle && showTitle, progressRef };
}

function useProfileTransition(locationKey: string) {
  const aboutTransition = useViewTransitionState('/about');
  const homeTransition = useViewTransitionState('/');
  const blogTransition = useViewTransitionState('/blog');
  const active = aboutTransition && (homeTransition || blogTransition);
  const canShare = useRef(true);

  // 过渡开始时检查旧页，locationKey 变化时检查恢复滚动位置后的新页。
  // 任一端的姓名不完整可见，就保留页面自身的淡入淡出。
  useLayoutEffect(() => {
    if (!active) {
      canShare.current = true;
      return;
    }
    if (!canShare.current) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading || !titleInView(heading)) {
      canShare.current = false;
      return;
    }
    heading.classList.add('profile-travel');
    return () => heading.classList.remove('profile-travel');
  }, [active, locationKey]);
}

function NavIndicator({ index }: { index: number }) {
  // Commit duration and destination together. CSS can then reverse a slide
  // from its current position, even on a second click mid-transition.
  const [slide, setSlide] = useState({ index, steps: 0 });
  if (slide.index !== index) {
    setSlide({ index, steps: Math.abs(index - slide.index) });
  }

  return (
    <span
      aria-hidden="true"
      className="nav-indicator"
      style={{
        width: `${100 / siteConfig.navItems.length}%`,
        transform: `translateX(${index * 100}%)`,
        '--nav-duration': `${slide.steps ? 280 + (slide.steps - 1) * 50 : 0}ms`,
      } as CSSProperties}
    >
      {/* 只重启内层的拉伸，外层平移在快速连点时可以从当前位置折返。 */}
      <span key={index} className="block h-full rounded-full bg-primary/10 dark:bg-primary/15" />
    </span>
  );
}

export function Layout() {
  const location = useLocation();
  const navRef = useNavElevation();
  const readingSource = useReadingPosition();
  // 搜索词和分类只随站内 history 传递，不放进分享的文章链接。
  const params = useHydrationSafeSearchParams(readingSource?.blogSearch);
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const slug = path.match(/^\/blog\/([^/]+)$/)?.[1];
  const articleTitle = slug ? getPostBySlug(slug)?.title : undefined;
  const activePath = slug || path === '/blog' ? '/' : path;
  const activeIndex = siteConfig.navItems.findIndex(item => item.path === activePath);
  const { showTitle, progressRef } = useReadingHeader(articleTitle);
  useProfileTransition(location.key);
  const blogTarget = slug && params.get('from') !== 'archive' ? { pathname: '/', search: params.toString() } : '/';
  usePostPrefetch();

  return (
    <div className="flex min-h-svh flex-col">
      <SystemThemeSync />
      <ScrollRestoration getKey={getScrollKey} />
      <header data-share-hide="" id="site-header" className="nav-slide-down pointer-events-none fixed inset-x-0 top-0 z-50 pr-[var(--removed-body-scroll-bar-size,0px)]">
        <nav
          ref={navRef}
          aria-label="主导航"
          data-reading={showTitle || undefined}
          className="site-nav pointer-events-auto relative mx-auto mt-4 grid w-[calc(100%-2rem)] max-w-[23rem] grid-cols-1 items-center overflow-hidden rounded-full border py-0.5 pl-1.5 pr-0.5 backdrop-blur-xl"
        >
          <div
            className={`nav-layer col-start-1 row-start-1 flex items-center ${showTitle ? '-translate-y-2 opacity-0' : ''}`}
            inert={showTitle}
          >
            <div className="nav-items relative grid flex-1 grid-flow-col auto-cols-fr">
              {activeIndex !== -1 && <NavIndicator index={activeIndex} />}
              {siteConfig.navItems.map(({ path: href, label }) => (
                <SectionLink
                  key={href}
                  to={href === '/' ? blogTarget : href}
                  state={readingSource?.section === href ? { restoreKey: readingSource.scrollKey } : undefined}
                  aria-current={activePath === href ? 'page' : undefined}
                  className={`relative flex h-11 items-center justify-center text-sm tracking-wider transition-colors duration-200 focus-visible:rounded-full focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                    activePath === href ? 'font-medium text-primary' : 'text-foreground/75'
                  }`}
                >
                  {label}
                </SectionLink>
              ))}
            </div>
            <span className="ml-1.5 mr-0.5 h-3.5 w-px bg-border/80" aria-hidden="true" />
            <ThemeToggle />
          </div>
          {articleTitle && (
            <div
              aria-hidden={!showTitle}
              className={`nav-layer reading-title pointer-events-none col-start-1 row-start-1 flex min-w-0 items-center justify-center gap-2 px-4 text-sm font-medium ${
                showTitle ? '' : 'translate-y-2 opacity-0'
              }`}
            >
              <BookOpen className="size-4 shrink-0 text-primary" />
              <span className="truncate">{articleTitle}</span>
            </div>
          )}
          {articleTitle && (
            <>
              {/* 目录挂载后原位替换主题按钮，独立于导航层，阅读时仍可操作。 */}
              <div id="article-toc-slot" className="col-start-1 row-start-1 flex justify-self-end" />
              <span
                ref={progressRef}
                aria-hidden="true"
                className="reading-progress pointer-events-none absolute inset-x-5 bottom-0 h-[1.5px] origin-left scale-x-0 rounded-full bg-primary/65"
              />
            </>
          )}
        </nav>
      </header>

      <main
        data-article={slug}
        className="flex-1 pt-[86px] sm:pt-[77px]"
        style={{ '--page-view': slug ? 'article' : `section-${activeIndex}` } as CSSProperties}
      >
        <Outlet />
      </main>

      {/* 文章页的小帆船已经分隔了正文和页脚。 */}
      <footer data-share-hide="" className={articleTitle ? 'article-frame' : 'mx-auto w-full max-w-5xl px-6 sm:px-10'}>
        <div className={`flex items-center justify-between text-xs text-muted-foreground ${
          articleTitle ? 'px-1 pb-6 pt-2 md:px-6' : 'border-t border-border/70 py-4 sm:py-5'
        }`}>
          <p>{siteConfig.footerText}</p>
          <a className="inline-flex items-center gap-1.5 py-1 hover:text-primary" href={`${siteConfig.siteUrl}/rss.xml`} type="application/rss+xml">
            <Rss className="size-3.5" aria-hidden="true" /> RSS
          </a>
        </div>
      </footer>
    </div>
  );
}
