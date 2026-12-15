import type { Root } from 'mdast';
import { REFERENCE_TITLE } from './markdown-root';

// 只标记参考资料区的列表，标题和链接按原始 Markdown 渲染。
export function remarkReferences() {
  return (root: Root) => {
    let inReferences = false;
    for (const block of root.children) {
      if (block.type === 'heading' && block.depth === 1) {
        const [title] = block.children;
        inReferences = block.children.length === 1 && title.type === 'text' && REFERENCE_TITLE.test(title.value.trim());
      }
      if (!inReferences || block.type !== 'list') continue;

      block.data = { ...block.data, hProperties: { className: 'reference-list' } };
    }
  };
}
