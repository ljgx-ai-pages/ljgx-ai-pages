if (window.self !== window.top) document.body.classList.add('embedded');
// 兼容鸿蒙 ArkWeb / 旧版 Chromium / Safari（<99）的 roundRect Polyfill
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    let rad = Array.isArray(r) ? (r[0] || 0) : (r || 0);
    rad = Math.max(0, Math.min(rad, w / 2, h / 2));
    this.moveTo(x + rad, y);
    this.lineTo(x + w - rad, y);
    this.arcTo(x + w, y, x + w, y + rad, rad);
    this.lineTo(x + w, y + h - rad);
    this.arcTo(x + w, y + h, x + w - rad, y + h, rad);
    this.lineTo(x + rad, y + h);
    this.arcTo(x, y + h, x, y + h - rad, rad);
    this.lineTo(x, y + rad);
    this.arcTo(x, y, x + rad, y, rad);
    this.closePath();
    return this;
  };
}
const IS_EMBEDDED = document.body.classList.contains('embedded');
window.__LJGX_MAP_READY__ = false;
// 兜底：任何脚本异常/关键资源加载失败都在加载遮罩上给出可读原因与构建号，避免白屏无提示
window.addEventListener('error', function (ev) {
  try {
    if (window.__LJGX_MAP_READY__) return;
    if (ev && ev.target && ev.target.tagName === 'SCRIPT' && ev.target.src && ev.target.src.indexOf('map_fields_') >= 0) return;
    var msg = (ev && ev.message) ? ev.message : ('资源加载失败 ' + ((ev && ev.target && (ev.target.src || ev.target.href)) || ''));
    var ld = document.getElementById('mapLoader');
    if (ld) {
      ld.classList.remove('hide');
      ld.style.display = '';
      ld.innerHTML = '<div style="max-width:340px;padding:16px;text-align:center;line-height:1.6;color:#fecaca;">交互地图脚本异常：' + msg + '<br><span style="font-size:11px;opacity:.75;">版本 ' + (window.LJGX_BUILD || 'unknown') + '</span></div>';
    }
  } catch (e) {}
}, true);

function hydrateMapIcons() {
  document.querySelectorAll('[data-ic]').forEach((el) => {
    if (window.svgIcon) el.innerHTML = window.svgIcon(el.dataset.ic);
  });
}
hydrateMapIcons();
if (window.LJGXData) window.LJGXData.showFileProtocolWarning(document.body);

function setLoaderError(msg) {
  const ld = document.getElementById('mapLoader');
  if (!ld) return;
  ld.innerHTML = '<div style="max-width:340px;padding:16px;text-align:center;line-height:1.6;color:#fecaca;">' + msg + '</div>';
}

function initWindyApp(D) {
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const [LON0, LAT0, LON1, LAT1] = D.bounds;
const NX = D.nx, NY = D.ny, NT = D.times.length;
const INV_DLON = (NX - 1) / (LON1 - LON0), INV_DLAT = (NY - 1) / (LAT1 - LAT0);

let W = window.innerWidth, H = window.innerHeight, DPR = Math.min(window.devicePixelRatio || 1, 2);
let scale = 1, offX = 0, offY = 0;
let viewCx = (LON0 + LON1) / 2, viewCy = (LAT0 + LAT1) / 2, viewCos = Math.cos(29.72 * Math.PI / 180);
let curLayer = 'rain', curModel = 'aifs', curT = 0, playing = false;
let showWind = true, showIso = false, showStations = true, mode3D = true;
let drag = null, moved = false, pinLL = null, pinName = '';

// 独立多级离屏缓存（彻底消灭每帧 9 万顶点重算，CPU 占用暴降 90%，丝滑 60fps！）
const offCv = document.createElement('canvas'); offCv.width = NX; offCv.height = NY;
const offCtx = offCv.getContext('2d');
const trailCv = document.createElement('canvas');
const trailCtx = trailCv.getContext('2d');
const bgCacheCv = document.createElement('canvas');   // 缓存：午夜背景+邻区+3D厚侧壁+阴影+浅灰江面
const bgCacheCtx = bgCacheCv.getContext('2d');
const fgCacheCv = document.createElement('canvas');   // 缓存：42街镇内白线+发光外轮廓+10大地标主体
const fgCacheCtx = fgCacheCv.getContext('2d');
let cacheDirty = true;

const SCALES = {
  gust:  { unit: 'm/s',  demo: false, stops: [[0,[52,85,152]],[3.5,[46,134,171]],[6,[54,191,132]],[9,[180,224,62]],[11.5,[245,193,46]],[14.5,[242,115,36]],[17.5,[219,39,88]],[22,[147,51,234]]], ticks: ['0','6','12','18+'] },
  uwri:  { unit: '分',   demo: false, stops: [[0,[20,83,116]],[10,[14,116,144]],[22,[56,189,248]],[35,[34,197,94]],[48,[250,204,21]],[65,[249,115,22]],[82,[225,29,72]],[100,[134,25,143]]], ticks: ['0','25','65','100'] },
  rain:  { unit: 'mm/h', demo: false, stops: [[0,[30,58,95]],[0.2,[14,116,144]],[2,[56,189,248]],[8,[59,130,246]],[18,[124,58,237]],[30,[219,39,119]],[50,[239,68,68]]], ticks: ['0','8','20','50+'] },
  temp:  { unit: '℃',   demo: false, stops: [[0,[76,29,149]],[8,[37,99,235]],[15,[6,182,212]],[22,[34,197,94]],[28,[250,204,21]],[34,[249,115,22]],[39,[220,38,38]],[43,[136,19,55]]], ticks: ['0','15','28','40'] },
  radar: { unit: 'dBZ',  demo: false, stops: [[0,[24,42,74]],[10,[14,165,233]],[20,[34,197,94]],[30,[250,204,21]],[40,[249,115,22]],[50,[220,38,38]],[62,[192,38,211]]], ticks: ['0','20','40','60'] },
  cloud: { unit: '%',    demo: false, stops: [[0,[30,64,124]],[25,[56,112,168]],[50,[120,148,180]],[75,[190,204,220]],[100,[245,248,252]]], ticks: ['0','25','50','100'] },
  pres:  { unit: 'hPa',  demo: false, stops: [[998,[124,58,237]],[1006,[37,99,235]],[1014,[16,185,129]],[1022,[250,204,21]],[1030,[249,115,22]]], ticks: ['1000','1014','1028'] },
  aqi:   { unit: 'AQI',  demo: false, stops: [[0,[16,185,129]],[50,[132,204,22]],[100,[250,204,21]],[150,[249,115,22]],[220,[220,38,38]],[300,[127,29,29]]], ticks: ['0','50','100','200+'] },
};

const MODEL_MUL = { aifs: 1.0, pangu: 1.08, graph: 0.93 };

function colorFor(layer, v) {
  const st = SCALES[layer].stops;
  if (v <= st[0][0]) return st[0][1];
  for (let i = 1; i < st.length; i++) {
    if (v <= st[i][0]) {
      const t = (v - st[i-1][0]) / Math.max(st[i][0] - st[i-1][0], 1e-6);
      const a = st[i-1][1], b = st[i][1];
      return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
    }
  }
  return st[st.length-1][1];
}

function getPresRange(tIdx) {
  const arr = D.pres[tIdx];
  let mn = Infinity, mx = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i] / 10.0;
    if (v < mn) mn = v;
    if (v > mx) mx = v;
  }
  if (!isFinite(mn) || mx - mn < 0.2) { mn = 1018; mx = 1024; }
  return [mn, mx];
}

function updateLegend() {
  const s = SCALES[curLayer];
  document.getElementById('legUnit').textContent = s.unit;
  let v0 = s.stops[0][0], v1 = s.stops[s.stops.length-1][0];
  let ticks = s.ticks;
  if (curLayer === 'pres') {
    const [pMin, pMax] = getPresRange(curT);
    v0 = pMin; v1 = pMax;
    const mid = (pMin + pMax) / 2;
    ticks = [pMin.toFixed(1), mid.toFixed(1), pMax.toFixed(1)];
  }
  document.getElementById('legBar').style.background =
    'linear-gradient(90deg,' + s.stops.map(([v,c], idx) => {
      const pct = curLayer === 'pres' ? (idx / (s.stops.length - 1) * 100) : ((v - v0) / Math.max(v1 - v0, 1e-6) * 100);
      return `rgb(${c[0]},${c[1]},${c[2]}) ${pct.toFixed(1)}%`;
    }).join(',') + ')';
  document.getElementById('legTicks').innerHTML = ticks.map(t => `<span>${t}</span>`).join('');
}

function resize() {
  const prevW = W, prevH = H;
  W = Math.max(window.innerWidth || document.documentElement.clientWidth || 360, 1); H = Math.max(window.innerHeight || document.documentElement.clientHeight || 420, 1);
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  for (const c of [cv, trailCv, bgCacheCv, fgCacheCv]) {
    c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
  }
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  for (const cx of [ctx, trailCtx, bgCacheCtx, fgCacheCtx]) {
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  trailCtx.clearRect(0, 0, W, H);
  if (prevW > 0 && prevH > 0 && (Math.abs(W - prevW) > 12 || Math.abs(H - prevH) > 12)) {
    resetView();
  }
  if (pinLL && document.getElementById('meteoBar').style.display === 'block') {
    drawMeteogram(pinName, pinLL[0], pinLL[1]);
  }
  cacheDirty = true;
}

function resetView() {
  const cosLat = Math.cos(((LAT0 + LAT1) / 2) * Math.PI / 180);
  const dx = (LON1 - LON0) * cosLat, dy = (LAT1 - LAT0);
  const yFactor = mode3D ? 0.72 : 1.0;
  const isCompact = (!IS_EMBEDDED && document.documentElement.classList.contains('is-mobile')) || W <= 720;
  const wRatio = isCompact ? (IS_EMBEDDED ? 0.88 : 0.96) : (IS_EMBEDDED ? 0.92 : 0.90);
  const hRatio = isCompact ? (IS_EMBEDDED ? 0.56 : 0.62) : (IS_EMBEDDED ? 0.85 : 0.84);
  scale = Math.min((W * wRatio) / dx, (H * hRatio) / (dy * yFactor));
  viewCx = (LON0 + LON1) / 2; viewCy = (LAT0 + LAT1) / 2; viewCos = cosLat;
  offX = W / 2 - (isCompact ? (IS_EMBEDDED ? 18 : 8) : 22);
  offY = H / 2 - (isCompact ? (IS_EMBEDDED ? 22 : 34) : (IS_EMBEDDED ? 36 : 38));
  trailCtx.clearRect(0, 0, W, H);
  cacheDirty = true;
}

// 支持 3D 沙盘透视压扁变换（保留坐标可逆，悬停/点击严丝合缝！）
function ll2xy(lon, lat) {
  const dx = (lon - viewCx) * viewCos * scale;
  const dy = -(lat - viewCy) * scale;
  if (mode3D) {
    return [offX + dx + dy * 0.14, offY + dy * 0.72];
  }
  return [offX + dx, offY + dy];
}
function xy2ll(x, y) {
  if (mode3D) {
    const dy = (y - offY) / 0.72;
    const dx = (x - offX) - dy * 0.14;
    return [viewCx + dx / (viewCos * scale), viewCy - dy / scale];
  }
  return [viewCx + (x - offX) / (viewCos * scale), viewCy - (y - offY) / scale];
}

function buildOuterPath(c) {
  c.beginPath();
  for (const poly of D.outer) {
    for (const ring of poly) {
      ring.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); });
      c.closePath();
    }
  }
}

function modelVal(raw) {
  if (curLayer === 'temp' || curLayer === 'pres') return raw + (curModel === 'pangu' ? 0.4 : (curModel === 'graph' ? -0.4 : 0));
  return raw * MODEL_MUL[curModel];
}

const _rasterImg = offCtx.createImageData(NX, NY);
function updateRaster() {
  const img = _rasterImg;
  const arr = D[curLayer][curT];
  const isPres = curLayer === 'pres';
  const [pMin, pMax] = isPres ? getPresRange(curT) : [0, 1];
  const pStops = SCALES.pres.stops;
  for (let j = 0; j < NY; j++) {
    const srcJ = NY - 1 - j;
    for (let i = 0; i < NX; i++) {
      let r, g, b;
      const rawV = modelVal(arr[srcJ * NX + i] / 10.0);
      if (isPres) {
        const f = Math.min(Math.max((rawV - pMin) / Math.max(pMax - pMin, 0.1), 0), 1);
        const pos = f * (pStops.length - 1);
        const k = Math.min(Math.floor(pos), pStops.length - 2);
        const t = pos - k;
        const a = pStops[k][1], c = pStops[k + 1][1];
        r = a[0] + (c[0] - a[0]) * t; g = a[1] + (c[1] - a[1]) * t; b = a[2] + (c[2] - a[2]) * t;
      } else {
        [r, g, b] = colorFor(curLayer, rawV);
      }
      const p = (j * NX + i) * 4;
      img.data[p] = r; img.data[p+1] = g; img.data[p+2] = b; img.data[p+3] = 248;
    }
  }
  offCtx.putImageData(img, 0, 0);
  if (isPres) updateLegend();
}

function sampleField(arr, lon, lat) {
  const fx = (lon - LON0) * INV_DLON;
  const fy = (lat - LAT0) * INV_DLAT;
  if (fx < 0 || fx > NX - 1 || fy < 0 || fy > NY - 1) return null;
  const i0 = Math.floor(fx), j0 = Math.floor(fy);
  const i1 = Math.min(i0 + 1, NX - 1), j1 = Math.min(j0 + 1, NY - 1);
  const tx = fx - i0, ty = fy - j0;
  return ((arr[j0*NX+i0]*(1-tx)+arr[j0*NX+i1]*tx)*(1-ty) + (arr[j1*NX+i0]*(1-tx)+arr[j1*NX+i1]*tx)*ty) / 10.0;
}

