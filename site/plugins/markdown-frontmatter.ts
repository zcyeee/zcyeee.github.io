import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Plugin } from 'vite';
import { extractPostFrontmatter } from '../src/content/frontmatter';

const QUERY = 'frontmatter';

/**
 * 让 `import x from './foo.md?frontmatter'` 只返回元数据，不带正文。
 *
 * 列表、归档和导航栏需要同步取用元数据。阅读时长在这里算完，
 * 正文交给另一组非 eager 的 `?raw` glob，由 Vite 按文章独立分包。
 */
export function markdownFrontmatter(): Plugin {
  return {
    name: 'markdown-frontmatter',
    // 必须先于 Vite 内置的 asset / raw 处理，否则 .md 会被当成静态资源处理掉
    enforce: 'pre',
    async load(id) {
      const [filePath, rawQuery] = id.split('?');
      if (!filePath.endsWith('.md')) return null;
      if (!new URLSearchParams(rawQuery).has(QUERY)) return null;

      const raw = await readFile(filePath, 'utf-8');
      // 让 dev server 在 .md 改动时能失效这个虚拟模块
      this.addWatchFile(filePath);

      const post = extractPostFrontmatter(raw);
      return {
        code: `export default ${JSON.stringify(post)};`,
        // 随模块缓存，SEO 只消费本次构建实际引入的文章，不再单独扫描、解析文件。
        meta: { blogPost: { ...post, slug: basename(filePath, '.md') } },
        map: null,
      };
    },
  };
}
