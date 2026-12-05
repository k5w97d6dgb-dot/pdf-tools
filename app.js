/* PDF 도구 — 모든 처리는 브라우저 안에서만 이루어집니다. 서버 전송 없음. */
(function () {
  'use strict';

  var PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  var A4 = { w: 595.28, h: 841.89 };
  var A4_MARGIN = 24;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var uid = 0;
  function nextId() { uid += 1; return 'f' + uid; }

  /* ---------------- 유틸 ---------------- */
  function formatBytes(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
    return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  function baseName(name) {
    var i = name.lastIndexOf('.');
    return i > 0 ? name.slice(0, i) : name;
  }

  function safeFileName(name) {
    return String(name).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'document';
  }

  function tick() {
    return new Promise(function (res) { setTimeout(res, 0); });
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  }

  var toastTimer = null;
  function toast(msg, isError) {
    var el = $('#toast');
    el.textContent = msg;
    el.className = isError ? 'toast err' : 'toast';
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, isError ? 6000 : 3600);
  }

  function makeStatus(id) {
    var el = document.getElementById(id);
    var text = el.querySelector('.status-text');
    var prog = el.querySelector('.progress');
    var bar = el.querySelector('.progress-bar');
    return {
      busy: function (msg, p) {
        el.hidden = false;
        el.className = 'status';
        text.textContent = msg;
        if (typeof p === 'number') {
          prog.hidden = false;
          bar.style.width = Math.max(0, Math.min(1, p)) * 100 + '%';
        } else {
          prog.hidden = true;
        }
      },
      ok: function (msg) {
        el.hidden = false;
        el.className = 'status ok';
        text.textContent = msg;
        prog.hidden = true;
      },
      err: function (msg) {
        el.hidden = false;
        el.className = 'status err';
        text.textContent = msg;
        prog.hidden = true;
      },
      note: function (msg) {
        el.hidden = false;
        el.className = 'status idle';
        text.textContent = msg;
        prog.hidden = true;
      },
      hide: function () { el.hidden = true; el.className = 'status'; }
    };
  }

  function setupDropzone(zone, input, onFiles) {
    zone.addEventListener('click', function (e) {
      if (e.target === input) return;
      input.click();
    });
    zone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
        zone.classList.add('is-drag');
      });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      zone.addEventListener(ev, function () { zone.classList.remove('is-drag'); });
    });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      zone.classList.remove('is-drag');
      var files = e.dataTransfer && e.dataTransfer.files ? Array.prototype.slice.call(e.dataTransfer.files) : [];
      if (files.length) onFiles(files);
    });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (files.length) onFiles(files);
      input.value = '';
    });
  }

  /* ---------------- 앱 초기화 ---------------- */
  var libs = { pdfLib: false, pdfjs: false, jszip: false };

  function init() {
    if (typeof window.PDFLib !== 'undefined') libs.pdfLib = true;
    if (typeof window.pdfjsLib !== 'undefined') {
      libs.pdfjs = true;
      try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.js'; } catch (e) {}
    }
    if (typeof window.JSZip !== 'undefined') libs.jszip = true;

    var y = $('#year');
    if (y) y.textContent = String(new Date().getFullYear());

    initTheme();
    initTabs();

    if (!libs.pdfLib) {
      toast('PDF 라이브러리를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.', true);
      return;
    }
    if (!libs.pdfjs) {
      toast('PDF 렌더링 라이브러리를 불러오지 못했습니다. 일부 기능이 제한됩니다.', true);
    }

    initMerge();
    initSplit();
    initImg2Pdf();
    initPdf2Img();
  }

  function initTheme() {
    var KEY = 'pdf-tools-theme';
    var toggle = $('#themeToggle');
    var saved = null;
    try { saved = localStorage.getItem(KEY); } catch (e) {}
    function apply(t) {
      if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
      else document.documentElement.removeAttribute('data-theme');
    }
    if (saved) apply(saved);

    function current() {
      var attr = document.documentElement.getAttribute('data-theme');
      if (attr) return attr;
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    toggle.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch (e) {}
      toggle.setAttribute('aria-label', next === 'dark' ? '라이트 테마로 전환' : '다크 테마로 전환');
    });
  }

  function initTabs() {
    var tabs = $$('.tab');
    var panels = $$('.panel');

    function select(name, focus) {
      tabs.forEach(function (t) {
        var on = t.dataset.tab === name;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
      });
      panels.forEach(function (p) {
        var on = p.dataset.panel === name;
        p.classList.toggle('is-active', on);
        p.hidden = !on;
      });
      try {
        history.replaceState(null, '', '#' + name);
      } catch (e) {}
    }

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { select(t.dataset.tab, false); });
      t.addEventListener('keydown', function (e) {
        var i = tabs.indexOf(t);
        var dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        var n = tabs[(i + dir + tabs.length) % tabs.length];
        select(n.dataset.tab, true);
      });
    });

    var hash = (location.hash || '').replace('#', '');
    if (['merge', 'split', 'img2pdf', 'pdf2img'].indexOf(hash) !== -1) select(hash, false);
    else select('merge', false);
    window.__pdfToolSelectTab = select;
  }

  /* ---------------- 1. PDF 합치기 ---------------- */
  function initMerge() {
    var items = [];
    var drop = $('#mergeDrop');
    var input = $('#mergeInput');
    var listWrap = $('#mergeListWrap');
    var list = $('#mergeList');
    var countEl = $('#mergeCount');
    var clearBtn = $('#mergeClear');
    var runBtn = $('#mergeRun');
    var status = makeStatus('mergeStatus');
    var working = false;

    function render() {
      list.innerHTML = '';
      items.forEach(function (it, i) {
        var li = document.createElement('li');
        li.className = 'file-item';
        li.dataset.id = it.id;

        var idx = document.createElement('span');
        idx.className = 'idx';
        idx.textContent = String(i + 1);

        var main = document.createElement('span');
        main.className = 'file-main';
        var nm = document.createElement('span');
        nm.className = 'file-name';
        nm.textContent = it.name;
        nm.title = it.name;
        var meta = document.createElement('span');
        meta.className = 'file-meta';
        if (it.error) {
          meta.className = 'file-errors';
          meta.textContent = it.error;
        } else {
          meta.textContent = (it.pages ? it.pages + '페이지 · ' : '') + formatBytes(it.size);
        }
        main.appendChild(nm);
        main.appendChild(meta);

        var acts = document.createElement('span');
        acts.className = 'item-actions';

        var up = document.createElement('button');
        up.type = 'button';
        up.className = 'icon-btn';
        up.dataset.act = 'up';
        up.setAttribute('aria-label', it.name + ' 위로 이동');
        up.textContent = '↑';
        up.disabled = i === 0;

        var down = document.createElement('button');
        down.type = 'button';
        down.className = 'icon-btn';
        down.dataset.act = 'down';
        down.setAttribute('aria-label', it.name + ' 아래로 이동');
        down.textContent = '↓';
        down.disabled = i === items.length - 1;

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'icon-btn danger';
        del.dataset.act = 'remove';
        del.setAttribute('aria-label', it.name + ' 목록에서 빼기');
        del.textContent = '✕';

        acts.appendChild(up);
        acts.appendChild(down);
        acts.appendChild(del);

        li.appendChild(idx);
        li.appendChild(main);
        li.appendChild(acts);
        list.appendChild(li);
      });

      var valid = items.filter(function (it) { return !it.error; }).length;
      listWrap.hidden = items.length === 0;
      countEl.textContent = valid + '개 파일' + (items.length - valid ? ' · 오류 ' + (items.length - valid) + '개' : '');
      runBtn.disabled = working || valid < 2;
      if (!working) {
        var st = document.getElementById('mergeStatus');
        if (items.length === 0) status.hide();
        else if (valid < 2 && (st.hidden || st.className.indexOf('idle') !== -1)) {
          status.note('파일을 2개 이상 추가하면 합칠 수 있습니다.');
        }
      }
    }

    async function add(files) {
      var pdfs = files.filter(function (f) {
        return f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
      });
      var skipped = files.length - pdfs.length;
      if (skipped) toast(skipped + '개 파일은 PDF가 아니어서 제외했습니다.', true);
      if (!pdfs.length) return;

      status.busy('PDF 정보를 읽는 중…');
      for (var i = 0; i < pdfs.length; i++) {
        var f = pdfs[i];
        var item = { id: nextId(), name: f.name, size: f.size, pages: 0, error: '', bytes: null };
        try {
          var buf = await f.arrayBuffer();
          var doc = await window.PDFLib.PDFDocument.load(buf, { updateMetadata: false });
          item.pages = doc.getPageCount();
          item.bytes = buf;
          if (!item.pages) throw new Error('빈 PDF');
        } catch (e) {
          item.error = /encrypt/i.test(String(e && e.message)) ? '암호화된 PDF는 지원하지 않습니다' : 'PDF를 읽을 수 없습니다' + (e && e.message ? ' (' + e.message + ')' : '');
        }
        items.push(item);
        render();
        await tick();
      }
      status.hide();
    }

    setupDropzone(drop, input, add);

    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn || working) return;
      var li = btn.closest('.file-item');
      if (!li) return;
      var id = li.dataset.id;
      var i = items.findIndex(function (x) { return x.id === id; });
      if (i < 0) return;
      var act = btn.dataset.act;
      if (act === 'remove') {
        items.splice(i, 1);
        status.hide();
      } else if (act === 'up' && i > 0) {
        var t = items[i - 1]; items[i - 1] = items[i]; items[i] = t;
      } else if (act === 'down' && i < items.length - 1) {
        var t2 = items[i + 1]; items[i + 1] = items[i]; items[i] = t2;
      }
      render();
    });

    clearBtn.addEventListener('click', function () {
      if (working) return;
      items = [];
      render();
      status.hide();
    });

    runBtn.addEventListener('click', async function () {
      var valid = items.filter(function (it) { return !it.error; });
      if (valid.length < 2) return;
      working = true;
      render();
      runBtn.textContent = '합치는 중…';
      status.busy('PDF를 합치는 중…', 0);
      try {
        var out = await window.PDFLib.PDFDocument.create();
        out.setProducer('PDF 도구 (local)');
        out.setCreator('PDF 도구 — 100% 브라우저 처리');
        out.setTitle(valid.length + '개 문서 병합');
        var totalPages = 0;

        for (var i = 0; i < valid.length; i++) {
          var it = valid[i];
          status.busy('(' + (i + 1) + '/' + valid.length + ') ' + it.name + ' 합치는 중…', i / valid.length);
          await tick();
          var src = await window.PDFLib.PDFDocument.load(it.bytes, { ignoreEncryption: true, updateMetadata: false });
          var pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach(function (p) { out.addPage(p); });
          totalPages += pages.length;
        }

        status.busy('파일을 만드는 중…', 0.95);
        await tick();
        var bytes = await out.save();
        var blob = new Blob([bytes], { type: 'application/pdf' });
        downloadBlob(blob, safeFileName(baseName(valid[0].name)) + '-합친문서.pdf');
        status.ok('완료! ' + valid.length + '개 파일 · ' + totalPages + '페이지를 합쳐 다운로드했습니다.');
        toast('합친 PDF를 다운로드했습니다.');
      } catch (e) {
        console.error(e);
        status.err('합치기에 실패했습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      } finally {
        working = false;
        runBtn.textContent = 'PDF 합치기';
        render();
      }
    });

    render();
  }

  /* ---------------- 2. PDF 분할·추출 ---------------- */
  function parseRanges(str, total) {
    var raw = String(str || '').trim();
    if (!raw) return { error: '페이지 범위를 입력해 주세요. 예: 1-3, 5' };
    var parts = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) return { error: '페이지 범위를 입력해 주세요.' };

    var pages = [];
    var seen = {};
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var m = p.match(/^(\d+)\s*(?:-\s*(\d+)?)?$/);
      if (!m) return { error: "'" + p + "' 형식을 이해할 수 없습니다. 예: 1-3, 5, 8-" };
      var a = parseInt(m[1], 10);
      var b;
      if (m[2] !== undefined) b = parseInt(m[2], 10);
      else if (/-/.test(p)) b = total;
      else b = a;

      if (!(a >= 1)) return { error: '페이지 번호는 1부터 시작합니다.' };
      if (a > total) return { error: "'" + a + "' 페이지는 없습니다. (총 " + total + '페이지)' };
      if (b > total) return { error: "'" + b + "' 페이지는 없습니다. (총 " + total + '페이지)' };
      if (b < a) return { error: "'" + p + "' — 시작 페이지가 끝 페이지보다 클 수 없습니다." };

      for (var n = a; n <= b; n++) {
        if (!seen[n]) { seen[n] = true; pages.push(n); }
      }
    }
    if (!pages.length) return { error: '선택된 페이지가 없습니다.' };
    return { pages: pages };
  }

  function initSplit() {
    var state = { item: null };
    var drop = $('#splitDrop');
    var input = $('#splitInput');
    var card = $('#splitCard');
    var nameEl = $('#splitName');
    var metaEl = $('#splitMeta');
    var fields = $('#splitFields');
    var range = $('#splitRange');
    var preview = $('#splitPreview');
    var runBtn = $('#splitRun');
    var status = makeStatus('splitStatus');
    var working = false;

    function updatePreview() {
      if (!state.item) return;
      var total = state.item.pages;
      var res = parseRanges(range.value, total);
      if (res.error) {
        preview.className = 'range-preview' + (range.value.trim() ? ' err' : '');
        preview.textContent = range.value.trim() ? res.error : '전체 ' + total + '페이지';
        runBtn.disabled = true;
      } else {
        var list = res.pages.length > 12
          ? res.pages.slice(0, 12).join(', ') + ' …'
          : res.pages.join(', ');
        preview.className = 'range-preview ok';
        preview.textContent = res.pages.length + '페이지 선택됨 — ' + list;
        runBtn.disabled = working;
      }
    }

    setupDropzone(drop, input, async function (files) {
      var f = files[0];
      if (!f) return;
      if (!(f.type === 'application/pdf' || /\.pdf$/i.test(f.name))) {
        toast('PDF 파일만 사용할 수 있습니다.', true);
        return;
      }
      status.busy('PDF 정보를 읽는 중…');
      try {
        var buf = await f.arrayBuffer();
        var doc = await window.PDFLib.PDFDocument.load(buf, { ignoreEncryption: false, updateMetadata: false });
        var pages = doc.getPageCount();
        if (!pages) throw new Error('페이지가 없는 PDF입니다');
        state.item = { name: f.name, size: f.size, pages: pages, bytes: buf };
        nameEl.textContent = f.name;
        nameEl.title = f.name;
        metaEl.textContent = '총 ' + pages + '페이지 · ' + formatBytes(f.size);
        card.hidden = false;
        fields.hidden = false;
        range.value = pages > 1 ? '1-' + pages : '1';
        updatePreview();
        status.hide();
      } catch (e) {
        console.error(e);
        state.item = null;
        card.hidden = true;
        fields.hidden = true;
        status.err(/encrypt|password/i.test(String(e && e.message))
          ? '암호화(암호 설정)된 PDF는 지원하지 않습니다. 암호를 해제한 뒤 사용해 주세요.'
          : 'PDF를 열 수 없습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      }
    });

    range.addEventListener('input', updatePreview);
    range.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !runBtn.disabled) runBtn.click();
    });

    $('#splitAll').addEventListener('click', function () {
      if (!state.item) return;
      range.value = state.item.pages > 1 ? '1-' + state.item.pages : '1';
      updatePreview();
      range.focus();
    });

    $$('.preset-row .chip').forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (!state.item) return;
        var total = state.item.pages;
        var v = chip.dataset.range;
        if (v === 'all') range.value = total > 1 ? '1-' + total : '1';
        else if (v === 'odd') range.value = '1-' + total + '/홀수';
        else if (v === 'even') range.value = '1-' + total + '/짝수';
        else if (v === 'last') range.value = String(total);
        else range.value = v;
        if (v === 'odd' || v === 'even') {
          var nums = [];
          for (var n = v === 'odd' ? 1 : 2; n <= total; n += 2) nums.push(n);
          range.value = nums.join(',');
        }
        updatePreview();
      });
    });

    $('#splitClear').addEventListener('click', function () {
      if (working) return;
      state.item = null;
      card.hidden = true;
      fields.hidden = true;
      range.value = '';
      preview.textContent = '';
      runBtn.disabled = true;
      status.hide();
    });

    runBtn.addEventListener('click', async function () {
      if (!state.item || working) return;
      var total = state.item.pages;
      var res = parseRanges(range.value, total);
      if (res.error) { status.err(res.error); return; }

      working = true;
      runBtn.disabled = true;
      runBtn.textContent = '추출 중…';
      status.busy(res.pages.length + '페이지를 추출하는 중…', 0.3);
      try {
        var src = await window.PDFLib.PDFDocument.load(state.item.bytes, { ignoreEncryption: true, updateMetadata: false });
        var out = await window.PDFLib.PDFDocument.create();
        out.setProducer('PDF 도구 (local)');
        out.setCreator('PDF 도구 — 100% 브라우저 처리');
        out.setTitle(baseName(state.item.name) + ' (추출)');
        var zero = res.pages.map(function (n) { return n - 1; });
        var copied = await out.copyPages(src, zero);
        copied.forEach(function (p) { out.addPage(p); });

        status.busy('파일을 만드는 중…', 0.85);
        await tick();
        var bytes = await out.save();
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }),
          safeFileName(baseName(state.item.name)) + '-' + res.pages.length + 'p.pdf');
        var label = res.pages.length <= 8 ? res.pages.join(', ') + '페이지' : res.pages.length + '페이지';
        status.ok('완료! ' + label + '를 새 PDF로 다운로드했습니다.');
        toast('추출한 PDF를 다운로드했습니다.');
      } catch (e) {
        console.error(e);
        status.err('추출에 실패했습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      } finally {
        working = false;
        runBtn.textContent = '선택한 페이지 추출';
        updatePreview();
      }
    });

    updatePreview();
  }

  /* ---------------- 3. 이미지 → PDF ---------------- */
  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      if (window.createImageBitmap) {
        window.createImageBitmap(file).then(function (bmp) {
          resolve({ source: bmp, width: bmp.width, height: bmp.height, close: function () { if (bmp.close) bmp.close(); } });
        }).catch(function () { fromUrl(); });
      } else {
        fromUrl();
      }
      function fromUrl() {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: function () { URL.revokeObjectURL(url); } });
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          reject(new Error('이미지를 읽을 수 없습니다'));
        };
        img.src = url;
      }
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) {
        if (b) resolve(b); else reject(new Error('이미지 변환에 실패했습니다'));
      }, type, quality);
    });
  }

  function initImg2Pdf() {
    var items = [];
    var drop = $('#imgDrop');
    var input = $('#imgInput');
    var wrap = $('#imgListWrap');
    var list = $('#imgList');
    var countEl = $('#imgCount');
    var options = $('#imgOptions');
    var runBtn = $('#imgRun');
    var status = makeStatus('imgStatus');
    var working = false;

    function render() {
      list.innerHTML = '';
      items.forEach(function (it, i) {
        var li = document.createElement('li');
        li.className = 'thumb-item';
        li.dataset.id = it.id;

        var img = document.createElement('img');
        img.src = it.url;
        img.alt = it.name;
        img.loading = 'lazy';

        var bar = document.createElement('div');
        bar.className = 'thumb-bar';
        var num = document.createElement('span');
        num.className = 'num';
        num.textContent = (i + 1) + '쪽';

        var up = document.createElement('button');
        up.type = 'button'; up.className = 'icon-btn'; up.dataset.act = 'up';
        up.textContent = '↑'; up.disabled = i === 0;
        up.setAttribute('aria-label', it.name + ' 앞으로 이동');

        var down = document.createElement('button');
        down.type = 'button'; down.className = 'icon-btn'; down.dataset.act = 'down';
        down.textContent = '↓'; down.disabled = i === items.length - 1;
        down.setAttribute('aria-label', it.name + ' 뒤로 이동');

        var del = document.createElement('button');
        del.type = 'button'; del.className = 'icon-btn danger'; del.dataset.act = 'remove';
        del.textContent = '✕';
        del.setAttribute('aria-label', it.name + ' 빼기');

        bar.appendChild(num);
        bar.appendChild(up);
        bar.appendChild(down);
        bar.appendChild(del);

        li.appendChild(img);
        li.appendChild(bar);
        li.title = it.name;
        list.appendChild(li);
      });

      wrap.hidden = items.length === 0;
      options.hidden = items.length === 0;
      countEl.textContent = items.length + '장';
      runBtn.disabled = working || items.length === 0;
    }

    async function add(files) {
      var imgs = files.filter(function (f) {
        return /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
      });
      var skipped = files.length - imgs.length;
      if (skipped) toast(skipped + '개 파일은 지원하지 않는 형식이라 제외했습니다.', true);
      if (!imgs.length) return;

      status.busy('이미지를 읽는 중…');
      for (var i = 0; i < imgs.length; i++) {
        var f = imgs[i];
        try {
          var meta = await loadImage(f);
          items.push({
            id: nextId(),
            name: f.name,
            file: f,
            type: f.type,
            width: meta.width,
            height: meta.height,
            url: URL.createObjectURL(f)
          });
          meta.close();
        } catch (e) {
          console.error(e);
          toast(f.name + ' — 이미지를 읽을 수 없습니다.', true);
        }
        render();
        await tick();
      }
      status.hide();
    }

    setupDropzone(drop, input, add);

    list.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn || working) return;
      var li = btn.closest('.thumb-item');
      var id = li && li.dataset.id;
      var i = items.findIndex(function (x) { return x.id === id; });
      if (i < 0) return;
      var act = btn.dataset.act;
      if (act === 'remove') {
        URL.revokeObjectURL(items[i].url);
        items.splice(i, 1);
      } else if (act === 'up' && i > 0) {
        var t = items[i - 1]; items[i - 1] = items[i]; items[i] = t;
      } else if (act === 'down' && i < items.length - 1) {
        var t2 = items[i + 1]; items[i + 1] = items[i]; items[i] = t2;
      }
      render();
    });

    $('#imgClear').addEventListener('click', function () {
      if (working) return;
      items.forEach(function (it) { URL.revokeObjectURL(it.url); });
      items = [];
      render();
      status.hide();
    });

    runBtn.addEventListener('click', async function () {
      if (!items.length || working) return;
      var mode = (document.querySelector('input[name="imgsize"]:checked') || {}).value || 'a4';
      working = true;
      render();
      runBtn.textContent = '만드는 중…';
      status.busy('PDF를 만드는 중…', 0);

      try {
        var PDFLib = window.PDFLib;
        var out = await PDFLib.PDFDocument.create();
        out.setProducer('PDF 도구 (local)');
        out.setCreator('PDF 도구 — 100% 브라우저 처리');

        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          status.busy('(' + (i + 1) + '/' + items.length + ') ' + it.name + ' 처리 중…', i / items.length);
          await tick();

          var buf = await it.file.arrayBuffer();
          var image = null;
          var isPng = it.type === 'image/png' || /\.png$/i.test(it.name);
          var isJpg = it.type === 'image/jpeg' || /\.jpe?g$/i.test(it.name);

          try {
            if (isJpg) image = await out.embedJpg(buf);
            else if (isPng) image = await out.embedPng(buf);
          } catch (e) {
            image = null;
          }
          if (!image) {
            // WebP이거나, 임베드가 실패한 경우(CMYK JPEG 등) 캔버스로 PNG 재인코딩
            var meta = await loadImage(it.file);
            var canvas = document.createElement('canvas');
            canvas.width = meta.width;
            canvas.height = meta.height;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(meta.source, 0, 0);
            meta.close();
            var pngBlob = await canvasToBlob(canvas, 'image/png');
            var pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
            image = await out.embedPng(pngBytes);
          }

          var iw = image.width;
          var ih = image.height;

          if (mode === 'original') {
            var pw = Math.min(Math.max(iw * 0.75, 1), 14400);
            var ph = Math.min(Math.max(ih * 0.75, 1), 14400);
            var page0 = out.addPage([pw, ph]);
            page0.drawImage(image, { x: 0, y: 0, width: pw, height: ph });
          } else {
            var landscape = iw > ih;
            var pw2 = landscape ? A4.h : A4.w;
            var ph2 = landscape ? A4.w : A4.h;
            var availW = pw2 - A4_MARGIN * 2;
            var availH = ph2 - A4_MARGIN * 2;
            var scale = Math.min(availW / iw, availH / ih);
            var dw = iw * scale;
            var dh = ih * scale;
            var page = out.addPage([pw2, ph2]);
            page.drawImage(image, {
              x: (pw2 - dw) / 2,
              y: (ph2 - dh) / 2,
              width: dw,
              height: dh
            });
          }
        }

        status.busy('파일을 저장하는 중…', 0.95);
        await tick();
        var bytes = await out.save();
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }),
          safeFileName(baseName(items[0].name)) + (items.length > 1 ? '-외' + (items.length - 1) + '장' : '') + '.pdf');
        status.ok('완료! 이미지 ' + items.length + '장을 ' + items.length + '페이지 PDF로 만들었습니다.');
        toast('이미지 PDF를 다운로드했습니다.');
      } catch (e) {
        console.error(e);
        status.err('PDF 생성에 실패했습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      } finally {
        working = false;
        runBtn.textContent = 'PDF로 만들기';
        render();
      }
    });

    render();
  }

  /* ---------------- 4. PDF → 이미지 ---------------- */
  function initPdf2Img() {
    var state = { item: null, doc: null, results: [] };
    var drop = $('#p2iDrop');
    var input = $('#p2iInput');
    var card = $('#p2iCard');
    var nameEl = $('#p2iName');
    var metaEl = $('#p2iMeta');
    var options = $('#p2iOptions');
    var runBtn = $('#p2iRun');
    var zipBtn = $('#p2iZip');
    var results = $('#p2iResults');
    var grid = $('#p2iGrid');
    var resultCount = $('#p2iResultCount');
    var status = makeStatus('p2iStatus');
    var working = false;

    function clearResults() {
      state.results.forEach(function (r) { URL.revokeObjectURL(r.url); });
      state.results = [];
      grid.innerHTML = '';
      results.hidden = true;
      zipBtn.hidden = true;
    }

    function renderResults() {
      grid.innerHTML = '';
      state.results.forEach(function (r) {
        var li = document.createElement('li');
        li.className = 'result-item';

        var img = document.createElement('img');
        img.src = r.url;
        img.alt = r.filename;
        img.loading = 'lazy';

        var bar = document.createElement('div');
        bar.className = 'res-bar';
        var num = document.createElement('span');
        num.className = 'num';
        num.textContent = r.page + '쪽';
        var dl = document.createElement('button');
        dl.type = 'button';
        dl.className = 'btn btn-secondary btn-sm';
        dl.textContent = '저장';
        dl.addEventListener('click', function () {
          downloadBlob(r.blob, r.filename);
        });

        bar.appendChild(num);
        bar.appendChild(dl);
        li.appendChild(img);
        li.appendChild(bar);
        grid.appendChild(li);
      });
      resultCount.textContent = '결과 ' + state.results.length + '장';
      results.hidden = state.results.length === 0;
      zipBtn.hidden = !(state.results.length > 1 && libs.jszip);
    }

    async function openFile(f) {
      clearResults();
      if (state.doc) { try { state.doc.destroy(); } catch (e) {} state.doc = null; }
      status.busy('PDF를 여는 중…');
      try {
        var buf = await f.arrayBuffer();
        // pdf.js는 버퍼를 워커로 넘기며 detach하므로 복사본을 넘긴다.
        var copy = new Uint8Array(buf.slice(0));
        var task = window.pdfjsLib.getDocument({ data: copy, isEvalSupported: false });
        var doc = await task.promise;
        state.doc = doc;
        state.item = { name: f.name, size: f.size, pages: doc.numPages, bytes: buf };
        nameEl.textContent = f.name;
        nameEl.title = f.name;
        metaEl.textContent = '총 ' + doc.numPages + '페이지 · ' + formatBytes(f.size);
        card.hidden = false;
        options.hidden = false;
        runBtn.disabled = false;
        status.hide();
      } catch (e) {
        console.error(e);
        state.item = null;
        card.hidden = true;
        options.hidden = true;
        runBtn.disabled = true;
        status.err(/password/i.test(String(e && e.name))
          ? '암호가 걸린 PDF는 지원하지 않습니다. 암호를 해제한 뒤 사용해 주세요.'
          : 'PDF를 열 수 없습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      }
    }

    setupDropzone(drop, input, function (files) {
      var f = files[0];
      if (!f) return;
      if (!(f.type === 'application/pdf' || /\.pdf$/i.test(f.name))) {
        toast('PDF 파일만 사용할 수 있습니다.', true);
        return;
      }
      openFile(f);
    });

    $('#p2iClear').addEventListener('click', function () {
      if (working) return;
      clearResults();
      if (state.doc) { try { state.doc.destroy(); } catch (e) {} state.doc = null; }
      state.item = null;
      card.hidden = true;
      options.hidden = true;
      runBtn.disabled = true;
      status.hide();
    });

    runBtn.addEventListener('click', async function () {
      if (!state.item || !state.doc || working) return;
      var format = $('#p2iFormat').value === 'jpeg' ? 'jpeg' : 'png';
      var dpi = parseInt($('#p2iDpi').value, 10) || 150;
      var scale = dpi / 72;
      var doc = state.doc;
      var total = doc.numPages;

      working = true;
      runBtn.disabled = true;
      zipBtn.hidden = true;
      runBtn.textContent = '변환 중…';
      clearResults();
      status.busy('페이지를 이미지로 변환하는 중…', 0);

      try {
        for (var n = 1; n <= total; n++) {
          status.busy('(' + n + '/' + total + ') ' + n + '페이지 변환 중…', (n - 1) / total);
          await tick();

          var page = await doc.getPage(n);
          var viewport = page.getViewport({ scale: scale });

          // 캔버스 크기 안전 상한 (약 5000만 픽셀 / 한 변 16384px)
          var maxSide = 16384;
          var factor = 1;
          if (viewport.width > maxSide || viewport.height > maxSide) {
            factor = Math.min(maxSide / viewport.width, maxSide / viewport.height);
            viewport = page.getViewport({ scale: scale * factor });
          }
          if (viewport.width * viewport.height > 5e7) {
            var f2 = Math.sqrt(5e7 / (viewport.width * viewport.height));
            viewport = page.getViewport({ scale: scale * factor * f2 });
          }

          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          var ctx = canvas.getContext('2d', { alpha: false });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: viewport }).promise;

          var blob = await canvasToBlob(canvas, format === 'jpeg' ? 'image/jpeg' : 'image/png', format === 'jpeg' ? 0.92 : undefined);
          var ext = format === 'jpeg' ? 'jpg' : 'png';
          var filename = safeFileName(baseName(state.item.name)) + '-' + (n < 10 ? '0' + n : n) + '.' + ext;

          state.results.push({ page: n, blob: blob, url: URL.createObjectURL(blob), filename: filename });
          canvas.width = 0; canvas.height = 0;
          if (n % 2 === 0 || n === total) renderResults();
        }

        renderResults();
        status.ok('완료! ' + total + '페이지를 ' + (format === 'jpeg' ? 'JPG' : 'PNG') + ' ' + dpi + 'dpi 이미지로 변환했습니다. 아래에서 저장하세요.');
        toast(total + '장의 이미지를 만들었습니다.');
        if (total === 1) downloadBlob(state.results[0].blob, state.results[0].filename);
      } catch (e) {
        console.error(e);
        status.err('변환에 실패했습니다: ' + (e && e.message ? e.message : '알 수 없는 오류'));
      } finally {
        working = false;
        runBtn.textContent = '이미지로 변환';
        runBtn.disabled = false;
        renderResults();
      }
    });

    zipBtn.addEventListener('click', async function () {
      if (!state.results.length || !libs.jszip) return;
      zipBtn.disabled = true;
      var label = zipBtn.textContent;
      zipBtn.textContent = 'ZIP 만드는 중…';
      try {
        var zip = new window.JSZip();
        state.results.forEach(function (r) {
          zip.file(r.filename, r.blob);
        });
        var blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        downloadBlob(blob, safeFileName(baseName(state.item ? state.item.name : 'pdf')) + '-images.zip');
        toast('ZIP 파일을 다운로드했습니다.');
      } catch (e) {
        console.error(e);
        toast('ZIP 생성에 실패했습니다: ' + (e && e.message ? e.message : '오류'), true);
      } finally {
        zipBtn.disabled = false;
        zipBtn.textContent = label;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
