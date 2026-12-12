# 国标麻将计分器

**简体中文** · [English](README.en.md)

为四人国标麻将（MCR）对局设计的中英文计分工具，支持 Android 和微信小程序。每局 16 盘，逐盘记录点和、自摸或荒庄，自动汇总四家得分与名次。打开「追分策略」可查看分差和反超所需番数。

[下载 Android 调试版](https://github.com/JackieWang61916/mahjong-scorekeeper/releases) · Android 8.0 及以上 · 对局保存在本机

[使用方式](#使用方式) · [构建与预览](#构建与预览) · [项目结构](#项目结构) · [数据与测试](#数据与测试)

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

以下命令均在仓库根目录执行。前端构建和测试使用 Node.js 与 npm，已在 Node.js 24 下验证。

| 平台 | 构建命令 | 产物 |
| --- | --- | --- |
| Android（Windows） | `.\gradlew.bat :app:assembleDebug` | `app/build/outputs/apk/debug/app-debug.apk` |
| 微信小程序 | `npm --prefix h5 run build:mp-weixin` | `h5/dist/build/mp-weixin/` |
| H5 | `npm --prefix h5 run build:h5` | `h5/dist/build/h5/` |

### Android

用 Android Studio 打开仓库根目录并同步 Gradle，安装 Android SDK 37。项目配置的 Gradle 守护进程使用 JDK 25，Android 模块使用 Java 17 工具链。应用最低支持 Android 8.0（API 26）。

执行上表的 Android 命令时，Gradle 会按锁文件安装前端依赖、构建网页资源，再打包到 APK。安卓专用页面资源生成在 `app/build/generated/androidH5/`，与普通 H5 构建目录分开。可以直接在 Android Studio 运行 `app`，也可以将调试 APK 拷贝到真机安装。macOS 或 Linux 使用 `./gradlew :app:assembleDebug`。

### 微信小程序与 H5

```bash
npm --prefix h5 ci
npm --prefix h5 run build:mp-weixin
```

构建成功后，在微信开发者工具中导入整个 `h5/dist/build/mp-weixin/` 目录。仓库的微信配置使用游客占位 AppID，实际项目可在自己的开发环境配置 AppID。

本地预览网页时，运行 `npm --prefix h5 run dev:h5`，打开终端显示的地址。

## 项目结构

| 目录 | 内容 |
| --- | --- |
| [`app/`](app/) | Android 壳、WebView 加载入口和 APK 打包配置 |
| [`h5/src/core/`](h5/src/core/) | 对局模型、单盘结算、累计分、名次和番种文案 |
| [`h5/src/android/`](h5/src/android/) | 安卓专用输入组件、历史列表和存档校验 |
| [`h5/src/adapters/`](h5/src/adapters/) | 本地存储、导航和语言偏好 |
| [`h5/src/pages/`](h5/src/pages/) 与 [`h5/src/components/`](h5/src/components/) | 首页、计分页、历史对局和共用组件 |
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | 独立的牌型规则模块及其测试 |

## 数据与测试

对局名、选手姓名、分数和语言偏好存放在当前客户端。Android、微信小程序和浏览器的存档各自独立，应用没有对局同步服务。公开仓库中的测试使用虚构玩家、构造牌面和模拟存储。

安装前端依赖后，可运行类型检查和回归测试。`test:android` 包含计分规则、输入、存档和历史列表测试。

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
