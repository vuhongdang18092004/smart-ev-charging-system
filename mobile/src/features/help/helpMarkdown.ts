export type MarkdownBlock = { kind: 'heading' | 'paragraph' | 'quote' | 'item'; text: string; level?: number; marker?: string };

// Parse the Markdown subset used by the bundled help articles.
export function markdownBlocks(source: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
    paragraph = [];
  };
  for (const line of source.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const item = /^\s*([-*+]|\d+\.)\s+(.+)$/.exec(line);
    const quote = /^>\s?(.*)$/.exec(line);
    if (!line.trim()) { flush(); continue; }
    if (heading) { flush(); blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] }); }
    else if (item) { flush(); blocks.push({ kind: 'item', marker: /^\d/.test(item[1]) ? item[1] : '•', text: item[2] }); }
    else if (quote) { flush(); blocks.push({ kind: 'quote', text: quote[1] }); }
    else paragraph.push(line.trim());
  }
  flush();
  return blocks;
}
