/* ==========================================================================
   psychomotor-webbook · v3.2 448선 앱 로직 (바닐라 JS · 외부 전송 없음 · localStorage만 사용)
   탭1 홈 / 탭2 블로그 원고 / 탭3 활동 도감(상세 가이드 온디맨드) / 탭4 16회기 포트폴리오 / 탭5 출처 문헌
   ========================================================================== */
(function () {
  'use strict';

  var ACTS = window.PM_ACTIVITIES || [];
  var META = window.PM_ACTIVITIES_META || {};
  var BOOK = window.PM_BOOK || {};
  var BLOGS = window.PM_BLOGS || [];
  var TAX = BOOK.taxonomy || { areas: [], mids: [], subitems: [], expStats: [], t3Stats: {}, typeStats: {}, gubunStats: {} };
  var CTA = BOOK.cta || {};
  var SUPPORT_KW = BOOK.supportKeywords || { quick: [], all: [], pinned: [] };
  var QLENS = BOOK.qLenses || [];
  var SOURCES = BOOK.sources || [];
  var RETEST = BOOK.retest || null;

  var TABS = ['home', 'blog', 'catalog', 'portfolio', 'sources'];
  var MAX_PF = 16;
  var LS_PF = 'pmwk.v32.portfolio';
  var LS_PF_OLD = 'pmwk.v1.portfolio';
  var LS_SET = 'pmwk.v1.settings';
  var FONT_PX = [14, 15, 16, 17, 18, 19, 20, 21, 22];
  var FONT_DEFAULT = 3; // 17px

  // ---------------------------------------------------------------- helpers
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function fmt(n) { return Number(n).toLocaleString('ko-KR'); }
  function fmtChars(n) { return n >= 10000 ? (n / 10000).toFixed(1) + '만 자' : fmt(n) + '자'; }
  function normFlat(s) { return String(s).replace(/\s+/g, '').toLowerCase(); }
  function lower(s) { return String(s).toLowerCase(); }
  function padNo(n) { return String(n).padStart(3, '0'); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function shortUrl(u) {
    var s = String(u).replace(/^https?:\/\//, '').replace(/^www\./, '');
    try { s = decodeURIComponent(s); } catch (e) {}
    if (s.length <= 54) return s;
    return s.slice(0, 30) + '…' + s.slice(-20);
  }
  function midOfSubCode(code) {
    var p = String(code || '').split('-');
    return p.length >= 2 ? p[0] + '-' + p[1] : code;
  }

  // ---------------------------------------------------------------- storage
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; }
  }

  var settings = (function () {
    var s = readJSON(LS_SET, {});
    if (!s || typeof s !== 'object') s = {};
    if (typeof s.fontIdx !== 'number' || s.fontIdx < 0 || s.fontIdx >= FONT_PX.length) s.fontIdx = FONT_DEFAULT;
    return { fontIdx: s.fontIdx, blogId: typeof s.blogId === 'string' ? s.blogId : null };
  })();
  function saveSettings() { writeJSON(LS_SET, settings); }

  var ACT_MAP = {};
  ACTS.forEach(function (a) { ACT_MAP[a.no] = a; });

  function emptyMemo() {
    var m = {};
    QLENS.forEach(function (q) { m[q.id] = ''; });
    return m;
  }
  function loadPortfolio() {
    var out = [], seen = {};
    function add(list, mapper) {
      if (!Array.isArray(list)) return;
      list.forEach(function (it) {
        if (!it || typeof it !== 'object') return;
        var no = Number(it.no);
        if (mapper) no = Number(mapper[String(no)] || 0);
        if (!no || !ACT_MAP[no] || seen[no]) return;
        if (out.length >= MAX_PF) return;
        seen[no] = true;
        var memo = emptyMemo();
        if (it.memo && typeof it.memo === 'object') {
          Object.keys(memo).forEach(function (k) { if (typeof it.memo[k] === 'string') memo[k] = it.memo[k]; });
        }
        out.push({
          no: no,
          done: !!it.done,
          date: typeof it.date === 'string' ? it.date.slice(0, 10) : '',
          memo: memo
        });
      });
    }
    var raw = readJSON(LS_PF, null);
    if (Array.isArray(raw)) {
      add(raw, null);
      return out;
    }
    // v2.1(256선) 포트폴리오 → v3.2(448선) 이관 (활동명이 같은 활동만, 이름 기준 대응표 meta.legacyV21Map)
    var old = readJSON(LS_PF_OLD, null);
    if (Array.isArray(old) && old.length) {
      add(old, META.legacyV21Map || null);
      if (out.length) writeJSON(LS_PF, out);
    }
    return out;
  }
  var portfolio = loadPortfolio();
  function savePortfolio() { return writeJSON(LS_PF, portfolio); }
  function pfIndexOf(no) { for (var i = 0; i < portfolio.length; i++) if (portfolio[i].no === no) return i; return -1; }

  var openMemos = {};   // no -> details open state (기억용, 저장 안 함)
  var pendingBlogId = null;
  var blogOpened = false;
  var activeTab = 'home';
  var activeBlog = null;
  var catalogReady = false;
  var currentListNos = [];   // 현재 활동 도감에 표시 중인 활동 번호(상세 가이드 이전/다음에 사용)

  var filters = { q: '', area: 'ALL', mid: 'ALL', sub: 'ALL', exp: 'ALL', t3: 'ALL', kw: '', type: 'ALL', src: 'ALL' };
  var FILTER_KEYS = ['q', 'area', 'mid', 'sub', 'exp', 't3', 'kw', 'type', 'src'];

  // ---------------------------------------------------------------- toast
  var toastTimer = null;
  function toast(msg, kind) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3400);
  }

  // ---------------------------------------------------------------- tabs / routing
  function setTab(tab, opts) {
    if (TABS.indexOf(tab) < 0) tab = 'home';
    var changed = tab !== activeTab;
    activeTab = tab;
    TABS.forEach(function (t) {
      var btn = document.getElementById('tab-' + t);
      var view = document.getElementById('view-' + t);
      var on = t === tab;
      if (btn) {
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
        btn.tabIndex = on ? 0 : -1;
      }
      if (view) {
        view.hidden = !on;
        view.classList.toggle('is-active', on);
      }
    });
    if (tab !== 'catalog' && guideCur != null) closeGuide(true);
    if (changed && !(opts && opts.keepScroll)) window.scrollTo(0, 0);
    if (tab === 'blog') ensureBlogOpened();
    if (tab === 'portfolio') renderPortfolio();
    if (tab === 'catalog' && !catalogReady) { catalogReady = true; }
  }
  function goTab(tab) {
    if (('#' + tab) === location.hash) setTab(tab);
    else location.hash = tab;
  }
  function routeFromHash() {
    var h = '';
    try { h = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { h = location.hash.replace(/^#/, ''); }
    var m = h.match(/^catalog\/g(\d+)$/);
    if (m) {
      setTab('catalog');
      openGuide(parseInt(m[1], 10), { fromHash: true });
      return;
    }
    if (TABS.indexOf(h) >= 0) {
      setTab(h);
      return;
    }
  }

  // ---------------------------------------------------------------- HOME
  function segBar(order, stats, total, cls, colors, unit, minFrac) {
    var mf = minFrac || 0.08;
    var segs = order.map(function (o) {
      var n = stats[o[0]] || 0;
      var pct = Math.round(n / total * 100);
      var label = n / total >= mf ? (o[0] + ' ' + fmt(n) + ' (' + pct + '%)') : '';
      return '<div class="t3-seg ' + o[1] + '" style="flex:' + n + ' 1 0" title="' + esc(o[0] + ' ' + n + unit) + '">' + esc(label) + '</div>';
    }).join('');
    var legend = order.map(function (o) {
      return '<span><i style="background:' + colors[o[1]] + '"></i>' + esc(o[0]) + ' <b>' + fmt(stats[o[0]] || 0) + '</b>' + esc(unit) + '</span>';
    }).join('') + '<span>합계 <b>' + fmt(total) + '</b>' + esc(unit) + '</span>';
    return '<div class="t3-bar" role="img" aria-label="' + esc(order.map(function (o) { return o[0] + ' ' + (stats[o[0]] || 0); }).join(', ')) + '">' + segs + '</div><div class="t3-legend">' + legend + '</div>';
  }

  function renderHome() {
    var c = META.counts || {};
    var gub = c.gubun || {};
    var kpis = [
      { num: c.activities, unit: '선', label: '활동 도감 수록 (v3.2)', note: 'v3.0 보존 ' + (gub['v3.0 보존'] || 0) + ' · v3.1 신규 ' + (gub['v3.1 신규'] || 0) + ' · v3.2 예외재설계 ' + (gub['v3.2 예외재설계'] || 0) },
      { num: c.guides, unit: '편', label: '상세 가이드 수록', note: 'v3.2 원고 ' + (c.guidesV32 || 0) + ' · v2.1 원고 ' + (c.guidesV21Blog || 0) + ' · 열 때만 불러오는 온디맨드' },
      { num: c.mids, unit: '개 중분류', label: '18개 중분류 · 56개 세부요소', note: 'D1~D6 6개 대영역 · 18개 중분류 전부 v3.0 목표 100% 충족(부족 0)' },
      { num: c.sources, unit: '종', label: '실제 확인 문헌 출처', note: '독일·유럽 33 · 한국 심리운동 5 · 누리과정 원문 10 · T3 적합 ' + fmt(c.t3적합) + '선' }
    ];
    $('#kpiGrid').innerHTML = kpis.map(function (k) {
      return '<div class="kpi-card"><div class="kpi-num"><b>' + esc(k.num) + '</b><span>' + esc(k.unit) + '</span></div>' +
        '<p class="kpi-label">' + esc(k.label) + '</p><p class="kpi-note">' + esc(k.note) + '</p></div>';
    }).join('');

    // T3 분포 스트립
    var t3s = TAX.t3Stats || {};
    var total = c.activities || 448;
    $('#t3Bar').innerHTML = segBar(
      [['적합', 'seg-ok'], ['변형 필요', 'seg-var'], ['타 연령 중심', 'seg-na']],
      t3s, total, 'seg', { 'seg-ok': '#2f7d5a', 'seg-var': '#c98a12', 'seg-na': '#8394a8' }, '개'
    );

    // 출처 분류(자료유형) 분포 스트립
    var ts = TAX.typeStats || {};
    $('#typeBar').innerHTML = segBar(
      [['독일·유럽 심리운동', 'tp-de'], ['한국 심리운동', 'tp-kr'], ['누리과정 재설계(예외)', 'tp-nuri']],
      ts, total, 'tp', { 'tp-de': '#2a569c', 'tp-kr': '#2f7d5a', 'tp-nuri': '#c98a12' }, '개', 0.30
    );

    // v2.1 → v3.2 변경 표
    var wn = $('#whatsNewBody');
    if (wn) {
      wn.innerHTML = (BOOK.whatsNew || []).map(function (w) {
        return '<tr><td><strong>' + MD.inline(w.k) + '</strong></td><td>' + MD.inline(w.before) + '</td><td>' + MD.inline(w.after) + '</td></tr>';
      }).join('');
    }
    var v33 = $('#v33Note');
    if (v33) v33.innerHTML = '<strong>참고 · v3.3 P1 패치</strong><p>' + MD.inline(BOOK.v33Note || '') + '</p>';

    // 흐름 ①~⑤
    $('#flowIntro').innerHTML = MD.inline(BOOK.flowIntro || '');
    $('#flowList').innerHTML = (BOOK.flow || []).map(function (f) {
      return '<li class="flow-item"><h3>' + MD.inline(f.title) + '</h3><p>' + MD.inline(f.text) + '</p></li>';
    }).join('');

    // D1~D6 18개 중분류 표
    var midBy = {};
    (TAX.mids || []).forEach(function (m) { midBy[m.code] = m; });
    var subBy = {};
    (TAX.subitems || []).forEach(function (s) { subBy[s.code] = s; });
    var rows = '';
    (TAX.areas || []).forEach(function (area) {
      rows += '<tr class="grp"><td colspan="8">' + esc(area.code + ' ' + area.name) + '<span>주 매핑 ' + area.count + '개 · 중분류 ' + area.midCount + '개 · 세부요소 ' + area.subCount + '개 · T3 적합 ' + area.t3 + '개</span></td></tr>';
      area.mids.forEach(function (code) {
        var m = midBy[code];
        if (!m) return;
        rows += '<tr>' +
          '<td><span class="sub-code">' + esc(m.code) + '</span></td>' +
          '<td><span class="sub-name">' + esc(m.name) + '</span></td>' +
          '<td class="al-right sub-num">' + m.count + '</td>' +
          '<td class="al-right sub-num">' + m.target + '</td>' +
          '<td class="al-right sub-num">' + m.t3 + '</td>' +
          '<td class="al-right sub-num">' + (m.exc ? m.exc : '—') + '</td>' +
          '<td class="sub-num">' + m.subs.length + '개</td>' +
          '<td>' + (m.met ? '<span class="sub-ok">✓ 100%</span>' : '<span class="badge t3-var">부족</span>') + '</td>' +
          '</tr>';
      });
    });
    $('#midTableBody').innerHTML = rows;

    // 56개 세부요소 표 (중분류별 묶음)
    var maxT3 = Math.max.apply(null, (TAX.subitems || []).map(function (s) { return s.t3Total; }).concat([1]));
    var srows = '';
    (TAX.mids || []).forEach(function (m) {
      srows += '<tr class="grp"><td colspan="7">' + esc(m.code + ' ' + m.name) + '<span>' + m.count + '개 · 세부요소 ' + m.subs.length + '개</span></td></tr>';
      m.subs.forEach(function (code) {
        var s = subBy[code];
        if (!s) return;
        var pct = Math.max(6, Math.round(s.t3Total / maxT3 * 100));
        srows += '<tr>' +
          '<td><span class="sub-code">' + esc(s.code) + '</span></td>' +
          '<td><span class="sub-name">' + esc(s.name) + '</span></td>' +
          '<td class="al-right sub-num">' + s.primary + '</td>' +
          '<td class="al-right sub-num">' + s.assist + '</td>' +
          '<td class="al-right sub-num">' + s.t3Primary + '</td>' +
          '<td class="al-right"><span class="sub-bar"><i style="width:' + pct + '%"></i></span><span class="sub-num">' + s.t3Total + '</span></td>' +
          '<td>' + (s.ok16 ? '<span class="sub-ok">✓ 16+</span>' : '<span class="sub-plus">' + s.t3Total + '</span>') + '</td>' +
          '</tr>';
      });
    });
    $('#subTableBody').innerHTML = srows;

    // 3대 경험영역
    $('#expTiles').innerHTML = (TAX.expStats || []).map(function (e) {
      var t = e.t3 || {};
      return '<div class="exp-tile"><h3><span>' + esc(e.name) + '</span><span><b>' + e.total + '</b> <small>선</small></span></h3>' +
        '<div class="exp-break"><span class="eb-ok">T3 적합 ' + (t['적합'] || 0) + '</span><span class="eb-var">변형 필요 ' + (t['변형 필요'] || 0) + '</span><span class="eb-na">타 연령 중심 ' + (t['타 연령 중심'] || 0) + '</span></div></div>';
    }).join('');

    // 홈 CTA 카드
    var ctaCard = $('#ctaCard');
    if (ctaCard) {
      ctaCard.innerHTML =
        '<div><p class="cta-eyebrow">2027학년도 1학기 신·편입생 모집</p>' +
        '<h2>대구사이버대학교 심리운동학과</h2>' +
        '<p class="cta-lead">정확한 모집 일정과 장학 안내는 입학지원센터에서 확인하세요.</p>' +
        '<ul class="cta-dates">' +
        '<li><b>' + esc(CTA.round1Label) + '</b><strong>' + esc(CTA.round1) + '</strong></li>' +
        '<li><b>' + esc(CTA.scholar1Label) + '</b><strong>' + esc(CTA.scholar1) + '</strong></li>' +
        '<li><b>' + esc(CTA.round2Label) + '</b><strong>' + esc(CTA.round2) + '</strong><small>' + esc(CTA.round2Note) + '</small></li>' +
        '</ul></div>' +
        '<div class="cta-card-links">' +
        (CTA.links || []).map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + '</a>'; }).join('') +
        '<a class="cta-card-phone" href="tel:' + esc(String(CTA.phone || '').replace(/[^0-9+]/g, '')) + '">' + esc(CTA.phoneLabel || '학과 문의') + ' · ' + esc(CTA.phone || '') + '</a>' +
        '</div>';
    }
  }

  function buildChrome() {
    // 고정 CTA 바 드로어
    var drawer = $('#ctaDrawer');
    if (drawer) {
      drawer.innerHTML =
        '<div class="cta-drawer-inner">' +
        '<div><h2>2027학년도 1학기 신·편입생 모집 <span>대구사이버대학교 심리운동학과</span></h2>' +
        '<ul>' +
        '<li><b>' + esc(CTA.round1Label) + '</b><strong>' + esc(CTA.round1) + '</strong></li>' +
        '<li><b>' + esc(CTA.scholar1Label) + '</b><strong>' + esc(CTA.scholar1) + '</strong></li>' +
        '<li><b>' + esc(CTA.round2Label) + '</b><strong>' + esc(CTA.round2) + '</strong><small>' + esc(CTA.round2Note) + '</small></li>' +
        '</ul></div>' +
        '<div class="cta-drawer-links">' +
        (CTA.links || []).map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' <span aria-hidden="true">↗</span></a>'; }).join('') +
        '<a class="cta-drawer-phone" href="tel:' + esc(String(CTA.phone || '').replace(/[^0-9+]/g, '')) + '"><span>' + esc(CTA.phoneLabel || '학과 문의') + '</span><span>☎ ' + esc(CTA.phone || '') + '</span></a>' +
        '</div>' +
        '<div class="cta-drawer-foot"><span>2차 원서접수는 결원 발생 시 시행됩니다. 정확한 일정·장학 안내는 입학지원센터에서 확인하세요.</span><button type="button" class="cta-drawer-close" id="ctaClose">닫기 ✕</button></div>' +
        '</div>';
    }
    // 사이트 푸터
    var fm = $('#footerMeta');
    if (fm) {
      fm.innerHTML = '데이터 기준: ' + esc(META.dataVersion || 'v3.2') + ' · 빌드: ' + esc(META.builtAt || '') +
        ' · 저장소: <a href="' + esc(META.repoUrl || '') + '" target="_blank" rel="noopener noreferrer">github.com/' + esc(META.repo || '') + '</a>' +
        ' · 라이브: <a href="' + esc(META.liveUrl || '') + '" target="_blank" rel="noopener noreferrer">' + esc(String(META.liveUrl || '').replace(/^https?:\/\//, '')) + '</a>';
    }
    var fl = $('#footerLinks');
    if (fl) {
      fl.innerHTML = (CTA.links || []).map(function (l) { return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>'; }).join('') +
        '<a href="tel:' + esc(String(CTA.phone || '').replace(/[^0-9+]/g, '')) + '">☎ ' + esc(CTA.phone || '') + '</a>';
    }
    // 재검사 간격 배너 (포트폴리오 탭)
    var rb = $('#retestBanner');
    if (rb && RETEST) {
      rb.innerHTML = '<p class="rb-title">⚠ 재검사 간격 주의 — 주 1회 16주 vs 주 2회 8주</p>' +
        '<div class="rb-grid">' +
        '<div class="rb-item rb-ok"><span class="rb-tag">주 1회</span><b>' + esc(RETEST.won.label) + '</b> — ' + esc(RETEST.won.text) + '</div>' +
        '<div class="rb-item rb-warn"><span class="rb-tag">주 2회</span><b>' + esc(RETEST.twice.label) + '</b> — ' + esc(RETEST.twice.text) + '</div>' +
        '</div>';
    }
  }

  // ---------------------------------------------------------------- BLOG (v2.1과 동일한 4편 뷰어)
  function blogById(id) { for (var i = 0; i < BLOGS.length; i++) if (BLOGS[i].id === id) return BLOGS[i]; return null; }

  function renderChapterCards() {
    var host = $('#chapterCards');
    if (!host) return;
    host.innerHTML = BLOGS.map(function (b) {
      var badge = b.guideNo ? 'v2 · 5단계' : '입학·장학 안내';
      return '<button type="button" class="cc-card" role="tab" data-blog="' + esc(b.id) + '" aria-selected="false">' +
        '<span class="cc-top"><span class="cc-chapter">' + esc(b.chapter + ' · ' + b.kicker) + '</span><span class="cc-badge' + (b.guideNo ? ' guide' : '') + '">' + badge + '</span></span>' +
        '<span class="cc-title">' + esc(b.shortTitle) + '</span>' +
        '<span class="cc-meta">약 ' + esc(fmtChars(b.chars)) + ' · ' + esc(b.category) + '</span>' +
        '</button>';
    }).join('');
  }

  function buildTimeline(b) {
    var host = $('#blogTimeline');
    if (!host) return;
    if (!b.timeline || !b.timeline.length) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    var names = b.timeline.map(function (t) { return t.name; }).join(' → ');
    var nodes = b.timeline.map(function (t) {
      return '<li class="tl-node tl-c' + t.step + '"><span class="tl-k">STEP ' + t.step + '</span><span class="tl-n">' + esc(t.name) + '</span></li>';
    }).join('<li class="tl-arrow" aria-hidden="true">→</li>');
    var detail = b.timeline.map(function (t) {
      return '<li><span class="tl-dot tl-c' + t.step + '"></span><b>' + esc(t.name) + '</b><span class="tl-desc">' + esc(t.desc) + '</span></li>';
    }).join('');
    host.innerHTML = '<div class="tl-head"><h3>5단계 타임라인 <span class="tl-names">' + esc(names) + '</span></h3><span class="tl-total">' + esc(b.refLabel || '기준 40분 (유연 운영)') + '</span></div>' +
      '<ol class="tl-flow" aria-label="' + esc(names) + '">' + nodes + '</ol>' +
      '<ol class="tl-detail">' + detail + '</ol>';
  }

  function ensureBlogOpened() {
    if (pendingBlogId) {
      var id = pendingBlogId;
      pendingBlogId = null;
      openBlog(id);
      return;
    }
    if (!blogOpened) {
      var want = settings.blogId && blogById(settings.blogId) ? settings.blogId : (BLOGS[0] && BLOGS[0].id);
      if (want) openBlog(want);
    }
  }

  function openBlog(id, opts) {
    var b = blogById(id) || BLOGS[0];
    if (!b) return;
    activeBlog = b;
    blogOpened = true;
    settings.blogId = b.id;
    saveSettings();

    $$('#chapterCards .cc-card').forEach(function (c) {
      var on = c.dataset.blog === b.id;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-selected', on ? 'true' : 'false');
    });

    $('#articleKicker').textContent = b.chapter + ' · ' + b.kicker;
    $('#articleTitle').textContent = b.h1;
    $('#articleSub').textContent = b.subtitle;

    var meta = '<span class="meta-chip"><b>카테고리</b> ' + esc(b.category) + '</span>' +
      '<span class="meta-chip"><b>버전</b> ' + esc(b.version) + '</span>' +
      '<span class="meta-chip"><b>분량</b> 약 ' + esc(fmtChars(b.chars)) + '</span>';
    if (b.timeline && b.timeline.length) meta += '<span class="meta-chip"><b>5단계</b> ' + esc(b.timeline.map(function (t) { return t.name; }).join(' → ')) + ' · ' + esc(b.refLabel || '기준 40분 (유연 운영)') + '</span>';
    $('#articleMeta').innerHTML = meta;

    var articleEl = $('#blogArticle');
    articleEl.innerHTML = MD.render(b.body);

    var heads = $$('h1, h2, h3, h4', articleEl);
    heads.forEach(function (h, i) {
      h.id = 'sec-' + i;
      if (h.tagName === 'H3') {
        var m = h.textContent.trim().match(/^STEP\s*(\d)/);
        if (m) h.classList.add('step-h', 'step-' + m[1]);
      }
    });

    var toc = $('#blogToc');
    toc.innerHTML = '';
    heads.forEach(function (h) {
      if (h.tagName === 'H1' || h.tagName === 'H4') return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toc-link ' + (h.tagName === 'H2' ? 'lv2' : 'lv3');
      btn.textContent = h.textContent.trim();
      btn.dataset.target = h.id;
      btn.addEventListener('click', function () {
        h.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      toc.appendChild(btn);
    });

    buildTimeline(b);
    var rev = $('#revisionNote');
    if (b.pre && b.pre.trim()) {
      rev.hidden = false; rev.open = false; $('#revisionBody').innerHTML = MD.render(b.pre);
    } else { rev.hidden = true; rev.open = false; $('#revisionBody').innerHTML = ''; }

    var tail = $('#tailNote');
    if (b.tail && b.tail.trim()) {
      tail.hidden = false; tail.open = false; $('#tailBody').innerHTML = MD.render(b.tail);
    } else { tail.hidden = true; tail.open = false; $('#tailBody').innerHTML = ''; }

    var idx = BLOGS.indexOf(b);
    var prev = idx > 0 ? BLOGS[idx - 1] : null;
    var next = idx < BLOGS.length - 1 ? BLOGS[idx + 1] : null;
    $('#chapterPager').innerHTML =
      (prev ? '<button type="button" class="pager-btn prev" data-blog-nav="' + esc(prev.id) + '"><small>← 이전 원고</small><span>' + esc(prev.shortTitle) + '</span></button>' : '<span></span>') +
      (next ? '<button type="button" class="pager-btn next" data-blog-nav="' + esc(next.id) + '"><small>다음 원고 →</small><span>' + esc(next.shortTitle) + '</span></button>' : '');

    applyFont();
    updateTocCurrent();
    if (opts && opts.scrollTop) window.scrollTo(0, 0);
  }

  function applyFont() {
    var px = FONT_PX[settings.fontIdx] || 17;
    var el = $('#blogArticle');
    if (el) el.style.fontSize = px + 'px';
    var val = $('#fontVal');
    if (val) val.textContent = Math.round(px / 17 * 100) + '%';
    var dn = $('#fontDown'), up = $('#fontUp');
    if (dn) dn.disabled = settings.fontIdx <= 0;
    if (up) up.disabled = settings.fontIdx >= FONT_PX.length - 1;
  }
  function stepFont(delta) {
    settings.fontIdx = Math.max(0, Math.min(FONT_PX.length - 1, settings.fontIdx + delta));
    saveSettings();
    applyFont();
  }

  var tocRaf = 0;
  function updateTocCurrent() {
    if (activeTab !== 'blog' || !activeBlog) return;
    var heads = $$('#blogArticle h2, #blogArticle h3');
    var cur = null;
    var y = window.scrollY + 150;
    for (var i = 0; i < heads.length; i++) {
      var top = heads[i].getBoundingClientRect().top + window.scrollY;
      if (top <= y) cur = heads[i]; else break;
    }
    $$('#blogToc .toc-link').forEach(function (a) {
      a.classList.toggle('is-current', !!cur && a.dataset.target === cur.id);
    });
  }

  /* ---- 네이버 블로그용 복사 ---- */
  var COPY_CSS = {
    H2: 'font-size:22px;font-weight:800;color:#16305a;margin:30px 0 10px;padding-bottom:6px;border-bottom:2px solid #e3e9f3;line-height:1.4;',
    H3: 'font-size:18px;font-weight:800;color:#16305a;margin:24px 0 8px;padding-left:10px;border-left:4px solid #1d5bb8;line-height:1.45;',
    H4: 'font-size:16px;font-weight:800;color:#16305a;margin:18px 0 6px;',
    P: 'margin:8px 0 12px;font-size:16px;line-height:1.85;color:#26354b;',
    UL: 'margin:8px 0 14px;padding-left:22px;',
    OL: 'margin:8px 0 14px;padding-left:22px;',
    LI: 'margin:5px 0;font-size:16px;line-height:1.8;color:#26354b;',
    BLOCKQUOTE: 'margin:12px 0 16px;padding:12px 16px;background:#f3f7fd;border-left:4px solid #6b93cc;border-radius:4px;color:#24364f;',
    TABLE: 'border-collapse:collapse;width:100%;font-size:14px;line-height:1.6;',
    TH: 'background:#edf3fb;color:#16305a;font-weight:700;text-align:left;padding:8px 10px;border:1px solid #c9d4e4;',
    TD: 'padding:7px 10px;border:1px solid #c9d4e4;vertical-align:top;font-size:14px;line-height:1.65;color:#26354b;',
    CODE: 'background:#eef3fa;color:#1b4b8a;padding:1px 5px;border-radius:4px;font-size:13px;font-family:Consolas,monospace;',
    A: 'color:#1a5fb4;text-decoration:underline;',
    HR: 'border:0;border-top:1px solid #cbd5e1;margin:22px 0;',
    STRONG: 'color:#10233f;font-weight:800;',
    EM: 'font-style:normal;color:#56657c;'
  };

  function buildCopyHtml() {
    var src = $('#blogArticle');
    var clone = src.cloneNode(true);
    $$('h2,h3,h4,p,ul,ol,li,blockquote,table,th,td,code,a,hr,strong,em', clone).forEach(function (el) {
      var css = COPY_CSS[el.tagName];
      if (css) el.setAttribute('style', css);
      if (el.classList && el.classList.contains('li-cont')) el.setAttribute('style', 'display:block;');
    });
    $$('.tbl', clone).forEach(function (d) { d.setAttribute('style', 'margin:12px 0 16px;overflow-x:auto;'); });
    var wrapStyle = "font-size:16px;line-height:1.85;color:#26354b;font-family:'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;word-break:keep-all;";
    return '<div style="' + wrapStyle + '">' + clone.innerHTML + '</div>';
  }

  function legacyCopy(html) {
    var holder = document.createElement('div');
    holder.setAttribute('contenteditable', 'true');
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:20px;height:20px;overflow:hidden;opacity:0;';
    holder.innerHTML = html;
    document.body.appendChild(holder);
    var range = document.createRange();
    range.selectNodeContents(holder);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    sel.removeAllRanges();
    document.body.removeChild(holder);
    return ok;
  }

  function copyRich(html, text) {
    if (navigator.clipboard && typeof window.ClipboardItem === 'function') {
      try {
        var item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' })
        });
        return navigator.clipboard.write([item]).then(function () { return 'clipboard'; }, function () {
          return legacyCopy(html) ? 'legacy' : null;
        });
      } catch (e) { /* fall through */ }
    }
    if (legacyCopy(html)) return Promise.resolve('legacy');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return 'text'; }, function () { return null; });
    }
    return Promise.resolve(null);
  }

  function copyCurrentBlog() {
    var b = activeBlog;
    if (!b) return;
    var html = buildCopyHtml();
    var text = MD.toPlain(b.body);
    copyRich(html, text).then(function (how) {
      if (how === 'clipboard' || how === 'legacy') {
        toast('네이버 블로그용 본문을 복사했습니다 — [본문 복사 시작]~[본문 복사 끝] 구간 · 블로그에 붙여넣기(Ctrl+V) 하세요.', 'ok');
      } else if (how === 'text') {
        toast('서식 없이 평문으로 복사했습니다 — 블로그에 붙여넣기(Ctrl+V) 하세요.', 'ok');
      } else {
        toast('복사가 차단되었습니다 — 본문을 직접 선택해 복사해 주세요.', 'warn');
      }
    });
  }

  // ---------------------------------------------------------------- CATALOG
  function prepareActivities() {
    ACTS.forEach(function (a) {
      a._supportsFlat = normFlat(a.supports);
      var hay = [a.no, padNo(a.no), a.nameKo, a.nameOrig, a.summary, a.tools, a.supports, a.supportTags.join(' '), a.age,
        a.source, a.srcKey, a.mid, a.midName, a.sub, a.subName, a.assist.join(' '), a.assistNames.join(' '),
        a.exp, a.t3, a.use16, a.t3why, a.area, a.areaName, a.blogTitle, a.gubun, a.type,
        a.redesign || '', a.origTitle || '', a.mappingNote || ''].join(' \n ');
      // 별칭: 핵심 지원요소가 '신체 조절'인 활동은 검색어 '근긴장'으로도 찾히게
      if (a.supports.indexOf('신체 조절') >= 0) hay += ' 근긴장 근긴장조절 근긴장 조절';
      a._hay = lower(hay);
      a._flat = normFlat(hay);
    });
  }

  function chipHTML(label, count, active, dataAttr) {
    return '<button type="button" class="chip' + (active ? ' is-active' : '') + '" aria-pressed="' + (active ? 'true' : 'false') + '" ' + dataAttr + '>' + esc(label) + (count != null ? ' <b>' + count + '</b>' : '') + '</button>';
  }

  var TYPE_CLASS = { '독일·유럽 심리운동': 't-de', '한국 심리운동': 't-kr', '누리과정 재설계(예외)': 't-nuri' };

  var subCodeMap = {};
  (TAX.subitems || []).forEach(function (s) { subCodeMap[s.code] = s; });
  var midCodeMap = {};
  (TAX.mids || []).forEach(function (m) { midCodeMap[m.code] = m; });
  function subByCode(code) { return subCodeMap[code]; }

  function buildCatalogControls() {
    var total = ACTS.length;
    // D 영역 칩
    var areaChips = chipHTML('전체', total, true, 'data-area="ALL" title="모든 D 영역"');
    (TAX.areas || []).forEach(function (a) {
      areaChips += '<button type="button" class="chip" aria-pressed="false" data-area="' + esc(a.code) + '" title="' + esc(a.code + ' ' + a.name) + '"><span class="chip-full">' + esc(a.code + ' ' + a.name) + '</span><span class="chip-short">' + esc(a.code) + '</span> <b>' + a.count + '</b></button>';
    });
    $('#areaChips').innerHTML = areaChips;

    // 중분류 select (18개)
    var mopts = '<option value="ALL">전체 중분류 (18개)</option>';
    (TAX.areas || []).forEach(function (area) {
      mopts += '<optgroup label="' + esc(area.code + ' ' + area.name) + '">';
      area.mids.forEach(function (code) {
        var m = midCodeMap[code];
        if (!m) return;
        mopts += '<option value="' + esc(code) + '">' + esc(code + ' · ' + m.name + ' (' + m.count + '개)') + '</option>';
      });
      mopts += '</optgroup>';
    });
    $('#midSelect').innerHTML = mopts;

    // 세부요소 select (56개)
    var opts = '<option value="ALL">전체 세부요소 (56개)</option>';
    (TAX.areas || []).forEach(function (area) {
      opts += '<optgroup label="' + esc(area.code + ' ' + area.name) + '">';
      area.mids.forEach(function (mcode) {
        var m = midCodeMap[mcode];
        if (!m) return;
        m.subs.forEach(function (code) {
          var s = subByCode(code);
          if (!s) return;
          opts += '<option value="' + esc(code) + '">' + esc(m.name + ' › ' + code + ' ' + s.name + ' (주 ' + s.primary + ' · T3 ' + s.t3Total + ')') + '</option>';
        });
      });
      opts += '</optgroup>';
    });
    $('#subSelect').innerHTML = opts;

    // 출처 분류(자료유형) 칩
    var typeChips = chipHTML('전체', total, true, 'data-type="ALL"');
    (TAX.typeOrder || []).forEach(function (t) {
      var n = (TAX.typeStats || {})[t] || 0;
      typeChips += chipHTML(t, n, false, 'data-type="' + esc(t) + '"');
    });
    $('#typeChips').innerHTML = typeChips;

    // 경험영역 칩
    var expChips = chipHTML('전체', total, true, 'data-exp="ALL"');
    (TAX.expStats || []).forEach(function (e) { expChips += chipHTML(e.name, e.total, false, 'data-exp="' + esc(e.name) + '"'); });
    $('#expChips').innerHTML = expChips;

    // T3 적합도 칩
    var t3Chips = chipHTML('전체', total, true, 'data-t3="ALL"');
    (TAX.t3Order || ['적합', '변형 필요', '타 연령 중심']).forEach(function (k) {
      t3Chips += chipHTML(k, (TAX.t3Stats || {})[k] || 0, false, 'data-t3="' + esc(k) + '"');
    });
    $('#t3Chips').innerHTML = t3Chips;

    // 핵심 지원요소 키워드 칩 (448행 핵심 지원요소 열에서 추출)
    var kwChips = chipHTML('전체', null, true, 'data-kw=""');
    (SUPPORT_KW.quick || []).forEach(function (k) {
      kwChips += chipHTML(k.kw, k.n, false, 'data-kw="' + esc(k.kw) + '"');
    });
    $('#supportChips').innerHTML = kwChips;

    var kwOpts = '<option value="">지원요소 키워드 전체 (' + (SUPPORT_KW.all || []).length + '개 · 빈도순)</option>';
    (SUPPORT_KW.all || []).forEach(function (k) {
      kwOpts += '<option value="' + esc(k.kw) + '">' + esc(k.kw + ' (' + k.n + ')') + '</option>';
    });
    $('#supportSelect').innerHTML = kwOpts;
  }

  function supportMatch(a, kw) {
    var k = String(kw || '').trim();
    if (!k) return true;
    var kFlat = normFlat(k);
    if (a.supports.indexOf(k) >= 0 || a._supportsFlat.indexOf(kFlat) >= 0) return true;
    if (k.indexOf('근긴장') >= 0 && (a.supports.indexOf('신체 조절') >= 0 || a._supportsFlat.indexOf('신체조절') >= 0)) return true;
    return false;
  }
  function phraseHit(a, q, qFlat) {
    return a._hay.indexOf(q) >= 0 || a._flat.indexOf(qFlat) >= 0;
  }
  function tokensHit(a, q) {
    var toks = q.split(/\s+/).filter(Boolean);
    if (!toks.length) return true;
    return toks.every(function (t) { return a._hay.indexOf(t) >= 0 || a._flat.indexOf(normFlat(t)) >= 0; });
  }
  function baseFiltered() {
    return ACTS.filter(function (a) {
      if (filters.area !== 'ALL' && a.area !== filters.area) return false;
      if (filters.mid !== 'ALL' && a.mid !== filters.mid) return false;
      if (filters.sub !== 'ALL' && a.sub !== filters.sub && a.assist.indexOf(filters.sub) < 0) return false;
      if (filters.exp !== 'ALL' && a.exp !== filters.exp) return false;
      if (filters.t3 !== 'ALL' && a.t3 !== filters.t3) return false;
      if (filters.type !== 'ALL' && a.type !== filters.type) return false;
      if (filters.kw && !supportMatch(a, filters.kw)) return false;
      if (filters.src !== 'ALL' && a.srcKey !== filters.src) return false;
      return true;
    });
  }
  function applyQuery(base) {
    var q = lower(filters.q.trim());
    if (!q) return base;
    var qFlat = normFlat(q);
    var phraseMode = base.some(function (a) { return phraseHit(a, q, qFlat); });
    if (phraseMode) return base.filter(function (a) { return phraseHit(a, q, qFlat); });
    return base.filter(function (a) { return tokensHit(a, q); });
  }

  function cardHTML(a) {
    var added = pfIndexOf(a.no) >= 0;
    var full = portfolio.length >= MAX_PF;
    var t3cls = a.t3 === '적합' ? 't3-ok' : a.t3 === '변형 필요' ? 't3-var' : 't3-na';
    var kw = filters.kw;
    var sup = a.supportTags.map(function (t) {
      return '<button type="button" class="sup-badge' + (kw && normFlat(kw) === normFlat(t) ? ' is-active' : '') + '" data-kw="' + esc(t) + '" title="‘' + esc(t) + '’ 지원요소로 필터">' + esc(t) + '</button>';
    }).join('');
    var assistChips = a.assist.map(function (c, i) {
      return '<span class="code-chip assist" title="' + esc(a.assistNames[i] || '') + '">' + esc(c) + '</span>';
    }).join(' ');
    var assistDetail = a.assist.map(function (c, i) { return c + ' · ' + (a.assistNames[i] || ''); }).join(' / ');
    var addLabel = added ? '✓ 담김 — 빼기' : '+ 16회기 담기';
    var addDisabled = (!added && full) ? ' disabled title="16회기가 가득 찼습니다"' : '';
    var tcls = TYPE_CLASS[a.type] || 't-de';
    var mid = midCodeMap[a.mid];
    var redesign = a.redesign ? '<div><dt>심리운동식 재설계</dt><dd class="pre-line">' + esc(a.redesign) + '</dd></div>' : '';
    var origin = a.origTitle ? '<div><dt>원문 제목(누리과정)</dt><dd>' + esc(a.origTitle) + (a.holdNo != null ? ' <span class="code-chip assist" title="누리과정 보류함 번호">보류 #' + esc(a.holdNo) + '</span>' : '') + '</dd></div>' : '';
    var limit = a.mappingNote ? '<div><dt>매핑 적합성·한계</dt><dd>' + esc(a.mappingNote) + '</dd></div>' : '';
    var v30 = a.v30no != null ? ' · v3.0 원 번호 ' + a.v30no + (a.v30gubun ? ' (' + a.v30gubun + ')' : '') : '';
    return '<article class="act-card" data-no="' + a.no + '">' +
      '<div class="act-top"><span class="act-no">No.' + padNo(a.no) + '</span>' +
      '<span class="badge badge-area" title="주 대영역">' + esc(a.area) + '</span>' +
      '<span class="badge badge-type ' + tcls + '" title="출처 분류(자료유형)">' + esc(a.type) + '</span>' +
      '<span class="badge badge-exp" title="3대 경험영역(참고)">' + esc(a.exp) + '</span>' +
      '<span class="badge ' + t3cls + '" title="T3(4~7세) 적합도">T3 ' + esc(a.t3) + '</span>' +
      (a.guideKind === 'v2.1 원고' ? '<span class="badge badge-done" title="기존 v2.1 블로그 원고가 상세 가이드로 연결됩니다">v2.1 원고</span>' : '') +
      '</div>' +
      '<h3 class="act-title">' + esc(a.nameKo) + (a.nameOrig ? '<span class="act-orig">' + esc(a.nameOrig) + '</span>' : '') + '</h3>' +
      '<p class="act-summary">' + esc(a.summary) + '</p>' +
      '<div class="act-supports"><span class="sup-label">핵심 지원요소</span>' + sup + '</div>' +
      '<p class="act-map"><span class="k">중분류</span><span class="code-chip">' + esc(a.mid) + '</span> ' + esc(a.midName) +
      '<span class="pm">›</span><span class="k">세부요소</span><span class="code-chip">' + esc(a.sub) + '</span> ' + esc(a.subName) + '</p>' +
      '<dl class="act-facts">' +
      '<div><dt>보조</dt><dd>' + (assistChips || '<span class="muted">없음</span>') + '</dd></div>' +
      '<div><dt>도구·재료</dt><dd>' + esc(a.tools) + '</dd></div>' +
      '<div><dt>권장 연령·인원</dt><dd>' + esc(a.age) + '</dd></div>' +
      '<div><dt>출처</dt><dd>' + esc(a.source) + '</dd></div>' +
      '</dl>' +
      '<details class="act-more"><summary>근거 · 원문 · 매핑 자세히 보기</summary><dl>' +
      '<div><dt>주 세부요소</dt><dd><span class="code-chip">' + esc(a.sub) + '</span> ' + esc(a.subName) + ' — ' + esc(a.midName) + ' (' + esc(a.mid) + ' · ' + esc(a.areaName) + ')</dd></div>' +
      '<div><dt>보조 세부요소</dt><dd>' + (esc(assistDetail) || '없음') + '</dd></div>' +
      '<div><dt>T3 적합도</dt><dd>' + esc(a.t3) + ' — ' + esc(a.t3why) + '</dd></div>' +
      '<div><dt>16회기 활용</dt><dd>' + esc(a.use16) + ' · 수록 구분: ' + esc(a.gubun) + v30 + '</dd></div>' +
      '<div><dt>원문 URL</dt><dd><a href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + esc(a.url) + '</a></dd></div>' +
      '<div><dt>발행 제목(추천)</dt><dd>' + esc(a.blogTitle) + '</dd></div>' +
      redesign + origin + limit +
      '<div><dt>상세 가이드</dt><dd>' + esc(a.guideKind) + ' · ' + esc(a.guideH1) + '</dd></div>' +
      '</dl></details>' +
      '<div class="act-actions"><button type="button" class="btn-add' + (added ? ' is-added' : '') + '" data-add="' + a.no + '"' + addDisabled + '>' + addLabel + '</button>' +
      '<button type="button" class="act-guide" data-guide="' + a.no + '">상세 가이드 보기 →</button>' +
      '<a class="act-link" href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">원문 PDF ↗</a></div>' +
      '</article>';
  }

  function syncChipStates() {
    $$('#areaChips .chip').forEach(function (c) { var on = c.dataset.area === filters.area; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#typeChips .chip').forEach(function (c) { var on = c.dataset.type === filters.type; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#expChips .chip').forEach(function (c) { var on = c.dataset.exp === filters.exp; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#t3Chips .chip').forEach(function (c) { var on = c.dataset.t3 === filters.t3; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#supportChips .chip').forEach(function (c) { var on = (c.dataset.kw || '') === (filters.kw || ''); c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    var subSel = $('#subSelect'); if (subSel) subSel.value = filters.sub;
    var midSel = $('#midSelect'); if (midSel) midSel.value = filters.mid;
    var kwSel = $('#supportSelect'); if (kwSel) kwSel.value = filters.kw || '';
    var sc = $('#searchClear'); if (sc) sc.hidden = !filters.q;
  }

  function renderActiveFilters() {
    var pills = [];
    function pill(label, key) { pills.push('<button type="button" class="af-pill" data-remove-filter="' + key + '" title="이 필터 빼기">' + esc(label) + ' <i>✕</i></button>'); }
    if (filters.q) pill('검색: “' + filters.q + '”', 'q');
    if (filters.area !== 'ALL') pill('영역: ' + filters.area, 'area');
    if (filters.mid !== 'ALL') { var m = midCodeMap[filters.mid]; pill('중분류: ' + filters.mid + (m ? ' ' + m.name : ''), 'mid'); }
    if (filters.sub !== 'ALL') { var s = subByCode(filters.sub); pill('세부요소: ' + filters.sub + (s ? ' ' + s.name : ''), 'sub'); }
    if (filters.exp !== 'ALL') pill('경험영역: ' + filters.exp, 'exp');
    if (filters.t3 !== 'ALL') pill('T3 적합도: ' + filters.t3, 't3');
    if (filters.type !== 'ALL') pill('출처 분류: ' + filters.type, 'type');
    if (filters.kw) pill('지원요소: ' + filters.kw, 'kw');
    if (filters.src !== 'ALL') {
      var so = SOURCES.filter(function (x) { return x.key === filters.src; })[0];
      pill('출처: ' + filters.src + (so ? ' · ' + so.short : ''), 'src');
    }
    $('#activeFilters').innerHTML = pills.join('');
  }

  function renderCatalog() {
    var base = baseFiltered();
    var list = applyQuery(base);
    var grid = $('#catalogGrid');
    grid.innerHTML = list.map(cardHTML).join('');
    currentListNos = list.map(function (a) { return a.no; });
    $('#catalogEmpty').hidden = list.length > 0;
    var activeN = 0;
    FILTER_KEYS.forEach(function (k) { if (filters[k] && filters[k] !== 'ALL') activeN++; });
    var total = ACTS.length;
    $('#resultCount').innerHTML = activeN > 0
      ? total + '선 중 <b>' + fmt(list.length) + '</b>선 표시'
      : '전체 <b>' + fmt(list.length) + '</b>선 표시';
    syncChipStates();
    renderActiveFilters();
    $('#tabCountCatalog').textContent = list.length === total ? String(total) : (list.length + '/' + total);
  }

  function resetFilters(skipSrc) {
    filters.q = ''; filters.area = 'ALL'; filters.mid = 'ALL'; filters.sub = 'ALL'; filters.exp = 'ALL'; filters.t3 = 'ALL'; filters.kw = ''; filters.type = 'ALL';
    if (!skipSrc) filters.src = 'ALL';
    var si = $('#searchInput'); if (si) si.value = '';
    renderCatalog();
  }

  function setKeyword(kw) {
    var k = kw || '';
    if (k && normFlat(filters.kw) === normFlat(k)) k = '';
    filters.kw = k;
    renderCatalog();
    var fp = $('#filterPanel');
    if (fp) fp.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------------------------------------------------------------- GUIDE MODAL (온디맨드 상세 가이드)
  var guideCache = {};
  var guideCur = null;
  var guideReq = 0;

  function guideURL(no) { return 'guides/g' + padNo(no) + '.json'; }

  function guideMetaHTML(a) {
    var t3cls = a.t3 === '적합' ? 't3-ok' : a.t3 === '변형 필요' ? 't3-var' : 't3-na';
    var tcls = TYPE_CLASS[a.type] || 't-de';
    return '<span class="badge badge-area"><b>' + esc(a.area) + '</b> ' + esc(a.areaName) + '</span>' +
      '<span class="code-chip">' + esc(a.mid) + '</span> ' + esc(a.midName) +
      '<span class="pm">›</span><span class="code-chip">' + esc(a.sub) + '</span> ' + esc(a.subName) +
      '<span class="badge badge-type ' + tcls + '">' + esc(a.type) + '</span>' +
      '<span class="badge badge-exp">' + esc(a.exp) + '</span>' +
      '<span class="badge ' + t3cls + '">T3 ' + esc(a.t3) + '</span>' +
      '<span class="guide-meta-src">' + esc(a.source) + '</span>';
  }

  function updateGuideNav() {
    var list = currentListNos.length ? currentListNos : ACTS.map(function (a) { return a.no; });
    var idx = list.indexOf(guideCur);
    var prev = null, next = null;
    if (idx >= 0) { prev = idx > 0 ? list[idx - 1] : null; next = idx < list.length - 1 ? list[idx + 1] : null; }
    else { prev = guideCur > 1 ? guideCur - 1 : null; next = guideCur < ACTS.length ? guideCur + 1 : null; }
    var pb = $('#guidePrev'), nb = $('#guideNext');
    if (pb) { pb.disabled = !prev; pb.dataset.gnav = prev || ''; }
    if (nb) { nb.disabled = !next; nb.dataset.gnav = next || ''; }
    var fm = $('#guideFootMid');
    if (fm) fm.textContent = 'No.' + padNo(guideCur) + ' / ' + ACTS.length + (idx >= 0 ? ' · 현재 목록 ' + (idx + 1) + '번째' : '');
  }

  function refreshGuideAdd(a) {
    var btn = $('#guideAdd');
    if (!btn || !a) return;
    var added = pfIndexOf(a.no) >= 0;
    btn.classList.toggle('is-added', added);
    btn.textContent = added ? '✓ 담김 — 빼기' : '+ 16회기 담기';
    btn.disabled = (!added && portfolio.length >= MAX_PF);
    btn.title = (!added && portfolio.length >= MAX_PF) ? '16회기가 가득 찼습니다' : '';
  }

  function renderGuide(a, g) {
    var body = $('#guideBody');
    body.innerHTML = MD.render(g.md || '');
    body.scrollTop = 0;
    var panel = $('.guide-panel');
    if (panel) panel.scrollTop = 0;
    var note = $('#guideLoadNote');
    if (note) note.textContent = g.kind + ' · 약 ' + Math.round((g.bytes || 0) / 1024) + 'KB · 열 때만 불러옴';
    updateGuideNav();
  }

  function openGuide(no, opts) {
    opts = opts || {};
    var a = ACT_MAP[no];
    if (!a) return;
    guideCur = no;
    var modal = $('#guideModal');
    modal.hidden = false;
    document.body.classList.add('guide-open');
    $('#guideKicker').textContent = '제3장 · 상세 가이드 · No.' + padNo(no) + ' · ' + a.guideKind;
    $('#guideTitle').innerHTML = esc(a.nameKo) + (a.nameOrig ? '<span class="guide-orig">' + esc(a.nameOrig) + '</span>' : '');
    $('#guideMeta').innerHTML = guideMetaHTML(a);
    var sl = $('#guideSrcLink'); if (sl) { sl.href = a.url; sl.textContent = '원문 PDF ↗'; }
    var addBtn = $('#guideAdd');
    if (addBtn) addBtn.dataset.guideAdd = String(no);
    refreshGuideAdd(a);
    updateGuideNav();
    var note = $('#guideLoadNote');
    if (note) note.textContent = '';
    if (!opts.fromHash && activeTab === 'catalog') {
      try { history.replaceState(null, '', '#catalog/g' + no); } catch (e) {}
    }
    var g = guideCache[no];
    if (g) {
      renderGuide(a, g);
    } else {
      var reqId = ++guideReq;
      $('#guideBody').innerHTML = '<div class="guide-loading" role="status"><span class="spinner" aria-hidden="true"></span><p class="guide-loading-main">상세 가이드를 불러오는 중…</p><p class="guide-loading-sub">No.' + padNo(no) + ' ' + esc(a.nameKo) + ' · ' + esc(a.guideKind) + '</p></div>';
      if (note) note.textContent = '불러오는 중…';
      fetch(guideURL(no), { cache: 'force-cache' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (data) {
        guideCache[no] = data;
        if (guideCur === no && reqId === guideReq) renderGuide(a, data);
      }).catch(function (err) {
        if (guideCur === no && reqId === guideReq) {
          $('#guideBody').innerHTML = '<div class="guide-error"><p class="empty-big">상세 가이드를 불러오지 못했습니다.</p>' +
            '<p>' + esc(guideURL(no)) + ' 요청 오류 — ' + esc(err && err.message ? err.message : String(err)) + '</p>' +
            '<p>인터넷 연결을 확인한 뒤 다시 시도해 주세요. <code>file://</code>로 열었다면 로컬 서버나 GitHub Pages 주소로 열어 보세요.</p>' +
            '<button type="button" class="btn btn-primary" id="guideRetry">다시 시도</button></div>';
          var rt = $('#guideRetry');
          if (rt) rt.addEventListener('click', function () { openGuide(no, { fromHash: true }); });
          if (note) note.textContent = '불러오기 실패';
        }
      });
    }
    try { var gc = $('#guideClose'); if (gc) gc.focus({ preventScroll: true }); } catch (e) {}
  }

  function closeGuide(silent) {
    var modal = $('#guideModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('guide-open');
    guideCur = null;
    guideReq++;
    if (!silent && activeTab === 'catalog') {
      try { history.replaceState(null, '', '#catalog'); } catch (e) {}
    }
  }

  // ---------------------------------------------------------------- PORTFOLIO
  function updatePortfolioBadges() {
    var badge = $('#tabCountPortfolio');
    if (!badge) return;
    badge.textContent = String(portfolio.length);
    badge.hidden = portfolio.length === 0;
  }

  function syncAddButtons() {
    var full = portfolio.length >= MAX_PF;
    $$('.btn-add').forEach(function (btn) {
      var no = Number(btn.dataset.add || btn.dataset.guideAdd);
      if (!no) return;
      var added = pfIndexOf(no) >= 0;
      btn.classList.toggle('is-added', added);
      btn.textContent = added ? '✓ 담김 — 빼기' : '+ 16회기 담기';
      if (added) { btn.disabled = false; btn.removeAttribute('title'); }
      else if (full) { btn.disabled = true; btn.title = '16회기가 가득 찼습니다'; }
      else { btn.disabled = false; btn.removeAttribute('title'); }
    });
  }

  function togglePortfolio(no) {
    var idx = pfIndexOf(no);
    var a = ACT_MAP[no];
    if (!a) return;
    if (idx >= 0) {
      portfolio.splice(idx, 1);
      savePortfolio();
      toast('No.' + padNo(no) + ' ' + a.nameKo + ' — 포트폴리오에서 뺐습니다.');
    } else {
      if (portfolio.length >= MAX_PF) {
        toast('16회기가 가득 찼습니다. 포트폴리오에서 하나를 빼고 담아 주세요.', 'warn');
        return;
      }
      portfolio.push({ no: no, done: false, date: '', memo: emptyMemo() });
      savePortfolio();
      toast('회기 ' + portfolio.length + '에 담았습니다 — No.' + padNo(no) + ' ' + a.nameKo, 'ok');
    }
    updatePortfolioBadges();
    syncAddButtons();
    if (guideCur === no) refreshGuideAdd(a);
    if (activeTab === 'portfolio') renderPortfolio();
  }

  function memoWritten(m) {
    return QLENS.filter(function (q) { return m[q.id] && m[q.id].trim(); }).length;
  }

  function pfItemHTML(it, idx) {
    var a = ACT_MAP[it.no];
    var t3cls = a.t3 === '적합' ? 't3-ok' : a.t3 === '변형 필요' ? 't3-var' : 't3-na';
    var itemCls = a.t3 === '변형 필요' ? ' t3-var-item' : a.t3 === '타 연령 중심' ? ' t3-na-item' : '';
    var w = memoWritten(it.memo);
    var open = !!openMemos[it.no];
    var tcls = TYPE_CLASS[a.type] || 't-de';
    var memoFields = QLENS.map(function (q) {
      var v = it.memo[q.id] || '';
      return '<label class="memo-field' + (v.trim() ? ' has-text' : '') + '"><span class="memo-q">' + esc(q.id + ' ' + q.name) + '</span><small>' + esc(q.hint) + '</small><textarea data-q="' + q.id + '" rows="2" placeholder="그 장면에서 본 것을 그대로 적어 주세요">' + esc(v) + '</textarea></label>';
    }).join('');
    var assist = a.assist.map(function (c) { return '<span class="code-chip assist">' + esc(c) + '</span>'; }).join(' ');
    return '<article class="pf-item' + itemCls + (it.done ? ' is-done' : '') + '" data-no="' + it.no + '">' +
      '<div class="pf-item-head">' +
      '<span class="pf-slot">회기 ' + (idx + 1) + '</span>' +
      '<div class="pf-title"><h3>' + esc(a.nameKo) + '</h3><span class="pf-no">No.' + padNo(a.no) + '</span>' + (a.nameOrig ? '<span class="pf-orig">' + esc(a.nameOrig) + '</span>' : '') + '</div>' +
      '<div class="pf-controls">' +
      '<button type="button" data-move="up" aria-label="위로 이동" title="위로 이동"' + (idx === 0 ? ' disabled' : '') + '>▲</button>' +
      '<button type="button" data-move="down" aria-label="아래로 이동" title="아래로 이동"' + (idx === portfolio.length - 1 ? ' disabled' : '') + '>▼</button>' +
      '<button type="button" class="pf-remove" data-remove aria-label="이 회기에서 빼기">빼기</button>' +
      '</div></div>' +
      '<div class="pf-tags">' +
      '<span class="badge badge-area">' + esc(a.area) + '</span>' +
      '<span class="badge badge-type ' + tcls + '">' + esc(a.type) + '</span>' +
      '<span class="code-chip">' + esc(a.sub) + '</span> ' + esc(a.subName) +
      (assist ? ' <span class="pm">+</span> ' + assist : '') +
      '<span class="badge badge-exp">' + esc(a.exp) + '</span>' +
      '<span class="badge ' + t3cls + '">T3 ' + esc(a.t3) + '</span>' +
      '</div>' +
      '<p class="pf-sum-text">' + esc(a.summary) + '</p>' +
      (a.t3 !== '적합' ? '<p class="pf-warn">T3 적합도 ‘' + esc(a.t3) + '’ — ' + esc(a.t3why) + '</p>' : '') +
      '<div class="pf-checks">' +
      '<label><input type="checkbox" data-done' + (it.done ? ' checked' : '') + '> 진행 완료</label>' +
      '<label>회기일 <input type="date" data-date value="' + esc(it.date || '') + '"></label>' +
      '</div>' +
      '<details class="pf-memo" data-memo' + (open ? ' open' : '') + '><summary>관찰 메모 · Q1~Q8 병렬 이중 트랙 <span class="memo-count' + (w === QLENS.length ? ' all' : '') + '">' + w + '/' + QLENS.length + ' 기록</span></summary>' +
      '<p class="memo-note">점수(SL 0~4)와 무관하게 매 회기 상시·독립적으로 기록합니다. 그 장면에서 본 것·들은 것을 그대로 적어 주세요.</p>' +
      '<div class="memo-grid">' + memoFields + '</div>' +
      '</details>' +
      '</article>';
  }

  function renderPortfolio() {
    var list = $('#pfList');
    if (!list) return;
    $('#pfCount').innerHTML = '<b>' + portfolio.length + '</b> / ' + MAX_PF + '회기 담김' + (portfolio.length ? ' · 진행 완료 ' + portfolio.filter(function (p) { return p.done; }).length + '회기' : '');
    var empty = portfolio.length === 0;
    $('#pfEmpty').hidden = !empty;
    $('#pfList').hidden = empty;
    $('#pfSummary').hidden = empty;
    $('#pfClear').disabled = empty;
    $('#pfPrint').disabled = empty;

    if (!empty) {
      var t3c = { '적합': 0, '변형 필요': 0, '타 연령 중심': 0 };
      var expc = {}, subHits = {}, typeC = {};
      portfolio.forEach(function (it) {
        var a = ACT_MAP[it.no];
        if (!a) return;
        t3c[a.t3] = (t3c[a.t3] || 0) + 1;
        expc[a.exp] = (expc[a.exp] || 0) + 1;
        typeC[a.type] = (typeC[a.type] || 0) + 1;
        [a.sub].concat(a.assist).forEach(function (c) { subHits[c] = (subHits[c] || 0) + 1; });
      });
      var covered = Object.keys(subHits).length;
      var covChips = TAX.subitems.map(function (s) {
        var n = subHits[s.code] || 0;
        return '<span class="cov-chip' + (n ? '' : ' off') + '" title="' + esc(s.code + ' ' + s.name + ' · ' + n + '회기') + '">' + esc(s.code) + (n > 1 ? ' ×' + n : '') + '</span>';
      }).join('');
      var expStr = (TAX.expOrder || ['신체경험', '물질경험', '사회경험']).map(function (e) { return e + ' ' + (expc[e] || 0); }).join(' · ');
      var typeStr = (TAX.typeOrder || []).map(function (t) { return t + ' ' + (typeC[t] || 0); }).join(' · ');
      var warn = (t3c['변형 필요'] || t3c['타 연령 중심'])
        ? '<p class="pf-warn" style="grid-column:1/-1">T3 ‘변형 필요’ ' + (t3c['변형 필요'] || 0) + '개 · ‘타 연령 중심’ ' + (t3c['타 연령 중심'] || 0) + '개가 포함되어 있습니다 — 난이도·규칙을 조정하거나 다른 활동으로 바꿔 보세요.</p>'
        : '';
      $('#pfSummary').innerHTML =
        '<div class="pf-stat"><b>' + portfolio.length + ' / ' + MAX_PF + '</b><span>담긴 회기</span></div>' +
        '<div class="pf-stat"><b>' + portfolio.filter(function (p) { return p.done; }).length + '</b><span>진행 완료</span></div>' +
        '<div class="pf-stat"><b>' + (t3c['적합'] || 0) + ' · ' + (t3c['변형 필요'] || 0) + ' · ' + (t3c['타 연령 중심'] || 0) + '</b><span>T3 적합 · 변형 필요 · 타 연령 중심</span></div>' +
        '<div class="pf-stat"><b>' + covered + ' / ' + TAX.subitems.length + '</b><span>세부요소 커버 (주+보조)</span></div>' +
        '<div class="pf-stat" style="grid-column:1/-1"><span>경험영역: ' + esc(expStr) + '</span></div>' +
        '<div class="pf-stat" style="grid-column:1/-1"><span>출처 분류: ' + esc(typeStr) + '</span></div>' +
        warn +
        '<div class="pf-cov"><p class="pf-cov-head">담긴 활동이 닿는 세부요소 — <b>' + covered + ' / ' + TAX.subitems.length + '</b>개 (숫자는 걸린 회기 수)</p><div class="cov-chips">' + covChips + '</div></div>';

      list.innerHTML = portfolio.map(pfItemHTML).join('');
    } else {
      list.innerHTML = '';
      $('#pfSummary').innerHTML = '';
    }
  }

  function movePortfolio(no, dir) {
    var i = pfIndexOf(no);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= portfolio.length) return;
    var tmp = portfolio[i]; portfolio[i] = portfolio[j]; portfolio[j] = tmp;
    savePortfolio();
    renderPortfolio();
  }

  function removePortfolio(no) {
    var i = pfIndexOf(no);
    if (i < 0) return;
    var a = ACT_MAP[no];
    portfolio.splice(i, 1);
    delete openMemos[no];
    savePortfolio();
    updatePortfolioBadges();
    syncAddButtons();
    if (guideCur === no && a) refreshGuideAdd(a);
    renderPortfolio();
    toast('No.' + padNo(no) + ' ' + (a ? a.nameKo : '') + ' — 포트폴리오에서 뺐습니다.');
  }

  function onPfInput(e) {
    var t = e.target;
    var item = t.closest ? t.closest('.pf-item') : null;
    if (!item) return;
    var no = Number(item.dataset.no);
    var it = portfolio[pfIndexOf(no)];
    if (!it) return;
    if (t.matches('textarea[data-q]')) {
      var q = t.dataset.q;
      it.memo[q] = t.value;
      savePortfolio();
      var field = t.closest('.memo-field');
      if (field) field.classList.toggle('has-text', !!t.value.trim());
      var details = t.closest('details');
      if (details) {
        var cnt = details.querySelector('.memo-count');
        var w = memoWritten(it.memo);
        if (cnt) { cnt.textContent = w + '/' + QLENS.length + ' 기록'; cnt.classList.toggle('all', w === QLENS.length); }
      }
    } else if (t.matches('input[data-date]')) {
      it.date = t.value || '';
      savePortfolio();
    } else if (t.matches('input[data-done]')) {
      it.done = !!t.checked;
      savePortfolio();
      item.classList.toggle('is-done', it.done);
      var pc = $('#pfCount');
      if (pc) pc.innerHTML = '<b>' + portfolio.length + '</b> / ' + MAX_PF + '회기 담김 · 진행 완료 ' + portfolio.filter(function (p) { return p.done; }).length + '회기';
    }
  }

  // ---------------------------------------------------------------- SOURCES (48종)
  var srcFilter = 'ALL';
  function srcTypeClass(t) { return TYPE_CLASS[t] || 't-de'; }
  function renderSources() {
    var totalUsed = 0, totalT3 = 0;
    var typeCnt = {};
    SOURCES.forEach(function (s) { totalUsed += s.usedTotal; totalT3 += s.t3; typeCnt[s.type] = (typeCnt[s.type] || 0) + 1; });
    $('#srcSummary').innerHTML =
      '<span class="src-pill">문헌 <b>' + SOURCES.length + '</b>종</span>' +
      '<span class="src-pill">수록 <b>' + fmt(totalUsed) + '</b>선</span>' +
      '<span class="src-pill">T3 적합 <b>' + fmt(totalT3) + '</b>선</span>' +
      (TAX.typeOrder || []).map(function (t) {
        return '<span class="src-pill">' + esc(t) + ' <b>' + (typeCnt[t] || 0) + '</b>종</span>';
      }).join('');
    $('#srcFilter').innerHTML =
      chipHTML('전체', SOURCES.length, srcFilter === 'ALL', 'data-srcfilter="ALL"') +
      (TAX.typeOrder || []).map(function (t) {
        return chipHTML(t, typeCnt[t] || 0, srcFilter === t, 'data-srcfilter="' + esc(t) + '"');
      }).join('');
    var list = SOURCES.filter(function (s) { return srcFilter === 'ALL' || s.type === srcFilter; });
    $('#srcTableBody').innerHTML = list.map(function (s) {
      var gb = [];
      if (s.byGubun) {
        if (s.byGubun['v3.0 보존']) gb.push('v3.0 보존 ' + s.byGubun['v3.0 보존']);
        if (s.byGubun['v3.1 신규']) gb.push('v3.1 신규 ' + s.byGubun['v3.1 신규']);
        if (s.byGubun['v3.2 예외재설계']) gb.push('v3.2 예외재설계 ' + s.byGubun['v3.2 예외재설계']);
      }
      return '<tr>' +
        '<td data-label="키"><div class="src-key-wrap"><span class="code-chip">' + esc(s.key) + '</span>' +
        '<button type="button" class="src-view" data-srcview="' + esc(s.key) + '" title="이 출처의 활동만 활동 도감에서 보기">활동 ' + s.usedTotal + '개 보기 →</button></div></td>' +
        '<td data-label="서지"><span class="badge badge-type ' + srcTypeClass(s.type) + '">' + esc(s.type) + '</span>' +
        '<span class="src-short">' + esc(s.short) + '</span><span class="src-cite">' + esc(s.cite) + '</span>' +
        '<span class="src-kind">' + esc(s.kind) + ' · ' + esc(s.batch) + (gb.length ? ' · v3.2 구성: ' + esc(gb.join(' / ')) : '') + '</span>' +
        (s.note ? '<span class="src-note">' + esc(s.note) + '</span>' : '') + '</td>' +
        '<td data-label="수록" class="al-right src-count">' + fmt(s.usedTotal) + '</td>' +
        '<td data-label="T3 적합" class="al-right src-count">' + fmt(s.t3) + '</td>' +
        '<td data-label="원문 URL" class="src-url"><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.url) + '">' + esc(shortUrl(s.url)) + '</a></td>' +
        '</tr>';
    }).join('');
    var fu = 0, ft = 0;
    list.forEach(function (s) { fu += s.usedTotal; ft += s.t3; });
    $('#srcTableFoot').innerHTML = '<tr><td colspan="2">합계 · ' + list.length + '종</td><td class="al-right">' + fmt(fu) + '</td><td class="al-right">' + fmt(ft) + '</td><td></td></tr>';
  }

  function viewSource(key) {
    resetFiltersForSource();
    filters.src = key;
    var si = $('#searchInput'); if (si) si.value = '';
    goTab('catalog');
    renderCatalog();
  }
  function resetFiltersForSource() {
    filters.q = ''; filters.area = 'ALL'; filters.mid = 'ALL'; filters.sub = 'ALL'; filters.exp = 'ALL'; filters.t3 = 'ALL'; filters.kw = ''; filters.type = 'ALL';
    var si = $('#searchInput'); if (si) si.value = '';
  }

  // ---------------------------------------------------------------- PRINT
  function preparePrint(kind) {
    var area = $('#printArea');
    if (!area) return false;
    if (kind === 'blog' && activeBlog) {
      var b = activeBlog;
      var tl = (b.timeline && b.timeline.length)
        ? '<div class="pr-timeline">5단계 타임라인 — ' + esc(b.timeline.map(function (t) { return t.name; }).join(' → ')) + ' · ' + esc(b.refLabel || '기준 40분 (유연 운영)') + '</div>'
        : '';
      area.innerHTML = '<div class="print-doc">' +
        '<header class="pr-head"><p class="pr-kicker">' + esc(META.dept + ' · psychomotor-webbook · ' + b.chapter) + '</p>' +
        '<h1 class="pr-title">' + esc(b.h1) + '</h1>' +
        '<p class="pr-sub">' + esc(b.subtitle) + '</p>' +
        '<p class="pr-meta">카테고리: ' + esc(b.category) + ' · 버전: ' + esc(b.version) + ' · 분량: 약 ' + esc(fmtChars(b.chars)) + ' · 출력일: ' + todayStr() + '</p></header>' +
        tl +
        '<div class="md">' + $('#blogArticle').innerHTML + '</div>' +
        '<p class="pr-foot">복사·인쇄 구간: [본문 복사 시작] ~ [본문 복사 끝] · 원본 파일: ' + esc(b.file) + '<br>' +
        esc(META.liveUrl || '') + ' · ' + esc(META.repo || '') + '</p></div>';
      return true;
    }
    if (kind === 'guide' && guideCur) {
      var a = ACT_MAP[guideCur];
      var g = guideCache[guideCur];
      if (!a || !g) { toast('상세 가이드를 먼저 불러와 주세요.', 'warn'); return false; }
      area.innerHTML = '<div class="print-doc">' +
        '<header class="pr-head"><p class="pr-kicker">' + esc(META.dept + ' · psychomotor-webbook · 제3장 상세 가이드 · No.' + padNo(a.no)) + '</p>' +
        '<h1 class="pr-title">' + esc(a.nameKo) + (a.nameOrig ? ' <span style="font-size:11pt;font-weight:600;color:#6a7a90">' + esc(a.nameOrig) + '</span>' : '') + '</h1>' +
        '<p class="pr-sub">' + esc(a.area + ' ' + a.areaName + ' › ' + a.mid + ' ' + a.midName + ' › ' + a.sub + ' ' + a.subName) + '</p>' +
        '<p class="pr-meta">출처 분류: ' + esc(a.type) + ' · T3(4~7세) ' + esc(a.t3) + ' · 경험영역 ' + esc(a.exp) + ' · 수록 구분 ' + esc(a.gubun) + ' · ' + esc(a.guideKind) + ' · 출력일 ' + todayStr() + '</p></header>' +
        '<div class="md">' + MD.render(g.md || '') + '</div>' +
        '<p class="pr-foot">상세 가이드 원문 제목: ' + esc(g.h1) + ' · 원문 출처: ' + esc(a.source) + '<br>' + esc(META.liveUrl || '') + '</p></div>';
      return true;
    }
    if (kind === 'portfolio') {
      if (!portfolio.length) { toast('담긴 활동이 없습니다 — 활동 도감에서 먼저 담아 주세요.', 'warn'); return false; }
      var t3c = { '적합': 0, '변형 필요': 0, '타 연령 중심': 0 };
      portfolio.forEach(function (it) { var a2 = ACT_MAP[it.no]; if (a2) t3c[a2.t3] = (t3c[a2.t3] || 0) + 1; });
      var items = portfolio.map(function (it, idx) {
        var a2 = ACT_MAP[it.no];
        var tags = '주 ' + a2.sub + ' ' + a2.subName + (a2.assist.length ? ' · 보조 ' + a2.assist.join(' · ') : '') + ' · ' + a2.exp + ' · ' + a2.type + ' · T3 ' + a2.t3 + ' · 권장 ' + a2.age;
        var memoLines = QLENS.map(function (q) {
          var v = (it.memo[q.id] || '').trim();
          return '<div class="pr-memo-line"><span class="pr-q">' + esc(q.id + ' ' + q.name) + '</span><span class="pr-memo-text' + (v ? '' : ' empty') + '">' + (v ? esc(v) : '—') + '</span></div>';
        }).join('');
        return '<section class="pr-item"><div class="pr-item-head"><span class="pr-slot">회기 ' + (idx + 1) + '</span><h3>' + esc(a2.nameKo) + '</h3><span class="pr-no">No.' + padNo(a2.no) + (a2.nameOrig ? ' · ' + esc(a2.nameOrig) : '') + '</span>' +
          '<span class="pr-done">' + (it.done ? '☑ 진행 완료' : '☐ 예정') + (it.date ? ' · ' + esc(it.date) : '') + '</span></div>' +
          '<p class="pr-tags">' + esc(tags) + '</p>' +
          '<p class="pr-sum">' + esc(a2.summary) + '</p>' + memoLines + '</section>';
      }).join('');
      var banner = RETEST ? '<div class="pr-banner"><b>⚠ 재검사 간격 주의 — 주 1회 16주 vs 주 2회 8주</b><br>· 주 1회: ' + esc(RETEST.won.label) + ' — ' + esc(RETEST.won.text) + '<br>· 주 2회: ' + esc(RETEST.twice.label) + ' — ' + esc(RETEST.twice.text) + '</div>' : '';
      area.innerHTML = '<div class="print-doc">' +
        '<header class="pr-head"><p class="pr-kicker">' + esc(META.dept + ' · psychomotor-webbook · 제4장') + '</p>' +
        '<h1 class="pr-title">T3(4~7세) 16회기 포트폴리오</h1>' +
        '<p class="pr-sub">담긴 회기 ' + portfolio.length + ' / 16 · 진행 완료 ' + portfolio.filter(function (p) { return p.done; }).length + '회기 · 출력일 ' + todayStr() + '</p>' +
        '<p class="pr-meta">T3 적합 ' + (t3c['적합'] || 0) + ' · 변형 필요 ' + (t3c['변형 필요'] || 0) + ' · 타 연령 중심 ' + (t3c['타 연령 중심'] || 0) + '</p></header>' +
        banner + items +
        '<p class="pr-foot">Q1~Q8 렌즈: ' + esc(QLENS.map(function (q) { return q.id + ' ' + q.name; }).join(' · ')) + '<br>' +
        '점수(SL 0~4)와 무관하게 매 회기 상시·독립적으로 기록합니다. · ' + esc(META.liveUrl || '') + '</p></div>';
      return true;
    }
    return false;
  }

  function printKind(kind) {
    if (!preparePrint(kind)) return;
    document.body.classList.add('printing-doc');
    window.print();
  }

  // ---------------------------------------------------------------- EVENTS
  function bindEvents() {
    // 탭 (클릭 + 키보드)
    var tablist = $('.tabs');
    tablist.addEventListener('click', function (e) {
      var btn = e.target.closest('.tab');
      if (btn) goTab(btn.dataset.tab);
    });
    tablist.addEventListener('keydown', function (e) {
      var keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
      if (keys.indexOf(e.key) < 0) return;
      var tabs = $$('.tab', tablist);
      var i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      var j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : tabs.length - 1;
      tabs[j].focus();
      goTab(tabs[j].dataset.tab);
    });
    window.addEventListener('hashchange', routeFromHash);

    // 고정 CTA 드로어
    var ctaMore = $('#ctaMore'), ctaDrawer = $('#ctaDrawer');
    function setDrawer(open) {
      ctaDrawer.hidden = !open;
      ctaMore.setAttribute('aria-expanded', open ? 'true' : 'false');
      ctaMore.textContent = open ? '모집 안내 ▴' : '모집 안내 ▾';
    }
    ctaMore.addEventListener('click', function () { setDrawer(ctaDrawer.hidden); });
    document.addEventListener('click', function (e) {
      if (!ctaDrawer.hidden && !e.target.closest('#ctaBar')) setDrawer(false);
      if (e.target.closest('#ctaClose')) setDrawer(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (ctaDrawer && !ctaDrawer.hidden) setDrawer(false);
      if (!$('#guideModal').hidden) closeGuide();
    });

    // ---------------- BLOG
    $('#chapterCards').addEventListener('click', function (e) {
      var c = e.target.closest('.cc-card');
      if (!c) return;
      openBlog(c.dataset.blog, { scrollTop: true });
    });
    $('#chapterPager').addEventListener('click', function (e) {
      var b = e.target.closest('[data-blog-nav]');
      if (b) openBlog(b.dataset.blogNav, { scrollTop: true });
    });
    $('#fontDown').addEventListener('click', function () { stepFont(-1); });
    $('#fontUp').addEventListener('click', function () { stepFont(1); });
    $('#btnCopyBlog').addEventListener('click', copyCurrentBlog);
    $('#btnPrintBlog').addEventListener('click', function () { printKind('blog'); });

    window.addEventListener('scroll', function () {
      if (tocRaf) return;
      tocRaf = requestAnimationFrame(function () { tocRaf = 0; updateTocCurrent(); });
    }, { passive: true });

    // ---------------- CATALOG
    var searchInput = $('#searchInput');
    var searchTimer = null;
    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        filters.q = searchInput.value;
        renderCatalog();
      }, 70);
    });
    searchInput.addEventListener('keydown', function (e) { if (e.key === 'Escape') { searchInput.value = ''; filters.q = ''; renderCatalog(); } });
    $('#searchClear').addEventListener('click', function () { searchInput.value = ''; filters.q = ''; renderCatalog(); searchInput.focus(); });

    $('#areaChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      filters.area = c.dataset.area;
      if (filters.mid !== 'ALL' && filters.area !== 'ALL') { var m = midCodeMap[filters.mid]; if (!m || m.area !== filters.area) filters.mid = 'ALL'; }
      if (filters.sub !== 'ALL' && filters.area !== 'ALL' && subByCode(filters.sub) && subByCode(filters.sub).area !== filters.area) filters.sub = 'ALL';
      renderCatalog();
    });
    $('#typeChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      filters.type = c.dataset.type; renderCatalog();
    });
    $('#expChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      filters.exp = c.dataset.exp; renderCatalog();
    });
    $('#t3Chips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      filters.t3 = c.dataset.t3; renderCatalog();
    });
    $('#supportChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      setKeyword(c.dataset.kw || '');
    });
    $('#midSelect').addEventListener('change', function () {
      filters.mid = this.value;
      if (filters.mid !== 'ALL') {
        var m = midCodeMap[filters.mid];
        if (m) {
          if (filters.area !== 'ALL' && m.area !== filters.area) filters.area = 'ALL';
          if (filters.sub !== 'ALL') { var s = subByCode(filters.sub); if (!s || s.mid !== filters.mid) filters.sub = 'ALL'; }
        }
      }
      renderCatalog();
    });
    $('#subSelect').addEventListener('change', function () {
      filters.sub = this.value;
      if (filters.sub !== 'ALL') {
        var s = subByCode(filters.sub);
        if (s) {
          if (filters.area !== 'ALL' && s.area !== filters.area) filters.area = 'ALL';
          if (filters.mid !== 'ALL' && s.mid !== filters.mid) filters.mid = 'ALL';
        }
      }
      renderCatalog();
    });
    $('#supportSelect').addEventListener('change', function () { filters.kw = this.value || ''; renderCatalog(); });
    $('#resetFilters').addEventListener('click', function () { resetFilters(); });
    $('#emptyReset').addEventListener('click', function () { resetFilters(); });
    $('#activeFilters').addEventListener('click', function (e) {
      var p = e.target.closest('[data-remove-filter]'); if (!p) return;
      var k = p.dataset.removeFilter;
      if (k === 'q') { filters.q = ''; searchInput.value = ''; }
      else if (k === 'area') filters.area = 'ALL';
      else if (k === 'mid') filters.mid = 'ALL';
      else if (k === 'sub') filters.sub = 'ALL';
      else if (k === 'exp') filters.exp = 'ALL';
      else if (k === 't3') filters.t3 = 'ALL';
      else if (k === 'kw') filters.kw = '';
      else if (k === 'type') filters.type = 'ALL';
      else if (k === 'src') filters.src = 'ALL';
      renderCatalog();
    });

    $('#catalogGrid').addEventListener('click', function (e) {
      var add = e.target.closest('[data-add]');
      if (add) { togglePortfolio(Number(add.dataset.add)); return; }
      var guide = e.target.closest('[data-guide]');
      if (guide) { openGuide(Number(guide.dataset.guide)); return; }
      var sup = e.target.closest('.sup-badge');
      if (sup) { setKeyword(sup.dataset.kw); return; }
    });

    // ---------------- GUIDE MODAL
    $('#guideModal').addEventListener('click', function (e) {
      if (e.target.closest('[data-guide-close]')) { closeGuide(); return; }
      if (e.target.closest('#guidePrev')) { var pv = $('#guidePrev'); if (pv && pv.dataset.gnav) openGuide(Number(pv.dataset.gnav)); return; }
      if (e.target.closest('#guideNext')) { var nx = $('#guideNext'); if (nx && nx.dataset.gnav) openGuide(Number(nx.dataset.gnav)); return; }
      if (e.target.closest('#guideAdd')) { if (guideCur != null) togglePortfolio(guideCur); return; }
      if (e.target.closest('#guidePrint')) { printKind('guide'); return; }
    });

    // ---------------- PORTFOLIO
    $('#pfList').addEventListener('click', function (e) {
      var mv = e.target.closest('[data-move]');
      if (mv) {
        var item = mv.closest('.pf-item');
        movePortfolio(Number(item.dataset.no), mv.dataset.move === 'up' ? -1 : 1);
        return;
      }
      var rm = e.target.closest('[data-remove]');
      if (rm) {
        var it = rm.closest('.pf-item');
        removePortfolio(Number(it.dataset.no));
        return;
      }
    });
    $('#pfList').addEventListener('input', onPfInput);
    $('#pfList').addEventListener('change', onPfInput);
    $('#pfList').addEventListener('toggle', function (e) {
      var d = e.target;
      if (d && d.matches && d.matches('details[data-memo]')) {
        var item = d.closest('.pf-item');
        if (item) openMemos[Number(item.dataset.no)] = d.open;
      }
    }, true);
    $('#pfClear').addEventListener('click', function () {
      if (!portfolio.length) return;
      if (!window.confirm('포트폴리오에 담긴 ' + portfolio.length + '개 회기와 관찰 메모를 모두 비울까요? 이 브라우저에서만 저장된 내용이며 되돌릴 수 없습니다.')) return;
      portfolio = [];
      openMemos = {};
      savePortfolio();
      updatePortfolioBadges();
      syncAddButtons();
      if (guideCur != null) refreshGuideAdd(ACT_MAP[guideCur]);
      renderPortfolio();
      toast('포트폴리오를 비웠습니다.');
    });
    $('#pfPrint').addEventListener('click', function () { printKind('portfolio'); });

    // ---------------- SOURCES
    $('#srcFilter').addEventListener('click', function (e) {
      var c = e.target.closest('.chip'); if (!c) return;
      srcFilter = c.dataset.srcfilter; renderSources();
    });
    $('#srcTableBody').addEventListener('click', function (e) {
      var b = e.target.closest('[data-srcview]');
      if (!b) return;
      viewSource(b.dataset.srcview);
    });

    // ---------------- PRINT (브라우저 인쇄 단축키 포함)
    window.addEventListener('beforeprint', function () {
      if (document.body.classList.contains('printing-doc')) return;
      if (!$('#guideModal').hidden && guideCur) preparePrint('guide');
      else if (activeTab === 'blog' && activeBlog) preparePrint('blog');
      else if (activeTab === 'portfolio') preparePrint('portfolio');
    });
    window.addEventListener('afterprint', function () {
      document.body.classList.remove('printing-doc');
      var pa = $('#printArea'); if (pa) pa.innerHTML = '';
    });
  }

  // ---------------------------------------------------------------- INIT
  function init() {
    prepareActivities();
    buildChrome();
    renderHome();
    buildCatalogControls();
    renderCatalog();
    renderChapterCards();
    renderSources();
    updatePortfolioBadges();
    renderPortfolio();
    bindEvents();

    if (window.matchMedia && window.matchMedia('(max-width: 980px)').matches) {
      var tb = $('#tocBox'); if (tb) tb.open = false;
    }

    var h = location.hash.replace(/^#/, '');
    var gm = h.match(/^catalog\/g(\d+)$/);
    var initial = gm ? 'catalog' : (TABS.indexOf(h) >= 0 ? h : 'home');
    activeTab = '__start__';
    setTab(initial, { keepScroll: true });
    if (gm) openGuide(parseInt(gm[1], 10), { fromHash: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
