import { isValidElement, type CSSProperties, type ReactNode } from 'react';
import type { ElementContent } from 'hast';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeRaw from 'rehype-raw';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import remarkCjkFriendly from 'remark-cjk-friendly';
import 'katex/dist/katex.min.css';
import 'highlight.js/styles/github-dark.css';
import { markdownRootClass, MARKDOWN_ROOT_ATTR, REFERENCE_TITLE } from './markdown-root';
import { remarkReferences } from './remark-references';

interface MarkdownRendererProps {
    content: string;
}

const displayBlockLanguages = new Set(['', 'text', 'txt', 'plain', 'plaintext']);

// 只估算可见文字的宽度。KaTeX 同时包含 MathML、TeX 源码和显示层，交给浏览器按实际公式排版。
function cellTextWidth(node: ElementContent): number {
    if (node.type === 'text') {
        let em = 0;
        for (const char of node.value) em += char.charCodeAt(0) < 128 ? 0.5 : 1;
        return em;
    }
    if (node.type !== 'element') return 0;
    const classes = node.properties.className;
    if (Array.isArray(classes) && classes.includes('katex')) return 0;
    return node.children.reduce((sum, child) => sum + cellTextWidth(child), 0);
}

function cellStyle(node?: ElementContent, style?: CSSProperties): CSSProperties {
    const width = node ? cellTextWidth(node) : 0;
    // 短标签按内容留宽，长文以约三行估算，避免个别长句撑出过宽的列。
    // 自动表格布局会取同列各格中最大的下限，剩余空间仍按内容分配。
    const min = Math.min(width, 14, Math.max(5, Math.ceil(width / 3)));
    return { textAlign: style?.textAlign, minWidth: min ? `${min}em` : undefined };
}

const getCodeBlockLanguage = (children: ReactNode) => {
    const codeElement = Array.isArray(children)
        ? children.find((child) => isValidElement<{ className?: string }>(child))
        : children;

    if (!isValidElement<{ className?: string }>(codeElement)) return '';

    const match = codeElement.props.className?.match(/language-([\w-]+)/);
    return match?.[1]?.toLowerCase() ?? '';
};

