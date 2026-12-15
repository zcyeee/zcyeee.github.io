import { ArrowRight } from 'lucide-react';
import { Sailscape } from '@/components/Sailscape';
import { SectionLink } from '@/components/SectionLink';
import { useSeo } from '@/hooks/use-seo';

/**
 * 兜底路由。`/blog/:slug` 能匹配任意 slug，坏文章链接由 BlogPost 自己处理；
 * 这里接的是完全不匹配其他路由的路径（如 /foo、/blog/a/b/c）。
 */
export function NotFound() {
  useSeo({ title: '404 · 页面未找到', description: '该页面不存在或已被移动。' });

  return (
    <section className="lost-at-sea flex min-h-[calc(100svh-11.25rem)] flex-col items-center justify-center px-6 pb-12 text-center">
      <Sailscape />
      <h1 className="section-heading mt-4">
        <span className="mb-2 block font-mono text-sm tracking-[0.25em] text-primary">404</span>
        小船迷航了
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">你要找的页面不存在，或已被移走。</p>
      <SectionLink to="/" className="group mt-5 inline-flex items-center gap-1.5 py-2 text-sm text-primary">
        <span className="text-link">返回首页</span>
        <ArrowRight className="link-arrow" aria-hidden="true" />
      </SectionLink>
    </section>
  );
}
