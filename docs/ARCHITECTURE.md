# Gossamer 技术架构与渲染设计文档

本文档记录 **Gossamer** 实时柔物物理与着色实验室的整体软件架构、GPGPU 计算管线、物理着色公式、多环境与 AR 管线，以及面向未来 WebGPU/TSL 的扩展规范。

---

## 1. 系统总览与分层架构

Gossamer 采用**单页多模块（SPA）架构**：全站仅维护 1 个 `THREE.WebGLRenderer`（WebGL2、`alpha: true`、`ACESFilmicToneMapping`、`PCFSoftShadowMap`）与 1 个 `THREE.Scene`。四大模拟模块按需**懒加载初始化（Lazy Mount）**，非活跃模块自动隐藏场景节点并跳过 GPGPU 计算 Pass，保证低显存占用与 60FPS 零重建切换。

```mermaid
flowchart TD
  Main["src/main.js (SPA Orchestrator & Zero-GC Loop)"]
  Bus["src/core/lightingBus.js (Shared Uniform Bus)"]
  Env["src/core/environments.js (Studio / Cloud Sky / Cozy Desk / AR)"]
  UI["src/core/uiShell.js (Schema-Driven Glass UI)"]
  Solver["src/core/gpgpuSolver.js (WebGL2 Ping-Pong / WebGPU-Ready Contract)"]

  Main --> Bus
  Main --> Env
  Main --> UI
  Main --> Fur["src/sims/fur (Shells64 + Strands60k + Verlet)"]
  Main --> Cloth["src/sims/cloth (XPBD 96x96 + TearMask + Micro-Fiber)"]
  Main --> Fluid["src/sims/fluid (Bubble NS + Shallow Water Caustics)"]
  Main --> Grass["src/sims/grass (100k Blades + Paint DataTexture)"]

  Bus --> Env
  Bus --> Fur
  Bus --> Cloth
  Bus --> Fluid
  Bus --> Grass

  Fur -.-> Solver
  Cloth -.-> Solver
  Fluid -.-> Solver
```

### 1.1 目录结构

| 路径 | 职责 |
| :--- | :--- |
| `src/main.js` | 单页异步调度器：动态 `import()` 按需拆包、URL 路由、统一 Pointer Raycast 路由、Auto-FPS Guard、Zero-GC 主循环 |
| `src/core/lightingBus.js` | 统一光照/环境/时间/风场与 3D 重力方向（`uGravityDir`）共享 Uniform 总线 |
| `src/core/gravitySensor.js` | 跨平台 3D 重力传感器：移动端 `DeviceOrientationEvent`（含 iOS 授权）+ 桌面端方向键模拟，低通滤波防抖 |
| `src/core/gpgpuSolver.js` | `probeFloatRTTSupport`、`createPingPongTarget`、`createFullscreenPass` 与 Solver 能力描述符 |
| `src/core/environments.js` | Studio / Cloud Sky / Cozy Desk / AR View 四套程序化环境及前端 160×90 轻量 CV 光照与平面估计 |
| `src/core/uiShell.js` | 声明式 Schema 驱动玻璃拟态 UI（左侧竖栏、Works Gallery 卡片墙、顶部居中场景栏、左下工具栏与 Zen 模式、移动端 Bottom Sheet） |
| `src/core/mathUtils.js` | 输入清洗、确定性 PRNG、以及跨模块复用的 Mochi 椭球平滑并集 SDF GLSL（`MOCHI_SDF_GLSL`） |
| `src/sims/fur/*` | Mochi-Puff 基底生物、64 层体积壳 + 6 万发丝、Marschner BSDF 与 128×128 球面弹簧物理 |
| `src/sims/cloth/*` | 96×96 XPBD/Verlet 解算器、含水毛细扩散与湿丝绸耦合、零拉丝撕裂网格、`Push Glass Orb` 与微纤维 BRDF |
| `src/sims/fluid/*` | 球面 Navier-Stokes 肥皂泡 & 14 颗 Plateau 簇 + 256² 浅水 GPU 焦散池 + Zero-GC 窗玻璃表面张力水珠（`Drops`） |
| `src/sims/jelly/*` | Zero-GC 嵌入式 5×5×5 3D 体积笼 XPBD + 极分解形状匹配软体、五官蒙皮同步与半透明凝胶/焦糖布丁着色 |
| `src/sims/grass/*` | 10 万实例化 V 折草叶、256×256 实时笔刷生长/梳理 `DataTexture` 与 512×512 无缝 Sobel 土壤 |