export function MarkdownRenderer({ content }: MarkdownRendererProps) {
    return (
        <div {...{ [MARKDOWN_ROOT_ATTR]: '' }} className={markdownRootClass}>
            <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkCjkFriendly, remarkMath, remarkReferences]}
                // rehypeSlug 必须排在 rehypeKatex 之前：标题里的公式此时还是 TeX 原文，生成的 id 才干净
                rehypePlugins={[rehypeRaw, rehypeSlug, rehypeKatex, rehypeHighlight]}
                components={{
                    // Markdown # → rendered as <h2> (page title already occupies <h1>)
                    h1: ({ id, children }) => (
                        <h2 id={id} className={REFERENCE_TITLE.test(id ?? '')
                            ? 'mt-6 mb-2.5 text-base font-semibold text-foreground/80'
                            : 'chapter-heading text-xl sm:text-[22px] font-bold mt-7 mb-3 sm:mt-8'}
                        >
                            {children}
                        </h2>
                    ),
                    // Markdown ## → <h3>
                    h2: ({ id, children }) => (
                        <h3 id={id} className="text-lg sm:text-[1.15rem] font-semibold mt-6 mb-2.5">{children}</h3>
                    ),
                    // Markdown ### → <h4>
                    h3: ({ id, children }) => (
                        <h4 id={id} className="text-base sm:text-[1.05rem] font-semibold mt-5 mb-2">{children}</h4>
                    ),
                    // Markdown #### → <h5>
                    h4: ({ id, children }) => (
                        <h5 id={id} className="text-sm sm:text-[15px] font-medium mt-4 mb-2">{children}</h5>
                    ),
                    // Markdown ##### → <h6>
                    h5: ({ id, children }) => (
                        <h6 id={id} className="text-xs sm:text-[13.5px] font-medium mt-3 mb-1.5">{children}</h6>
                    ),
                    // Markdown ###### → <h6> (smallest)
                    h6: ({ id, children }) => (
                        <h6 id={id} className="text-xs sm:text-[13.5px] font-medium mt-3 mb-1.5 text-muted-foreground">{children}</h6>
                    ),
                    // Inline code (not inside a code block)
                    code: ({ className: cls, children, ...props }) => {
                        const rawText = Array.isArray(children) ? children.join('') : String(children);
                        const isBlock = Boolean(cls?.includes('language-')) || rawText.includes('\n');
                        if (isBlock) {
                            // Block code — rendered by rehype-highlight, just pass through
                            return <code className={cls} {...props}>{children}</code>;
                        }
                        return (
                            <code
                                className="px-1.5 py-0.5 rounded bg-muted text-xs sm:text-[13px] font-mono text-primary"
                                {...props}
                            >
                                {children}
                            </code>
                        );
                    },
                    // Code block wrapper
                    pre: ({ children }) => {
                        const language = getCodeBlockLanguage(children);
                        const isDisplayBlock = displayBlockLanguages.has(language);
                        const blockClasses = isDisplayBlock
                            ? 'border-border/60 bg-muted/60 text-foreground shadow-sm dark:bg-muted/60 dark:text-foreground'
                            : 'border-slate-800 bg-slate-950 text-slate-100 shadow-md shadow-black/10 dark:border-slate-700/70';

                        return (
                            <pre
                                data-block-style={isDisplayBlock ? 'display' : 'code'}
                                className={`mt-4 mb-4 rounded-lg border p-4 overflow-x-auto text-xs sm:text-[13px] leading-relaxed ${blockClasses}`}
                            >
                                {children}
                            </pre>
                        );
                    },
                    // Blockquote
                    blockquote: ({ children }) => (
                        <blockquote className="border-l-4 border-primary/40 pl-4 my-4 text-muted-foreground italic">
                            {children}
                        </blockquote>
                    ),
                    // 让 KaTeX 的绝对定位 MathML 层也被横向滚动容器约束，不撑宽手机视口。
                    table: ({ children }) => (
                        <div className="relative overflow-x-auto my-4">
                            <table className="w-full border-collapse text-sm">{children}</table>
                        </div>
                    ),
                    th: ({ node, style, children }) => (
                        <th style={cellStyle(node, style)} className="box-content border border-border bg-muted p-2 sm:px-3 text-left font-semibold">{children}</th>
                    ),
                    td: ({ node, style, children }) => (
                        <td style={cellStyle(node, style)} className="box-content border border-border p-2 sm:px-3">{children}</td>
                    ),
                    // Links
                    a: ({ href, children }) => (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary underline underline-offset-2 hover:text-primary/80 transition-colors"
                        >
                            {children}
                        </a>
                    ),
                    // Horizontal rule
                    hr: () => <hr className="my-4 border-border/80" />,
                    // Images
                    img: ({ src, alt }) => (
                        <span className="block my-6">
                            <img
                                src={src}
                                alt={alt ?? ''}
                                className="max-w-full mx-auto rounded-lg border border-border shadow-sm"
                                loading="lazy"
                            />
                            {alt && (
                                <span className="block text-center text-xs text-muted-foreground mt-2 italic">
                                    {alt}
                                </span>
                            )}
                        </span>
                    ),
                    // List items
                    ul: ({ children, className: listClassName }) => {
                        const isTaskList = Boolean(listClassName?.includes('contains-task-list'));
                        const classes = [
                            'my-4 space-y-1',
                            isTaskList ? 'list-none pl-0' : 'list-disc pl-5',
                            listClassName,
                        ]
                            .filter(Boolean)
                            .join(' ');
                        return <ul className={classes}>{children}</ul>;
                    },
                    ol: ({ children, className: listClassName }) => {
                        const classes = ['my-4 space-y-1 list-decimal pl-5', listClassName]
                            .filter(Boolean)
                            .join(' ');
                        return <ol className={classes}>{children}</ol>;
                    },
                    li: ({ children, className: itemClassName }) => {
                        const isTaskItem = Boolean(itemClassName?.includes('task-list-item'));
                        const classes = [
                            'my-1 leading-[1.7]',
                            isTaskItem ? 'list-none' : '',
                            itemClassName,
                        ]
                            .filter(Boolean)
                            .join(' ');
                        return <li className={classes}>{children}</li>;
                    },
                    // Paragraph
                    p: ({ children }) => (
                        <p className="my-3.5 first:mt-0 sm:my-4">{children}</p>
                    ),
                    // Strong
                    strong: ({ children }) => (
                        <strong className="font-semibold text-foreground">{children}</strong>
                    ),
                    // Collapsible details block
                    details: ({ children }) => (
                        <details className="my-5 rounded-xl border border-border bg-muted/20 open:border-primary/30 open:bg-muted/5 transition-colors duration-200 group [&>summary+p]:mt-2 [&>summary+div]:mt-2 [&>p]:px-4 [&>p:first-child]:mt-2 [&>p:last-child]:pb-3 [&>p:last-child]:mb-0 [&>div]:px-4 [&>pre]:mx-3 [&>pre]:mb-3 [&>pre]:mt-2">
                            {children}
                        </details>
                    ),
                    summary: ({ children }) => (
                        <summary className="cursor-pointer select-none list-none px-4 py-3 font-medium text-foreground hover:text-primary transition-all duration-200 flex items-center gap-2 [&::-webkit-details-marker]:hidden before:content-['▶'] before:text-[10px] before:text-muted-foreground/60 before:transition-transform before:duration-200 group-open:before:rotate-90 group-open:before:text-primary/70 border-b border-transparent group-open:border-border/50">
                            {children}
                        </summary>
                    ),
                }}
            >
                {content}
            </ReactMarkdown>
        </div>
    );
}
