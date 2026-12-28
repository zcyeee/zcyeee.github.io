import { useIsPresent } from 'framer-motion';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** 只移动吸附窗口或按钮内的图标，整篇文章高的定位容器和导航热区保持不动。 */
export function useTocTransition(mode: 'wide' | 'rail' | 'drawer') {
  const present = useIsPresent();
  const hidden = mode === 'drawer'
    ? { opacity: 0, scale: 0.75 }
    : { opacity: 0, x: mode === 'wide' ? -8 : -4 };

  // 入场、退场时分别读取偏好。新旧目录短暂重叠，只有新目录参与交互。
  const reduce = reducedMotion.matches;
  // 抽屉和入口一起卸载，给面板的 200ms 下滑退场留出一帧。
  const exitDuration = mode === 'drawer' ? 0.22 : 0.12;
  return {
    present,
    motionProps: {
      initial: reduce ? false : hidden,
      animate: { opacity: 1, x: 0, scale: 1 },
      transition: { duration: reduce ? 0 : 0.18, delay: reduce ? 0 : 0.04, ease: 'easeOut' as const },
      exit: { ...hidden, transition: { duration: reduce ? 0 : exitDuration, ease: 'easeOut' as const } },
    },
  };
}
