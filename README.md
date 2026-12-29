# 国标麻将计分器

**简体中文** · [English](README.en.md)

用一台 Android 手机记录四人国标麻将（MCR）比赛。每场 16 盘，四家得分、累计和名次同屏显示。支持中英文，离线可用，无需注册。

[**下载 v0.1.8 调试版 APK**](https://github.com/JackieWang61916/mahjong-scorekeeper/releases/download/v0.1.8/mahjong-v0.1.8-debug.apk) · Android 8.0 及以上 · 1.70 MiB · [发布说明](https://github.com/JackieWang61916/mahjong-scorekeeper/releases/tag/v0.1.8) · [历次更新](CHANGELOG.md)

从本仓库的 v0.1.4 升级时，可直接覆盖安装。请勿先卸载应用或清除应用数据。已有导出功能的版本可先将重要对局备份到应用外。

## 从计分到复盘

<table>
  <tr>
    <th width="34%">四家计分</th>
    <th width="34%">番种互斥</th>
    <th width="32%">个人战绩</th>
  </tr>
  <tr>
    <td width="34%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-scoreboard.png"><img src="docs/screenshots/v0.1.8/zh-scoreboard.png" alt="16 盘计分表，四家得分、累计分和排名并排显示" width="100%"></a></td>
    <td width="34%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-fan-check.png"><img src="docs/screenshots/v0.1.8/zh-fan-check.png" alt="全大与大于五同选，灰色删除线标明不计项，共 24 番" width="100%"></a></td>
    <td width="32%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-player-stats.png"><img src="docs/screenshots/v0.1.8/zh-player-stats.png" alt="选手的名次、和牌率、常用番种及同桌交手记录" width="100%"></a></td>
  </tr>
</table>

**开局**　在首页点「新建对局」，填写四名选手姓名，点「开始」。同名选手可以用不同编号区分，改名可沿用原编号。

**录分**　点下一盘的「计分」，选择和牌者和点炮者。自摸时两项选同一人。可以直接填写番数，也可以从 82 个标签中选择番种。灰色删除线代表该标签仅作备注。例如同时选「全大」和「大于五」，只计 24 番。

**结算**　点「确定」后更新累计和排名。点击已记录的盘序可查看牌分、调整及每笔处罚。修改早前的盘次后，后续累计和排名一起重算。点「追分策略」可查看不同和牌方式下反超对手所需的番数。

<table>
  <tr>
    <th width="33%">本盘明细</th>
    <th width="33%">四家走势</th>
    <th width="34%">导入预览</th>
  </tr>
  <tr>
    <td width="33%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-penalties.png"><img src="docs/screenshots/v0.1.8/zh-penalties.png" alt="单列牌分、调整和处罚，处罚负分红色显示" width="100%"></a></td>
    <td width="33%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-score-trend.png"><img src="docs/screenshots/v0.1.8/zh-score-trend.png" alt="16 盘中四名选手逐盘累计分变化" width="100%"></a></td>
    <td width="34%" align="center" valign="middle"><a href="docs/screenshots/v0.1.8/zh-restore.png"><img src="docs/screenshots/v0.1.8/zh-restore.png" alt="导入 JSON 前预览新增和重复对局数量" width="100%"></a></td>
  </tr>
</table>

截图来自 Android 15 模拟器中运行的 v0.1.8，使用虚构对局。点击图片可查看大图。

## v0.1.8 有哪些变化

| 功能 | 操作与结果 |
| --- | --- |
| 计分校验与草稿 | 非荒庄需填写至少 8 番的整数。应用检查番种与和牌方式是否一致，自动暂存未确认的输入。增删不影响小计的备注会保留手填值。 |
| 个人战绩 | 在「历史对局 → 个人战绩」按姓名或编号查询，查看场均分、第一名率、连冠、和牌率、点炮率、常用番种及交手结果。 |
| 分数走势 | 在对局旁点「更多 → 本场分数走势」，逐盘回看累计分。点姓名可突出某位选手的曲线。 |
| 筛选与 Excel | 按姓名、对局名、创建日期和状态筛选。可导出单场、筛选结果或全部对局。报表分列计入和不计的番种，并提供个人战绩、赛事汇总与番种统计。 |
| 备份与恢复 | 在「历史对局 → 数据管理」备份全部对局或导入 JSON。导入前预览数量，相同 ID 不覆盖。每场保留最近 5 份修改前的版本，误删后可从回收站恢复。 |

**换机时请保存 JSON 备份。** Excel 适合查看和统计，JSON 可在新设备恢复对局与草稿。导出的备份不包含回收站和旧版本。

[构建与预览](#构建与预览) · [项目结构](#项目结构) · [数据与测试](#数据与测试) · [全部发布版本](https://github.com/JackieWang61916/mahjong-scorekeeper/releases)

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
| [`h5/packages/rules-core/`](h5/packages/rules-core/) | 计分页和独立牌型模块共用的番种互斥规则、牌型识别及测试 |

## 数据与测试

Android 版将每场对局保存在应用私有目录 `files/matches/`，使用 UTF-8 编码，文件名由顺序号和对局 ID 的摘要组成。可重建的索引只用于查找，旧版本和回收站分别保存在 `files/match-revisions/` 与 `files/match-trash/`。浏览器预览仍使用独立的浏览器存储。应用离线运行，不提供跨设备同步。

如果个别对局文件无法读取，历史页会提示并保留原文件。其余对局仍可查看和单独导出，整表导出会暂停，以免遗漏记录。公开仓库中的测试使用虚构玩家、构造牌面和模拟存储。

安装前端依赖后，可运行类型检查和回归测试。`test:android` 包含计分规则、输入、存档迁移、历史列表与 Excel 导出测试。

```bash
npm --prefix h5 run typecheck
npm --prefix h5 run test:android
```

互斥测试以[番种列表固定版本](https://zh.wikipedia.org/w/index.php?title=%E5%9B%BD%E6%A0%87%E9%BA%BB%E5%B0%86%E7%95%AA%E7%A7%8D%E5%88%97%E8%A1%A8&oldid=96157720)提取的 73 项关系和 2025 年补充细则附件 1 为依据。全大、全小采用互斥口径。覆盖双向选择、三标签顺序、同分冲突、条件计分和手动修正。独立的牌型识别仍只覆盖部分牌型，计分页只复用其中的互斥计算。

牌型规则模块也可以单独测试。

```bash
npm --prefix h5/packages/rules-core ci
npm --prefix h5/packages/rules-core test
```

界面图标来自 [Master Icons](https://github.com/master-co/icons)，授权声明见 [master-icons-LICENSE.txt](h5/src/static/master-icons-LICENSE.txt)。
