import { animate, AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type RefObject,
} from 'react';
import { MARKDOWN_ROOT_ATTR, REFERENCE_TITLE } from './markdown-root';
import { isReactSnapPrerender } from '@/lib/prerender';
import { DesktopTocList, TocAnchor, TocRail } from './CompactToc';
import { TocDrawer } from './TocDrawer';
import { useTocTransition } from './use-toc-transition';

/**
 * 三种目录共用正文的大节（h2）、小节（h3）、阅读位置和跳转逻辑。
 *
 * 线上的正文是直接复用的预渲染 HTML（见 article/prerendered-article、article/article-html），
 * 浏览器拿不到 Markdown 原文，所以标题只能从渲染好的 DOM 里收集。
 */

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
  /** 所属大节（h2）的 id；排在第一个大节之前的小节为空串 */
  section: string;
}

interface Collected {
  key: string;
  items: TocItem[];
  /** 与 items 一一对应 */
  headings: HTMLElement[];
}

export interface TocViewProps {
  items: TocItem[];
  activeIndex: number;
  onJump: (index: number) => void;
}

interface ArticleTocProps {
  /**
   * 目录的定位容器，也是目录吸附的活动范围：须为 relative、占满页面宽度、从页头顶端延伸到正文区域底边。
   * 标题从其中的正文根节点收集。
   */
  contentRef: RefObject<HTMLElement | null>;
  /** 正文渲染出来后给出、换一篇时随之变化；正文还没出来时为 null */
  contentKey: string | null;
}

const wide = window.matchMedia('(min-width: 1440px)');
const hasRailSpace = window.matchMedia('(min-width: 1024px)');

function subscribeMode(onChange: () => void) {
  wide.addEventListener('change', onChange);
  hasRailSpace.addEventListener('change', onChange);
  return () => {
    wide.removeEventListener('change', onChange);
    hasRailSpace.removeEventListener('change', onChange);
  };
}

const getMode = () => wide.matches ? 'wide' : hasRailSpace.matches ? 'rail' : 'drawer';

/** 标题上沿越过这条线（距视口顶部，略低于固定导航栏下沿）就算读到了这一节 */
const ACTIVE_LINE = 120;
/** 两端渐隐区最长占窗口高度的比例 */
const FADE_RATIO = 0.3;
const SPIN = { duration: 0.38, ease: [0.22, 1, 0.36, 1] as const };
const RESUME_DELAY = 320;

