// Gossamer — Lightweight Bilingual (EN / 中文) Internationalization Module
// Persists user choice in localStorage, honors ?lang=zh|en, and notifies subscribers live with zero reload.

const STORAGE_KEY = 'gossamer_lang';

const ZH_DICT = {
  // Brand & Gallery
  'Gossamer — 3D Soft-Matter GPU Lab': 'Gossamer — 3D 柔物物理与光学着色实验室',
  'Open Gossamer Works Gallery': '打开 Gossamer 作品画廊',
  'Open Works Gallery (G)': '打开作品画廊 (G)',
  'Gossamer Works Gallery': 'Gossamer 作品画廊',
  'Gossamer · Tactile Soft-Matter Lab': 'Gossamer · 触感柔物实验室',
  'Zero-asset procedural WebGL2 GPGPU & physical optics playground': '零外部资源 · 程序化 WebGL2 GPGPU 物理与光学交互游乐场',
  'Close (Esc)': '关闭 (Esc)',

  // Left Dock & Gallery Simulation Catalog
  'Fur': '绒毛',
  'Cloth': '织物',
  'Fluid': '流体',
  'Jelly': '果冻',
  'Grass': '草坪',
  'Mochi-Puff Fur': '麻薯球绒毛',
  '64 Shells + 60k Strands': '64 层体积壳 + 6 万发丝',
  'Hybrid volumetric shells, 3D cylindrical strands, Marschner BSDF & 128² spherical Verlet physics.':
    '混合体积壳、三维圆柱发丝、Marschner BSDF 与 128² 球面 Verlet 物理。',
  'Wet Organza & Cape': '浸湿欧根纱与披风',
  '96² XPBD + Tear + Wet': '96² XPBD + 撕裂 + 浸湿',
  'Sheer organza & silk micro-fiber BRDF with capillary wetness, tear-safe seams, Push Orb & Mochi cape.':
    '薄纱与丝绸微纤维 BRDF，支持毛细浸湿、无拉丝撕裂、玻璃推球与麻薯披风。',
  'Bubbles, Basin & Rain Drops': '肥皂泡、焦散池与凝雾雨滴',
  'Navier-Stokes + Caustics + Drops': '流体方程 + 焦散 + 雨滴',
  'Thin-film soap bubble clusters, GPU area-ratio water caustics, and surface-tension raindrops on frosted glass.':
    '薄膜干涉多泡泡集群、GPU 面积比浅水焦散与凝雾玻璃表面张力雨滴。',
  'Jelly Mochi & Purin': 'Q 弹果冻与布丁',
  '3D Cage PBD + Gelatin SSS': '3D 体积笼 PBD + 凝胶透光',
  'Q-bounce softbody Mochi pudding with oriented shape matching, backlit translucency, micro-bubbles & caramel glaze.':
    'Q 弹软体麻薯布丁，具备刚体朝向形状匹配、逆光次表面透光、悬浮微气泡与焦糖顶盖。',
  'GPU Meadow Brush': 'GPU 草坪画笔',
  '100k Blades + Live Paint': '10 万草叶 + 实时绘制',
  'Paint, mow, and comb 100,000 V-folded botanical grass blades across seamless Sobel loam soil.':
    '在无缝 Sobel 泥土上实时种植、修剪与梳理 10 万根 V 型折面草叶。',

  // Environments
  'Studio': '暗棚',
  'Black Cyclorama': '极暗影棚',
  'Cloud Sky': '云海',
  'Blue Sky & Clouds': '晴空云海',
  'Cozy Desk': '微缩桌景',
  'Tilt-Shift Dusk View': '黄昏移轴书桌',
  'AR View': '实景 AR',
  'Live Camera': '实时摄像头',

  // Bottom-Left Utility Dock & Zen Mode
  'Zen': '纯净',
  'Zen Mode (Press Z)': '纯净模式 (按 Z)',
  'Toggle Zen Mode (hide UI)': '切换纯净模式（隐藏界面）',
  'Exit Zen (Z)': '退出纯净 (Z)',
  'Tilt Gravity (Mobile Gyro / Desktop Arrow Keys)': '倾斜重力（手机陀螺仪 / 电脑方向键）',
  'Toggle Gyroscope / Arrow-Key Tilt Gravity': '切换陀螺仪 / 方向键倾斜重力',
  'Toggle between GPU Physics High and Lite Mode': '切换 GPU 高画质与轻量模式',
  'Switch Language (English / 中文)': '切换中英文界面 (EN / 中文)',

  // Panel Chrome & Shared Sections
  'Controls': '控制',
  'Collapse': '收起',
  'Expand': '展开',
  'Done': '完成',
  'Lab & Scene': '实验室与场景',
  'Gossamer Controls': 'Gossamer 控制台',
  'Lighting & Wind': '光照与风场',
  'Key Light Color': '主光颜色',
  'Key Light Angle': '主光角度',
  'Key Intensity': '主光强度',
  'Rim Scatter': '轮廓散射',
  'Wind Breeze': '微风风力',

  // AR Camera Section
  'AR Camera Controls': 'AR 相机控制',
  'Ready for AR Camera': 'AR 相机已就绪',
  'Estimating plane from video...': '正在从画面估计平面...',
  'Tap to Place': '轻触放置',
  'Light Est': '光照估计',
  'Reset': '重置',
  'Mirror': '镜像',
  'Flip / Retry Cam': '切换 / 重试相机',
  'Tabletop / Desk': '桌面平面',
  'Floor / Ground': '地面平面',
  'Live Camera Active': '实时摄像头已开启',
  'Requesting camera access...': '正在请求摄像头权限...',
  'Simulated AR Room Feed (Camera API unavailable)': '模拟 AR 房间画面（浏览器不支持相机 API）',
  'Simulated AR Room Feed (Camera permission declined)': '模拟 AR 房间画面（未授予相机权限）',

  // Fur Module
  'Fur & Marschner Shading': '绒毛与 Marschner 着色',
  'Quick Presets': '快捷预设',
  'Sakura Mochi': '樱花麻薯',
  'Golden Fluff': '金毛绒球',
  'Midnight Velvet': '午夜丝绒',
  'Matcha Puff': '抹茶泡芙',
  'Coat Geometry': '毛发几何',
  'Fur Length': '绒毛长度',
  'Fur Density': '绒毛密度',
  'Curl / Waviness': '卷曲波浪',
  'Tuft Clumping': '毛簇聚拢',
  'Marschner Hair Shading': 'Marschner 毛发着色',
  'Root Color': '发根颜色',
  'Tip Color': '发梢颜色',
  'Roughness': '粗糙度',
  'Specular': '高光强度',

  // Cloth Module
  'Cloth & Wet Micro-Fiber': '织物与湿润微纤维',
  'Fabric Presets': '面料预设',
  'Gossamer Organza': '蝉翼欧根纱',
  'Liquid Silk': '流光真丝',
  'Cashmere Knit': '羊绒针织',
  'Form & Interaction': '形态与交互',
  'Veil Curtain': '垂坠轻纱',
  'Mochi Cape': '麻薯披风',
  'Grab': '抓扯',
  'Wind': '拂风',
  'Wet Spray': '浸湿喷雾',
  'Tear': '撕裂',
  'Push Glass Orb': '玻璃推球',
  'Soak Silk': '全浸湿',
  'Dry Cloth': '一键烘干',
  'Release / Pin Top': '松开 / 固定顶边',
  'Reset Cloth': '重置织物',
  'Weave & Wet Micro-Fiber': '编织与湿态光学',
  'Warp Thread': '经线颜色',
  'Weft Thread': '纬线颜色',
  'Sheer Translucency': '轻纱透光率',
  'Charlie Velvet Sheen': '绒面微光',
  'Organza Iridescence': '欧根纱虹彩',
  'Silk Roughness': '丝绸粗糙度',
  'Weave Density': '经纬密度',
  'XPBD Dynamics': 'XPBD 动力学',
  'Stretch Stiffness': '拉伸刚度',
  'Bending Stiffness': '弯曲刚度',
  'Dry Weight': '干布重量',

  // Fluid Module
  'Fluid, Bubbles & Drops': '流体、泡泡与雨滴',
  'Fluid Presets': '流体预设',
  'Opal Soap': '欧泊肥皂泡',
  'Bubble Cluster': '多泡泡集群',
  'Crystal Lagoon': '晶澈浅水池',
  'Rainy Window': '雨夜凝雾窗',
  'Fluid Mode': '流体模式',
  'Bubble': '肥皂泡',
  'Caustics': '焦散水池',
  'Rain Drops': '玻璃雨滴',
  'Cluster': '泡泡集群',
  'Wipe Fog': '擦雾模式',
  'Pop / Blow / Splash': '戳破 / 吹泡 / 溅水',
  'Reset Fluid': '重置流体',
  'Optics & Thin-Film': '光学与薄膜干涉',
  'Surface / Film Tint': '表层 / 液膜色',
  'Deep / Rim Hue': '深水 / 边缘色',
  'Bubble Film Thickness': '液膜厚度',
  'Interference Vividness': '干涉鲜艳度',
  'Basin Caustics Glow': '水池焦散亮度',
  'Rain Drizzle Rate': '降雨密度',
  'Navier-Stokes & Wave Dynamics': '流体与水波动力学',
  'Swirl Vorticity': '旋涡涡量',
  'Fluid Persistence': '液膜流动惯性',
  'Ripple Persistence': '水波余韵',
  'Basin Rain': '水池落雨',
  'Floating Mochi': '漂浮麻薯',

  // Jelly Module
  'Pudding & Jelly Presets': '布丁与果冻预设',
  'Caramel Purin': '焦糖布丁',
  'White Peach': '白桃果冻',
  'Matcha Pudding': '抹茶布丁',
  'Starlight Slime': '星光史莱姆',
  'Playful Actions': '趣味互动',
  'Drop & Bounce': '高空坠弹',
  'Wobble Slap': '弹拍晃动',
  'Dessert Plate': '陶瓷甜品碟',
  'Gelatin & Caramel Optics': '凝胶与焦糖光学',
  'Gelatin Rim': '凝胶透光色',
  'Deep Core': '深层内核色',
  'Caramel Crown Glaze': '焦糖顶盖淋面',
  'Subsurface Glow': '次表面透光',
  'Suspended Bubbles': '悬浮微气泡',
  'Wet Clearcoat': '湿润清漆高光',
  'Softbody PBD Elasticity': '软体 PBD 弹性',
  'Jelly Firmness': '果冻紧实度',
  'Jiggle Persistence': '回弹晃动持久',
  'Floor Bounce': '盘面弹跳',

  // Grass Module
  'GPU Grass Painter': 'GPU 草坪画笔',
  'Meadow Presets': '草地预设',
  'Spring Meadow': '春日草甸',
  'Golden Steppe': '金色麦浪',
  'Cyber Grove': '赛博蓝草',
  'Sakura Lawn': '樱花草坪',
  'Paint Brush': '种植笔刷',
  'Grow': '种植',
  'Mow / Cut': '修剪',
  'Comb': '梳理',
  'Brush Radius': '笔刷半径',
  'Growth Flow Rate': '生长流速',
  'Edge Softness': '边缘羽化',
  'Clear Dirt': '清空泥土',
  'Fill Meadow': '铺满草地',
  'Grass Blades & Shading': '草叶与着色',
  'Blade Height': '草叶高度',
  'Blade Density': '草叶密度',
  'Blade Arch / Droop': '草叶弧度',
  'Specular Sheen': '叶面光泽',

  // HUD Hints & Runtime Statuses
  'AR Active: Tap screen to place Mochi on detected surface · Pet or boop him · Drag to orbit':
    'AR 已激活：轻触画面将麻薯放到检测平面 · 可轻抚或轻戳互动 · 拖拽空白处旋转视角',
  'Drag across Mochi-Puff to pet & comb fur · Click creature to boop · Orbit with mouse':
    '在麻薯球上拖动即可抚摸梳理绒毛 · 点击可弹跳互动 · 拖拽空白处旋转视角',
  'Wet Spray: Drag across fabric to soak silk (heavier, darker, sheerer & clings to curves)':
    '浸湿喷雾：在布面上涂抹浸湿丝绸（变重、变深、变透并贴合曲面）',
  'Tear Mode: Drag across cloth to slice open live seams · Click Reset Cloth to restore':
    '撕裂模式：划过布面即可实时剪开裂口 · 点击「重置织物」一键恢复',
  'Wind Swirl: Sweep cursor across fabric to stir billowing gusts · Drag outside to orbit':
    '拂风模式：划过织物掀起阵风波浪 · 拖拽空白处旋转视角',
  'Push Orb Active: Drag the glass sphere to tent & billow cloth · Drag fabric to grab':
    '玻璃推球已开启：拖动透明玻璃球顶起轻纱 · 拖动布面直接抓扯',
  'Mochi Cape: Spray water for wet cling · Click Mochi to boop · Orbit to inspect drape':
    '麻薯披风：试试浸湿喷雾观察贴合褶皱 · 点击麻薯互动 · 旋转查看垂坠质感',
  'Grab Mode: Drag cloth to pull sheer veil · Try Wet Spray, Push Orb, or Tear':
    '抓扯模式：拖动拉扯轻纱 · 可尝试浸湿喷雾、玻璃推球或实时撕裂',
  'Wipe Fog: Drag across frosted window to clear condensation & push beads · Try Tilt Gravity':
    '擦雾模式：拖动手指擦除玻璃凝雾并推开水珠 · 可开启倾斜重力引导滑落',
  'Rain Drops: Drag glass to draw & merge surface-tension droplets · Enable Tilt Gravity to steer slides':
    '玻璃雨滴：在窗面绘制并融合表面张力水珠 · 开启倾斜重力（方向键/陀螺仪）控制滑落方向',
  'Bubble Cluster: Drag bubbles into each other to merge · Double-click a bubble to pop · Click Blow to spawn':
    '泡泡集群：拖动泡泡互相靠近即可融合 · 双击单颗戳破 · 点击「戳破 / 吹泡」吹出新泡泡',
  'Soap Bubble: Drag to swirl thin-film Navier-Stokes · Click to poke · Double-click to pop':
    '肥皂泡：拖动搅动薄膜干涉流体 · 单击戳动弹振 · 双击戳破化作七彩小泡泡',
  'Caustics Basin: Drag water to carve ripples & GPU caustics · Click floating Mochi to splash':
    '焦散水池：拖动水面激起涟漪与实时焦散 · 点击漂浮麻薯溅起水花',
  'Drag ears or cheeks to stretch Q-bounce Jelly Mochi · Click to slap & wobble · Try Drop & Tilt Gravity':
    '拖拽耳朵或脸颊拉扯 Q 弹果冻麻薯 · 点击弹拍晃动 · 试试高空坠弹与倾斜重力',
  'Left-drag on dirt to paint, mow, or comb grass · Hold Shift + drag (or drag outside) to orbit':
    '左键拖拽泥土种植、修剪或梳理草叶 · 按住 Shift 拖拽（或拖空白处）旋转视角',
  'GPU Physics: High · Full GPGPU resolution & high-iteration solvers':
    'GPU 物理：高画质 · 启用完整 GPGPU 分辨率与高迭代求解器',
  'Lite Mode · Lightweight solvers for maximum battery & frame rate':
    '轻量模式 · 使用轻量求解器以获得更高帧率与更低功耗',
  'Tilt Gravity ON · Tilt phone or press Arrow keys to steer gravity across Cloth & Rain Drops':
    '倾斜重力已开启 · 倾斜手机或按键盘方向键 ↑↓←→ 引导织物、雨滴与果冻的重力方向',
  'Tilt Gravity OFF · Restored downward vertical gravity':
    '倾斜重力已关闭 · 已恢复垂直向下重力',
  'AR Light Estimation ON · Sampling webcam color temperature, key direction & brightness':
    'AR 光照估计已开启 · 实时采样相机色温、主光方向与亮度',
  'AR Light Estimation OFF · Restored neutral studio AR lighting':
    'AR 光照估计已关闭 · 已恢复中性棚拍 AR 光照',
  'Reset AR anchor to center · Tap screen to place on detected surface':
    '已将 AR 锚点重置到中心 · 轻触画面可重新放置到检测平面',
  'Auto-60 FPS Guard: Optimized resolution for smooth playback':
    '自动 60 FPS 守护：已动态优化渲染分辨率以保证流畅体验'
};