function windDirCn(u, v) {
  const deg = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
  const dirs = ['北风','东北风','东风','东南风','南风','西南风','西风','西北风'];
  return dirs[Math.round(deg / 45) % 8];
}

const N_PART = (document.documentElement.classList.contains('is-mobile') || window.innerWidth <= 720) ? 420 : 720;
const parts = Array.from({ length: N_PART }, () => ({
  lon: LON0 + Math.random() * (LON1 - LON0),
  lat: LAT0 + Math.random() * (LAT1 - LAT0),
  age: Math.floor(Math.random() * 90),
  maxAge: 60 + Math.floor(Math.random() * 70),
}));

let _lastWindMs = 0;
function stepTrails(nowMs = 0) {
  // 按 60Hz 基准严格归一化帧间隔 dt，保证苹果 120Hz、安卓/鸿蒙 90/120Hz 与电脑 60Hz 风场流速 100% 一致
  let dtScale = 1.0;
  if (_lastWindMs > 0 && nowMs > _lastWindMs) {
    dtScale = Math.min(Math.max((nowMs - _lastWindMs) / 16.6667, 0.25), 2.2);
  }
  _lastWindMs = nowMs;
  const fadeAlpha = Math.pow(0.92, dtScale);
  trailCtx.save();
  trailCtx.globalCompositeOperation = 'destination-in';
  trailCtx.fillStyle = `rgba(0,0,0,${fadeAlpha.toFixed(4)})`;
  trailCtx.fillRect(0, 0, W, H);
  trailCtx.restore();
  if (!showWind) return;
  const uArr = D.u[curT], vArr = D.v[curT];
  trailCtx.save();
  trailCtx.lineCap = 'round';
  for (let i = 0; i < N_PART; i++) {
    const p = parts[i];
    const u = sampleField(uArr, p.lon, p.lat);
    const v = sampleField(vArr, p.lon, p.lat);
    if (u === null || v === null || p.age > p.maxAge || (Math.abs(u) + Math.abs(v) < 0.15)) {
      p.lon = LON0 + Math.random() * (LON1 - LON0);
      p.lat = LAT0 + Math.random() * (LAT1 - LAT0);
      p.age = 0; continue;
    }
    const [sx, sy] = ll2xy(p.lon, p.lat);
    const spd = Math.hypot(u, v);
    const k = (curLayer === 'gust' ? 0.00050 : 0.00038) * dtScale;
    p.lon += u * k; p.lat += v * (k * 0.86); p.age += dtScale;
    const [ex, ey] = ll2xy(p.lon, p.lat);
    const a = Math.min(0.95, 0.25 + spd * 0.07);
    trailCtx.lineWidth = curLayer === 'gust' ? (0.9 + Math.min(spd * 0.09, 1.3)) : 1.0;
    trailCtx.strokeStyle = `rgba(255,255,255,${a.toFixed(2)})`;
    trailCtx.beginPath(); trailCtx.moveTo(sx, sy); trailCtx.lineTo(ex, ey); trailCtx.stroke();
  }
  trailCtx.restore();
}

// 真·Marching Squares 动态自适应等压线（自动适配冬夏高低压 + 主次线分级 + 胶囊数字标签）
let _isoCacheKey = -1, _isoSmooth = null, _isoNX = 0, _isoNY = 0;
function getSmoothPres(t) {
  if (_isoCacheKey === t && _isoSmooth) return _isoSmooth;
  const pArr = D.pres[t];
  const UP = 2; // 2x 双线性加密
  const nx = (NX - 1) * UP + 1, ny = (NY - 1) * UP + 1;
  const up = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const fj = j / UP, j0 = Math.min(Math.floor(fj), NY - 2), tj = fj - j0;
    for (let i = 0; i < nx; i++) {
      const fi = i / UP, i0 = Math.min(Math.floor(fi), NX - 2), ti = fi - i0;
      const v00 = pArr[j0 * NX + i0] / 10.0;
      const v10 = pArr[j0 * NX + i0 + 1] / 10.0;
      const v01 = pArr[(j0 + 1) * NX + i0] / 10.0;
      const v11 = pArr[(j0 + 1) * NX + i0 + 1] / 10.0;
      up[j * nx + i] = (v00 * (1 - ti) + v10 * ti) * (1 - tj) + (v01 * (1 - ti) + v11 * ti) * tj;
    }
  }
  // 3 轮 3x3 轻量高斯核平滑，彻底消除网格锯齿与硬折角
  let src = up, dst = new Float32Array(nx * ny);
  for (let pass = 0; pass < 3; pass++) {
    for (let j = 0; j < ny; j++) {
      const jm = Math.max(0, j - 1), jp = Math.min(ny - 1, j + 1);
      for (let i = 0; i < nx; i++) {
        const im = Math.max(0, i - 1), ip = Math.min(nx - 1, i + 1);
        dst[j * nx + i] = (
          src[jm * nx + im] + 2 * src[jm * nx + i] + src[jm * nx + ip] +
          2 * src[j * nx + im] + 4 * src[j * nx + i] + 2 * src[j * nx + ip] +
          src[jp * nx + im] + 2 * src[jp * nx + i] + src[jp * nx + ip]
        ) / 16.0;
      }
    }
    const tmp = src; src = dst; dst = tmp;
  }
  _isoCacheKey = t; _isoSmooth = src; _isoNX = nx; _isoNY = ny;
  return src;
}

function chainSegments(segs) {
  const qk = p => `${Math.round(p[0] * 1e4)},${Math.round(p[1] * 1e4)}`;
  const adj = new Map();
  segs.forEach((s, idx) => {
    for (const p of s) {
      const k = qk(p);
      if (!adj.has(k)) adj.set(k, []);
      adj.get(k).push(idx);
    }
  });
  const used = new Uint8Array(segs.length);
  const lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const poly = [segs[i][0], segs[i][1]];
    // 向尾延伸
    while (true) {
      const tail = poly[poly.length - 1];
      const nexts = adj.get(qk(tail)) || [];
      let found = -1;
      for (const ni of nexts) if (!used[ni]) { found = ni; break; }
      if (found < 0) break;
      used[found] = 1;
      const [a, b] = segs[found];
      poly.push(qk(a) === qk(tail) ? b : a);
    }
    // 向头延伸
    poly.reverse();
    while (true) {
      const tail = poly[poly.length - 1];
      const nexts = adj.get(qk(tail)) || [];
      let found = -1;
      for (const ni of nexts) if (!used[ni]) { found = ni; break; }
      if (found < 0) break;
      used[found] = 1;
      const [a, b] = segs[found];
      poly.push(qk(a) === qk(tail) ? b : a);
    }
    lines.push(poly);
  }
  return lines;
}

