import { describe, test } from "node:test";
import { expect } from "./expect.ts";
import { htmlToMarkdown } from "../src/util/html-to-markdown.ts";

describe("htmlToMarkdown", () => {
  test("extracts title and converts headings, links and lists", () => {
    const html = `<html><head><title>Bun &amp; Docs</title><style>body{color:red}</style></head>
      <body><script>alert(1)</script><main><h1>Get Started</h1>
      <p>Run <strong>bun</strong> or read <a href="/docs/runtime">the docs</a>.</p>
      <ul><li>First</li><li>Second</li></ul></main><nav>Navigation</nav></body></html>`;
    const doc = htmlToMarkdown(html);
    expect(doc.title).toBe("Bun & Docs");
    expect(doc.markdown).toContain("# Get Started");
    expect(doc.markdown).toContain("**bun**");
    expect(doc.markdown).toContain("[the docs](/docs/runtime)");
    expect(doc.markdown).toContain("- First");
    expect(doc.markdown).not.toContain("alert(1)");
    expect(doc.markdown).not.toContain("Navigation");
  });

  test("skips javascript links and data images", () => {
    const doc = htmlToMarkdown(`<p><a href="javascript:alert(1)">Click</a> <img src="data:image/png;base64,AAA" alt="x"></p>`);
    expect(doc.markdown).not.toContain("javascript:");
    expect(doc.markdown).not.toContain("data:image");
    expect(doc.markdown).toContain("Click");
  });
});
