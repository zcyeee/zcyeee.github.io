import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Calendar, MapPin } from 'lucide-react';
import { AnimatedSection } from '@/components/AnimatedSection';
import { photos, categories } from '@/data/gallery';
import { sectionTitle } from '@/data/siteConfig';
import { useSeo } from '@/hooks/use-seo';
import { isReactSnapPrerender } from '@/lib/prerender';
import { packRows, tileFlex } from './pack-rows';
import { PhotoPreview } from './PhotoPreview';
import { usePhotoPreview } from './use-photo-preview';
import { useReducedMotion } from './use-reduced-motion';

// What max-w-6xl leaves for the grid at the widest breakpoint. Only a starting guess for the
// first render, before the real width is measured.
const ASSUMED_GRID_WIDTH = 1088;

export function Gallery() {
  useSeo({ title: sectionTitle('Gallery'), description: '旅行与日常的摄影记录。', path: '/gallery' });
  const [gridWidth, setGridWidth] = useState(ASSUMED_GRID_WIDTH);
  const [filter, setFilter] = useState<string | null>(null);
  const selectedCategory = filter ?? '全部';
  const reduceMotion = useReducedMotion();
  const gridRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    // 同 useIsMobile：预渲染时不测量，让快照保持 ASSUMED_GRID_WIDTH 的排布，
    // 与真实浏览器 hydration 的首帧一致，否则整页会被判定 hydration 失败而重渲染。
    if (isReactSnapPrerender()) return;
    const node = gridRef.current;
    if (!node) return;

    const measure = () => setGridWidth(node.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const filteredPhotos = useMemo(() => {
    if (selectedCategory === '全部') {
      return photos;
    }
    return photos.filter((photo) => photo.category === selectedCategory);
  }, [selectedCategory]);

  const rows = useMemo(() => packRows(filteredPhotos, gridWidth), [filteredPhotos, gridWidth]);
  const { prefetchPreview, openPreview, dialog } = usePhotoPreview(filteredPhotos);
  // A newly scrolled-into-view thumbnail must be visible by the end of the close animation.
  const quickEntry = filter !== null || dialog.preview !== null;

  return (
    <div className="mx-auto max-w-6xl px-6 pb-10 pt-3 sm:pt-6 lg:px-8">
      <header className="enter-up-sm flex flex-wrap items-baseline justify-between gap-5 border-b border-border/75 pb-6">
        <h1 className="page-heading">摄影</h1>
        <div className="flex flex-wrap gap-x-5 text-sm text-muted-foreground sm:gap-x-8">
          {categories.map(category => (
            <button
              type="button"
              key={category}
              onClick={() => { if (category !== selectedCategory) setFilter(category); }}
              aria-pressed={selectedCategory === category}
              className="relative whitespace-nowrap py-1.5 transition-colors hover:text-primary aria-pressed:font-medium aria-pressed:text-primary"
            >
              {category}
              {selectedCategory === category && (
                <motion.span
                  aria-hidden="true"
                  layoutId={reduceMotion || isReactSnapPrerender() ? undefined : 'gallery-filter'}
                  transition={{ duration: 0.36, ease: [0.33, 0.02, 0.22, 1] }}
                  className="absolute inset-x-0 bottom-0.5 h-px bg-primary"
                />
              )}
            </button>
          ))}
        </div>
      </header>

      {/* Photo Grid */}
      <div ref={gridRef} className="relative flex flex-wrap items-start gap-[var(--photo-gap)] pt-6 [--photo-gap:1rem] md:pt-8">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.flatMap((row, rowIndex) =>
            row.items.map(({ photo, grow }, index) => (
              <motion.div
                key={photo.id}
                layout={!reduceMotion && !isReactSnapPrerender()}
                layoutDependency={selectedCategory}
                initial={false}
                animate={{ opacity: 1, pointerEvents: 'auto' }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{
                  layout: { duration: 0.44, ease: [0.33, 0.02, 0.22, 1] },
                  opacity: { duration: reduceMotion ? 0 : 0.16, ease: 'easeOut' },
                }}
                className="min-w-0"
                style={{ flex: tileFlex(grow, row.items.length, row.partial) }}
              >
                <AnimatedSection
                  className={quickEntry ? '[--motion-enter:280ms] [--motion-offset:6px]' : ''}
                  delay={Math.min(rowIndex + index, 3) * (quickEntry ? 0.025 : 0.09)}
                  amount={0}
                  margin="60px"
                >
                  <button
                    type="button"
                    id={`photo-${photo.id}`}
                    onClick={() => openPreview(photo)}
                    onMouseEnter={() => prefetchPreview(photo)}
                    onFocus={() => prefetchPreview(photo)}
                    aria-label={`查看大图：${photo.title}`}
                    className="group relative block aspect-[var(--photo-ratio)] w-full scroll-mt-24 cursor-zoom-in overflow-hidden rounded-md bg-muted text-left focus-visible:outline-primary"
                    // react-snap 的 Chromium 78 会丢掉内联 aspectRatio，自定义属性能原样保留。
                    style={{ '--photo-ratio': photo.width / photo.height } as CSSProperties}
                  >
                    <img
                      src={photo.src}
                      alt={photo.title}
                      width={photo.width}
                      height={photo.height}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover transition-transform duration-700 group-hover:scale-[1.03] motion-reduce:transition-none"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex flex-wrap content-end items-end gap-x-4 gap-y-1 bg-gradient-to-t from-black/55 to-transparent to-40% p-4 text-xs text-white transition-opacity duration-300 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="size-3.5" /> {photo.location}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="size-3.5" /> {photo.date}
                      </span>
                    </span>
                  </button>
                </AnimatedSection>
              </motion.div>
            ))
          )}
        </AnimatePresence>
      </div>

      <PhotoPreview {...dialog} />
    </div>
  );
}