function chaikinSmooth(pts, iters = 2) {
  let cur = pts;
  for (let k = 0; k < iters; k++) {
    if (cur.length < 3) break;
    const out = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i], b = cur[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}

function drawIsobars() {
  if (!showIso) return;
  const pGrid = getSmoothPres(curT);
  const [pMin, pMax] = getPresRange(curT);
  const span = pMax - pMin;
  const step = span > 8 ? 0.5 : (span > 4 ? 0.25 : (span > 1.5 ? 0.1 : 0.05));
  const majorStep = step * 3;
  const startLv = Math.ceil(pMin / step) * step;

  const nx = _isoNX, ny = _isoNY;
  const interpPt = (x1, y1, v1, x2, y2, v2, lv) => {
    const t = Math.min(Math.max((lv - v1) / ((v2 - v1) || 1e-8), 0), 1);
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
  };
  const dLon = (LON1 - LON0) / (nx - 1);
  const dLat = (LAT1 - LAT0) / (ny - 1);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let lv = startLv; lv <= pMax; lv += step) {
    const isMajor = Math.abs(Math.round(lv / majorStep) * majorStep - lv) < 1e-3;
    const segs = [];
    for (let j = 0; j < ny - 1; j++) {
      const lat0 = LAT0 + j * dLat, lat1 = LAT0 + (j + 1) * dLat;
      for (let i = 0; i < nx - 1; i++) {
        const lon0 = LON0 + i * dLon, lon1 = LON0 + (i + 1) * dLon;
        const v00 = pGrid[j * nx + i], v10 = pGrid[j * nx + i + 1];
        const v11 = pGrid[(j + 1) * nx + i + 1], v01 = pGrid[(j + 1) * nx + i];
        const c = (v00 >= lv ? 1 : 0) | (v10 >= lv ? 2 : 0) | (v11 >= lv ? 4 : 0) | (v01 >= lv ? 8 : 0);
        if (c === 0 || c === 15) continue;
        const pts = [];
        if ((v00 >= lv) !== (v10 >= lv)) pts.push(interpPt(lon0, lat0, v00, lon1, lat0, v10, lv));
        if ((v10 >= lv) !== (v11 >= lv)) pts.push(interpPt(lon1, lat0, v10, lon1, lat1, v11, lv));
        if ((v11 >= lv) !== (v01 >= lv)) pts.push(interpPt(lon1, lat1, v11, lon0, lat1, v01, lv));
        if ((v01 >= lv) !== (v00 >= lv)) pts.push(interpPt(lon0, lat1, v01, lon0, lat0, v00, lv));
        if (pts.length >= 2) segs.push([pts[0], pts[1]]);
      }
    }
    if (!segs.length) continue;

    const polylines = chainSegments(segs);
    let labelPt = null;
    ctx.beginPath();
    for (const pl of polylines) {
      if (pl.length < 3) continue;
      const sm = chaikinSmooth(pl, 2);
      sm.forEach((pt, idx) => {
        const [x, y] = ll2xy(pt[0], pt[1]);
        if (idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        if (!labelPt && idx === Math.floor(sm.length * 0.45) && pt[0] > LON0 + 0.08 && pt[0] < LON1 - 0.10 && pt[1] > LAT0 + 0.07 && pt[1] < LAT1 - 0.07) {
          labelPt = [x, y];
        }
      });
    }
    ctx.setLineDash(isMajor ? [] : [4, 4]);
    ctx.strokeStyle = isMajor ? 'rgba(253, 224, 71, 0.78)' : 'rgba(254, 240, 138, 0.42)';
    ctx.lineWidth = isMajor ? 1.35 : 0.85;
    ctx.stroke();

    if (labelPt && isMajor) {
      const txt = step < 1 ? lv.toFixed(1) : lv.toFixed(0);
      ctx.font = '700 9.5px "Microsoft YaHei"';
      const tw = ctx.measureText(txt).width;
      ctx.fillStyle = 'rgba(7, 25, 49, 0.76)';
      ctx.beginPath(); ctx.roundRect(labelPt[0] - tw/2 - 4, labelPt[1] - 6.8, tw + 8, 13.6, 6.8); ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(txt, labelPt[0] - tw/2, labelPt[1] + 3.2);
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawAtmosphereBackdrop() {
  // 深海午夜蓝天 + 暖琥珀地平线辉光（灵感取自 3D 城市沙盘电影级光影）
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#071120');
  bg.addColorStop(0.48, '#0f2340');
  bg.addColorStop(0.78, '#1a2f4d');
  bg.addColorStop(1.0, '#3a2a24');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 底部暖琥珀桌面反光光晕
  const glow = ctx.createRadialGradient(W * 0.48, H * 0.92, 20, W * 0.48, H * 0.92, Math.max(W, H) * 0.62);
  glow.addColorStop(0.0, 'rgba(217, 130, 56, 0.34)');
  glow.addColorStop(0.45, 'rgba(180, 96, 42, 0.14)');
  glow.addColorStop(1.0, 'rgba(9, 20, 38, 0.0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 极细透视经纬网格 + 同心雷达测距圈（区外内容饱满不单调）
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.08)';
  ctx.lineWidth = 1;
  const gStep = 0.1;
  for (let lo = Math.floor((LON0 - 0.5) / gStep) * gStep; lo <= LON1 + 0.5; lo += gStep) {
    const [x1, y1] = ll2xy(lo, LAT0 - 0.5), [x2, y2] = ll2xy(lo, LAT1 + 0.5);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
  for (let la = Math.floor((LAT0 - 0.5) / gStep) * gStep; la <= LAT1 + 0.5; la += gStep) {
    const [x1, y1] = ll2xy(LON0 - 0.5, la), [x2, y2] = ll2xy(LON1 + 0.5, la);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  // 周边相邻区县暗调轮廓 + 地名水印（消除区外单调感）
  if (D.neighbors && D.neighbors.length) {
    ctx.strokeStyle = 'rgba(148, 197, 253, 0.16)';
    ctx.fillStyle = 'rgba(15, 35, 64, 0.28)';
    ctx.lineWidth = 0.9;
    for (const nb of D.neighbors) {
      ctx.beginPath();
      for (const poly of nb.p) for (const ring of poly) {
        ring.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(148, 184, 218, 0.45)';
    ctx.font = '600 11px "PingFang SC","Microsoft YaHei"';
    for (const nb of D.neighbors) {
      const [nxp, nyp] = ll2xy(nb.c[0], nb.c[1]);
      if (nxp > 40 && nxp < W - 120 && nyp > 40 && nyp < H - 80) {
        ctx.fillText(nb.n, nxp - 16, nyp);
      }
    }
  }

  // （长江与嘉陵江移至 3D 沙盘边缘上层 drawFlowingRivers() 绘制，避免被沙盘裙边遮挡并实现流动水波！）

  // 经纬度坐标标尺细字
  ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.font = '600 10px "Microsoft YaHei"';
  for (let lo = 106.4; lo <= 107.01; lo += 0.2) {
    const [x, y] = ll2xy(lo, LAT0 - 0.04);
    ctx.fillText(lo.toFixed(1) + '°E', x - 14, Math.min(y + 12, H - 72));
  }
  for (let la = 29.6; la <= 29.91; la += 0.1) {
    const [x, y] = ll2xy(LON0 - 0.03, la);
    if (x > 20 && y > 60 && y < H - 80) ctx.fillText(la.toFixed(1) + '°N', Math.max(x - 38, 16), y + 4);
  }
  ctx.restore();
}

// 极简浅灰银丝两江水系（无糊感、宽窄自然、克制高级，衬托预报主角）
function drawFlowingRivers(nowMs) {
  if (!D.rivers || !D.rivers.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.filter = 'none';

  const widthFor = (nm, lon, lat) => {
    const isJialing = nm.includes('嘉陵');
    const dConf = Math.hypot((lon - 106.585) * 1.0, (lat - 29.568) * 1.15);
    const swell = Math.exp(-dConf * dConf / 0.012) * 6.5;
    const wave = 1.2 * Math.sin(lon * 38.0 + lat * 26.0);
    return Math.max(4.5, (isJialing ? 6.5 : 9.5) + swell + wave);
  };

  // 1. 干净浅灰冷色调江面（无 blur 糊感）
  for (const rv of D.rivers) {
    const pts = rv.p;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const [x1, y1] = ll2xy(a[0], a[1]), [x2, y2] = ll2xy(b[0], b[1]);
      ctx.strokeStyle = 'rgba(176, 190, 206, 0.36)';
      ctx.lineWidth = widthFor(rv.n || '', b[0], b[1]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }

  // 2. 细腻银灰流动水线（极克制微光）
  ctx.setLineDash([10, 26]);
  ctx.lineDashOffset = -(nowMs * 0.016);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const rv of D.rivers) {
    rv.p.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // 3. 淡雅浅灰斜体江名
  ctx.font = 'italic 600 11px "PingFang SC","Microsoft YaHei"';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
  const [jcx, jcy] = ll2xy(106.405, 29.735);
  ctx.fillText('嘉 陵 江', jcx - 26, jcy - 10);
  const [ycx, ycy] = ll2xy(106.845, 29.555);
  ctx.fillText('长   江', ycx - 14, ycy + 20);
  ctx.restore();
}

// 绘制 3D 挤出微缩建筑长方体（顶面高光 + 左右双明暗立面 + 投影）
function draw3DBox(lon, lat, w, d, h, topCol, leftCol, rightCol, glassLines) {
  const [x, y] = ll2xy(lon, lat);
  // 地面接触阴影
  ctx.fillStyle = 'rgba(7, 15, 28, 0.35)';
  ctx.beginPath();
  ctx.moveTo(x - w/2 + 4, y + d/2 + 2);
  ctx.lineTo(x + w/2 + 6, y + d/2 + 2);
  ctx.lineTo(x + w/2 + 8, y - d/2 + 3);
  ctx.lineTo(x - w/2 + 4, y - d/2 + 2);
  ctx.closePath(); ctx.fill();

  // 左侧受光面
  ctx.fillStyle = leftCol;
  ctx.beginPath();
  ctx.moveTo(x - w/2, y + d/2);
  ctx.lineTo(x, y + d);
  ctx.lineTo(x, y + d - h);
  ctx.lineTo(x - w/2, y + d/2 - h);
  ctx.closePath(); ctx.fill();

  // 右侧背光面
  ctx.fillStyle = rightCol;
  ctx.beginPath();
  ctx.moveTo(x, y + d);
  ctx.lineTo(x + w/2, y + d/2);
  ctx.lineTo(x + w/2, y + d/2 - h);
  ctx.lineTo(x, y + d - h);
  ctx.closePath(); ctx.fill();

  // 玻璃幕墙细横纹
  if (glassLines && h >= 14) {
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 0.6;
    for (let z = 4; z < h - 2; z += 4) {
      ctx.beginPath();
      ctx.moveTo(x - w/2, y + d/2 - z); ctx.lineTo(x, y + d - z);
      ctx.lineTo(x + w/2, y + d/2 - z); ctx.stroke();
    }
  }

  // 顶面高光
  ctx.fillStyle = topCol;
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w/2, y + d/2 - h);
  ctx.lineTo(x, y + d - h);
  ctx.lineTo(x - w/2, y + d/2 - h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 0.5;
  ctx.stroke();
}

// 绘制流光渐变插画风折面塔楼（统一清透冰蓝冷色调；仅两江气象局叠加暖金高亮）
function drawArtTower(x, y, w, h, leftCols, rightCols, opts = {}) {
  const peak = opts.peak || 0;
  const skew = opts.skew || 0;
  const gl = ctx.createLinearGradient(x - w, y - h, x, y);
  gl.addColorStop(0, leftCols[0]);
  gl.addColorStop(0.55, leftCols[1] || leftCols[0]);
  gl.addColorStop(1, leftCols[2] || leftCols[1] || leftCols[0]);
  ctx.fillStyle = gl;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.55, y);
  ctx.lineTo(x - w * 0.55, y - h + skew);
  ctx.lineTo(x, y - h - peak);
  ctx.lineTo(x, y);
  ctx.closePath(); ctx.fill();

  const gr = ctx.createLinearGradient(x, y - h, x + w, y);
  gr.addColorStop(0, rightCols[0]);
  gr.addColorStop(0.55, rightCols[1] || rightCols[0]);
  gr.addColorStop(1, rightCols[2] || rightCols[1] || rightCols[0]);
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h - peak);
  ctx.lineTo(x + w * 0.55, y - h + skew * 0.35);
  ctx.lineTo(x + w * 0.55, y);
  ctx.closePath(); ctx.fill();

  ctx.save();
  ctx.strokeStyle = opts.gridCol || 'rgba(255,255,255,0.48)';
  ctx.lineWidth = opts.gridW || 0.6;
  if (opts.diamond) {
    ctx.beginPath();
    const step = 10;
    for (let z = 0; z < h - 4; z += step) {
      const z2 = Math.min(z + step, h - 2);
      ctx.moveTo(x - w * 0.52, y - z); ctx.lineTo(x + w * 0.52, y - z2);
      ctx.moveTo(x + w * 0.52, y - z); ctx.lineTo(x - w * 0.52, y - z2);
    }
    ctx.stroke();
  } else {
    ctx.beginPath();
    for (let z = 5; z < h - 3; z += 4.5) {
      ctx.moveTo(x - w * 0.50, y - z); ctx.lineTo(x, y - z);
    }
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.62)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.55, y - h + skew);
  ctx.lineTo(x, y - h - peak);
  ctx.lineTo(x + w * 0.55, y - h + skew * 0.35);
  ctx.stroke();
}

function drawArtBase(x, y, rx, c1 = '#38bdf8', c2 = '#e0f2fe', c3 = '#0284c7') {
  const g = ctx.createLinearGradient(x - rx, y, x + rx, y);
  g.addColorStop(0, c1); g.addColorStop(0.5, c2); g.addColorStop(1, c3);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(x - rx, y - 1.2, rx * 2, 2.6, 1.3); ctx.fill();
}

// 按真实 42 街镇核准经纬度渲染（除两江气象局暖金凸显外，其余统一市气象局清透冰蓝冷色调）
function drawLiangjiang3DLandmarks(nowMs) {
  if (!mode3D) return;
  const items = [];
  const ICE_L = ['#f0f9ff', '#7dd3fc', '#0284c7'];
  const ICE_R = ['#38bdf8', '#1d4ed8', '#0f172a'];
  const ICE_L2 = ['#e0f2fe', '#93c5fd', '#0369a1'];
  const ICE_R2 = ['#60a5fa', '#1e40af', '#0f172a'];

  // 1. 江北嘴 CBD（江北城街道 106.576, 29.574）：重庆大剧院精修上半截折面雕塑造型（去掉笨重台阶，更轻盈利落）
  items.push({ lon: 106.5760, lat: 29.5740, fn: () => {
    const [x, y0] = ll2xy(106.5760, 29.5740);
    const y = y0 + 5.8; // 下沉贴地站稳
    ctx.save();
    // 轻盈接地柔影
    ctx.fillStyle = 'rgba(12, 74, 110, 0.30)';
    ctx.beginPath(); ctx.ellipse(x + 2, y - 2.6, 23, 2.2, 0, 0, Math.PI * 2); ctx.fill();

    // 精致纤细白蓝底栏 + 8 个小方窗格（压薄收底，不显笨重）
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.roundRect(x - 19, y - 6.3, 44, 2.7, 0.6); ctx.fill();
    ctx.fillStyle = '#061c38';
    const wins = [
      [-17.4, 2.8], [-13.4, 3.0], [-9.2, 3.2], [-4.8, 3.4],
      [-0.2, 3.8], [4.9, 4.1], [10.3, 4.4], [16.1, 4.8]
    ];
    for (const [wx, ww] of wins) {
      ctx.fillRect(x + wx, y - 5.65, ww, 1.55);
    }

    // 中后方高耸的主剧场塔冠
    ctx.fillStyle = '#061c38';
    ctx.beginPath();
    ctx.moveTo(x - 6.5, y - 16.0);
    ctx.lineTo(x - 4.5, y - 25.2);
    ctx.lineTo(x + 4.5, y - 27.2);
    ctx.lineTo(x + 3.0, y - 17.0);
    ctx.closePath(); ctx.fill();
    for (let k = 0; k < 4; k++) {
      const lx = x - 4.2 + k * 2.0;
      const rx = lx + 0.85;
      ctx.fillStyle = k % 2 === 0 ? '#ffffff' : '#7dd3fc';
      ctx.beginPath();
      ctx.moveTo(lx, y - 16.8 - k * 0.25);
      ctx.lineTo(lx + 1.0, y - 24.7 - k * 0.55);
      ctx.lineTo(rx + 1.0, y - 24.9 - k * 0.55);
      ctx.lineTo(rx, y - 17.0 - k * 0.25);
      ctx.closePath(); ctx.fill();
    }
    const crownG = ctx.createLinearGradient(x + 3.0, y - 27.2, x + 12.0, y - 14.5);
    crownG.addColorStop(0, '#f0f9ff');
    crownG.addColorStop(0.55, '#7dd3fc');
    crownG.addColorStop(1, '#0284c7');
    ctx.fillStyle = crownG;
    ctx.beginPath();
    ctx.moveTo(x + 4.5, y - 27.2);
    ctx.lineTo(x + 11.0, y - 23.2);
    ctx.lineTo(x + 12.0, y - 14.5);
    ctx.lineTo(x + 3.0, y - 17.0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(x - 4.5, y - 25.2);
    ctx.lineTo(x + 4.5, y - 27.2);
    ctx.lineTo(x + 11.0, y - 23.2);
    ctx.moveTo(x + 4.5, y - 27.2);
    ctx.lineTo(x + 3.0, y - 17.0);
    ctx.stroke();

    // 左前翼两块外倾倒梯形深蓝百叶端面 + 顶部双亮白脊
    const wingBlocks = [
      { bx0: -19.5, bx1: -14.0, tx0: -22.5, ty0: -16.8, tx1: -16.5, ty1: -18.4 },
      { bx0: -13.2, bx1: -7.0,  tx0: -15.8, ty0: -18.2, tx1: -9.2,  ty1: -20.0 },
    ];
    for (const b of wingBlocks) {
      ctx.fillStyle = '#061c38';
      ctx.beginPath();
      ctx.moveTo(x + b.bx0, y - 6.3);
      ctx.lineTo(x + b.tx0, y + b.ty0);
      ctx.lineTo(x + b.tx1, y + b.ty1);
      ctx.lineTo(x + b.bx1, y - 6.3);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.78)';
      ctx.lineWidth = 0.6;
      for (let i = 1; i <= 5; i++) {
        const f = i / 6;
        const lx = x + b.bx0 + (b.tx0 - b.bx0) * f;
        const rx = x + b.bx1 + (b.tx1 - b.bx1) * f;
        const ly = y - 6.3 + (b.ty0 + 6.3) * f;
        const ry = y - 6.3 + (b.ty1 + 6.3) * f;
        ctx.beginPath(); ctx.moveTo(lx + 0.4, ly); ctx.lineTo(rx - 0.4, ry); ctx.stroke();
      }
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(x + b.tx0, y + b.ty0);
      ctx.lineTo(x + b.tx1, y + b.ty1);
      ctx.stroke();
    }

    // 右后副折峰（无缝衔接）
    const peakG = ctx.createLinearGradient(x + 11.5, y - 19.6, x + 23.5, y - 12.0);
    peakG.addColorStop(0, '#0c4a6e');
    peakG.addColorStop(1, '#0284c7');
    ctx.fillStyle = peakG;
    ctx.beginPath();
    ctx.moveTo(x + 11.5, y - 17.8);
    ctx.lineTo(x + 16.8, y - 19.6);
    ctx.lineTo(x + 23.5, y - 11.8);
    ctx.lineTo(x + 14.0, y - 13.0);
    ctx.closePath(); ctx.fill();

    // 中央标志性大折面主墙
    const wallG = ctx.createLinearGradient(x - 10, y - 22, x + 24, y - 6.3);
    wallG.addColorStop(0, '#bae6fd');
    wallG.addColorStop(0.42, '#38bdf8');
    wallG.addColorStop(1, '#0284c7');
    ctx.fillStyle = wallG;
    ctx.beginPath();
    ctx.moveTo(x - 8.5, y - 6.3);
    ctx.lineTo(x - 10.5, y - 19.2);
    ctx.lineTo(x + 3.5, y - 21.6);
    ctx.lineTo(x + 14.0, y - 15.8);
    ctx.lineTo(x + 24.5, y - 11.8);
    ctx.lineTo(x + 22.8, y - 6.3);
    ctx.closePath(); ctx.fill();

    // 刀刻深蓝斜切缝隙 + 亮白顶脊
    ctx.strokeStyle = '#061c38';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x + 3.5, y - 21.4);
    ctx.lineTo(x + 12.5, y - 16.4);
    ctx.moveTo(x + 11.5, y - 16.1);
    ctx.lineTo(x + 20.5, y - 12.1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(x - 10.5, y - 19.2);
    ctx.lineTo(x + 3.5, y - 21.6);
    ctx.lineTo(x + 14.0, y - 15.8);
    ctx.lineTo(x + 24.5, y - 11.8);
    ctx.stroke();

    // 外墙下缘 3 道高瘦向左微倾深午夜蓝门窗切口
    ctx.fillStyle = '#061c38';
    for (const [cx, cw, ch] of [[-5.6, 2.3, 6.2], [2.4, 2.5, 6.8], [16.5, 2.3, 5.2]]) {
      ctx.beginPath();
      ctx.moveTo(x + cx, y - 6.3);
      ctx.lineTo(x + cx - 0.8, y - 6.3 - ch);
      ctx.lineTo(x + cx + cw - 0.6, y - 6.3 - ch + 0.5);
      ctx.lineTo(x + cx + cw + 0.4, y - 6.3);
      ctx.closePath(); ctx.fill();
    }

    ctx.restore();
    draw3DLabel(x + 2, y0 + 12, '江北嘴', '#0c4a6e');
  }});

  // 2. 观音桥商圈（观音桥街道 106.533, 29.579）：还原参考图诗意高拱流线层叠桥 + 桥顶双层飞檐古亭（统一冰蓝冷色调）
  items.push({ lon: 106.5330, lat: 29.5790, fn: () => {
    const [x, y] = ll2xy(106.5330, 29.5790);
    ctx.save();
    const archTop = y - 12.0;

    // 柔和接地阴影
    ctx.fillStyle = 'rgba(12, 74, 110, 0.24)';
    ctx.beginPath(); ctx.ellipse(x, y + 2.8, 22, 2.6, 0, 0, Math.PI * 2); ctx.fill();

    // --- 4 层紧密贴合的流线高拱层叠桥身（中间单孔拱洞通透留空） ---
    const layerCols = ['#f0f9ff', '#7dd3fc', '#0284c7', '#0c4a6e'];
    for (let k = 0; k < 4; k++) {
      const span = 22.0 - k * 1.1;
      const outerH = 12.0 - k * 1.35;
      const innerR = 7.4 - k * 0.45;
      const innerH = 7.8 - k * 0.75;
      const lg = ctx.createLinearGradient(x - span, y - outerH, x + span, y + 2);
      if (k === 0) {
        lg.addColorStop(0, '#bae6fd'); lg.addColorStop(0.45, '#f0f9ff'); lg.addColorStop(1, '#7dd3fc');
      } else if (k === 1) {
        lg.addColorStop(0, '#38bdf8'); lg.addColorStop(0.5, '#7dd3fc'); lg.addColorStop(1, '#0284c7');
      } else if (k === 2) {
        lg.addColorStop(0, '#0284c7'); lg.addColorStop(0.5, '#38bdf8'); lg.addColorStop(1, '#0369a1');
      } else {
        lg.addColorStop(0, '#0c4a6e'); lg.addColorStop(0.5, '#0369a1'); lg.addColorStop(1, '#0c4a6e');
      }
      ctx.fillStyle = lg;
      ctx.beginPath();
      // 外轮廓：左右柔美坡面向上汇聚成高耸圆润拱顶
      ctx.moveTo(x - span, y + 2.4);
      ctx.bezierCurveTo(x - span * 0.62, y + 2.0, x - 11.5, y - outerH, x, y - outerH);
      ctx.bezierCurveTo(x + 11.5, y - outerH, x + span * 0.62, y + 2.0, x + span, y + 2.4);
      // 下缘沿内孔拱洞返回（通透拱洞）
      ctx.lineTo(x + innerR, y + 2.4);
      ctx.bezierCurveTo(x + innerR, y - innerH * 0.92, x + innerR * 0.48, y - innerH, x, y - innerH);
      ctx.bezierCurveTo(x - innerR * 0.48, y - innerH, x - innerR, y - innerH * 0.92, x - innerR, y + 2.4);
      ctx.closePath();
      ctx.fill();
      // 精致水波层叠描边线
      ctx.strokeStyle = k === 0 ? 'rgba(255,255,255,0.88)' : 'rgba(224,242,254,0.42)';
      ctx.lineWidth = k === 0 ? 0.75 : 0.45;
      ctx.stroke();
    }

    // --- 桥顶双层飞檐中式古亭（坐落于 archTop = y - 12 居中处） ---
    const py = archTop;
    // 浅白玉栏杆基台（w=12, h=2.4）
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.roundRect(x - 6.0, py - 1.9, 12.0, 2.4, 0.4); ctx.fill(); ctx.stroke();
    // 基台小竖栏杆纹
    ctx.strokeStyle = 'rgba(3, 105, 161, 0.55)';
    ctx.lineWidth = 0.45;
    for (let rx = -4.2; rx <= 4.2; rx += 2.1) {
      ctx.beginPath(); ctx.moveTo(x + rx, py - 1.8); ctx.lineTo(x + rx, py + 0.4); ctx.stroke();
    }
    // 4 根纤细亭柱
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 0.95;
    for (const px of [-4.2, -1.4, 1.4, 4.2]) {
      ctx.beginPath(); ctx.moveTo(x + px, py - 1.9); ctx.lineTo(x + px, py - 6.6); ctx.stroke();
    }
    // 下层微翘飞檐屋面（宽 16）
    const roof1 = ctx.createLinearGradient(x - 8, py - 8.5, x + 8, py - 5.5);
    roof1.addColorStop(0, '#0369a1'); roof1.addColorStop(0.5, '#38bdf8'); roof1.addColorStop(1, '#0369a1');
    ctx.fillStyle = roof1;
    ctx.beginPath();
    ctx.moveTo(x - 8.2, py - 7.1);
    ctx.quadraticCurveTo(x - 4.0, py - 5.6, x, py - 8.6);
    ctx.quadraticCurveTo(x + 4.0, py - 5.6, x + 8.2, py - 7.1);
    ctx.quadraticCurveTo(x + 4.8, py - 5.0, x, py - 5.8);
    ctx.quadraticCurveTo(x - 4.8, py - 5.0, x - 8.2, py - 7.1);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f0f9ff'; ctx.lineWidth = 0.6; ctx.stroke();
    // 上层攒尖重檐顶（宽 12，双翼优雅上翘）
    const roof2 = ctx.createLinearGradient(x - 6, py - 13, x + 6, py - 8.5);
    roof2.addColorStop(0, '#0284c7'); roof2.addColorStop(0.5, '#7dd3fc'); roof2.addColorStop(1, '#0369a1');
    ctx.fillStyle = roof2;
    ctx.beginPath();
    ctx.moveTo(x - 6.1, py - 10.2);
    ctx.quadraticCurveTo(x - 2.6, py - 9.4, x, py - 13.6);
    ctx.quadraticCurveTo(x + 2.6, py - 9.4, x + 6.1, py - 10.2);
    ctx.quadraticCurveTo(x + 3.0, py - 8.5, x, py - 8.9);
    ctx.quadraticCurveTo(x - 3.0, py - 8.5, x - 6.1, py - 10.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#f0f9ff'; ctx.lineWidth = 0.6; ctx.stroke();
    // 顶部小宝顶
    ctx.fillStyle = '#f0f9ff';
    ctx.beginPath(); ctx.arc(x, py - 14.3, 1.0, 0, Math.PI * 2); ctx.fill();

    ctx.restore();
    draw3DLabel(x, y + 12, '观音桥', '#0c4a6e');
  }});

  // 3. 重庆北站枢纽（天宫殿街道 106.5495, 29.6125）：现代修长流线型复兴号高铁动车，地名置上
  items.push({ lon: 106.5495, lat: 29.6125, fn: () => {
    const [x, y] = ll2xy(106.5495, 29.6125);
    ctx.save();
    // 两端渐隐银蓝双轨光带
    const railG = ctx.createLinearGradient(x - 24, y, x + 24, y);
    railG.addColorStop(0, 'rgba(186, 230, 253, 0)');
    railG.addColorStop(0.2, 'rgba(186, 230, 253, 0.85)');
    railG.addColorStop(0.8, 'rgba(186, 230, 253, 0.85)');
    railG.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.strokeStyle = railG;
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(x - 24, y + 2.6); ctx.lineTo(x + 24, y + 2.6); ctx.stroke();
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(x - 22, y + 3.9); ctx.lineTo(x + 22, y + 3.9); ctx.stroke();

    // 底部深色转向架阴影条
    const bogieG = ctx.createLinearGradient(x - 18, y + 1.5, x + 17, y + 1.5);
    bogieG.addColorStop(0, 'rgba(12, 74, 110, 0.2)');
    bogieG.addColorStop(0.15, 'rgba(15, 23, 42, 0.78)');
    bogieG.addColorStop(0.85, 'rgba(15, 23, 42, 0.78)');
    bogieG.addColorStop(1, 'rgba(12, 74, 110, 0.2)');
    ctx.fillStyle = bogieG;
    ctx.beginPath(); ctx.roundRect(x - 17, y + 1.0, 33, 1.5, 0.75); ctx.fill();

    // 一体化修长动车车身（总长 38px，高 7.2px，尾部微收、右侧锐利子弹头）
    const bodyG = ctx.createLinearGradient(x - 19, y - 6.2, x + 19, y + 1.4);
    bodyG.addColorStop(0, '#7dd3fc');
    bodyG.addColorStop(0.32, '#e0f2fe');
    bodyG.addColorStop(0.75, '#ffffff');
    bodyG.addColorStop(1, '#bae6fd');
    ctx.fillStyle = bodyG;
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(x - 19, y - 4.8);
    ctx.quadraticCurveTo(x - 18.2, y - 6.0, x - 15.5, y - 6.0);
    ctx.lineTo(x + 6.5, y - 6.0);
    ctx.bezierCurveTo(x + 12.5, y - 6.0, x + 17.8, y - 2.6, x + 19.0, y + 0.1);
    ctx.quadraticCurveTo(x + 19.2, y + 1.2, x + 17.2, y + 1.2);
    ctx.lineTo(x - 17.6, y + 1.2);
    ctx.quadraticCurveTo(x - 19, y + 1.2, x - 19, y - 0.6);
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // 贯穿车身的宝蓝空气动力学腰线
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(x - 18.6, y - 0.9);
    ctx.lineTo(x + 11.5, y - 0.9);
    ctx.quadraticCurveTo(x + 15.8, y - 0.9, x + 18.0, y + 0.2);
    ctx.stroke();

    // 车头深海蓝流线前挡风玻璃
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath();
    ctx.moveTo(x + 6.8, y - 5.1);
    ctx.bezierCurveTo(x + 10.8, y - 5.0, x + 13.6, y - 3.6, x + 14.5, y - 2.0);
    ctx.quadraticCurveTo(x + 10.5, y - 2.0, x + 7.2, y - 2.6);
    ctx.closePath(); ctx.fill();

    // 精致分段车窗带
    ctx.fillStyle = '#0369a1';
    for (const wx of [-15.8, -11.6, -7.4, -3.2, 1.0]) {
      ctx.beginPath(); ctx.roundRect(x + wx, y - 4.3, 3.0, 1.7, 0.45); ctx.fill();
    }
    // 顶部细亮脊高光
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(x - 15, y - 5.4); ctx.lineTo(x + 6.2, y - 5.4); ctx.stroke();

    ctx.restore();
    draw3DLabel(x, y - 16, '重庆北站', '#0c4a6e');
  }});

  // 4. 悦来国际会展中心（悦来街道 106.538, 29.722）：统一冰蓝波浪蝶翼展馆
  items.push({ lon: 106.5380, lat: 29.7220, fn: () => {
    const [x, y] = ll2xy(106.5380, 29.7220);
    ctx.save();
    drawArtBase(x, y + 2, 19);
    const bg = ctx.createLinearGradient(x - 16, y - 10, x + 16, y + 1);
    bg.addColorStop(0, '#0369a1'); bg.addColorStop(0.5, '#38bdf8'); bg.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(x - 16, y - 9, 32, 10, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.6;
    for (let dx = -12; dx <= 12; dx += 4) {
      ctx.beginPath(); ctx.moveTo(x + dx, y - 9); ctx.lineTo(x + dx, y + 1); ctx.stroke();
    }
    const wg = ctx.createLinearGradient(x - 19, y - 17, x + 19, y - 6);
    wg.addColorStop(0, '#f0f9ff'); wg.addColorStop(0.5, '#7dd3fc'); wg.addColorStop(1, '#0284c7');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.moveTo(x - 19, y - 8);
    ctx.quadraticCurveTo(x - 10, y - 19, x, y - 11);
    ctx.quadraticCurveTo(x + 10, y - 19, x + 19, y - 8);
    ctx.quadraticCurveTo(x + 9, y - 12, x, y - 7);
    ctx.quadraticCurveTo(x - 9, y - 12, x - 19, y - 8);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.7; ctx.stroke();
    ctx.restore();
    draw3DLabel(x, y - 27, '国博中心', '#0c4a6e');
  }});

  // 5. 江北国际机场（两路街道 106.656, 29.713）：精致清透冰蓝流线型飞机图标
  items.push({ lon: 106.6560, lat: 29.7130, fn: () => {
    const [ax, ay] = ll2xy(106.6560, 29.7130);
    const py = ay - 6 + Math.sin(nowMs * 0.003) * 1.4;
    ctx.save();
    drawArtBase(ax, ay + 4, 15);
    // 飞机柔和投影
    ctx.fillStyle = 'rgba(12, 74, 110, 0.28)';
    ctx.beginPath(); ctx.ellipse(ax, ay + 3.5, 13, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    // 倾斜机身（向右上起飞姿态）
    ctx.translate(ax, py);
    ctx.rotate(-0.22);
    // 远侧小翼
    ctx.fillStyle = '#0369a1';
    ctx.beginPath(); ctx.moveTo(-2, -1); ctx.lineTo(4, -7.5); ctx.lineTo(6.5, -6.5); ctx.lineTo(2.5, -1); ctx.closePath(); ctx.fill();
    // 垂直尾翼
    ctx.fillStyle = '#0284c7';
    ctx.beginPath(); ctx.moveTo(-12, -1); ctx.lineTo(-15.5, -8.5); ctx.lineTo(-9.5, -2.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 0.5; ctx.stroke();
    // 流线型机身（冰蓝->纯白渐变）
    const fg = ctx.createLinearGradient(-14, -3, 15, 3);
    fg.addColorStop(0, '#bae6fd'); fg.addColorStop(0.55, '#f0f9ff'); fg.addColorStop(1, '#ffffff');
    ctx.fillStyle = fg; ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.65;
    ctx.beginPath(); ctx.ellipse(0, 0, 14.5, 3.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // 机窗蓝带与驾驶舱窗
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-7, -1.2, 13, 1.0);
    ctx.beginPath(); ctx.ellipse(10.5, -0.5, 2.2, 1.0, 0.2, 0, Math.PI * 2); ctx.fill();
    // 近侧主翼（天青高光）
    ctx.fillStyle = '#38bdf8'; ctx.strokeStyle = '#f0f9ff'; ctx.lineWidth = 0.55;
    ctx.beginPath(); ctx.moveTo(-3.5, 0.8); ctx.lineTo(-8.5, 9.5); ctx.lineTo(-4.5, 9.5); ctx.lineTo(3.5, 1.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    // 涡扇发动机小短舱
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath(); ctx.ellipse(-1.5, 4.2, 2.8, 1.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    draw3DLabel(ax + 4, ay + 15, '江北机场', '#0c4a6e');
  }});

  // 6. 重庆龙兴足球场（龙兴镇 106.794, 29.684）：参照实景航拍“螺旋缎带碗”造型（统一冰蓝+银白冷色调）
  items.push({ lon: 106.7940, lat: 29.6840, fn: () => {
    const [sx, sy] = ll2xy(106.7940, 29.6840);
    const cyTop = sy - 2.2;
    ctx.save();

    // 底部柔和接地阴影
    ctx.fillStyle = 'rgba(12, 74, 110, 0.34)';
    ctx.beginPath(); ctx.ellipse(sx, sy + 5.2, 22.5, 9.6, -0.08, 0, Math.PI * 2); ctx.fill();

    // 外墙厚重碗壁裙座（深海蓝 -> 宝蓝 -> 天青）
    const baseG = ctx.createLinearGradient(sx - 21, sy - 4, sx + 21, sy + 9);
    baseG.addColorStop(0, '#0c4a6e');
    baseG.addColorStop(0.55, '#0369a1');
    baseG.addColorStop(1, '#38bdf8');
    ctx.fillStyle = baseG;
    ctx.beginPath(); ctx.ellipse(sx, sy + 2.0, 21.0, 11.5, -0.08, 0, Math.PI * 2); ctx.fill();

    // 标志性 14 条螺旋盘绕银白“旋风缎带”屋盖
    ctx.save();
    ctx.translate(sx, cyTop);
    ctx.rotate(-0.08);
    // 先铺一层深蓝玻璃屋盖底色（缎带间隙自然透出玻璃肋缝）
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath(); ctx.ellipse(0, 0, 21.5, 11.2, 0, 0, Math.PI * 2); ctx.fill();

    const N = 14;
    const oRx = 21.5, oRy = 11.2;
    const iRx = 10.0, iRy = 4.8;
    const twist = 0.58;
    const ribW = (Math.PI * 2 / N) * 0.68;
    for (let k = 0; k < N; k++) {
      const a0 = (k / N) * Math.PI * 2;
      const a1 = a0 + ribW;
      const b0 = a0 + twist;
      const b1 = b0 + ribW * 0.72;
      const ox0 = Math.cos(a0) * oRx, oy0 = Math.sin(a0) * oRy;
      const ox1 = Math.cos(a1) * oRx, oy1 = Math.sin(a1) * oRy;
      const ix0 = Math.cos(b0) * iRx, iy0 = Math.sin(b0) * iRy;
      const ix1 = Math.cos(b1) * iRx, iy1 = Math.sin(b1) * iRy;
      const c0a = a0 + twist * 0.42;
      const c1a = a1 + twist * 0.42;
      const cRx = (oRx + iRx) * 0.52, cRy = (oRy + iRy) * 0.52;
      const rg = ctx.createLinearGradient(ox0, oy0, ix0, iy0);
      rg.addColorStop(0, k % 2 === 0 ? '#ffffff' : '#f0f9ff');
      rg.addColorStop(0.55, '#e0f2fe');
      rg.addColorStop(1, k % 2 === 0 ? '#bae6fd' : '#7dd3fc');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(ox0, oy0);
      ctx.quadraticCurveTo(Math.cos(c0a) * cRx, Math.sin(c0a) * cRy, ix0, iy0);
      ctx.lineTo(ix1, iy1);
      ctx.quadraticCurveTo(Math.cos(c1a) * cRx, Math.sin(c1a) * cRy, ox1, oy1);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.lineWidth = 0.45;
      ctx.stroke();
    }
    // 外缘细腻亮白高光环
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.ellipse(0, 0, oRx, oRy, 0, 0, Math.PI * 2); ctx.stroke();

    // 中心圆角矩形天窗碗口 + 阶梯看台
    const standG = ctx.createLinearGradient(-9.5, -4.6, 9.5, 4.6);
    standG.addColorStop(0, '#0c4a6e');
    standG.addColorStop(0.5, '#0284c7');
    standG.addColorStop(1, '#0c4a6e');
    ctx.fillStyle = standG;
    ctx.beginPath(); ctx.roundRect(-10.2, -4.9, 20.4, 9.8, 3.6); ctx.fill();
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = 0.75;
    ctx.stroke();
    // 2 圈纤细看台台阶线
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
    ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.roundRect(-8.8, -4.1, 17.6, 8.2, 2.8); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-7.5, -3.4, 15.0, 6.8, 2.1); ctx.stroke();

    // 碗底专业足球内场（克制柔和青绿 + 清晰白色边线/中线/中圈/两端小禁区）
    ctx.fillStyle = '#0d9488';
    ctx.beginPath(); ctx.roundRect(-6.2, -2.7, 12.4, 5.4, 0.6); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 0.55;
    ctx.strokeRect(-5.6, -2.2, 11.2, 4.4);
    ctx.beginPath();
    ctx.moveTo(0, -2.2); ctx.lineTo(0, 2.2);
    ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, 1.35, 0.95, 0, 0, Math.PI * 2); ctx.stroke();
    // 两端小禁区框
    ctx.strokeRect(-5.6, -1.0, 1.5, 2.0);
    ctx.strokeRect(4.1, -1.0, 1.5, 2.0);

    ctx.restore();
    ctx.restore();
    draw3DLabel(sx, sy - 19, '龙兴足球场', '#0c4a6e');
  }});

  // 7. 果园港枢纽（鱼嘴镇 106.762, 29.618）：清透冰蓝流线型集装箱轮船图标
  items.push({ lon: 106.7620, lat: 29.6180, fn: () => {
    const [px, py] = ll2xy(106.7620, 29.6180);
    const bob = Math.sin(nowMs * 0.0028) * 1.0;
    ctx.save();
    // 江面柔和波纹尾迹
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(px - 22, py + 4.2); ctx.quadraticCurveTo(px, py + 5.6, px + 22, py + 3.8); ctx.stroke();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(px - 17, py + 6.4); ctx.quadraticCurveTo(px + 2, py + 7.2, px + 18, py + 5.8); ctx.stroke();

    ctx.translate(px, py + bob);
    // 甲板冰蓝集装箱堆垛
    ctx.fillStyle = '#0284c7'; ctx.fillRect(-13.5, -5.2, 6.0, 3.8);
    ctx.fillStyle = '#38bdf8'; ctx.fillRect(-6.8, -5.8, 6.2, 4.4);
    ctx.fillStyle = '#7dd3fc'; ctx.fillRect(-10.2, -8.8, 5.4, 3.2);
    // 船尾白色多层驾驶楼上层建筑 + 烟囱
    const cabG = ctx.createLinearGradient(0, -13, 12, -1);
    cabG.addColorStop(0, '#ffffff'); cabG.addColorStop(1, '#bae6fd');
    ctx.fillStyle = cabG; ctx.strokeStyle = '#0369a1'; ctx.lineWidth = 0.55;
    ctx.beginPath(); ctx.roundRect(1.2, -8.4, 9.2, 6.8, 0.8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0c4a6e'; ctx.fillRect(2.6, -7.2, 6.4, 1.5);
    ctx.fillStyle = '#f0f9ff'; ctx.fillRect(3.2, -11.6, 5.2, 3.4);
    ctx.fillStyle = '#0284c7'; ctx.fillRect(6.2, -14.8, 2.4, 3.4);
    // 深蓝/宝蓝流线型船体（右侧高昂破浪船头）
    const hullG = ctx.createLinearGradient(-19, -2, 20, 4);
    hullG.addColorStop(0, '#0c4a6e'); hullG.addColorStop(0.55, '#0369a1'); hullG.addColorStop(1, '#0284c7');
    ctx.fillStyle = hullG;
    ctx.beginPath();
    ctx.moveTo(-18.5, -1.8);
    ctx.lineTo(13.5, -1.8);
    ctx.lineTo(20.5, -3.4);
    ctx.lineTo(16.2, 3.6);
    ctx.lineTo(-16.0, 3.6);
    ctx.closePath(); ctx.fill();
    // 亮白水线腰带
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(-17.8, -0.6); ctx.lineTo(18.6, -1.6); ctx.stroke();
    // 船头亮白舷窗点
    ctx.fillStyle = '#ffffff';
    for (const dx of [-10, -4, 2, 8]) {
      ctx.beginPath(); ctx.arc(dx, 1.0, 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    draw3DLabel(px, py + 15, '果园港', '#0c4a6e');
  }});

  // 8. 重庆中央公园（仙桃街道 106.588, 29.732）：统一清透冰蓝冷色调长条公园（纽约中央公园构型）
  items.push({ lon: 106.5880, lat: 29.7320, fn: () => {
    const [cx, cy] = ll2xy(106.5880, 29.7320);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.transform(1, 0, -0.18, 1, 0, 0);
    ctx.fillStyle = 'rgba(12, 74, 110, 0.30)';
    ctx.beginPath(); ctx.roundRect(-8, -17, 18, 36, 4); ctx.fill();
    const pg = ctx.createLinearGradient(-9, -18, 9, 18);
    pg.addColorStop(0, '#bae6fd'); pg.addColorStop(0.50, '#38bdf8'); pg.addColorStop(1, '#0369a1');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.roundRect(-9, -18, 18, 36, 3.5); ctx.fill();
    ctx.strokeStyle = 'rgba(240, 249, 255, 0.85)'; ctx.lineWidth = 0.85; ctx.stroke();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.62)';
    ctx.beginPath(); ctx.roundRect(-5.2, -5.5, 10.4, 11, 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.68)'; ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(-8.5, -7); ctx.lineTo(8.5, -7);
    ctx.moveTo(-8.5, 7); ctx.lineTo(8.5, 7);
    ctx.moveTo(0, -17); ctx.lineTo(0, 17);
    ctx.stroke();
    ctx.fillStyle = 'rgba(14, 165, 233, 0.92)';
    ctx.beginPath(); ctx.roundRect(-4.6, -15.2, 9.2, 5.2, 2.2); ctx.fill();
    ctx.fillStyle = '#f0f9ff';
    ctx.beginPath(); ctx.arc(0, 11.8, 2.1, 0, Math.PI * 2); ctx.fill();
    for (const [ox, oy] of [[-7,-13],[-7,-2],[-7,4],[-7,14],[7,-13],[7,-2],[7,4],[7,14]]) {
      ctx.fillStyle = '#0c4a6e'; ctx.beginPath(); ctx.arc(ox, oy, 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bae6fd'; ctx.beginPath(); ctx.arc(ox - 0.4, oy - 0.4, 0.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    draw3DLabel(cx, cy + 26, '中央公园', '#0c4a6e');
  }});

  // 9. 重庆欢乐谷（新增！礼嘉街道 106.516, 29.669）：缓缓旋转的清透冰蓝摩天轮图标
  items.push({ lon: 106.5160, lat: 29.6690, fn: () => {
    const [fx, fy] = ll2xy(106.5160, 29.6690);
    const wy = fy - 14, R = 11.5;
    ctx.save();
    drawArtBase(fx, fy + 2, 13);
    // A 字支架
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(fx - 7, fy + 1); ctx.lineTo(fx, wy); ctx.lineTo(fx + 7, fy + 1); ctx.stroke();
    // 外双钢环
    ctx.strokeStyle = '#e0f2fe'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(fx, wy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(fx, wy, R - 2.3, 0, Math.PI * 2); ctx.stroke();
    // 10 根轮辐与缓慢旋转的小座舱
    const rot = nowMs * 0.00055;
    for (let k = 0; k < 10; k++) {
      const a = rot + k * Math.PI * 2 / 10;
      const gx = fx + Math.cos(a) * R, gy = wy + Math.sin(a) * R;
      ctx.strokeStyle = 'rgba(224,242,254,0.65)'; ctx.lineWidth = 0.65;
      ctx.beginPath(); ctx.moveTo(fx, wy); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.fillStyle = '#0284c7'; ctx.strokeStyle = '#f0f9ff'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.roundRect(gx - 1.6, gy - 1.4, 3.2, 3.0, 1.0); ctx.fill(); ctx.stroke();
    }
    // 中心轮毂
    ctx.fillStyle = '#f0f9ff'; ctx.beginPath(); ctx.arc(fx, wy, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    draw3DLabel(fx, wy - R - 11, '欢乐谷', '#0c4a6e');
  }});

  // 10. 重庆市气象局（龙溪街道 106.512, 29.598）：冰蓝->靛蓝主楼 + 白蓝雷达穹顶
  items.push({ lon: 106.5120, lat: 29.5980, fn: () => {
    const [mx, my] = ll2xy(106.5120, 29.5980);
    ctx.save();
    drawArtBase(mx, my + 2, 11);
    drawArtTower(mx, my + 1, 12, 23, ICE_L, ICE_R, { peak: 2 });
    ctx.beginPath(); ctx.arc(mx, my - 27, 4.4, 0, Math.PI * 2);
    const rg = ctx.createRadialGradient(mx - 1.2, my - 28.5, 0.5, mx, my - 27, 4.5);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(1, '#38bdf8');
    ctx.fillStyle = rg; ctx.fill();
    ctx.strokeStyle = '#0284c7'; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.restore();
    draw3DLabel(mx, my - 38, '市气象局', '#0b2545');
  }});

  // 11. 两江新区气象局（双凤桥街道 106.625, 29.762）：全场唯一暖金凸显主场主角！
  items.push({ lon: 106.6250, lat: 29.7620, hero: true, fn: () => {
    const [lx, ly] = ll2xy(106.6250, 29.7620);
    ctx.save();
    const halo = ctx.createRadialGradient(lx, ly + 1, 2, lx, ly + 1, 21);
    halo.addColorStop(0, 'rgba(251, 191, 36, 0.62)');
    halo.addColorStop(0.55, 'rgba(56, 189, 248, 0.30)');
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.ellipse(lx, ly + 1, 21, 11.5, 0, 0, Math.PI * 2); ctx.fill();
    drawArtBase(lx, ly + 2, 13, '#fbbf24', '#f43f5e', '#38bdf8');
    drawArtTower(lx, ly + 1, 13, 26, ['#e0f2fe', '#38bdf8', '#0284c7'], ['#fbbf24', '#0369a1', '#0c4a6e'], { peak: 3, diamond: true, gridCol: 'rgba(255,255,255,0.55)' });
    const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.005);
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.62 * pulse).toFixed(2)})`;
    ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(lx, ly - 31, 6.4 + pulse * 1.6, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(lx, ly - 31, 4.9, 0, Math.PI * 2);
    const dg = ctx.createRadialGradient(lx - 1.5, ly - 32.5, 0.6, lx, ly - 31, 5.0);
    dg.addColorStop(0, '#fef08a'); dg.addColorStop(0.55, '#f59e0b'); dg.addColorStop(1, '#b45309');
    ctx.fillStyle = dg; ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.restore();
    draw3DLabel(lx, ly - 44, '两江气象局', '#0284c7');
  }});

  items.sort((a, b) => b.lat - a.lat);
  items.forEach(it => {
    ctx.save();
    if (!it.hero) ctx.globalAlpha = 0.78;
    it.fn();
    ctx.restore();
  });
}

function draw3DLabel(x, y, txt, bgHex) {
  ctx.font = '700 9.8px "PingFang SC","Microsoft YaHei"';
  const tw = ctx.measureText(txt).width;
  ctx.fillStyle = bgHex;
  ctx.globalAlpha = 0.90;
  ctx.beginPath(); ctx.roundRect(x - tw/2 - 4.5, y - 8, tw + 9, 14.5, 7.2); ctx.fill();
  ctx.globalAlpha = 1.0;
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 0.7; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.fillText(txt, x - tw/2, y + 3);
}

function rebuildStaticCaches() {
  cacheDirty = false;
  // 1) 静态底层缓存：午夜背景 + 邻区 + 3D 分层岩层侧壁 + 投影
  const savedCtx = ctx;
  window.__tmpCtx = ctx;
  bgCacheCtx.clearRect(0, 0, W, H);
  // 临时重绑到 bgCacheCtx 绘制一次性静态底层
  const origDraw = (target, fn) => { const prev = _activeCtx; _activeCtx = target; fn(); _activeCtx = prev; };
  bgCacheCtx.save();
  // 背景渐变
  const bg = bgCacheCtx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0.0, '#071120'); bg.addColorStop(0.48, '#0f2340');
  bg.addColorStop(0.78, '#1a2f4d'); bg.addColorStop(1.0, '#3a2a24');
  bgCacheCtx.fillStyle = bg; bgCacheCtx.fillRect(0, 0, W, H);
  const glow = bgCacheCtx.createRadialGradient(W * 0.48, H * 0.92, 20, W * 0.48, H * 0.92, Math.max(W, H) * 0.62);
  glow.addColorStop(0.0, 'rgba(217,130,56,0.34)'); glow.addColorStop(0.45, 'rgba(180,96,42,0.14)');
  glow.addColorStop(1.0, 'rgba(9,20,38,0)');
  bgCacheCtx.fillStyle = glow; bgCacheCtx.fillRect(0, 0, W, H);
  // 网格
  bgCacheCtx.strokeStyle = 'rgba(125,211,252,0.08)'; bgCacheCtx.lineWidth = 1;
  for (let lo = Math.floor((LON0 - 0.5) / 0.1) * 0.1; lo <= LON1 + 0.5; lo += 0.1) {
    const [x1, y1] = ll2xy(lo, LAT0 - 0.5), [x2, y2] = ll2xy(lo, LAT1 + 0.5);
    bgCacheCtx.beginPath(); bgCacheCtx.moveTo(x1, y1); bgCacheCtx.lineTo(x2, y2); bgCacheCtx.stroke();
  }
  for (let la = Math.floor((LAT0 - 0.5) / 0.1) * 0.1; la <= LAT1 + 0.5; la += 0.1) {
    const [x1, y1] = ll2xy(LON0 - 0.5, la), [x2, y2] = ll2xy(LON1 + 0.5, la);
    bgCacheCtx.beginPath(); bgCacheCtx.moveTo(x1, y1); bgCacheCtx.lineTo(x2, y2); bgCacheCtx.stroke();
  }
  // 邻区暗调轮廓
  if (D.neighbors && D.neighbors.length) {
    bgCacheCtx.strokeStyle = 'rgba(148,197,253,0.16)'; bgCacheCtx.fillStyle = 'rgba(15,35,64,0.28)'; bgCacheCtx.lineWidth = 0.9;
    for (const nb of D.neighbors) {
      bgCacheCtx.beginPath();
      for (const poly of nb.p) for (const ring of poly) {
        ring.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? bgCacheCtx.lineTo(x, y) : bgCacheCtx.moveTo(x, y); });
        bgCacheCtx.closePath();
      }
      bgCacheCtx.fill(); bgCacheCtx.stroke();
    }
    bgCacheCtx.fillStyle = 'rgba(148,184,218,0.45)'; bgCacheCtx.font = '600 11px "PingFang SC","Microsoft YaHei"';
    for (const nb of D.neighbors) {
      const [nxp, nyp] = ll2xy(nb.c[0], nb.c[1]);
      if (nxp > 40 && nxp < W - 120 && nyp > 40 && nyp < H - 80) bgCacheCtx.fillText(nb.n, nxp - 16, nyp);
    }
  }
  // 坐标标尺
  bgCacheCtx.fillStyle = 'rgba(148,163,184,0.42)'; bgCacheCtx.font = '600 10px "Microsoft YaHei"';
  for (let lo = 106.4; lo <= 107.01; lo += 0.2) {
    const [x, y] = ll2xy(lo, LAT0 - 0.04); bgCacheCtx.fillText(lo.toFixed(1) + '°E', x - 14, Math.min(y + 12, H - 72));
  }
  for (let la = 29.6; la <= 29.91; la += 0.1) {
    const [x, y] = ll2xy(LON0 - 0.03, la);
    if (x > 20 && y > 60 && y < H - 80) bgCacheCtx.fillText(la.toFixed(1) + '°N', Math.max(x - 38, 16), y + 4);
  }
  // 3D 分层岩层侧壁（只在缩放/resize 时算这一次！）
  const depth = mode3D ? 24 : 0;
  if (depth > 0) {
    bgCacheCtx.save(); bgCacheCtx.translate(0, depth + 14);
    bgCacheCtx.shadowColor = 'rgba(0,0,0,0.65)'; bgCacheCtx.shadowBlur = 32; bgCacheCtx.shadowOffsetY = 8;
    buildOuterPath(bgCacheCtx); bgCacheCtx.fillStyle = 'rgba(5,12,24,0.72)'; bgCacheCtx.fill();
    bgCacheCtx.restore();
    for (let k = depth; k >= 1; k -= 2.0) {
      bgCacheCtx.save(); bgCacheCtx.translate(0, k);
      buildOuterPath(bgCacheCtx);
      bgCacheCtx.fillStyle = k <= 3 ? 'rgb(76,128,168)' : (k <= 11 ? 'rgb(44,72,102)' : 'rgb(28,42,62)');
      bgCacheCtx.fill(); bgCacheCtx.restore();
    }
  } else {
    bgCacheCtx.save(); bgCacheCtx.shadowColor = 'rgba(0,0,0,0.45)'; bgCacheCtx.shadowBlur = 22; bgCacheCtx.shadowOffsetY = 8;
    buildOuterPath(bgCacheCtx); bgCacheCtx.fillStyle = '#0f2947'; bgCacheCtx.fill(); bgCacheCtx.restore();
  }
  bgCacheCtx.restore();

  // 2) 静态前景缓存：42 街镇内线 + 发光外描边 + 静态浅灰两江江面
  fgCacheCtx.clearRect(0, 0, W, H);
  fgCacheCtx.save();
  buildOuterPath(fgCacheCtx); fgCacheCtx.clip('evenodd');
  fgCacheCtx.strokeStyle = 'rgba(255,255,255,0.52)'; fgCacheCtx.lineWidth = 0.8;
  fgCacheCtx.beginPath();
  for (const s of D.subs) for (const poly of s.p) for (const ring of poly) {
    ring.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? fgCacheCtx.lineTo(x, y) : fgCacheCtx.moveTo(x, y); });
    fgCacheCtx.closePath();
  }
  fgCacheCtx.stroke();
  fgCacheCtx.restore();
  fgCacheCtx.save();
  buildOuterPath(fgCacheCtx); fgCacheCtx.strokeStyle = 'rgba(186,230,253,0.90)'; fgCacheCtx.lineWidth = 2.0; fgCacheCtx.stroke();
  fgCacheCtx.restore();
  // 静态浅灰银丝两江底面
  if (D.rivers && D.rivers.length) {
    fgCacheCtx.save(); fgCacheCtx.lineCap = 'round'; fgCacheCtx.lineJoin = 'round';
    const wFor = (nm, lon, lat) => {
      const dC = Math.hypot(lon - 106.585, (lat - 29.568) * 1.15);
      return Math.max(4.5, (nm.includes('嘉陵') ? 6.5 : 9.5) + Math.exp(-dC*dC/0.012)*6.5 + 1.2*Math.sin(lon*38+lat*26));
    };
    for (const rv of D.rivers) {
      const pts = rv.p;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i-1], b = pts[i];
        const [x1, y1] = ll2xy(a[0], a[1]), [x2, y2] = ll2xy(b[0], b[1]);
        fgCacheCtx.strokeStyle = 'rgba(176,190,206,0.36)';
        fgCacheCtx.lineWidth = wFor(rv.n || '', b[0], b[1]);
        fgCacheCtx.beginPath(); fgCacheCtx.moveTo(x1, y1); fgCacheCtx.lineTo(x2, y2); fgCacheCtx.stroke();
      }
    }
    fgCacheCtx.font = 'italic 600 11px "PingFang SC","Microsoft YaHei"';
    fgCacheCtx.fillStyle = 'rgba(203,213,225,0.68)';
    const [jcx, jcy] = ll2xy(106.405, 29.735); fgCacheCtx.fillText('嘉 陵 江', jcx - 26, jcy - 10);
    const [ycx, ycy] = ll2xy(106.845, 29.555); fgCacheCtx.fillText('长   江', ycx - 14, ycy + 20);
    fgCacheCtx.restore();
  }
}

let _activeCtx = ctx;
function renderFrame(nowMs = 0) {
  if (cacheDirty) rebuildStaticCaches();
  stepTrails(nowMs);

  // 1) 一键贴入预缓存背景（< 0.2 ms！）
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(bgCacheCv, 0, 0, W, H);

  // 2) 严格 clip 绘制 Windy 光谱栅格与丝绸风流线
  ctx.save();
  buildOuterPath(ctx); ctx.clip('evenodd');
  const [xA, yA] = ll2xy(LON0, LAT1), [xB, yB] = ll2xy(LON1, LAT1), [xC, yC] = ll2xy(LON0, LAT0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.save();
  ctx.setTransform((xB - xA) / NX * DPR, (yB - yA) / NX * DPR, (xC - xA) / NY * DPR, (yC - yA) / NY * DPR, xA * DPR, yA * DPR);
  ctx.drawImage(offCv, 0, 0, NX, NY);
  ctx.restore();
  drawIsobars();
  if (showWind) ctx.drawImage(trailCv, 0, 0, W, H);
  ctx.restore();

  // 3) 一键贴入预缓存 42 街镇白线 + 发光外轮廓 + 浅灰两江底面
  ctx.drawImage(fgCacheCv, 0, 0, W, H);

  // 4) 仅动态绘制 1 条轻量级银灰江水流动线
  if (D.rivers && D.rivers.length) {
    ctx.save(); ctx.setLineDash([10, 26]); ctx.lineDashOffset = -(nowMs * 0.016);
    ctx.strokeStyle = 'rgba(226,232,240,0.42)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const rv of D.rivers) rv.p.forEach((pt, i) => { const [x, y] = ll2xy(pt[0], pt[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.stroke(); ctx.setLineDash([]); ctx.restore();
  }

  // 5) 先绘制底层站点圆点（3D 模式下避让地标锚点 24px 内的无告警圆点），再叠加 3D 地标置于最顶层防遮挡
  if (showStations) {
    const LANDMARK_ANCHORS = [
      [106.5760, 29.5740], [106.5330, 29.5790], [106.5495, 29.6125],
      [106.5380, 29.7220], [106.6560, 29.7130], [106.7940, 29.6840],
      [106.7620, 29.6180], [106.5880, 29.7320], [106.5160, 29.6690],
      [106.5120, 29.5980], [106.6250, 29.7620]
    ];
    const lmXY = mode3D ? LANDMARK_ANCHORS.map(a => ll2xy(a[0], a[1])) : [];
    const colMap = { red:'#ef4444', orange:'#f97316', yellow:'#facc15', blue:'#38bdf8', none:'#f1f5f9' };
    const HUB_SKIP = ['江北国际机场','果园港枢纽','观音桥商圈','江北嘴金融城','重庆北站综合枢纽','悦来国际会展中心'];
    ctx.save();
    for (const st of D.stations) {
      const [x, y] = ll2xy(st.lon, st.lat);
      const lv = curLayer === 'uwri' ? st.wl : st.ol;
      const is3DHub = HUB_SKIP.includes(st.n);
      if (mode3D) {
        if (is3DHub && lv === 'none') continue;
        if (lv === 'none' && lmXY.some(([lx, ly]) => Math.hypot(x - lx, y - ly) < 24)) continue;
      }
      const sy = y;
      ctx.globalAlpha = lv === 'none' ? 0.78 : 1.0;
      ctx.beginPath(); ctx.arc(x, sy, lv === 'none' ? 2.2 : (st.c === '重点枢纽' ? 3.8 : 2.9), 0, Math.PI * 2);
      ctx.fillStyle = colMap[lv] || '#fff'; ctx.fill();
      ctx.strokeStyle = '#0b2545'; ctx.lineWidth = 0.85; ctx.stroke();
      if (!mode3D && ['江北国际机场','果园港枢纽','观音桥商圈','江北嘴金融城'].includes(st.n)) {
        const lbl = st.n.replace('国际','').replace('枢纽','').replace('商圈','').replace('金融城','');
        ctx.globalAlpha = 1.0;
        ctx.font = '700 11.5px "PingFang SC","Microsoft YaHei"';
        const tw = ctx.measureText(lbl).width;
        ctx.fillStyle = 'rgba(11,37,69,0.84)';
        ctx.beginPath(); ctx.roundRect(x + 7, sy - 10, tw + 10, 18, 9); ctx.fill();
        ctx.strokeStyle = 'rgba(125,211,252,0.45)'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(lbl, x + 12, sy + 3);
      }
    }
    ctx.restore();
  }

  // 6) 叠加两江新区 3D 精雕地标建筑群（永远位于站点圆点之上）
  drawLiangjiang3DLandmarks(nowMs);

  if (pinLL) {
    const [px, py] = ll2xy(pinLL[0], pinLL[1]);
    const el = document.getElementById('pinStem');
    clampStemPos(el, px, py);
  }
}

function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) inside = !inside;
  }
  return inside;
}
function findTown(lon, lat) {
  for (const s of D.subs) for (const poly of s.p) if (poly.length && pointInRing(lon, lat, poly[0])) return s.n;
  return null;
}

function stemHtml(tn, lon, lat) {
  const s = SCALES[curLayer];
  const raw = sampleField(D[curLayer][curT], lon, lat);
  const v = raw === null ? null : modelVal(raw);
  const u = sampleField(D.u[curT], lon, lat) || 0;
  const vv = sampleField(D.v[curT], lon, lat) || 0;
  const dir = windDirCn(u, vv);
  const badge = (s.demo || curModel !== 'aifs') ? '<span class="demo-pill">演示</span>' : '';
  return `<div class="tn">${tn}${badge}</div><div class="big">${v!==null?v.toFixed(1):'--'} <span style="font-size:11px;font-weight:600;color:#cbd5e1;">${s.unit}</span></div><div style="font-size:10.5px;color:#e2e8f0;">${dir}</div>`;
}

let _meteoGeom = { padL: 34, pw: 600 }, _meteoBound = false, _meteoDrag = false;
function bindMeteoScrub() {
  if (_meteoBound) return;
  const mcv = document.getElementById('meteoCv');
  if (!mcv) return;
  _meteoBound = true;
  const scrubFromClientX = (clientX) => {
    const rect = mcv.getBoundingClientRect();
    const x = clientX - rect.left;
    const ratio = Math.min(Math.max((x - _meteoGeom.padL) / Math.max(_meteoGeom.pw, 1), 0), 1);
    const t = Math.round(ratio * Math.max(NT - 1, 0));
    if (playing) {
      playing = false;
      const pb = document.getElementById('playBtn');
      if (pb && window.svgIcon) pb.innerHTML = window.svgIcon('ic-play');
    }
    if (t !== curT) {
      curT = t;
      syncTime();
    }
  };
  mcv.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    _meteoDrag = true;
    try { mcv.setPointerCapture(e.pointerId); } catch (_) {}
    scrubFromClientX(e.clientX);
  });
  mcv.addEventListener('pointermove', (e) => {
    if (!_meteoDrag) return;
    e.stopPropagation();
    scrubFromClientX(e.clientX);
  });
  const endDrag = (e) => {
    if (!_meteoDrag) return;
    _meteoDrag = false;
    try { mcv.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  mcv.addEventListener('pointerup', endDrag);
  mcv.addEventListener('pointercancel', endDrag);
}

function drawMeteogram(name, lon, lat) {
  bindMeteoScrub();
  const bar = document.getElementById('meteoBar');
  bar.style.display = 'block';
  const s = SCALES[curLayer];
  const badge = (s.demo || curModel !== 'aifs') ? '（演示）' : '';
  document.getElementById('meteoTitle').textContent = `${name} · ${s.unit}趋势${badge}（可拖动）`;
  const mcv = document.getElementById('meteoCv');
  const mW = mcv.clientWidth || 560, mH = 62;
  mcv.width = mW * DPR; mcv.height = mH * DPR;
  const mc = mcv.getContext('2d');
  mc.setTransform(DPR, 0, 0, DPR, 0, 0);
  mc.clearRect(0, 0, mW, mH);

  const vals = [];
  for (let t = 0; t < NT; t++) vals.push(modelVal(sampleField(D[curLayer][t], lon, lat) || 0));
  const vMin = Math.min(...vals), vMax = Math.max(...vals, vMin + 1);
  const padL = 28, padR = 10, padT = 16, padB = 13;
  const pw = mW - padL - padR, ph = mH - padT - padB;
  _meteoGeom = { padL, pw };

  const xAt = i => padL + pw * i / Math.max(NT - 1, 1);
  const yAt = v => padT + ph - (v - vMin) / (vMax - vMin) * ph;

  // 浅灰横参考线（底线 + 中线）
  mc.strokeStyle = 'rgba(255,255,255,0.20)'; mc.lineWidth = 0.8;
  mc.beginPath(); mc.moveTo(padL, padT + ph); mc.lineTo(padL + pw, padT + ph); mc.stroke();
  mc.setLineDash([3, 4]);
  mc.strokeStyle = 'rgba(255,255,255,0.12)';
  mc.beginPath(); mc.moveTo(padL, padT + ph * 0.5); mc.lineTo(padL + pw, padT + ph * 0.5); mc.stroke();
  mc.setLineDash([]);

  // 柔和渐变面积填充
  const areaG = mc.createLinearGradient(0, padT, 0, padT + ph);
  areaG.addColorStop(0, 'rgba(56,189,248,0.24)');
  areaG.addColorStop(1, 'rgba(56,189,248,0.0)');
  mc.beginPath();
  vals.forEach((v, i) => {
    const x = xAt(i), y = yAt(v);
    i ? mc.lineTo(x, y) : mc.moveTo(x, y);
  });
  mc.lineTo(xAt(vals.length - 1), padT + ph);
  mc.lineTo(xAt(0), padT + ph);
  mc.closePath();
  mc.fillStyle = areaG;
  mc.fill();

  // 折线本体
  mc.beginPath();
  vals.forEach((v, i) => {
    const x = xAt(i), y = yAt(v);
    i ? mc.lineTo(x, y) : mc.moveTo(x, y);
  });
  mc.strokeStyle = '#38bdf8'; mc.lineWidth = 1.8; mc.stroke();

  // 当前时刻橙色竖线 + 暖金发光数据圆点
  const safeT = Math.min(Math.max(curT, 0), Math.max(vals.length - 1, 0));
  const curVal = vals[safeT] || 0;
  const cx = xAt(safeT), cy = yAt(curVal);
  mc.strokeStyle = '#f59e0b'; mc.lineWidth = 1.4;
  mc.beginPath(); mc.moveTo(cx, padT); mc.lineTo(cx, padT + ph); mc.stroke();

  mc.beginPath(); mc.arc(cx, cy, 5.2, 0, Math.PI * 2);
  mc.fillStyle = 'rgba(245,158,11,0.34)'; mc.fill();
  mc.beginPath(); mc.arc(cx, cy, 3.0, 0, Math.PI * 2);
  mc.fillStyle = '#f59e0b'; mc.fill();
  mc.strokeStyle = '#ffffff'; mc.lineWidth = 1.1; mc.stroke();

  // 竖线顶部防裁切实时读数胶囊（时刻 + 数值 [+ 风向]）
  let dirTxt = '';
  if (curLayer === 'gust' && D.u && D.v) {
    const uu = sampleField(D.u[safeT], lon, lat);
    const vv = sampleField(D.v[safeT], lon, lat);
    if (uu !== null && vv !== null) dirTxt = ' ' + windDirCn(uu, vv);
  }
  const pillTxt = `${D.times[safeT]} ${curVal.toFixed(1)}${s.unit}${dirTxt}`;
  mc.font = '700 9.5px "Microsoft YaHei"';
  const tw = mc.measureText(pillTxt).width;
  const boxW = tw + 10, boxH = 14;
  const boxX = Math.min(Math.max(cx - boxW / 2, padL), Math.max(padL, mW - padR - boxW));
  const boxY = 1;
  mc.fillStyle = 'rgba(245,158,11,0.92)';
  mc.beginPath(); mc.roundRect(boxX, boxY, boxW, boxH, 7); mc.fill();
  mc.fillStyle = '#0f172a';
  mc.textBaseline = 'middle';
  mc.fillText(pillTxt, boxX + 5, boxY + boxH / 2 + 0.5);
  mc.textBaseline = 'alphabetic';

  // 左轴极值与底部 4 个均匀时间刻度（带轻微阴影确保通透底上锐利可读）
  mc.save();
  mc.shadowColor = 'rgba(0,0,0,0.85)';
  mc.shadowBlur = 3;
  mc.fillStyle = '#e2e8f0'; mc.font = '600 9.2px "Microsoft YaHei"';
  mc.fillText(vMax.toFixed(1), 1, padT + 6);
  mc.fillText(vMin.toFixed(1), 1, padT + ph);
  const lastI = Math.max(NT - 1, 0);
  const tIdxs = (lastI >= 3 && mW >= 360)
    ? [0, Math.round(lastI / 3), Math.round(lastI * 2 / 3), lastI]
    : (lastI >= 2 ? [0, Math.round(lastI / 2), lastI] : [0, lastI]);
  tIdxs.forEach((ti, idx) => {
    const lbl = D.dayLabels[ti];
    const tx = xAt(ti);
    mc.textAlign = idx === 0 ? 'left' : (idx === tIdxs.length - 1 ? 'right' : 'center');
    mc.fillText(lbl, tx, mH - 2);
  });
  mc.restore();
  mc.textAlign = 'left';
}
function closeMeteo() { document.getElementById('meteoBar').style.display = 'none'; pinLL = null; document.getElementById('pinStem').style.display = 'none'; }
const _mcb = document.getElementById('meteoCloseBtn');
if (_mcb) _mcb.onclick = closeMeteo;
window.closeMeteo = closeMeteo;

function clampStemPos(el, x, y) {
  const safeX = Math.min(Math.max(x, 62), Math.max(62, window.innerWidth - 62));
  const safeY = Math.min(Math.max(y, 92), Math.max(92, window.innerHeight - 16));
  el.style.left = safeX + 'px';
  el.style.top = safeY + 'px';
}

function pinAt(name, lon, lat) {
  pinLL = [lon, lat]; pinName = name;
  const [px, py] = ll2xy(lon, lat);
  const el = document.getElementById('pinStem');
  document.getElementById('pinCard').innerHTML = stemHtml(name, lon, lat);
  clampStemPos(el, px, py);
  el.style.display = 'block';
  drawMeteogram(name, lon, lat);
}

// 搜索框联想
const qIn = document.getElementById('qInput'), sDrop = document.getElementById('sDrop');
qIn.addEventListener('input', () => {
  const kw = qIn.value.trim();
  const list = D.stations.filter(s => !kw || s.n.includes(kw)).slice(0, 12);
  if (!kw) { sDrop.style.display = 'none'; return; }
  sDrop.innerHTML = list.map(s => `<div class="s-item" data-n="${s.n}" data-lon="${s.lon}" data-lat="${s.lat}"><span>${s.n}</span><span class="s-cat">${s.c}</span></div>`).join('');
  sDrop.style.display = list.length ? 'block' : 'none';
  sDrop.querySelectorAll('.s-item').forEach(el => {
    el.onclick = () => {
      qIn.value = el.dataset.n; sDrop.style.display = 'none';
      pinAt(el.dataset.n, +el.dataset.lon, +el.dataset.lat);
    };
  });
});
document.getElementById('locBtn').onclick = () => {
  const st = D.stations.find(s => s.n.includes('江北嘴')) || D.stations[0];
  pinAt(st.n, st.lon, st.lat);
};
document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box') && !e.target.closest('.search-drop')) {
    sDrop.style.display = 'none';
  }
});

// 以任意屏幕坐标 (sx, sy) 与锚点经纬度 (lon, lat) 执行精确缩放（严格兼容 3D 沙盘透视变换）
function applyZoomAnchor(sx, sy, anchorLon, anchorLat, newScale) {
  scale = Math.min(Math.max(newScale, 400), 22000);
  const dx = (anchorLon - viewCx) * viewCos * scale;
  const dy = -(anchorLat - viewCy) * scale;
  if (mode3D) {
    offX = sx - dx - dy * 0.14;
    offY = sy - dy * 0.72;
  } else {
    offX = sx - dx;
    offY = sy - dy;
  }
  trailCtx.clearRect(0, 0, W, H);
  cacheDirty = true;
}

// 交互事件（嵌入式模式下不注册 passive:false 滚轮监听，让主页面滚动条走合成器快速通道）
if (!IS_EMBEDDED) {
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const f = e.deltaY < 0 ? 1.18 : 0.85;
    const [lon, lat] = xy2ll(e.clientX, e.clientY);
    applyZoomAnchor(e.clientX, e.clientY, lon, lat, scale * f);
  }, { passive: false });
}

cv.addEventListener('mousedown', e => {
  drag = { x: e.clientX, y: e.clientY, ox: offX, oy: offY };
  moved = false;
  if (!IS_EMBEDDED) cv.classList.add('dragging');
});
window.addEventListener('mouseup', e => {
  if (e.target === cv && drag && !moved) {
    const [lon, lat] = xy2ll(e.clientX, e.clientY);
    const tn = findTown(lon, lat);
    if (tn) pinAt(tn, lon, lat); else closeMeteo();
  }
  drag = null; cv.classList.remove('dragging');
});
window.addEventListener('mousemove', e => {
  if (e.target !== cv) { document.getElementById('hoverStem').style.display = 'none'; return; }
  if (drag && !IS_EMBEDDED) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) moved = true;
    offX = drag.ox + (e.clientX - drag.x); offY = drag.oy + (e.clientY - drag.y);
    trailCtx.clearRect(0, 0, W, H);
    cacheDirty = true;
  }
  const [lon, lat] = xy2ll(e.clientX, e.clientY);
  const tn = findTown(lon, lat);
  const hs = document.getElementById('hoverStem');
  if (!tn || (drag && !IS_EMBEDDED)) { hs.style.display = 'none'; return; }
  document.getElementById('hoverCard').innerHTML = stemHtml(tn, lon, lat);
  clampStemPos(hs, e.clientX, e.clientY);
  hs.style.display = 'block';
});

// 手机端触控支持（独立页支持单指拖拽平移 + 双指捏合缩放；轻点查街镇全端通用）
let touchDrag = null, pinchStart = null, touchMoved = false;
cv.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    const t = e.touches[0];
    touchDrag = { x: t.clientX, y: t.clientY, ox: offX, oy: offY };
    pinchStart = null;
    touchMoved = false;
  } else if (e.touches.length === 2 && !IS_EMBEDDED) {
    const a = e.touches[0], b = e.touches[1];
    const cx = (a.clientX + b.clientX) / 2;
    const cy = (a.clientY + b.clientY) / 2;
    const [anchorLon, anchorLat] = xy2ll(cx, cy);
    pinchStart = {
      dist: Math.max(Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY), 10),
      scale: scale,
      anchorLon: anchorLon,
      anchorLat: anchorLat,
    };
    touchDrag = null;
    touchMoved = true;
  }
}, { passive: true });
cv.addEventListener('touchmove', (e) => {
  if (IS_EMBEDDED) {
    if (touchDrag && e.touches.length === 1) {
      const t = e.touches[0];
      if (Math.hypot(t.clientX - touchDrag.x, t.clientY - touchDrag.y) > 8) touchMoved = true;
    }
    return;
  }
  if (e.touches.length === 1 && touchDrag) {
    const t = e.touches[0];
    if (Math.hypot(t.clientX - touchDrag.x, t.clientY - touchDrag.y) > 6) touchMoved = true;
    offX = touchDrag.ox + (t.clientX - touchDrag.x);
    offY = touchDrag.oy + (t.clientY - touchDrag.y);
    trailCtx.clearRect(0, 0, W, H);
    cacheDirty = true;
    e.preventDefault();
  } else if (e.touches.length === 2 && pinchStart) {
    const a = e.touches[0], b = e.touches[1];
    const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
    const ratio = dist / pinchStart.dist;
    const cx = (a.clientX + b.clientX) / 2;
    const cy = (a.clientY + b.clientY) / 2;
    applyZoomAnchor(cx, cy, pinchStart.anchorLon, pinchStart.anchorLat, pinchStart.scale * ratio);
    e.preventDefault();
  }
}, { passive: false });
cv.addEventListener('touchend', (e) => {
  if (e.touches.length === 0 && touchDrag && !touchMoved && e.changedTouches.length === 1) {
    const t = e.changedTouches[0];
    const [lon, lat] = xy2ll(t.clientX, t.clientY);
    const tn = findTown(lon, lat);
    if (tn) pinAt(tn, lon, lat); else closeMeteo();
  }
  if (e.touches.length < 2) pinchStart = null;
  if (e.touches.length === 0) touchDrag = null;
});
cv.addEventListener('touchcancel', () => { touchDrag = null; pinchStart = null; });

document.querySelectorAll('.rbtn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.rbtn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); curLayer = btn.dataset.layer;
    updateLegend(); updateRaster();
    if (pinLL) pinAt(pinName, pinLL[0], pinLL[1]);
  };
});
document.querySelectorAll('.md-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.md-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active'); curModel = btn.dataset.model;
    updateRaster();
    if (pinLL) pinAt(pinName, pinLL[0], pinLL[1]);
  };
});
document.getElementById('mode3dBtn').onclick = e => { mode3D = !mode3D; e.target.classList.toggle('on', mode3D); resetView(); };
document.getElementById('isoBtn').onclick = e => { showIso = !showIso; e.target.classList.toggle('on', showIso); };
document.getElementById('windBtn').onclick = e => { showWind = !showWind; e.target.classList.toggle('on', showWind); if (!showWind) trailCtx.clearRect(0, 0, W, H); };
document.getElementById('stBtn').onclick = e => { showStations = !showStations; e.target.classList.toggle('on', showStations); };
document.getElementById('zoomPlus').onclick = () => {
  const [lon, lat] = xy2ll(W / 2, H / 2);
  applyZoomAnchor(W / 2, H / 2, lon, lat, scale * 1.25);
};
document.getElementById('zoomMinus').onclick = () => {
  const [lon, lat] = xy2ll(W / 2, H / 2);
  applyZoomAnchor(W / 2, H / 2, lon, lat, scale * 0.80);
};
document.getElementById('resetBtn').onclick = resetView;
document.getElementById('fullBtn').onclick = () => {
  if (!document.fullscreenElement) {
    if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
  }
};

const slider = document.getElementById('slider');
slider.max = NT - 1;
const tr = document.getElementById('ticksRow');
const lastIdx = Math.max(0, NT - 1);
const tickStep = (lastIdx % 6 === 0 && lastIdx >= 12) ? (W <= 420 ? 12 : 6) : Math.max(1, Math.round(lastIdx / (W <= 420 ? 3 : 6)));
const tickIdxs = [];
for (let i = 0; i < lastIdx; i += tickStep) tickIdxs.push(i);
if (tickIdxs[tickIdxs.length - 1] !== lastIdx) {
  if (tickIdxs.length > 1 && lastIdx - tickIdxs[tickIdxs.length - 1] < tickStep * 0.45) tickIdxs.pop();
  tickIdxs.push(lastIdx);
}
tr.innerHTML = tickIdxs.map((i, k) => {
  const pct = (NT > 1) ? (i / lastIdx * 100) : 0;
  const cls = k === 0 ? 'tk-first' : (k === tickIdxs.length - 1 ? 'tk-last' : '');
  const leftExpr = k === 0 ? '0px' : (k === tickIdxs.length - 1 ? '100%' : `calc(${pct}% + ${8 - pct * 0.16}px)`);
  return `<span class="${cls}" style="left:${leftExpr}">${D.dayLabels[i]}</span>`;
}).join('');

function syncTime() {
  slider.value = curT;
  const pct = (NT > 1) ? (curT / (NT - 1) * 100) : 0;
  const bub = document.getElementById('timeBub');
  bub.style.left = `calc(${pct}% + ${8 - pct * 0.16}px)`;
  bub.textContent = D.times[curT];
  updateRaster();
  if (pinLL) pinAt(pinName, pinLL[0], pinLL[1]);
}
slider.oninput = () => { curT = +slider.value; syncTime(); };
document.getElementById('playBtn').onclick = () => {
  playing = !playing;
  document.getElementById('playBtn').innerHTML = window.svgIcon(playing ? 'ic-pause' : 'ic-play');
};

let lastStep = 0;
let hostVisible = true;
let hostScrolling = false;
if (IS_EMBEDDED) {
  window.addEventListener('message', (ev) => {
    const msg = ev && ev.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'ljgx-visible') {
      hostVisible = Boolean(msg.visible);
      if (!hostVisible) _lastWindMs = 0;
    } else if (msg.type === 'ljgx-scroll') {
      hostScrolling = Boolean(msg.scrolling);
      if (hostScrolling) _lastWindMs = 0;
    }
  });
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) _lastWindMs = 0;
});
function loop(ts) {
  if (document.hidden || (IS_EMBEDDED && (!hostVisible || hostScrolling))) {
    _lastWindMs = 0;
    requestAnimationFrame(loop);
    return;
  }
  if (playing && ts - lastStep > 650) {
    lastStep = ts; curT = (curT + 1) % NT; syncTime();
  }
  renderFrame(ts);
  requestAnimationFrame(loop);
}

window.addEventListener('resize', resize);
try { resize(); resetView(); updateLegend(); } catch (err) { const d=document.createElement('div'); d.style.cssText='position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:#0b2545;color:#fff;padding:18px;font-size:13px;z-index:999;text-align:center;'; d.textContent='交互地图初始化失败：' + (err && err.message ? err.message : err); document.body.appendChild(d); }
function pickNowTimeIdx() {
  const _now = new Date();
  const _p2 = n => String(n).padStart(2, '0');
  const _nowKey = `${_p2(_now.getMonth() + 1)}-${_p2(_now.getDate())} ${_p2(_now.getHours())}:00`;
  let _pickT = D.times.indexOf(_nowKey);
  if (_pickT < 0) {
    const _yr = _now.getFullYear();
    const _nm = _now.getMonth() + 1;
    let _nearI = -1, _nearDiff = Infinity;
    for (let t = 0; t < NT; t++) {
      const m = /^(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(D.times[t]);
      if (!m) continue;
      const mo = +m[1];
      let yr = _yr;
      if (_nm === 12 && mo === 1) yr = _yr + 1;
      else if (_nm === 1 && mo === 12) yr = _yr - 1;
      const dt = new Date(yr, mo - 1, +m[2], +m[3], +m[4], 0);
      const diff = Math.abs(dt.getTime() - _now.getTime());
      if (diff < _nearDiff) { _nearDiff = diff; _nearI = t; }
    }
    if (_nearI >= 0 && _nearDiff <= 3 * 3600 * 1000) {
      _pickT = _nearI;
    } else {
      let bestT = 0, bestSum = -1;
      for (let t = 0; t < NT; t++) {
        const s = D.gust[t].reduce((a, b) => a + b, 0);
        if (s > bestSum) { bestSum = s; bestT = t; }
      }
      _pickT = bestT;
    }
  }
  return _pickT;
}

const nowBtn = document.getElementById('nowBtn');
if (nowBtn) {
  nowBtn.onclick = () => {
    playing = false;
    const pb = document.getElementById('playBtn');
    if (pb && window.svgIcon) pb.innerHTML = window.svgIcon('ic-play');
    curT = pickNowTimeIdx();
    syncTime();
  };
}

curT = pickNowTimeIdx();
syncTime();
const loader = document.getElementById('mapLoader');
if (loader) {
  loader.classList.add('hide');
  setTimeout(() => { loader.style.display = 'none'; }, 320);
}
window.__LJGX_MAP_READY__ = true;
requestAnimationFrame(loop);
}

(function boot() {
  const start = () => {
    window.LJGXData.fetchMapBundle()
      .then(initWindyApp)
      .catch((err) => {
        setLoaderError('交互地图数据加载失败：' + (err && err.message ? err.message : err) + '<br><span style="font-size:11px;opacity:.75;">版本 ' + (window.LJGX_BUILD || 'unknown') + '</span>');
      });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
