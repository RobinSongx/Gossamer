# Gossamer — Real-Time 3D Soft-Matter GPU Simulation Lab

**Gossamer**（游丝 / 薄纱）是一个零外部 3D 模型与贴图资产、100% 程序化的 WebGL2 / GPGPU 实时柔物物理与光学着色实验室。单页共享同一个 `THREE.WebGLRenderer`、统一三点布光总线、四套程序化环境（含实时 AR 摄像头光照/平面估计）以及玻璃拟态响应式 UI。

---

## 核心模拟系列

| 模块 | 物理求解器（GPGPU） | 渲染与光学特性 | 核心交互 |
| :--- | :--- | :--- | :--- |
| **Fur（绒毛）** | `128×128` 球面弹簧 Verlet Ping-Pong + 角色惯性耦合 | 64 层实例化体积壳 + 60,000 根 20 段 3D 圆柱公告牌发丝 + Marschner/Kajiya-Kay 双高光（R / TRT / TT）+ Beer-Lambert 体积自阴影 | 拖拽抚摸梳理、点击 Boop 冲击波、AR 点击放置 |
| **Cloth（薄纱与织物）** | `96×96` XPBD/Verlet（外力 + 8 子步结构/剪切/弯曲投影 + SDF 碰撞） | 撕裂安全每格独立拓扑（零拉丝）、经纬编织微法线与视角相关薄纱透光、双轴各向异性丝光、Charlie Sheen 丝绒、薄膜虹彩 | `Veil` 挂幕 / `Mochi Cape` 披风切换、Grab 抓扯、Wind 拂风、Tear 实时剪断撕裂 |
| **Fluid（双模式流体）** | **Mode A**：`256×256` 球面 Navier-Stokes（Curl/Vorticity + `128²` Jacobi 压力投影）<br>**Mode B**：`256×256` 2.5D 浅水波纹方程（2 substeps） | **Mode A**：物理肥皂膜薄膜干涉光谱（$n=1.333$）+ 软体球谐晃动 + 爆裂微液滴<br>**Mode B**：Evan Wallace 面积比 GPU 折射焦散（带色散）+ Beer-Lambert 深度吸光 + 浮力 Mochi | 肥皂泡划动搅涡 / 戳动 / 双击爆裂重吹；水池拖拽划水 / 雨滴 / 漂浮 Mochi 拍水 |
| **Grass（草甸绘制）** | `256×256` 实时笔刷 RGBA `DataTexture`（生长高度 + 梳理方向） | 100,000 根 14 段 V 型折痕实例化草叶 + 近似弧长守恒弯曲 + 程序化 512×512 无缝 Sobel 土壤法线 | 左键直接绘制生长、修剪（Mow）与梳理（Comb），Shift+拖拽旋转相机 |

---

## 快速启动

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（默认 http://localhost:3000）
npm run dev

# 3. 静态类型检查与生产构建
npm run lint
npm run build

# 4. 启动零依赖 Node 静态服务（默认服务 dist/）
npm start
```

---

## URL 参数速查

支持通过 URL 查询参数直达任意模块、场景和性能档位：

- **模拟模块**：`?sim=fur` | `?sim=cloth` | `?sim=fluid` | `?sim=grass`
- **场景环境**：`?env=studio`（黑幕棚拍）| `?env=meadow`（360° 蓝天云海 + 镜头光晕）| `?env=highrise`（微缩黄昏书桌 + 移轴景深）| `?env=ar`（实时摄像头 AR）
- **物理档位**：`?physics=high`（默认全量 GPGPU）| `?physics=lite`（或旧兼容参数 `?gpuFur=0`）

示例：`http://localhost:3000/?sim=cloth&env=highrise`

兼容旧草地入口：`./grass.html` 会自动重定向至 `./index.html?sim=grass`。

---

## 架构文档

详细的渲染公式、GPGPU Ping-Pong 纹理布局、Pass 数据流、显存预算与 WebGPU/TSL 演进路径请参阅：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。
