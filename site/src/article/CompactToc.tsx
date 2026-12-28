import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { motion } from 'framer-motion';
import type { TocViewProps } from './ArticleToc';
import { useTocTransition } from './use-toc-transition';

const OPEN_DELAY = 160;
const CLOSE_DELAY = 220;
type RailAim = { index: number; offset: number };

// 在点击时处理浏览器默认行为，实际定位可以等手机抽屉关闭、正文解除滚动锁后再执行。
export function TocAnchor({ onFollow, ...props }: ComponentPropsWithoutRef<'a'> & { onFollow: () => void }) {
  return (
    <a
      {...props}
      onClick={event => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onFollow();
      }}
    />
  );
}

/** 滚动时暂停文字的悬停反馈，避免静止指针下的标题逐行移动。 */
export function DesktopTocList({ children, viewport }: {
  children: ReactNode;
  viewport: RefObject<HTMLElement | null>;
}) {
  useEffect(() => {
    const win = viewport.current;
    if (!win) return;
    let timer = 0;
    const scrolling = () => {
      win.toggleAttribute('data-scrolling', true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => win.removeAttribute('data-scrolling'), 110);
    };
    win.addEventListener('scroll', scrolling, { passive: true });
    return () => {
      window.clearTimeout(timer);
      win.removeEventListener('scroll', scrolling);
      win.removeAttribute('data-scrolling');
    };
  }, [viewport]);

  return <ol className="toc-links">{children}</ol>;
}

function centerCurrent(list: HTMLElement) {
  const row = list.querySelector<HTMLAnchorElement>('a[aria-current]');
  list.scrollTop = row ? row.offsetTop + (row.offsetHeight - list.clientHeight) / 2 : 0;
}

type RailLinksProps = TocViewProps & {
  railList: RefObject<HTMLElement | null>;
  onHover: (index: number) => void;
};

function RailLinks({ items, activeIndex, onJump, railList, onHover }: RailLinksProps) {
  const activeSection = items[activeIndex]?.section;

  return (
    <nav ref={railList} aria-label="文章目录" className="relative min-h-0 overflow-y-auto overscroll-contain px-3 py-2">
      <DesktopTocList viewport={railList}>
        {items.map((item, index) => (
          <li key={item.id}>
            <TocAnchor
              href={`#${item.id}`}
              aria-current={index === activeIndex ? 'location' : undefined}
              className={`toc-entry relative flex items-center rounded-lg py-2 pr-3 leading-5 transition-colors focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                item.level === 2 ? 'pl-3 font-medium' : 'pl-7 text-muted-foreground'
              } ${item.id === activeSection ? 'text-primary' : ''}`}
              onPointerEnter={event => {
                if (event.pointerType === 'mouse') onHover(index);
              }}
              onFollow={() => onJump(index)}
            >
              <span className="min-w-0 break-words">{item.text}</span>
            </TocAnchor>
          </li>
        ))}
      </DesktopTocList>
    </nav>
  );
}

// 把每条刻度上下各半格的范围映射到对应链接的整个高度。单行与换行标题交界时，
// 横向移入仍能点到预览的那一项。边界留 1px，避免滚动位置取整后命中相邻链接。
function followRail(list: HTMLElement, aim: RailAim, height: number) {
  const panel = list.parentElement;
  const index = Math.round(aim.index);
  const row = list.getElementsByTagName('a')[index];
  if (!panel || !row) return;
  const rowHeight = row.offsetHeight;
  const inRow = Math.max(1, Math.min(rowHeight - 1, (aim.index - index + 0.5) * rowHeight));
  const above = row.offsetTop + inRow - aim.offset;
  const below = list.scrollHeight - above;
  const half = height / 2;

  const previous = list.querySelector('[data-preview]');
  if (previous !== row) {
    previous?.removeAttribute('data-preview');
    row.setAttribute('data-preview', '');
  }
  // 中段只滚动列表，首尾收短面板的空白端，让第一项、最后一项和短目录也能对齐指针。
  panel.style.top = `calc(50% - ${Math.min(half, above)}px)`;
  panel.style.bottom = `calc(50% - ${Math.min(half, below)}px)`;
  list.scrollTop = Math.max(0, above - half);
}

