<div align="center">
  <img src="./icon.svg" width="88" height="88" alt="剪切板插件图标" />
  <h1>Lukit 剪切板插件 (<code>clipboard-sticky-notes</code>)</h1>
  <p>融合多彩实体便签质感与 Fluent 2 柔雾美学的零依赖、纯离线 Lukit 剪切板历史插件</p>
</div>

## 功能预览

| 主界面多彩便签墙 | 四边独立抽屉与保窗粘贴 | 内嵌设置与深浅主题自适应 |
| :---: | :---: | :---: |
| ![主界面多彩便签墙](./docs/preview-main.png) | ![四边独立抽屉](./docs/preview-edge.png) | ![内嵌设置与双主题](./docs/preview-settings.png) |

## 核心特性

- **多彩实体便签质感**：6 色柔和便签纸（柠黄 / 樱粉 / 薄荷 / 晴蓝 / 薰衣草 / 暖杏）、顶部胶带条与右下角微卷折角，自动识别文本、代码、链接、HEX/RGB 色值、文件路径与图片缩略图。
- **主界面 + 四边独立抽屉**：
  - 主界面默认直接停靠在 Lukit 搜索栏下方，与顶部输入框实时联动检索，支持钉住主界面、一键打开独立边缘界面、二步清空与内嵌设置页。
  - 独立边缘界面（`edge.html`）支持上 / 右 / 下 / 左四边自动横纵排布，支持全局快捷键呼出、钉住窗口、二步清空与跨窗回跳设置页。
- **钉住保窗直接粘贴 & 会话顺序锁定**：
  - 默认开启「复制时同时输入」，点击便签即可自动粘贴到光标处；钉住窗口时通过 `pasteWhileOpen` 实现保窗粘贴，连续粘贴多条内容不打断。
  - 对接 Lukit 原生 `lukit:lifecycle`、`lukit:pinned-changed`、`lukit:clipboard-changed` 事件：点击卡片不乱跳、外部新复制实时置顶、退出重进自动恢复真实顺序。
- **插件设置项**（自动经 `sync.read/write` 持久化与云同步）：
  - 复制后自动关闭窗口（默认开）
  - 复制时同时输入（默认开）
  - 独立界面呼出方向（默认右侧）
  - 独立界面呼出快捷键（默认留空，支持实时录制与清除）
  - 清空时一并删除已钉住便签（默认关）
  - 按内容类型自动分配纸色（默认开）

## 本地安装调试

将 Release 中的插件压缩包解压后放入 `~/.lukit/plugins/clipboard-sticky-notes/`，重启 Lukit 即可通过关键词 `剪切板` / `剪贴板` / `便签` / `cb` 唤起。

## 收录到 `taolito/lukit-store`

`manifest.json` 已完整声明 `icon`、`screenshots`、`highlights` 与 `detailDescription`，在 `taolito/lukit-store` 的 `registry.json` 中只需添加精简条目即可自动同步图标、预览图、亮点介绍与全历史下载量：

```json
{
  "id": "clipboard-sticky-notes",
  "repo": "taolito/lukit-plugin-clipboard",
  "category": "productivity"
}
```
