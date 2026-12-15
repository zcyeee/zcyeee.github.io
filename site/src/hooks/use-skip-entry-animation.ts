import { useEffect, useState } from 'react';
import { isReactSnapPrerender } from '@/lib/prerender';

/**
 * 首屏入场由 CSS 负责，快照和 hydration 不再额外等待视口信号。
 * 返回 true 表示这次挂载属于首屏，AnimatedSection 会在接管后单独处理屏外元素。
 */
let hasHydrated = false;

export function useSkipEntryAnimation(): boolean {
  const [skipEntry] = useState(() => isReactSnapPrerender() || !hasHydrated);

  useEffect(() => {
    hasHydrated = true;
  }, []);

  return skipEntry;
}
