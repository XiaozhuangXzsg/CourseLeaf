const fs = require("fs"),
  esbuild = require("esbuild");
const code = esbuild.buildSync({
  stdin: {
    contents: `
import JSZip from 'jszip'
import Pptx from 'pptxgenjs'
export {JSZip,Pptx}
export async function loadPDF(){
  await import('pdfjs-dist/build/pdf.worker.mjs')
  return import('pdfjs-dist/build/pdf.mjs')
}
`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "browser",
  format: "iife",
  globalName: "cxModules",
  minify: true,
  legalComments: "inline",
  define: {
    "import.meta.url": '"about:blank"',
    "globalThis.pdfjsWorker": "cxScoped.worker",
    "globalThis.pdfjsLib": "cxScoped.pdf",
  },
  write: false,
}).outputFiles[0].text;
fs.mkdirSync("dist", { recursive: true });
const notices = fs.readFileSync("THIRD_PARTY_NOTICES.txt", "utf8");
const source = fs.readFileSync("main.js", "utf8");
const script = source.replace(
  "/*BUNDLED_LIBS*/",
  () => "const cxScoped={};\n" + code + "\nlibs=cxModules;",
);
const start = script.indexOf("  function deliver("),
  end = script.indexOf("  async function originalFile(");
if (start < 0 || end <= start || !script.includes("libs=cxModules;"))
  throw Error("Missing build markers");
const common = script.slice(start, end);
const html = fs
  .readFileSync("offline.html", "utf8")
  .replace("/*CODE*/", () => common.replace(/<\/script/gi, "<\\/script"));
fs.writeFileSync(
  "dist/CourseLeaf.user.js",
  script + "\n/*\n" + notices + "*/\n",
);
fs.writeFileSync(
  "dist/CourseLeaf-Offline.html",
  html + "\n<!--\n" + fs.readFileSync("LICENSE", "utf8") + notices + "-->\n",
);
