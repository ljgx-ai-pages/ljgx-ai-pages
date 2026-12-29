(function () {
  const LEVEL_ORDER = { none: 0, blue: 1, yellow: 2, orange: 3, red: 4 };
  const LEVEL_CN = { none: '无告警', blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色' };
  const LEVEL_COLOR = { none: '#94a3b8', blue: '#2563eb', yellow: '#eab308', orange: '#f97316', red: '#dc2626' };
  const LEVEL_BG = { red: '#fef2f2', orange: '#fff7ed', yellow: '#fefce8', blue: '#eff6ff', none: '#f1f5f9' };
  const LEVEL_FG = { red: '#b91c1c', orange: '#c2410c', yellow: '#a16207', blue: '#1d4ed8', none: '#475569' };
  const LEVEL_DOT = { red: '#ef4444', orange: '#f97316', yellow: '#eab308', blue: '#3b82f6', none: '#cbd5e1' };

  function esc(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isFileProtocol() {
    return window.location.protocol === 'file:';
  }

  function showFileProtocolWarning(target) {
    if (!isFileProtocol()) return;
    const bar = document.createElement('div');
    bar.className = 'file-warn';
    bar.textContent = '当前为本地 file:// 直开模式，浏览器会拦截数据请求。请双击运行 scripts\\start_local_preview.ps1 启动本地预览服务。';
    const host = target || document.body;
    host.insertBefore(bar, host.firstChild);
  }

  async function fetchWithRetry(url, tries, timeoutMs) {
    var maxTries = tries || 2;
    var waitMs = timeoutMs || 15000;
    var lastErr = null;
    for (var attempt = 0; attempt < maxTries; attempt++) {
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, waitMs) : null;
      try {
        var opts = { cache: 'no-cache' };
        if (ctrl) opts.signal = ctrl.signal;
        var resp = await fetch(url, opts);
        if (timer) clearTimeout(timer);
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        return resp;
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastErr = err;
        if (attempt + 1 < maxTries) {
          await new Promise(function (resolve) { setTimeout(resolve, 600); });
        }
      }
    }
    throw lastErr || new Error('网络请求超时');
  }

  async function fetchSummary() {
    const resp = await fetchWithRetry('./data/forecast_summary.json', 2, 15000).catch(function (err) {
      throw new Error('拉取预报摘要失败 (' + (err && err.message ? err.message : err) + ')');
    });
    return resp.json();
  }

  async function fetchMapBundle() {
    const [metaResp, binResp] = await Promise.all([
      fetchWithRetry('./data/map_meta.json', 2, 15000).catch(function (err) {
        throw new Error('拉取地图元数据失败 (' + (err && err.message ? err.message : err) + ')');
      }),
      fetchWithRetry('./data/map_fields.bin', 2, 25000).catch(function (err) {
        throw new Error('拉取栅格场二进制失败 (' + (err && err.message ? err.message : err) + ')');
      }),
    ]);

    const [meta, buf] = await Promise.all([metaResp.json(), binResp.arrayBuffer()]);
    const nx = meta.nx;
    const ny = meta.ny;
    const nt = meta.nt || meta.times.length;
    const keys = meta.fieldKeys || ['uwri', 'rain', 'gust', 'temp', 'radar', 'cloud', 'pres', 'aqi', 'u', 'v'];
    const frameLen = nx * ny;
    const expectedBytes = keys.length * nt * frameLen * 2;
    if (buf.byteLength !== expectedBytes) {
      throw new Error(`栅格二进制字节数不匹配: 实收 ${buf.byteLength}, 期望 ${expectedBytes}`);
    }

    const i16 = new Int16Array(buf);
    const data = Object.assign({}, meta);
    let offset = 0;
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k];
      const frames = new Array(nt);
      for (let t = 0; t < nt; t++) {
        frames[t] = i16.subarray(offset, offset + frameLen);
        offset += frameLen;
      }
      data[key] = frames;
    }
    return data;
  }

  window.LJGXData = {
    LEVEL_ORDER,
    LEVEL_CN,
    LEVEL_COLOR,
    LEVEL_BG,
    LEVEL_FG,
    LEVEL_DOT,
    esc,
    isFileProtocol,
    showFileProtocolWarning,
    fetchSummary,
    fetchMapBundle,
  };
})();
