import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("<body></body>", { runScripts: "outside-only" });
window.eval(readFileSync(new URL("../automatio/scripts/markdown.js", import.meta.url), "utf8"));

function html(markdown) {
	const box = window.document.createElement("div");
	box.append(window.markdownToNodes(markdown));
	return box.innerHTML;
}

test("headings, paragraphs and marks", () => {
	assert.equal(html("## A *b*\n\nOne **two `x` three**\nfour `five`.\n\n---\n\n> quote"),
		"<h2>A <i>b</i></h2><p>One <b>two <code>x</code> three</b> four <code>five</code>.</p><p>quote</p>");
});
test("lists", () => {
	assert.equal(html("Text\n- one\n- two\n\n1. a\n2) b"), "<p>Text</p><ul><li>one</li><li>two</li></ul><ol><li>a</li><li>b</li></ol>");
});
test("tables", () => {
	assert.equal(html("| a | b |\n|---|:-:|\n| 1 | **2** |\n\nend"),
		"<table><tbody><tr><th>a</th><th>b</th></tr><tr><td>1</td><td><b>2</b></td></tr></tbody></table><p>end</p>");
	assert.equal(html("a | b is no table"), "<p>a | b is no table</p>");
	assert.equal(html("| lonely |"), "<p>| lonely |</p>");
});
test("links go to web pages only", () => {
	assert.match(html("[a](https://a.example/x) and https://b.example/y."), /href="https:\/\/a.example\/x".*href="https:\/\/b.example\/y".*>https:\/\/b.example\/y<\/a>\.<\/p>/);
	assert.equal(html("[a](javascript:alert) [b](/path) [c](data:text/html,x)"), "<p>a b c</p>");
});
test("HTML in an answer stays text", () => {
	const page = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](https://a.example/"onclick="alert(1))\n\n```\n<b>\n```');
	const box = window.document.createElement("div");
	box.innerHTML = page;
	assert.deepEqual([...box.querySelectorAll("*")].map((node) => node.tagName).filter((tag) => !["P", "A", "PRE"].includes(tag)), []);
	for (const node of box.querySelectorAll("a")) assert.deepEqual(node.getAttributeNames().sort(), ["href", "rel", "target"]);
});
test("strange input ends", () => {
	for (const text of ["", "\n\n", "```", "**", "[](", "- ", "|", "|\n|-|", "#", "*a", "1.", "> ", "####### x"]) html(text);
});
