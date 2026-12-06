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
| `/` | 聚焦搜索框 |
| `Alt+[` / `Alt+]` | 上一张 / 下一张壁纸 |
| `Alt+,` | 打开设置 |
| `Alt+T` | 切换深浅主题 |

## 安装

适用于桌面版 Chrome 和 Microsoft Edge。Chrome 最低版本为 122。

1. 前往 [Releases](../../releases/latest) 下载最新的 `qi-page-v*.zip`。
2. 解压 ZIP 文件。
3. 在地址栏打开扩展管理页面：
   - Chrome：`chrome://extensions`
   - Edge：`edge://extensions`
4. 开启「开发者模式」。
5. 点击「加载已解压的扩展程序」，选择解压后包含 `manifest.json` 的文件夹。
6. 打开新标签页开始使用。如果浏览器询问是否保留新标签页更改，选择保留。

更新时，下载并解压新版本，在扩展管理页面点击「重新加载」即可。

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

## 发布

发布包由 GitHub Actions 自动构建。版本号以 `package.json` 为准，构建时会同步到扩展 Manifest 和设置页。

准备发布时，在项目根目录执行：

```bash
npm version patch --no-git-tag-version
```

这会更新 `package.json` 和 `package-lock.json`。提交版本变更后，为对应版本创建标签并推送：

```bash
git add package.json package-lock.json
git commit -m "chore: release v$(node -p "require('./package.json').version")"
git tag "v$(node -p "require('./package.json').version")"
git push origin HEAD --follow-tags
```

推送标签后，GitHub Actions 会检查标签与项目版本是否一致，运行检查和构建，再将 `dist/` 内的扩展文件打包成 ZIP 并附加到 GitHub Release。ZIP 解压后即可直接加载，不需要再进入 `dist/` 子目录。

## 鸣谢

- [PlainTab](https://github.com/kaininx/PlainTab) — 功能和交互设计参考

内置壁纸「雾湖」由 ImageGen 生成。
