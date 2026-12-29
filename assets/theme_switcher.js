(function () {
  const STORAGE_KEY = 'ljgx-theme';
  const THEMES = [
    { id: 'ocean',   name: '深海气象', sub: '权威午夜蓝', swatch: 'linear-gradient(135deg,#0b2545 50%,#38bdf8 50%)', dot: '#0284c7' },
    { id: 'cyber',   name: '赛博霓虹', sub: '黑曜石青粉', swatch: 'linear-gradient(135deg,#070a14 45%,#00f5ff 70%,#ff2e97 100%)', dot: '#00f5ff' },
    { id: 'aurora',  name: '极光冰晶', sub: '翡翠靛紫',   swatch: 'linear-gradient(135deg,#071e26 45%,#2dd4bf 70%,#a78bfa 100%)', dot: '#2dd4bf' },
    { id: 'amber',   name: '黑金指挥', sub: '应急琥珀金', swatch: 'linear-gradient(135deg,#121215 45%,#f59e0b 75%,#ea580c 100%)', dot: '#f59e0b' },
    { id: 'minimal', name: '纸感极简', sub: '暖米白墨黑', swatch: 'linear-gradient(135deg,#f6f4ef 50%,#18181b 50%)', dot: '#2563eb' },
  ];

  function validTheme(id) {
    return THEMES.some((t) => t.id === id) ? id : 'ocean';
  }

  function currentTheme() {
    try {
      return validTheme(localStorage.getItem(STORAGE_KEY) || 'ocean');
    } catch (_) {
      return 'ocean';
    }
  }

  function broadcastToIframes(theme) {
    document.querySelectorAll('iframe').forEach((fr) => {
      try { fr.contentWindow && fr.contentWindow.postMessage({ type: 'ljgx-theme', theme }, '*'); } catch (_) {}
    });
  }

  function updateWidgets(theme) {
    const t = THEMES.find((x) => x.id === theme) || THEMES[0];
    document.querySelectorAll('.theme-sw-wrap').forEach((w) => {
      const dot = w.querySelector('.theme-sw-dot');
      const lbl = w.querySelector('.theme-sw-lbl');
      if (dot) dot.style.background = t.dot;
      if (lbl) lbl.textContent = t.name;
      const scope = w._pop || w;
      scope.querySelectorAll('.theme-opt').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.themeId === theme);
      });
    });
  }

  function applyTheme(id, persist) {
    const theme = validTheme(id);
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, theme); } catch (_) {}
    }
    updateWidgets(theme);
    broadcastToIframes(theme);
  }

  // 防闪烁：在 <head> 加载阶段立即应用已选主题
  applyTheme(currentTheme(), false);

  function buildWidget(compact) {
    const wrap = document.createElement('div');
    wrap.className = 'theme-sw-wrap';
    const cur = THEMES.find((x) => x.id === currentTheme()) || THEMES[0];
    wrap.innerHTML =
      `<button type="button" class="theme-sw-btn" title="切换界面风格">` +
      `<span class="theme-sw-dot" style="background:${cur.dot}"></span>` +
      (compact ? '' : `<span class="theme-sw-lbl">${cur.name}</span>`) +
      `</button>` +
      `<div class="theme-sw-pop" role="menu">` +
      THEMES.map((t) =>
        `<button type="button" class="theme-opt${t.id === cur.id ? ' active' : ''}" data-theme-id="${t.id}" role="menuitem">` +
        `<span class="theme-chip" style="background:${t.swatch}"></span>` +
        `<span class="theme-meta"><span>${t.name}</span><small>${t.sub}</small></span>` +
        `</button>`
      ).join('') +
      `</div>`;

    const btn = wrap.querySelector('.theme-sw-btn');
    const pop = wrap.querySelector('.theme-sw-pop');
    // 挂到 body 上避免被 .nav-bar / 顶栏 overflow 裁切，并用 fixed + clamp 保证永不越界
    document.body.appendChild(pop);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !pop.classList.contains('open');
      document.querySelectorAll('.theme-sw-pop.open').forEach((p) => p.classList.remove('open'));
      if (!willOpen) return;
      pop.classList.add('open');
      const r = btn.getBoundingClientRect();
      const pw = pop.offsetWidth || 192;
      const ph = pop.offsetHeight || 236;
      const vw = window.innerWidth || document.documentElement.clientWidth;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      // 默认优先右对齐按钮，若左侧空间不足则自动贴左安全边距
      let left = r.right - pw;
      if (left < 10) left = r.left;
      left = Math.min(Math.max(left, 10), Math.max(10, vw - pw - 10));
      let top = r.bottom + 8;
      if (top + ph > vh - 12) top = Math.max(10, r.top - ph - 8);
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    });
    pop.querySelectorAll('.theme-opt').forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        applyTheme(opt.dataset.themeId, true);
        pop.classList.remove('open');
      });
    });
    // 给 wrap 留个引用便于 updateWidgets 同步选中态
    wrap._pop = pop;
    return wrap;
  }

  function mount() {
    const inIframe = (() => { try { return window.self !== window.top; } catch (_) { return true; } })();

    // 1) 桌面端：挂在导航栏 .nav-actions 最左侧
    const navAct = document.querySelector('.nav-actions');
    if (navAct && !navAct.querySelector('.theme-sw-wrap')) {
      navAct.insertBefore(buildWidget(false), navAct.firstChild);
    }

    // 2) 手机端：挂在顶栏 .top-row 右侧（桌面版按钮左旁）
    const topRow = document.querySelector('.top-row');
    if (topRow && !topRow.querySelector('.theme-sw-wrap')) {
      const deskBtn = topRow.querySelector('.desk-btn');
      const box = document.createElement('div');
      box.style.cssText = 'display:flex;align-items:center;gap:6px;flex-shrink:0;';
      if (deskBtn) {
        topRow.insertBefore(box, deskBtn);
        box.appendChild(buildWidget(true));
        box.appendChild(deskBtn);
      }
    }

    // 3) 独立 3D 交互地图：手机顶栏存在时嵌入顶栏右侧（纯色圆点省空间），桌面端挂载轻量悬浮按钮
    if (document.getElementById('layerRail') && !inIframe && !document.querySelector('.map-theme-float')) {
      const mTopLinks = document.querySelector('.m-topbar .mt-links');
      const isNarrow = window.innerWidth <= 720 || document.documentElement.classList.contains('is-mobile');
      if (mTopLinks && isNarrow) {
        mTopLinks.insertBefore(buildWidget(true), mTopLinks.firstChild);
      } else {
        const holder = document.createElement('div');
        holder.className = 'map-theme-float';
        holder.appendChild(buildWidget(false));
        document.body.appendChild(holder);
      }
    }

    // 补发一次主题给 iframe
    document.querySelectorAll('iframe').forEach((fr) => {
      fr.addEventListener('load', () => broadcastToIframes(currentTheme()));
    });
    broadcastToIframes(currentTheme());

    document.addEventListener('click', () => {
      document.querySelectorAll('.theme-sw-pop.open').forEach((p) => p.classList.remove('open'));
    });
    window.addEventListener('scroll', () => {
      document.querySelectorAll('.theme-sw-pop.open').forEach((p) => p.classList.remove('open'));
    }, { passive: true });
  }

  // 接收父页面 postMessage 换肤指令 & 多标签页同步
  window.addEventListener('message', (ev) => {
    const msg = ev && ev.data;
    if (msg && msg.type === 'ljgx-theme' && msg.theme) applyTheme(msg.theme, false);
  });
  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue) applyTheme(ev.newValue, false);
  });

  window.LJGXTheme = { THEMES, applyTheme, currentTheme };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
