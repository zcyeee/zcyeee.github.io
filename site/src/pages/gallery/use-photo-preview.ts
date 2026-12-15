import { useRef, useState } from 'react';
import type { Photo } from '@/data/gallery';

export function getPreviewSrc(photo: Photo) {
  try {
    const url = new URL(photo.src);
    if (url.hostname === 'images.unsplash.com') {
      const previewWidth = 1600;
      url.searchParams.set('w', String(previewWidth));
      url.searchParams.set('h', String(Math.round(previewWidth * photo.height / photo.width)));
      // "max" scales the photo down into that box instead of cropping it to fill the box.
      url.searchParams.set('fit', 'max');
      url.searchParams.set('auto', 'format');
      url.searchParams.set('q', '85');
    }
    return url.toString();
  } catch {
    return photo.src;
  }
}

interface Preview {
  open: boolean;
  photo: Photo;
  ratio: number;
  target: Photo;
  failed: boolean;
}

export function usePhotoPreview(filteredPhotos: Photo[]) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const prefetchedPreviews = useRef(new Set<string>());
  // A photo's declared size can disagree with the file; once measured, the truth wins.
  const measuredRatios = useRef(new Map<string, number>());

  // Warm the browser cache while the pointer is still on the card, so the preview opens instantly.
  const prefetchPreview = (photo: Photo) => {
    const src = getPreviewSrc(photo);
    if (prefetchedPreviews.current.has(src)) return;
    prefetchedPreviews.current.add(src);
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => measuredRatios.current.set(photo.id, image.naturalWidth / image.naturalHeight);
    image.onerror = () => prefetchedPreviews.current.delete(src);
    image.src = src;
  };

  const openPreview = (photo: Photo) => {
    const ratio = measuredRatios.current.get(photo.id) ?? photo.width / photo.height;
    setPreview({ open: true, photo, ratio, target: photo, failed: false });
  };

  // Step from the requested photo, not the last one to finish loading.
  const changePhoto = (step: number) => {
    const count = filteredPhotos.length;
    if (count < 2) return;
    setPreview(prev => {
      if (!prev?.open) return prev;
      const target = filteredPhotos[(filteredPhotos.indexOf(prev.target) + step + count) % count];
      return { ...prev, target, failed: false };
    });
  };

  const revealPreview = (photo: Photo, ratio: number | null) => {
    if (ratio) measuredRatios.current.set(photo.id, ratio);
    setPreview(prev => {
      if (!prev?.open || prev.target !== photo) return prev;
      return ratio ? { ...prev, photo, ratio, failed: false } : { ...prev, failed: true };
    });
  };

  const closePreview = () => {
    setPreview(prev => prev && { ...prev, open: false, target: prev.photo, failed: false });
  };

  return {
    prefetchPreview,
    openPreview,
    dialog: { preview, closePreview, changePhoto, revealPreview, canNavigate: filteredPhotos.length > 1 },
  };
}
