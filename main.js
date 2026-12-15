// ==UserScript==
// @name         CourseLeaf
// @namespace    https://github.com/XiaozhuangXzsg/CourseLeaf
// @version      1.3.0
// @description  Download Chaoxing course files by chapter, bundle selections as ZIP and convert PDFs to PPTX locally.
// @author       XiaozhuangXzsg, NihilDigit
// @homepageURL  https://github.com/XiaozhuangXzsg/CourseLeaf
// @supportURL   https://github.com/XiaozhuangXzsg/CourseLeaf/issues
// @license      MIT
// @match        https://mooc1.chaoxing.com/mycourse/studentstudy*
// @grant        none
// @noframes
// @run-at       document-idle
// @downloadURL  none
// @updateURL    none
// ==/UserScript==
// Derived from https://greasyfork.org/scripts/574944
// Copyright (c) NihilDigit
// Copyright (c) 2026 XiaozhuangXzsg
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
(() => {
  "use strict";
  if (window !== top || document.querySelector("#cx-originals")) return;
  const query = new URLSearchParams(location.search);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const clean = (s) =>
    String(s || "")
      .replace(/\s+/g, " ")
      .trim();
  function chapters() {
    const map = new Map();
    for (const n of document.querySelectorAll('#coursetree [id^="cur"]')) {
      const id = n.id.match(/^cur(\d+)$/)?.[1];
      if (!id || map.has(id)) continue;
      const el =
        n.querySelector(
          ".posCatalog_name,.articlename,.chapterText,.chapterName,span[title]",
        ) || n;
      const num =
        clean(
          el.querySelector(".posCatalog_sbar,em,.chapterNumber")?.textContent,
        ) || clean(el.textContent).match(/^\d+(?:\.\d+)*(?=\s)/)?.[0];
      let title = clean(el.title || el.textContent);
      if (num && title.startsWith(num)) title = title.slice(num.length).trim();
      map.set(id, {
        id,
        title: clean([num, title].join(" ")) || "章节 " + id,
        files: new Map(),
        errors: [],
      });
    }
    return [...map.values()];
  }
  const extension = (name) =>
    String(name || "")
      .match(/\.[a-z][a-z0-9]{0,9}$/i)?.[0]
      .toLowerCase() || "";
  function hint(...args) {
    for (let value of args) {
      const type = String(value || "")
        .toLowerCase()
        .split(";")[0]
        .trim()
        .replace(/^(application\/|image\/|\.|x-)/, "");
      if (
        /^(pdf|jpeg|jpg|gif|bmp|png|webp|avif|heic|tiff?|svg|pptx?|docx?|xlsx?|mp[34]|mov|m4a|wav|avi|mkv|flv|zip|rar)$/.test(
          type,
        )
      )
        return "." + type;
    }
    return "";
  }
  function kind(f) {
    if (f.ext === ".pdf") return "PDF";
    if (/^\.(jpe?g|png|gif|webp|bmp|avif|svg|heic|tiff?)$/.test(f.ext))
      return "图片";
    if (
      /^\.(mp4|mov|mkv|mp3|avi|flv|wav|m4a)$/.test(f.ext) ||
      /video|audio/i.test(f.type)
    )
      return "音视频";
    if (!f.ext && /image|picture|photo/i.test(f.type)) return "图片";
    return f.ext ? "其他" : "待识别";
  }
  function selectDefault(f) {
    f.selected = !["音视频", "待识别"].includes(kind(f));
  }
  function add(ch, a, tab) {
    const p = a?.property || a;
    const id = p?.objectid || p?.objectId || a?.objectid || a?.objectId;
    if (!id || !/^[\w-]+$/.test(id)) return;
    const name = clean(
      p.name ||
        p.filename ||
        p.fileName ||
        a.name ||
        a.filename ||
        p.title ||
        "课件",
    );
    const type = [p.type, a.type, p.mimeType, a.module].join(" ");
    const ext =
      extension(name) ||
      hint(
        p.extension,
        p.ext,
        p.fileType,
        p.mimeType,
        ...[p.type, a.type].filter((t) =>
          /pdf|image|png|jpg|jpeg|gif|webp/i.test(t),
        ),
      );
    const old = ch.files.get(id);
    if (!old || (!old.ext && ext)) {
      const f = { id, name, ext, tab, type };
      selectDefault(f);
      ch.files.set(id, f);
    }
  }
  async function status(f) {
    return request(
      "/ananas/status/" + f.id + "?flag=normal&_dc=" + Date.now(),
      "json",
    );
  }
  function metadata(f, j) {
    const name = clean(
      j.filename ||
        j.fileName ||
        j.name ||
        j.originalName ||
        j.data?.filename ||
        j.data?.name,
    );
    if (name) f.name = name;
    if (f.ext) return;
    f.ext =
      extension(name) ||
      hint(
        j.data?.filetype,
        j.data?.ext,
        j.filetype,
        j.fileType,
        j.extension,
        j.ext,
        j.mimeType,
        j.mimetype,
        j.contentType,
        j.type,
      ) ||
      f.ext;
    f.type += " " + (j.type || "");
  }
  async function identify() {
    const pending = files().filter((f) => !f.ext && !f.checked);
    if (!pending.length) return;
    bar.max = pending.length;
    bar.value = 0;
    let done = 0,
      next = 0;
    const cache = new Map();
    async function worker() {
      while (next < pending.length && !job.signal.aborted) {
        const f = pending[next++];
        report("识别文件类型 " + done + " / " + pending.length);
        try {
          if (!cache.has(f.id)) cache.set(f.id, status(f));
          const j = await cache.get(f.id);
          metadata(f, j);
          if (!f.ext && kind(f) !== "音视频") {
            const url = source(j);
            const res = await fetch(url, {
              method: "HEAD",
              credentials: "omit",
              signal: AbortSignal.any([job.signal, AbortSignal.timeout(7000)]),
            });
            if (res.ok) f.ext = hint(res.headers.get("content-type"));
          }
        } catch {
          if (job.signal.aborted) return;
        }
        f.checked = true;
        selectDefault(f);
        bar.value = ++done;
        await sleep(120);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }
  function source(j) {
    const u = j.download || j.downPath || j.url;
    if (!u) throw Error("未取得原件地址");
    const url = new URL(u, location.href);
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:") throw Error("原件地址无效");
    return url;
  }
  async function detect(blob) {
    const b = new Uint8Array(await blob.slice(0, 1024).arrayBuffer());
    const s = String.fromCharCode(...b);
    if (s.includes("%PDF-")) return ".pdf";
    if (s.startsWith("\x89PNG\r\n\x1a\n")) return ".png";
    if (s.startsWith("\xff\xd8\xff")) return ".jpg";
    if (/^GIF8[79]a/.test(s)) return ".gif";
    if (/^RIFF....WEBP/s.test(s)) return ".webp";
    if (s.startsWith("BM")) return ".bmp";
    if (/^.{4}ftypavif/s.test(s)) return ".avif";
    if (/^\s*(?:<!doctype html|<html)/i.test(s))
      throw Error("服务器返回了网页");
    return hint(blob.type);
  }
  function deliver(blob, name) {
    job.signal.throwIfAborted();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  let libs;
  function libraries() {
    if (!libs) {
      /*BUNDLED_LIBS*/
    }
    return libs;
  }
  async function convert(blob, f) {
    const { loadPDF, Pptx } = libraries();
    const pdf = await loadPDF();
    const loading = pdf.getDocument({
      data: new Uint8Array(await blob.arrayBuffer()),
      isEvalSupported: false,
      useWasm: false,
      useSystemFonts: true,
      isOffscreenCanvasSupported: false,
    });
    const cancel = () => loading.destroy().catch(() => {});
    job.signal.addEventListener("abort", cancel, { once: true });
    try {
      const doc = await loading.promise;
      const deck = new Pptx();
      deck.title = f.output;
      deck.author = "CourseLeaf";
      let width, height;
      const canvas = document.createElement("canvas");
      for (let i = 1; i <= doc.numPages; i++) {
        job.signal.throwIfAborted();
        report(
          "转为 PPTX · 第 " + i + " / " + doc.numPages + " 页 · " + f.output,
        );
        const page = await doc.getPage(i);
        const view = page.getViewport({ scale: 1 });
        if (i === 1) {
          width = (12 * view.width) / Math.max(view.width, view.height);
          height = (12 * view.height) / Math.max(view.width, view.height);
          deck.defineLayout({ name: "PDF", width, height });
          deck.layout = "PDF";
        }
        const viewport = page.getViewport({
          scale: 1920 / Math.max(view.width, view.height),
        });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({
          canvasContext: canvas.getContext("2d"),
          viewport,
          background: "#fff",
        }).promise;
        const scale = Math.min(width / view.width, height / view.height);
        const w = view.width * scale,
          h = view.height * scale;
        deck.addSlide().addImage({
          data: canvas.toDataURL("image/jpeg", 0.93),
          x: (width - w) / 2,
          y: (height - h) / 2,
          w,
          h,
        });
        page.cleanup();
        canvas.width = canvas.height = 1;
        await sleep(0);
      }
      job.signal.throwIfAborted();
      report("正在生成 PPTX · " + f.output);
      return await deck.write({ outputType: "blob" });
    } finally {
      job.signal.removeEventListener("abort", cancel);
      await loading.destroy();
    }
  }
  async function originalFile(f) {
    const j = await status(f);
    metadata(f, j);
    const blob = await request(source(j), "blob", { credentials: "omit" });
    if (!blob.size) throw Error("空文件");
    const detected = await detect(blob);
    if (detected && !(detected === ".jpg" && f.ext === ".jpeg"))
      f.ext = detected;
    return { blob, detected };
  }
  async function downloadOne(f, ppt) {
    const { blob, detected } = await originalFile(f);
    rename();
    if (ppt) {
      if (detected !== ".pdf") throw Error("文件内容不是 PDF");
      deliver(await convert(blob, f), f.output.replace(/\.pdf$/i, ".pptx"));
    } else deliver(blob, f.output);
  }

  function parse(html) {
    const t = document.createElement("template");
    t.innerHTML = html;
    return t.content;
  }
  function collect(root, ch, tab) {
    let ok = false;
    for (const s of root.querySelectorAll("script")) {
      const code = s.textContent;
      for (const m of code.matchAll(
        /(?:\bmArg\s*=|["']?attachments["']?\s*[:=])\s*([\[{])/g,
      )) {
        let quoted = false,
          depth = 0;
        const start = m.index + m[0].length - 1;
        for (let i = start; i < code.length; i++) {
          const c = code[i];
          if (quoted && c === "\\") {
            i++;
            continue;
          }
          if (c === '"') quoted = !quoted;
          if (quoted) continue;
          if ("[{".includes(c)) depth++;
          if ("]}".includes(c) && !--depth) {
            try {
              const j = JSON.parse(code.slice(start, i + 1)),
                arr = Array.isArray(j) ? j : j.attachments;
              if (Array.isArray(arr)) {
                ok = true;
                arr.forEach((a) => add(ch, a, tab));
              }
            } catch {}
            break;
          }
        }
      }
    }
    for (const f of root.querySelectorAll("iframe")) {
      try {
        const a = JSON.parse(
          f.getAttribute("data") || f.dataset?.data || "null",
        );
        if (a) {
          add(ch, a, tab);
          ok = true;
        }
      } catch {}
      try {
        const arr = f.contentWindow?.attachments;
        if (Array.isArray(arr)) {
          ok = true;
          arr.forEach((a) => add(ch, a, tab));
        }
      } catch {}
    }
    return ok;
  }
  let job = null;
  async function request(url, format = "text", options = {}) {
    const signal = AbortSignal.any([
      job.signal,
      AbortSignal.timeout(format === "blob" ? 180000 : 18000),
    ]);
    const r = await fetch(url, { credentials: "include", ...options, signal });
    if (!r.ok) throw Error("HTTP " + r.status);
    if (/passport\.chaoxing|\/login/i.test(r.url.split("?")[0]))
      throw Error("请重新登录");
    if (
      format === "blob" &&
      /text\/html|application\/json/.test(r.headers.get("content-type"))
    )
      throw Error("未返回文件");
    return r[format]();
  }
  function cardURL() {
    const u = new URL(
      document.querySelector("iframe#iframe")?.src ||
        "/mooc-ans/knowledge/cards",
      location.href,
    );
    if (
      u.origin !== location.origin ||
      !u.pathname.endsWith("/knowledge/cards")
    )
      return null;
    return u;
  }
  async function scanChapter(ch, base) {
    const body = new URLSearchParams({
      courseId: query.get("courseId"),
      clazzid: query.get("clazzid"),
      chapterId: ch.id,
    });
    for (const k of ["cpi", "enc", "mooc2", "hidetype"])
      if (query.has(k)) body.set(k, query.get(k));
    const doc = parse(
      await request("/mycourse/studentstudyAjax", "text", {
        method: "POST",
        body,
        headers: { "X-Requested-With": "XMLHttpRequest" },
      }),
    );
    const tabs = [...doc.querySelectorAll('[id^="dct"]')].filter((el) =>
      /^dct\d+$/.test(el.id),
    );
    if (
      !tabs.length &&
      !doc.querySelector(
        '#iframe,.chapterTitle,[onclick*="changeDisplayContent"]',
      )
    )
      throw Error("未识别页签");
    const items = tabs.length
      ? tabs
      : [...doc.querySelectorAll('[onclick*="changeDisplayContent"]')];
    for (const [i, el] of (items.length ? items : [null]).entries()) {
      job.signal.throwIfAborted();
      const tab =
        clean(el?.title || el?.querySelector(".spanText")?.textContent) ||
        "第 " + (i + 1) + " 页";
      const url = new URL(base);
      url.searchParams.set("knowledgeid", ch.id);
      url.searchParams.set("num", String(i));
      try {
        const html = await request(url);
        if (
          !collect(parse(html), ch, tab) &&
          !/id=["']cardFocus["']|class=["']ans-cc/.test(html)
        )
          throw Error("内容不可用");
      } catch (e) {
        job.signal.throwIfAborted();
        ch.errors.push(tab + " · " + e.message);
      }
      await sleep(140);
    }
  }
  function rename() {
    const used = new Set();
    for (const ch of rows) {
      let i = 0;
      for (const f of ch.files.values()) {
        const stem = ch.title
          .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
          .slice(0, 140)
          .replace(/[. ]+$/, "");
        let name;
        do {
          name = stem + (++i === 1 ? "" : " (" + i + ")") + f.ext;
        } while (used.has(name.toLowerCase()));
        used.add(name.toLowerCase());
        f.output = name;
      }
    }
  }

  const visible = (f) => !$("#filter").value || kind(f) === $("#filter").value;
  const shown = () => files().filter(visible);
  const host = document.createElement("div");
  host.id = "cx-originals";
  document.body.append(host);
  const root = host.attachShadow({ mode: "open" });
  const icon = (d) =>
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    d +
    '"/></svg>';
  const down = icon("M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5");
  root.innerHTML = `<style>
:host{all:initial;--brand:#086c63;--paper:white;--ink:#122e30;--muted:#506368;--soft:#e6f6f1;--line:#dce6e5;--bad:#b43517;color-scheme:light}
@media(prefers-color-scheme:dark){:host{--brand:#70e0ca;--paper:#142324;--ink:#f1faf9;--muted:#baccca;--soft:#213d3b;--line:#375150;--bad:#ffb89d;color-scheme:dark}}
*{box-sizing:border-box} [hidden]{display:none!important}
section,#fab{position:fixed;z-index:2147483646;font:14px/1.5 "Microsoft YaHei UI",sans-serif;color:var(--ink);background:var(--paper);box-shadow:0 8px 32px #122e3026}
section{width:min(406px,100vw - 20px);height:min(550px,100dvh - 20px);border:1px solid var(--line);border-radius:20px;display:flex;flex-direction:column;overflow:auto;z-index:2147483647}
button,select{font:inherit;font-weight:600;cursor:pointer;border:0;border-radius:11px;min-height:44px;padding:0 12px;background:var(--soft);color:var(--brand);display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:filter .16s}
button:enabled:hover,select:hover{filter:brightness(.92)}button:disabled{opacity:.55;cursor:default}
:focus-visible{outline:3px solid #2685df;outline-offset:-3px}
#fab,.primary{background:var(--brand);color:var(--paper)}
#fab{border-radius:26px;height:48px;padding:0 18px;touch-action:none;cursor:grab;user-select:none;font-weight:bold}
#fab:active{cursor:grabbing}
header,footer,nav,.tools,label,.row{display:flex;align-items:center;gap:8px}
header{padding:12px 14px 4px 20px}strong{font-size:19px;flex:1}
select,#close{background:transparent;font-size:13px;padding:0 6px}#close{width:44px}
nav,footer{padding:10px 18px}nav button,#save{flex:1}
#msg{padding:4px 20px;color:var(--muted);font-size:13px;overflow-wrap:anywhere}
progress{width:calc(100% - 40px);height:6px;margin:6px 20px;accent-color:var(--brand);flex:none}
.tools{margin:0 18px;border-bottom:1px solid var(--line);justify-content:space-between}
label{cursor:pointer;min-height:44px;flex:1;min-width:0}
input{width:17px;height:17px;flex:none;accent-color:var(--brand);cursor:pointer;margin:0 4px 0 0}
#list{overflow:auto;min-height:90px;flex:1;padding:0 18px;overscroll-behavior:contain}
.row{border-bottom:1px solid var(--line);padding:9px 0;overflow-wrap:anywhere}
.row button,#retry{background:transparent;min-width:44px;padding:0 6px}
small{display:block;color:var(--muted);font-size:12px;margin-top:3px}
.error{color:var(--bad);font-size:13px;padding:6px 0}
footer{border-top:1px solid var(--line);padding-block:14px}
#empty{text-align:center;padding:32px 0;color:var(--muted)}
@media(prefers-reduced-motion:reduce){button,select{transition:none}}

#filter{min-width:95px;max-width:120px;font-size:13px;padding:0 4px}
#ppt,#save{font-size:13px;padding:0 9px;flex:1}
#zip{flex:1 0 100%;font-size:15px}
footer:has(#stop:not([hidden])) button:not(#stop){display:none}
#stop{flex:1}
footer{flex-wrap:wrap}
footer button{white-space:nowrap}
#retry{align-self:center}
#list{min-height:118px}
.row b{font-weight:600}
.row small{line-height:1.6}
#msg{min-height:24px}
</style>
<button id="fab" title="拖动调整位置，方向键微调" aria-expanded="false">${down}课件下载</button>
<section hidden aria-label="CourseLeaf 课件下载">
<header><strong>CourseLeaf</strong><select id="corner" aria-label="移动悬浮按钮"><option value="">位置</option><option>左上</option><option>右上</option><option>左下</option><option>右下</option></select><button id="close" aria-label="收起面板">${icon("M6 6l12 12M18 6 6 18")}</button></header>
<nav><button id="page">读取本页</button><button id="scan">${icon("M3 9V4h5m8 0h5v5m0 6v5h-5m-8 0H3v-5m0-3h18")}扫描全课程</button></nav>
<div role="status" id="msg"></div><progress hidden aria-label="任务进度"></progress>
<div class="tools"><select id="filter" aria-label="按文件类型筛选"><option value="">全部</option><option>PDF</option><option>图片</option><option>音视频</option><option>其他</option><option>待识别</option></select><label><input id="all" type="checkbox"><span id="count"></span></label></div><button id="retry" hidden>重试失败章节</button>
<div id="list"></div>
<footer><button id="stop" hidden>停止</button><button id="ppt" title="每页转成一张图片幻灯片，文字不可编辑">PDF 转 PPT</button><button id="save"></button><button id="zip" class="primary" title="将当前筛选下勾选的原件打包，一次保存">${down}<span></span></button></footer>
</section>`;
  const $ = (s) => root.querySelector(s),
    fab = $("#fab"),
    panel = $("section"),
    list = $("#list"),
    bar = $("progress");
  let rows = [],
    drag = null,
    moved = false,
    initialized = false;
  const files = () => rows.flatMap((ch) => [...ch.files.values()]);
  const clamp = (n, max) => Math.max(10, Math.min(n, max - 10));
  function place(x, y, persist = false) {
    x = clamp(x, innerWidth - fab.offsetWidth);
    y = clamp(y, innerHeight - fab.offsetHeight);
    fab.style.left = x + "px";
    fab.style.top = y + "px";
    panel.style.left =
      clamp(
        x > innerWidth / 2 ? x + fab.offsetWidth - panel.offsetWidth : x,
        innerWidth - panel.offsetWidth,
      ) + "px";
    panel.style.top =
      clamp(
        y > innerHeight / 2 ? y + fab.offsetHeight - panel.offsetHeight : y,
        innerHeight - panel.offsetHeight,
      ) + "px";
    if (persist)
      try {
        localStorage.setItem("cx-fab-v1", JSON.stringify([x, y]));
      } catch {}
  }
  let pos;
  try {
    pos = JSON.parse(localStorage.getItem("cx-fab-v1"));
  } catch {}
  place(
    ...(Array.isArray(pos) && pos.length === 2 && pos.every(Number.isFinite)
      ? pos
      : [innerWidth - 158, innerHeight - 150]),
  );
  addEventListener("resize", () => place(fab.offsetLeft, fab.offsetTop));
  fab.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return;
    moved = false;
    drag = [e.clientX, e.clientY, fab.offsetLeft, fab.offsetTop];
    fab.setPointerCapture(e.pointerId);
  };
  fab.onpointermove = (e) => {
    if (!drag || !e.isPrimary) return;
    const [x, y, l, t] = drag,
      dx = e.clientX - x,
      dy = e.clientY - y;
    if (Math.hypot(dx, dy) > 5) moved = true;
    if (moved) place(l + dx, t + dy);
  };
  fab.onlostpointercapture = () => {
    drag = null;
    if (moved) place(fab.offsetLeft, fab.offsetTop, true);
  };
  fab.onkeydown = (e) => {
    const delta = {
      ArrowRight: [12, 0],
      ArrowLeft: [-12, 0],
      ArrowDown: [0, 12],
      ArrowUp: [0, -12],
    }[e.key];
    if (delta) {
      e.preventDefault();
      e.stopPropagation();
      place(fab.offsetLeft + delta[0], fab.offsetTop + delta[1], true);
    }
  };
  $("#corner").onchange = (e) => {
    const v = e.target.value;
    if (v)
      place(
        v.includes("左") ? 20 : innerWidth - 20 - fab.offsetWidth,
        v.includes("上") ? 20 : innerHeight - 68,
        true,
      );
    e.target.selectedIndex = 0;
  };
  function toggle(open) {
    panel.hidden = !open;
    fab.setAttribute("aria-expanded", String(open));
    place(fab.offsetLeft, fab.offsetTop);
    if (open && !initialized) current();
    (open ? $("#close") : fab).focus();
  }
  fab.onclick = (e) => {
    if (!moved || !e.detail) toggle(panel.hidden);
  };
  $("#close").onclick = () => toggle(false);
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") toggle(false);
  });
  function controls() {
    for (const opt of $("#filter").options) {
      const k = opt.value;
      opt.value = k;
      opt.textContent =
        (k || "全部") +
        " (" +
        files().filter((f) => !k || kind(f) === k).length +
        ")";
    }
    const a = shown(),
      n = a.filter((f) => f.selected).length;
    $("#count").textContent = "全选 · " + a.length + " 个文件";
    $("#all").checked = !!n && n === a.length;
    $("#all").indeterminate = n > 0 && n < a.length;
    $("#all").disabled = !!job || !a.length;
    const pdfCount = a.filter((f) => f.selected && kind(f) === "PDF").length;
    $("#ppt").disabled = !!job || !pdfCount;
    $("#ppt").textContent = "PDF 转 PPT（" + pdfCount + "）";
    $("#save").textContent = "逐个下载（" + n + "）";
    $("#save").disabled = !!job || !n;
    $("#zip span").textContent = "打包下载 ZIP（" + n + "）";
    $("#zip").disabled = !!job || !n;
    $("#filter").disabled = !!job;
    $("#stop").hidden = !job;
    bar.hidden = !job;
    $("#retry").hidden = !!job || !rows.some((ch) => ch.errors.length);
    $("#page").disabled = $("#scan").disabled = !!job;
  }
  function render() {
    rename();
    const old = list.scrollTop;
    list.replaceChildren();
    for (const ch of rows) {
      for (const f of ch.files.values()) {
        if (!visible(f)) continue;
        const row = document.createElement("div");
        row.className = "row";
        row.innerHTML =
          '<label><input type="checkbox"><span><b></b><small></small></span></label><button>' +
          down +
          "</button>";
        const box = row.querySelector("input"),
          btn = row.querySelector("button");
        box.checked = f.selected;
        box.disabled = btn.disabled = !!job;
        box.onchange = () => {
          f.selected = box.checked;
          controls();
        };
        row.querySelector("b").textContent = f.output;
        row.querySelector("small").textContent = [
          kind(f),
          f.tab,
          f.name === "课件" ? "" : f.name,
          f.status,
        ]
          .filter(Boolean)
          .join(" · ");
        if (f.failed) row.querySelector("small").className = "error";
        btn.title = "下载 " + f.output;
        btn.setAttribute("aria-label", btn.title);
        btn.onclick = () => save([f]);
        list.append(row);
      }
      if (ch.errors.length) {
        const error = document.createElement("div");
        error.className = "error";
        error.textContent = ch.title + " · " + ch.errors.join("，");
        list.append(error);
      }
    }
    if (!list.childElementCount)
      list.innerHTML =
        '<div id="empty">' +
        (job
          ? "正在读取章节…"
          : $("#filter").value
            ? "没有符合筛选条件的文件"
            : "暂无文件，可重新读取或扫描全课程") +
        "</div>";
    list.scrollTop = old;
    controls();
  }
  function report(s) {
    $("#msg").textContent = s;
  }
  function current() {
    $("#filter").value = "";
    const url = cardURL(),
      id = url?.searchParams.get("knowledgeid") || query.get("chapterId");
    const catalog = chapters(),
      ch = catalog.find((c) => c.id === id);
    rows = ch ? [ch] : [];
    const doc = document.querySelector("#iframe")?.contentDocument;
    if (doc && ch)
      collect(doc, ch, document.querySelector("[id^=dct].active")?.title);
    initialized = !!files().length;
    if (files().some((f) => !f.ext))
      return run(files().length, async () => {
        await identify();
        report(ch.title + " · 已读取本页");
      });
    report(
      ch
        ? ch.title + " · 目录共 " + catalog.length + " 节"
        : "等待课程目录加载，请稍后重新读取",
    );
    render();
  }
  $("#page").onclick = current;
  $("#filter").onchange = () => {
    render();
    list.scrollTop = 0;
  };
  $("#all").onchange = (e) => {
    shown().forEach((f) => (f.selected = e.target.checked));
    render();
  };
  $("#stop").onclick = () => job?.abort();
  async function run(total, work) {
    if (job) return;
    job = new AbortController();
    bar.max = total;
    bar.value = 0;
    initialized = true;
    render();
    try {
      await work();
    } catch (e) {
      report("任务中断 · " + e.message);
    } finally {
      if (job.signal.aborted) report("已停止，保留已读取的文件");
      job = null;
      render();
    }
  }
  function scan(retry) {
    const base = cardURL();
    const queue = retry ? rows.filter((ch) => ch.errors.length) : chapters();
    if (!base || !queue.length) return report("请等目录和课件加载后再扫描");
    if (!retry) {
      rows = queue;
      $("#filter").value = "";
    }
    run(queue.length, async () => {
      let next = 0,
        done = 0;
      const update = () => {
        bar.value = done;
        report(
          "扫描 " +
            done +
            " / " +
            queue.length +
            " 节 · 已找到 " +
            files().length +
            " 个文件",
        );
      };
      update();
      async function worker() {
        while (next < queue.length && !job.signal.aborted) {
          const ch = queue[next++];
          ch.errors = [];
          try {
            await scanChapter(ch, base);
          } catch (e) {
            if (job.signal.aborted) return;
            ch.errors.push(e.message);
          }
          done++;
          update();
          if (done % 4 === 0) render();
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      await identify();
      const failed = rows.filter((ch) => ch.errors.length).length;
      report(
        "共 " +
          rows.length +
          " 节 · " +
          failed +
          " 节异常 · 音视频和待识别项默认不选",
      );
    });
  }
  $("#scan").onclick = () => scan(false);
  $("#retry").onclick = () => scan(true);
  $("#zip").onclick = () => pack(shown().filter((f) => f.selected));
  function makeArchive(zip, signal) {
    return new Promise((resolve, reject) => {
      const stream = zip.generateInternalStream({
        type: "uint8array",
        streamFiles: true,
        compression: "STORE",
      });
      const parts = [];
      let chunks = [],
        size = 0,
        last = -1;
      function flush() {
        if (chunks.length) parts.push(new Blob(chunks));
        chunks = [];
        size = 0;
      }
      function stop() {
        stream.pause();
        reject(signal.reason);
      }
      signal.throwIfAborted();
      signal.addEventListener("abort", stop, { once: true });
      stream
        .on("data", (chunk, meta) => {
          chunks.push(chunk);
          size += chunk.byteLength;
          if (size >= 4 * 1024 * 1024) flush();
          const pct = Math.floor(meta.percent);
          if (pct !== last) {
            last = pct;
            bar.value = 80 + pct / 5;
            report("正在生成 ZIP · " + pct + "%");
          }
        })
        .on("error", (err) => {
          signal.removeEventListener("abort", stop);
          reject(err);
        })
        .on("end", () => {
          signal.removeEventListener("abort", stop);
          flush();
          resolve(new Blob(parts, { type: "application/zip" }));
        })
        .resume();
    });
  }
  function pack(items) {
    if (!items.length) return;
    run(100, async () => {
      const signal = job.signal;
      const { JSZip } = libraries();
      const zip = new JSZip();
      const entries = new Map();
      let next = 0,
        done = 0,
        total = 0,
        tooLarge = false;
      if (items.length > 65534) throw Error("文件太多，请分批打包");
      async function worker() {
        while (next < items.length && !signal.aborted && !tooLarge) {
          const f = items[next++];
          report("读取原件 " + done + " / " + items.length + " · " + f.output);
          try {
            const { blob } = await originalFile(f);
            if (signal.aborted) return;
            total += blob.size;
            if (total > 1024 ** 3) {
              tooLarge = true;
              return;
            }
            entries.set(f, new Uint8Array(await blob.arrayBuffer()));
          } catch (e) {
            if (signal.aborted) return;
            f.status = "失败 · " + e.message;
            f.failed = true;
          }
          bar.value = (80 * ++done) / items.length;
          if (next < items.length) await sleep(120);
        }
      }
      await Promise.all([worker(), worker(), worker()]);
      signal.throwIfAborted();
      if (tooLarge) throw Error("原件合计超过 1 GiB，请减少勾选或分批打包");
      if (!entries.size)
        return report("全部读取失败，未生成 ZIP。请检查登录状态后重试。");
      rename();
      const failures = [];
      for (const f of items) {
        if (entries.has(f)) zip.file(f.output, entries.get(f));
        else failures.push(f.output + " · " + f.status);
      }
      if (failures.length)
        zip.file("CourseLeaf-失败清单.txt", "\uFEFF" + failures.join("\r\n"));
      const blob = await makeArchive(zip, signal);
      const id = (query.get("courseId") || "").replace(/\D/g, "").slice(0, 24);
      deliver(
        blob,
        ["CourseLeaf", id, $("#filter").value, entries.size + "个文件"]
          .filter(Boolean)
          .join("-") + ".zip",
      );
      for (const f of entries.keys()) {
        f.selected = false;
        f.status = "已打包";
        f.failed = false;
      }
      report(
        "ZIP 已提交 · " +
          entries.size +
          " 个文件" +
          (failures.length
            ? "，失败 " + failures.length + " 个，已保留勾选可重试"
            : "，请在 Edge 中保存"),
      );
    });
  }
  $("#save").onclick = () => save(shown().filter((f) => f.selected));
  $("#ppt").onclick = () =>
    save(
      shown().filter((f) => f.selected && kind(f) === "PDF"),
      true,
    );
  function save(items, ppt = false) {
    run(items.length, async () => {
      let errors = 0;
      for (const [i, f] of items.entries()) {
        if (job.signal.aborted) return;
        report(
          (ppt ? "读取 PDF " : "下载 ") +
            (i + 1) +
            " / " +
            items.length +
            " · " +
            f.output,
        );
        try {
          await downloadOne(f, ppt);
          f.status = ppt ? "已提交 PPTX" : "已交给浏览器";
          f.failed = false;
          f.selected = false;
        } catch (e) {
          if (job.signal.aborted) return;
          errors++;
          f.status = "失败 · " + e.message;
          f.failed = true;
          f.selected = true;
        }
        bar.value = i + 1;
        render();
        if (i + 1 < items.length) await sleep(700);
      }
      report(
        "已提交 " +
          (items.length - errors) +
          " 个，失败 " +
          errors +
          " 个。请在 Edge 下载列表核对，批量下载需允许多个文件。",
      );
    });
  }
})();
