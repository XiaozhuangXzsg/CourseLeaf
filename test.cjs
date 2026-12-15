const { JSDOM } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const w = new JSDOM(
  '<div id="coursetree"><div id="cur12"><span class="posCatalog_name" title="二阶和三阶行列式"><em class="posCatalog_sbar">3.1</em> 二阶和三阶行列式</span></div></div><iframe id="iframe" src="/mooc-ans/knowledge/cards?knowledgeid=12&num=0"></iframe>',
  {
    url: "https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=12&courseId=1&clazzid=2",
    runScripts: "outside-only",
  },
).window;
const saved = [];
const blobs = [];
w.Blob = Blob;
w.setImmediate = setImmediate;
w.clearImmediate = clearImmediate;
w.URL.createObjectURL = (blob) => {
  blobs.push(blob);
  return "blob:test";
};
w.HTMLAnchorElement.prototype.click = function () {
  saved.push(this.download);
};
w.fetch = async (url) => {
  const s = String(url);
  if (s.includes("Ajax"))
    return new Response(
      '<li id="dct1" title="知识点"></li><li id="dct2" title="讲义"></li>',
    );
  if (s.includes("/cards"))
    return new Response(
      s.endsWith("num=0")
        ? '<script>var mArg = {"attachments":[{"property":{"objectid":"a","name":"原文件.pdf"}}]};</script>'
        : '<iframe data=\'{"objectid":"a","name":"原文件.pdf"}\'></iframe><iframe data=\'{"objectid":"b","name":"第二份.pptx"}\'></iframe>',
    );
  if (s.includes("status"))
    return Response.json({ download: "https://example.test/file" });
  return new Response("test");
};
const script = fs.readFileSync("dist/CourseLeaf.user.js", "utf8");
assert.match(script, /^\/\/ @name\s+CourseLeaf$/m);
assert.doesNotMatch(script, /^\s*\/\/.*\p{Script=Han}/mu);
assert(!script.includes("/*BUNDLED_LIBS*/"));
const html = fs.readFileSync("dist/CourseLeaf-Offline.html", "utf8");
assert(html.includes("async function convert(") && !html.includes("/*CODE*/"));
w.eval(script);
const $ = (s) =>
  w.document.querySelector("#cx-originals").shadowRoot.querySelector(s);
async function wait() {
  for (let i = 0; i < 100 && $("#scan").disabled; i++)
    await new Promise((r) => setTimeout(r, 30));
  assert(!$("#scan").disabled, $("#msg").textContent);
}
(async () => {
  $("#fab").click();
  $("#scan").click();
  await wait();
  console.log($("#msg").textContent, $("#list").textContent);
  assert.equal($("#count").textContent, "全选 · 2 个文件");
  for (const [key, count] of [
    ["图片", 0],
    ["PDF", 1],
    ["其他", 1],
    ["", 2],
  ]) {
    $("#filter").value = key;
    $("#filter").dispatchEvent(new w.Event("change"));
    assert.equal($("#filter").value, key);
    assert.equal($("#count").textContent, "全选 · " + count + " 个文件");
    assert.equal($("#ppt").disabled, !["", "PDF"].includes(key));
  }
  $("#save").click();
  await wait();
  assert.deepEqual(saved, [
    "3.1 二阶和三阶行列式.pdf",
    "3.1 二阶和三阶行列式 (2).pptx",
  ]);
  $("#scan").click();
  $("#stop").click();
  await wait();
  assert.match($("#msg").textContent, /已停止/);
  const unzip = async () =>
    require("jszip").loadAsync(await blobs.at(-1).arrayBuffer(), {
      checkCRC32: true,
    });
  async function scan() {
    $("#scan").click();
    await wait();
  }
  await scan();
  $("#zip").click();
  await wait();
  assert.equal(saved.length, 3, $("#msg").textContent);
  assert.match(saved[2], /\.zip$/);
  const zip = await unzip();
  assert.deepEqual(Object.keys(zip.files), saved.slice(0, 2));
  for (const file of Object.values(zip.files))
    assert.equal(await file.async("string"), "test");
  assert($("#zip").disabled);
  await scan();
  $("#filter").value = "PDF";
  $("#filter").dispatchEvent(new w.Event("change"));
  $("#zip").click();
  await wait();
  assert.deepEqual(Object.keys((await unzip()).files), [saved[0]]);
  await scan();
  $("#zip").click();
  $("#stop").click();
  await wait();
  assert.equal(saved.length, 4);
  assert(!$("#zip").disabled);
  const original = w.fetch;
  w.fetch = async (url) =>
    String(url).includes("status/b")
      ? new Response(null, { status: 403 })
      : original(url);
  $("#zip").click();
  await wait();
  const partial = await unzip();
  assert.deepEqual(Object.keys(partial.files), [
    saved[0],
    "CourseLeaf-失败清单.txt",
  ]);
  assert.match(
    await partial.file("CourseLeaf-失败清单.txt").async("string"),
    /403/,
  );
  assert.match($("#zip").textContent, /（1）/);
  $("#zip").click();
  await wait();
  assert.equal(saved.length, 5);
  assert.match($("#msg").textContent, /全部读取失败/);
  w.fetch = original;
  $("#zip").click();
  await wait();
  assert.deepEqual(Object.keys((await unzip()).files), [saved[1]]);
  console.log("PASS", saved);
  w.close();
})();
