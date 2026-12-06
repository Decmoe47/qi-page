<div align="center">

# 栖页

**让喜欢的图片，成为新标签页的一部分。**

一个为 Chrome 和 Edge 设计的本地图片新标签页。  
用自己的图片或文件夹做壁纸，搜索框、时钟和页面布局也可以按习惯调整。

[下载最新版](../../releases/latest) · [功能介绍](#功能介绍) · [安装](#安装) · [从源码构建](#从源码构建)

</div>

<p align="center">
  <img src="docs/screenshots/new-tab.webp" alt="栖页新标签页" width="100%">
</p>

## 功能介绍

### 壁纸

<p align="center">
  <img src="docs/screenshots/wallpaper-settings.webp" alt="壁纸设置页面" width="100%">
</p>

图片可以单独上传，也可以直接选择一个文件夹。

- 固定显示、按顺序切换或随机切换
- 为单张图片调整裁剪范围
- 调整填充方式、缩放、水平和垂直位置
- 调整亮度与模糊效果

### 搜索框

<p align="center">
  <img src="docs/screenshots/search-settings.webp" alt="搜索框设置页面" width="100%">
</p>

使用浏览器默认搜索引擎，也可以添加自己的搜索引擎。搜索框的位置、尺寸、透明度、模糊强度和边框都可以调整，右侧预览会同步显示效果。

### 页面外观与快捷操作

- 浅色、深色，或跟随系统
- 时钟、日期、按钮和壁纸信息可分别显示或隐藏
- 命令面板支持常用操作
- 快捷键可以重新绑定
- 设置和自定义搜索引擎可以导出为 JSON

默认快捷键：

| 快捷键 | 操作 |
| --- | --- |
| `Alt+K` | 打开命令面板 |
| `/` | 聚焦搜索框（输入 Space 可设为空格键） |
| `Alt+[` / `Alt+]` | 上一张 / 下一张壁纸 |
| `Alt+,` | 打开设置 |
| `Alt+T` | 切换深浅主题 |

## 安装

适用于桌面版 Chrome 和 Microsoft Edge（122+）。

1. 前往 [Releases](../../releases/latest) 下载 `qi-page.zip`。
2. 将 ZIP 解压到一个固定位置，建议长期保留 `qi-page` 文件夹。
3. 打开浏览器扩展管理页面：
   - Chrome：`chrome://extensions`
   - Edge：`edge://extensions`
4. 开启「开发者模式」。
5. 点击「加载已解压的扩展程序」，选择包含 `manifest.json` 的 `qi-page` 文件夹。

首次打开新标签页时，如果浏览器询问是否保留更改，选择保留即可。

## 更新

1. 下载最新版 `qi-page.zip`。
2. 解压并替换原来的 `qi-page` 文件夹。
3. 在浏览器扩展管理页面点击「重新加载」。

> 更新时请保持安装目录的名称和路径不变，不要卸载扩展或重新添加，以免丢失已有设置。

## 使用说明

**本地图片与文件夹**

图片和设置保存在当前浏览器的本地存储中，不需要常驻后台服务。选择文件夹后，栖页会读取其中的图片；Windows NTFS 硬链接也可以使用。

如果浏览器收回了文件夹访问权限，可以在新标签页重新授权。浏览器提供「每次访问时都允许」选项时，也可以选择该权限。

**设置备份**

JSON 导出包含设置和自定义搜索引擎，不包含上传的图片、文件夹授权和搜索记录。迁移浏览器时，请另外保留原始图片。

## 从源码构建

需要 Node.js 22.12 或更新版本。

```bash
npm ci
npm run build
```

构建完成后，扩展文件会生成在 `dist/`。在浏览器扩展管理页面选择该目录即可加载开发版本。

项目使用 TypeScript、原生 DOM、Vite 和 Chrome Extension Manifest V3。

## 鸣谢

- [PlainTab](https://github.com/kaininx/PlainTab) — 功能和交互设计参考

内置壁纸「雾湖」由 GPT Image 2 生成。
