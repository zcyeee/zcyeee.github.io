import { personalInfo } from './profile';

export const siteConfig = {
    author: personalInfo.name,
    siteName: personalInfo.nameEn,
    /** 用于生成 canonical / og:url / sitemap 的站点根地址，结尾不带斜杠 */
    siteUrl: "https://chenyangzhang.com",
    description:
        `${personalInfo.name}的个人主页与技术博客，记录大语言模型、强化学习、位置编码与工程实践方面的学习笔记。`,
    /** 社交平台分享卡片的默认配图 */
    ogImage: personalInfo.avatar,
    locale: "zh_CN",
    footerText: `© 2026 ${personalInfo.nameEn}`,
    /** 仅列出参与导航和 sitemap 的规范地址，不包含旧版列表别名 /blog。 */
    navItems: [
        { path: '/', label: '博客', priority: '1.0' },
        { path: '/archive', label: '归档', priority: '0.6' },
        { path: '/gallery', label: '摄影', priority: '0.5' },
        { path: '/about', label: '关于', priority: '0.7' },
    ],
};

export function sectionTitle(section: string) {
    return `${section} · ${personalInfo.nameEn.split(' ')[0]}`;
}
