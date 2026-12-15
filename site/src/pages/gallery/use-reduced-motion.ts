import { useSyncExternalStore } from 'react';

// Motion 的 useReducedMotion 只读取挂载时的偏好。切换系统设置后，下一次筛选也应立即生效。
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
function subscribeMotion(onChange: () => void) {
  reducedMotion.addEventListener('change', onChange);
  return () => reducedMotion.removeEventListener('change', onChange);
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribeMotion, () => reducedMotion.matches, () => false);
}
