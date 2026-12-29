(function () {
  const {
    LEVEL_CN,
    LEVEL_DOT,
    LEVEL_FG,
    LEVEL_BG,
    esc,
    showFileProtocolWarning,
    fetchSummary,
  } = window.LJGXData;

  let ALL_ALERTS = [];
  let DOMAIN_EXTREMES = null;
  let curCat = '';
  let curSort = 'overall_rank';

  function hydrateIcons() {
    document.querySelectorAll('[data-ic]').forEach((el) => {
      el.innerHTML = window.svgIcon(el.dataset.ic);
    });
  }

  function showStatus(kind, msg) {
    const el = document.getElementById('mStatus');
    if (!el) return;
    if (!msg) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="state-banner ${kind}">${window.svgIcon(kind === 'error' ? 'ic-alert' : 'ic-clock')}<span>${esc(msg)}</span></div>`;
  }

  function miniRow(r, valTxt, unitTxt, subTxt, lv) {
    return (
      `<div class="mrow">` +
      `<div class="mleft"><span class="ldot" style="background:${LEVEL_DOT[lv]}"></span>` +
      `<div><div class="mname">${esc(r.name)}</div><div class="msub">${esc(subTxt)}</div></div></div>` +
      `<div class="mright"><span class="mval">${valTxt}<small>${unitTxt}</small></span>` +
      `<span class="ltxt" style="color:${LEVEL_FG[lv]}">${LEVEL_CN[lv]}</span></div>` +
      `</div>`
    );
  }

  function renderStrip(counts, noneLabel) {
    return [
      { k: 'red', l: '红', c: '#dc2626' },
      { k: 'orange', l: '橙', c: '#ea580c' },
      { k: 'yellow', l: '黄', c: '#ca8a04' },
      { k: 'blue', l: '蓝', c: '#2563eb' },
      { k: 'none', l: noneLabel, c: '#475569' },
    ].map((it) => `<div class="lvi"><div class="lvv" style="color:${it.c}">${counts[it.k] || 0}</div><div class="lvk">${it.l}</div></div>`).join('');
  }

  function loadFigure(imgId, skelId, srcUrl) {
    const img = document.getElementById(imgId);
    const skel = document.getElementById(skelId);
    if (!img || !skel) return;
    img.onload = () => {
      img.classList.add('loaded');
      skel.classList.remove('fig-skeleton');
    };
    img.onerror = () => {
      skel.classList.remove('fig-skeleton');
      skel.innerHTML = '<div style="padding:20px;text-align:center;color:#64748b;font-size:12px;">图件加载失败</div>';
    };
    img.src = srcUrl;
  }

  function renderStationList() {
    const kw = (document.getElementById('mSearch').value || '').trim();
    const list = ALL_ALERTS.filter((r) => {
      if (curCat === '__WARN__' && r.overall_level === 'none') return false;
      if (curCat && curCat !== '__WARN__' && r.category !== curCat) return false;
      if (kw && !`${r.name} ${r.category} ${r.main_hazard}`.includes(kw)) return false;
      return true;
    }).sort((a, b) => {
      const diff = Number(b[curSort] || 0) - Number(a[curSort] || 0);
      if (diff !== 0) return diff;
      return Number(b.waterlog_uwri || 0) - Number(a.waterlog_uwri || 0);
    });

    const html = list.map((r) => {
      const lv = r.overall_level || 'none';
      const wlv = r.waterlog_level || 'none';
      const pct = Math.min(Math.max(Number(r.waterlog_uwri || 0), 0), 100);
      const wdir = r.wind_dir_cn ? `（${r.wind_dir_cn}）` : '';
      return (
        `<div class="scard">` +
        `<div class="sc-top">` +
        `<div class="sc-title"><span class="ldot" style="background:${LEVEL_DOT[lv]}"></span>` +
        `<strong>${esc(r.name)}</strong><span class="ctag">${esc(r.category)}</span></div>` +
        `<span class="pill-lv" style="background:${LEVEL_BG[lv]};color:${LEVEL_FG[lv]}">${LEVEL_CN[lv]}</span>` +
        `</div>` +
        `<div class="sc-grid">` +
        `<div><span class="sk">雨量</span><span class="sv">${Number(r.rain_total_mm || 0).toFixed(1)}<small>mm</small></span></div>` +
        `<div><span class="sk">内涝</span><span class="sv">${Number(r.waterlog_uwri || 0).toFixed(1)}</span></div>` +
        `<div><span class="sk">阵风</span><span class="sv">${Number(r.gust_max_ms || 0).toFixed(1)}<small>m/s</small></span></div>` +
        `<div><span class="sk">温度</span><span class="sv">${Number(r.tmax_c || 0).toFixed(1)}<small>℃</small></span></div>` +
        `</div>` +
        `<div class="bar-t"><div class="bar-f" style="width:${pct.toFixed(1)}%;background:${LEVEL_DOT[wlv]}"></div></div>` +
        `<div class="sc-extra">` +
        `<span>最大1h：<strong>${Number(r.rain_1h_max_mm || 0).toFixed(1)} mm</strong></span>` +
        `<span>最大3h：<strong>${Number(r.rain_3h_max_mm || 0).toFixed(1)} mm</strong></span>` +
        `<span>风速：<strong>${Number(r.wind_max_ms || 0).toFixed(1)}${esc(wdir)} m/s</strong></span>` +
        `<span>峰值：<strong>${esc(r.waterlog_peak_bjt)}</strong></span>` +
        `<span style="grid-column:span 2;">主导风险：<strong>${esc(r.main_hazard)}</strong></span>` +
        `</div>` +
        `<div class="sc-expand-hint">${window.svgIcon('ic-chevron-down')}</div>` +
        `</div>`
      );
    }).join('');

    const host = document.getElementById('mList');
    host.innerHTML = html || '<div style="padding:26px;text-align:center;color:#64748b;font-size:12.5px;">暂无匹配点位</div>';
    host.querySelectorAll('.scard').forEach((card) => {
      card.addEventListener('click', () => card.classList.toggle('expanded'));
    });
  }

  function switchTab(tab) {
    document.querySelectorAll('button.tbtn').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === 'pane-' + tab));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindEvents() {
    document.querySelectorAll('button.tbtn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.t));
    });
    document.getElementById('mSearch').addEventListener('input', renderStationList);
    document.querySelectorAll('#mChips .chip').forEach((ch) => {
      ch.addEventListener('click', () => {
        document.querySelectorAll('#mChips .chip').forEach((c) => c.classList.remove('on'));
        ch.classList.add('on');
        curCat = ch.dataset.c || '';
        renderStationList();
      });
    });
    document.querySelectorAll('#mSortChips .sort-chip').forEach((ch) => {
      ch.addEventListener('click', () => {
        document.querySelectorAll('#mSortChips .sort-chip').forEach((c) => c.classList.remove('on'));
        ch.classList.add('on');
        curSort = ch.dataset.s || 'overall_rank';
        renderStationList();
      });
    });
    document.querySelectorAll('.kcell[data-kpi]').forEach((cell) => {
      cell.addEventListener('click', () => {
        const key = cell.dataset.kpi;
        const bar = document.getElementById('mKpiDetail');
        if (!bar || !DOMAIN_EXTREMES || !DOMAIN_EXTREMES[key]) return;
        const wasActive = cell.classList.contains('active');
        document.querySelectorAll('.kcell[data-kpi]').forEach((c) => c.classList.remove('active'));
        if (wasActive) {
          bar.classList.remove('show');
          return;
        }
        cell.classList.add('active');
        const info = DOMAIN_EXTREMES[key];
        const names = { rain: '最大累计雨量', uwri: '最高内涝指数', gust: '最大阵风', temp: '最高温度' };
        let extra = `时刻：${esc(info.time || '--')}`;
        if (key === 'rain' && info.peak_1h_mm !== undefined) extra += `（1h 峰值 ${Number(info.peak_1h_mm).toFixed(1)} mm/h）`;
        if (key === 'gust' && info.wind_dir_cn) extra += ` · ${esc(info.wind_dir_cn)}`;
        bar.innerHTML = `<strong>${names[key]}</strong>：${esc(info.location || '--')} · ${extra}`;
        bar.classList.add('show');
      });
    });
    window.addEventListener('hashchange', applyHashTab);
  }

  function applyHashTab() {
    const h = (location.hash || '').replace('#', '');
    if (['home', 'wl', 'sum', 'st'].includes(h)) switchTab(h);
  }

  function applySummary(payload) {
    const meta = payload.meta || {};
    ALL_ALERTS = Array.isArray(payload.alerts) ? payload.alerts : [];
    DOMAIN_EXTREMES = meta.domain_extremes || null;
    const wlGc = meta.waterlog_grid_counts || { red: 0, orange: 0, yellow: 0, blue: 0, none: 0 };
    const stCnt = meta.level_counts || { red: 0, orange: 0, yellow: 0, blue: 0, none: 0 };
    const nGr = (wlGc.red || 0) + (wlGc.orange || 0) + (wlGc.yellow || 0) + (wlGc.blue || 0) + (wlGc.none || 0);
    const warnCnt = (stCnt.red || 0) + (stCnt.orange || 0) + (stCnt.yellow || 0) + (stCnt.blue || 0);

    document.getElementById('mInit').textContent = `LJGX·AI-Forecast · 起报 ${meta.init_bjt || meta.batch || '--'}`;
    document.getElementById('mRain').textContent = Number(meta.domain_rain_max_mm || 0).toFixed(1);
    document.getElementById('mUwri').textContent = Number(meta.domain_uwri_max || 0).toFixed(1);
    document.getElementById('mGust').textContent = Number(meta.domain_gust_max_ms || 0).toFixed(1);
    document.getElementById('mTemp').textContent = Number(meta.domain_tmax_c || 0).toFixed(1);
    document.getElementById('mValid').textContent = meta.valid_bjt || '--';

    const banner = document.getElementById('mAlertBanner');
    if (warnCnt === 0) {
      banner.innerHTML =
        `<div class="status-bar calm">` +
        `<div class="status-left">${window.svgIcon('ic-shield-check')}<span>当前预报时段无预警，全区气象条件平稳</span></div>` +
        `</div>`;
    } else {
      banner.innerHTML =
        `<a class="status-bar warn" href="#st" id="jumpWarnBtn">` +
        `<div class="status-left">${window.svgIcon('ic-alert')}<span>当前有 ${warnCnt} 个点位触及预警阈值</span></div>` +
        `<span>查看${window.svgIcon('ic-arrow-up-right')}</span>` +
        `</a>`;
      const jb = document.getElementById('jumpWarnBtn');
      if (jb) {
        jb.addEventListener('click', (e) => {
          e.preventDefault();
          curCat = '__WARN__';
          document.querySelectorAll('#mChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.c === '__WARN__'));
          renderStationList();
          switchTab('st');
        });
      }
    }

    document.getElementById('mGridCount').textContent = `共 ${nGr} 格`;
    document.getElementById('mStCount').textContent = `${meta.n_stations || ALL_ALERTS.length} 点位`;
    document.getElementById('mWlGridSub').textContent = `共 ${nGr} 格`;
    document.getElementById('mSumSub').textContent = `共 ${meta.n_stations || ALL_ALERTS.length} 点`;

    const topWl = ALL_ALERTS.slice().sort((a, b) => (b.waterlog_uwri - a.waterlog_uwri) || (b.rain_total_mm - a.rain_total_mm)).slice(0, 5);
    const topRain = ALL_ALERTS.slice().sort((a, b) => (b.rain_total_mm - a.rain_total_mm) || (b.rain_1h_max_mm - a.rain_1h_max_mm)).slice(0, 5);

    document.getElementById('mTopWl').innerHTML = topWl.map((r) =>
      miniRow(r, Number(r.waterlog_uwri || 0).toFixed(1), '分', `峰值 ${r.waterlog_peak_bjt} · 1h ${Number(r.rain_1h_max_mm || 0).toFixed(1)} mm`, r.waterlog_level || 'none')
    ).join('');
    document.getElementById('mTopRain').innerHTML = topRain.map((r) =>
      miniRow(r, Number(r.rain_total_mm || 0).toFixed(1), 'mm', `1h ${Number(r.rain_1h_max_mm || 0).toFixed(1)} mm · 阵风 ${Number(r.gust_max_ms || 0).toFixed(1)} m/s`, r.overall_level || 'none')
    ).join('');

    document.getElementById('mWlStrip').innerHTML = renderStrip(wlGc, '低');
    document.getElementById('mSumStrip').innerHTML = renderStrip(stCnt, '无');

    const ver = encodeURIComponent(meta.batch || Date.now());
    loadFigure('mWlImg', 'mWlSkel', `./data/fig_waterlogging.webp?v=${ver}`);
    loadFigure('mSumImg', 'mSumSkel', `./data/fig_summary.webp?v=${ver}`);

    renderStationList();
  }

  async function init() {
    hydrateIcons();
    showFileProtocolWarning(document.body);
    bindEvents();
    applyHashTab();
    try {
      showStatus('loading', '正在加载最新预报数据...');
      const payload = await fetchSummary();
      showStatus('', '');
      applySummary(payload);
    } catch (err) {
      showStatus('error', `数据加载失败：${err && err.message ? err.message : err}`);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
