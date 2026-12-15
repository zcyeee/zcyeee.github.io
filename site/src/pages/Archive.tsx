import { useState, type CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import { useViewTransitionState } from 'react-router-dom';
import { RevealGroup } from '@/components/AnimatedSection';
import { ArticleLink, SectionLink } from '@/components/SectionLink';
import { buildArchiveData, buildCategoryStats, sortedPosts } from '@/content/posts-loader';
import { sectionTitle } from '@/data/siteConfig';
import { useSeo } from '@/hooks/use-seo';
import './archive.css';

// 年份、篇数、月份和文章共用阅读顺序，跨月时不重新计数。
function buildTimeline() {
  let step = 0;
  return buildArchiveData().map(({ year, months }) => {
    const yearStep = step;
    step += 2;
    const groups = months.map(group => {
      const monthStep = step;
      step += 1 + group.posts.length;
      return { ...group, monthStep };
    });
    return { year, yearStep, months: groups };
  });
}

const years = buildTimeline();
const categories = buildCategoryStats();
const revealOrder = (index: number) => ({ '--reveal-index': index } as CSSProperties);

// 每一项消耗剩余错峰时间的 10%，让间隔逐渐缩短，避免下半屏过早挤在一起。
function introPhase(step: number) {
  return { '--intro-phase': (1 - 0.9 ** step).toFixed(4) } as CSSProperties;
}

export function Archive() {
  useSeo({ title: sectionTitle('Archive'), description: '按时间与分类浏览全部文章。', path: '/archive' });
  const [selectedCategory, setSelectedCategory] = useState('');
  const openingBlog = useViewTransitionState('/');

  return (
    <div className="archive mx-auto max-w-5xl px-6 pb-14 pt-3 sm:px-10 sm:pt-6">
      <header className="enter-up-sm flex items-baseline gap-5 border-b border-border/75 pb-6">
        <h1 className="page-heading">归档</h1>
        <p className="text-sm text-muted-foreground">
          {sortedPosts.length} 篇文章 · {categories.length} 个分类
        </p>
      </header>

      <div className="grid gap-7 pt-7 sm:pt-10 md:grid-cols-[1fr_10rem] md:gap-14 lg:gap-24">
        <aside className="archive-categories self-start md:sticky md:top-28 md:col-start-2 md:row-start-1">
          <h2 className="mb-4 hidden text-sm text-muted-foreground md:block">按分类浏览</h2>
          <div className="flex flex-wrap gap-x-5 gap-y-2 md:flex-col">
            {categories.map(({ name, count }, index) => (
              <SectionLink
                key={name}
                style={revealOrder(index)}
                to={`/?category=${encodeURIComponent(name)}#writing`}
                onClick={event => {
                  if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    setSelectedCategory(name);
                  }
                }}
                className="group flex items-baseline gap-1.5 py-1 text-sm text-foreground/85 transition-colors hover:text-primary focus-visible:text-primary"
              >
                <span className={openingBlog && selectedCategory === name ? 'travel-category' : undefined}>{name}</span>
                <ArrowRight aria-hidden="true" className="reading-arrow hidden size-3.5 self-center md:block" />
                <span className="ml-auto font-mono text-xs text-muted-foreground transition-colors group-hover:text-primary group-focus-visible:text-primary">{count}</span>
              </SectionLink>
            ))}
          </div>
        </aside>

        <div className="min-w-0 space-y-10">
          {years.map(({ year, yearStep, months }) => (
            <section key={year}>
              <RevealGroup className="archive-year mb-3" style={introPhase(yearStep)} margin="72px" amount={0}>
                <h2 className="flex items-baseline gap-3 font-serif text-3xl tabular-nums text-primary">
                  <span>{year}</span>
                  <span className="font-sans text-xs text-muted-foreground" style={introPhase(yearStep + 1)}>
                    <span className="font-mono">{months.reduce((n, month) => n + month.posts.length, 0)}</span> 篇
                  </span>
                </h2>
              </RevealGroup>
              {months.map(({ month, posts, monthStep }) => (
                <RevealGroup
                  key={month}
                  className="archive-month grid grid-cols-[2.75rem_1fr] pb-2 sm:grid-cols-[4.5rem_1fr]"
                  style={introPhase(monthStep)}
                  margin="72px"
                  amount={0}
                >
                  <h3 className="pt-2.5 text-sm tabular-nums text-muted-foreground">{month}</h3>
                  <ul>
                    {posts.map((post, index) => (
                      <li key={post.slug} style={{ ...introPhase(monthStep + 1 + index), ...revealOrder(index) }}>
                        <ArticleLink
                          id={`archive-${post.slug}`}
                          to={`/blog/${post.slug}?from=archive`}
                          className="group flex items-baseline gap-3 py-2 sm:gap-5"
                        >
                          <time dateTime={post.date} className="font-mono text-xs text-muted-foreground">
                            {post.date.slice(-2)}
                          </time>
                          <span data-post-title="" className="text-link text-[15px] leading-relaxed sm:text-base">{post.title}</span>
                          <ArrowRight className="link-arrow ml-auto self-center text-muted-foreground/60" aria-hidden="true" />
                        </ArticleLink>
                      </li>
                    ))}
                  </ul>
                </RevealGroup>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
