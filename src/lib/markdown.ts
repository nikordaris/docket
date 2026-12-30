import MarkdownIt from "markdown-it";
import hljs from "highlight.js/lib/common";
import { fileLink } from "./links";
import cmake from "highlight.js/lib/languages/cmake";
import dart from "highlight.js/lib/languages/dart";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import elixir from "highlight.js/lib/languages/elixir";
import gradle from "highlight.js/lib/languages/gradle";
import groovy from "highlight.js/lib/languages/groovy";
import haskell from "highlight.js/lib/languages/haskell";
import nginx from "highlight.js/lib/languages/nginx";
import powershell from "highlight.js/lib/languages/powershell";
import protobuf from "highlight.js/lib/languages/protobuf";
import scala from "highlight.js/lib/languages/scala";

// The common set covers most code; add a few more that show up in diffs.
for (const [name, lang] of Object.entries({ cmake, dart, dockerfile, elixir, gradle, groovy, haskell, nginx, powershell, protobuf, scala })) {
  hljs.registerLanguage(name, lang);
}
hljs.registerAliases(["tf", "hcl"], { languageName: "ini" });

/** Read-only Markdown: raw HTML off, images never loaded, only http(s)/mailto links and links to files
 * (`links.ts`), which `useDocLinks` opens. */
const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

md.validateLink = (url: string) => /^(https?:|mailto:|#)/i.test(url.trim()) || fileLink(url) !== null;

// A file's path goes in `data-file`, not `href`: following it as an address would leave the app.
md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
  const t = tokens[idx];
  const href = String(t.attrGet("href") ?? "");
  if (fileLink(href)) {
    t.attrSet("href", "#");
    t.attrSet("data-file", href);
    if (!t.attrGet("title")) t.attrSet("title", href);
  }
  return self.renderToken(tokens, idx, options);
};

md.renderer.rules.image = (tokens, idx) => {
  const t = tokens[idx];
  const alt = md.utils.escapeHtml(t.content || "image");
  return `<span class="img-blocked" title="Images are not loaded">[image blocked: ${alt}]</span>`;
};

/** Files known by name rather than extension. */
const BY_NAME: Record<string, string> = { dockerfile: "dockerfile", makefile: "makefile", "cmakelists.txt": "cmake" };

/** The highlight.js language for a file path, if there is one. */
export function languageFor(path: string): string | null {
  const name = path.split("/").pop()?.toLowerCase() ?? "";
  if (BY_NAME[name] && hljs.getLanguage(BY_NAME[name])) return BY_NAME[name];
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  return ext && hljs.getLanguage(ext) ? ext : null;
}

/** Highlighted HTML for one piece of code; escaped plain text when the language is unknown. */
function highlight(code: string, lang: string | null): string {
  if (!lang) return md.utils.escapeHtml(code);
  try {
    return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return md.utils.escapeHtml(code);
  }
}

/**
 * A unified diff with a coloured row per line, and the code in each line highlighted for the
 * file's language (found from the `diff --git a/… b/…` or `+++ b/…` header). Lines are highlighted
 * one at a time, so a construct spanning lines (a block comment, say) may be coloured only in part.
 * Each line's text, plus a newline, stays as it was, so selecting and copying gives the raw diff.
 */
/** Diff blocks bigger than this keep their line colours but skip token highlighting, to stay fast. */
export const HIGHLIGHT_MAX_CHARS = 400_000;

export function renderDiff(diff: string): string {
  const tokens = diff.length <= HIGHLIGHT_MAX_CHARS;
  let lang: string | null = null;
  const rows = diff.replace(/\n$/, "").split("\n").map((line) => {
    const header = line.match(/^diff --git a\/.* b\/(.*)$/) ?? line.match(/^\+\+\+ b\/(.*)$/);
    if (header && tokens) lang = languageFor(header[1]);
    let kind: string;
    if (/^(diff --git|index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode|Binary files)/.test(line)) kind = "meta";
    else if (line.startsWith("@@")) kind = "hunk";
    else if (line.startsWith("+")) kind = "add";
    else if (line.startsWith("-")) kind = "del";
    else if (line.startsWith("\\")) kind = "meta";
    else kind = "ctx";
    const body =
      kind === "add" || kind === "del" || kind === "ctx"
        ? md.utils.escapeHtml(line.slice(0, 1)) + highlight(line.slice(1), lang)
        : md.utils.escapeHtml(line);
    return `<span class="dl ${kind}">${body}</span>\n`;
  });
  return `<pre class="diff"><code class="language-diff">${rows.join("")}</code></pre>\n`;
}

const defaultFence = md.renderer.rules.fence!;
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const t = tokens[idx];
  const lang = t.info.trim().split(/\s+/)[0].toLowerCase();
  const attrs = self.renderAttrs(t);
  if (lang === "diff" || lang === "patch") return renderDiff(t.content).replace("<pre", `<pre${attrs}`);
  if (lang && hljs.getLanguage(lang)) {
    const cls = md.utils.escapeHtml(lang);
    return `<pre${attrs}><code class="hljs language-${cls}">${highlight(t.content, lang)}</code></pre>\n`;
  }
  return defaultFence(tokens, idx, options, env, self);
};

export function renderMarkdown(src: string): string {
  return md.render(src);
}

/**
 * Markdown with each block tagged with the source lines it came from (`data-line`, `data-line-end`,
 * 0-based, end exclusive), so a doc's blocks can be matched to line diffs and line authors.
 */
export function renderMarkdownLines(src: string): string {
  const env = {};
  const tokens = md.parse(src, env);
  for (const t of tokens) {
    if (t.map && t.block && t.nesting >= 0 && !t.hidden) {
      t.attrSet("data-line", String(t.map[0]));
      t.attrSet("data-line-end", String(t.map[1]));
    }
  }
  return md.renderer.render(tokens, md.options, env);
}
