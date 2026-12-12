import { posix } from 'node:path';

interface MarkdownNode {
  type: string;
  url?: string;
  children?: MarkdownNode[];
}

// Older docs refer to files in the release tree. Turn those links into
// site paths for docs and tag-pinned GitHub URLs for repository files.
export function rewriteReleaseLinks(
  node: MarkdownNode,
  file: string,
  repo: string,
  tag: string
) {
  if ((node.type === 'link' || node.type === 'definition') && node.url) {
    const url = node.url;
    const [target = ''] = url.split(/[?#]/, 1);
    const suffix = url.slice(target.length);
    if (target && !/^(?:[a-z][\w+.-]*:|\/|~\/)/i.test(target)) {
      const path = posix.join('docs', posix.dirname(file), target);
      if (path === 'docs' || path.startsWith('docs/')) {
        const page = path
          .slice('docs/'.length)
          .replace(/(?:^|\/)index\.md$/, '')
          .replace(/\.md$/, '')
          .replace(/(^|\/)\d+\./g, '$1')
          .replace(/\/$/, '');
        node.url = `/${page}${suffix}`;
      } else {
        node.url = `https://github.com/${repo}/blob/${tag}/${path}${suffix}`;
      }
    }
  }
  for (const child of node.children ?? []) {
    rewriteReleaseLinks(child, file, repo, tag);
  }
}
