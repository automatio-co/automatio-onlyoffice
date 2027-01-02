/**
 * Works the plugin in the real ONLYOFFICE editors, against a stand-in for the Automatio API.
 *     node tests/editors.mjs http://localhost        (a Document Server with its example app and the plugin installed)
 */
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const SERVER = process.argv[2] ?? "http://localhost";
const OUT = new URL("../out/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const ANSWER = "I have the facts. Here is the draft:\n\n=== TEXT ===\n## Two note apps\n\nBoth have a **free** plan, see [Example](https://example.com/apps).\n\n| App | Price |\n|---|---|\n| Alpha | 4 |\n| Beta | 6 |\n\n- One <script>alert(1)</script>";
/** A real answer of the service and made-up search results, for the pictures in the store */
const REAL = JSON.parse(readFileSync(new URL("pictures.json", import.meta.url), "utf8"));
const calls = [];
let looks = 0;
let real = false;

function service(method, path, body, key) {
	calls.push({ method, path, body });
	if (key !== "Bearer test-key") return [401, { error: "This API key is not valid." }];
	if (path === "/me") return [200, { success: true }];
	if (path === "/tools/web_search" && real) return [200, { data: { results: REAL.pages } }];
	if (path === "/tools/web_search") return [200, { data: { results: [{ title: "Desk lamps", url: "https://example.com/lamps", description: "Text about lamps" }, { title: "bad", url: "javascript:alert(1)" }] } }];
	if (path === "/tools/web_read_url") return [200, { data: { content: "# A page\n\nText of the page." } }];
	if (path === "/agent") { looks = 0; return [202, { jobId: "job-1" }]; }
	if (path === "/agent/job-1") return [200, looks++ ? { status: "completed", result: real ? REAL.answer : ANSWER } : { status: "running" }];
	return [404, { error: "Not found." }];
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1240, height: 708 } });
await context.route("https://automatio.ai/api/v1/**", async (route) => {
	const request = route.request();
	const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
	if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
	const [status, answer] = service(request.method(), new URL(request.url()).pathname.replace("/api/v1", ""), request.postDataJSON(), request.headers().authorization);
	await route.fulfill({ status, headers, body: JSON.stringify(answer) });
});

