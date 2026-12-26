import { clampText, decodeHtmlEntities, stripTags } from "./text.ts";

export interface HtmlDocument {
  title: string;
  markdown: string;
}

export function htmlToMarkdown(html: string, maxChars = 100_000): HtmlDocument {
  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  let body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const main = /<(main|article)[^>]*>([\s\S]*?)<\/\1>/i.exec(body);
  if (main?.[2]) {
    body = main[2];
  } else {
    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(body);
    if (bodyMatch?.[1]) body = bodyMatch[1];
  }

  let markdown = body
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => `\n\n${"#".repeat(Number(level))} ${inlineToMarkdown(inner)}\n\n`)
    .replace(/<(?:p|div|section|tr)[^>]*>([\s\S]*?)<\/(?:p|div|section|tr)>/gi, (_m, inner: string) => `\n\n${inlineToMarkdown(inner)}\n\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner: string) => `\n- ${inlineToMarkdown(inner)}`)
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => `\n\n> ${inlineToMarkdown(inner)}\n\n`)
    .replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, inner: string) => `\n\n\`\`\`\n${stripTags(inner)}\n\`\`\`\n\n`)
    .replace(/<hr[^>]*>/gi, "\n\n---\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|ul|ol|h[1-6]|blockquote|tr)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "");

  markdown = decodeHtmlEntities(markdown)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, markdown: clampText(markdown, maxChars) };
}

function inlineToMarkdown(html: string): string {
  return html
    .replace(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, text: string) => {
      const target = decodeHtmlEntities(href.trim());
      const label = stripTags(text);
      if (/^(?:javascript|data):/i.test(target)) return label;
      return label ? `[${label}](${target})` : target;
    })
    .replace(/<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/gi, (_m, src: string, alt: string) => {
      const target = decodeHtmlEntities(src.trim());
      return /^data:/i.test(target) ? "" : `![${stripTags(alt)}](${target})`;
    })
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**")
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*")
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<[^>]+>/g, "");
}
