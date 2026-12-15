import * as React from "react"
import { isReactSnapPrerender } from "@/lib/prerender"

const mobile = window.matchMedia('(max-width: 767px)')

function subscribe(onChange: () => void) {
  mobile.addEventListener('change', onChange)
  return () => mobile.removeEventListener('change', onChange)
}

export function useIsMobile() {
  // 快照和 hydration 首帧均按桌面布局。站内返回则同步取真实宽度，
  // 让手机列表在恢复滚动位置之前就渲染正确的页码和文章。
  return React.useSyncExternalStore(subscribe, () => !isReactSnapPrerender() && mobile.matches, () => false)
}
