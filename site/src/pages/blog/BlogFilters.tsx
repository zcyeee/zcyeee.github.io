import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { useViewTransitionState } from 'react-router-dom';
import { CATEGORIES } from '@/data/blog';
import { useHydrated } from '@/hooks/use-hydration-safe-search-params';
import './blog-filters.css';

type BlogFiltersProps = {
  category: string;
  query: string;
  count: number;
  counts: Map<string, number>;
  onChange: (key: 'category' | 'q', value: string) => void;
};

function CategoryMenu({ category, counts, onChange }: Pick<BlogFiltersProps, 'category' | 'counts' | 'onChange'>) {
  const hydrated = useHydrated();
  const archiveTransition = useViewTransitionState('/archive');
  const trigger = (
    <button
      type="button"
      aria-label={`文章分类：${category || '全部分类'}`}
      className="category-trigger ml-auto flex h-10 items-center gap-2 rounded-md text-sm transition-colors hover:text-primary focus-visible:outline-primary data-[state=open]:text-primary sm:gap-3"
    >
      <span className={archiveTransition && category ? 'travel-category' : undefined}>{category || '全部分类'}</span>
      <ChevronDown className="size-3.5" aria-hidden="true" />
    </button>
  );
  // Radix mounts a hidden native select until it knows whether we're in a form.
  // Keep that transient element out of both react-snap and the hydration pass.
  if (!hydrated) return trigger;
  return (
    <Select.Root value={category || 'all'} onValueChange={value => onChange('category', value === 'all' ? '' : value)}>
      <Select.Trigger asChild>{trigger}</Select.Trigger>
      <Select.Portal>
        <Select.Content
          className="paper-surface category-menu z-[60] w-40 overflow-hidden sm:w-52"
          position="popper"
          align="end"
          sideOffset={7}
          collisionPadding={12}
        >
          <Select.Viewport className="p-[var(--category-padding)]">
            <div className="category-hover h-10" aria-hidden="true" />
            {['', ...CATEGORIES].map(name => (
              <Select.Item
                key={name}
                value={name || 'all'}
                textValue={name || '全部分类'}
                className="relative flex h-10 cursor-pointer select-none items-center gap-2 rounded-[10px] px-3 text-sm outline-none data-[highlighted]:text-primary data-[state=checked]:bg-primary/10 data-[state=checked]:font-medium data-[state=checked]:text-primary"
                onFocus={({ currentTarget: row }) => {
                  row.parentElement?.style.setProperty('--category-y', `${row.offsetTop}px`);
                }}
              >
                <Select.ItemText>{name || '全部分类'}</Select.ItemText>
                <Select.ItemIndicator><Check className="size-3.5" /></Select.ItemIndicator>
                <span className="ml-auto font-mono text-xs opacity-70">{counts.get(name) ?? 0}</span>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}

export function BlogFilters({ query, category, count, counts, onChange }: BlogFiltersProps) {
  const input = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  // 从归档进入时固定筛选器的落点。后续切换分类不再重播工具栏入场。
  const [entry] = useState(category ? '[--motion-offset:0px] [--motion-enter:340ms]' : '[animation-delay:90ms]');
  const filtered = !!(query.trim() || category);

  useLayoutEffect(() => {
    if (expanded) input.current?.focus();
  }, [expanded]);

  useEffect(() => {
    const field = input.current;
    if (field && document.activeElement !== field) field.value = query;
  }, [query]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.altKey || event.metaKey || event.ctrlKey || event.isComposing || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="listbox"]')) return;
      event.preventDefault();
      setExpanded(true);
      input.current?.focus();
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, []);

  return (
    <div className={`enter-up flex flex-wrap items-center gap-x-2 gap-y-2 pb-1 text-muted-foreground min-[350px]:gap-x-3 sm:gap-x-6 sm:pb-2 ${entry}`}>
      <h2 className="section-heading flex items-baseline gap-1 text-foreground min-[350px]:gap-2" aria-live="polite">
        {filtered ? '筛选结果' : '近期博客'}
        {filtered && <span className="font-sans text-xs font-normal tabular-nums tracking-normal text-muted-foreground">· {count} 篇</span>}
      </h2>
      <CategoryMenu category={category} counts={counts} onChange={onChange} />
      <button
        type="button"
        className="relative -mr-2 grid size-10 place-items-center rounded-full hover:text-primary sm:hidden"
        aria-label={expanded ? '收起搜索' : '展开搜索'}
        aria-expanded={expanded}
        aria-controls="post-search"
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <span className="text-xs text-primary">收起</span> : <Search className="size-[17px]" />}
        {query && !expanded && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-primary" />}
      </button>
      <div id="post-search" role="search" className={`blog-search ${expanded ? 'flex' : 'hidden'} relative h-10 w-full items-center gap-2 sm:flex sm:w-40 sm:focus-within:w-[12.5rem]`}>
        <Search aria-hidden="true" className="size-4 shrink-0" />
        {/* 手机只缩小提示文字，输入字号保留 16px，避免 iOS Safari 聚焦时放大页面。 */}
        <input
          type="search"
          ref={input}
          aria-label="搜索文章"
          aria-keyshortcuts="/"
          placeholder="搜索文章"
          defaultValue={query}
          onChange={event => {
            if (!(event.nativeEvent as InputEvent).isComposing) onChange('q', event.target.value);
          }}
          onCompositionEnd={event => onChange('q', event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.currentTarget.blur();
            setExpanded(false);
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-sm placeholder:text-muted-foreground sm:text-sm"
        />
        {query ? (
          <button
            type="button"
            aria-label="清除搜索"
            className="-mr-2 grid size-10 place-items-center rounded-full hover:text-primary sm:mr-0 sm:size-8"
            onClick={() => {
              if (input.current) input.current.value = '';
              onChange('q', '');
              input.current?.focus();
            }}
          >
            <X className="size-3.5" />
          </button>
        ) : (
          <kbd aria-hidden="true" className="hidden rounded border border-border/75 px-1.5 text-[11px] leading-4 opacity-70 sm:block">/</kbd>
        )}
      </div>
    </div>
  );
}
