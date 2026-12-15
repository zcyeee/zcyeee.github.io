import { Link, useLocation, useResolvedPath, type LinkProps } from 'react-router-dom';
import { getScrollKey, rememberTitleOrigin, type ReadingSource } from '@/hooks/use-reading-position';

/** Register the forward transition so React Router can also animate a history POP. */
export function SectionLink({ to, ...props }: LinkProps) {
  const current = useLocation();
  const target = useResolvedPath(to);
  const transition = typeof document.startViewTransition === 'function'
    && current.pathname.replace(/\/+$/, '') !== target.pathname.replace(/\/+$/, '')
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return <Link {...props} to={to} viewTransition={transition} />;
}

/** Keep the exact listing and clicked row with this article's history entry. */
export function ArticleLink({ id, ...props }: Omit<LinkProps, 'state' | 'onClick'> & { id: string }) {
  const location = useLocation();
  const archive = location.pathname.replace(/\/+$/, '') === '/archive';
  const readingSource: ReadingSource = {
    section: archive ? '/archive' : '/',
    scrollKey: getScrollKey(location),
    blogSearch: archive ? undefined : location.search,
    id,
  };
  return <SectionLink {...props} id={id} state={{ readingSource }} onClick={rememberTitleOrigin} />;
}
