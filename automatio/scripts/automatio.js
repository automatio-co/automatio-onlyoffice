(function () {
	"use strict";

	var SERVICE = "https://automatio.ai/api/v1";
	var LOOK_AGAIN_MS = 3000;
	var KEY = "automatio-api-key";
	var TASK = "automatio-task";
	var KINDS = {
		ask: { label: "Question or task", button: "Ask", empty: "Type a question first." },
		search: { label: "Search the web for", button: "Search", empty: "Type what to search for." },
		read: { label: "Address of the page", button: "Read", empty: "Type the address of a page." }
	};

	var selected = "";
	var kind = "ask";
	/** Grows with every start and stop, so an answer that comes too late is dropped */
	var turn = 0;

	/** @param {string} id @returns {any} */
	function el(id) { return document.getElementById(id); }

	/** @param {string} name */
	function load(name) {
		try { return localStorage.getItem(name) || ""; } catch (e) { return ""; }
	}

	/** @param {string} name @param {string} value */
	function save(name, value) {
		try {
			if (value) localStorage.setItem(name, value); else localStorage.removeItem(name);
		} catch (e) { /* the browser keeps nothing: the key is asked for again */ }
	}

	/** @param {string} method @param {string} route @param {object} [body] @param {string} [key] */
	function call(method, route, body, key) {
		return fetch(SERVICE + route, {
			method: method,
			redirect: "error",
			headers: Object.assign({ Authorization: "Bearer " + (key || memory.key) }, body ? { "Content-Type": "application/json" } : {}),
			body: body ? JSON.stringify(body) : undefined
		}).catch(function () {
			throw new Error("Could not reach automatio.ai.");
		}).then(function (response) {
			return response.json().catch(function () { return {}; }).then(function (answer) {
				if (response.ok) return answer;
				var help = answer.remedy && answer.remedy.action;
				throw new Error((answer.error || "The service answered " + response.status + ".") + (help ? " " + help : ""));
			});
		});
	}

	var memory = { key: load(KEY) };

	/** @param {boolean} show */
	function showKeyPage(show) {
		el("key-page").hidden = !show;
		el("work-page").hidden = show;
		el("key-back").hidden = !memory.key;
		el("key").value = "";
		el("key-problem").textContent = "";
		(show ? el("key") : el("text")).focus();
	}

	/** @param {Event} event */
	function saveKey(event) {
		event.preventDefault();
		var key = el("key").value.trim();
		el("key-problem").textContent = "";
		if (!key) {
			el("key-problem").textContent = "Paste your key first.";
			return;
		}
		call("GET", "/me", undefined, key).then(function () {
			memory.key = key;
			save(KEY, key);
			showKeyPage(false);
		}).catch(function (error) {
			el("key-problem").textContent = error.message;
		});
	}

	function showSelection() {
		var text = selected.replace(/\s+/g, " ").trim();
		el("selection-row").hidden = !text || kind !== "ask";
		el("selection").textContent = "Send the selected text too: " + text.slice(0, 80);
		el("selection-row").title = text.slice(0, 500);
	}

	/** Reads the selection again: the editor does not tell the plugin when a selection is cleared */
	function selectionNow() {
		return new Promise(function (/** @type {(value?: any) => void} */ done) {
			window.Asc.plugin.executeMethod("GetSelectedText", [], function (/** @type {any} */ text) {
				selected = typeof text === "string" ? text : "";
				showSelection();
				done();
			});
		});
	}

	/** @param {string} next */
	function showKind(next) {
		kind = next;
		el("text-label").textContent = KINDS[kind].label;
		el("run").textContent = KINDS[kind].button;
		showSelection();
	}

	/** @param {string} state */
	function busy(state) {
		el("run").disabled = Boolean(state);
		el("stop").hidden = !state;
		el("state").textContent = state;
	}

	/** @param {Node} nodes @param {string} [note] */
	function showResult(nodes, note) {
		busy("");
		var box = el("result");
		box.textContent = "";
		box.appendChild(nodes);
		el("state").textContent = note || "";
		el("result-page").hidden = false;
	}

	/** @param {Array<{title: string, url: string, description?: string}>} pages */
	function foundPages(pages) {
		var list = document.createDocumentFragment();
		pages.forEach(function (page) {
			if (!/^https?:\/\//i.test(page.url)) return;
			var item = document.createElement("div");
			item.className = "found";
			var link = document.createElement("a");
			link.href = page.url;
			link.target = "_blank";
			link.rel = "noopener";
			link.textContent = page.title || page.url;
			var text = document.createElement("p");
			text.textContent = page.description || "";
			var button = document.createElement("button");
			button.type = "button";
			button.className = "btn-text-default";
			button.textContent = "Insert link";
			button.onclick = function () {
				var only = /** @type {HTMLElement} */ (link.cloneNode(true));
				insert(only);
			};
			item.append(link, text, button);
			list.appendChild(item);
		});
		return list;
	}

	/** @param {any} task */
	function showTask(task) {
		save(TASK, "");
		if (task.status === "awaiting_input") throw new Error("The agent has a question for you. Answer it in your chats at automatio.ai.");
		if (task.status !== "completed") throw new Error(task.error || "The task " + task.status + ".");
		if (task.resultWithheld) throw new Error("The answer uses private data. Read it in your chats at automatio.ai.");
		showResult(window.markdownToNodes(task.result || ""), task.stoppedEarly ? "The agent stopped before it was finished." : "An AI agent can be wrong. Check what matters.");
	}

	/** Looks at a task until it ends. @param {string} id @param {number} mine */
	function follow(id, mine) {
		busy("The agent is working. You can go on writing.");
		return call("GET", "/agent/" + encodeURIComponent(id)).then(function (task) {
			if (mine !== turn) return;
			if (task.status !== "running") return showTask(task);
			setTimeout(function () {
				if (mine === turn) follow(id, mine).catch(function (error) { showProblem(error, mine); });
			}, LOOK_AGAIN_MS);
		});
	}

	/** @param {Error} error @param {number} mine */
	function showProblem(error, mine) {
		if (mine !== turn) return;
		busy("");
		el("problem").textContent = error.message;
	}

	/** @param {string} text @param {number} mine */
	function start(text, mine) {
		if (kind === "search") {
			busy("Searching");
			return call("POST", "/tools/web_search", { query: text }).then(function (answer) {
				if (mine !== turn) return;
				var pages = answer.data.results;
				showResult(foundPages(pages), pages.length ? "" : "Nothing found.");
				el("insert").hidden = true;
			});
		}
		el("insert").hidden = false;
		if (kind === "read") {
			busy("Reading the page");
			return call("POST", "/tools/web_read_url", { url: /:\/\//.test(text) ? text : "https://" + text }).then(function (answer) {
				if (mine === turn) showResult(window.markdownToNodes(answer.data.content));
			});
		}
		busy("Starting");
		return selectionNow().then(function () {
			if (mine !== turn) return;
			if (selected.trim() && el("with-selection").checked) text += "\n\nThe text selected in the document:\n\n" + selected;
			return call("POST", "/agent", { goal: text, idempotencyKey: "onlyoffice-" + Date.now() + "-" + Math.random().toString(36).slice(2) }).then(function (answer) {
				save(TASK, answer.jobId);
				if (mine === turn) return follow(answer.jobId, mine);
			});
		});
	}

	function run() {
		var text = el("text").value.trim();
		el("problem").textContent = "";
		if (!text) {
			el("problem").textContent = KINDS[kind].empty;
			return;
		}
		el("result-page").hidden = true;
		var mine = ++turn;
		start(text, mine).catch(function (error) { showProblem(error, mine); });
	}

	function stop() {
		turn++;
		busy("");
		var id = load(TASK);
		save(TASK, "");
		if (id) el("state").textContent = "The agent goes on. You find its answer in your chats at automatio.ai.";
	}

	/** Name and size of the font at the cursor, so that an insert looks like the text around it. @param {(font: {name?: string, size?: number}) => void} done */
	function currentFont(done) {
		window.Asc.scope = { editor: window.Asc.plugin.info.editorType };
		window.Asc.plugin.callCommand(function () {
			try {
				if (Asc.scope.editor === "cell") {
					var font = Api.GetActiveSheet().GetActiveCell().GetCharacters(1, 1).GetFont();
					return { name: font.GetName(), size: font.GetSize() };
				}
				var file = Api.GetDocument();
				// Before 9.0 there is no range when nothing is selected: then the usual text style of the file counts
				var range = file.GetRangeBySelect();
				var here = (range || file.GetDefaultStyle("paragraph")).GetTextPr();
				var usual = file.GetDefaultTextPr();
				return {
					name: here.GetFontFamily() || usual.GetFontFamily(),
					size: (here.GetFontSize() || usual.GetFontSize()) / 2
				};
			} catch (e) {
				return {};
			}
		}, false, false, function (/** @type {any} */ font) { done(font || {}); });
	}

	/** The text of a node with a line for each block. @param {Node} node */
	function plainText(node) {
		var lines = [];
		node.childNodes.forEach(function (/** @type {any} */ child) {
			if (/^(UL|OL)$/.test(child.tagName)) {
				child.childNodes.forEach(function (/** @type {any} */ item, /** @type {number} */ at) {
					lines.push((child.tagName === "UL" ? "\u2022 " : at + 1 + ". ") + item.textContent);
				});
			} else if (child.textContent.trim()) {
				lines.push(child.textContent);
			}
		});
		return lines.join("\n");
	}

	/** Puts a copy of what the panel shows into the document. @param {HTMLElement} node */
	function insert(node) {
		var copy = /** @type {HTMLElement} */ (node.cloneNode(true));
		copy.removeAttribute("id");
		copy.querySelectorAll("td, th").forEach(function (cell) {
			cell.setAttribute("style", "border: 1px solid #808080; padding: 2px 5px; text-align: left");
		});
		if (window.Asc.plugin.info.editorType === "slide" && copy.tagName !== "A") {
			// A slide makes one box of every block and puts them on top of each other. So the text goes in as one box.
			var tables = Array.from(copy.querySelectorAll("table"));
			tables.forEach(function (table) { table.remove(); });
			var text = plainText(copy);
			if (text) window.Asc.plugin.executeMethod("PasteText", [text]);
			tables.forEach(function (table) { window.Asc.plugin.executeMethod("PasteHtml", [table.outerHTML]); });
			return;
		}
		currentFont(function (font) {
			var box = document.createElement(copy.tagName === "A" ? "span" : "div");
			if (font.name) box.style.fontFamily = font.name;
			if (font.size) box.style.fontSize = font.size + "pt";
			box.appendChild(copy);
			window.Asc.plugin.executeMethod("PasteHtml", [box.outerHTML]);
		});
	}

	function connect() {
		el("key-page").onsubmit = saveKey;
		el("key-back").onclick = function () { showKeyPage(false); };
		el("change-key").onclick = function () { showKeyPage(true); };
		el("run").onclick = run;
		el("stop").onclick = stop;
		el("insert").onclick = function () { insert(el("result")); };
		el("kinds").onchange = function (/** @type {any} */ event) { showKind(event.target.value); };
		el("text").onkeydown = function (/** @type {KeyboardEvent} */ event) {
			if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
				event.preventDefault();
				if (!el("run").disabled) run();
			}
		};
		showKind("ask");
		showKeyPage(!memory.key);
		var id = load(TASK);
		if (memory.key && id) {
			var mine = ++turn;
			follow(id, mine).catch(function (error) {
				save(TASK, "");
				showProblem(error, mine);
			});
		}
	}

	var connected = false;

	/** Runs at the start and again after every new selection. @param {string} text */
	window.Asc.plugin.init = function (text) {
		selected = text || "";
		if (!connected) {
			connected = true;
			connect();
		}
		showSelection();
	};

	window.Asc.plugin.button = function () {
		this.executeCommand("close", "");
	};
})();
