import { ChevronLeft, ChevronRight } from 'lucide-react';
import './blog-pagination.css';

export function Pagination({ page, count, onSelect }: {
  page: number;
  count: number;
  onSelect: (page: number) => void;
}) {
  return (
    <nav aria-label="文章分页" className="blog-pagination relative mx-auto mt-3 grid w-fit max-w-full auto-cols-fr grid-flow-col text-sm text-muted-foreground sm:mt-4">
      <span
        aria-hidden="true"
        className="page-indicator pointer-events-none absolute inset-y-0 left-0"
        style={{ width: `${100 / (count + 2)}%`, transform: `translateX(${page * 100}%)` }}
      />
      <button type="button" aria-label="上一页" className="page-number" disabled={page === 1} onClick={() => onSelect(page - 1)}>
        <ChevronLeft className="size-4" />
      </button>
      {Array.from({ length: count }, (_, i) => i + 1).map(number => (
        <button
          key={number}
          type="button"
          className="page-number"
          aria-current={page === number ? 'page' : undefined}
          onClick={() => onSelect(number)}
        >
          {number}
        </button>
      ))}
      <button type="button" aria-label="下一页" className="page-number" disabled={page === count} onClick={() => onSelect(page + 1)}>
        <ChevronRight className="size-4" />
      </button>
    </nav>
  );
}
