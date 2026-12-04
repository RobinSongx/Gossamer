// Gossamer — Unified XSS-Safe Schema-Driven Glassmorphic UI Shell
// Supports:
// 1. Top-left Simulation Lab Switcher (Fur / Cloth / Fluid / Grass)
// 2. Top-center Scene Selection & GPU Physics High/Lite Toggle
// 3. Collapsible side panel on desktop & swipeable Bottom Sheet on mobile
// 4. Schema-driven module controls + shared Lighting/Wind + AR Camera Controls

import { ENVIRONMENT_PRESETS, sanitizeEnvId } from './environments.js';
import { clampNumber, sanitizeHexColor } from './mathUtils.js';
import {
  tr,
  toggleLang,
  onLangChange,
  formatToggle,
  formatGpuLabel,
  formatTiltLabel,
  formatARPlane,
  formatARLight,
  formatLangButton
} from './i18n.js';

export function createUIShell({
  uiContainer,
  simulations,
  activeSimId,
  lightingState,
  gpuHighEnabled,
  onSelectSim,
  onSelectEnv,
  onToggleGpuHigh,
  onToggleTilt,
  onLightingChange,
  onARAction
}) {
  let currentSimId = activeSimId || 'fur';
  let currentEnvId = lightingState.environment || 'studio';
  let isGpuHigh = Boolean(gpuHighEnabled);
  let isTiltActive = false;
  let isZenMode = false;
  let isGalleryOpen = false;

  // =========================================================================
  // 1. TOP-LEFT SIMULATION LAB SWITCHER (#page-nav) + WORKS GALLERY BUTTON
  // =========================================================================
  let pageNav = document.getElementById('page-nav');
  if (!pageNav) {
    pageNav = document.createElement('nav');
    pageNav.id = 'page-nav';
    pageNav.setAttribute('aria-label', 'Simulation Switcher');
    document.body.appendChild(pageNav);
  }
  pageNav.replaceChildren();

  const brandBadge = document.createElement('button');
  brandBadge.type = 'button';
  brandBadge.className = 'brand-pill brand-gallery-btn';
  brandBadge.setAttribute('aria-label', 'Open Gossamer Works Gallery');
  brandBadge.title = 'Open Works Gallery (G)';
  brandBadge.textContent = '⊞ Gossamer';
  pageNav.appendChild(brandBadge);

  const brandDivider = document.createElement('span');
  brandDivider.className = 'scene-nav-divider';
  brandDivider.setAttribute('aria-hidden', 'true');
  pageNav.appendChild(brandDivider);

  const simButtons = {};
  const simLabelRefs = {};
  for (const sim of simulations) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-pill';
    btn.setAttribute('data-sim', sim.id);
    btn.setAttribute('aria-label', tr(sim.label));
    if (sim.id === currentSimId) {
      btn.classList.add('active');
      btn.setAttribute('aria-current', 'page');
    }

    const dot = document.createElement('span');
    dot.className = 'nav-pill-dot';
    if (sim.accentColor) {
      dot.style.background = sim.accentColor;
    }

    const lbl = document.createElement('span');
    lbl.textContent = tr(sim.label);

    btn.appendChild(dot);
    btn.appendChild(lbl);

    btn.addEventListener('click', () => {
      if (sim.id !== currentSimId) {
        onSelectSim(sim.id);
      }
    });

    simButtons[sim.id] = btn;
    simLabelRefs[sim.id] = { btn, lbl, sim };
    pageNav.appendChild(btn);
  }

  // =========================================================================
  // 2. TOP-CENTER SCENE SELECTION BAR (#scene-nav)
  // =========================================================================
  let sceneNav = document.getElementById('scene-nav');
  if (!sceneNav) {
    sceneNav = document.createElement('nav');
    sceneNav.id = 'scene-nav';
    sceneNav.className = 'scene-nav-bar';
    sceneNav.setAttribute('aria-label', 'Scene Selection');
    document.body.appendChild(sceneNav);
  }
  sceneNav.replaceChildren();

  const sceneButtons = {};
  const sceneLabelRefs = {};
  for (const env of ENVIRONMENT_PRESETS) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'scene-pill';
    pill.setAttribute('data-env', env.id);
    pill.setAttribute('aria-label', `${tr(env.name)} · ${tr(env.subtitle)}`);
    const isCur = currentEnvId === env.id;
    pill.classList.toggle('active', isCur);
    pill.setAttribute('aria-selected', String(isCur));

    const dot = document.createElement('span');
    dot.className = 'scene-pill-dot';

    const label = document.createElement('span');
    label.className = 'scene-pill-label';
    label.textContent = tr(env.name);

    pill.appendChild(dot);
    pill.appendChild(label);
    pill.addEventListener('click', () => {
      const safeEnv = sanitizeEnvId(env.id, 'studio');
      onSelectEnv(safeEnv);
    });

    sceneButtons[env.id] = pill;
    sceneLabelRefs[env.id] = { pill, label, env };
    sceneNav.appendChild(pill);
  }

  // Bottom-Left Utility Dock: GPU Physics + Tilt Gravity + Zen Mode + Language Toggle
  let bottomLeftDock = document.getElementById('bottom-left-dock');
  if (!bottomLeftDock) {
    bottomLeftDock = document.createElement('div');
    bottomLeftDock.id = 'bottom-left-dock';
    document.body.appendChild(bottomLeftDock);
  }
  bottomLeftDock.replaceChildren();

  const gpuModePill = document.createElement('button');
  gpuModePill.id = 'gpu-mode-pill';
  gpuModePill.type = 'button';
  gpuModePill.className = 'gpu-mode-pill';

  const gpuModeDot = document.createElement('span');
  gpuModeDot.className = 'scene-pill-dot';

  const gpuModeLabel = document.createElement('span');
  gpuModeLabel.className = 'scene-pill-label';

  gpuModePill.append(gpuModeDot, gpuModeLabel);

  const tiltModePill = document.createElement('button');
  tiltModePill.id = 'tilt-mode-pill';
  tiltModePill.type = 'button';
  tiltModePill.className = 'utility-pill';

  const zenModePill = document.createElement('button');
  zenModePill.id = 'zen-mode-pill';
  zenModePill.type = 'button';
  zenModePill.className = 'utility-pill';

  const langModePill = document.createElement('button');
  langModePill.id = 'lang-mode-pill';
  langModePill.type = 'button';
  langModePill.className = 'utility-pill lang-pill';
  langModePill.addEventListener('click', () => toggleLang());

  bottomLeftDock.append(gpuModePill, tiltModePill, zenModePill, langModePill);

  // Quiet exit pill visible only during Zen Mode
  let zenExitPill = document.getElementById('zen-exit-pill');
  if (!zenExitPill) {
    zenExitPill = document.createElement('button');
    zenExitPill.id = 'zen-exit-pill';
    zenExitPill.type = 'button';
    zenExitPill.textContent = 'Exit Zen (Z)';
    document.body.appendChild(zenExitPill);
  }

  // Works Gallery Modal Overlay (inspired by oimo.io/works tactile showcase)
  let galleryModal = document.getElementById('works-gallery-modal');
  if (!galleryModal) {
    galleryModal = document.createElement('div');
    galleryModal.id = 'works-gallery-modal';
    galleryModal.setAttribute('role', 'dialog');
    galleryModal.setAttribute('aria-modal', 'true');
    galleryModal.setAttribute('aria-label', 'Gossamer Works Gallery');
    document.body.appendChild(galleryModal);
  }
  galleryModal.replaceChildren();

  const galleryCardWrap = document.createElement('div');
  galleryCardWrap.className = 'gallery-panel';

  const galleryHeader = document.createElement('div');
  galleryHeader.className = 'gallery-header';
  const galleryTitleBox = document.createElement('div');
  const galleryHeading = document.createElement('div');
  galleryHeading.className = 'gallery-title';
  galleryHeading.textContent = 'Gossamer · Tactile Soft-Matter Lab';
  const gallerySub = document.createElement('div');
  gallerySub.className = 'gallery-subtitle';
  gallerySub.textContent = 'Zero-asset procedural WebGL2 GPGPU & physical optics playground';
  galleryTitleBox.append(galleryHeading, gallerySub);

  const galleryCloseBtn = document.createElement('button');
  galleryCloseBtn.type = 'button';
  galleryCloseBtn.className = 'ui-toggle-btn';
  galleryCloseBtn.textContent = 'Close (Esc)';
  galleryHeader.append(galleryTitleBox, galleryCloseBtn);

  const galleryGrid = document.createElement('div');
  galleryGrid.className = 'gallery-grid';
  const galleryCardMap = {};
  const galleryCardRefs = [];

  for (const sim of simulations) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'gallery-card';
    card.classList.toggle('active', sim.id === currentSimId);

    const art = document.createElement('div');
    art.className = 'gallery-card-art';
    art.style.background = sim.cardGradient || `linear-gradient(135deg, ${sim.accentColor || '#ff8fb1'} 0%, #1e1b4b 100%)`;

    const badge = document.createElement('span');
    badge.className = 'gallery-card-tag';
    badge.textContent = tr(sim.tag || 'WebGL2');
    art.appendChild(badge);

    const info = document.createElement('div');
    info.className = 'gallery-card-info';
    const nameEl = document.createElement('div');
    nameEl.className = 'gallery-card-name';
    nameEl.textContent = tr(sim.galleryTitle || sim.label);
    const descEl = document.createElement('div');
    descEl.className = 'gallery-card-desc';
    descEl.textContent = tr(sim.description || '');
    info.append(nameEl, descEl);

    card.append(art, info);
    card.addEventListener('click', () => {
      setGalleryOpen(false);
      if (sim.id !== currentSimId) onSelectSim(sim.id);
    });
    galleryCardMap[sim.id] = card;
    galleryCardRefs.push({ badge, nameEl, descEl, sim });
    galleryGrid.appendChild(card);
  }

  galleryCardWrap.append(galleryHeader, galleryGrid);
  galleryModal.appendChild(galleryCardWrap);

  function setGalleryOpen(open) {
    isGalleryOpen = Boolean(open);
    galleryModal.classList.toggle('open', isGalleryOpen);
    document.body.classList.toggle('gallery-open', isGalleryOpen);
  }

  function setZenMode(enabled) {
    isZenMode = Boolean(enabled);
    document.body.classList.toggle('zen-mode', isZenMode);
    if (isZenMode && isGalleryOpen) setGalleryOpen(false);
  }

  brandBadge.addEventListener('click', () => setGalleryOpen(!isGalleryOpen));
  galleryCloseBtn.addEventListener('click', () => setGalleryOpen(false));
  galleryModal.addEventListener('click', (e) => {
    if (e.target === galleryModal) setGalleryOpen(false);
  });
  zenModePill.addEventListener('click', () => setZenMode(true));
  zenExitPill.addEventListener('click', () => setZenMode(false));

  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'z' || e.key === 'Z') {
      setZenMode(!isZenMode);
    } else if (e.key === 'g' || e.key === 'G') {
      setGalleryOpen(!isGalleryOpen);
    } else if (e.key === 'Escape') {
      if (isGalleryOpen) setGalleryOpen(false);
      else if (isZenMode) setZenMode(false);
    }
  });

  // =========================================================================
  // 3. SIDE GLASS CARD / MOBILE BOTTOM SHEET (#ui-root)
  // =========================================================================
  uiContainer.replaceChildren();

  let mobileBackdrop = document.getElementById('mobile-sheet-backdrop');
  if (!mobileBackdrop) {
    mobileBackdrop = document.createElement('div');
    mobileBackdrop.id = 'mobile-sheet-backdrop';
    mobileBackdrop.className = 'mobile-sheet-backdrop';
    mobileBackdrop.setAttribute('aria-hidden', 'true');
    document.body.appendChild(mobileBackdrop);
  }

  let mobileControlsBtn = document.getElementById('mobile-controls-btn');
  if (!mobileControlsBtn) {
    mobileControlsBtn = document.createElement('button');
    mobileControlsBtn.id = 'mobile-controls-btn';
    mobileControlsBtn.type = 'button';
    mobileControlsBtn.className = 'mobile-controls-btn';
    mobileControlsBtn.setAttribute('aria-label', 'Open simulation controls');
    mobileControlsBtn.setAttribute('aria-expanded', 'false');
    document.body.appendChild(mobileControlsBtn);
  }
  mobileControlsBtn.replaceChildren();

  const mobileBtnDot = document.createElement('span');
  mobileBtnDot.className = 'mobile-controls-btn-dot';
  const mobileBtnLabel = document.createElement('span');
  mobileBtnLabel.className = 'mobile-controls-btn-label';
  mobileBtnLabel.textContent = 'Controls';
  const mobileBtnSep = document.createElement('span');
  mobileBtnSep.className = 'mobile-controls-btn-sep';
  mobileBtnSep.setAttribute('aria-hidden', 'true');
  mobileBtnSep.textContent = '·';
  const mobileBtnScene = document.createElement('span');
  mobileBtnScene.className = 'mobile-controls-btn-scene';
  mobileBtnScene.textContent = 'Studio';
  mobileControlsBtn.append(mobileBtnDot, mobileBtnLabel, mobileBtnSep, mobileBtnScene);

  const handleWrap = document.createElement('div');
  handleWrap.className = 'mobile-sheet-handle-wrap';
  handleWrap.setAttribute('aria-hidden', 'true');
  const handleBar = document.createElement('div');
  handleBar.className = 'mobile-sheet-handle';
  handleWrap.appendChild(handleBar);
  uiContainer.appendChild(handleWrap);

  const header = document.createElement('div');
  header.className = 'ui-header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'ui-title-wrap';
  const uiDot = document.createElement('span');
  uiDot.className = 'ui-dot';
  const uiTitle = document.createElement('span');
  uiTitle.className = 'ui-title';
  uiTitle.textContent = 'Gossamer Controls';
  titleWrap.append(uiDot, uiTitle);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'ui-toggle-btn';
  toggleBtn.setAttribute('aria-label', 'Toggle settings panel');

  function isMobileViewport() {
    return window.matchMedia('(max-width: 768px)').matches;
  }

  function syncToggleBtnLabel() {
    if (isMobileViewport()) {
      const isOpen = uiContainer.classList.contains('mobile-sheet-open');
      toggleBtn.textContent = tr(isOpen ? 'Done' : 'Controls');
      toggleBtn.setAttribute('aria-expanded', String(isOpen));
      mobileControlsBtn.setAttribute('aria-expanded', String(isOpen));
    } else {
      const isCollapsed = uiContainer.classList.contains('collapsed');
      toggleBtn.textContent = tr(isCollapsed ? 'Expand' : 'Collapse');
      toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
    }
  }

  function setMobileSheetOpen(open) {
    const isOpen = Boolean(open);
    uiContainer.classList.toggle('mobile-sheet-open', isOpen);
    mobileBackdrop.classList.toggle('active', isOpen);
    document.body.classList.toggle('mobile-sheet-active', isOpen);
    syncToggleBtnLabel();
  }

  syncToggleBtnLabel();

  mobileControlsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMobileSheetOpen(true);
  });
  mobileBackdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    setMobileSheetOpen(false);
  });
  handleWrap.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isMobileViewport()) setMobileSheetOpen(false);
  });

  let touchStartY = null;
  function onSheetTouchStart(e) {
    if (!isMobileViewport()) return;
    if (e.touches && e.touches.length === 1) touchStartY = e.touches[0].clientY;
  }
  function onSheetTouchEnd(e) {
    if (touchStartY === null || !isMobileViewport()) return;
    if (e.changedTouches && e.changedTouches.length === 1) {
      if (e.changedTouches[0].clientY - touchStartY > 36) setMobileSheetOpen(false);
    }
    touchStartY = null;
  }
  handleWrap.addEventListener('touchstart', onSheetTouchStart, { passive: true });
  handleWrap.addEventListener('touchend', onSheetTouchEnd, { passive: true });
  header.addEventListener('touchstart', onSheetTouchStart, { passive: true });
  header.addEventListener('touchend', onSheetTouchEnd, { passive: true });

  window.addEventListener('resize', () => {
    if (!isMobileViewport() && uiContainer.classList.contains('mobile-sheet-open')) {
      setMobileSheetOpen(false);
    } else {
      syncToggleBtnLabel();
    }
  });

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isMobileViewport()) {
      setMobileSheetOpen(!uiContainer.classList.contains('mobile-sheet-open'));
      return;
    }
    const isCollapsed = uiContainer.classList.toggle('collapsed');
    toggleBtn.textContent = tr(isCollapsed ? 'Expand' : 'Collapse');
    toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
  });

  header.addEventListener('click', () => {
    if (isMobileViewport()) return;
    if (uiContainer.classList.contains('collapsed')) {
      uiContainer.classList.remove('collapsed');
      toggleBtn.textContent = tr('Collapse');
      toggleBtn.setAttribute('aria-expanded', 'true');
    }
  });

  header.append(titleWrap, toggleBtn);
  uiContainer.appendChild(header);

  const body = document.createElement('div');
  body.className = 'ui-body';
  uiContainer.appendChild(body);

  function createSection(parent, titleText, extraClass = '') {
    const sec = document.createElement('section');
    sec.className = extraClass ? `ui-section ${extraClass}` : 'ui-section';
    const h = document.createElement('div');
    h.className = 'ui-section-title';
    h.textContent = tr(titleText);
    sec.appendChild(h);
    parent.appendChild(sec);
    return sec;
  }

  // --- Mobile-Only Simulation + Scene Switcher ---
  const mobileNavSection = createSection(body, 'Lab & Scene', 'mobile-scene-section');
  const mobileNavTitleEl = mobileNavSection.querySelector('.ui-section-title');
  const mobileSimGrid = document.createElement('div');
  mobileSimGrid.className = 'preset-grid mobile-scene-grid';
  mobileSimGrid.style.marginBottom = '8px';
  const mobileSimButtons = {};
  const mobileSimLabelRefs = [];
  for (const sim of simulations) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn mobile-scene-btn';
    btn.classList.toggle('active', sim.id === currentSimId);
    const dot = document.createElement('span');
    dot.className = 'scene-pill-dot';
    if (sim.accentColor) dot.style.background = sim.accentColor;
    const lbl = document.createElement('span');
    lbl.className = 'preset-label';
    lbl.textContent = tr(sim.label);
    btn.append(dot, lbl);
    btn.addEventListener('click', () => {
      if (sim.id !== currentSimId) onSelectSim(sim.id);
    });
    mobileSimButtons[sim.id] = btn;
    mobileSimLabelRefs.push({ lbl, sim });
    mobileSimGrid.appendChild(btn);
  }
  mobileNavSection.appendChild(mobileSimGrid);

  const mobileSceneGrid = document.createElement('div');
  mobileSceneGrid.className = 'preset-grid mobile-scene-grid';
  const mobileSceneButtons = {};
  const mobileSceneLabelRefs = [];
  for (const env of ENVIRONMENT_PRESETS) {
    const mBtn = document.createElement('button');
    mBtn.type = 'button';
    mBtn.className = 'preset-btn mobile-scene-btn';
    mBtn.setAttribute('data-env', env.id);
    mBtn.classList.toggle('active', env.id === currentEnvId);
    const mDot = document.createElement('span');
    mDot.className = 'scene-pill-dot';
    const mLabel = document.createElement('span');
    mLabel.className = 'preset-label';
    mLabel.textContent = tr(env.name);
    mBtn.append(mDot, mLabel);
    mBtn.addEventListener('click', () => {
      onSelectEnv(sanitizeEnvId(env.id, 'studio'));
    });
    mobileSceneButtons[env.id] = mBtn;
    mobileSceneLabelRefs.push({ mLabel, env });
    mobileSceneGrid.appendChild(mBtn);
  }
  mobileNavSection.appendChild(mobileSceneGrid);

  const mobileUtilRow = document.createElement('div');
  mobileUtilRow.className = 'action-row';
  mobileUtilRow.style.marginTop = '8px';

  const mobileGpuBtn = document.createElement('button');
  mobileGpuBtn.type = 'button';
  mobileGpuBtn.className = 'action-btn mobile-gpu-btn';
  mobileGpuBtn.addEventListener('click', () => {
    onToggleGpuHigh(!isGpuHigh);
  });

  const mobileTiltBtn = document.createElement('button');
  mobileTiltBtn.type = 'button';
  mobileTiltBtn.className = 'action-btn';
  mobileTiltBtn.addEventListener('click', () => {
    if (onToggleTilt) onToggleTilt(!isTiltActive);
  });

  const mobileLangBtn = document.createElement('button');
  mobileLangBtn.type = 'button';
  mobileLangBtn.className = 'action-btn mobile-lang-btn';
  mobileLangBtn.addEventListener('click', () => toggleLang());

  mobileUtilRow.append(mobileGpuBtn, mobileTiltBtn, mobileLangBtn);
  mobileNavSection.appendChild(mobileUtilRow);

  // --- Dynamic Module Controls Container ---
  const moduleHost = document.createElement('div');
  moduleHost.className = 'ui-module-host';
  body.appendChild(moduleHost);

  // --- Shared Lighting & Wind Section ---
  const lightSection = createSection(body, 'Lighting & Wind');
  const lightSectionTitleEl = lightSection.querySelector('.ui-section-title');
  const sharedSliderRefs = {};
  const sharedColorRefs = {};

  function createSliderControl(parent, stateObj, refMap, item, changeCb) {
    const row = document.createElement('div');
    row.className = 'control-row';

    const labelRow = document.createElement('div');
    labelRow.className = 'control-label-row';

    const lbl = document.createElement('span');
    lbl.className = 'control-label';
    lbl.textContent = tr(item.label);

    const formatFn = item.format || ((v) => Number(v).toFixed(2));
    const valSpan = document.createElement('span');
    valSpan.className = 'control-val';
    valSpan.textContent = formatFn(stateObj[item.key], stateObj);

    labelRow.append(lbl, valSpan);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(item.min);
    input.max = String(item.max);
    input.step = String(item.step);
    input.value = String(stateObj[item.key]);
    input.setAttribute('aria-label', tr(item.label));

    input.addEventListener('input', () => {
      const sanitized = clampNumber(input.value, item.min, item.max, stateObj[item.key]);
      stateObj[item.key] = sanitized;
      valSpan.textContent = formatFn(sanitized, stateObj);
      changeCb(item.key, sanitized);
    });

    row.append(labelRow, input);
    parent.appendChild(row);
    refMap[item.key] = { input, valSpan, formatFn, stateObj, lbl, enLabel: item.label };
  }

  const keyColorCell = document.createElement('label');
  keyColorCell.className = 'color-cell';
  keyColorCell.style.marginBottom = '9px';
  const keyColorSpan = document.createElement('span');
  keyColorSpan.textContent = tr('Key Light Color');
  const keyColorPicker = document.createElement('input');
  keyColorPicker.type = 'color';
  keyColorPicker.value = sanitizeHexColor(lightingState.keyColor, '#fff7ed');
  keyColorPicker.setAttribute('aria-label', tr('Key Light Color'));
  keyColorPicker.addEventListener('input', () => {
    const safeColor = sanitizeHexColor(keyColorPicker.value, lightingState.keyColor || '#fff7ed');
    lightingState.keyColor = safeColor;
    onLightingChange('keyColor', safeColor);
  });
  keyColorCell.append(keyColorSpan, keyColorPicker);
  lightSection.appendChild(keyColorCell);
  sharedColorRefs.keyColor = keyColorPicker;

  const sharedLightSliders = [
    { key: 'lightAngle', label: 'Key Light Angle', min: -180, max: 180, step: 1, format: (v) => `${Math.round(v)}°` },
    { key: 'lightIntensity', label: 'Key Intensity', min: 0.2, max: 2.5, step: 0.05, format: (v) => Number(v).toFixed(2) },
    { key: 'rimIntensity', label: 'Rim Scatter', min: 0.0, max: 2.5, step: 0.05, format: (v) => Number(v).toFixed(2) },
    { key: 'windStrength', label: 'Wind Breeze', min: 0.0, max: 2.5, step: 0.05, format: (v) => Number(v).toFixed(2) }
  ];
  for (const s of sharedLightSliders) {
    createSliderControl(lightSection, lightingState, sharedSliderRefs, s, onLightingChange);
  }

  // --- Shared AR Camera Controls Section ---
  const arSection = createSection(body, 'AR Camera Controls', 'ar-section');
  const arSectionTitleEl = arSection.querySelector('.ui-section-title');
  arSection.style.display = currentEnvId === 'ar' ? 'block' : 'none';

  const arControlsWrap = document.createElement('div');
  arControlsWrap.className = 'ar-controls-wrap';

  const arStatusRow = document.createElement('div');
  arStatusRow.className = 'ar-status-row';
  const arStatusDot = document.createElement('span');
  arStatusDot.className = 'ar-status-dot';
  const arStatusText = document.createElement('span');
  arStatusText.className = 'ar-status-text';
  arStatusText.textContent = 'Ready for AR Camera';
  arStatusRow.append(arStatusDot, arStatusText);
  arControlsWrap.appendChild(arStatusRow);

  const arPlaneRow = document.createElement('div');
  arPlaneRow.className = 'ar-plane-row';
  const arPlaneInfo = document.createElement('div');
  arPlaneInfo.className = 'ar-plane-info';
  const arPlaneDot = document.createElement('span');
  arPlaneDot.className = 'ar-plane-dot';
  const arPlaneText = document.createElement('span');
  arPlaneText.className = 'ar-plane-text';
  arPlaneText.textContent = 'Estimating plane from video...';
  arPlaneInfo.append(arPlaneDot, arPlaneText);
  const arPlaneBadge = document.createElement('span');
  arPlaneBadge.className = 'ar-plane-badge';
  arPlaneBadge.textContent = '0 pts';
  arPlaneRow.append(arPlaneInfo, arPlaneBadge);
  arControlsWrap.appendChild(arPlaneRow);

  const arLightRow = document.createElement('div');
  arLightRow.className = 'ar-plane-row';
  const arLightInfo = document.createElement('div');
  arLightInfo.className = 'ar-plane-info';
  const arLightDot = document.createElement('span');
  arLightDot.className = 'ar-plane-dot';
  arLightDot.style.background = '#fffdf7';
  const arLightText = document.createElement('span');
  arLightText.className = 'ar-plane-text';
  arLightText.textContent = 'Light Est: 5200K · 100% · -32°';
  arLightInfo.append(arLightDot, arLightText);
  const arLightBadge = document.createElement('span');
  arLightBadge.className = 'ar-plane-badge';
  arLightBadge.textContent = '#fffdf7';
  arLightRow.append(arLightInfo, arLightBadge);
  arControlsWrap.appendChild(arLightRow);

  const arActionRow = document.createElement('div');
  arActionRow.className = 'action-row';

  let tapPlaceActive = true;
  const tapPlaceBtn = document.createElement('button');
  tapPlaceBtn.type = 'button';
  tapPlaceBtn.className = 'action-btn active';
  tapPlaceBtn.textContent = formatToggle('Tap to Place', tapPlaceActive);
  tapPlaceBtn.addEventListener('click', () => {
    tapPlaceActive = !tapPlaceActive;
    tapPlaceBtn.textContent = formatToggle('Tap to Place', tapPlaceActive);
    tapPlaceBtn.classList.toggle('active', tapPlaceActive);
    onARAction('arToggleTapPlace', tapPlaceActive);
  });

  let lightEstActive = true;
  const lightEstBtn = document.createElement('button');
  lightEstBtn.type = 'button';
  lightEstBtn.className = 'action-btn active';
  lightEstBtn.textContent = formatToggle('Light Est', lightEstActive);
  lightEstBtn.addEventListener('click', () => {
    lightEstActive = !lightEstActive;
    lightEstBtn.textContent = formatToggle('Light Est', lightEstActive);
    lightEstBtn.classList.toggle('active', lightEstActive);
    onARAction('arToggleLightEst', lightEstActive);
  });

  const resetPosBtn = document.createElement('button');
  resetPosBtn.type = 'button';
  resetPosBtn.className = 'action-btn';
  resetPosBtn.textContent = tr('Reset');
  resetPosBtn.addEventListener('click', () => onARAction('arResetPosition', true));

  arActionRow.append(tapPlaceBtn, lightEstBtn, resetPosBtn);
  arControlsWrap.appendChild(arActionRow);

  const arBtnRow = document.createElement('div');
  arBtnRow.className = 'action-row';
  let isMirroredState = true;
  const mirrorBtn = document.createElement('button');
  mirrorBtn.type = 'button';
  mirrorBtn.className = 'action-btn';
  mirrorBtn.textContent = formatToggle('Mirror', isMirroredState);
  mirrorBtn.addEventListener('click', () => onARAction('arToggleMirror', true));

  const flipBtn = document.createElement('button');
  flipBtn.type = 'button';
  flipBtn.className = 'action-btn';
  flipBtn.textContent = tr('Flip / Retry Cam');
  flipBtn.addEventListener('click', () => onARAction('arFlipCamera', true));

  arBtnRow.append(mirrorBtn, flipBtn);
  arControlsWrap.appendChild(arBtnRow);
  arSection.appendChild(arControlsWrap);

  // =========================================================================
  // 4. MODULE SCHEMA RENDERING & STATE SYNCHRONIZATION
  // =========================================================================
  let moduleSliderRefs = {};
  let moduleColorRefs = {};
  let moduleSegmentedRefs = {};
  let moduleToggleRefs = {};
  let currentModuleState = null;
  let lastModMeta = null;
  let lastModParamChange = null;
  let lastARStatus = { text: 'Ready for AR Camera', isLive: false };
  let lastARPlane = null;
  let lastARLight = null;

  function renderModuleControls(modMeta, modState, onParamChange) {
    moduleHost.replaceChildren();
    moduleSliderRefs = {};
    moduleColorRefs = {};
    moduleSegmentedRefs = {};
    moduleToggleRefs = {};
    currentModuleState = modState;
    lastModMeta = modMeta;
    lastModParamChange = onParamChange;

    uiTitle.textContent = modMeta.panelTitle
      ? tr(modMeta.panelTitle)
      : `${tr(modMeta.label)} ${tr('Controls')}`;

    const sections = modMeta.uiSchema || [];
    for (const secDef of sections) {
      const secEl = createSection(moduleHost, secDef.title);
      for (const item of secDef.items || []) {
        if (item.type === 'presets') {
          const grid = document.createElement('div');
          grid.className = 'preset-grid';
          for (const preset of item.presets) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'preset-btn';

            const pDot = document.createElement('span');
            pDot.className = 'preset-dot';
            const c1 = preset.swatchA || preset.tipColor || '#ffffff';
            const c2 = preset.swatchB || preset.baseColor || '#6366f1';
            pDot.style.background = `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;

            const pLbl = document.createElement('span');
            pLbl.className = 'preset-label';
            pLbl.textContent = tr(preset.name);

            btn.append(pDot, pLbl);
            btn.addEventListener('click', () => {
              Object.keys(preset).forEach((k) => {
                if (k === 'name' || k === 'swatchA' || k === 'swatchB') return;
                modState[k] = preset[k];
                onParamChange(k, preset[k]);
              });
              syncModuleUI();
            });
            grid.appendChild(btn);
          }
          secEl.appendChild(grid);
        } else if (item.type === 'segmented') {
          const row = document.createElement('div');
          row.className = item.compact ? 'mode-row' : 'dpr-selector-row engine-mode-row';
          const btnMap = {};
          for (const opt of item.options) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = item.compact ? 'mode-btn' : 'dpr-pill-btn engine-mode-btn';
            btn.textContent = tr(opt.label);
            const isSel = modState[item.key] === opt.value;
            btn.classList.toggle('active', isSel);
            btn.setAttribute('aria-pressed', String(isSel));
            btn.addEventListener('click', () => {
              if (modState[item.key] === opt.value) return;
              modState[item.key] = opt.value;
              Object.keys(btnMap).forEach((v) => {
                const active = v === String(opt.value);
                btnMap[v].classList.toggle('active', active);
                btnMap[v].setAttribute('aria-pressed', String(active));
              });
              onParamChange(item.key, opt.value);
            });
            btnMap[String(opt.value)] = btn;
            row.appendChild(btn);
          }
          moduleSegmentedRefs[item.key] = { btnMap, stateObj: modState };
          secEl.appendChild(row);
        } else if (item.type === 'slider') {
          createSliderControl(secEl, modState, moduleSliderRefs, item, onParamChange);
        } else if (item.type === 'colorPair') {
          const grid = document.createElement('div');
          grid.className = 'color-grid';
          for (const cItem of item.colors) {
            const cell = document.createElement('label');
            cell.className = 'color-cell';
            const span = document.createElement('span');
            span.textContent = tr(cItem.label);
            const picker = document.createElement('input');
            picker.type = 'color';
            picker.value = sanitizeHexColor(modState[cItem.key], cItem.fallback || '#ff9ec7');
            picker.setAttribute('aria-label', tr(cItem.label));
            picker.addEventListener('input', () => {
              const safe = sanitizeHexColor(picker.value, modState[cItem.key]);
              modState[cItem.key] = safe;
              onParamChange(cItem.key, safe);
            });
            cell.append(span, picker);
            grid.appendChild(cell);
            moduleColorRefs[cItem.key] = picker;
          }
          secEl.appendChild(grid);
        } else if (item.type === 'toggles') {
          const row = document.createElement('div');
          row.className = 'action-row';
          for (const tog of item.toggles) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'action-btn';
            const renderLabel = (val) => formatToggle(tog.label, val);
            btn.textContent = renderLabel(Boolean(modState[tog.key]));
            btn.classList.toggle('active', Boolean(modState[tog.key]));
            btn.addEventListener('click', () => {
              const next = !modState[tog.key];
              modState[tog.key] = next;
              btn.textContent = renderLabel(next);
              btn.classList.toggle('active', next);
              onParamChange(tog.key, next);
            });
            moduleToggleRefs[tog.key] = { btn, renderLabel, stateObj: modState };
            row.appendChild(btn);
          }
          secEl.appendChild(row);
        } else if (item.type === 'actions') {
          const row = document.createElement('div');
          row.className = 'action-row';
          for (const act of item.actions) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'action-btn';
            btn.textContent = tr(act.label);
            btn.addEventListener('click', () => onParamChange(act.action, true));
            row.appendChild(btn);
          }
          secEl.appendChild(row);
        }
      }
    }
  }

  function syncModuleUI() {
    if (!currentModuleState) return;
    Object.keys(moduleSliderRefs).forEach((k) => {
      const ref = moduleSliderRefs[k];
      if (currentModuleState[k] !== undefined) {
        ref.input.value = String(currentModuleState[k]);
        ref.valSpan.textContent = ref.formatFn(currentModuleState[k], currentModuleState);
      }
    });
    Object.keys(moduleColorRefs).forEach((k) => {
      if (currentModuleState[k] !== undefined) {
        moduleColorRefs[k].value = sanitizeHexColor(currentModuleState[k], moduleColorRefs[k].value);
      }
    });
    Object.keys(moduleSegmentedRefs).forEach((k) => {
      const ref = moduleSegmentedRefs[k];
      const cur = String(currentModuleState[k]);
      Object.keys(ref.btnMap).forEach((v) => {
        const active = v === cur;
        ref.btnMap[v].classList.toggle('active', active);
        ref.btnMap[v].setAttribute('aria-pressed', String(active));
      });
    });
    Object.keys(moduleToggleRefs).forEach((k) => {
      const ref = moduleToggleRefs[k];
      const active = Boolean(currentModuleState[k]);
      ref.btn.textContent = ref.renderLabel(active);
      ref.btn.classList.toggle('active', active);
    });
  }

  function syncLightingUI() {
    Object.keys(sharedSliderRefs).forEach((k) => {
      const ref = sharedSliderRefs[k];
      if (lightingState[k] !== undefined) {
        ref.input.value = String(lightingState[k]);
        ref.valSpan.textContent = ref.formatFn(lightingState[k], lightingState);
      }
    });
    if (sharedColorRefs.keyColor && lightingState.keyColor) {
      sharedColorRefs.keyColor.value = sanitizeHexColor(lightingState.keyColor, '#fff7ed');
    }
  }

  function setGpuHighUI(enabled) {
    isGpuHigh = Boolean(enabled);
    gpuModePill.classList.toggle('active', isGpuHigh);
    gpuModePill.setAttribute('aria-pressed', String(isGpuHigh));
    gpuModeLabel.textContent = formatGpuLabel(isGpuHigh, false);
    mobileGpuBtn.classList.toggle('active', isGpuHigh);
    mobileGpuBtn.textContent = formatGpuLabel(isGpuHigh, true);
    syncModuleUI();
  }

  function setTiltUI(enabled) {
    isTiltActive = Boolean(enabled);
    tiltModePill.classList.toggle('active', isTiltActive);
    tiltModePill.textContent = formatTiltLabel(isTiltActive);
    mobileTiltBtn.classList.toggle('active', isTiltActive);
    mobileTiltBtn.textContent = formatTiltLabel(isTiltActive);
  }

  function setARStatus(statusText, isLive) {
    lastARStatus = { text: String(statusText || ''), isLive: Boolean(isLive) };
    arStatusText.textContent = tr(lastARStatus.text);
    arStatusDot.classList.toggle('live', lastARStatus.isLive);
  }

  function setARPlaneStatus(surfaceType, _planeY, confidence, featureCount) {
    const confPct = Math.round((confidence || 0.9) * 100);
    lastARPlane = { surfaceType, confPct, featureCount: featureCount || 0 };
    const formatted = formatARPlane(surfaceType, confPct, lastARPlane.featureCount);
    arPlaneText.textContent = formatted.text;
    arPlaneBadge.textContent = formatted.badge;
  }

  function setARLightStatus(lightInfo) {
    if (!lightInfo) return;
    lastARLight = lightInfo;
    const safeHex = sanitizeHexColor(lightInfo.keyColor, '#fffdf7');
    const formatted = formatARLight(lightInfo);
    if (lightInfo.isManualReset) {
      arLightDot.style.background = '#94a3b8';
      arLightDot.style.boxShadow = 'none';
    } else {
      arLightDot.style.background = safeHex;
      arLightDot.style.boxShadow = `0 0 8px ${safeHex}`;
    }
    arLightText.textContent = formatted.text;
    arLightBadge.textContent = lightInfo.isManualReset ? formatted.badge : safeHex;
    syncLightingUI();
  }

  function setMirrorLabel(isMirrored) {
    isMirroredState = Boolean(isMirrored);
    mirrorBtn.textContent = formatToggle('Mirror', isMirroredState);
  }

  function applyTranslations() {
    brandBadge.setAttribute('aria-label', tr('Open Gossamer Works Gallery'));
    brandBadge.title = tr('Open Works Gallery (G)');

    Object.values(simLabelRefs).forEach(({ btn, lbl, sim }) => {
      lbl.textContent = tr(sim.label);
      btn.setAttribute('aria-label', tr(sim.label));
    });

    Object.values(sceneLabelRefs).forEach(({ pill, label, env }) => {
      label.textContent = tr(env.name);
      pill.setAttribute('aria-label', `${tr(env.name)} · ${tr(env.subtitle)}`);
    });

    gpuModePill.setAttribute('aria-label', tr('Toggle between GPU Physics High and Lite Mode'));
    gpuModeLabel.textContent = formatGpuLabel(isGpuHigh, false);
    mobileGpuBtn.textContent = formatGpuLabel(isGpuHigh, true);

    tiltModePill.setAttribute('aria-label', tr('Toggle Gyroscope / Arrow-Key Tilt Gravity'));
    tiltModePill.title = tr('Tilt Gravity (Mobile Gyro / Desktop Arrow Keys)');
    tiltModePill.textContent = formatTiltLabel(isTiltActive);
    mobileTiltBtn.textContent = formatTiltLabel(isTiltActive);

    zenModePill.setAttribute('aria-label', tr('Toggle Zen Mode (hide UI)'));
    zenModePill.title = tr('Zen Mode (Press Z)');
    zenModePill.textContent = tr('Zen');
    zenExitPill.textContent = tr('Exit Zen (Z)');

    const langLabel = formatLangButton();
    langModePill.textContent = langLabel;
    langModePill.title = tr('Switch Language (English / 中文)');
    langModePill.setAttribute('aria-label', tr('Switch Language (English / 中文)'));
    mobileLangBtn.textContent = langLabel;

    galleryModal.setAttribute('aria-label', tr('Gossamer Works Gallery'));
    galleryHeading.textContent = tr('Gossamer · Tactile Soft-Matter Lab');
    gallerySub.textContent = tr('Zero-asset procedural WebGL2 GPGPU & physical optics playground');
    galleryCloseBtn.textContent = tr('Close (Esc)');
    for (const ref of galleryCardRefs) {
      ref.badge.textContent = tr(ref.sim.tag || 'WebGL2');
      ref.nameEl.textContent = tr(ref.sim.galleryTitle || ref.sim.label);
      ref.descEl.textContent = tr(ref.sim.description || '');
    }

    mobileBtnLabel.textContent = tr('Controls');
    const matchedEnv = ENVIRONMENT_PRESETS.find((e) => e.id === currentEnvId);
    if (matchedEnv) mobileBtnScene.textContent = tr(matchedEnv.name);
    syncToggleBtnLabel();

    if (mobileNavTitleEl) mobileNavTitleEl.textContent = tr('Lab & Scene');
    for (const ref of mobileSimLabelRefs) ref.lbl.textContent = tr(ref.sim.label);
    for (const ref of mobileSceneLabelRefs) ref.mLabel.textContent = tr(ref.env.name);

    if (lightSectionTitleEl) lightSectionTitleEl.textContent = tr('Lighting & Wind');
    keyColorSpan.textContent = tr('Key Light Color');
    keyColorPicker.setAttribute('aria-label', tr('Key Light Color'));
    Object.values(sharedSliderRefs).forEach((ref) => {
      if (ref.lbl) ref.lbl.textContent = tr(ref.enLabel);
      ref.input.setAttribute('aria-label', tr(ref.enLabel));
    });

    if (arSectionTitleEl) arSectionTitleEl.textContent = tr('AR Camera Controls');
    arStatusText.textContent = tr(lastARStatus.text);
    if (lastARPlane) {
      const f = formatARPlane(lastARPlane.surfaceType, lastARPlane.confPct, lastARPlane.featureCount);
      arPlaneText.textContent = f.text;
      arPlaneBadge.textContent = f.badge;
    } else {
      arPlaneText.textContent = tr('Estimating plane from video...');
    }
    if (lastARLight) {
      setARLightStatus(lastARLight);
    } else {
      arLightText.textContent = formatARLight({ kelvin: 5200, luminancePct: 100, lightAngle: -32 }).text;
    }
    tapPlaceBtn.textContent = formatToggle('Tap to Place', tapPlaceActive);
    lightEstBtn.textContent = formatToggle('Light Est', lightEstActive);
    resetPosBtn.textContent = tr('Reset');
    mirrorBtn.textContent = formatToggle('Mirror', isMirroredState);
    flipBtn.textContent = tr('Flip / Retry Cam');

    if (lastModMeta && currentModuleState && lastModParamChange) {
      renderModuleControls(lastModMeta, currentModuleState, lastModParamChange);
      syncModuleUI();
    } else {
      uiTitle.textContent = tr('Gossamer Controls');
    }
  }

  gpuModePill.addEventListener('click', () => {
    onToggleGpuHigh(!isGpuHigh);
  });

  tiltModePill.addEventListener('click', () => {
    if (onToggleTilt) onToggleTilt(!isTiltActive);
  });

  onLangChange(applyTranslations);
  setGpuHighUI(isGpuHigh);
  setTiltUI(false);
  applyTranslations();

  function setActiveSimulationUI(simId) {
    currentSimId = simId;
    document.body.setAttribute('data-sim', simId);
    Object.keys(simButtons).forEach((id) => {
      const active = id === simId;
      simButtons[id].classList.toggle('active', active);
      if (active) simButtons[id].setAttribute('aria-current', 'page');
      else simButtons[id].removeAttribute('aria-current');
    });
    Object.keys(mobileSimButtons).forEach((id) => {
      mobileSimButtons[id].classList.toggle('active', id === simId);
    });
    Object.keys(galleryCardMap).forEach((id) => {
      galleryCardMap[id].classList.toggle('active', id === simId);
    });
  }

  function setActiveEnvironmentUI(envId) {
    const safeId = sanitizeEnvId(envId, 'studio');
    currentEnvId = safeId;
    Object.keys(sceneButtons).forEach((id) => {
      const active = id === safeId;
      sceneButtons[id].classList.toggle('active', active);
      sceneButtons[id].setAttribute('aria-selected', String(active));
    });
    Object.keys(mobileSceneButtons).forEach((id) => {
      mobileSceneButtons[id].classList.toggle('active', id === safeId);
    });
    const matched = ENVIRONMENT_PRESETS.find((e) => e.id === safeId);
    if (matched && mobileBtnScene) mobileBtnScene.textContent = tr(matched.name);
    arSection.style.display = safeId === 'ar' ? 'block' : 'none';
  }

  return {
    renderModuleControls,
    syncModuleUI,
    syncLightingUI,
    setActiveSimulationUI,
    setActiveEnvironmentUI,
    setGpuHighUI,
    setTiltUI,
    setZenMode,
    setGalleryOpen,
    setARStatus,
    setARPlaneStatus,
    setARLightStatus,
    setMirrorLabel
  };
}
