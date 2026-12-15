import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Bookmark } from 'lucide-react';
import { BlogFilters } from './BlogFilters';
import { Sailscape } from '@/components/Sailscape';
import { AnimatedSection } from '@/components/AnimatedSection';
import { ArticleLink, SectionLink } from '@/components/SectionLink';
import { WeChatContact } from '@/components/WeChatContact';
import { countByCategory, getPostBySlug, sortedPosts, type PostMeta } from '@/content/posts-loader';
import { CATEGORIES, featuredSlugs } from '@/data/blog';
import { personalInfo } from '@/data/profile';
import { useHydrationSafeSearchParams } from '@/hooks/use-hydration-safe-search-params';
import { useIsMobile } from '@/hooks/use-mobile';
import { useSeo } from '@/hooks/use-seo';
import { Pagination } from './Pagination';

const featured = featuredSlugs.map(getPostBySlug).filter(post => post !== undefined);

function highlight(text: string, keyword: string) {
  if (!keyword || !text.toLowerCase().includes(keyword)) return text;
  const literal = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.split(new RegExp(`(${literal})`, 'gi')).map((part, index) =>
    index % 2 ? <mark key={index} className="rounded-sm bg-primary/10 text-inherit">{part}</mark> : part
  );
}

function Masthead() {
  return (
    <header className="blog-masthead relative flex min-h-44 items-center gap-2 pb-5 sm:min-h-56 sm:pb-7">
      <div className="relative z-10">
        <h1 className="flex flex-wrap items-baseline gap-x-4">
          <SectionLink to="/about" className="profile-name profile-name-zh">
            {personalInfo.name}
          </SectionLink>
          <span lang="en" className="profile-name hidden font-serif text-lg tracking-wide text-muted-foreground md:inline">{personalInfo.nameEn}</span>
        </h1>
        <p className="enter-up-sm mt-2 font-display text-sm tracking-wider text-foreground/75 [animation-delay:90ms] sm:text-[17px]">
          {personalInfo.motto}
        </p>
        <div className="mt-4 flex items-center gap-5 text-[13px] text-muted-foreground sm:mt-5">
          <SectionLink to="/about" className="enter-up-sm group -mx-2 inline-flex h-8 items-center px-2 focus-visible:outline-primary focus-visible:outline-offset-2 [animation-delay:180ms]">
            <span className="text-link inline-flex items-center gap-1">
              About Me <ArrowRight className="size-3.5 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </SectionLink>
          <WeChatContact className="enter-up-sm [animation-delay:180ms]" />
        </div>
      </div>
      <Sailscape />
    </header>
  );
}

type PostRowProps = {
  post: PostMeta;
  page: number;
  keyword: string;
  mode: 'initial' | 'filter' | 'page';
  index: number;
};

function PostRow({ post, page, keyword, mode, index }: PostRowProps) {
  // Rows retained by the next filter only move; newly inserted rows also fade in.
  const [inserted] = useState(mode === 'filter');
  const row = (
    <ArticleLink
      id={`post-${post.slug}`}
      to={`/blog/${post.slug}${page > 1 ? `?page=${page}` : ''}`}
      className={`group grid gap-x-7 gap-y-2 py-5 sm:grid-cols-[6rem_1fr_auto] sm:py-6${inserted ? ' post-insert' : ''}`}
    >
      <div className="flex items-center gap-3 text-xs text-muted-foreground sm:flex-col sm:items-start sm:gap-2 sm:pt-1.5">
        <time dateTime={post.date} className="font-mono text-[13px]">{post.date}</time>
        <span>{post.category}</span>
        <span className="sm:hidden">{post.readTime}</span>
      </div>
      <div className="min-w-0">
        <h3 className="w-fit text-lg font-semibold leading-snug sm:text-xl" data-post-title="">
          <span className="text-link">{highlight(post.title, keyword)}</span>
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-[1.8] text-muted-foreground">{highlight(post.excerpt, keyword)}</p>
      </div>
      <div className="hidden items-center gap-3 self-start pt-1.5 text-xs text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:text-foreground sm:flex">
        {post.readTime}
        <ArrowRight className="reading-arrow size-4 text-primary" aria-hidden="true" />
      </div>
    </ArticleLink>
  );
  if (mode !== 'initial') return row;
  return <AnimatedSection delay={Math.min(index, 3) * 0.09} amount={0} margin="60px">{row}</AnimatedSection>;
}

