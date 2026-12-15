import type { Photo } from '@/data/gallery';

/**
 * Groups photos into rows that share one height, the way photo galleries usually lay out mixed
 * orientations: a column grid fixes the width, which hands portrait shots far more area than
 * landscape ones. Rows are filled until their combined aspect ratio reaches what the target
 * height allows; the row then stretches to the container, so wide photos end up wide.
 */
export function packRows(items: Photo[], containerWidth: number) {
  const ratioOf = (photo: Photo) => photo.width / photo.height;
  // One photo per row on phones: side by side they would be too small to read.
  if (containerWidth < 640) {
    return items.map((photo) => ({ items: [{ photo, grow: 1 }], partial: false }));
  }

  const targetRatio = containerWidth / (containerWidth < 900 ? 260 : 300);
  const rows: { items: { photo: Photo; grow: number }[]; partial: boolean }[] = [];
  let row: Photo[] = [];
  let ratioSum = 0;

  // A short final row reserves the missing share rather than stretching to fill the grid.
  const closeRow = (photos: Photo[], sum: number, divisor: number) => {
    rows.push({
      items: photos.map((photo) => ({ photo, grow: ratioOf(photo) / divisor })),
      partial: sum < divisor,
    });
  };

  for (const photo of items) {
    const ratio = ratioOf(photo);
    // Close before taking this photo when stopping here lands nearer the target row height.
    if (row.length > 0 && Math.abs(ratioSum - targetRatio) <= Math.abs(ratioSum + ratio - targetRatio)) {
      closeRow(row, ratioSum, ratioSum);
      row = [];
      ratioSum = 0;
    }
    row.push(photo);
    ratioSum += ratio;
  }

  if (row.length > 0) {
    closeRow(row, ratioSum, Math.max(targetRatio, ratioSum));
  }

  return rows;
}

// Keep every thumbnail under one parent so Motion can follow it across row breaks.
// Leave 1px for subpixel rounding on full rows; flex-grow distributes it back.
export function tileFlex(grow: number, count: number, partial: boolean) {
  const gaps = partial ? count : count - 1;
  return `${partial ? 0 : grow} 0 calc((100% - ${gaps} * var(--photo-gap) - ${partial ? 0 : 1}px) * ${grow})`;
}