export function TocRail(props: TocViewProps) {
  const { present, motionProps } = useTocTransition('rail');
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const timer = useRef(0);
  const frame = useRef(0);
  const aim = useRef<RailAim | null>(null);
  const panelId = useId();

  const close = () => {
    window.clearTimeout(timer.current);
    trigger.current?.style.removeProperty('--toc-pointer');
    setOpen(false);
  };

  const sync = () => {
    frame.current = 0;
    if (listRef.current && viewport.current && aim.current) {
      followRail(listRef.current, aim.current, viewport.current.clientHeight);
    }
  };

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!open || !list) return;
    if (aim.current) {
      sync();
    } else {
      // 键盘或触屏打开时，清除上一次鼠标预览留下的位置。
      list.parentElement?.style.removeProperty('top');
      list.parentElement?.style.removeProperty('bottom');
      centerCurrent(list);
    }
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      list.querySelector('[data-preview]')?.removeAttribute('data-preview');
    };
  }, [open]);

  // 横线只沿 X 轴缩放，首尾中心始终不动。用连续下标驱动距离衰减，不在 pointermove 中重渲染。
  const track = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType !== 'mouse') return;
    const rail = event.currentTarget;
    const first = rail.firstElementChild?.getBoundingClientRect();
    const last = rail.lastElementChild?.getBoundingClientRect();
    if (!first || !last || last.top <= first.top) return;
    const distance = last.top - first.top;
    const fraction = (event.clientY - first.top - first.height / 2) / distance;
    const index = Math.max(0, Math.min(1, fraction)) * (props.items.length - 1);
    rail.style.setProperty('--toc-pointer', index.toFixed(2));
    aim.current = { index, offset: (fraction - 0.5) * distance };
    if (open && !frame.current) frame.current = requestAnimationFrame(sync);
  };

  useEffect(() => {
    if (!present) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (root.current?.contains(document.activeElement)) trigger.current?.focus({ preventScroll: true });
      close();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [present]);

  return (
    <aside inert={!present} data-share-hide="" className="toc-rail pointer-events-none absolute inset-y-0 z-20">
      <motion.div {...motionProps} ref={viewport} className="toc-viewport flex h-[var(--toc-h)] items-center">
        <div
          ref={root}
          className="pointer-events-auto relative flex items-center"
          onPointerEnter={event => {
            if (event.pointerType !== 'mouse') return;
            window.clearTimeout(timer.current);
            if (!open) timer.current = window.setTimeout(() => setOpen(true), OPEN_DELAY);
          }}
          onPointerLeave={event => {
            if (event.pointerType !== 'mouse') return;
            trigger.current?.style.removeProperty('--toc-pointer');
            window.clearTimeout(timer.current);
            if (open && !event.currentTarget.querySelector(':focus-visible')) {
              timer.current = window.setTimeout(close, CLOSE_DELAY);
            }
          }}
          onBlur={event => {
            if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
          }}
        >
          <button
            ref={trigger}
            type="button"
            aria-label="文章目录"
            aria-expanded={open}
            aria-controls={panelId}
            onPointerEnter={track}
            onPointerMove={track}
            onPointerLeave={() => {
              // 快速横移时先处理最后一次移动，进入文字区后不再自动滚动。
              if (frame.current) {
                cancelAnimationFrame(frame.current);
                sync();
              }
              aim.current = null;
            }}
            onClick={event => {
              window.clearTimeout(timer.current);
              // 单击跳过悬停等待，键盘和触屏再次激活则收起。
              if (!event.detail) aim.current = null;
              setOpen(aim.current !== null || !open);
            }}
            className="toc-marks flex w-11 flex-col items-start justify-between rounded-xl py-3 pl-2 focus-visible:outline-primary"
            // 最长的刻度列也要让首尾两项避开文字区的渐隐边缘。
            style={{ height: `min(var(--toc-h) - 3rem, ${24 + props.items.length * 11}px)` }}
          >
            {props.items.map((item, index) => (
              <span
                key={item.id}
                aria-hidden="true"
                data-level={item.level}
                data-active={index === props.activeIndex || undefined}
                style={{ '--toc-index': index } as CSSProperties}
              />
            ))}
          </button>
          <div id={panelId} inert={!open} className="toc-popover absolute left-full flex max-h-[var(--toc-h)] flex-col">
            <RailLinks
              {...props}
              railList={listRef}
              onHover={index => {
                listRef.current?.querySelector('[data-preview]')?.removeAttribute('data-preview');
                trigger.current?.style.setProperty('--toc-pointer', String(index));
              }}
              onJump={index => {
                props.onJump(index);
                close();
              }}
            />
          </div>
        </div>
      </motion.div>
    </aside>
  );
}