### 1.2 `SimulationModule` 统一生命周期契约

每个模拟模块导出工厂函数，返回遵循同一契约的对象：
- `mount()` / `unmount()`：切换显隐与交互状态；
- `applyEnvironment(envId)` & `getCameraFraming(envId, isMobile, aspect)`：适配微缩桌面（`0.25x` 缩放）与 AR 视距；
- `onParamChange(key, value)` & `uiSchema`：声明式驱动右侧控制面板；
- `onPointerMove/Down/Up(ctx)`：返回 `true` 即消费事件并暂停 `OrbitControls`，实现顺滑的直接物体交互；
- `update(dt, elapsedTime, frameCtx)` & `getShadowProxy()`：步进物理并向环境层输出实时阴影代理。

---

## 2. Fur（混合双管线毛发与 Marschner BSDF）

### 2.1 三层混合渲染（`src/sims/fur/furSystem.js`, `furShaders.js`）

1. **第 0 层 · 程序化基底网格（`blobCreature.js`）**：从 `SphereGeometry(1, 96, 72)` 雕刻梨形脸颊、耳朵与眼窝，烘焙顶点属性 `aFollicleMask`（角膜内为 0，眼周平滑短绒）与 `aGroomTangent`（头顶发旋向下分流并绕眼眶）。
2. **第 1 层 · 64 层实例化体积壳（Volumetric Shells，1 Draw Call）**：
   - 使用 2D **八面体投影 UV（`octahedralUV`）** 替代 3D 笛卡尔体素采样，消除极点扭曲与等高线切片环纹；
   - 随层高 $h \in [0, 1]$ 向低频簇中心聚拢（Clumping）并按圆锥半径 $0.62(1 - \hat{h}^{1.25})$ 进行 Alpha-Test 裁剪，开启 `depthWrite: true` 保证厚实底绒且零透明排序开销。
3. **第 2 层 · 60,000 根 20 段 3D 发丝（Instanced Strands，1 Draw Call）**：
   - 基于基底三角形累积面积 CDF + 二分查找均匀撒点并预计算 420 个发簇质心偏移 `aClumpOffset`；
   - 顶点着色器对三维发丝脊线（含卷曲正余弦）精确求解析导数 $\mathbf{T}_{\text{world}}$，构造相机对齐圆柱公告牌 $\mathbf{R} = \text{normalize}(\mathbf{T}_{\text{world}} \times \mathbf{V}_{\text{view}})$，宽度按 $1 - h^{1.35}$ 收尖；
   - 片元关闭混合（依靠几何收尖 + MSAA 避免未排序透明孔洞），用 $\sqrt{\max(0.18, 1 - 0.82u^2)}$ 赋予圆柱截面明暗。

### 2.2 物理毛发着色（`COMMON_HAIR_BSDF_GLSL`）

Shell 与 Strand 共用同一光照函数：
- **Beer-Lambert 体积自阴影**：$\tau = \frac{(1 - h)(0.45 + 0.55 \cdot \rho)}{\max(0.22, 0.5(\mathbf{N}\cdot\mathbf{L}) + 0.55)}$，直光与高光乘以 $e^{-1.45\tau}$；
- **Marschner 双叶高光（毛鳞片倾角 `shiftTangent`）**：主高光 $R$ 向发根偏 `-0.16`（受抚摸记忆 `combMemory` 增益最高 +35%）；次高光 $TRT$ 向发梢偏 `+0.24`，带色素染色与发丝闪点 `glint`；
- **前向次表面透射（$TT$）**：基于主光和轮廓光逆光散射与菲涅尔边缘光。

