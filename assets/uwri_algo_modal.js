(function () {
  if (window.__LJGX_UWRI_MODAL_INIT__) return;
  window.__LJGX_UWRI_MODAL_INIT__ = true;

  const DOC_URL = 'data/lj_2d_slim.nc';
  const DOC_NAME = 'LJGX_AI_UWRI_v2.0.nc';
  let overlayEl = null;
  let lastFocused = null;

  function injectStyles() {
    if (document.getElementById('uwri-algo-modal-css')) return;
    const style = document.createElement('style');
    style.id = 'uwri-algo-modal-css';
    style.textContent = `
      .uwri-modal-mask {
        position: fixed;
        inset: 0;
        z-index: 9998;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(5, 14, 28, 0.72);
      }
      .uwri-modal-mask.open { display: flex; }
      .uwri-modal-box {
        width: min(820px, 94vw);
        max-height: 86vh;
        display: flex;
        flex-direction: column;
        border-radius: 16px;
        overflow: hidden;
        background: var(--t-card-bg, #ffffff);
        color: var(--t-ink, #0f172a);
        border: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.12));
        box-shadow: 0 24px 64px rgba(2, 8, 20, 0.45);
        font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif);
      }
      .uwri-modal-hd {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 14px 18px;
        background: var(--t-card-bg-2, #f8fafc);
        border-bottom: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.10));
        flex-shrink: 0;
      }
      .uwri-modal-title-wrap { min-width: 0; }
      .uwri-modal-title {
        margin: 0;
        font-size: 15.5px;
        font-weight: 800;
        color: var(--t-ink, #0f172a);
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .uwri-modal-title .svg-ic { color: var(--t-accent, #0284c7); font-size: 18px; }
      .uwri-modal-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      .uwri-btn-dl {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 6px 12px;
        border-radius: 999px;
        text-decoration: none;
        font-size: 12px;
        font-weight: 700;
        background: var(--t-btn-grad, linear-gradient(135deg, #0b2545, #0284c7));
        color: var(--t-btn-fg, #ffffff);
        white-space: nowrap;
        transition: opacity 0.15s;
      }
      .uwri-btn-dl:hover { opacity: 0.90; }
      .uwri-btn-close {
        width: 32px;
        height: 32px;
        border-radius: 999px;
        border: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.14));
        background: var(--t-card-bg, #ffffff);
        color: var(--t-ink-2, #334155);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        font-size: 16px;
        padding: 0;
      }
      .uwri-btn-close:hover {
        border-color: var(--t-accent, #0284c7);
        color: var(--t-accent, #0284c7);
      }
      .uwri-modal-bd {
        padding: 16px 20px 20px;
        overflow-y: auto;
        font-size: 13px;
        line-height: 1.65;
        color: var(--t-ink-2, #334155);
      }
      .uwri-sec { margin-bottom: 18px; }
      .uwri-sec:last-child { margin-bottom: 0; }
      .uwri-sec h4 {
        margin: 0 0 8px;
        font-size: 14px;
        font-weight: 800;
        color: var(--t-ink, #0f172a);
        display: flex;
        align-items: center;
        gap: 7px;
      }
      .uwri-sec h4::before {
        content: "";
        width: 3.5px;
        height: 14px;
        border-radius: 3px;
        background: var(--t-accent, #0284c7);
      }
      .uwri-eq {
        margin: 8px 0 10px;
        padding: 11px 14px;
        border-radius: 10px;
        background: var(--t-card-bg-2, #f8fafc);
        border: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.10));
        border-left: 3px solid var(--t-accent, #0284c7);
        font-family: "Cambria Math", "Times New Roman", "STSong", serif;
        font-size: 13.5px;
        color: var(--t-ink, #0f172a);
        overflow-x: auto;
        line-height: 1.75;
      }
      .uwri-eq .eq-main { font-weight: 700; font-size: 14.5px; }
      .uwri-eq .eq-note {
        margin-top: 4px;
        font-family: var(--font-sans, "PingFang SC", "Microsoft YaHei", sans-serif);
        font-size: 11.5px;
        color: var(--t-muted, #64748b);
      }
      .uwri-eq code, .uwri-list code, .uwri-tbl code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11.5px;
        padding: 1px 4px;
        border-radius: 4px;
        background: var(--t-accent-soft, rgba(2, 132, 199, 0.10));
        color: var(--t-ink, #0f172a);
      }
      .uwri-grid {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
        margin-top: 8px;
      }
      .uwri-fcard {
        padding: 10px 12px;
        border-radius: 10px;
        background: var(--t-card-bg-2, #f8fafc);
        border: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.08));
      }
      .uwri-fcard strong {
        display: block;
        color: var(--t-ink, #0f172a);
        font-size: 12.5px;
        margin-bottom: 4px;
      }
      .uwri-fcard p {
        margin: 0;
        font-size: 12px;
        color: var(--t-ink-2, #334155);
        line-height: 1.55;
      }
      .uwri-tbl-wrap {
        overflow-x: auto;
        border-radius: 10px;
        border: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.10));
        margin-top: 8px;
      }
      .uwri-tbl {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .uwri-tbl th {
        padding: 8px 10px;
        background: var(--t-th-bg, #f1f5f9);
        color: var(--t-th-fg, #0b2545);
        border-bottom: 1.5px solid var(--t-th-bd, #0b2545);
        text-align: left;
        font-weight: 700;
        white-space: nowrap;
      }
      .uwri-tbl td {
        padding: 7px 10px;
        border-bottom: 1px solid var(--t-card-bd, rgba(15, 23, 42, 0.08));
        color: var(--t-ink-2, #334155);
        vertical-align: top;
      }
      .uwri-tbl tr:last-child td { border-bottom: none; }
      .uwri-lv {
        display: inline-block;
        padding: 1px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        white-space: nowrap;
      }
      .uwri-lv-blue { background: #eff6ff; color: #1d4ed8; }
      .uwri-lv-yellow { background: #fefce8; color: #a16207; }
      .uwri-lv-orange { background: #fff7ed; color: #c2410c; }
      .uwri-lv-red { background: #fef2f2; color: #b91c1c; }
      .uwri-lv-none { background: #f1f5f9; color: #475569; }
      .uwri-list {
        margin: 6px 0 0;
        padding-left: 18px;
        font-size: 12.2px;
      }
      .uwri-list li { margin-bottom: 4px; }
      @media (max-width: 640px) {
        .uwri-modal-mask { padding: 10px; }
        .uwri-modal-hd { padding: 12px 13px; flex-wrap: wrap; }
        .uwri-modal-title { font-size: 14px; }
        .uwri-modal-bd { padding: 12px 13px 16px; font-size: 12.2px; }
        .uwri-grid { grid-template-columns: 1fr; }
      }
    `;
    document.head.appendChild(style);
  }

  function iconMarkup(id) {
    return typeof window.svgIcon === 'function' ? window.svgIcon(id) : '';
  }

  function buildModal() {
    if (overlayEl) return overlayEl;
    injectStyles();

    const mask = document.createElement('div');
    mask.className = 'uwri-modal-mask';
    mask.id = 'uwriAlgoModal';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');
    mask.setAttribute('aria-labelledby', 'uwriAlgoTitle');
    mask.innerHTML = `
      <div class="uwri-modal-box">
        <div class="uwri-modal-hd">
          <div class="uwri-modal-title-wrap">
            <h3 class="uwri-modal-title" id="uwriAlgoTitle">${iconMarkup('ic-doc')}LJGX·AI 城市内涝风险指数（UWRI-v2.0）算法说明</h3>
          </div>
          <div class="uwri-modal-actions">
            <button type="button" class="uwri-btn-close" data-close-uwri-algo aria-label="关闭弹窗">${iconMarkup('ic-close')}</button>
          </div>
        </div>
        <div class="uwri-modal-bd">
          <section class="uwri-sec">
            <h4>一、核心耦合总公式与动态致灾度</h4>
            <div class="uwri-eq">
              <div class="eq-main">UWRI(t, y, x) = 100 × clip( H(t) · M<sub>soil</sub>(t) · T<sub>30m</sub> · S<sub>urb</sub> , 0 , 1 )</div>
              <div class="eq-note">相比 v1.0 线性加权，v2.0 通过非线性幂次饱和与水量平衡递推，解决小雨虚高、缺少管网排水与积水滞后、以及粗分辨率城市/地形低估问题。</div>
            </div>
            <div class="uwri-eq">
              <div><strong>非线性幂次饱和函数：</strong>&phi;(x, x<sub>ref</sub>, &gamma;) = clip( (max(x, 0) / x<sub>ref</sub>)<sup>&gamma;</sup> , 0 , 1.35 )</div>
              <div><strong>动态致灾度：</strong>H(t) = clip( 0.35·&phi;(R<sub>1h</sub>, 38, 1.45) + 0.25·&phi;(R<sub>3h</sub>, 65, 1.35) + 0.15·&phi;(API<sub>t</sub>, 95, 1.25) + 0.25·&phi;(P<sub>t</sub>, 28, 1.20) , 0 , 1.5 )</div>
              <div><strong>前期雨量衰减：</strong>API<sub>t</sub> = 0.88·API<sub>t−1</sub> + R<sub>1h</sub>(t)（支持实况 24 h 雨量初始化 API<sub>0</sub>）</div>
              <div><strong>逐时积水蓄量平衡：</strong>P<sub>t</sub> = max( 0 , P<sub>t−1</sub>·e<sup>−1/3.5</sup> + &Delta;P<sub>t</sub> )，其中超排水能力（Q<sub>eff</sub> &ge; D<sub>eff</sub>）时 &Delta;P<sub>t</sub> = Q<sub>eff</sub> − D<sub>eff</sub>，低于门槛时按 0.28·(Q<sub>eff</sub> − D<sub>eff</sub>) 缓退，D<sub>eff</sub> = C<sub>drain</sub>·(1 − 0.35·B<sub>river</sub>)。</div>
            </div>
          </section>

          <section class="uwri-sec">
            <h4>二、孕灾与承灾物理调节因子</h4>
            <div class="uwri-grid">
              <div class="uwri-fcard">
                <strong>土壤湿润调节 M<sub>soil</sub>(t) ∈ [0.85, 1.18]</strong>
                <p>读取 WRF Noah LSM 表层土壤体积含水量 <code>SMOIS[:,0]</code> 与质地 <code>ISLTYP</code>（查 16 类 <code>SOILPARM.TBL</code> 计算有效饱和度 S<sub>e</sub>），按透水面积占比 (1 − f<sub>imp</sub>) 调节产流能力；同步以 0.35 权重融合显式地表产流增量 <code>ΔSFROFF</code>。</p>
              </div>
              <div class="uwri-fcard">
                <strong>30 m 微地形汇水 T<sub>30m</sub> ∈ [0.60, 1.15]</strong>
                <p>由本地 Copernicus GLO-30 (30 m) DEM 聚合统计每 3 km 格内缓坡滞水占比（坡度 &lt; 5°）、微洼地占比（局部洼深 &gt; 4 m）及 90 分位洼深，缓存为静态 <code>.npz</code> 实现秒级读取。</p>
              </div>
              <div class="uwri-fcard">
                <strong>两江顶托折减 B<sub>river</sub> ∈ [0, 1]</strong>
                <p>基于像元到长江、嘉陵江河道矢量的最近距离（衰减尺度 2.5 km）与低海拔特征（290 m 基准），刻画汛期江水位顶托对沿江管网外排能力的折减（最高折减 35%）。</p>
              </div>
              <div class="uwri-fcard">
                <strong>不透水脆弱性 S<sub>urb</sub> 与排水能力 C<sub>drain</sub></strong>
                <p>融合 MODIS <code>LU_INDEX</code>、42 街镇行政属性（街道 ≥ 0.68、镇 ≥ 0.38）及 12 处重点枢纽高斯暴露核，修正低分辨率城市像元低估。C<sub>drain</sub> 随 f<sub>imp</sub> 在 18.0（城郊）至 24.0 mm/h（核心城区）间连续变化。</p>
              </div>
            </div>
          </section>

          <section class="uwri-sec">
            <h4>三、四级预警阈值与关键参数</h4>
            <div class="uwri-tbl-wrap">
              <table class="uwri-tbl">
                <thead>
                  <tr><th>风险等级</th><th>UWRI 区间</th><th>典型对应情景</th></tr>
                </thead>
                <tbody>
                  <tr><td><span class="uwri-lv uwri-lv-none">无明显风险</span></td><td><code>&lt; 25</code></td><td>弱降水或管网完全可自排</td></tr>
                  <tr><td><span class="uwri-lv uwri-lv-blue">蓝色（一般）</span></td><td><code>25 – 45</code></td><td>中到大雨、局部低洼路段轻度积水</td></tr>
                  <tr><td><span class="uwri-lv uwri-lv-yellow">黄色（较重）</span></td><td><code>45 – 65</code></td><td>短时强降水（约 25–35 mm/h）引发明显路面积水</td></tr>
                  <tr><td><span class="uwri-lv uwri-lv-orange">橙色（严重）</span></td><td><code>65 – 85</code></td><td>连续强降雨超排水阈值，低洼立交滞水显著</td></tr>
                  <tr><td><span class="uwri-lv uwri-lv-red">红色（极重）</span></td><td><code>≥ 85</code></td><td>极端暴雨持续叠加饱和产流或两江顶托</td></tr>
                </tbody>
              </table>
            </div>
            <ul class="uwri-list">
              <li>动力参考尺度与幂指数：<code>R1h: 38 mm/h (1.45)</code>、<code>R3h: 65 mm (1.35)</code>、<code>API: 95 mm (1.25, 衰减 0.88)</code>、<code>P: 28 mm (1.20)</code>；</li>
              <li>产流与退水参数：不透水产流系数 <code>0.90</code>、透水基准 <code>0.22</code>、退水时间常数 <code>τ = 3.5 h</code>；</li>
              <li>合成与实测检验：无雨 <code>0.0</code>、2 mm/h <code>2.4</code>、35 mm/h×3h <code>91.8</code>、65 mm/h×3h <code>100.0</code>；20261225_12z（最大雨量 9.6 mm）最高指数由 v1.0 的 <code>6.0</code> 收敛至 <code>2.1</code>。</li>
            </ul>
          </section>
        </div>
      </div>
    `;

    mask.addEventListener('click', (e) => {
      if (e.target === mask || e.target.closest('[data-close-uwri-algo]')) {
        closeModal();
      }
    });

    document.body.appendChild(mask);
    overlayEl = mask;
    return mask;
  }

  function openModal() {
    const mask = buildModal();
    lastFocused = document.activeElement;
    mask.classList.add('open');
    document.body.style.overflow = 'hidden';
    const closeBtn = mask.querySelector('[data-close-uwri-algo]');
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    if (!overlayEl) return;
    overlayEl.classList.remove('open');
    document.body.style.overflow = '';
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
  }

  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-open-uwri-algo]');
    if (!trigger) return;
    e.preventDefault();
    openModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlayEl && overlayEl.classList.contains('open')) {
      closeModal();
    }
  });

  window.openUwriAlgoModal = openModal;
})();
