import MarkdownIt from "markdown-it";

/** Read-only Markdown: raw HTML off, images never loaded, only http(s)/mailto links. */
const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

md.validateLink = (url: string) => /^(https?:|mailto:|#)/i.test(url.trim());

md.renderer.rules.image = (tokens, idx) => {
  const t = tokens[idx];
  const alt = md.utils.escapeHtml(t.content || "image");
  return `<span class="img-blocked" title="Images are not loaded">[image blocked: ${alt}]</span>`;
};

export function renderMarkdown(src: string): string {
  return md.render(src);
}
