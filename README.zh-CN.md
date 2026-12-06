<div align="center">

<h1>⊞ Gossamer · 游丝</h1>

<p><strong>浏览器端实时 3D 柔物物理与光学着色实验室</strong></p>

<p>
  零外部 3D 模型、零静态贴图资产，100% 程序化构建的 WebGL2 GPGPU + CPU 混合双核柔物模拟实验室，
  涵盖五大触感材质、四套实时场景环境与原生中英双语界面。
</p>

<p>
  <a href="https://gossamer-3d.vercel.app/?lang=zh">
    <img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E4%BD%93%E9%AA%8C-gossamer--3d.vercel.app-6366f1?style=for-the-badge" alt="在线体验" />
  </a>
  <img src="https://img.shields.io/badge/Version-3.0.0-111827?style=for-the-badge" alt="Version 3.0.0" />
  <img src="https://img.shields.io/badge/%E5%BC%95%E6%93%8E-WebGL2%20%C2%B7%20GPGPU-0ea5e9?style=for-the-badge" alt="WebGL2 GPGPU" />
  <img src="https://img.shields.io/badge/%E8%B5%84%E4%BA%A7-100%25%20%E7%A8%8B%E5%BA%8F%E5%8C%96-10b981?style=for-the-badge" alt="100% 程序化" />
</p>

<p>
  <strong><a href="https://gossamer-3d.vercel.app/?lang=zh">立即在线体验</a></strong>
  &nbsp;·&nbsp;
  <a href="#五大核心模拟系列">五大模拟</a>
  &nbsp;·&nbsp;
  <a href="#四套场景环境与实景-ar">场景与 AR</a>
  &nbsp;·&nbsp;
  <a href="#快速开始">快速开始</a>
  &nbsp;·&nbsp;
  <a href="./docs/ARCHITECTURE.md">架构文档</a>
  &nbsp;·&nbsp;
  <a href="./README.md">English</a> | <strong>简体中文</strong>
</p>

</div>

---

<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=fur&env=studio&lang=zh"><img src="./docs/screenshots/fur-studio.png" width="49%" alt="麻薯球绒毛 — 64 层体积壳与 6 万根 Marschner 物理发丝" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=jelly&env=highrise&lang=zh"><img src="./docs/screenshots/jelly-purin.png" width="49%" alt="焦糖布丁果冻麻薯 — 3D 体积笼软体物理与微缩黄昏桌景" /></a>
</p>
<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=cloth&env=studio&lang=zh"><img src="./docs/screenshots/cloth-organza.png" width="49%" alt="浸湿欧根纱与真丝织物 — 96x96 Float32 XPBD、毛细浸湿与无拉丝撕裂" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=fluid&env=studio&lang=zh"><img src="./docs/screenshots/fluid-bubbles.png" width="49%" alt="多泡泡 Plateau 集群 — 球面 Navier-Stokes 与肥皂膜薄膜干涉" /></a>
</p>
<p align="center">
  <a href="https://gossamer-3d.vercel.app/?sim=fluid&env=studio&lang=zh"><img src="./docs/screenshots/fluid-caustics.png" width="49%" alt="晶澈浅水池 — 实时 GPU 面积比色散焦散与漂浮麻薯" /></a>
  <a href="https://gossamer-3d.vercel.app/?sim=grass&env=meadow&lang=zh"><img src="./docs/screenshots/grass-meadow.png" width="49%" alt="GPU 草坪画笔 — 晴空云海下的 10 万根 V 型折面草叶" /></a>
</p>

<p align="center">
  <em>点击上方任意实机预览图，即可在 <a href="https://gossamer-3d.vercel.app/?lang=zh">gossamer-3d.vercel.app</a> 中直接进入对应场景交互体验。</em>
</p>

---

## 核心亮点

