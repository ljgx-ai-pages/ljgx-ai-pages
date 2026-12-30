(function () {
  var LEVEL_ORDER = { none: 0, blue: 1, yellow: 2, orange: 3, red: 4 };
  var LEVEL_CN = { none: '无告警', blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色' };
  var LEVEL_COLOR = { none: '#94a3b8', blue: '#2563eb', yellow: '#eab308', orange: '#f97316', red: '#dc2626' };
  var LEVEL_BG = { red: '#fef2f2', orange: '#fff7ed', yellow: '#fefce8', blue: '#eff6ff', none: '#f1f5f9' };
  var LEVEL_FG = { red: '#b91c1c', orange: '#c2410c', yellow: '#a16207', blue: '#1d4ed8', none: '#475569' };
  var LEVEL_DOT = { red: '#ef4444', orange: '#f97316', yellow: '#eab308', blue: '#3b82f6', none: '#cbd5e1' };

  var CHUNK_B64_CHARS = 196608; // 必须与 scripts/export_jsonp_mapdata.py 保持一致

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
    var bar = document.createElement('div');
    bar.className = 'file-warn';
    bar.textContent = '当前为本地 file:// 直开模式，浏览器会拦截数据请求。请双击运行 scripts\\start_local_preview.ps1 启动本地预览服务。';
    var host = target || document.body;
    host.insertBefore(bar, host.firstChild);
  }

  function errMsg(e) {
    if (!e) return '未知错误';
    return e.message ? e.message : String(e);
  }

  function withNoCache(url) {
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + '_t=' + Date.now();
  }

  function buildTag() {
    try {
      if (window.LJGX_BUILD) return String(window.LJGX_BUILD);
    } catch (e) {}
    return 't' + Date.now();
  }

  function withBuild(url) {
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'b=' + encodeURIComponent(buildTag());
  }

  // 调试开关：?transport=js 强制走 <script> 分片通道（用于验证微信兼容路径）
  function forceScriptTransport() {
    try {
      return window.LJGX_FORCE_TRANSPORT === 'js' ||
        /[?&]transport=js(&|$)/.test(window.location.search || '');
    } catch (e) {
      return false;
    }
  }

  /* ------------------------- 通道一：XMLHttpRequest ------------------------- */
  function xhrOnce(url, timeoutMs, responseType) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      try {
        xhr.open('GET', withNoCache(url), true);
        if (responseType) xhr.responseType = responseType;
        xhr.timeout = timeoutMs || 20000;
      } catch (e) {
        reject(e);
        return;
      }
      xhr.onload = function () {
        var st = xhr.status;
        if (st >= 200 && st < 300) {
          resolve(xhr.response);
        } else {
          reject(new Error('HTTP ' + st));
        }
      };
      xhr.onerror = function () { reject(new Error('网络请求失败')); };
      xhr.ontimeout = function () { reject(new Error('请求超时')); };
      xhr.onabort = function () { reject(new Error('请求中断')); };
      try {
        xhr.send();
      } catch (e2) {
        reject(e2);
      }
    });
  }

  /* ------------------------- 通道二：<script> 脚本加载 ------------------------- */
  // 微信 X5/XWEB 对 2.27MB 二进制响应体的读取存在兼容缺陷，<script> 标签加载
  // 不受 fetch/XHR/响应体类型限制，是最保守可靠的通道。
  function loadScript(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('脚本加载超时'));
      }, timeoutMs || 20000);
      function cleanup() {
        clearTimeout(timer);
        s.onload = null;
        s.onerror = null;
        try { if (s.parentNode) s.parentNode.removeChild(s); } catch (e) {}
      }
      s.onload = function () {
        if (done) return;
        done = true;
        cleanup();
        resolve();
      };
      s.onerror = function () {
        if (done) return;
        done = true;
        cleanup();
        reject(new Error('脚本加载失败'));
      };
      try {
        s.async = true;
        s.src = url;
        (document.head || document.getElementsByTagName('head')[0] || document.documentElement).appendChild(s);
      } catch (e) {
        done = true;
        cleanup();
        reject(e);
      }
    });
  }

  function scriptGlobal(url, globalName, timeoutMs, label) {
    return new Promise(function (resolve, reject) {
      try { window[globalName] = null; } catch (e) { window[globalName] = undefined; }
      loadScript(withNoCache(url), timeoutMs).then(function () {
        var g = window[globalName];
        if (g === null || typeof g === 'undefined') {
          reject(new Error(label + '内容为空'));
        } else {
          resolve(g);
        }
      }, function (e2) {
        reject(e2);
      });
    });
  }

  function loadBinChunks(expectedBytes) {
    return new Promise(function (resolve, reject) {
      var b64Len = Math.ceil(expectedBytes / 3) * 4;
      var parts = Math.ceil(b64Len / CHUNK_B64_CHARS);
      if (!parts || parts > 99) {
        reject(new Error('分片数量异常:' + parts));
        return;
      }
      window.__LJGX_BIN_PARTS__ = [];
      var arr = window.__LJGX_BIN_PARTS__;
      var nextIdx = 0;
      function pad2(n) { return n < 10 ? '0' + n : '' + n; }
      function worker() {
        if (nextIdx >= parts) return Promise.resolve();
        var i = nextIdx++;
        var url = withBuild('./data/map_fields_' + pad2(i) + '.js');
        function attempt(n) {
          return loadScript(url, 25000).then(function () {
            if (typeof arr[i] !== 'string' || !arr[i].length) {
              throw new Error('分片' + i + '内容缺失');
            }
            return worker();
          }, function (e) {
            if (n < 2) return attempt(n + 1);
            throw e;
          });
        }
        return attempt(1);
      }
      var workers = [];
      var nw = Math.min(4, parts);
      for (var w = 0; w < nw; w++) workers.push(worker());
      Promise.all(workers).then(function () {
        var s = '';
        for (var i = 0; i < parts; i++) {
          if (typeof arr[i] !== 'string') throw new Error('分片' + i + '缺失');
          s += arr[i];
        }
        if (s.length !== b64Len) {
          throw new Error('分片总长度不符(' + s.length + '/' + b64Len + ')');
        }
        var bin = atob(s);
        if (bin.length !== expectedBytes) {
          throw new Error('解码字节数不符(' + bin.length + '/' + expectedBytes + ')');
        }
        var bytes = new Uint8Array(bin.length);
        for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
        resolve(bytes.buffer);
      }).then(null, function (e) {
        reject(e);
      });
    });
  }

  /* ------------------------- 数据装配 ------------------------- */
  function assembleBundle(meta, buf) {
    var nx = meta.nx;
    var ny = meta.ny;
    var nt = meta.nt || (meta.times ? meta.times.length : 0);
    var keys = meta.fieldKeys || ['uwri', 'rain', 'gust', 'temp', 'radar', 'cloud', 'pres', 'aqi', 'u', 'v'];
    var frameLen = nx * ny;
    var i16 = new Int16Array(buf);
    var data = {};
    for (var kk in meta) {
      if (Object.prototype.hasOwnProperty.call(meta, kk)) data[kk] = meta[kk];
    }
    var offset = 0;
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var frames = new Array(nt);
      for (var t = 0; t < nt; t++) {
        frames[t] = i16.subarray(offset, offset + frameLen);
        offset += frameLen;
      }
      data[key] = frames;
    }
    return data;
  }

  /* ------------------------- 对外接口 ------------------------- */
  function fetchSummary() {
    return new Promise(function (resolve, reject) {
      var xhrP = xhrOnce('./data/forecast_summary.json', 12000, '').then(function (txt) {
        var obj = null;
        try { obj = JSON.parse(txt); } catch (e) { obj = null; }
        if (!obj) throw new Error('JSON 解析失败');
        return obj;
      });
      xhrP.then(resolve, function (e1) {
        scriptGlobal('./data/forecast_summary.js', '__LJGX_SUMMARY__', 20000, '预报摘要').then(function (obj) {
          resolve(obj);
        }, function (e2) {
          reject(new Error('拉取预报摘要失败[XHR:' + errMsg(e1) + ' / JS:' + errMsg(e2) + ']'));
        });
      });
    });
  }

  function fetchMapBundle() {
    return new Promise(function (resolve, reject) {
      var forceJs = forceScriptTransport();

      // 1) 地图元数据
      var metaP = forceJs
        ? Promise.reject(new Error('force-js'))
        : xhrOnce('./data/map_meta.json', 12000, '').then(function (txt) {
            var obj = null;
            try { obj = JSON.parse(txt); } catch (e) { obj = null; }
            if (!obj || !obj.nx) throw new Error('JSON 解析失败');
            return obj;
          });

      var metaAll = metaP.then(null, function (e1) {
        return scriptGlobal('./data/map_meta.js', '__LJGX_MAP_META__', 25000, '地图元数据').then(function (obj) {
          return obj;
        }, function (e2) {
          throw new Error('地图元数据加载失败[XHR:' + errMsg(e1) + ' / JS:' + errMsg(e2) + ']');
        });
      });

      metaAll.then(function (meta) {
        var nx = meta.nx;
        var ny = meta.ny;
        var nt = meta.nt || (meta.times ? meta.times.length : 0);
        var keys = meta.fieldKeys || ['uwri', 'rain', 'gust', 'temp', 'radar', 'cloud', 'pres', 'aqi', 'u', 'v'];
        var expectedBytes = keys.length * nt * nx * ny * 2;

        // 2) 栅格二进制（先 XHR，失败自动切 <script> 分片）
        var binP = forceJs
          ? Promise.reject(new Error('force-js'))
          : xhrOnce('./data/map_fields.bin', 8000, 'arraybuffer').then(function (buf) {
              if (!buf || typeof buf.byteLength !== 'number') throw new Error('响应类型不支持');
              if (buf.byteLength !== expectedBytes) {
                throw new Error('字节数不符(' + buf.byteLength + '/' + expectedBytes + ')');
              }
              return buf;
            });

        return binP.then(null, function (e1) {
          return loadBinChunks(expectedBytes).then(function (buf) {
            return buf;
          }, function (e2) {
            throw new Error('栅格数据加载失败[XHR:' + errMsg(e1) + ' / JS:' + errMsg(e2) + ']');
          });
        }).then(function (buf) {
          if (buf.byteLength !== expectedBytes) {
            throw new Error('栅格二进制字节数不匹配: 实收 ' + buf.byteLength + ', 期望 ' + expectedBytes);
          }
          return assembleBundle(meta, buf);
        });
      }).then(resolve, function (err) {
        reject(err);
      });
    });
  }

  window.LJGXData = {
    version: 'jsonp-v3',
    LEVEL_ORDER: LEVEL_ORDER,
    LEVEL_CN: LEVEL_CN,
    LEVEL_COLOR: LEVEL_COLOR,
    LEVEL_BG: LEVEL_BG,
    LEVEL_FG: LEVEL_FG,
    LEVEL_DOT: LEVEL_DOT,
    esc: esc,
    isFileProtocol: isFileProtocol,
    showFileProtocolWarning: showFileProtocolWarning,
    fetchSummary: fetchSummary,
    fetchMapBundle: fetchMapBundle,
  };
})();
