import type { Plugin } from 'vite';
import type { PostFrontmatter } from '../src/content/frontmatter';
import { CATEGORIES, featuredSlugs } from '../src/data/blog';
import { siteConfig } from '../src/data/siteConfig';

// 订阅器按 guid 去重。自定义域名只用于链接，旧文章的标识必须保持不变。
const RSS_GUID_BASE = 'https://zcyeee.github.io';
const { siteUrl, siteName, description, author, navItems } = siteConfig;
type Post = PostFrontmatter & { slug: string };
type PublishedPost = Post & { title: string; date: string };

function escapeXml(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

function sitemapEntry(path: string, date: string, priority: string) {
  return `  <url>
    <loc>${escapeXml(siteUrl + path)}</loc>
    <lastmod>${date}</lastmod>
    <priority>${priority}</priority>
  </url>`;
}

function rssItem(post: PublishedPost) {
  const path = `/blog/${post.slug}`;
  return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(siteUrl + path)}</link>
      <guid isPermaLink="true">${escapeXml(RSS_GUID_BASE + path)}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <author>${escapeXml(author)}</author>
      <description>${escapeXml(post.excerpt)}</description>
    </item>`;
}

function seoFiles(posts: PublishedPost[]) {
  const latest = posts[0]?.date ?? new Date().toISOString().slice(0, 10);
  const urls = [
    ...navItems.map(item => sitemapEntry(item.path, latest, item.priority)),
    ...posts.map(post => sitemapEntry(`/blog/${post.slug}`, post.date, '0.8')),
  ];
  return {
    'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`,
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`,
    'rss.xml': `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(siteName)}</title>
    <link>${escapeXml(siteUrl)}</link>
    <description>${escapeXml(description)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${new Date(latest).toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(siteUrl)}/rss.xml" rel="self" type="application/rss+xml" />
${posts.map(rssItem).join('\n')}
  </channel>
</rss>
`,
  };
}

export function siteSeo(): Plugin {
  return {
    name: 'site-seo',
    transformIndexHtml(html) {
      return html
        .replaceAll('{{siteName}}', () => escapeXml(siteName))
        .replaceAll('{{description}}', () => escapeXml(description));
    },
    generateBundle() {
      const posts: PublishedPost[] = [];
      for (const id of this.getModuleIds()) {
        const post = this.getModuleInfo(id)?.meta.blogPost as Post | undefined;
        if (!post) continue;
        const { title, date, slug, category } = post;
        if (!title || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))) {
          this.error(`${slug}.md：请填写标题和 YYYY-MM-DD 格式的日期`);
        }
        if (!CATEGORIES.includes(category)) {
          this.error(`${slug}.md：未知分类「${category}」，请核对 src/data/blog.ts`);
        }
        posts.push({ ...post, title, date });
      }
      for (const slug of featuredSlugs) {
        if (!posts.some(post => post.slug === slug)) this.error(`找不到精选文章：${slug}.md`);
      }
      // 模块加载顺序不固定；同日文章按文件名排序，保持输出稳定。
      posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
      for (const [fileName, source] of Object.entries(seoFiles(posts))) {
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