async function until(what, check, seconds = 60) {
	const end = Date.now() + seconds * 1000;
	for (;;) {
		const value = await check().catch(() => undefined);
		if (value) return value;
		if (Date.now() > end) throw new Error(`waited ${seconds} seconds for ${what}`);
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
}

/** Text of the open file, read through the official API from inside the plugin */
const readFile = (panel, ext) => panel.evaluate((ext) => new Promise((resolve) => {
	const readers = {
		docx: function () { return Api.GetDocument().GetRange().GetText(); },
		xlsx: function () { return JSON.stringify(Api.GetActiveSheet().GetUsedRange().GetValue()); },
		pptx: function () { return Api.GetPresentation().GetCurrentSlide().GetAllDrawings().map((shape) => (shape.GetDocContent ? shape.GetDocContent().GetAllParagraphs?.().map((p) => p.GetText()).join("\n") : "") ?? "").join("\n"); },
	};
	window.Asc.plugin.callCommand(readers[ext], false, false, (text) => resolve(text ?? ""));
}), ext);

async function work(ext, theme) {
	const page = await context.newPage();
	if (theme) await page.addInitScript((id) => localStorage.setItem("ui-theme-id", id), theme);
	page.on("pageerror", (error) => console.log("page error:", error.message));
	await page.goto(`${SERVER}/example/editor?fileExt=${ext}`);
	const editor = await until("the editor", async () => page.frames().find((frame) => frame.url().includes("/web-apps/")), 120).catch(async (error) => {
		await page.screenshot({ path: `${OUT}${ext}-0-failed.png` });
		throw error;
	});
	await editor.locator("#loading-mask, .loadmask").first().waitFor({ state: "hidden", timeout: 120_000 }).catch(() => {});
	await page.waitForTimeout(4000);
	await page.screenshot({ path: `${OUT}${ext}-1-start.png` });
	await editor.getByText("Plugins", { exact: true }).first().click();
	await page.waitForTimeout(1000);
	await page.screenshot({ path: `${OUT}${ext}-2-tab.png` });
	await editor.getByText("Automatio", { exact: true }).first().click();
	const panel = await until("the panel", async () => page.frames().find((frame) => /automatio\/index\.html/.test(frame.url())));
	return { page, editor, panel };
}

for (const ext of ["docx", "xlsx", "pptx"]) {
	calls.length = 0;
	const { page, panel } = await work(ext);
	if (ext === "docx") {
		await panel.locator("[data-part=key]").fill("wrong-key");
		await panel.locator("[data-part=setup] [type=submit]").click();
		await panel.getByText("This API key is not valid.").waitFor();
		await page.screenshot({ path: `${OUT}${ext}-3-key.png` });
		await panel.locator("[data-part=key]").fill("test-key");
		await panel.locator("[data-part=setup] [type=submit]").click();
	}
	await panel.locator("[data-part=desk]").waitFor();
	assert.equal(await panel.locator("[data-part=marked]").isVisible(), false, "no selection yet");

	// A document whose text style has another font than the default of the file
	if (ext === "docx") await panel.evaluate(() => new Promise((resolve) => window.Asc.plugin.callCommand(function () {
		var style = Api.GetDocument().GetStyle("Normal").GetTextPr();
		style.SetFontFamily("Times New Roman");
		style.SetFontSize(28);
	}, false, true, resolve)));
	await panel.locator("[data-part=words]").fill("Compare two note apps");
	await panel.locator("[data-part=words]").press("Enter");
	await panel.getByText("Go on writing").waitFor();
	await panel.locator("[data-part=answer] h2").waitFor({ timeout: 30_000 });
	assert.equal(await panel.locator("[data-part=answer] script").count(), 0);
	await panel.locator("[data-part=insert]").click();
	await page.waitForTimeout(2000);
	await page.screenshot({ path: `${OUT}${ext}-4-ask.png` });
	const text = await readFile(panel, ext);
	console.log(ext, "holds:", text);
	for (const part of ["Two note apps", "One <script>", ...(ext === "pptx" ? [] : ["Alpha", "Beta"])]) assert.ok(text.replaceAll("\\", "").includes(part), `${part} is in the ${ext}`);

	await panel.locator("[data-part=order]").selectOption("search");
	await panel.locator("[data-part=words]").fill("desk lamps");
	await panel.locator("[data-part=go]").click();
	await panel.getByRole("link", { name: "Desk lamps" }).waitFor();
	assert.equal(await panel.locator("[data-part=answer] article").count(), 1, "a javascript address is not shown");
	await panel.getByRole("button", { name: "Insert link" }).click();
	await page.waitForTimeout(1500);
	assert.ok((await readFile(panel, ext)).includes("Desk lamps"));
	await page.screenshot({ path: `${OUT}${ext}-5-search.png` });

	await panel.locator("[data-part=order]").selectOption("read");
	await panel.locator("[data-part=words]").fill("example.com");
	await panel.locator("[data-part=go]").click();
	await panel.getByText("Text of the page.").waitFor();
	assert.deepEqual(calls.at(-1).body, { url: "https://example.com" });

	if (ext === "docx") {
		await page.mouse.click(760, 400);
		await page.keyboard.press("Control+a");
		await panel.locator("[data-part=order]").selectOption("agent");
		await panel.locator("[data-part=marked]").waitFor();
		await panel.locator("[data-part=words]").fill("Shorten this");
		await panel.locator("[data-part=attach]").check();
		await panel.locator("[data-part=go]").click();
		await panel.locator("[data-part=answer] h2").waitFor({ timeout: 30_000 });
		const goal = calls.filter((call) => call.path === "/agent").at(-1).body.goal;
		assert.ok(goal.startsWith("Shorten this\n\nThis text is marked in my document:") && goal.includes("Alpha"), goal);

		await page.mouse.click(760, 400);
		await page.waitForTimeout(1000);
		await panel.locator("[data-part=words]").fill("Without it");
		await panel.locator("[data-part=go]").click();
		await until("the question", async () => calls.filter((call) => call.path === "/agent").at(-1).body.goal.startsWith("Without it"));
		const second = calls.filter((call) => call.path === "/agent").at(-1).body.goal;
		assert.ok(!second.includes("marked in my document"), "a cleared selection is not sent");
		assert.equal(await panel.locator("[data-part=marked]").isVisible(), false);

		await panel.locator("[data-part=answer] h2").waitFor({ timeout: 30_000 });
		await panel.locator("[data-part=words]").fill("A long one");
		await panel.locator("[data-part=go]").click();
		await panel.getByText("Go on writing").waitFor();
		await panel.locator("[data-part=stop]").click();
		await panel.getByText("The agent finishes its task.").waitFor();
		assert.equal(await panel.locator("[data-part=go]").isEnabled(), true);
		await page.waitForTimeout(4000);
		assert.equal(await panel.locator("[data-part=answer] h2").count(), 0, "a stopped order shows nothing later");
	}
	if (ext === "docx") {
		const fonts = await panel.evaluate(() => new Promise((resolve) => window.Asc.plugin.callCommand(function () {
			var file = Api.GetDocument();
			var text = file.GetElement(1).GetElement(0).GetTextPr();
			return [file.GetElement(1).GetText(), text.GetFontFamily(), text.GetFontSize()];
		}, false, false, resolve)));
		console.log("fonts:", JSON.stringify(fonts));
		assert.deepEqual(fonts.slice(1), ["Times New Roman", 28], "the insert has the font of the paragraph style");
	}
	console.log(ext, "ok");
	await page.close();
}

real = true;
for (const [name, ext, theme] of [["screen_1", "docx", ""], ["screen_2", "xlsx", ""], ["dark", "docx", "theme-dark"]]) {
	const { page, panel } = await work(ext, theme);
	await panel.locator("[data-part=words]").fill(REAL.question);
	await panel.locator("[data-part=go]").click();
	await panel.locator("[data-part=answer] table").waitFor({ timeout: 30_000 });
	await panel.locator("[data-part=insert]").click();
	await page.waitForTimeout(2500);
	if (name === "screen_2") {
		await panel.locator("[data-part=order]").selectOption("search");
		await panel.locator("[data-part=words]").fill(REAL.query);
		await panel.locator("[data-part=go]").click();
		await panel.locator("[data-part=answer] article").first().waitFor();
	}
	await page.waitForTimeout(1000);
	await page.screenshot({ path: `${OUT}${name}.png` });
	await page.close();
}
await browser.close();
