import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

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

  it("drops javascript: links", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toContain("href");
  });
});
