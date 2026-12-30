// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { HIGHLIGHT_MAX_CHARS, languageFor, renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("does not render raw HTML", () => {
    const html = renderMarkdown('hi <script>alert(1)</script> <img src="x" onerror="alert(2)"> <b>bold</b>');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("blocks remote images", () => {
    const html = renderMarkdown("![tracker](https://evil.example/pixel.png) and ![rel](./a.png)");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("evil.example/pixel.png\"");
    expect(html).toContain("image blocked");
  });

  it("keeps fenced diffs and links", () => {
    const html = renderMarkdown("## src/a.rs\n\n```diff\n+let x = 1;\n```\n\n[PR](https://github.com/o/n/pull/1)");
    expect(html).toContain('<h2>src/a.rs</h2>');
    expect(html).toContain("language-diff");
    expect(html).toContain('href="https://github.com/o/n/pull/1"');
  });

  it("colours diff lines and highlights code by the file's language", () => {
    const diff = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1,2 +1,2 @@\n const keep = 1;\n-let x = \"old\";\n+let x = \"new\";\n";
    const html = renderMarkdown("```diff\n" + diff + "```\n");
    expect(html).toContain('<span class="dl meta">diff --git a/src/a.ts b/src/a.ts</span>');
    expect(html).toContain('<span class="dl hunk">@@ -1,2 +1,2 @@</span>');
    expect(html).toMatch(/<span class="dl add">\+<span class="hljs-keyword">let<\/span>/);
    expect(html).toMatch(/<span class="dl del">-<span class="hljs-keyword">let<\/span>/);
    expect(html).toContain('<span class="hljs-string">&quot;new&quot;</span>');
    expect(html).toMatch(/<span class="dl ctx"> <span class="hljs-keyword">const<\/span>/);
    // The text is the raw diff, so copying a selection gives it back.
    const div = document.createElement("div");
    div.innerHTML = html;
    expect(div.querySelector("pre")!.textContent).toBe(diff);
  });

  it("escapes code in diffs of unknown file types and never runs it", () => {
    const html = renderMarkdown("```diff\ndiff --git a/x.unknownext b/x.unknownext\n+<script>alert(1)</script>\n```\n");
    expect(html).not.toContain("<script");
    expect(html).toContain("+&lt;script&gt;");
  });

  it("skips token highlighting in huge diffs but keeps line colours", () => {
    const big = "diff --git a/a.ts b/a.ts\n" + "+let x = 1;\n".repeat(HIGHLIGHT_MAX_CHARS / 10);
    const html = renderMarkdown("```diff\n" + big + "```\n");
    expect(html).toContain('<span class="dl add">+let x = 1;</span>');
    expect(html).not.toContain("hljs-keyword");
  });

  it("highlights fences that name a language", () => {
    expect(renderMarkdown("```rust\nfn main() {}\n```\n")).toContain('<span class="hljs-keyword">fn</span>');
    expect(renderMarkdown("```nosuchlang\n<b>x</b>\n```\n")).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("finds languages from paths", () => {
    expect(languageFor("src/App.tsx")).toBe("tsx");
    expect(languageFor("crates/x/lib.rs")).toBe("rs");
    expect(languageFor("docker/Dockerfile")).toBe("dockerfile");
    expect(languageFor("LICENSE")).toBeNull();
  });

  it("renders links to files, for the app to open", () => {
    const div = document.createElement("div");
    div.innerHTML = renderMarkdown("[`mcp.rs:695`](/w/src/mcp.rs#L695), [notes](notes/a.md) and [web](https://x.io)");
    const [code, notes, web] = Array.from(div.querySelectorAll("a"));
    expect(div.textContent).toBe("mcp.rs:695, notes and web\n");
    // The path isn't the href, so no click can take the window there.
    expect([code.getAttribute("href"), code.dataset.file, code.title]).toEqual(["#", "/w/src/mcp.rs#L695", "/w/src/mcp.rs#L695"]);
    expect(notes.dataset.file).toBe("notes/a.md");
    expect([web.getAttribute("href"), web.dataset.file]).toEqual(["https://x.io", undefined]);
  });

  it("drops javascript: links", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href");
  });
});
