import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { CopyButton } from '@/components/CopyButton';
import { WeChatContact } from '@/components/WeChatContact';
import { awards, personalInfo, research } from '@/data/profile';
import { sectionTitle } from '@/data/siteConfig';
import { useSeo } from '@/hooks/use-seo';

const contacts = [
  { label: 'GitHub', href: personalInfo.github },
  { label: 'LinkedIn', href: personalInfo.linkedin },
];

function DatedItem({ date, children }: { date: string; children: ReactNode }) {
  return (
    <li className="flex items-baseline gap-3 text-[15px] leading-relaxed sm:gap-5">
      <time dateTime={date} className="shrink-0 font-mono text-[13px] text-muted-foreground">
        {date.slice(0, 4)}
      </time>
      <div className="min-w-0 break-words text-pretty">{children}</div>
    </li>
  );
}

export function About() {
  useSeo({ title: sectionTitle('About'), description: personalInfo.bio.join(''), path: '/about' });

  return (
    <article className="mx-auto max-w-3xl px-6 pb-12 pt-0.5 sm:px-8 sm:pt-3">
      <header className="flex items-center justify-between gap-4">
        <h1 className="flex flex-wrap items-baseline gap-x-4">
          <span className="profile-name profile-name-zh">
            {personalInfo.name}
          </span>
          <span lang="en" className="profile-name hidden font-serif text-lg tracking-wide text-muted-foreground md:inline">{personalInfo.nameEn}</span>
        </h1>
        <img
          className="profile-avatar size-16 rounded-full object-cover sm:size-20"
          src={personalInfo.avatar}
          alt={personalInfo.name}
          width="80"
          height="80"
        />
      </header>

      <div className="enter-up mt-6 space-y-2.5 text-base leading-[1.7] text-foreground/90 [animation-delay:90ms] sm:space-y-3 sm:text-balance sm:leading-[1.9]">
        {personalInfo.bio.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>

      <div className="enter-up mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-primary [animation-delay:180ms] sm:gap-x-5 sm:text-sm">
        <WeChatContact />
        {contacts.map(({ href, label }) => href && (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 py-1.5 hover:underline underline-offset-4">
            {label}
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
        ))}
        <span className="inline-flex max-w-full items-center">
          <a href={`mailto:${personalInfo.email}`} className="py-1.5 hover:underline underline-offset-4">Email</a>
          <CopyButton label="邮箱地址" value={personalInfo.email} />
        </span>
      </div>

      <section className="enter-up mt-8 border-t border-border/75 pt-7 [animation-delay:270ms]">
        <h2 className="section-heading">论文</h2>
        <ul className="mt-4 space-y-4">
          {research.map(paper => (
            <DatedItem key={paper.title} date={paper.year}>
              {paper.link ? (
                <a href={paper.link} target="_blank" rel="noopener noreferrer" className="text-link">
                  {paper.title}
                </a>
              ) : paper.title}
              <cite className="mt-0.5 block text-sm text-muted-foreground">{paper.venue}</cite>
            </DatedItem>
          ))}
        </ul>
      </section>

      <section className="enter-up mt-8 [animation-delay:360ms]">
        <h2 className="section-heading">荣誉奖项</h2>
        <ul className="mt-4 space-y-2.5">
          {awards.map(award => (
            <DatedItem key={award.title} date={award.date}>{award.title}</DatedItem>
          ))}
        </ul>
      </section>
    </article>
  );
}
