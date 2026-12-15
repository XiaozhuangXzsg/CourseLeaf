# CourseLeaf

在学习通章节页按课程目录收集课件，按类型筛选，一次保存为 ZIP。PDF 也可以在浏览器中直接转成 PPTX。

[安装 CourseLeaf](https://github.com/XiaozhuangXzsg/CourseLeaf/releases/latest/download/CourseLeaf.user.js) · [下载离线转换工具](https://github.com/XiaozhuangXzsg/CourseLeaf/releases/latest/download/CourseLeaf-Offline.html) · [版本记录](https://github.com/XiaozhuangXzsg/CourseLeaf/releases)

## 安装

1. 在 Edge 中安装并启用 [Tampermonkey](https://www.tampermonkey.net/)。
2. 点击上方「安装 CourseLeaf」，在扩展中确认安装。如果浏览器直接保存脚本，可以在篡改猴的「实用工具」中从文件导入。
3. 如果之前装过「学习通课件原始文件下载」，请停用旧版。两个版本使用不同的名称和命名空间。
4. 刷新学习通章节页，点击「课件下载」。按钮可拖动，位置自动保存。也可用方向键微调。

脚本匹配 `https://mooc1.chaoxing.com/mycourse/studentstudy*`。升级时重新点击安装链接即可。请使用发布页的完整脚本，源码 main.js 还没有打包转换库。

## 下载课件

- **读取本页** 只读取当前页签。**扫描全课程** 按目录后台读取各节的多个页签，无需逐个打开。扫描时可以收起面板，请保持页面打开。
- 按 PDF、图片、音视频、其他或待识别筛选。全选和下载仅作用于当前筛选结果。音视频和待识别项默认不勾选。
- 同一节内重复引用的附件只列一次。文件名示例为 `3.1 二阶和三阶行列式.pdf` 和 `3.1 二阶和三阶行列式 (2).png`。
- 失败章节可以重试。选择「逐个下载」时，浏览器可能询问是否允许连续下载多个文件。

## 一次保存为 ZIP

1. 点击「扫描全课程」，等待扫描和类型识别完成。
2. 选择「全部」或某个类型，再勾选需要的文件。例如只想下载 PDF，就先切换到 PDF，核对按钮上的文件数。
3. 点击「打包下载 ZIP」。浏览器在本地收集原件，完成后只提交一个 ZIP 文件。如果 Edge 询问如何处理下载，只需保存这一个文件。

ZIP 内按课程目录顺序保留原件，沿用章节命名。打包不转换 PDF，也不对已压缩的文件再次压缩。单包原件总量上限为 1 GiB，大文件请分批勾选。打包时可以收起面板或点击「停止」，请保持当前标签页打开。

部分文件读取失败时，包中会附带 `CourseLeaf-失败清单.txt`，失败项保留勾选，便于再次打包。如果全部失败或中途停止，不会提交 ZIP。

## PDF 转 PPTX

在面板里筛选 PDF，勾选需要的文件，点击「PDF 转 PPT」。每份 PDF 分别生成同名 PPTX。电脑上已有的 PDF 可以直接用浏览器打开离线工具转换。

每页渲染为一张长边 1920 像素的图片，保留版式，文字不能单独编辑。幻灯片比例取自第一页，其余页面等比居中。加密文件、特殊字体和超大文档可能导致转换失败或显示差异。

## 数据与权限

脚本使用当前登录会话读取章节和附件信息，从平台提供的地址获取原文件。转换在本机完成，不向第三方转换服务上传文件。请只下载有权保存的内容。独立资料库、外链和没有原件地址的内容不在扫描范围内。

## 开发

使用 Node.js 24，在项目目录执行以下命令。

```sh
npm ci
npm test
```

测试会先构建安装脚本和离线工具，再用模拟课程验证命名、去重、类型筛选和停止扫描。只构建时运行 `npm run build`。输出位于 `dist/`。

## 致谢与许可

基于 NihilDigit 的[学习通课件原始文件下载](https://greasyfork.org/scripts/574944) 0.3.0 开发，采用 [MIT 许可](LICENSE)。PDF.js、PptxGenJS 和 JSZip 的许可信息见 [第三方声明](THIRD_PARTY_NOTICES.txt)。
