# 国标麻将计分器

`android-wrapper` 是 Android Studio 工程根目录。

- `app/` 包含 Android 外壳和 WebView 入口。
- `h5/src/core/` 管理对局的 JSON 数据模型、盘分结算和排名。它只接收和返回数据，可独立于 Vue 和 uni-app 运行。
- `h5/src/adapters/` 封装本地存储、导航和提示。Android WebView 与微信小程序通过 uni-app 使用各端实现。
- `h5/src/pages/` 和 `h5/src/components/` 是两端共用的页面与组件。
- `h5/packages/rules-core/` 包含可独立测试的麻将规则核心。

## 构建 Android

项目默认使用 Android Studio 中的 **iPhone 18 Pro Max** 竖屏 AVD 预览和验证（Android，1320 × 2868，480 dpi）。

安装 Node.js 和 npm 后，用 Android Studio 打开本目录，选择该设备并运行 `app`。Gradle 会读取 `h5/package-lock.json` 安装依赖并生成 H5，再将产物打进 APK。

```powershell
.\gradlew.bat :app:assembleDebug
```

生成的页面位于 `h5/dist/build/h5/`，需要调整页面时编辑 `h5/src/`。

## 单独调试前端

```powershell
npm --prefix h5 ci
npm --prefix h5 run dev:h5
npm --prefix h5 run typecheck
```

微信小程序可运行 `npm --prefix h5 run build:mp-weixin`，再用微信开发者工具导入 `h5/dist/build/mp-weixin/`。Android 应用将页面加载自 WebView 本地站点，对局数据保存在当前设备。
