# 国标麻将计分器

**简体中文** · [English](README.en.md)

这是一款用于四人国标麻将（MCR）对局的 Android 计分工具，支持中英文切换。每局 16 盘，逐盘记录点和、自摸或荒庄，自动汇总四家得分与名次。打开「追分策略」可查看分差和反超所需番数。

[下载 Android 调试版](https://github.com/JackieWang61916/mahjong-scorekeeper/releases) · Android 8.0 及以上 · 对局保存在本机

[使用方式](#使用方式) · [构建与预览](#构建与预览) · [项目结构](#项目结构) · [数据与测试](#数据与测试)

## Android v0.1.6

每场对局独立保存为一个 JSON 文件。升级后首次打开会校验原存档，全部写入并回读成功后再切换到新目录。旧存档保留为只读副本。日后修改或删除一场对局，只影响这一场的文件。

在「历史对局」中，点某场旁的「导出」可选本局 Excel 表格（.xlsx）或 JSON 存档。点顶部「导出全部 Excel」可将全部对局汇总到一个工作簿。保存位置由你在系统文件选择器中指定。

历史页操作按钮和导出菜单采用黑白灰配色。Excel 包含对局总览、逐盘计分、分数明细和处罚记录。有草稿时会单列「暂存草稿」，不计入已确认比分。工作表使用白底和浅灰表头，只有处罚项中的负数标红，普通输分、手动调整和累计分保持深色。应用内的处罚输入、逐笔记录和处罚明细也会将负数标红。

## Android v0.1.5

在计分弹窗右上角点「本盘处罚」，选择错和、和错牌或诈和，勾选本笔受罚人。按四家固定顺序手填本次分数变动，用「+/−」切换正负。金额均从 0 开始，不自动分摊，允许合计不为零。全为 0 时只记停和。

点「暂存本笔」可关闭后继续，盘数和确认比分保持不变。本盘可分次处罚多人。同人改判替换原记录，撤销只移除该笔四项变动。只有受罚人本盘不能和牌，仍可点炮。

点「确定」后才结算牌分、手动调整和逐笔处罚，荒庄也结算后两项。点已记盘的盘序或分数查看明细和处罚记录。修改后重新确认会更新后续累计与排名，保留原结束时间。所有记录均保存在本机。

## Android v0.1.4

计分表、番数输入框、追分策略、历史记录和日期时间中的数字统一使用罗马体。优先调用设备上的 Times New Roman 或 Noto Serif，保留原来的中英文文字样式。得分和累计使用等宽数字并居中对齐，累计分保留粗体。

## Android v0.1.3

- **计分表**　每圈座位和较长的分数随单元格宽度缩放。同一格内的两行或三行中文番种使用相同字号，每个番种独占一行，行高和列宽保持不变。
- **计分录入**　修复快速输入后立即确认时可能漏掉末位数字的问题。
- **历史对局**　按可见范围加载卡片，查看对局后返回原位置。遇到无法读取或解析的存档时停止写入，避免覆盖原有记录。

## 使用方式

1. 在首页点「新建对局」，填写四位选手姓名，再点「开始」。
2. 按盘序点「计分」，录入点和、自摸或荒庄。可以手动填番数、选择番种备注，或给各家填写调整分。
3. 查看每盘得分、累计分、名次及追分策略。退出页面后，可以从「历史对局」继续未完成的对局。

记分表按 **16 盘** 展开，多番种备注分行显示。首页「历史对局」下方的 **English / 中文** 按钮用于切换界面语言。

## 构建与预览

本仓库只维护 Android 应用。交互界面位于 `h5/`，构建时随 APK 打包，由 Android WebView 在本地加载。版本号以 `app/build.gradle.kts` 为准。

### 构建 APK

用 Android Studio 打开仓库根目录并安装 Android SDK 37。Gradle 守护进程使用 JetBrains JDK 25，Android 模块使用 Java 17 工具链。构建界面需要 Node.js 和 npm，已在 Node.js 24 下验证。

在仓库根目录执行以下命令。Gradle 会按锁文件安装依赖，将界面编译到 `app/build/generated/androidH5/`，再生成 APK。

| 环境 | 构建命令 |
| --- | --- |
| Windows | `.\gradlew.bat :app:assembleDebug` |
| macOS / Linux | `./gradlew :app:assembleDebug` |

调试包位于 `app/build/outputs/apk/debug/app-debug.apk`。也可以在 Android Studio 中运行 `app`，选择 Android 8.0（API 26）及以上的设备或模拟器。

### 本地预览计分界面

```bash
npm --prefix h5 ci
npm --prefix h5 run dev:h5
```

打开终端显示的地址即可预览。浏览器预览与手机应用的存档相互独立。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| [`app/`](app/) | Android 壳、WebView 加载入口、文件读写、系统文件选择器和 APK 打包配置 |
| [`h5/src/core/`](h5/src/core/) | 对局模型、单盘结算、累计分、名次和番种文案 |
| [`h5/src/android/`](h5/src/android/) | 安卓专用输入组件、历史列表、存档校验与迁移、Excel 报表 |
| [`h5/src/adapters/`](h5/src/adapters/) | 本地存储、导航和语言偏好 |
| [`h5/src/pages/`](h5/src/pages/) 与 [`h5/src/components/`](h5/src/components/) | 首页、计分页、历史对局和共用组件 |
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | 独立的牌型规则模块及其测试 |

## 数据与测试

Android 版将每场对局保存在应用私有目录 `files/matches/`，使用 UTF-8 编码，文件名由顺序号和对局 ID 的摘要组成。浏览器预览仍使用独立的浏览器存储。应用离线运行，不提供跨设备同步。卸载或清除应用数据前，请先将需要保留的记录导出到应用外。此版本可导出 JSON，尚未提供导入入口。

如果个别对局文件无法读取，历史页会提示并保留原文件。其余对局仍可查看和单独导出，整表导出会暂停，以免遗漏记录。公开仓库中的测试使用虚构玩家、构造牌面和模拟存储。

安装前端依赖后，可运行类型检查和回归测试。`test:android` 包含计分规则、输入、存档迁移、历史列表与 Excel 导出测试。

```bash
npm --prefix h5 run typecheck
npm --prefix h5 run test:android
```

牌型规则模块也可以单独测试。

```bash
npm --prefix h5/packages/rules-core ci
npm --prefix h5/packages/rules-core test
```

界面图标来自 [Master Icons](https://github.com/master-co/icons)，授权声明见 [master-icons-LICENSE.txt](h5/src/static/master-icons-LICENSE.txt)。