export function Blog() {
  useSeo({ path: '/' });
  const [, setParams] = useSearchParams();
  const params = useHydrationSafeSearchParams();
  const query = params.get('q') ?? '';
  const category = CATEGORIES.find(name => name === params.get('category')) ?? '';
  const [mode, setMode] = useState<PostRowProps['mode']>('initial');
  const reduceMotion = useReducedMotion();
  const [requestedPage, setRequestedPage] = useState<number | null>(null);
  const writing = useRef<HTMLElement>(null);
  const pageSize = useIsMobile() ? 5 : 8;
  const keyword = query.trim().toLowerCase();
  const matches = keyword ? sortedPosts.filter(post =>
    [post.title, post.excerpt, ...post.tags].some(text => text.toLowerCase().includes(keyword))
  ) : sortedPosts;
  const counts = countByCategory(matches);
  counts.set('', matches.length);
  const filtered = category ? matches.filter(post => post.category === category) : matches;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.max(1, Math.min(Number.parseInt(params.get('page') ?? '', 10) || 1, pageCount));
  const posts = filtered.slice((page - 1) * pageSize, page * pageSize);
  const selectedPage = Math.min(requestedPage ?? page, pageCount);
  const turning = selectedPage !== page;

  // 页码立即响应，内容只在淡出完成后替换。连点复用同一次淡出，只提交最后的目标。
  useLayoutEffect(() => {
    if (!turning) return;
    const surface = writing.current?.closest('main');
    const fade = surface?.getAnimations?.().find(animation =>
      'transitionProperty' in animation && animation.transitionProperty === 'opacity'
    );
    let cancelled = false;
    const commit = () => {
      if (cancelled) return;
      const next = new URLSearchParams(params);
      if (selectedPage === 1) next.delete('page');
      else next.set('page', String(selectedPage));
      setMode('page');
      setParams(next, { replace: true, preventScrollReset: true, flushSync: true });
      // 从刊头到页码能放进一屏时完整展示刊头，否则只在列表开头被遮住时重新定位。
      const section = writing.current;
      if (section) {
        const { top, bottom } = section.getBoundingClientRect();
        const navBottom = document.getElementById('site-header')?.getBoundingClientRect().bottom ?? 0;
        if (bottom + window.scrollY <= window.innerHeight) {
          window.scrollTo({ top: 0, behavior: 'instant' });
        } else if (top < navBottom) {
          section.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
      }
      setRequestedPage(null);
    };
    // 没有动画就立即提交。若系统中途关闭动效，finished 会拒绝，仍应完成翻页。
    Promise.resolve(fade?.finished).then(commit, commit);
    return () => { cancelled = true; };
  }, [turning, selectedPage, params, setParams]);

  const updateFilter = (key: 'category' | 'q' | 'reset', value: string) => {
    setRequestedPage(null);
    setMode('filter');
    const next = new URLSearchParams(key === 'reset' ? '' : params);
    next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="mx-auto -mt-2 max-w-5xl px-6 pb-9 sm:px-10 sm:pb-12">
      <Masthead />
      {featured.length > 0 && (
        <section className="enter-up grid grid-cols-[auto_1fr] items-start gap-5 border-y border-border/75 py-4 [animation-delay:180ms] sm:grid-cols-[6rem_1fr] sm:gap-7 sm:py-5 md:items-center">
          <h2 className="flex shrink-0 items-center gap-1.5 text-sm font-medium tracking-wider text-primary">
            <Bookmark className="size-4" aria-hidden="true" /> 精选
          </h2>
          <div className="grid gap-3 md:grid-cols-2 md:gap-8">
            {featured.map(post => (
              <ArticleLink
                key={post.slug}
                id={`featured-${post.slug}`}
                to={`/blog/${post.slug}`}
                className="group flex items-center justify-between gap-2 text-sm font-medium sm:text-[15px]"
              >
                <span className="text-link" data-post-title="">{post.title}</span>
                <ArrowRight className="link-arrow text-muted-foreground" aria-hidden="true" />
              </ArticleLink>
            ))}
          </div>
        </section>
      )}

      {/* 定位到不参与入场位移的容器，避免锚点随筛选栏的动画偏移。 */}
      <section ref={writing} id="writing" aria-busy={turning} className="mt-6 scroll-mt-[85px] sm:mt-9">
        <BlogFilters query={query} category={category} count={filtered.length} counts={counts} onChange={updateFilter} />
        <div className="post-list relative divide-y divide-border/60">
          <AnimatePresence key={page} initial={false} mode="popLayout">
            {posts.map((post, index) => (
              <motion.div
                key={post.slug}
                className={mode === 'page' ? 'page-row' : undefined}
                style={mode === 'page' ? { animationDelay: `${Math.min(index, 4) * 50}ms` } : undefined}
                layout={mode === 'filter' && !reduceMotion ? 'position' : false}
                initial={false}
                animate={{ opacity: 1, pointerEvents: 'auto' }}
                exit={{ opacity: 0, pointerEvents: 'none', transition: { duration: reduceMotion ? 0 : 0.13 } }}
                transition={{ duration: reduceMotion ? 0 : 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                <PostRow post={post} page={page} keyword={keyword} mode={mode} index={index} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>

        {!posts.length && (
          <div className="py-16 text-center text-sm text-muted-foreground">
            {category && !keyword ? `「${category}」还没有文章。` : '没有找到相关文章。'}
            <button type="button" className="text-link text-primary max-sm:-my-2.5 max-sm:py-2.5" onClick={() => updateFilter('reset', '')}>清除筛选</button>
          </div>
        )}

        {pageCount > 1 && (
          <>
            <span className="sr-only" role="status">{`第 ${page} 页，共 ${pageCount} 页`}</span>
            <Pagination page={selectedPage} count={pageCount} onSelect={next => setRequestedPage(next === page ? null : next)} />
          </>
        )}
      </section>

      {/* Supply all article routes to the static crawler, including later pages. */}
      <nav hidden>
        {sortedPosts.map(post => <Link key={post.slug} to={`/blog/${post.slug}`}>{post.title}</Link>)}
      </nav>
    </div>
  );
}
