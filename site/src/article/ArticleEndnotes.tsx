import { lazy, Suspense, useState } from 'react';
import { Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { PostMeta } from '@/content/posts-loader';
import { siteConfig } from '@/data/siteConfig';

// 生成器按需加载，旧页面的分包失效时也不要中断正文阅读。
const ShareCode = lazy(async () => {
  const qr = await import('qrcode.react').catch(() => null);
  return {
    default: ({ url }: { url: string }) => qr
      ? <qr.QRCodeSVG value={url} title="文章二维码" size={192} marginSize={4} className="rounded-lg" />
      : <p role="status" className="text-sm">二维码加载失败，请刷新后重试</p>,
  };
});

export function ArticleEndnotes({ post }: { post: PostMeta }) {
  const url = `${siteConfig.siteUrl}/blog/${post.slug}`;
  const [showCode, setShowCode] = useState(false);

  async function onShareChange(open: boolean) {
    if (!open) {
      setShowCode(false);
      return;
    }

    const data = { title: post.title, url };
    if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    setShowCode(true);
  }

  return (
    <div className="flex items-center gap-4 px-1 text-[13px] leading-5 text-muted-foreground md:px-6">
      {post.tags.length > 0 && (
        <ul aria-label="文章标签" className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 sm:gap-x-4">
          {post.tags.map(tag => (
            <li key={tag} className="flex max-w-full gap-1">
              <span aria-hidden="true" className="opacity-60">#</span>
              <span className="[overflow-wrap:anywhere]">{tag}</span>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={showCode} onOpenChange={onShareChange}>
        <DialogTrigger
          aria-controls="article-share"
          className="group ml-auto inline-flex h-11 shrink-0 items-center gap-1.5 transition-colors hover:text-primary focus-visible:text-primary focus-visible:outline-primary"
        >
          <Share2 className="size-3.5" aria-hidden="true" />
          <span className="text-link">分享</span>
        </DialogTrigger>
        <DialogContent id="article-share" className="paper-surface max-h-[90svh] w-[calc(100%_-_2rem)] max-w-xs justify-items-center overflow-y-auto text-center sm:max-w-xs">
          <DialogTitle className="px-4 text-base">扫码分享</DialogTitle>
          <Suspense fallback={<span className="grid size-48 place-items-center text-sm">正在生成二维码…</span>}>
            <ShareCode url={url} />
          </Suspense>
          <DialogDescription>{post.title}</DialogDescription>
        </DialogContent>
      </Dialog>
    </div>
  );
}
