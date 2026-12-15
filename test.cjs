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
w.URL.createObjectURL = () => "blob:test";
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
  assert(!$("#scan").disabled);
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
  console.log("PASS", saved);
  w.close();
})();