### 2.3 GPGPU 球面弹簧物理（`gpuPhysics.js`）
`128×128` Ping-Pong 纹理（`texturePosition` 存位移 `xyz` + 抚摸记忆 `w`；`textureVelocity` 存速度），聚合胡克回复力、切向重力、生物线/角速度二次惯性、3D 伪旋度风场、指针抚摸推力与点击 Boop 径向冲击波；Lite 模式自动退化为 CPU 全局单弹簧向量 `uWebGLInertia`。

---

## 3. Cloth（GPU XPBD/Verlet 薄纱与织物）

### 3.1 多子步 XPBD 与零拉丝实时撕裂（`src/sims/cloth/clothSolver.js`, `clothMesh.js`）

- **浮点精度保障**：优先启用 `FloatType`（`EXT_color_buffer_float`）存储 `posTarget` 与 `velTarget`（`NearestFilter`），无扩展时退化为 `HalfFloatType`；由于速度独立存于 `velTarget` 而非直接相减两帧坐标，彻底避免低速结算时的半浮点量化抖动。
- **单帧 4 阶段 Pass 管线（`96×96` = 9,216 质点）**：
  1. `INTEGRATE_PASS`：保存 $x_n$ 至 `posStartTarget`，积分重力、法向气动风阻/升力、Grab/Wind/Tear 指针力并预测 $\tilde{x}$；锚点（`invMass == 0`）在 `veil` 模式下固定顶边 5 环，在 `cape` 模式下实时乘以 Mochi 的 `uAttachMatrix`。
  2. `CONSTRAINT_PASS`（GPU High 8 次 / Lite 4 次）：过松弛 Jacobi XPBD 求解 4 条结构边 + 4 条对角剪切边 + 4 条 2-hop 弯曲边，每条边均由对称编码的 `tearMask`（`R`=右、`G`=下、`B`=右下、`A`=左下）实时门控。
  3. `COLLIDE_PASS`：地面防穿透 + `cape` 模式下的 Mochi 解析平滑并集椭球 SDF（`evaluateMochiLocalSDF`）法向推离。
  4. `VELOCITY_UPDATE_PASS`：$v_{n+1} = \frac{x_{n+1} - x_n}{\Delta t} e^{-\gamma \Delta t}$。
- **零拉丝撕裂拓扑**：`createTearSafeClothGeometry` 为每个网格单元分配 4 个独立角顶点（共 $95^2 \times 4 = 36{,}100$ 顶点）并绑定 `aCellUV`。顶点着色器校验该格 4 条边框在 `uTearMaskTex` 中的存活状态，任意一边被剪断则将该格坍缩至裁剪空间外，撕口锐利无拉丝；法线差分也基于存活边自适应退化，撕口边缘光照自然不发黑。

### 3.2 湿丝绸耦合与微纤维织物 BRDF（`clothSolver.js`, `clothShaders.js`）
- **毛细含水扩散场（`wetnessTarget` 96×96）**：`Wet Spray` 工具注水后沿完好经纬边做重力偏置毛细扩散（遇撕口截断）并缓慢蒸发；湿区重力放大至最高 `2.35×`、降低风阻并在接近 Mochi SDF / 玻璃 `Push Orb` 时产生表面张力贴肤吸附。
- **湿纤维光学**：采用水膜全内反射近似 $\mathbf{c}_{\text{wet}} = \mathbf{c}_{\text{dry}}^{1+0.85w}(1 - 0.30w)$ 实现湿布变深变浓，同时显著压低粗糙度、减弱绒面 Sheen 并提升透光率。
- **经纬编织与薄纱透光**：程序化高频正交经纬波扰动微法线，并按视角余弦计算光学不透明度：
  $$\alpha_{\text{sheer}} = \text{clamp}\left(1 - u_{\text{sheer}} \cdot (1 - 0.45 \cdot c_{\text{yarn}}) \cdot |\mathbf{N}\cdot\mathbf{V}|^{1.28},\; 0.14,\; 1.0\right)$$
  呈现欧根纱正视通透、褶皱与边缘致密发亮的光学质感。
