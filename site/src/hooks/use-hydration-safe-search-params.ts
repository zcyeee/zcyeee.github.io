import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isReactSnapPrerender } from '@/lib/prerender';

const EMPTY_PARAMS = new URLSearchParams();
const subscribe = () => () => {};

export function useHydrated() {
  return useSyncExternalStore(subscribe, () => !isReactSnapPrerender(), () => false);
}

/**
 * 决定渲染内容用的查询参数：hydration 那一遍视为空，随后立即以真实值重渲染；
 * hydration 之后才挂载的组件（站内路由切换）直接拿到真实值。
 *
 * 预渲染快照按路径保存，拍摄时不带查询参数：`/?page=2` 拿到的是第 1 页的快照，
 * `/?category=...` 拿到的也是未筛选的文章列表。
 * 首帧若直接读查询参数，文本对不上，React 会判定 hydration 失败，丢掉整棵预渲染 DOM 重画；
 * 只差在属性上则不会被修正，链接会一直指向快照里的地址。
 *
 * 要改写查询参数时仍用 useSearchParams 拿到的真实值。
 */
export function useHydrationSafeSearchParams(search?: string): URLSearchParams {
  const [searchParams] = useSearchParams();
  const hydrated = useHydrated();
  if (!hydrated) return EMPTY_PARAMS;
  return search === undefined ? searchParams : new URLSearchParams(search);
}
