# Gossamer — Real-Time 3D Soft-Matter GPU Simulation Lab

**Gossamer**（游丝 / 薄纱）是一个零外部 3D 模型与贴图资产、100% 程序化的 WebGL2 GPGPU + CPU 混合双核实时柔物物理与光学着色实验室。单页按需懒加载五大柔物模拟系列，共享同一个 `THREE.WebGLRenderer`、统一三点布光与陀螺仪重力总线、四套程序化环境（含实时 AR 摄像头光照/平面估计）以及支持 **Works Gallery（`G`）** 与 **Zen 纯净模式（`Z`）** 的玻璃拟态 UI。

---

## 五大核心模拟系列

| 模块 | 物理求解器 | 渲染与光学特性 | 核心交互 |
| :--- | :--- | :--- | :--- |
| **Fur（绒毛）** | `128×128` 球面弹簧 Verlet Ping-Pong + 角色惯性耦合 | 64 层实例化体积壳 + 60,000 根 20 段 3D 圆柱公告牌发丝 + Marschner/Kajiya-Kay 双高光（R / TRT / TT）+ Beer-Lambert 体积自阴影 | 拖拽抚摸梳理、点击 Boop 冲击波、AR 点击放置 |
| **Cloth（湿薄纱与织物）** | `96×96` Float32 XPBD/Verlet（8 子步结构/剪切/弯曲 + SDF 碰撞）+ `96×96` 含水毛细扩散场 | 撕裂安全每格独立拓扑（零拉丝）、湿纤维全内反射变深与透光提升、经纬微法线、双轴各向异性丝光、Charlie Sheen 丝绒、薄膜虹彩 | `Veil` / `Mochi Cape` 切换、Grab 抓扯、Wind 拂风、`Wet Spray` 喷水打湿与贴肤吸附、Tear 实时撕裂、可拖拽 `Push Glass Orb` |
| **Fluid（三模式流体）** | **Bubble / Cluster**：`256²` 球面 Navier-Stokes + 14 颗 Plateau 集群<br>**Basin**：`256²` 2.5D 浅水波纹方程<br>**Rain Drops**：Zero-GC CPU 表面张力水珠与体积守恒合并 | **Bubble**：物理肥皂膜薄膜干涉（$n=1.333$）+ Plateau 接触平膜<br>**Basin**：Evan Wallace 面积比 GPU 色散焦散 + Beer-Lambert 吸光<br>**Drops**：凝雾擦痕 + 半球倒置透镜折射与底部月牙焦散 | 泡泡搅涡 / 拖拽合并 / 双击戳破；水池划水 / 雨滴 / 浮力 Mochi；窗玻璃画水珠 / 擦雾 / 倾斜导流 |
| **Jelly（Q 弹果冻 Mochi）** | Zero-GC 嵌入式 `5×5×5` 3D 体积笼 XPBD + 极分解形状匹配（Oriented Shape Matching）+ 地面弹跳粘滞 | 三线性蒙皮同步驱动 2,451 顶点与五官、Beer-Lambert 凝胶厚度吸光、逆光次表面透光、2 层视差悬浮微气泡与焦糖布丁顶盖（Caramel Glaze） | 拖拽拉扯耳朵/脸颊、点击拍打回弹、`Drop & Bounce` 高空摔落、陀螺仪倾斜摇晃 |
| **Grass（草甸绘制）** | `256×256` 实时笔刷 RGBA `DataTexture`（生长高度 + 梳理方向） | 100,000 根 14 段 V 型折痕实例化草叶 + 近似弧长守恒弯曲 + 程序化 512×512 无缝 Sobel 土壤法线 | 左键直接绘制生长、修剪（Mow）与梳理（Comb），Shift+拖拽旋转相机 |

---

## 快速启动

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（默认 http://localhost:3000）
npm run dev

# 3. 静态类型检查与生产构建（已启用动态 import() 代码分割）
npm run lint
npm run build

# 4. 启动零依赖原生 ESM 静态服务（默认服务 dist/）
npm start
```

---

## 快捷键与 URL 参数速查

- **快捷键**：`G` 打开/关闭 Works Gallery 卡片墙 · `Z` 切换 Zen 纯净模式 · `Esc` 退出弹窗或 Zen 模式 · 开启 `Tilt` 后桌面端可用方向键 `←↑↓→` 倾斜重力（移动端直连陀螺仪）
- **模拟模块**：`?sim=fur` | `?sim=cloth` | `?sim=fluid` | `?sim=jelly` | `?sim=grass`
- **场景环境**：`?env=studio` | `?env=meadow` | `?env=highrise` | `?env=ar`
- **物理档位**：`?physics=high` | `?physics=lite`（兼容旧参数 `?gpuFur=0`）

示例：`http://localhost:3000/?sim=jelly&env=highrise`

---

## 架构文档

详细的混合双核架构、渲染公式、GPGPU Ping-Pong 纹理布局与 WebGPU/TSL 演进路径请参阅：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)。