- **双轴各向异性丝光 + Charlie Sheen 丝绒**：沿经切线 $\mathbf{T}_u$ 与纬切线 $\mathbf{T}_v$ 分别评估 Kajiya-Kay 高光（支持双色闪光真丝），叠加 Charlie Sheen 掠射绒光分布 $D_{\text{Charlie}} = \frac{(2 + 1/\alpha)\sin(\theta_h)^{1/\alpha}}{2\pi}$、薄膜虹彩干涉与背光次表面透射。

---

## 4. Fluid（三模式流体：肥皂泡簇 / 浅水焦散 / 窗玻璃水珠）

### 4.1 Mode A：Gossamer Soap Bubble & Plateau Cluster（`bubbleSolver.js`, `bubbleCluster.js`, `bubbleShaders.js`）
- **多分辨率球面 Navier-Stokes（7 Pass）**：
  - `256×256`（`wrapS = RepeatWrapping` 无缝环绕，南北极平滑阻尼防奇点）维护速度场 `velTarget` 与液膜厚度场 `filmTarget`；
  - `128×128` 半分辨率求解散度与 18 次 Jacobi 压力投影（Lite 10 次），以 1/4 填充率保留清晰彩带旋涡；
  - `ADVECT_FILM` 中加入微弱重力排液（Drainage），使顶部自然变薄呈银白色、下部翻涌厚彩带。
- **Multi-Bubble Plateau 集群（最多 14 颗）**：CPU 轻量求解气泡间柔吸引与拖拽体积守恒合并，并向 `BUBBLE_VERTEX_SHADER` 传入最多 4 个邻近接触弦平面 `uContactPlanes[4]`，将相交球冠平滑压平形成真实 Plateau 交界平膜。
- **物理薄膜干涉着色**：
  取肥皂膜折射率 $n_1 = 1.333$，厚度 $d \in [220, 1150]\text{ nm}$，计算光程差 $\text{OPD} = 2 n_1 d \sqrt{1 - (1 - (\mathbf{N}\cdot\mathbf{V})^2)/n_1^2}$ 及半波相位反转后的 RGB 波长 `[650, 515, 455]` nm 干涉反射率，融合退相干衰减、Schlick Fresnel 与环境反射。

### 4.2 Mode B：Shallow Water & Real-Time GPU Caustics（`waterSolver.js`, `waterShaders.js`）
- **2.5D 浅水波动 PDE（`256×256` RGBA16F，2 substeps/frame）**：`R`=水高、`G`=垂向速度、`B`=波峰泡沫；支持鼠标划水尾迹、随机雨滴、可选边界吸收层，以及与漂浮 Mochi 的环形波纹互动。
- **Evan Wallace 面积比 GPU 折射焦散**：
  每帧将 `128×128` 网格渲染至 `256×256` `causticsRT`（`AdditiveBlending`）。顶点着色器按水面法线与主光方向做 Snell 折射投影至池底，片元利用硬件导数求折射前后微元面积比：
  $$I_{\text{caustic}} = 0.24 \cdot \text{clamp}\left(\frac{\|\partial \mathbf{P}_{\text{old}}/\partial x \times \partial \mathbf{P}_{\text{old}}/\partial y\|}{\|\partial \mathbf{P}_{\text{new}}/\partial x \times \partial \mathbf{P}_{\text{new}}/\partial y\|},\; 0,\; 4.5\right)$$
  池底与水面采样 `uCausticsTex` 时附加微小 RGB 偏移实现色散焦散，水面同时叠加 Beer-Lambert 深度指数吸光、折射、菲涅尔天光反射与波峰泡沫。

### 4.3 Mode C：Rain Drops on Frosted Glass（`dropsSolver.js`, `dropsShaders.js`）
- **Zero-GC CPU 表面张力水珠引擎**：维护 220 颗动态主水珠 + 560 颗静态微尾珠，实现接触角静摩擦滞后（小珠钉住，汇聚超过临界半径后沿 `uGravityDir` 蜿蜒滑落并按体积守恒析出尾珠）、两两融合（$R_{\text{new}} = \sqrt[3]{R_1^3 + R_2^3}$）与合并阻尼颤动。
- **玻璃凝雾与半球透镜着色**：`128×128` `fogData` 动态记录水珠滑落与手指擦拭留下的透明轨道；单次实例化 Draw Call 绘制所有水珠，片元重建半球法线进行倒置景深散景折射、底部月牙聚光焦散与柔和投影。