- **100% 程序化，零外部资产负载** — 所有角色网格、毛囊掩码、织物经纬微法线、Sobel 泥土法线、云海穹顶与黄昏书桌场景均在运行时纯数学生成，无需下载任何 `.glb`、`.hdr` 或外部位图贴图。
- **GPGPU + Zero-GC CPU 混合双核物理** — 将 WebGL2 浮点 Ping-Pong FBO 求解器（`128²` 球面 Verlet 绒毛、`96²` Float32 XPBD 织物与毛细含水扩散、`256²` 球面 Navier-Stokes 与浅水波动方程）与零 GC 分配 CPU 求解器（`5×5×5` 体积笼极分解形状匹配软体、表面张力玻璃雨滴）有机结合。
- **物理启发的实时光学着色** — 涵盖 Marschner / Kajiya-Kay 双叶毛发高光（`R / TRT / TT`）、经纬双轴各向异性丝光与 Charlie Sheen 丝绒、湿纤维全内反射变深、$n = 1.333$ 肥皂膜薄膜干涉、Evan Wallace 面积比 GPU 色散焦散与 Beer-Lambert 次表面凝胶吸光。
- **统一单渲染器交互工作台** — 五大模块共享同一个 `THREE.WebGLRenderer`、统一三点布光与 3D 倾斜重力总线，支持动态 `import()` 按需懒加载、`GPU：高画质 / 轻量模式` 一键切换、作品画廊（`G`）、纯净模式（`Z`）与零刷新中英文切换。

---

## 五大核心模拟系列

