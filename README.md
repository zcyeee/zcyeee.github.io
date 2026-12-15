# 个人网站

[chenyangzhang.com](https://chenyangzhang.com) · 技术博客、文章归档、摄影与关于页。旧域名 [zcyeee.github.io](https://zcyeee.github.io) 保留跳转。

站点使用 React 19、TypeScript、Vite、React Router 数据路由、Tailwind CSS 和 Framer Motion。Markdown 支持公式、语法高亮和内联 SVG。

## 本地开发

Node.js `^20.19.0` 或 `>=22.12.0`。以下命令均在仓库根目录运行：

```bash
npm run install:site  # 首次安装
npm run dev           # 启动开发服务器
npm run lint          # 检查代码
npm run build         # 类型检查、构建、生成 SEO 文件和预渲染
npm run preview       # 预览构建产物
```

根目录只转发命令；`site/` 与 `tools/share-image/` 各自安装依赖、维护锁文件。仅开发站点无需安装长图工具。

## 修改内容

- [个人资料](site/src/data/profile.ts)：中英文名、座右铭、简介（每段一个数组元素）、联系方式、头像、论文和奖项。
- [站点设置](site/src/data/siteConfig.ts)：站点地址、描述、导航、页脚及站点地图优先级。作者、默认站名与分享图取自个人资料。
- [博客设置](site/src/data/blog.ts)：`CATEGORIES` 控制筛选顺序；`featuredSlugs` 按展示顺序填写文件名，不含 `.md`。
- [摄影数据](site/src/data/gallery.ts)：分类从照片列表生成。`width` 和 `height` 要与原片比例一致，避免缩略图与预览错位。

```typescript
{
  id: "唯一 ID",
  src: "图片 URL",
  title: "图片标题",
  location: "拍摄地点",
  date: "2024-01",
  exif: { camera: "相机型号", focalLengthMm: 35, aperture: 2.8 }, // 可选
  category: "风光",      // 与筛选分类对应
  width: 1200,
  height: 800
}
```

`site/public/` 会原样复制到发布目录，只放需要公开的资源。个人备份和临时输出不要放在这里。

## 发布文章

在 [site/src/content/posts/](site/src/content/posts/) 下直接添加 `<slug>.md`，不建子目录。用小写英文单词和连字符命名。文件名决定 `/blog/<slug>`，发布后改名会使旧链接和 RSS 标识失效。

```markdown
---
title: "文章标题"
date: "2026-01-15"
tags: ["Tag1", "Tag2"]
category: "工程知识"
excerpt: "一句话摘要，显示在列表和订阅源中。"
---

正文内容从这里开始……
```

`title`、`date` 和 `category` 必填，分类须出现在 `CATEGORIES` 中。`tags` 用单行数组，`excerpt` 建议不超过 80 字。`readTime` 默认按正文估算，也可手动指定（如 `"10 分钟"`）。构建时会检查分类和首页精选引用。

1. **标题层级**：可直接使用 `#` / `##` / `###`；渲染器会自动下调一级标题层级以避免与页面主标题冲突
2. **数学公式**：行内公式使用 `$...$`，块级公式使用 `$$...$$`（基于 KaTeX）
3. **代码块**：带语言标识符，如 `python`，支持高亮
4. **图片**：优先使用外链 CDN（图床），避免将大图放入仓库
5. **参考资料**：在文末 `# 参考资料` 下用有序列表，只有标题用斜体并加链接。多人论文写 `1. 第一作者 et al. [*论文标题*](URL). 会议 年份.`，预印本只标年份。博客和文档写作者或机构名，年份可省略。详见[文末引用规范](site/src/content/posts/markdown-guide.md#十三文末引用)。

完整示例见 [Markdown 样式指南](site/src/content/posts/markdown-guide.md)。这里的每篇文章都会公开并进入 RSS；本地草稿不要提交。

## 文件组织

- `site/src/App.tsx`、`main.tsx`：路由与应用入口。首页为博客列表，保留 `/blog` 兼容旧链接。
- `site/src/pages/`：路由页面。`blog/` 包含列表、搜索筛选和分页；`gallery/` 包含排版、预览及手势。单页样式与组件放在一起。
- `site/src/article/`：正文渲染、目录、HTML 复用与预取。`site/src/content/` 负责内容解析、索引及按篇读取。
- `site/src/components/`：跨页面组件和使用中的 `ui/` 基础控件；`hooks/`、`lib/` 放公共逻辑。
- `site/src/styles/`：`base.css` 管理主题和基础样式，`entry.css` 管理入场，`transitions.css` 管理路由和主题切换。
- `site/plugins/`、`site/scripts/`：构建插件与快照后处理。改动前参考[预渲染与文章加载](#预渲染与文章加载)。

## 导出长图

```bash
npm run install:tools
npm run share:list
npm run share -- kl-sft-rl
```

依赖本机 Chrome，图片输出到 `tools/share-image/out/<slug>/`。更多选项见[长图工具说明](tools/share-image/README.md)。

## 部署

推送到 `main` 后，[GitHub Actions](.github/workflows/deploy.yml) 在 `site/` 执行 `npm ci` 和 `npm run build`，只发布 `site/dist/` 到 GitHub Pages。

Vite 构建时生成 `sitemap.xml`、`robots.txt` 和 `rss.xml`。随后 `react-snap` 生成静态页面，最后清理多余的预加载标签。更换域名时同步检查 Pages 自定义域名与 `siteConfig.siteUrl`，保留 `plugins/seo.ts` 中原有的 RSS GUID 前缀，避免订阅器将旧文识别为新文。

## 预渲染与文章加载

<details>
<summary>展开查看渲染机制、兼容性说明和回归检查项</summary>

以下路径相对于 `site/`。

### 数据与渲染边界

- `src/content/posts-loader.ts` 的两组 glob 读取同一批文章。`plugins/markdown-frontmatter.ts` 提供同步元数据，并用 Rollup 模块元信息交给 `plugins/seo.ts` 生成 RSS 和站点地图，无需第二次解析。不要将全文改成 eager 导入。
- `src/main.tsx` 在 hydration 前保存已有正文；`src/article/use-article-content.ts` 依次选择首屏快照、目标文章 HTML、Markdown 回退。`markdown-root.ts` 只放轻量常量；`MarkdownRenderer.tsx` 必须保留动态导入，不能从同步入口再导出。
- `src/article/article.css` 同时服务两条正文路径。`scripts/tune-prerendered-assets.mjs` 只移除多余的 modulepreload，不删除 KaTeX 或高亮样式表。
- `scripts/prerender.mjs` 在 Apple Silicon 上优先使用本机 Chrome，避免旧版 Chromium 渲染长文超时。也可用 `PUPPETEER_EXECUTABLE_PATH` 或 `CHROME_PATH` 指定浏览器。若预渲染中断，请重新运行完整的 `npm run build`，不要在已有 `200.html` 的目录重复执行 `react-snap`。
- `data-markdown-root` 是正文复用、目录和长图导出的共同约定。调整文章布局时同步检查 `data-article-header`、`data-article-body`、`data-share-hide` 和[长图导出脚本](tools/share-image/lib/browser-page.mjs)。

### 首屏与站内导航

当前博客采用「**SSG 预渲染 + 客户端 Hydration + Markdown 分层加载**」：

- **构建阶段（SSG）**：`react-snap` 会抓取站内路由并输出对应静态 HTML，提升首屏可见性与收录友好度
- **首帧渲染**：背景等装饰元素不要用大半径 `filter: blur()`（如 `blur-[100px]`）。
  它在 iPhone 上会让首帧光栅化 6–7 秒、整页白屏，桌面端完全察觉不到；需要柔和色块时用径向渐变
- **接管阶段（Hydration）**：浏览器加载 JS 后对预渲染 HTML 进行接管，保留现有交互与动画效果
  - 文章页首屏直接复用预渲染好的正文 DOM，跳过 Markdown / KaTeX / 高亮的重算
  - 导航栏与首页刊头的入场动画由 `index.html` 里的内联脚本按住，等第一次渲染帧再起跑
    （WebKit 会在解析途中就启动动画时钟，不按住的话在 iPhone 上会被吃掉）
  - hydration 首帧要与快照一致。文本对不上时，React 会丢掉整棵预渲染 DOM 重新渲染；
    属性对不上时，React 不会修正，快照里的旧值会一直留在页面上：
    - 快照按路径拍、不带查询参数，依赖 `?page=` / `?category=` / `?q=` / `?from=` 的渲染一律经 `useHydrationSafeSearchParams`，首帧视为无参数
    - 快照在 `<html data-prerender-route>` 记下自己的路径；与当前地址不符（如 404 页被用于不存在的文章）时改为客户端渲染
    - react-snap 自带 Chromium 78，不认识的 CSS 属性（如 `aspect-ratio`）写在内联样式里会从快照中丢失，
      hydration 也不会补回来，改用 CSS 变量传值
    - react-snap 的 `minifyHtml` 保持关闭：html-minifier 无论怎么配置都会改写 `class` 里的空白。
      这只会让开发版报属性不一致的警告，不影响线上；关掉是为了不让这类警告淹没真正的 hydration 问题
- **站内切换文章**：直接拉取目标文章的预渲染 HTML，取出正文按同样方式渲染，
  与直接打开逐字节一致；链接在视口停留或被 hover / touch 时预取，真正点开某篇时其余预取让出带宽。
  正文未到时最多保留当前页面 600ms
- **内容阶段（Markdown）**：
  - Frontmatter 由 `*.md?frontmatter` 在构建期产出元数据（含算好的 `readTime`）供列表与归档使用
  - 正文按篇分包；Markdown 渲染栈（react-markdown / KaTeX / highlight.js）是独立异步块。
    线上正常情况下两者都不会被加载，只用于开发环境、react-snap 预渲染，以及取不到预渲染 HTML 时的回退

这样安排的原因是，渲染栈与文章正文首页一个字都用不上，却曾占主包约六成体积；站内切换时现场排版公式，
在手机上既要先下载 Markdown 渲染栈，又是几秒的主线程阻塞。相关权衡都写在对应文件的注释里，改动前建议先读。

### 调整后检查

1. 运行完整构建，确认首页、`/blog`、归档、摄影、关于、404 和文章都有快照。`/blog` 是兼容地址，canonical 为 `/`。快照爬虫会跳过第三方资源，外链照片需要另行在正常浏览器检查。
2. 直达一篇含公式的文章，再从筛选列表和归档分别进入，检查目录、滚动恢复和 Markdown 回退。保留首页隐藏的全量文章链接，便于爬虫发现分页后的文章。
3. 在不同屏宽、深浅主题和「减少动态效果」下检查相册预览、分类切换和入场动画。修改文章布局后导出一次长图，确认没有导航、分享区或页脚混入。

</details>

## 许可证

MIT License
