import { use, useEffect, useMemo, useState } from 'react';
import type { PostMeta } from '@/content/posts-loader';
import { getMarkdownRendererSync, loadMarkdownRenderer } from './markdown-renderer-async';
import { consumePrerenderedArticle } from './prerendered-article';
import { canReuseArticleHtml, getArticleHtmlSync, loadArticleHtml, waitForArticleHtml } from './article-html';

export function useArticleContent(post: PostMeta | undefined) {
    const slug = post?.slug;
    // 注意：站内从一篇文章跳到另一篇时，这个组件不会重新挂载，所以下面所有状态都必须按 slug 区分。

    // 首屏直接复用预渲染好的正文 DOM，跳过 Markdown 解析 / KaTeX / 代码高亮的重算。
    // 它只属于首屏那一篇，跳到别的文章后绝不能再拿来用。
    const [prerendered] = useState(() => consumePrerenderedArticle());
    const firstScreenHtml = prerendered && prerendered.slug === slug ? prerendered.html : null;

    // 站内切换：直接复用目标文章预渲染好的 HTML（见 article-html.ts）。
    // 取不到的文章记进 markdownFallback，改走 Markdown 渲染。
    const reuseHtml = canReuseArticleHtml();
    const [htmlBySlug, setHtmlBySlug] = useState<Record<string, string>>({});
    const [markdownFallback, setMarkdownFallback] = useState<Record<string, boolean>>({});
    const useMarkdown = firstScreenHtml === null && (!reuseHtml || (slug ? markdownFallback[slug] === true : false));
    const articleHtml =
        firstScreenHtml ??
        (slug && reuseHtml && !useMarkdown ? htmlBySlug[slug] ?? getArticleHtmlSync(slug) : null);

    const [contentBySlug, setContentBySlug] = useState<Record<string, string>>({});
    const [loadErrors, setLoadErrors] = useState<Record<string, boolean>>({});
    // 能同步拿到正文时直接用，避免首帧先渲染 loading 占位
    const syncContent = useMemo(() => post?.getContentSync() ?? null, [post]);
    const content = syncContent ?? (slug ? contentBySlug[slug] ?? null : null);
    /**
     * 渲染栈是按需加载的，只有走 Markdown 渲染时才需要（开发环境、react-snap 预渲染、
     * 以及预渲染 HTML 取不到时的回退）。已经就绪时同步取到组件，这一帧就能直出正文。
     */
    const [Renderer, setRenderer] = useState(() => getMarkdownRendererSync());
    // 与 loadErrors 分开记：正文与渲染栈并行加载，正文成功时会清掉自己的失败标记，
    // 共用一份的话渲染栈的失败会被一起清掉，页面就一直停在 loading
    const [rendererErrors, setRendererErrors] = useState<Record<string, boolean>>({});
    const loadError = slug
        ? loadErrors[slug] === true || (Renderer === null && rendererErrors[slug] === true)
        : false;

    useEffect(() => {
        if (!post || !slug || articleHtml !== null || useMarkdown) return;
        let cancelled = false;
        loadArticleHtml(slug).then((html) => {
            if (cancelled) return;
            if (html !== null) setHtmlBySlug((prev) => (prev[slug] === html ? prev : { ...prev, [slug]: html }));
            else setMarkdownFallback((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
        });
        return () => {
            cancelled = true;
        };
    }, [post, slug, articleHtml, useMarkdown]);

    useEffect(() => {
        if (!useMarkdown || !post || !slug || syncContent !== null) return;
        let cancelled = false;
        post
            .loadContent()
            .then((nextContent) => {
                if (cancelled) return;
                setContentBySlug((prev) => (prev[slug] === nextContent ? prev : { ...prev, [slug]: nextContent }));
                setLoadErrors((prev) => (prev[slug] ? { ...prev, [slug]: false } : prev));
            })
            .catch(() => {
                if (cancelled) return;
                setLoadErrors((prev) => (prev[slug] ? prev : { ...prev, [slug]: true }));
            });
        return () => {
            cancelled = true;
        };
    }, [useMarkdown, post, slug, syncContent]);

    // 只有真的要自己渲染 Markdown 时才拉渲染栈
    useEffect(() => {
        if (!slug || !useMarkdown || Renderer !== null) return;
        let cancelled = false;
        loadMarkdownRenderer()
            .then((component) => {
                if (!cancelled) setRenderer(() => component);
            })
            .catch(() => {
                if (!cancelled) setRendererErrors((prev) => (slug && !prev[slug] ? { ...prev, [slug]: true } : prev));
            });
        return () => {
            cancelled = true;
        };
    }, [useMarkdown, Renderer, slug]);

    // 站内切换过来、正文还没到：挂起，让 React 在这次导航（transition）里继续显示当前页面，
    // 正文到了再一起切过来，而不是先闪一下 loading。最多等多久见 article-html.ts。
    if (post && slug && articleHtml === null && reuseHtml && !useMarkdown) {
        use(waitForArticleHtml(slug));
    }

    if (articleHtml !== null) return { kind: 'html', html: articleHtml } as const;
    if (loadError) return { kind: 'error' } as const;
    if (!useMarkdown || content === null || Renderer === null) return { kind: 'pending' } as const;
    return { kind: 'markdown', Renderer, content } as const;
}
