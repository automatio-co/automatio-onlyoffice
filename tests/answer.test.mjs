import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("<body></body>", { runScripts: "outside-only" });
window.URL = URL; // the native one, as in a browser. The one of jsdom is about 100 times slower
window.eval(readFileSync(new URL("../automatio/scripts/answer.js", import.meta.url), "utf8"));
const { parse, draw, plain, textOnly } = window.AnswerText;

function page(source) {
	const box = window.document.createElement("div");
	box.append(draw(parse(source)));
	return box;
}
const html = (source) => page(source).innerHTML;
const text = (source) => plain(parse(source));
const link = (address, words) => `<a href="${address}" target="_blank" rel="noopener noreferrer">${words}</a>`;

test("a remark before the text stays outside", () => {
	assert.equal(textOnly("I have the facts. Here is the draft:\n\n=== TEXT ===\n# One\n\nTwo"), "# One\n\nTwo");
	assert.equal(textOnly("**=== text ===**\r\nOne"), "One");
	assert.equal(textOnly("One\n=== TEXT ==="), "One");
	assert.equal(textOnly("Title\n===\nOne"), "Title\n===\nOne");
});
test("headings", () => {
	assert.equal(html("# One\n## Two *2* ##\n###### Six\n#no\n####### seven"), "<h1>One</h1><h2>Two <em>2</em></h2><h4>Six</h4><p>#no ####### seven</p>");
	assert.equal(html("Text\n# C#"), "<p>Text</p><h1>C#</h1>");
});
test("marks", () => {
	assert.equal(html("a **b `c` d** *e* __f__ _g_ ~~h~~"), "<p>a <strong>b <code>c</code> d</strong> <em>e</em> <strong>f</strong> <em>g</em> <s>h</s></p>");
	assert.equal(html("***a*** and **b *c***"), "<p><strong><em>a</em></strong> and <strong>b <em>c</em></strong></p>");
	assert.equal(html("2 * 3 * 4, my_own_name, \\*x\\*, 5*"), "<p>2 * 3 * 4, my_own_name, *x*, 5*</p>");
});
test("paragraphs, line breaks, quotes and dividers", () => {
	assert.equal(html("one\ntwo  \nthree<br>four\n\n---\n\n> five\n> - six"), "<p>one two<br>three<br>four</p><blockquote><p>five</p><ul><li>six</li></ul></blockquote>");
});
test("lists", () => {
	assert.equal(html("Text\n- a\n- b\n\n1. c\n2) d"), "<p>Text</p><ul><li>a</li><li>b</li></ul><ol><li>c</li><li>d</li></ol>");
	assert.equal(html("- a\n  - b\n    more\n- c"), "<ul><li>a<ul><li>b more</li></ul></li><li>c</li></ul>");
	assert.equal(html("3. a\n\n   next\n\n4. b\n\nend"), '<ol start="3"><li>a<p>next</p></li><li>b</li></ol><p>end</p>');
	assert.equal(html("It was in\n2020. A good year"), "<p>It was in 2020. A good year</p>");
});
test("tables", () => {
	assert.equal(html("| a | b |\n|---|:-:|\n| 1 | **2** |\n| x \\| y |\n\nend"),
		"<table><tbody><tr><th>a</th><th>b</th></tr><tr><td>1</td><td><strong>2</strong></td></tr><tr><td>x | y</td><td></td></tr></tbody></table><p>end</p>");
	assert.equal(html("a | b\n\n| alone |"), "<p>a | b</p><p>| alone |</p>");
});
test("code", () => {
	assert.equal(html("```js\nif (a < b) *x*\n\n# no\n```\nafter"), "<pre>if (a &lt; b) *x*\n\n# no</pre><p>after</p>");
	assert.equal(html("~~~\nopen"), "<pre>open</pre>");
	assert.equal(html("`` a`b `` and `c"), "<p><code>a`b</code> and `c</p>");
});
test("links", () => {
	assert.equal(html('[a *b*](https://a.example/x_(y) "t") and (https://b.example/z).'), `<p>${link("https://a.example/x_(y)", "a <em>b</em>")} and (${link("https://b.example/z", "https://b.example/z")}).</p>`);
	assert.equal(html("<https://c.example/> ![pic](https://d.example/p.png) [![in](https://e.example/i.png)](https://f.example/)"),
		`<p>${link("https://c.example/", "https://c.example/")} ${link("https://d.example/p.png", "pic")} ${link("https://f.example/", "in")}</p>`);
	assert.equal(html("[a](/path) [b](#x) [c] [d]("), "<p>a b [c] [d](</p>");
});
test("addresses that are no web pages do not become links", () => {
	for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "file:///etc/passwd", "java\\script:x"]) {
		assert.equal(page(`[x](${bad}) ![y](${bad}) <${bad}>`).querySelectorAll("a").length, 0, bad);
	}
});
test("hostile HTML stays text", () => {
	const source = [
		"<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "# <svg/onload=alert(1)>", "- <iframe src=javascript:alert(1)>",
		"| <b onclick=x> | b |\n|---|---|\n| <style>*{}</style> | \"><script>x</script> |", '[x](https://a.example/"onclick="alert(1))',
		'[<img src=x onerror=alert(1)>](https://a.example/)', "```\n</pre><script>x</script>\n```", "`<b>`", "https://a.example/<script>", "> <form action=x>", "<br onclick=alert(1)>"
	].join("\n\n");
	const again = window.document.createElement("div");
	again.innerHTML = html(source);
	const allowed = ["P", "A", "PRE", "H1", "UL", "LI", "TABLE", "TBODY", "TR", "TH", "TD", "CODE", "BLOCKQUOTE"];
	for (const node of again.querySelectorAll("*")) {
		assert.ok(allowed.includes(node.tagName), node.outerHTML);
		assert.deepEqual(node.getAttributeNames(), node.tagName === "A" ? ["href", "target", "rel"] : [], node.outerHTML);
	}
	assert.ok(again.textContent.includes("<script>alert(1)</script>"));
	assert.ok(again.textContent.includes("<img src=x onerror=alert(1)>"));
});
test("text for a slide", () => {
	assert.equal(text("# A\n\nb [c](https://a.example)\n\n- d\n  1. e\n- f\n\n```\ng\nh\n```"), "A\nb c\n\u2022 d\n    1. e\n\u2022 f\ng\nh");
});
test("odd and huge input ends quickly", () => {
	for (const source of ["", "\n\n", "```", "**", "[](", "- ", "|", "|\n|-|", "#", "*a", "1.", "> ", "\\", "![", "https://", "-\n-\n-"]) html(source);
	for (const piece of ["*a ", "[", "![a](", "`a", "> ", "- ", "**a*", "_a ", "<", "| ", "https://a.", "# ", "((", "~~", "\\", "- - ", "1. "]) {
		for (const source of [piece.repeat(30000), (piece + "\n").repeat(5000)]) {
			const begin = Date.now();
			parse(source);
			assert.ok(Date.now() - begin < 10000, `${JSON.stringify(piece)}: ${Date.now() - begin} ms`);
		}
	}
	for (let i = 0, deep = ""; i < 300; i++, deep += "  ") html(deep + "- x\n" + ">".repeat(i));
});
