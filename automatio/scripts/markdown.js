/**
 * Turns the Markdown of an answer into document nodes. The text comes from the web, so it is only ever put into
 * text nodes: it can become a heading, a list, a table or a link to a web page, and never a script or an HTML tag.
 */
(function () {
	"use strict";

	/** @param {string} tag @param {string} [text] */
	function make(tag, text) {
		var node = document.createElement(tag);
		if (text) inline(text, node);
		return node;
	}

	/** Bold, italic, code and links inside a line. @param {string} text @param {Node} parent */
	function inline(text, parent) {
		var pattern = /!?\[([^\]]*)\]\((\S+?)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|`([^`]+)`|\*([^*\s][^*]*?)\*|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?])/;
		while (text) {
			var match = pattern.exec(text);
			if (!match) {
				parent.appendChild(document.createTextNode(text));
				return;
			}
			if (match.index) parent.appendChild(document.createTextNode(text.slice(0, match.index)));
			if (match[2] || match[6]) {
				var address = match[2] || match[6];
				if (/^https?:\/\//i.test(address)) {
					var link = document.createElement("a");
					link.href = address;
					link.target = "_blank";
					link.rel = "noopener";
					link.textContent = match[1] || address;
					parent.appendChild(link);
				} else {
					parent.appendChild(document.createTextNode(match[1] || address));
				}
			} else if (match[3]) {
				parent.appendChild(make("b", match[3]));
			} else if (match[4]) {
				var code = document.createElement("code");
				code.textContent = match[4];
				parent.appendChild(code);
			} else {
				parent.appendChild(make("i", match[5]));
			}
			text = text.slice(match.index + match[0].length);
		}
	}

	/** @param {string} line */
	function cells(line) {
		return line.trim().replace(/^\||\|$/g, "").split("|").map(function (cell) { return cell.trim(); });
	}

	/** @param {string} markdown @returns {DocumentFragment} */
	window.markdownToNodes = function (markdown) {
		var root = document.createDocumentFragment();
		var lines = markdown.replace(/\r/g, "").split("\n");
		var i = 0;
		while (i < lines.length) {
			var line = lines[i];
			var match;
			if (!line.trim() || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
				i++;
			} else if (/^\s*```/.test(line)) {
				var code = [];
				for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) code.push(lines[i]);
				i++;
				var block = document.createElement("pre");
				block.textContent = code.join("\n");
				root.appendChild(block);
			} else if ((match = /^(#{1,6})\s+(.*)$/.exec(line))) {
				root.appendChild(make("h" + Math.min(match[1].length, 4), match[2]));
				i++;
			} else if (line.indexOf("|") >= 0 && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] || "")) {
				var table = document.createElement("table");
				var head = table.insertRow();
				cells(line).forEach(function (text) { head.appendChild(make("th", text)); });
				for (i += 2; i < lines.length && lines[i].indexOf("|") >= 0; i++) {
					var row = table.insertRow();
					cells(lines[i]).forEach(function (text) { row.appendChild(make("td", text)); });
				}
				root.appendChild(table);
			} else if ((match = /^\s*(?:([-*+])|\d+[.)])\s+/.exec(line))) {
				var list = document.createElement(match[1] ? "ul" : "ol");
				while (i < lines.length && (match = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]))) {
					list.appendChild(make("li", match[1]));
					i++;
				}
				root.appendChild(list);
			} else {
				var paragraph = [];
				do {
					paragraph.push(lines[i].replace(/^\s*>\s?/, "").trim());
					i++;
				} while (i < lines.length && lines[i].trim() && !/^\s*(#{1,6}\s|[-*+]\s|\d+[.)]\s|```|\|)/.test(lines[i]));
				root.appendChild(make("p", paragraph.join(" ")));
			}
		}
		return root;
	};
})();