---

## 5. Jelly（嵌入式 3D 体积笼软体与半透明凝胶光学）

- **Zero-GC 体积笼 XPBD + 极分解形状匹配（`src/sims/jelly/jellySolver.js`）**：
  - 在 Mochi 局部包围盒内构建 `5×5×5`（125 节点）三维网格，结合局部结构/剪切弹簧（传播 Q 弹晃动波）与全局 **Oriented Shape Matching**（5 步四元数极分解提取最优刚体旋转 $\mathbf{R}$），保证任意拉扯摔落零反转、高弹回弹且底部具有盘面粘滞摩擦。
  - 通过预计算的三线性权重驱动 2,451 顶点雕塑网格，并用同一 `samplePoint()` 让眼睛、腮红、鼻子和猫嘴跟随果冻实时形变。
- **凝胶与焦糖布丁着色（`jellyShaders.js`）**：结合径向厚度估算的 Beer-Lambert 吸光、逆光次表面透光（SSS）、沿折射向量步进 2 层的 3D 悬浮微气泡视差、高光湿润清漆，以及 `Caramel Purin` 预设下的程序化波浪流淌焦糖顶盖。

---

## 6. Grass、多环境与 AR 管线

- **Grass（`src/sims/grass/`）**：100,000 根 14 段 V 型折痕实例化草叶（Lite 45k），由 `256×256` RGBA `DataTexture` 编码生长度（R）、梳理方向（GB）与色偏（A）；接入共享 `lightingBus`，支持 Studio / Cloud Sky / Cozy Desk / AR 四套环境光照。
- **Cozy Desk 解析软阴影**：桌面胡桃木 Shader 通过平滑并集椭球光线追踪计算 Mochi 轮廓软阴影，并通过 `uShadowStrength` 按当前活跃模拟模块自动调节强度；移轴景深由顶层 DOM `#tiltshift-overlay`（CSS `backdrop-filter + radial-gradient mask`）零 WebGL 后处理开销实现。
- **AR 轻量前端 CV**：在 `160×90` 离屏 Canvas 上以 10Hz 估计环境主光方向/色温/亮度（过滤中心人像肤色避免色偏），以 0.67Hz 扫描垂直梯度地平线并提取类 FAST 特征点反投影为 3D 点云，全部同步至 `lightingBus` 驱动当前活跃模拟的真实光照融合。

---

## 6. 性能预算与 WebGPU / TSL 演进预留

| 模块 | GPGPU FBO 显存 | 每帧计算 Pass（High / Lite） | 主体 Draw Call |
| :--- | :--- | :--- | :--- |
| **Fur** | ~0.5 MB | 2 / 0 | 2（Shell64 + Strand60k） |
| **Cloth** | ~0.5 MB（Float32） | 11 / 7 | 1（主布料） |
| **Fluid A (Bubble)** | ~2.5 MB | 24 / 16 | 1（泡泡）+ 爆裂粒子 |
| **Fluid B (Basin)** | ~1.3 MB | 3 / 2 | 2（池底 + 水面） |
| **Grass** | ~2.3 MB（土壤 + 生长图） | 0（按笔刷增量上传） | 2（地形 + 100k 草叶） |

### WebGPU / TSL 演进路径
当前所有物理模块均通过 `src/core/gpgpuSolver.js` 暴露统一的 `descriptor`（`backend: 'webgl2-fbo'`）、`step()`、`getStateTextures()` 与 `dispose()` 边界。后续引入 Three.js `WebGPURenderer` + TSL Compute Shader 时：
1. 可将 `clothSolver.js`、`bubbleSolver.js`、`waterSolver.js` 替换为基于 `StorageBuffer` / `StorageTexture` 的 `webgpu-compute` 后端（支持 10 万级 MLS-MPM 3D 液态粒子与布料空间哈希自碰撞）；
2. 渲染层仅依赖输出纹理与 `lightingBus`，可逐步将 GLSL 迁移为 TSL NodeMaterial，同时保留现有 WebGL2 管线作为全浏览器兼容兜底。