| 模块 | 物理求解器 | 渲染与物理光学 | 核心交互与预设 | 在线体验 |
| :--- | :--- | :--- | :--- | :---: |
| **绒毛（Fur）**<br>`麻薯球绒毛` | `128×128` 球面弹簧 Verlet Ping-Pong GPGPU + 角色线/角速度惯性耦合 | 64 层实例化体积壳 + 60,000 根 20 段 3D 圆柱公告牌发丝，Marschner `R / TRT / TT` 高光与 Beer-Lambert 体积自阴影 | 拖拽抚摸梳理（带梳理高光记忆）、点击触发 Boop 冲击波、AR 轻触放置<br>*预设：* `樱花麻薯`、`金毛绒球`、`午夜丝绒`、`抹茶泡芙` | [进入场景](https://gossamer-3d.vercel.app/?sim=fur&env=studio&lang=zh) |
| **织物（Cloth）**<br>`浸湿欧根纱与披风` | `96×96` Float32 XPBD/Verlet（8 子步结构/剪切/弯曲约束 + 解析麻薯 SDF 碰撞）+ `96×96` 含水毛细扩散场 | 每格独立顶点无拉丝撕裂拓扑、湿纤维全内反射变深与透光增强、经纬微法线、双轴丝光、Charlie Sheen 丝绒与薄膜虹彩 | `垂坠轻纱` / `麻薯披风` 切换，`抓扯`、`拂风`、`浸湿喷雾`（贴肤吸附）、`撕裂` 实时剪口、可拖拽 `玻璃推球`<br>*预设：* `蝉翼欧根纱`、`流光真丝`、`午夜丝绒`、`羊绒针织` | [进入场景](https://gossamer-3d.vercel.app/?sim=cloth&env=studio&lang=zh) |
| **流体（Fluid）**<br>`肥皂泡、焦散池与凝雾雨滴` | **肥皂泡：** `256²` 球面 Navier-Stokes（`128²` Jacobi 压力投影）+ 14 颗 Plateau 集群<br>**焦散池：** `256²` 2.5D 浅水波动 PDE<br>**玻璃雨滴：** Zero-GC 表面张力水珠（220 主珠 + 560 尾珠）与体积守恒融合 | **肥皂泡：** 物理肥皂膜薄膜干涉（$n = 1.333$）+ Plateau 接触平膜<br>**焦散池：** Evan Wallace 面积比 GPU 色散焦散 + Beer-Lambert 深度吸光<br>**玻璃雨滴：** 可擦除凝雾层 + 半球倒置透镜折射与底部月牙焦散 | 泡泡搅涡、拖拽融合、双击戳破；水池划水、落雨与漂浮麻薯拍水；窗面画水珠、擦雾与倾斜重力导流<br>*预设：* `欧泊肥皂泡`、`多泡泡集群`、`晶澈浅水池`、`雨夜凝雾窗` | [进入场景](https://gossamer-3d.vercel.app/?sim=fluid&env=studio&lang=zh) |
| **果冻（Jelly）**<br>`Q 弹果冻与布丁` | Zero-GC 嵌入式 `5×5×5` 3D 体积笼 XPBD + 5 步四元数极分解刚体朝向形状匹配（Oriented Shape Matching）+ 盘面粘滞弹跳 | 三线性蒙皮同步驱动 2,451 身体顶点与五官，Beer-Lambert 凝胶厚度吸光、逆光次表面透光、2 层视差悬浮微气泡与焦糖流淌顶盖 | 拖拽拉扯耳朵/脸颊、点击弹拍晃动、`高空坠弹`、切换 `陶瓷甜品碟`、倾斜重力摇晃<br>*预设：* `焦糖布丁`、`白桃果冻`、`抹茶布丁`、`星光史莱姆` | [进入场景](https://gossamer-3d.vercel.app/?sim=jelly&env=highrise&lang=zh) |
| **草坪（Grass）**<br>`GPU 草坪画笔` | `256×256` 实时笔刷 RGBA `DataTexture`（生长高度、梳理方向与色偏） | 100,000 根 14 段 V 型折面实例化草叶（轻量模式 45k）、近似弧长守恒风弯、程序化 `512×512` 无缝 Sobel 泥土法线 | 左键直接 `种植`、`修剪`、`梳理` 草叶；`Shift + 拖拽` 旋转相机；一键 `清空泥土` / `铺满草地`<br>*预设：* `春日草甸`、`金色麦浪`、`赛博蓝草`、`樱花草坪` | [进入场景](https://gossamer-3d.vercel.app/?sim=grass&env=meadow&lang=zh) |

---

## 四套场景环境与实景 AR

所有模拟模块均接入统一光照总线与实时阴影代理，可在四套风格迥异的程序化环境中无缝切换：

| 场景环境 | URL 参数 | 核心特性 | 在线体验 |
| :--- | :--- | :--- | :---: |
| **暗棚（Studio）** | `?env=studio` | 极暗无影棚背景搭配高对比三点布光，清晰呈现毛发双高光、欧根纱虹彩、肥皂泡薄膜干涉与浅水焦散。 | [体验暗棚](https://gossamer-3d.vercel.app/?sim=fur&env=studio&lang=zh) |
| **云海（Cloud Sky）** | `?env=meadow` | 360° 程序化晴空云海穹顶，配以流动卷云与冷暖天空半球散射环境光。 | [体验云海](https://gossamer-3d.vercel.app/?sim=grass&env=meadow&lang=zh) |
| **微缩桌景（Cozy Desk）** | `?env=highrise` | `0.25×` 微缩黄昏胡桃木书桌场景，桌面支持平滑并集椭球解析软阴影，并以零 WebGL 开销的 CSS 滤镜实现移轴景深。 | [体验微缩桌景](https://gossamer-3d.vercel.app/?sim=jelly&env=highrise&lang=zh) |
| **实景 AR（AR View）** | `?env=ar` | 实时摄像头画面融合前端轻量 `160×90` CV 环境色温/主光方向估计（10 Hz）、地平线与特征点平面检测、镜像/翻转控制与轻触放置。 | [体验实景 AR](https://gossamer-3d.vercel.app/?sim=fur&env=ar&lang=zh) |

> [!TIP]
> **实景 AR** 依赖浏览器摄像头权限（需在 HTTPS 或 `localhost` 下访问）。若设备无摄像头或用户拒绝授权，Gossamer 会自动切换至模拟 AR 房间画面，确保光照估计与放置交互依然可用。

---

## 交互快捷键与 URL 直达参数

### 快捷键与传感器交互

| 操作方式 | 功能说明 |
| :--- | :--- |
| `G` | 打开 / 关闭 **作品画廊（Works Gallery）** 卡片墙 |
| `Z` | 切换 **纯净模式（Zen Mode）**，隐藏全部界面元素沉浸观览 |
| `Esc` | 关闭作品画廊或退出纯净模式 |
| `↑` `↓` `←` `→` *（开启 `重力：开` 后）* | 桌面端平滑倾斜 3D 重力方向（移动端自动接入 `DeviceOrientationEvent` 陀螺仪并兼容 iOS 授权流程） |
| `Shift + 拖拽` *（草坪模块）* | 旋转观察视角（左键直接拖拽用于绘制与梳理草地） |

### URL 查询参数

可通过查询参数精准分享或嵌入任意“模拟模块 + 场景环境 + 物理档位 + 界面语言”组合：

| 参数 | 可选值 | 默认值 |
| :--- | :--- | :--- |
| `sim` | `fur` \| `cloth` \| `fluid` \| `jelly` \| `grass` | `fur` |
| `env` | `studio` \| `meadow` \| `highrise` \| `ar` | `studio` |
| `physics` | `high` \| `lite` *（兼容旧参数 `gpuFur=0` / `mode=webgl`）* | `high` |
| `lang` | `en` \| `zh` *（自动识别浏览器语言并持久化到 `localStorage`）* | 自动检测 |

**直达链接示例：**

- 微缩桌景下的焦糖布丁麻薯：`https://gossamer-3d.vercel.app/?sim=jelly&env=highrise&lang=zh`
- 轻量物理档位的湿薄纱织物：`https://gossamer-3d.vercel.app/?sim=cloth&env=studio&physics=lite&lang=zh`
- 英文界面的 GPU 草坪画笔：`https://gossamer-3d.vercel.app/?sim=grass&env=meadow&lang=en`

---

## 快速开始

### 环境要求

- **Node.js** `20+`
- 支持 **WebGL2** 的现代浏览器（Chrome、Edge、Safari 或 Firefox）

### 本地开发

```bash
git clone https://github.com/RobinSongx/Gossamer.git
cd Gossamer
npm install
npm run dev
```

启动后访问 `http://localhost:3000` 即可体验。

### 生产构建与自托管部署

```bash
npm run lint    # TypeScript 静态类型检查（tsc --noEmit）
npm run build   # 启用按模块动态拆包的生产构建 -> dist/
npm start       # 启动零依赖 Node ESM 静态服务（默认端口 3000，服务 dist/）
```

> [!NOTE]
> `npm run build` 生成的 `dist/` 为纯静态产物，可直接零配置部署至 Vercel、Netlify 或 Cloudflare Pages。如需容器化或 Node 自托管，内置的 `server.js` 提供零第三方依赖的原生 ESM 服务，包含 SPA 路由回退、路径穿越防护与 `/healthz` 健康检查端点。

---

## 系统架构与性能设计

Gossamer 采用**单渲染器 SPA 架构**：全站仅维护 1 个 `THREE.WebGLRenderer` 与 1 个 `THREE.Scene`，五大模拟模块按需懒加载初始化；切离非活跃模块时自动卸载场景节点并跳过全部 GPGPU Pass，兼顾低显存占用与丝滑切换体验。

```mermaid
flowchart TD
  Main["src/main.js (单页调度器与 Zero-GC 主循环)"]
  Bus["src/core/lightingBus.js (光照、风场与重力统一总线)"]
  Gravity["src/core/gravitySensor.js (陀螺仪与方向键重力)"]
  Env["src/core/environments.js (暗棚 / 云海 / 微缩桌景 / AR CV)"]
  UI["src/core/uiShell.js (Schema 驱动玻璃拟态 UI 与双语系统)"]
  Solver["src/core/gpgpuSolver.js (WebGL2 Ping-Pong / WebGPU 预留契约)"]

  Main --> Bus & Gravity & Env & UI
  Main --> Fur["src/sims/fur (64 层体积壳 + 6 万发丝 + 128² Verlet)"]
  Main --> Cloth["src/sims/cloth (96² Float32 XPBD + 毛细浸湿 + 撕裂)"]
  Main --> Fluid["src/sims/fluid (肥皂泡 NS + 浅水焦散 + 玻璃雨滴)"]
  Main --> Jelly["src/sims/jelly (5³ 体积笼 PBD + 极分解形状匹配)"]
  Main --> Grass["src/sims/grass (10 万 V 折草叶 + 实时笔刷)"]

  Gravity --> Bus
  Bus --> Env & Fur & Cloth & Fluid & Jelly & Grass
  Fur & Cloth & Fluid -.-> Solver
```

### 目录结构

```text
Gossamer/
├── index.html                  # 单页应用主入口
├── grass.html                  # 旧路径兼容重定向至 ?sim=grass
├── server.js                   # 零依赖 Node ESM 生产静态服务器（支持 /healthz）
├── style.css                   # 玻璃拟态 UI、纯净模式、画廊弹窗与移动端抽屉样式
├── docs/
│   ├── ARCHITECTURE.md         # 完整技术架构、物理光学公式、FBO 预算与 WebGPU 演进
│   └── screenshots/            # 五大模拟模块实机运行截图
└── src/
    ├── main.js                 # 按需懒加载注册表、统一射线交互路由与主渲染循环
    ├── core/
    │   ├── environments.js     # 四套程序化环境 + 160x90 前端 AR CV 光照/平面估计
    │   ├── gpgpuSolver.js      # 浮点 RTT 能力探测、Ping-Pong FBO 与求解器契约
    │   ├── gravitySensor.js    # 跨平台 3D 重力矢量（陀螺仪 + 桌面方向键）
    │   ├── i18n.js             # 零刷新 EN / 中文双语字典与本地持久化
    │   ├── lightingBus.js      # 共享光照、时间、风场与重力 Uniform 总线
    │   ├── mathUtils.js        # 确定性 PRNG、输入清洗与跨模块复用麻薯 SDF GLSL
    │   └── uiShell.js          # 声明式控制台、作品画廊、纯净模式与移动端 Bottom Sheet
    └── sims/
        ├── fur/                # 麻薯基底几何、64 层体积壳、6 万发丝与球面 Verlet
        ├── cloth/              # Float32 XPBD、毛细含水扩散、无拉丝撕裂拓扑与微纤维 BRDF
        ├── fluid/              # 肥皂泡 NS、14 颗 Plateau 簇、浅水 GPU 焦散与凝雾雨滴
        ├── jelly/              # 5x5x5 体积笼软体、三线性蒙皮同步与凝胶/焦糖布丁着色
        └── grass/              # 10 万实例化草叶、实时笔刷 DataTexture 与 Sobel 泥土法线
```

### 性能与跨端适配

- **浮点精度自动降级**：`probeFloatRTTSupport()` 自动探测设备能力并按 `FloatType`（`EXT_color_buffer_float`）→ `HalfFloatType` → `CPU Lite` 平滑降级，确保桌面独显与移动端浏览器均可流畅交互。
- **高画质 / 轻量模式一键切换**：左下角停靠栏支持随时切换 `GPU：高画质` 与 `轻量模式`，动态调整子步迭代次数与发丝/草叶密度，兼顾流畅帧率与设备续航。
- **面向 WebGPU / TSL 演进预留**：所有物理求解器遵循统一的 `descriptor` / `step()` / `getStateTextures()` / `dispose()` 边界，后续可平滑升级至 Three.js `WebGPURenderer` 与 TSL Compute Shader，同时保留 WebGL2 作为全浏览器兼容兜底。

> [!NOTE]
> 如需深入了解各模块 GLSL 渲染公式（Marschner 双叶高光、XPBD 撕裂掩码、肥皂膜光程差干涉、Evan Wallace 面积比焦散）、Ping-Pong FBO 显存预算及 WebGPU/TSL 迁移路线，请参阅 **[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)**。
