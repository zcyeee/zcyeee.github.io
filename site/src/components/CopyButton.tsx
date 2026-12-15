import { Check, Copy } from 'lucide-react';
import { useCopy } from '@/hooks/use-copy';

type CopyButtonProps = { label: string; value: string; showValue?: boolean };

export function CopyButton({ label, value, showValue }: CopyButtonProps) {
  const { status, copy } = useCopy(value);
  const failed = status === 'failed';
  const action = `复制${label}：${value}`;

  return (
    <span className="inline-flex min-w-0 flex-wrap items-center justify-center">
      <button
        type="button"
        onClick={copy}
        aria-label={action}
        title={action}
        className="inline-flex min-h-8 min-w-8 items-center justify-center gap-2 rounded-md px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-primary"
      >
        {showValue && !failed && (
          <>
            <span className="shrink-0 text-xs">{label}</span>
            <span className="break-all font-mono text-sm text-foreground">{value}</span>
          </>
        )}
        {status === 'copied'
          ? <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          : <Copy className="size-3.5 shrink-0" aria-hidden="true" />}
      </button>
      {failed && (
        <input
          readOnly
          aria-label={label}
          value={value}
          size={value.length}
          onFocus={event => event.currentTarget.select()}
          className="max-w-[calc(100%_-_2rem)] select-all bg-transparent font-mono text-sm text-foreground"
        />
      )}
      <span role="status" className={failed ? 'basis-full text-center text-xs text-muted-foreground' : 'sr-only'}>
        {failed ? '复制失败，请手动复制' : status === 'copied' && `${label}已复制`}
      </span>
    </span>
  );
}
