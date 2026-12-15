import { QrCode } from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { personalInfo } from '@/data/profile';
import { cn } from '@/lib/utils';

export function WeChatContact({ className }: { className?: string }) {
  return (
    <Dialog>
      <DialogTrigger
        aria-controls="wechat-contact"
        title="查看微信二维码"
        className={cn('group -mx-2 inline-flex h-8 items-center px-2 focus-visible:outline-primary focus-visible:outline-offset-2', className)}
      >
        <span className="text-link inline-flex items-center gap-1">
          WeChat <QrCode className="size-3.5" aria-hidden="true" />
        </span>
      </DialogTrigger>
      <DialogContent id="wechat-contact" className="paper-surface max-h-[90svh] w-[calc(100%_-_2rem)] max-w-xs grid-cols-1 gap-1.5 overflow-y-auto overscroll-contain px-3 pb-1.5 pt-3.5 sm:max-w-xs">
        <DialogTitle className="sr-only">微信二维码</DialogTitle>
        <DialogDescription className="px-6 text-center text-[13px] leading-[26px]">微信扫一扫，添加好友</DialogDescription>
        <img
          src={personalInfo.wechat.qrCode}
          alt="微信好友二维码"
          width={606}
          height={720}
          className="h-auto w-full rounded-xl bg-white"
        />
        <CopyButton label="微信号" value={personalInfo.wechat.id} showValue />
      </DialogContent>
    </Dialog>
  );
}
