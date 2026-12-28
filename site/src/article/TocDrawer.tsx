import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { List, X } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';
import type { TocViewProps } from './ArticleToc';
import { TocAnchor } from './CompactToc';
import { useTocTransition } from './use-toc-transition';
import './toc-drawer.css';

/** 列表两端渐隐区的高度，与 toc-drawer.css 里的 scroll-padding 一致 */
const EDGE = 22;

// 只从顶部把手和标题区开始拖动。列表保留原生惯性滚动，滑到顶也不会误关。
function usePullToDismiss(close: () => void) {
  const sheet = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    start: number;
    offset: number;
    height: number;
    time: number;
    y: number;
    speed: number;
  } | null>(null);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return;
    const panel = sheet.current;
    if (!panel) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { bottom, height } = panel.getBoundingClientRect();
    // 回弹中再次按下时从当前位置接手，但只有这次手指移动的距离计入关闭阈值。
    const offset = Math.max(0, bottom - window.innerHeight);
    drag.current = {
      id: event.pointerId, start: event.clientY, offset, height,
      time: event.timeStamp, y: event.clientY, speed: 0,
    };
    panel.dataset.grabbed = '';
    panel.dataset.dragging = '';
    backdrop.current?.setAttribute('data-dragging', '');
    panel.style.setProperty('--pull', `${offset}px`);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dy = Math.max(0, gesture.offset + event.clientY - gesture.start);
    const dt = event.timeStamp - gesture.time;
    if (dt > 0) {
      gesture.speed = (event.clientY - gesture.y) / dt;
      gesture.y = event.clientY;
      gesture.time = event.timeStamp;
    }
    sheet.current?.style.setProperty('--pull', `${dy}px`);
    backdrop.current?.style.setProperty('--shade', String(Math.max(0, 1 - dy / gesture.height)));
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    const dy = event.clientY - gesture.start;
    const flick = dy > 28 && event.timeStamp - gesture.time < 80 && gesture.speed > 0.65;
    sheet.current?.removeAttribute('data-dragging');
    backdrop.current?.removeAttribute('data-dragging');
    if (event.type === 'pointerup' && (flick || dy > Math.min(110, gesture.height * 0.25))) {
      close();
      return;
    }
    sheet.current?.style.removeProperty('--pull');
    backdrop.current?.style.removeProperty('--shade');
  }

  return {
    sheet,
    backdrop,
    handlers: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}

type DrawerContentsProps = TocViewProps & { handlers: ReturnType<typeof usePullToDismiss>['handlers'] };

interface Group {
  /** 大节或独立条目在 items 里的下标 */
  index: number;
  /** 收在这个大节下的小节下标 */
  children: number[];
}

// 小节挂到所属大节下面；排在第一个大节之前的小节没有归属，单独成行。
function groupItems(items: TocViewProps['items']): Group[] {
  const groups: Group[] = [];
  items.forEach((item, index) => {
    const parent = groups[groups.length - 1];
    if (item.level === 3 && parent && items[parent.index].id === item.section) parent.children.push(index);
    else groups.push({ index, children: [] });
  });
  return groups;
}

function DrawerContents({ items, activeIndex, onJump, handlers }: DrawerContentsProps) {
  const list = useRef<HTMLElement>(null);
  const groups = groupItems(items);
  const section = items[activeIndex]?.section;

  useLayoutEffect(() => {
    const nav = list.current;
    if (!nav) return;
    // 仅在打开时定位到当前章节，之后由读者自由滚动目录。
    const active = nav.querySelector<HTMLElement>('[aria-current]');
    if (active) nav.scrollTop = active.offsetTop + (active.offsetHeight - nav.clientHeight) / 2;

    const updateFade = () => {
      const rest = nav.scrollHeight - nav.clientHeight - nav.scrollTop;
      nav.style.setProperty('--fade-start', `${Math.max(0, Math.min(EDGE, nav.scrollTop))}px`);
      nav.style.setProperty('--fade-end', `${Math.max(0, Math.min(EDGE, rest))}px`);
    };
    updateFade();
    const observer = new ResizeObserver(updateFade);
    observer.observe(nav);
    if (nav.firstElementChild) observer.observe(nav.firstElementChild);
    nav.addEventListener('scroll', updateFade, { passive: true });
    return () => {
      observer.disconnect();
      nav.removeEventListener('scroll', updateFade);
    };
  }, []);

  const renderLink = (index: number) => (
    <TocAnchor
      href={`#${items[index].id}`}
      aria-current={index === activeIndex ? 'location' : undefined}
      data-section={items[index].id === section || undefined}
      onFollow={() => onJump(index)}
    >
      {items[index].text}
    </TocAnchor>
  );

  return (
    <>
      <div className="toc-sheet-head" {...handlers}>
        <Dialog.Title>文章目录</Dialog.Title>
        <ThemeToggle />
        <Dialog.Close aria-label="关闭目录" className="toc-sheet-close"><X size={16} /></Dialog.Close>
      </div>
      <nav ref={list} aria-label="文章目录">
        <ol>
          {groups.map(({ index, children }) => (
            <li key={items[index].id}>
              {renderLink(index)}
              {children.length > 0 && (
                <ol>
                  {children.map(child => <li key={items[child].id}>{renderLink(child)}</li>)}
                </ol>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

export function TocDrawer(props: TocViewProps) {
  const { present, motionProps } = useTocTransition('drawer');
  const [open, setOpen] = useState(false);
  const pending = useRef<number | null>(null);
  const { sheet, backdrop, handlers } = usePullToDismiss(() => setOpen(false));
  const slot = document.getElementById('article-toc-slot');
  if (!slot) return null;

  return (
    <Dialog.Root
      open={open && present}
      onOpenChange={next => {
        if (next) pending.current = null;
        setOpen(next);
      }}
    >
      {createPortal(
        <Dialog.Trigger inert={!present} aria-label="文章目录" title="文章目录" className="toc-trigger">
          <motion.span {...motionProps}><List size={19} /></motion.span>
        </Dialog.Trigger>,
        slot,
      )}
      <Dialog.Portal>
        <Dialog.Overlay ref={backdrop} data-slot="dialog-overlay" className="toc-backdrop" />
        <Dialog.Content
          ref={sheet}
          aria-describedby={undefined}
          data-share-hide=""
          className="toc-sheet"
          onCloseAutoFocus={() => {
            // 等退场动画结束、底层页面恢复滚动后再定位，避免抽屉和正文同时移动。
            const index = pending.current;
            pending.current = null;
            if (index !== null) props.onJump(index);
          }}
        >
          <DrawerContents
            {...props}
            handlers={handlers}
            onJump={index => {
              pending.current = index;
              setOpen(false);
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
