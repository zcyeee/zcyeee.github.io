import { useInView } from 'framer-motion';
import { useCallback, useEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { useSkipEntryAnimation } from '@/hooks/use-skip-entry-animation';
import { useRevealWhenScrolledPast } from '@/hooks/use-scrolled-past';
import { isReactSnapPrerender } from '@/lib/prerender';

type InViewOptions = NonNullable<Parameters<typeof useInView>[1]>;
type InViewMargin = InViewOptions extends { margin?: infer M } ? M : undefined;

interface AnimatedSectionProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  margin?: InViewMargin;
  amount?: number | 'some' | 'all';
}

function useSectionEntry({
  margin = '-100px',
  amount = 0.15,
}: Pick<AnimatedSectionProps, 'margin' | 'amount'>) {
  const ref = useRef<HTMLDivElement | null>(null);
  const isInView = useInView(ref, { once: true, margin, amount });
  // 瞬间滚过的区块也要显示，但不能把它当成首屏，重新等待整段入场。
  const [entrySource, setEntrySource] = useState<'initial' | 'passed'>();
  const skipEntry = useSkipEntryAnimation();
  /** 首屏区块是否已被「收回」到入场起始态，等着滚进视口再播。详见下方 effect。 */
  const [retracted, setRetracted] = useState(false);

  const setNode = useCallback(
    (node: HTMLDivElement | null) => {
      ref.current = node;
      if (!node || entrySource) return;
      const rect = node.getBoundingClientRect();
      const viewHeight = window.innerHeight || document.documentElement.clientHeight;
      const viewWidth = window.innerWidth || document.documentElement.clientWidth;
      const isVisible =
        rect.bottom >= 0 &&
        rect.top <= viewHeight &&
        rect.right >= 0 &&
        rect.left <= viewWidth;
      if (isVisible) {
        setEntrySource('initial');
      }
    },
    [entrySource]
  );

  // CSS 入场没有视口概念，屏幕外的区块会跟着首帧一起播完 —— 等用户滚下去时早已全部
  // 显示好，第一次访问就完全看不到逐段揭示。所以挂载之后把仍整块在视口下方的区块
  // 收回起始态（那一刻它在屏幕外，用户看不见这次变化），揭示权交还给 useInView。
  //
  // 两处时机上的讲究：
  // 1. 判断只能放在挂载之后。首次渲染必须和快照逐字一致，否则 hydration 不匹配，
  //    React 会丢掉整棵预渲染 DOM 重画（移动端实测阻塞主线程一秒以上）。
  // 2. 量尺寸放进 rAF，免得在 hydration 提交的同一帧里给每个区块强制一次重排；
  //    回调仍在下一次绘制前跑完，而这些区块本就在屏幕外，看不到这次收回。
  useEffect(() => {
    if (!skipEntry || retracted) return;
    // 快照里若写进起始态，静态页面就是一片空白 —— 归档页曾经栽在这上面
    if (isReactSnapPrerender()) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const id = requestAnimationFrame(() => {
      const node = ref.current;
      if (!node) return;
      // 用当刻的滚动位置判断：慢网络下 JS 要几秒才落地，用户可能早就翻下去了，
      // 那些已经看过的区块必须原样留着，不能收回去重播。
      const viewHeight = window.innerHeight || document.documentElement.clientHeight;
      if (node.getBoundingClientRect().top < viewHeight) return;
      setRetracted(true);
    });
    return () => cancelAnimationFrame(id);
  }, [skipEntry, retracted]);

  const revealFromScrolledPast = useCallback(() => setEntrySource('passed'), []);

  // 首屏、站内切换和滚动揭示共用 CSS 动画。只有站内新挂载或已经收回的
  // 屏外区块才需要等视口信号；快照和 hydration 首帧始终直接输出 enter-*。
  const holdingStart = (!skipEntry || retracted) && !isInView && !entrySource;
  useRevealWhenScrolledPast(ref, holdingStart, revealFromScrolledPast);

  return {
    ref: skipEntry ? ref : setNode,
    pending: holdingStart,
    initial: skipEntry ? !retracted : entrySource === 'initial',
  };
}

type RevealGroupProps = ComponentPropsWithoutRef<'div'> & Pick<AnimatedSectionProps, 'margin' | 'amount'>;

/** 共用一次视口观察，由组内元素编排动画，容器本身不位移。 */
export function RevealGroup({ margin, amount, ...props }: RevealGroupProps) {
  const { ref, pending, initial } = useSectionEntry({ margin, amount });
  return <div {...props} ref={ref} data-reveal={pending ? 'pending' : initial ? 'initial' : 'scroll'} />;
}

export function AnimatedSection({
  children,
  className = '',
  delay = 0,
  margin,
  amount,
}: AnimatedSectionProps) {
  const { ref, pending } = useSectionEntry({ margin, amount });
  return (
    <div
      ref={ref}
      className={`${pending ? 'entry-pending-up' : 'enter-up'} ${className}`}
      style={delay ? { animationDelay: `${delay}s` } : undefined}
    >
      {children}
    </div>
  );
}
