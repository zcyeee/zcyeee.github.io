import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { AnimatePresence, motion, useIsPresent } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import type { Photo } from '@/data/gallery';
import { getPreviewSrc, type usePhotoPreview } from './use-photo-preview';
import { useReducedMotion } from './use-reduced-motion';
import './photo-preview.css';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

// The preview never fills the viewport edge to edge, so the frosted frame stays visible.
const PREVIEW_PHOTO_MAX_HEIGHT = 'calc(100svh - 2rem)';
const PREVIEW_PHOTO_MAX_WIDTH = 'min(calc(100vw - 1rem), 80rem)';

// Decode the actual DOM images, not a detached copy. A cached thumbnail can win
// the race, but can never replace the full-size photo if it finishes second.
function PreviewLayer({ photo, visible, onReady }: {
  photo: Photo;
  visible: boolean;
  onReady: (photo: Photo, ratio: number | null) => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [fullSize, setFullSize] = useState<'instant' | 'fade' | null>(null);
  const present = useIsPresent();
  const reduceMotion = useReducedMotion();
  const src = getPreviewSrc(photo);
  const report = useEffectEvent(onReady);

  useEffect(() => {
    if (!present || !layer.current) return;
    const images = layer.current.querySelectorAll('img');
    let cancelled = false;
    let best = -1;
    let failures = 0;
    images.forEach((image, index) => {
      image.decode().then(() => {
        if (cancelled || index <= best) return;
        if (index > 0) setFullSize(best < 0 ? 'instant' : 'fade');
        best = index;
        report(photo, image.naturalWidth / image.naturalHeight);
      }, () => {
        failures++;
        if (!cancelled && failures === images.length) report(photo, null);
      });
    });
    return () => { cancelled = true; };
  }, [photo, present]);

  return (
    <motion.div
      ref={layer}
      role="img"
      aria-label={photo.title}
      aria-hidden={!visible || !present}
      initial={false}
      animate={{ opacity: visible ? 1 : 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.28, ease: 'easeInOut' }}
      className="absolute inset-0 mix-blend-plus-lighter"
    >
      <img src={photo.src} alt="" className="size-full object-contain" />
      {src !== photo.src && (
        <img
          src={src}
          alt=""
          className={`absolute inset-0 size-full bg-black object-contain ${fullSize ? 'opacity-100' : 'opacity-0'} ${
            fullSize === 'fade' ? 'transition-opacity duration-300 motion-reduce:transition-none' : ''
          }`}
        />
      )}
    </motion.div>
  );
}

type PhotoPreviewProps = ReturnType<typeof usePhotoPreview>['dialog'];

export function PhotoPreview({ preview, closePreview, changePhoto, revealPreview, canNavigate }: PhotoPreviewProps) {
  const selectedPhoto = preview?.photo;
  const isPreviewOpen = !!preview?.open;
  const touchStart = useRef<{ clientX: number; clientY: number } | null>(null);

  // The grid may have reflowed or the destination may be offscreen. Measure
  // again on close, using the same photo that is still visible in the dialog.
  const setPreviewOrigin = useCallback((dialog: HTMLDivElement | null) => {
    if (!dialog || !selectedPhoto) return;
    if (isPreviewOpen && dialog.style.getPropertyValue('--photo-scale')) return;
    const button = document.getElementById(`photo-${selectedPhoto.id}`);
    if (!button) return;
    if (!isPreviewOpen) button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const rect = button.getBoundingClientRect();
    dialog.style.setProperty('--photo-x', `${rect.left + rect.width / 2 - window.innerWidth / 2}px`);
    dialog.style.setProperty('--photo-y', `${rect.top + rect.height / 2 - window.innerHeight / 2}px`);
    dialog.style.setProperty('--photo-scale', String(rect.width / dialog.offsetWidth));
  }, [selectedPhoto, isPreviewOpen]);

  return (
    <Dialog
      open={isPreviewOpen}
      onOpenChange={open => { if (!open) closePreview(); }}
    >
      {preview && selectedPhoto && (
        <DialogContent
          ref={setPreviewOrigin}
          showCloseButton={false}
          onCloseAutoFocus={event => {
            event.preventDefault();
            document.getElementById(`photo-${selectedPhoto.id}`)?.focus({ preventScroll: true });
          }}
          onKeyDown={event => {
            if (!canNavigate || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            changePhoto(event.key === 'ArrowRight' ? 1 : -1);
          }}
          onTouchStart={event => {
            touchStart.current = event.touches.length === 1 && !(event.target as Element).closest('button')
              ? event.touches[0] : null;
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={event => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start || event.touches.length) return;
            const { clientX, clientY } = event.changedTouches[0];
            const dx = clientX - start.clientX;
            if (Math.abs(dx) > Math.max(44, Math.abs(clientY - start.clientY) * 1.5)) {
              changePhoto(dx < 0 ? 1 : -1);
            }
          }}
          style={{
            // Interpolate both dimensions when switching between portrait and landscape.
            width: `min(${PREVIEW_PHOTO_MAX_WIDTH}, max(14rem, calc(${PREVIEW_PHOTO_MAX_HEIGHT} * ${preview.ratio})))`,
            height: `min(${PREVIEW_PHOTO_MAX_HEIGHT}, calc(${PREVIEW_PHOTO_MAX_WIDTH} / ${preview.ratio}))`,
          }}
          className="photo-preview block max-w-[calc(100vw-1rem)] touch-pan-y touch-pinch-zoom overflow-hidden rounded-xl border-white/20 bg-black p-0 shadow-2xl transition-[width,height] duration-300 sm:max-w-none motion-reduce:transition-none"
        >
          <DialogClose
            aria-label="关闭大图预览"
            className="absolute right-3 top-3 z-20 flex size-11 items-center justify-center rounded-full border border-white/25 bg-black/35 text-white shadow-lg backdrop-blur-md transition-colors hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <X className="size-5" />
            <span className="sr-only">关闭大图预览</span>
          </DialogClose>

          {canNavigate && [ChevronLeft, ChevronRight].map((Icon, index) => (
            <button
              key={index}
              type="button"
              aria-label={index ? '下一张' : '上一张'}
              onClick={() => changePhoto(index ? 1 : -1)}
              className={`group absolute top-1/2 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full text-white focus-visible:outline-white ${index ? 'right-1' : 'left-1'}`}
            >
              <Icon className="size-8 rounded-full bg-black/25 p-1.5 backdrop-blur-md transition-colors group-hover:bg-black/50 motion-reduce:transition-none" />
            </button>
          ))}

          <div className="absolute inset-0 isolate">
            <AnimatePresence initial={false}>
              <PreviewLayer key={selectedPhoto.id} photo={selectedPhoto} visible onReady={revealPreview} />
              {preview.target !== selectedPhoto && (
                <PreviewLayer key={preview.target.id} photo={preview.target} visible={false} onReady={revealPreview} />
              )}
            </AnimatePresence>
          </div>

          {(preview.failed || preview.target !== selectedPhoto) && (
            <span role="status" className="loading-reveal pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/45 px-3 py-1 text-xs text-white motion-reduce:!animate-none">
              {preview.failed ? '照片加载失败' : '加载中…'}
            </span>
          )}

          <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-white/25 bg-black/35 px-3 py-1 text-xs font-medium text-white shadow-lg backdrop-blur-md sm:left-4 sm:top-4">
            {selectedPhoto.category}
          </span>

          {/* Keeps the frosted caption legible over a bright photo. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-black/35 to-transparent" />

          <DialogHeader
            aria-live="polite"
            aria-atomic="true"
            className="absolute inset-x-3 bottom-3 w-fit max-w-[calc(100%-1.5rem)] flex-row flex-wrap items-center gap-x-3 gap-y-1 rounded-3xl border border-white/15 bg-black/30 px-4 py-2 text-left shadow-lg backdrop-blur-2xl sm:inset-x-4 sm:bottom-4 sm:max-w-[calc(100%-2rem)] sm:px-5 sm:py-2.5"
          >
            <DialogTitle className="text-sm font-medium leading-tight text-white sm:text-base">
              {selectedPhoto.title}
            </DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-tight text-white/70 sm:text-sm">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5" aria-hidden="true" />
                {selectedPhoto.location}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="size-3.5" aria-hidden="true" />
                {selectedPhoto.date}
              </span>
              {selectedPhoto.exif && (
                <span className="text-xs tabular-nums">
                  {selectedPhoto.exif.camera}
                  {selectedPhoto.exif.focalLengthMm != null && ` · ${selectedPhoto.exif.focalLengthMm} mm`}
                  {selectedPhoto.exif.aperture != null && ` · ƒ/${selectedPhoto.exif.aperture}`}
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
        </DialogContent>
      )}
    </Dialog>
  );
}