function sanitizeLang(val) {
  if (typeof val !== 'string') return null;
  const low = val.trim().toLowerCase();
  if (low === 'zh' || low.startsWith('zh-')) return 'zh';
  if (low === 'en' || low.startsWith('en-')) return 'en';
  return null;
}

function detectInitialLang() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = sanitizeLang(params.get('lang'));
    if (fromUrl) return fromUrl;
  } catch (_e) {
    // Ignore URL errors in restricted contexts
  }
  try {
    const saved = sanitizeLang(window.localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch (_e) {
    // Ignore storage errors in private browsing / iframes
  }
  if (typeof navigator !== 'undefined') {
    const navLang = sanitizeLang(navigator.language || (navigator.languages && navigator.languages[0]));
    if (navLang) return navLang;
  }
  return 'en';
}

let currentLang = detectInitialLang();
const listeners = new Set();

function syncDocumentMeta() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  document.title = tr('Gossamer — 3D Soft-Matter GPU Lab');
}

export function getLang() {
  return currentLang;
}

export function setLang(nextLang) {
  const safe = sanitizeLang(nextLang) || 'en';
  if (safe === currentLang) return currentLang;
  currentLang = safe;
  try {
    window.localStorage.setItem(STORAGE_KEY, currentLang);
  } catch (_e) {
    // Ignore storage quota / privacy errors
  }
  syncDocumentMeta();
  listeners.forEach((cb) => {
    try {
      cb(currentLang);
    } catch (_e) {
      // Keep notifying other subscribers
    }
  });
  return currentLang;
}

