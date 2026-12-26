// The "Word" view: the post shown as it reads, edited in place.
//
// Markdown stays the real document. Each block on screen remembers the markdown
// it came from, and a block you have not touched is written back exactly as it
// was, so switching views never rewrites a post.
/* global marked, TurndownService, turndownPluginGfm, katex */
window.Word = (() => {
  let root = null, slug = "", changed = () => {};
  const original = new WeakMap(); // element -> { md, html } as first rendered

  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const tex = (source, display) => katex.renderToString(source, { displayMode: display, throwOnError: false });
  const shown = (src) => (src.startsWith("./images/") || src.startsWith("images/") ? `/studio/img/${slug}/${src.split("/").pop()}` : src);

  /* ------------------------------------------------- markdown -> screen */

  const mathSpan = (source) => `<span class="math" contenteditable="false" data-tex="${esc(source)}">${tex(source, false)}</span>`;
  const md = new marked.Marked({ gfm: true });
  md.use({
    extensions: [
      {
        name: "inlineMath", level: "inline",
        start: (src) => src.indexOf("$"),
        tokenizer(src) {
          const m = /^\$(?![\s$])((?:\\.|[^\\$\n])+?)(?<!\s)\$(?!\d)/.exec(src);
          return m && { type: "inlineMath", raw: m[0], tex: m[1] };
        },
        renderer: (t) => mathSpan(t.tex),
      },
      {
        name: "mathBlock", level: "block",
        start: (src) => src.indexOf("$$"),
        tokenizer(src) {
          const m = /^\$\$([\s\S]+?)\$\$[ \t]*(?=\n|$)/.exec(src);
          return m && { type: "mathBlock", raw: m[0], tex: m[1].trim() };
        },
        renderer: (t) => tex(t.tex, true),
      },
      {
        name: "pageBreak", level: "block",
        tokenizer(src) {
          const m = /^(?:<!-- ?pagebreak ?-->|\+\+\+)[ \t]*(?=\n|$)/.exec(src);
          return m && { type: "pageBreak", raw: m[0] };
        },
        renderer: () => "",
      },
    ],
    renderer: {
      image({ href, text, title }) {
        return `<img src="${esc(shown(href))}" data-src="${esc(href)}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ""}>`;
      },
    },
  });

  /** Raw HTML from the post, without anything that could run. */
  function safe(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    t.content.querySelectorAll("script, iframe, object, embed, style, link, meta, form").forEach((n) => n.remove());
    t.content.querySelectorAll("*").forEach((n) => {
      for (const a of [...n.attributes])
        if (a.name.startsWith("on") || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name);
      if (n.tagName === "IMG") {
        n.dataset.src = n.getAttribute("src") ?? "";
        n.setAttribute("src", shown(n.dataset.src));
      }
    });
    return t.innerHTML;
  }

  /* ------------------------------------------------- screen -> markdown */

  const service = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*", hr: "---" });
  service.use(turndownPluginGfm.gfm);
  // only escape what would change meaning; the default also mangles names like d_model
  service.escape = (s) =>
    s
      .replace(/\\(?=[!-\/:-@[-`{-~])/g, "\\\\")
      .replace(/[*`]/g, "\\$&")
      .replace(/(^|[\s(])_(?=\S)/g, "$1\\_")
      .replace(/<(?=[A-Za-z!\/])/g, "\\<")
      .replace(/\[(?=[^\]]*\]\()/g, "\\[")
      .replace(/^(\s*)([#>]|[-+](?=\s)|\+\+\+)/, "$1\\$2")
      .replace(/^(\s*\d+)\.(?=\s)/, "$1\\.");
  service.addRule("math", {
    filter: (n) => n.nodeName === "SPAN" && n.classList.contains("math"),
    replacement: (_, n) => `$${n.getAttribute("data-tex")}$`,
  });
  service.addRule("image", {
    filter: "img",
    replacement: (_, n) => {
      const title = n.getAttribute("title");
      return `![${n.getAttribute("alt") ?? ""}](${n.getAttribute("data-src") ?? n.getAttribute("src")}${title ? ` "${title}"` : ""})`;
    },
  });
  service.addRule("item", {
    filter: "li",
    replacement: (content, node) => {
      const list = node.parentNode;
      const marker = list.nodeName === "OL" ? `${(Number(list.getAttribute("start")) || 1) + [...list.children].indexOf(node)}. ` : "- ";
      const body = content.replace(/^\n+|\n+$/g, "").replace(/\n/g, "\n" + " ".repeat(marker.length));
      return marker + body + (node.nextSibling ? "\n" : "");
    },
  });
  service.addRule("callout", {
    filter: (n) => n.nodeName === "BLOCKQUOTE" && n.hasAttribute("data-callout"),
    replacement: (content, n) => `\n\n> [!${n.getAttribute("data-callout")}]\n${content.replace(/^\n+|\n+$/g, "").replace(/^/gm, "> ")}\n\n`,
  });

  function markdownOf(node) {
    const box = document.createElement("div");
    box.append(node.cloneNode(true));
    return service.turndown(box).trim();
  }

  function toMarkdown() {
    const out = [];
    for (const node of root.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.textContent.trim()) out.push(service.escape(node.textContent.trim()));
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.dataset.md !== undefined) { out.push(node.dataset.md); continue; }
      const was = original.get(node);
      out.push(was && was.html === node.innerHTML ? was.md : markdownOf(node));
    }
    return out.filter(Boolean).join("\n\n") + "\n";
  }

  /* ----------------------------------------------------------- islands */
  // Blocks that are not plain writing: each keeps its markdown in data-md.

  const h = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  function island(kind, label, mdText) {
    const box = h("div", { className: `island ${kind}`, contentEditable: "false" });
    box.dataset.md = mdText;
    const head = h("div", { className: "head" }, h("span", { textContent: label }),
      h("button", { type: "button", textContent: "✕", title: "Remove this block", onclick: () => { box.remove(); tidy(); changed(); } }));
    box.append(head);
    return box;
  }
  const grow = (area) => (area.rows = Math.min(30, area.value.split("\n").length + 0));
  function area(value, onInput, label) {
    const a = h("textarea", { value, spellcheck: false });
    a.setAttribute("aria-label", label);
    grow(a);
    a.addEventListener("input", () => { grow(a); onInput(a.value); changed(); });
    a.addEventListener("keydown", (e) => {
      if (e.key !== "Tab" || e.shiftKey) return;
      e.preventDefault();
      document.execCommand("insertText", false, "    ");
    });
    return a;
  }

  function codeIsland(lang, code, mdText) {
    const fenced = (l, c) => {
      let fence = "```";
      while (c.includes(fence)) fence += "`";
      return `${fence}${l}\n${c}\n${fence}`;
    };
    const box = island("code", "Code", mdText ?? fenced(lang, code));
    const name = h("input", { value: lang, placeholder: "language", size: 10 });
    name.setAttribute("aria-label", "Language");
    const body = area(code, () => (box.dataset.md = fenced(name.value.trim(), body.value)), "Code");
    name.addEventListener("input", () => { box.dataset.md = fenced(name.value.trim(), body.value); changed(); });
    box.querySelector(".head span").after(name);
    box.append(body);
    return box;
  }

  function mathIsland(source, mdText) {
    const box = island("formula", "Formula", mdText ?? `$$\n${source}\n$$`);
    const view = h("div", { className: "view", title: "Click to edit the LaTeX" });
    view.innerHTML = tex(source, true);
    const body = area(source, (v) => { box.dataset.md = `$$\n${v}\n$$`; view.innerHTML = tex(v, true); }, "LaTeX");
    body.hidden = true;
    view.onclick = () => { body.hidden = !body.hidden; if (!body.hidden) { grow(body); body.focus(); } };
    box.append(view, body);
    return box;
  }

  function imageIsland(alt, src, mdText) {
    const box = island("picture", "Image", mdText ?? `![${alt}](${src})`);
    const title = /\s"[^"]*"\)$/.exec(mdText ?? "")?.[0].slice(0, -1) ?? ""; // the button label
    const img = h("img", { src: shown(src), alt });
    const caption = h("input", { value: alt, placeholder: "Describe the picture (for screen readers)" });
    caption.setAttribute("aria-label", "Image description");
    caption.addEventListener("input", () => {
      img.alt = caption.value;
      box.dataset.md = `![${caption.value.replace(/[[\]]/g, "")}](${src}${title})`;
      changed();
    });
    box.append(img, caption);
    return box;
  }

  /** Anything the Word view cannot edit without losing something: shown, with its source. */
  function sourceIsland(raw) {
    const box = island("source", "Block", raw);
    const view = h("div", { className: "view" });
    const render = (text) => {
      view.innerHTML = safe(md.parse(text));
      if (!view.textContent.trim() && !view.querySelector("img, table, hr")) view.textContent = text;
    };
    render(raw);
    const body = area(raw, (v) => { box.dataset.md = v.trim(); render(v); }, "Markdown of this block");
    body.hidden = true;
    const edit = h("button", { type: "button", textContent: "Edit source", onclick: () => { body.hidden = !body.hidden; if (!body.hidden) { grow(body); body.focus(); } } });
    box.querySelector(".head span").after(edit);
    box.append(view, body);
    return box;
  }

  function pageIsland(mdText = "<!-- pagebreak -->") {
    return island("page", "— page break —", mdText);
  }

  /* ------------------------------------------------------------ render */

  const same = (a, b) => {
    const tidyHtml = (s) => md.parse(s).replace(/\s+/g, " ").replace(/> </g, "><").trim();
    return tidyHtml(a) === tidyHtml(b);
  };

  /** A paragraph, heading, list, quote or table as editable text, or null if that would lose something. */
  function rich(raw) {
    const callout = /^> ?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n/i.exec(raw);
    const source = callout ? raw.slice(callout[0].length).replace(/^> ?/gm, "") : raw;
    const t = document.createElement("template");
    t.innerHTML = md.parse(source).trim();
    let node = t.content.firstElementChild;
    if (callout) {
      node = h("blockquote");
      node.dataset.callout = callout[1].toUpperCase();
      node.append(t.content);
    } else if (t.content.childElementCount !== 1) return null;
    const back = markdownOf(node);
    if (!same(back, raw)) return null;
    original.set(node, { md: raw, html: node.innerHTML });
    return node;
  }

  function block(token) {
    const raw = token.raw.replace(/\n+$/, "");
    if (token.type === "code") return /^(`{3,}|~{3,})/.test(raw) ? codeIsland(token.lang ?? "", token.text, raw) : sourceIsland(raw);
    if (token.type === "mathBlock") return mathIsland(token.tex, raw);
    if (token.type === "pageBreak") return pageIsland(raw);
    const image = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.exec(raw);
    if (image) return imageIsland(image[1], image[2], raw);
    if (["paragraph", "heading", "list", "blockquote", "table", "hr"].includes(token.type)) return rich(raw) ?? sourceIsland(raw);
    return sourceIsland(raw);
  }

  const emptyLine = () => h("p", {}, h("br"));
  /** Keep a line to type on around the blocks that cannot take a cursor. */
  function tidy() {
    const isIsland = (n) => n?.nodeType === 1 && n.classList.contains("island");
    for (const node of [...root.children]) if (isIsland(node) && (!node.previousElementSibling || isIsland(node.previousElementSibling))) node.before(emptyLine());
    if (!root.lastElementChild || isIsland(root.lastElementChild)) root.append(emptyLine());
  }

  function render(markdown) {
    root.replaceChildren(...md.lexer(markdown.replace(/\r\n/g, "\n")).filter((t) => t.type !== "space").map(block));
    tidy();
  }

  /* ----------------------------------------------------------- editing */

  let range = null; // where the cursor last was, for when a button or dialog takes focus
  function restore() {
    root.focus();
    const sel = getSelection();
    if (range && root.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
  }
  /** The top-level block the cursor is in. */
  function current() {
    let node = range && root.contains(range.startContainer) ? range.startContainer : null;
    if (node === root) return root.childNodes[Math.min(range.startOffset, root.childNodes.length - 1)] ?? null;
    while (node && node.parentNode !== root) node = node.parentNode;
    return node;
  }
  function caret(node, atEnd = false) {
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    root.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    range = r;
  }
  const isBlank = (n) => n?.nodeName === "P" && !n.textContent.trim() && !n.querySelector("img, .math");

  /** Put a new block after the one the cursor is in. */
  function place(node) {
    const at = current();
    if (at && isBlank(at)) at.after(node);
    else if (at) at.after(node);
    else root.append(node);
    if (at && isBlank(at) && at.previousElementSibling && !at.previousElementSibling.classList.contains("island")) at.remove();
    let next = node.nextElementSibling;
    if (!next || next.classList.contains("island")) node.after((next = emptyLine()));
    tidy();
    caret(next);
    changed();
    return node;
  }

  const exec = (command, value) => { restore(); document.execCommand(command, false, value); changed(); };
  const selectedText = () => (range && !range.collapsed ? range.toString() : "");

  const actions = {
    bold: () => exec("bold"),
    italic: () => exec("italic"),
    heading: () => exec("formatBlock", current()?.nodeName === "H2" ? "h3" : current()?.nodeName === "H3" ? "p" : "h2"),
    list: () => exec("insertUnorderedList"),
    quote: () => exec("formatBlock", current()?.nodeName === "BLOCKQUOTE" ? "p" : "blockquote"),
    link() {
      const words = selectedText();
      const address = prompt("Link address:", "https://")?.trim();
      if (!address || address === "https://") return;
      if (words) exec("createLink", address);
      else exec("insertHTML", `<a href="${esc(address)}">${esc(address)}</a>`);
    },
    code(lang) {
      const words = selectedText();
      if (words) { restore(); document.execCommand("delete"); }
      const box = place(codeIsland(lang, words));
      box.querySelector("textarea").focus();
    },
    math() {
      const box = place(mathIsland(selectedText() || "E = mc^2"));
      box.querySelector(".view").click();
      box.querySelector("textarea").select();
    },
    "inline-math"() {
      const source = prompt("Formula (LaTeX):", selectedText() || "x_i")?.trim();
      if (source) exec("insertHTML", `${mathSpan(source)}&nbsp;`);
    },
    table() {
      const t = document.createElement("template");
      t.innerHTML = "<table><thead><tr><th>Column</th><th>Column</th></tr></thead><tbody><tr><td>value</td><td>value</td></tr></tbody></table>";
      place(t.content.firstElementChild);
    },
    note() {
      const node = h("blockquote", {}, h("p", { textContent: selectedText() || "Worth knowing." }));
      node.dataset.callout = "NOTE";
      place(node);
    },
    page: () => place(pageIsland()),
  };

  /** "## ", "- ", "> " and ``` typed at the start of a line, as in Markdown. */
  function shortcut(e) {
    const line = current();
    if (line?.nodeName !== "P") return;
    const text = line.textContent.replace(/ /g, " ");
    if (e.type === "keydown") {
      const fence = e.key === "Enter" && /^```(\w*)$/.exec(text);
      if (!fence) return;
      e.preventDefault();
      line.textContent = "";
      actions.code(fence[1]);
      return;
    }
    const kind = { "# ": "h1", "## ": "h2", "### ": "h3", "- ": "ul", "1. ": "ol", "> ": "blockquote" }[text];
    if (!kind) return;
    line.innerHTML = "<br>";
    caret(line);
    if (kind === "ul" || kind === "ol") document.execCommand(kind === "ul" ? "insertUnorderedList" : "insertOrderedList");
    else document.execCommand("formatBlock", false, kind);
  }

  function init(element, onChange) {
    root = element;
    changed = onChange;
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.addEventListener("selectionchange", () => {
      const sel = getSelection();
      if (sel.rangeCount && root.contains(sel.anchorNode) && !sel.anchorNode.parentElement?.closest(".island")) range = sel.getRangeAt(0).cloneRange();
    });
    // typing in an island's own boxes is handled there
    const own = (e) => e.target === root;
    root.addEventListener("input", (e) => { if (!own(e)) return; shortcut(e); changed(); });
    root.addEventListener("keydown", (e) => { if (own(e)) shortcut(e); });
    root.addEventListener("click", (e) => {
      if (e.target.closest("a")) e.preventDefault();
      const formula = e.target.closest("span.math");
      if (!formula || formula.closest(".island")) return;
      const source = prompt("Formula (LaTeX):", formula.dataset.tex)?.trim();
      if (!source) return;
      formula.dataset.tex = source;
      formula.innerHTML = tex(source, false);
      changed();
    });
  }

  return {
    init,
    render: (markdown, post) => { slug = post; range = null; render(markdown); },
    toMarkdown,
    actions,
    addImage: (name, alt = "") => place(imageIsland(alt, `./images/${name}`)),
    addCode: (lang, code) => place(codeIsland(lang, code)),
    link: (address) => exec("createLink", address),
  };
})();