interface WheelLayout {
  /** 各条目相对列表顶端的位置与高度，与 items 一一对应 */
  tops: number[];
  heights: number[];
  listHeight: number;
  windowHeight: number;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** 当前项完整落在清晰区时只移动蓝线，进入渐隐区才把它带回中央。 */
function scrollTarget(layout: WheelLayout, index: number, scrollTop: number): number {
  const { tops, heights, listHeight, windowHeight } = layout;
  if (index < 0 || listHeight <= windowHeight) return 0;
  const top = tops[index] - scrollTop;
  const edge = windowHeight * FADE_RATIO;
  if (top >= edge && top + heights[index] <= windowHeight - edge) return scrollTop;
  return clamp(tops[index] + (heights[index] - windowHeight) / 2, 0, listHeight - windowHeight);
}

function headingText(heading: HTMLElement): string {
  const clone = heading.cloneNode(true) as HTMLElement;
  // KaTeX 每个公式同时输出 MathML 和 HTML 两份，直接取 textContent 会混进 TeX 原文和重复的字符
  clone.querySelectorAll('.katex-mathml').forEach((node) => node.remove());
  return (clone.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function collectHeadings(container: HTMLElement | null): Omit<Collected, 'key'> | null {
  const root = container?.querySelector<HTMLElement>(`[${MARKDOWN_ROOT_ATTR}]`);
  if (!root) return null;

  const items: TocItem[] = [];
  const headings: HTMLElement[] = [];
  let section = '';
  let inReferences = false;
  // 只收正文的直接子节点：折叠块（details）里的标题默认收起，跳过去也看不到
  for (const heading of root.querySelectorAll<HTMLElement>(':scope > h2[id], :scope > h3[id]')) {
    const text = headingText(heading);
    if (!text) continue;
    const level = heading.tagName === 'H2' ? 2 : 3;
    if (level === 2) {
      // 参考资料不是正文的一节，连同它下面的小节都不进目录；读到那里时高亮停在最后一节正文
      inReferences = REFERENCE_TITLE.test(text);
      section = heading.id;
    }
    if (inReferences) continue;
    items.push({ id: heading.id, text, level, section });
    headings.push(heading);
  }
  return { items, headings };
}

function findActive(headings: HTMLElement[]): number {
  if (headings.length === 0) return -1;
  const viewHeight = window.innerHeight;
  const remaining = Math.max(0, document.documentElement.scrollHeight - viewHeight - window.scrollY);
  // 滚到页底时，最后几节的标题可能永远到不了 ACTIVE_LINE：
  // 算出滚到底时最后一节离 ACTIVE_LINE 还差多少，在收尾这一程里把判定线平滑往下放，避免最后 2px 才跳变
  const lastEndTop = headings[headings.length - 1].getBoundingClientRect().top - remaining;
  const shortfall = Math.max(0, lastEndTop - ACTIVE_LINE);
  const range = Math.max(shortfall, viewHeight * 0.35);
  const line =
    shortfall > 0 && remaining < range
      ? ACTIVE_LINE + ((range - remaining) / range) * (shortfall + 2)
      : ACTIVE_LINE;

  let active = -1;
  for (let i = 0; i < headings.length; i += 1) {
    if (headings[i].getBoundingClientRect().top > line) break;
    active = i;
  }
  return active;
}

export function ArticleToc({ contentRef, contentKey }: ArticleTocProps) {
  const mode = useSyncExternalStore(subscribeMode, getMode, getMode);
  const reduceMotion = useReducedMotion();
  const [collected, setCollected] = useState<Collected | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  /** 点目录跳转、页面平滑滚动期间，高亮停在点中的那一项，不跟着途经的各节闪 */
  const lockedIndexRef = useRef<number | null>(null);
  const settleTimerRef = useRef(0);
  const current = collected?.key === contentKey ? collected : null;

  useEffect(() => {
    // 快照与 hydration 首帧均不渲染目录，正文挂载后再收集一次，切换宽度无需重新读取 DOM。
    if (isReactSnapPrerender() || contentKey === null) return;
    // 量布局放进 rAF，免得在正文提交的同一帧里强制一次重排
    const frame = requestAnimationFrame(() => {
      const next = collectHeadings(contentRef.current);
      if (!next || next.items.length < 2) return;
      setCollected({ key: contentKey, ...next });
      setActiveIndex(findActive(next.headings));
    });
    return () => cancelAnimationFrame(frame);
  }, [contentKey, contentRef]);

  useEffect(() => {
    if (!current) return;
    const { headings } = current;
    let frame = 0;

    const update = () => {
      frame = 0;
      if (lockedIndexRef.current === null) setActiveIndex(findActive(headings));
    };
    const schedule = () => {
      if (lockedIndexRef.current !== null) {
        window.clearTimeout(settleTimerRef.current);
        // 平滑滚动停稳后只解锁，不重算 activeIndex：点在靠页底的小节时标题到不了 ACTIVE_LINE，
        // 重算会把刚点中的高亮立刻跳走；解锁后下一次用户滚动会自然接管
        settleTimerRef.current = window.setTimeout(() => {
          lockedIndexRef.current = null;
        }, 150);
      }
      if (frame === 0) frame = requestAnimationFrame(update);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== 0) cancelAnimationFrame(frame);
      window.clearTimeout(settleTimerRef.current);
      lockedIndexRef.current = null;
    };
  }, [current]);

  if (!current) return null;

  const onJump = (index: number) => {
    const heading = current.headings[index];
    if (!heading?.isConnected) return;
    lockedIndexRef.current = index;
    window.clearTimeout(settleTimerRef.current);
    // 目标若已在位（不触发 scroll 事件），兜底解锁，免得锁一直留到下次滚动
    settleTimerRef.current = window.setTimeout(() => {
      lockedIndexRef.current = null;
    }, 200);
    setActiveIndex(index);
    heading.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  const View = mode === 'wide' ? WideToc : mode === 'rail' ? TocRail : TocDrawer;
  return (
    <AnimatePresence key={current.key}>
      <View key={mode} items={current.items} activeIndex={activeIndex} onJump={onJump} />
    </AnimatePresence>
  );
}

/** 宽屏球面目录。手动浏览走原生滚动，只有跟随正文时才主动调整位置。 */
function WideToc({ items, activeIndex, onJump }: TocViewProps) {
  const { present, motionProps } = useTocTransition('wide');
  const reduceMotion = useReducedMotion();
  const windowRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [wheel, setWheel] = useState<WheelLayout | null>(null);
  const [hovering, setHovering] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const resumeTimer = useRef(0);
  const placed = useRef(false);

  // 量出每个条目的位置。ResizeObserver 挂上时会先回调一次，之后条目折行变化（窗口变宽变窄）再量
  useEffect(() => {
    const list = listRef.current;
    const win = windowRef.current;
    if (!list || !win) return;
    const observer = new ResizeObserver(() => {
      const rows = rowRefs.current.slice(0, items.length);
      setWheel({
        tops: rows.map((row) => row?.offsetTop ?? 0),
        heights: rows.map((row) => row?.offsetHeight ?? 0),
        listHeight: list.offsetHeight,
        windowHeight: win.clientHeight,
      });
    });
    observer.observe(list);
    observer.observe(win);
    return () => observer.disconnect();
  }, [items]);

  useEffect(() => () => window.clearTimeout(resumeTimer.current), []);

  // 移入时中断跟随，点击也不挪动鼠标下的条目。键盘浏览由原生滚动和 scroll-padding 保证可见。
  useEffect(() => {
    const win = windowRef.current;
    if (!wheel || !win || hovering || focusInside) return;
    const start = win.scrollTop;
    const target = scrollTarget(wheel, activeIndex, start);
    const initial = !placed.current;
    placed.current = true;
    if (start === target) return;
    if (initial || reduceMotion) {
      win.scrollTop = target;
      return;
    }
    const controls = animate(start, target, {
      ...SPIN,
      onUpdate: value => { win.scrollTop = value; },
    });
    return () => controls.stop();
  }, [wheel, hovering, focusInside, activeIndex, reduceMotion]);

  // 只在还有内容的那一端弯曲、渐隐。只变换文字，保留每一行完整的点击区域。
  useEffect(() => {
    const win = windowRef.current;
    if (!wheel || !win) return;
    const rows = rowRefs.current.slice(0, wheel.tops.length);
    const half = wheel.windowHeight / 2;
    const fadeZone = wheel.windowHeight * FADE_RATIO;
    const range = Math.max(0, wheel.listHeight - wheel.windowHeight);
    const apply = () => {
      const y = clamp(win.scrollTop, 0, range);
      const top = Math.min(y, fadeZone);
      const bottom = Math.min(range - y, fadeZone);
      win.style.setProperty('--toc-fade-top', `${top}px`);
      win.style.setProperty('--toc-fade-bottom', `${bottom}px`);
      rows.forEach((row, i) => {
        if (!row) return;
        const fromCenter = wheel.tops[i] + wheel.heights[i] / 2 - y - half;
        const depth = Math.min(1, Math.abs(fromCenter) / half) * (fromCenter < 0 ? top : bottom) / fadeZone;
        row.style.setProperty('--toc-depth', (depth * depth).toFixed(4));
      });
    };
    apply();
    win.addEventListener('scroll', apply, { passive: true });
    return () => win.removeEventListener('scroll', apply);
  }, [wheel]);

  const browseToFocused = (event: FocusEvent<HTMLElement>) => {
    setFocusInside(event.target.matches(':focus-visible'));
  };
  const leaveFocus = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusInside(false);
  };

  const activeSection = items[activeIndex]?.section;
  const indicatorIndex = Math.max(0, activeIndex);

  return (
    // 右边缘停在正文区域左边缘（页面中线左侧 480px）再往左 28px；宽度扣掉这段距离和离视口左边的 20px
    <aside inert={!present} data-share-hide="" className="absolute inset-y-0 right-[calc(50%_+_508px)] w-[min(15rem,calc(50vw_-_528px))]">
      {/* 窗口高 --toc-h 取视口高度的 70%，矮屏上至少给上下各留约 4rem，最矮 20rem、最高 44rem；
          竖直居中在导航栏以下的区域（中线比视口中线低 2rem） */}
      <motion.nav
        {...motionProps}
        aria-label="文章目录"
        onPointerEnter={event => {
          if (event.pointerType !== 'mouse') return;
          window.clearTimeout(resumeTimer.current);
          setHovering(true);
        }}
        onPointerLeave={event => {
          if (event.pointerType !== 'mouse') return;
          resumeTimer.current = window.setTimeout(() => setHovering(false), RESUME_DELAY);
        }}
        onFocus={browseToFocused}
        onBlur={leaveFocus}
        className="toc-viewport [--toc-h:clamp(20rem,min(70vh,calc(100vh_-_12rem)),44rem)]"
      >
        {/* pl-1：窗口会裁切溢出，竖线上的高亮条比竖线宽，不留边会被切掉一半 */}
        <div
          ref={windowRef}
          data-browsing={hovering || focusInside || undefined}
          className="toc-wheel flex h-[var(--toc-h)] flex-col overflow-y-auto overflow-x-hidden pl-1"
        >
          <div ref={listRef} className="relative my-auto shrink-0 border-l border-border">
            {wheel && (
              <motion.span
                aria-hidden="true"
                className="absolute left-[-1.5px] top-0 w-0.5 rounded-full bg-primary"
                initial={false}
                animate={{
                  y: wheel.tops[indicatorIndex] + 4,
                  height: Math.max(0, wheel.heights[indicatorIndex] - 8),
                  opacity: activeIndex >= 0 ? 1 : 0,
                }}
                transition={reduceMotion ? { duration: 0 } : SPIN}
              />
            )}
            <DesktopTocList viewport={windowRef}>
              {items.map((item, index) => {
                const isActive = index === activeIndex;
                const isActiveSection = item.level === 2 && item.id === activeSection;
                return (
                  <li
                    key={item.id}
                    ref={(node) => {
                      rowRefs.current[index] = node;
                    }}
                  >
                    <TocAnchor
                      href={`#${item.id}`}
                      onPointerEnter={event => {
                        // 只在两行仍显示不全时才需要原生提示，避免悬停时遮住相邻条目。
                        const label = event.currentTarget.firstElementChild;
                        if (label && label.scrollHeight > label.clientHeight) event.currentTarget.title = item.text;
                        else event.currentTarget.removeAttribute('title');
                      }}
                      aria-current={isActive ? 'location' : undefined}
                      onFollow={() => onJump(index)}
                      className={`relative block rounded-md py-1 pr-1 leading-5 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                        item.level === 2 ? 'pl-3 text-[13px]' : 'pl-6 text-[12.5px]'
                      } ${
                        isActive
                          ? 'font-medium text-primary'
                          : isActiveSection
                            ? 'text-foreground'
                            : 'text-muted-foreground'
                      }`}
                    >
                      <span className="line-clamp-2 break-words">{item.text}</span>
                    </TocAnchor>
                  </li>
                );
              })}
            </DesktopTocList>
          </div>
        </div>
      </motion.nav>
    </aside>
  );
}
