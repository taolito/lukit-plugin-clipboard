# Lukit 剪贴板便签插件 (`clipboard-sticky-notes`)

基于 Lukit v0.1.0（含提交 `1564bee` 补齐的 5 项通用插件平台原语）开发的零依赖、纯离线 Fluent 2 多彩便签剪贴板插件。

## 核心能力
- **多彩便签纸风格**：6 色柔和便签纸（柠黄 / 樱粉 / 薄荷 / 晴蓝 / 薰衣草 / 暖杏）、顶部胶带条、右下角微卷折角，自动识别文本、代码、链接、HEX/RGB 色值、文件路径与图片缩略图。
- **主界面 + 四边独立抽屉**：
  - 主界面直接停靠在 Lukit `760px` 搜索栏下方，与顶部输入框实时联动检索，支持钉住主界面、一键打开独立边缘界面、二步清空与内嵌设置页。
  - 独立边缘界面（`edge.html`）支持上 / 右 / 下 / 左四边自动横纵排版，支持钉住边缘界面、二步清空、跨窗回跳主界面设置页以及自动跟随宿主深浅色与 Mica / Acrylic 材质。
- **插件设置项**（自动经 `sync.read/write` 持久化与云同步）：
  - 复制后自动关闭窗口（默认开）
  - 独立界面呼出方向（默认右侧，修改后立即通过 `window.setLayout` 持久化生效）
  - 独立界面呼出快捷键（默认留空，通过 `shortcuts.bind/unbind` 实时录制与清除）
  - 清空时一并删除已钉住便签（默认关，直接对接 `clipboardHistory.clear({ includePinned })`）
  - 按内容类型自动分配纸色（默认开）

## 本地安装调试
将压缩包解压后的 `clipboard-sticky-notes/` 目录直接放入 `~/.lukit/plugins/clipboard-sticky-notes/`，重启或刷新 Lukit 即可通过关键词「剪贴板」「便签」「cb」唤起。

## 发布到 `taolito/lukit-store`
将本目录作为独立 GitHub 仓库发布正式 Release（上传本 ZIP 包），再在 `taolito/lukit-store` 的 `registry.json` 中登记仓库即可由 GitHub Actions 自动同步元数据和 SHA-256 校验值。
