export function speechText(value: string) {
  if (/^\s*[{[]/.test(value)) {
    try { JSON.parse(value); return ''; } catch { /* A normal Markdown link can start with '['. */ }
  }
  return value.replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```/gm, '').replace(/!?(?:\[([^\]]*)\])\([^\n)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s]+/gi, '').replace(/<[^>]+>/g, '')
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '')
    .replace(/^[\s#>*+-]+/gm, '').replace(/[\x60*_~|]/g, '').trim();
}
