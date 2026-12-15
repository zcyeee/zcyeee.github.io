import { useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { AnimatedSection } from '@/components/AnimatedSection';
import { ArticleEndnotes } from '@/article/ArticleEndnotes';
import { ArticleToc } from '@/article/ArticleToc';
import { SailIcon } from '@/components/Sailscape';
import { markdownRootClass, MARKDOWN_ROOT_ATTR } from '@/article/markdown-root';
import { useArticleContent } from '@/article/use-article-content';
import { getPostBySlug } from '@/content/posts-loader';
import { useSeo } from '@/hooks/use-seo';
import { useHydrationSafeSearchParams } from '@/hooks/use-hydration-safe-search-params';
import '@/article/article.css';

export function BlogPost() {
    const searchParams = useHydrationSafeSearchParams();
    const { slug } = useParams<{ slug: string }>();
    const post = slug ? getPostBySlug(slug) : undefined;
    const isFromArchive = searchParams.get('from') === 'archive';
    const pageParam = Number(searchParams.get('page'));
    const backToList = isFromArchive
        ? '/archive'
        : Number.isFinite(pageParam) && pageParam > 1
            ? `/?page=${pageParam}`
            : '/';
    const backButtonText = isFromArchive ? '返回归档列表' : '返回博客列表';
    const articleRef = useRef<HTMLDivElement>(null);

    // 必须在下面的 404 提前返回之前调用，否则会违反 hooks 调用顺序
    useSeo(
        post
            ? {
                title: post.title,
                description: post.excerpt,
                path: `/blog/${post.slug}`,
                type: 'article',
                publishedTime: post.date,
                tags: post.tags,
            }
            : { title: '文章未找到', path: slug ? `/blog/${slug}` : '/blog' }
    );

    const body = useArticleContent(post);
    const tocKey = body.kind === 'html' || body.kind === 'markdown' ? `${slug}:${body.kind}` : null;

    // 404
    if (!post) {
        return (
            <div className="min-h-screen pb-16 flex items-center justify-center">
                <div className="text-center">
                    <SailIcon className="mx-auto mb-5 size-12 text-primary/70" />
                    <h1 className="font-display text-3xl font-bold mb-4">文章未找到</h1>
                    <p className="text-muted-foreground mb-6">该文章不存在或已被删除。</p>
                    <Button asChild variant="outline" className="gap-1">
                        <Link to={backToList}>
                            <ArrowLeft className="w-4 h-4" />
                            {backButtonText}
                        </Link>
                    </Button>
                </div>
            </div>
        );
    }

    return (
        <div>
            {/* 目录吸附的活动范围：从页头顶端到正文区域底边。页面一打开目录就已停在吸附位置，
                读完正文才随正文底边离开，所以文末的分享栏不能放进这个容器 */}
            <div ref={articleRef} className="relative">
                <ArticleToc contentRef={articleRef} contentKey={tocKey} />

                {/* Header — metadata is always available immediately (sync).
                    不放返回按钮：导航栏的「博客」「归档」去的是同一个地方（博客还带着页码）；
                    标签在文末分享栏里有完整一份，这里只留分类 */}
                <section data-article-header="" className="pt-1.5 sm:pt-2.5">
                    <div className="article-frame">
                        <div className="px-1 md:px-6">
                            <p className="enter-up-sm mb-3 flex flex-wrap items-center gap-x-2 text-xs sm:text-sm text-muted-foreground">
                                <span className="font-medium text-primary">{post.category}</span>
                                <span data-share-hide="" aria-hidden="true">·</span>
                                <time data-share-hide="" dateTime={post.date}>{post.date}</time>
                                <span data-share-hide="" aria-hidden="true">·</span>
                                <span data-share-hide="">{post.readTime}</span>
                            </p>
                            <h1 tabIndex={-1} className="relative z-10 w-fit origin-top-left text-2xl font-semibold leading-snug outline-none md:text-3xl">{post.title}</h1>
                        </div>
                    </div>
                </section>

                {/* Content — lazy-loaded, shows spinner until the chunk arrives */}
                <section data-article-body="" className="pt-5 sm:pt-6">
                    <div className="article-frame">
                        <AnimatedSection delay={0.18}>
                            <article className="border-t border-border/70">
                                <div className="px-1 py-5 md:p-6">
                                    {body.kind === 'html' ? (
                                        <div
                                            {...{ [MARKDOWN_ROOT_ATTR]: '' }}
                                            className={markdownRootClass}
                                            dangerouslySetInnerHTML={{ __html: body.html }}
                                        />
                                    ) : body.kind === 'error' ? (
                                        <p className="text-destructive text-sm">内容加载失败，请刷新页面重试。</p>
                                    ) : body.kind === 'pending' ? (
                                        <div className="loading-reveal flex items-center justify-center py-20 text-muted-foreground">
                                            <Loader2 className="w-6 h-6 animate-spin mr-2" />
                                            加载内容中…
                                        </div>
                                    ) : (
                                        <body.Renderer content={body.content} />
                                    )}
                                </div>
                            </article>
                        </AnimatedSection>
                    </div>
                </section>
            </div>

            {body.kind !== 'pending' && (
                <section data-share-hide="" className="article-frame">
                    {/* 最后一块在页底可能达不到默认的 -100px 边距和 15% 阈值，露出就显示。 */}
                    <AnimatedSection margin="0px" amount="some">
                        <ArticleEndnotes key={post.slug} post={post} />
                        <div aria-hidden="true" className="mt-1 flex items-center gap-1 before:h-px before:flex-1 before:bg-border/70 after:h-px after:flex-1 after:bg-border/70">
                            <span className="end-sail relative grid size-11 place-items-center text-primary/70">
                                <SailIcon className="size-6" />
                            </span>
                        </div>
                    </AnimatedSection>
                </section>
            )}
        </div>
    );
}
