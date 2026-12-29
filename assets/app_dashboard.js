(function () {
  const {
    LEVEL_ORDER,
    LEVEL_CN,
    LEVEL_COLOR,
    LEVEL_BG,
    LEVEL_FG,
    esc,
    showFileProtocolWarning,
    fetchSummary,
  } = window.LJGXData;

  let ALL_ROWS = [];
  let DOMAIN_EXTREMES = null;
  let sortKey = 'overall_rank';
  let sortDir = -1; // -1 降序, 1 升序
  let quickMode = 'all';

  function hydrateIcons() {
    document.querySelectorAll('[data-ic]').forEach((el) => {
      el.innerHTML = window.svgIcon(el.dataset.ic);
    });
  }

  function showStatus(kind, msg) {
    const host = document.getElementById('statusHost');
    if (!host) return;
    if (!msg) { host.innerHTML = ''; return; }
    const ic = kind === 'error' ? 'ic-alert' : 'ic-clock';
    host.innerHTML = `<div class="state-banner ${kind}">${window.svgIcon(ic)}<span>${esc(msg)}</span></div>`;
  }

  function renderKpiCard(label, val, total, colorHex, bgHex, bdHex) {
    const pct = (100.0 * val) / Math.max(total, 1);
    const active = val > 0;
    const cls = active ? 'kpi kpi-active' : 'kpi kpi-zero';
    const styleVar = active ? `--k-bg:${bgHex};--k-bd:${bdHex};` : '';
    return (
      `<div class="${cls}" style="${styleVar}">` +
      `<div class="kpi-top"><span>${esc(label)}</span><span class="kpi-pct">${pct.toFixed(1)}%</span></div>` +
      `<div class="kpi-num" style="color:${active ? colorHex : '#64748b'}">${val}</div>` +
      `<div class="kpi-bar"><div class="kpi-fill" style="width:${Math.min(pct, 100).toFixed(1)}%;background:${colorHex}"></div></div>` +
      `</div>`
    );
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
      skel.innerHTML = '<div style="padding:28px;text-align:center;color:#64748b;font-size:12.5px;">专题图加载失败，请稍后刷新重试</div>';
    };
    img.src = srcUrl;
  }

  function getSortValue(row, key) {
    if (key === 'waterlog_rank') return LEVEL_ORDER[row.waterlog_level] || 0;
    return Number(row[key] !== undefined && row[key] !== null ? row[key] : 0);
  }

  function updateSortHeaders() {
    document.querySelectorAll('#alertTbl th.sortable').forEach((th) => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      const ind = th.querySelector('.sort-ind');
      if (th.dataset.sort === sortKey) {
        th.classList.add(sortDir > 0 ? 'sorted-asc' : 'sorted-desc');
        if (ind) ind.textContent = sortDir > 0 ? '↑' : '↓';
      } else if (ind) {
        ind.textContent = '⇅';
      }
    });
  }

  function renderTable() {
    const c = document.getElementById('fCat').value;
    const l = document.getElementById('fLvl').value;
    const w = document.getElementById('fWl').value;
    const k = document.getElementById('fKey').value.trim();

    let rows = ALL_ROWS.filter((r) => {
      if (quickMode === 'hub' && r.category !== '重点枢纽') return false;
      if (quickMode === 'warn' && r.overall_level === 'none') return false;
      if (c && r.category !== c) return false;
      if (l && r.overall_level !== l) return false;
      if (w) {
        if (w === 'warn' && r.waterlog_level === 'none') return false;
        if (w !== 'warn' && r.waterlog_level !== w) return false;
      }
      if (k) {
        const hay = `${r.station_id} ${r.name} ${r.category} ${r.main_hazard}`;
        if (!hay.includes(k)) return false;
      }
      return true;
    });

    rows.sort((a, b) => {
      const va = getSortValue(a, sortKey);
      const vb = getSortValue(b, sortKey);
      if (va !== vb) return (va - vb) * sortDir;
      if (b.overall_rank !== a.overall_rank) return b.overall_rank - a.overall_rank;
      if (b.waterlog_uwri !== a.waterlog_uwri) return b.waterlog_uwri - a.waterlog_uwri;
      return (b.rain_total_mm || 0) - (a.rain_total_mm || 0);
    });

    const htmlRows = rows.map((r) => {
      const lv = r.overall_level || 'none';
      const wlv = r.waterlog_level || 'none';
      const wpct = Math.min(Math.max(Number(r.waterlog_uwri || 0), 0), 100);
      const wdir = r.wind_dir_cn ? `（${r.wind_dir_cn}）` : '';
      const windTxt = `${Number(r.wind_max_ms || 0).toFixed(1)}${wdir}`;
      return (
        `<tr>` +
        `<td class="mono muted">${esc(r.station_id)}</td>` +
        `<td class="left sticky-name"><strong>${esc(r.name)}</strong></td>` +
        `<td><span class="cat-tag">${esc(r.category)}</span></td>` +
        `<td><span class="badge" style="background:${LEVEL_BG[lv]};color:${LEVEL_FG[lv]}">${LEVEL_CN[lv]}</span></td>` +
        `<td class="left muted">${esc(r.main_hazard)}</td>` +
        `<td class="mono">${Number(r.rain_total_mm || 0).toFixed(1)}</td>` +
        `<td class="mono">${Number(r.rain_1h_max_mm || 0).toFixed(1)}</td>` +
        `<td class="mono">${Number(r.rain_3h_max_mm || 0).toFixed(1)}</td>` +
        `<td><div class="uwri-wrap"><span class="mono bold">${Number(r.waterlog_uwri || 0).toFixed(1)}</span>` +
        `<div class="mini-track"><div class="mini-fill" style="width:${wpct.toFixed(1)}%;background:${LEVEL_COLOR[wlv]}"></div></div></div></td>` +
        `<td><span class="badge" style="background:${LEVEL_BG[wlv]};color:${LEVEL_FG[wlv]}">${LEVEL_CN[wlv]}</span></td>` +
        `<td class="mono muted">${esc(r.waterlog_peak_bjt)}</td>` +
        `<td class="mono">${esc(windTxt)}</td>` +
        `<td class="mono">${Number(r.tmax_c || 0).toFixed(1)}</td>` +
        `</tr>`
      );
    }).join('');

    document.getElementById('alertTbody').innerHTML =
      htmlRows || '<tr><td colspan="13" style="padding:26px;color:#64748b;">当前筛选条件下暂无匹配点位</td></tr>';
    document.getElementById('rowCount').textContent = `显示 ${rows.length} / ${ALL_ROWS.length} 个点位`;
    updateSortHeaders();
  }

  function setupScrollSpy() {
    const links = Array.from(document.querySelectorAll('#navLinks a'));
    const secs = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    links.forEach((a) => {
      a.addEventListener('click', (e) => {
        const tgt = document.querySelector(a.getAttribute('href'));
        if (!tgt) return;
        e.preventDefault();
        tgt.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    if (!('IntersectionObserver' in window) || !secs.length) return;
    const io = new IntersectionObserver((entries) => {
      let best = null;
      for (const e of entries) {
        if (e.isIntersecting && (!best || e.intersectionRatio > best.intersectionRatio)) best = e;
      }
      if (!best) return;
      const id = '#' + best.target.id;
      links.forEach((a) => a.classList.toggle('active', a.getAttribute('href') === id));
    }, { rootMargin: '-25% 0px -55% 0px', threshold: [0.2] });
    secs.forEach((s) => io.observe(s));
  }

  function setupMapScrollCoordinator() {
    const iframe = document.querySelector('.map-frame');
    if (!iframe) return;
    let mapVisible = true;
    const post = (payload) => {
      try { iframe.contentWindow && iframe.contentWindow.postMessage(payload, '*'); } catch (_) {}
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        const vis = Boolean(entries[0] && entries[0].isIntersecting);
        mapVisible = vis;
        post({ type: 'ljgx-visible', visible: vis });
      }, { threshold: 0.01 });
      io.observe(iframe);
    }
    iframe.addEventListener('load', () => {
      post({ type: 'ljgx-visible', visible: mapVisible });
    });
    let scrollTimer = null;
    let isScrolling = false;
    window.addEventListener('scroll', () => {
      if (!isScrolling) {
        isScrolling = true;
        post({ type: 'ljgx-scroll', scrolling: true });
      }
      if (scrollTimer) clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        isScrolling = false;
        post({ type: 'ljgx-scroll', scrolling: false });
      }, 140);
    }, { passive: true });
  }

  function fallbackExtreme(key) {
    if (!ALL_ROWS.length) return null;
    const fieldMap = { rain: 'rain_total_mm', uwri: 'waterlog_uwri', gust: 'gust_max_ms', temp: 'tmax_c' };
    const unitMap = { rain: 'mm', uwri: '分', gust: 'm/s', temp: '℃' };
    const f = fieldMap[key];
    const best = ALL_ROWS.reduce((a, b) => (Number(b[f] || 0) > Number(a[f] || 0) ? b : a), ALL_ROWS[0]);
    return {
      value: Number(best[f] || 0).toFixed(1),
      unit: unitMap[key],
      location: best.name,
      lon: best.lon,
      lat: best.lat,
      time: best.waterlog_peak_bjt || '--',
      desc: '按 54 个监测点位极值回退展示',
    };
  }

  function buildTipHtml(key) {
    const info = (DOMAIN_EXTREMES && DOMAIN_EXTREMES[key]) || fallbackExtreme(key);
    if (!info) return '';
    const titleMap = {
      rain: '全区最大累计雨量',
      uwri: '全区最高内涝指数',
      gust: '全区最大阵风',
      temp: '全区最高温度',
    };
    const coord = (info.lon !== undefined && info.lat !== undefined)
      ? `${Number(info.lon).toFixed(3)}°E, ${Number(info.lat).toFixed(3)}°N`
      : '';
    let extraRows = '';
    if (key === 'rain') {
      if (info.period) extraRows += `<div class="kt-row"><span class="kt-k">累计时段</span><span class="kt-v">${esc(info.period)}</span></div>`;
      extraRows += `<div class="kt-row"><span class="kt-k">强降水峰值</span><span class="kt-v">${esc(info.time || '--')}${info.peak_1h_mm !== undefined ? `（${Number(info.peak_1h_mm).toFixed(1)} mm/h）` : ''}</span></div>`;
    } else if (key === 'gust') {
      extraRows += `<div class="kt-row"><span class="kt-k">出现时刻</span><span class="kt-v">${esc(info.time || '--')}${info.wind_dir_cn ? ` · ${esc(info.wind_dir_cn)}` : ''}</span></div>`;
    } else {
      extraRows += `<div class="kt-row"><span class="kt-k">出现时刻</span><span class="kt-v">${esc(info.time || '--')}</span></div>`;
    }
    return (
      `<div class="kt-head"><span class="kt-title">${titleMap[key] || ''}</span>` +
      `<span class="kt-val">${Number(info.value || 0).toFixed(1)} ${esc(info.unit || '')}</span></div>` +
      `<div class="kt-row"><span class="kt-k">出现地点</span><span class="kt-v">${esc(info.location || '--')}</span></div>` +
      (coord ? `<div class="kt-row"><span class="kt-k">格点坐标</span><span class="kt-v">${coord}</span></div>` : '') +
      extraRows +
      `<div class="kt-desc">${esc(info.desc || '')}</div>`
    );
  }

  function setupKpiTooltips() {
    const tip = document.getElementById('kpiTooltip');
    if (!tip) return;
    let activeEl = null;
    const hideTip = () => {
      activeEl = null;
      tip.classList.remove('show');
      tip.setAttribute('aria-hidden', 'true');
    };
    const showTip = (el) => {
      const key = el.dataset.kpi;
      const html = buildTipHtml(key);
      if (!html) return;
      tip.innerHTML = html;
      tip.classList.add('show');
      tip.setAttribute('aria-hidden', 'false');
      activeEl = el;
      const r = el.getBoundingClientRect();
      const tw = tip.offsetWidth || 278;
      const centerX = r.left + r.width / 2;
      const left = Math.min(Math.max(centerX - tw / 2, 10), Math.max(10, window.innerWidth - tw - 10));
      const top = r.bottom + 10;
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
      const arrowX = Math.min(Math.max(centerX - left, 18), tw - 18);
      tip.style.setProperty('--arrow-x', `${arrowX}px`);
    };
    document.querySelectorAll('.hstat[data-kpi]').forEach((el) => {
      el.addEventListener('mouseenter', () => showTip(el));
      el.addEventListener('mouseleave', hideTip);
      el.addEventListener('focus', () => showTip(el));
      el.addEventListener('blur', hideTip);
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (activeEl === el && tip.classList.contains('show')) hideTip();
        else showTip(el);
      });
    });
    window.addEventListener('scroll', () => { if (activeEl) hideTip(); }, { passive: true });
    document.addEventListener('click', hideTip);
  }

  function bindControls() {
    ['fCat', 'fLvl', 'fWl'].forEach((id) => {
      document.getElementById(id).addEventListener('change', renderTable);
    });
    document.getElementById('fKey').addEventListener('input', renderTable);

    document.querySelectorAll('#quickPills .qpill').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#quickPills .qpill').forEach((b) => b.classList.remove('on'));
        btn.classList.add('on');
        quickMode = btn.dataset.mode || 'all';
        renderTable();
      });
    });

    document.querySelectorAll('#alertTbl th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (sortKey === key) sortDir *= -1;
        else { sortKey = key; sortDir = -1; }
        renderTable();
      });
    });
  }

  function applySummary(payload) {
    const meta = payload.meta || {};
    ALL_ROWS = Array.isArray(payload.alerts) ? payload.alerts : [];
    DOMAIN_EXTREMES = meta.domain_extremes || null;
    const wlGc = meta.waterlog_grid_counts || { red: 0, orange: 0, yellow: 0, blue: 0, none: 0 };
    const stCnt = meta.level_counts || { red: 0, orange: 0, yellow: 0, blue: 0, none: 0 };
    const nGr = Math.max((wlGc.red || 0) + (wlGc.orange || 0) + (wlGc.yellow || 0) + (wlGc.blue || 0) + (wlGc.none || 0), 1);
    const nSt = Math.max(meta.n_stations || ALL_ROWS.length, 1);

    document.getElementById('initPill').textContent = `AI预报起报 ${meta.init_bjt || meta.batch || '--'}`;
    document.getElementById('validPill').textContent = `预报时段 ${meta.valid_bjt || '--'}`;
    document.getElementById('kpiRain').textContent = Number(meta.domain_rain_max_mm || 0).toFixed(1);
    document.getElementById('kpiUwri').textContent = Number(meta.domain_uwri_max || 0).toFixed(1);
    document.getElementById('kpiGust').textContent = Number(meta.domain_gust_max_ms || 0).toFixed(1);
    document.getElementById('kpiTemp').textContent = Number(meta.domain_tmax_c || 0).toFixed(1);

    const ncLink = document.getElementById('ncDownloadLink');
    if (ncLink && meta.batch) ncLink.setAttribute('download', `LJGX_AI_Forecast_${meta.batch}.nc`);

    document.getElementById('wlSub').textContent =
      `周边区域共 ${nGr} 格 ｜ 最高内涝指数 ${Number(meta.domain_uwri_max || 0).toFixed(1)}`;
    document.getElementById('sumSub').textContent =
      `共 ${nSt} 个重点点位（暴雨 / 内涝 / 大风 / 高温取最高等级）`;

    document.getElementById('wlCards').innerHTML = [
      renderKpiCard('红色风险格点', wlGc.red || 0, nGr, '#dc2626', '#fef2f2', 'rgba(220,38,38,0.28)'),
      renderKpiCard('橙色风险格点', wlGc.orange || 0, nGr, '#f97316', '#fff7ed', 'rgba(234,88,12,0.28)'),
      renderKpiCard('黄色风险格点', wlGc.yellow || 0, nGr, '#d97706', '#fefce8', 'rgba(202,138,4,0.30)'),
      renderKpiCard('蓝色风险格点', wlGc.blue || 0, nGr, '#2563eb', '#eff6ff', 'rgba(37,99,235,0.28)'),
      renderKpiCard('低风险格点', wlGc.none || 0, nGr, '#475569', '#f8fafc', 'rgba(100,116,139,0.18)'),
    ].join('');

    document.getElementById('stCards').innerHTML = [
      renderKpiCard('红色告警点位', stCnt.red || 0, nSt, '#dc2626', '#fef2f2', 'rgba(220,38,38,0.28)'),
      renderKpiCard('橙色告警点位', stCnt.orange || 0, nSt, '#f97316', '#fff7ed', 'rgba(234,88,12,0.28)'),
      renderKpiCard('黄色告警点位', stCnt.yellow || 0, nSt, '#d97706', '#fefce8', 'rgba(202,138,4,0.30)'),
      renderKpiCard('蓝色告警点位', stCnt.blue || 0, nSt, '#2563eb', '#eff6ff', 'rgba(37,99,235,0.28)'),
      renderKpiCard('无告警点位', stCnt.none || 0, nSt, '#475569', '#f8fafc', 'rgba(100,116,139,0.18)'),
    ].join('');

    const ver = encodeURIComponent(meta.batch || Date.now());
    loadFigure('wlFigImg', 'wlFigSkel', `./data/fig_waterlogging.webp?v=${ver}`);
    loadFigure('sumFigImg', 'sumFigSkel', `./data/fig_summary.webp?v=${ver}`);

    renderTable();
  }

  async function init() {
    hydrateIcons();
    showFileProtocolWarning(document.body);
    bindControls();
    setupScrollSpy();
    setupMapScrollCoordinator();
    setupKpiTooltips();
    try {
      showStatus('loading', '正在加载最新预报数据...');
      const payload = await fetchSummary();
      showStatus('', '');
      applySummary(payload);
    } catch (err) {
      showStatus('error', `预报数据加载失败：${err && err.message ? err.message : err}`);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
