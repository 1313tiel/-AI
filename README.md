# MUSE Canvas

第一期 AI 无限画布编辑器，包含真实图片图层、本机自动保存、AI 绘画和四种图片分层操作。

## 启动

```powershell
npm install
npm run dev
```

浏览器打开终端显示的本机地址，通常是 `http://localhost:5173`。

## 使用顺序

1. 点击顶部“导入”或“资源”，或者直接把本机图片拖到画布中的目标位置。
2. 使用鼠标滚轮缩放；按 `V` 选择和移动图层，按 `H` 使用抓手。
3. 在右侧“AI 设置”中填写 API Key、选择模型并保存。
4. 选中图片，使用图片上方 AI 菜单执行提取背景、提取 UI 元素、自由提取或手动分层。
5. 点击底部 AI 图标打开图片生成器。
6. 点击顶部“导出”，选择一个或多个图层、1x–4x 倍率以及 PNG、JPG、WEBP 或 SVG 格式。

常用快捷键：`Ctrl+Z` 撤回、`Ctrl+Shift+Z` 或 `Ctrl+Y` 重做。点击左侧任意图层会自动把它定位到画布可视区域中央；搜索图层时，命中的文字会高亮显示。

选中图层后按 `Delete` 可删除图层，删除前会要求确认，并可使用 `Ctrl+Z` 恢复。图片上方工具条现已支持：

- 裁剪：拖动裁剪框及八个控制点，确认后直接更新当前图层。
- 手动拆分：默认一横一竖形成 4 个区域；可添加、拖动或选中分割线后按 `Delete` 删除，最终生成多个独立图层。

默认接口按模型区分：

- iMage-2：`https://openai.5054399.com/bakics/v1/images/edits`
- Gemini 3 Pro Image、Gemini 3.1 Flash Image：`https://openai.5054399.com/wangsu/v1/chat/completions`

API Key 仅保存在当前浏览器会话中，最长 24 小时，不会写入项目文件。付费测试和所有模型生成操作都会先显示费用确认。

## 构建

```powershell
npm run build
```

构建结果在 `dist` 目录，可部署到任意静态网站服务。