export function toggleLang() {
  return setLang(currentLang === 'zh' ? 'en' : 'zh');
}

export function onLangChange(cb) {
  if (typeof cb !== 'function') return () => {};
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function tr(enText) {
  if (currentLang !== 'zh' || typeof enText !== 'string') return enText;
  return ZH_DICT[enText] || enText;
}

export function formatToggle(enLabel, isOn) {
  if (currentLang === 'zh') {
    return `${tr(enLabel)}：${isOn ? '开' : '关'}`;
  }
  return `${enLabel}: ${isOn ? 'ON' : 'OFF'}`;
}

export function formatGpuLabel(isHigh, compact = false) {
  if (currentLang === 'zh') {
    if (isHigh) return 'GPU：高画质';
    return compact ? 'GPU：轻量' : '轻量模式';
  }
  if (isHigh) return 'GPU: High';
  return compact ? 'GPU: Lite' : 'Lite Mode';
}

export function formatTiltLabel(isOn) {
  return currentLang === 'zh'
    ? (isOn ? '重力：开' : '重力：关')
    : (isOn ? 'Tilt: ON' : 'Tilt: OFF');
}

export function formatLoading(simLabel) {
  return currentLang === 'zh'
    ? `正在加载 ${tr(simLabel)}...`
    : `Loading ${simLabel}...`;
}

export function formatARPlane(surfaceType, confPct, featureCount) {
  if (currentLang === 'zh') {
    return {
      text: `${tr(surfaceType)}（置信度 ${confPct}%）`,
      badge: `${featureCount || 0} 特征点`
    };
  }
  return {
    text: `${surfaceType} (${confPct}% conf)`,
    badge: `${featureCount || 0} pts`
  };
}

export function formatARLight(lightInfo) {
  if (lightInfo.isManualReset) {
    return currentLang === 'zh'
      ? { text: '光照估计：关（手动棚拍光）', badge: '手动' }
      : { text: 'Light Est: OFF (Manual Studio Light)', badge: 'MANUAL' };
  }
  const k = lightInfo.kelvin || 5200;
  const lum = lightInfo.luminancePct || 100;
  const ang = Math.round(lightInfo.lightAngle || 0);
  return currentLang === 'zh'
    ? { text: `相机光照：${k}K · ${lum}% · ${ang}°`, badge: lightInfo.keyColor || '#fffdf7' }
    : { text: `Webcam Light: ${k}K · ${lum}% · ${ang}°`, badge: lightInfo.keyColor || '#fffdf7' };
}

export function formatARPlacedHint(surfaceType, depth, confidence) {
  const confPct = Math.round((confidence || 0.9) * 100);
  if (currentLang === 'zh') {
    return `已将麻薯放置到${tr(surfaceType)} · 估计深度 ${depth.toFixed(2)}m（置信度 ${confPct}%）`;
  }
  return `Placed Mochi on ${surfaceType} · Estimated Depth: ${depth.toFixed(2)}m (${confPct}% conf)`;
}

export function formatLangButton() {
  // Show target language clearly so a single glance communicates what clicking switches to
  return currentLang === 'zh' ? 'EN' : '中文';
}

syncDocumentMeta();
