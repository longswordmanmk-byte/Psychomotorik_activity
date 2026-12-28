/* ==========================================================================
   psychomotor-webbook · 앱 로직 (바닐라 JS · 외부 전송 없음 · localStorage만 사용)
   탭1 홈 / 탭2 블로그 원고 / 탭3 활동 도감 / 탭4 16회기 포트폴리오 / 탭5 출처 문헌
   ========================================================================== */
(function () {
  'use strict';

  var ACTS = window.PM_ACTIVITIES || [];
  var META = window.PM_ACTIVITIES_META || {};
  var BOOK = window.PM_BOOK || {};
  var BLOGS = window.PM_BLOGS || [];
  var TAX = BOOK.taxonomy || { areas: [], subitems: [], expStats: [], t3Stats: {}, originStats: {}, statusStats: {} };
  var CTA = BOOK.cta || {};
  var SUPPORT_KW = BOOK.supportKeywords || { quick: [], all: [], pinned: [] };
  var QLENS = BOOK.qLenses || [];
  var SOURCES = BOOK.sources || [];
  var RETEST = BOOK.retest || null;

  var TABS = ['home', 'blog', 'catalog', 'portfolio', 'sources'];
  var MAX_PF = 16;
  var LS_PF = 'pmwk.v1.portfolio';
  var LS_SET = 'pmwk.v1.settings';
  var FONT_PX = [14, 15, 16, 17, 18, 19, 20, 21, 22];
  var FONT_DEFAULT = 3; // 17px
  var GUIDE_BLOG = { 1: 'robot', 2: 'camera' };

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
    var raw = readJSON(LS_PF, []);
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    raw.forEach(function (it) {
      if (!it || typeof it !== 'object') return;
      var no = Number(it.no);
      if (!ACT_MAP[no] || seen[no]) return;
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

  var filters = { q: '', area: 'ALL', sub: 'ALL', exp: 'ALL', t3: 'ALL', kw: '', src: 'ALL' };

  // ---------------------------------------------------------------- toast
  var toastTimer = null;
  function toast(msg, kind) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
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
    if (changed && !(opts && opts.keepScroll)) window.scrollTo(0, 0);
    if (tab === 'blog') ensureBlogOpened();
    if (tab === 'portfolio') renderPortfolio();
    if (tab === 'catalog' && !catalogReady) { catalogReady = true; }
  }
  function goTab(tab) {
    if (('#' + tab) === location.hash) setTab(tab);
    else location.hash = tab;
  }

  // ---------------------------------------------------------------- HOME
  function renderHome() {
    var c = META.counts || {};
    var kpis = [
      { num: c.activities, unit: '선', label: '활동 도감 수록', note: 'v1.0 보존 ' + (c.origins ? c.origins['v1.0'] : 100) + ' · v2.0 신규 ' + (c.origins ? c.origins['v2.0'] : 56) + ' · v2.1 신규 ' + (c.origins ? c.origins['v2.1'] : 100) },
      { num: c.subitemsOk, unit: '/ ' + c.subitems + '개', label: '하위항목 전원 T3 적합 16개 이상', note: 'D1~D6 6개 영역 · 26개 하위항목 전원 16개 이상 확보' },
      { num: c.blogs, unit: '편', label: '완성 블로그 원고', note: '5단계 활동안 2편(기준 40분·유연 운영) · 2027-1 입학·장학 안내 2편' },
      { num: c.sources, unit: '종', label: '실제 확인 문헌 출처', note: '원문 확인 활동 ' + fmt(c.sourceSeen) + '개 · 수록 ' + c.activities + '선 · T3 적합 ' + c.t3적합 }
    ];
    $('#kpiGrid').innerHTML = kpis.map(function (k) {
      return '<div class="kpi-card"><div class="kpi-num"><b>' + esc(k.num) + '</b><span>' + esc(k.unit) + '</span></div>' +
        '<p class="kpi-label">' + esc(k.label) + '</p><p class="kpi-note">' + esc(k.note) + '</p></div>';
    }).join('');

    // T3 분포 스트립
    var t3s = TAX.t3Stats || {};
    var total = c.activities || 256;
    var order = [['적합', 'ok'], ['변형 필요', 'var'], ['타 연령 중심', 'na']];
    var segs = order.map(function (o) {
      var n = t3s[o[0]] || 0;
      var pct = Math.round(n / total * 100);
      var label = n / total >= 0.08 ? (o[0] + ' ' + n + ' (' + pct + '%)') : '';
      return '<div class="t3-seg seg-' + o[1] + '" style="flex:' + n + ' 1 0" title="' + esc(o[0] + ' ' + n + '개') + '">' + esc(label) + '</div>';
    }).join('');
    var legend = order.map(function (o) {
      return '<span><i class="seg-' + o[1] + '" style="background:' + ({ ok: '#2f7d5a', var: '#c98a12', na: '#8394a8' })[o[1]] + '"></i>' + esc(o[0]) + ' <b>' + fmt(t3s[o[0]] || 0) + '</b>개</span>';
    }).join('') + '<span>합계 <b>' + fmt(total) + '</b>개</span>';
    $('#t3Bar').innerHTML = '<div class="t3-bar" role="img" aria-label="T3(4~7세) 적합도 분포: ' + esc(order.map(function (o) { return o[0] + ' ' + (t3s[o[0]] || 0); }).join(', ')) + '">' + segs + '</div><div class="t3-legend">' + legend + '</div>';

    // 흐름 ①~⑤
    $('#flowIntro').innerHTML = MD.inline(BOOK.flowIntro || '');
    $('#flowList').innerHTML = (BOOK.flow || []).map(function (f, i) {
      return '<li class="flow-item"><h3>' + MD.inline(f.title) + '</h3><p>' + MD.inline(f.text) + '</p></li>';
    }).join('');

    // D1~D6 26개 하위항목 표
    var subBy = {};
    TAX.subitems.forEach(function (s) { subBy[s.code] = s; });
    var maxT3 = Math.max.apply(null, TAX.subitems.map(function (s) { return s.t3Total; }).concat([1]));
    var rows = '';
    TAX.areas.forEach(function (area) {
      rows += '<tr class="grp"><td colspan="7">' + esc(area.code + ' ' + area.name) + '<span>주 매핑 ' + area.count + '개 · 하위항목 ' + area.subs.length + '개</span></td></tr>';
      area.subs.forEach(function (code) {
        var s = subBy[code];
        if (!s) return;
        var pct = Math.max(6, Math.round(s.t3Total / maxT3 * 100));
        rows += '<tr>' +
          '<td><span class="sub-code">' + esc(s.code) + '</span></td>' +
          '<td><span class="sub-name">' + esc(s.name) + '</span>' + (s.group ? '<span class="sub-group">' + esc(s.group) + '</span>' : '') + '</td>' +
          '<td class="al-right sub-num">' + s.primary + '</td>' +
          '<td class="al-right sub-num">' + s.assist + '</td>' +
          '<td class="al-right sub-num">' + s.t3Primary + '</td>' +
          '<td class="al-right"><span class="sub-bar"><i style="width:' + pct + '%"></i></span><span class="sub-num">' + s.t3Total + '</span></td>' +
          '<td>' + (s.ok16 ? '<span class="sub-ok">✓ 16+</span>' : '<span class="badge t3-var">부족</span>') + '</td>' +
          '</tr>';
      });
    });
    $('#subTableBody').innerHTML = rows;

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
      fm.innerHTML = '데이터 기준: 마스터 ' + esc(META.dataVersion || 'v2.1') + ' · 빌드: ' + esc(META.builtAt || '') +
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

  // ---------------------------------------------------------------- BLOG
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
    // 2026-12-28 지시: 단계별 소요 시간 배지는 빼고 단계명만 표시 (전체 참고 '기준 40분 (유연 운영)'만)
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

    // 본문 = [본문 복사 시작] ~ [본문 복사 끝] 구간만
    var articleEl = $('#blogArticle');
    articleEl.innerHTML = MD.render(b.body);

    // 제목에 id + STEP 강조 클래스
    var heads = $$('h1, h2, h3, h4', articleEl);
    heads.forEach(function (h, i) {
      h.id = 'sec-' + i;
      if (h.tagName === 'H3') {
        var m = h.textContent.trim().match(/^STEP\s*(\d)/);
        if (m) h.classList.add('step-h', 'step-' + m[1]);
      }
    });

    // 목차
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

    // 타임라인 · 개정 노트 · 발행 참고
    buildTimeline(b);
    var rev = $('#revisionNote');
    if (b.pre && b.pre.trim()) {
      rev.hidden = false;
      rev.open = false;
      $('#revisionBody').innerHTML = MD.render(b.pre);
    } else { rev.hidden = true; rev.open = false; $('#revisionBody').innerHTML = ''; }

    var tail = $('#tailNote');
    if (b.tail && b.tail.trim()) {
      tail.hidden = false;
      tail.open = false;
      $('#tailBody').innerHTML = MD.render(b.tail);
    } else { tail.hidden = true; tail.open = false; $('#tailBody').innerHTML = ''; }

    // 이전/다음 원고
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
      var hay = [a.no, padNo(a.no), a.nameKo, a.nameOrig, a.summary, a.supports, a.supportTags.join(' '), a.age, a.source,
        a.srcKey, a.sub, a.subName, a.assist.join(' '), a.assistNames.join(' '), a.exp, a.t3, a.use16, a.t3why,
        a.area, a.blogTitle, a.status, a.origin].join(' \n ');
      // 별칭: 핵심 지원요소가 '신체 조절'인 활동은 검색어 '근긴장'으로도 찾히게 (2026-12-28 표기 규칙)
      if (a.supports.indexOf('신체 조절') >= 0) hay += ' 근긴장 근긴장조절 근긴장 조절';
      a._hay = lower(hay);
      a._flat = normFlat(hay);
    });
  }

  function chipHTML(label, count, active, dataAttr) {
    return '<button type="button" class="chip' + (active ? ' is-active' : '') + '" aria-pressed="' + (active ? 'true' : 'false') + '" ' + dataAttr + '>' + esc(label) + (count != null ? ' <b>' + count + '</b>' : '') + '</button>';
  }

  function buildCatalogControls() {
    var total = ACTS.length;
    // D 영역 칩
    var areaChips = chipHTML('전체', total, true, 'data-area="ALL" title="모든 D 영역"');
    TAX.areas.forEach(function (a) {
      areaChips += '<button type="button" class="chip" aria-pressed="false" data-area="' + esc(a.code) + '" title="' + esc(a.code + ' ' + a.name) + '"><span class="chip-full">' + esc(a.code + ' ' + a.name) + '</span><span class="chip-short">' + esc(a.code) + '</span> <b>' + a.count + '</b></button>';
    });
    $('#areaChips').innerHTML = areaChips;

    // 하위항목 select
    var opts = '<option value="ALL">전체 하위항목 (26개)</option>';
    TAX.areas.forEach(function (area) {
      opts += '<optgroup label="' + esc(area.code + ' ' + area.name) + '">';
      area.subs.forEach(function (code) {
        var s = subByCode(code);
        if (!s) return;
        opts += '<option value="' + esc(code) + '">' + esc(code + ' · ' + s.name + ' (주 ' + s.primary + ' · T3 ' + s.t3Total + '+)') + '</option>';
      });
      opts += '</optgroup>';
    });
    $('#subSelect').innerHTML = opts;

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

    // 핵심 지원요소 키워드 칩 (실제 256행 핵심 지원요소 열에서 추출)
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

  var subCodeMap = {};
  TAX.subitems.forEach(function (s) { subCodeMap[s.code] = s; });
  function subByCode(code) { return subCodeMap[code]; }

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
      if (filters.sub !== 'ALL' && a.sub !== filters.sub && a.assist.indexOf(filters.sub) < 0) return false;
      if (filters.exp !== 'ALL' && a.exp !== filters.exp) return false;
      if (filters.t3 !== 'ALL' && a.t3 !== filters.t3) return false;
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
    var assistChips = a.assist.map(function (c) {
      var idx = a.assist.indexOf(c);
      return '<span class="code-chip assist" title="' + esc(a.assistNames[idx] || '') + '">' + esc(c) + '</span>';
    }).join(' ');
    var guideId = a.guideNo ? GUIDE_BLOG[a.guideNo] : (a.no === 1 ? 'robot' : a.no === 2 ? 'camera' : null);
    var guideBtn = (a.status === '완료' && guideId) ? '<button type="button" class="act-guide" data-guide="' + guideId + '">가이드 읽기 →</button>' : '';
    var addLabel = added ? '✓ 담김 — 빼기' : '+ 16회기 담기';
    var addDisabled = (!added && full) ? ' disabled title="16회기가 가득 찼습니다"' : '';
    var assistDetail = a.assist.map(function (c) { var i = a.assist.indexOf(c); return c + ' · ' + (a.assistNames[i] || ''); }).join(' / ');
    var subObj = subByCode(a.sub);
    var subDetail = a.sub + ' · ' + a.subName + (subObj && subObj.group ? ' (' + subObj.group + ')' : '');
    return '<article class="act-card" data-no="' + a.no + '">' +
      '<div class="act-top"><span class="act-no">No.' + padNo(a.no) + '</span>' +
      '<span class="badge badge-area" title="주 영역">' + esc(a.area) + '</span>' +
      '<span class="badge badge-exp" title="3대 경험영역(참고)">' + esc(a.exp) + '</span>' +
      '<span class="badge ' + t3cls + '" title="T3(4~7세) 적합도">T3 ' + esc(a.t3) + '</span>' +
      (a.status === '완료' ? '<span class="badge badge-done" title="이 웹 북에 완성 가이드가 있습니다">가이드 발행</span>' : '') +
      '</div>' +
      '<h3 class="act-title">' + esc(a.nameKo) + (a.nameOrig ? '<span class="act-orig">' + esc(a.nameOrig) + '</span>' : '') + '</h3>' +
      '<p class="act-summary">' + esc(a.summary) + '</p>' +
      '<div class="act-supports"><span class="sup-label">핵심 지원요소</span>' + sup + '</div>' +
      '<dl class="act-facts">' +
      '<div><dt>주 하위항목</dt><dd><span class="code-chip">' + esc(a.sub) + '</span> ' + esc(a.subName) + '</dd></div>' +
      '<div><dt>보조</dt><dd>' + assistChips + '</dd></div>' +
      '<div><dt>권장 연령·인원</dt><dd>' + esc(a.age) + '</dd></div>' +
      '<div><dt>출처</dt><dd>' + esc(a.source) + '</dd></div>' +
      '</dl>' +
      '<details class="act-more"><summary>근거 · 원문 · 매핑 자세히 보기</summary><dl>' +
      '<div><dt>주 하위항목</dt><dd>' + esc(subDetail) + '</dd></div>' +
      '<div><dt>보조 하위항목</dt><dd>' + esc(assistDetail) + '</dd></div>' +
      '<div><dt>T3 적합도</dt><dd>' + esc(a.t3) + ' — ' + esc(a.t3why) + '</dd></div>' +
      '<div><dt>16회기 활용</dt><dd>' + esc(a.use16) + ' · 수록 구분: ' + esc(a.origin === 'v1.0' ? 'v1.0 보존' : a.origin === 'v2.0' ? 'v2.0 신규' : 'v2.1 신규') + '</dd></div>' +
      '<div><dt>원문 URL</dt><dd><a href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">' + esc(a.url) + '</a></dd></div>' +
      (a.blogTitle ? '<div><dt>발행 제목(추천)</dt><dd>' + esc(a.blogTitle) + '</dd></div>' : '') +
      '</dl></details>' +
      '<div class="act-actions"><button type="button" class="btn-add' + (added ? ' is-added' : '') + '" data-add="' + a.no + '"' + addDisabled + '>' + addLabel + '</button>' + guideBtn +
      '<a class="act-link" href="' + esc(a.url) + '" target="_blank" rel="noopener noreferrer">원문 PDF ↗</a></div>' +
      '</article>';
  }

  function syncChipStates() {
    $$('#areaChips .chip').forEach(function (c) { var on = c.dataset.area === filters.area; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#expChips .chip').forEach(function (c) { var on = c.dataset.exp === filters.exp; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#t3Chips .chip').forEach(function (c) { var on = c.dataset.t3 === filters.t3; c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $$('#supportChips .chip').forEach(function (c) { var on = (c.dataset.kw || '') === (filters.kw || ''); c.classList.toggle('is-active', on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    var subSel = $('#subSelect'); if (subSel) subSel.value = filters.sub;
    var kwSel = $('#supportSelect'); if (kwSel) kwSel.value = filters.kw || '';
    var sc = $('#searchClear'); if (sc) sc.hidden = !filters.q;
  }

  function renderActiveFilters() {
    var pills = [];
    function pill(label, key) { pills.push('<button type="button" class="af-pill" data-remove-filter="' + key + '" title="이 필터 빼기">' + esc(label) + ' <i>✕</i></button>'); }
    if (filters.q) pill('검색: “' + filters.q + '”', 'q');
    if (filters.area !== 'ALL') pill('영역: ' + filters.area, 'area');
    if (filters.sub !== 'ALL') { var s = subByCode(filters.sub); pill('하위항목: ' + filters.sub + (s ? ' ' + s.name : ''), 'sub'); }
    if (filters.exp !== 'ALL') pill('경험영역: ' + filters.exp, 'exp');
    if (filters.t3 !== 'ALL') pill('T3 적합도: ' + filters.t3, 't3');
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
    $('#catalogEmpty').hidden = list.length > 0;
    var activeN = 0;
    ['q', 'area', 'sub', 'exp', 't3', 'kw', 'src'].forEach(function (k) { if (filters[k] && filters[k] !== 'ALL') activeN++; });
    $('#resultCount').innerHTML = activeN > 0
      ? '256선 중 <b>' + list.length + '</b>선 표시'
      : '전체 <b>' + list.length + '</b>선 표시';
    syncChipStates();
    renderActiveFilters();
    $('#tabCountCatalog').textContent = list.length === 256 ? '256' : (list.length + '/256');
  }

  function resetFilters(skipSrc) {
    filters.q = ''; filters.area = 'ALL'; filters.sub = 'ALL'; filters.exp = 'ALL'; filters.t3 = 'ALL'; filters.kw = '';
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
      var no = Number(btn.dataset.add);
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
      // 요약
      var t3c = { '적합': 0, '변형 필요': 0, '타 연령 중심': 0 };
      var expc = {}, subHits = {};
      portfolio.forEach(function (it) {
        var a = ACT_MAP[it.no];
        if (!a) return;
        t3c[a.t3] = (t3c[a.t3] || 0) + 1;
        expc[a.exp] = (expc[a.exp] || 0) + 1;
        [a.sub].concat(a.assist).forEach(function (c) { subHits[c] = (subHits[c] || 0) + 1; });
      });
      var covered = Object.keys(subHits).length;
      var covChips = TAX.subitems.map(function (s) {
        var n = subHits[s.code] || 0;
        return '<span class="cov-chip' + (n ? '' : ' off') + '" title="' + esc(s.code + ' ' + s.name + ' · ' + n + '회기') + '">' + esc(s.code) + (n > 1 ? ' ×' + n : '') + '</span>';
      }).join('');
      var expStr = (TAX.expOrder || ['신체경험', '물질경험', '사회경험']).map(function (e) { return e + ' ' + (expc[e] || 0); }).join(' · ');
      var warn = (t3c['변형 필요'] || t3c['타 연령 중심'])
        ? '<p class="pf-warn" style="grid-column:1/-1">T3 ‘변형 필요’ ' + (t3c['변형 필요'] || 0) + '개 · ‘타 연령 중심’ ' + (t3c['타 연령 중심'] || 0) + '개가 포함되어 있습니다 — 난이도·규칙을 조정하거나 다른 활동으로 바꿔 보세요.</p>'
        : '';
      $('#pfSummary').innerHTML =
        '<div class="pf-stat"><b>' + portfolio.length + ' / ' + MAX_PF + '</b><span>담긴 회기</span></div>' +
        '<div class="pf-stat"><b>' + portfolio.filter(function (p) { return p.done; }).length + '</b><span>진행 완료</span></div>' +
        '<div class="pf-stat"><b>' + (t3c['적합'] || 0) + ' · ' + (t3c['변형 필요'] || 0) + ' · ' + (t3c['타 연령 중심'] || 0) + '</b><span>T3 적합 · 변형 필요 · 타 연령 중심</span></div>' +
        '<div class="pf-stat"><b>' + covered + ' / ' + TAX.subitems.length + '</b><span>하위항목 커버 (주+보조)</span></div>' +
        '<div class="pf-stat" style="grid-column:1/-1"><span>경험영역: ' + esc(expStr) + '</span></div>' +
        warn +
        '<div class="pf-cov"><p class="pf-cov-head">담긴 활동이 닿는 하위항목 — <b>' + covered + ' / ' + TAX.subitems.length + '</b>개 (숫자는 걸린 회기 수)</p><div class="cov-chips">' + covChips + '</div></div>';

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

  // ---------------------------------------------------------------- SOURCES
  var srcFilter = 'ALL';
  function renderSources() {
    var totalSeen = 0, totalUsed = 0, totalT3 = 0;
    SOURCES.forEach(function (s) { totalSeen += s.seen; totalUsed += s.usedTotal; totalT3 += s.t3; });
    var kCnt = SOURCES.filter(function (s) { return s.country === '한국 누리과정'; }).length;
    var gCnt = SOURCES.length - kCnt;
    $('#srcSummary').innerHTML =
      '<span class="src-pill">문헌 <b>' + SOURCES.length + '</b>종</span>' +
      '<span class="src-pill">원문 확인 활동 <b>' + fmt(totalSeen) + '</b></span>' +
      '<span class="src-pill">수록 <b>' + fmt(totalUsed) + '</b></span>' +
      '<span class="src-pill">T3 적합 <b>' + fmt(totalT3) + '</b></span>' +
      '<span class="src-pill">한국 누리과정 <b>' + kCnt + '</b> · 독일·스위스 <b>' + gCnt + '</b></span>';
    $('#srcFilter').innerHTML =
      chipHTML('전체', SOURCES.length, srcFilter === 'ALL', 'data-srcfilter="ALL"') +
      chipHTML('한국 누리과정', kCnt, srcFilter === '한국 누리과정', 'data-srcfilter="한국 누리과정"') +
      chipHTML('독일·스위스 자료', gCnt, srcFilter === '독일·스위스 자료', 'data-srcfilter="독일·스위스 자료"');
    var list = SOURCES.filter(function (s) { return srcFilter === 'ALL' || s.country === srcFilter; });
    $('#srcTableBody').innerHTML = list.map(function (s) {
      return '<tr>' +
        '<td data-label="키"><div class="src-key-wrap"><span class="code-chip">' + esc(s.key) + '</span>' +
        '<button type="button" class="src-view" data-srcview="' + esc(s.key) + '" title="이 출처의 활동만 활동 도감에서 보기">활동 ' + s.usedTotal + '개 보기 →</button></div></td>' +
        '<td data-label="서지"><span class="src-short">' + esc(s.short) + '</span><span class="src-cite">' + esc(s.cite) + '</span>' +
        '<span class="src-kind">' + esc(s.kind) + ' · ' + esc(s.country) + ' · ' + esc(s.batch) + '</span>' + (s.note ? '<span class="src-note">' + esc(s.note) + '</span>' : '') + '</td>' +
        '<td data-label="확인 활동" class="al-right src-count">' + fmt(s.seen) + '</td>' +
        '<td data-label="수록" class="al-right src-count">' + fmt(s.usedTotal) + '</td>' +
        '<td data-label="T3 적합" class="al-right src-count">' + fmt(s.t3) + '</td>' +
        '<td data-label="원문 URL" class="src-url"><a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(s.url) + '">' + esc(shortUrl(s.url)) + '</a></td>' +
        '</tr>';
    }).join('');
    var fs = 0, fu = 0, ft = 0;
    list.forEach(function (s) { fs += s.seen; fu += s.usedTotal; ft += s.t3; });
    $('#srcTableFoot').innerHTML = '<tr><td colspan="2">합계 · ' + list.length + '종</td><td class="al-right">' + fmt(fs) + '</td><td class="al-right">' + fmt(fu) + '</td><td class="al-right">' + fmt(ft) + '</td><td></td></tr>';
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
    if (kind === 'portfolio') {
      if (!portfolio.length) { toast('담긴 활동이 없습니다 — 활동 도감에서 먼저 담아 주세요.', 'warn'); return false; }
      var t3c = { '적합': 0, '변형 필요': 0, '타 연령 중심': 0 };
      portfolio.forEach(function (it) { var a = ACT_MAP[it.no]; if (a) t3c[a.t3] = (t3c[a.t3] || 0) + 1; });
      var items = portfolio.map(function (it, idx) {
        var a = ACT_MAP[it.no];
        var tags = '주 ' + a.sub + ' ' + a.subName + (a.assist.length ? ' · 보조 ' + a.assist.join(' · ') : '') + ' · ' + a.exp + ' · T3 ' + a.t3 + ' · 권장 ' + a.age;
        var memoLines = QLENS.map(function (q) {
          var v = (it.memo[q.id] || '').trim();
          return '<div class="pr-memo-line"><span class="pr-q">' + esc(q.id + ' ' + q.name) + '</span><span class="pr-memo-text' + (v ? '' : ' empty') + '">' + (v ? esc(v) : '—') + '</span></div>';
        }).join('');
        return '<section class="pr-item"><div class="pr-item-head"><span class="pr-slot">회기 ' + (idx + 1) + '</span><h3>' + esc(a.nameKo) + '</h3><span class="pr-no">No.' + padNo(a.no) + (a.nameOrig ? ' · ' + esc(a.nameOrig) : '') + '</span>' +
          '<span class="pr-done">' + (it.done ? '☑ 진행 완료' : '☐ 예정') + (it.date ? ' · ' + esc(it.date) : '') + '</span></div>' +
          '<p class="pr-tags">' + esc(tags) + '</p>' +
          '<p class="pr-sum">' + esc(a.summary) + '</p>' + memoLines + '</section>';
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
    window.addEventListener('hashchange', function () {
      var t = location.hash.replace('#', '');
      if (TABS.indexOf(t) >= 0) setTab(t);
    });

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
      if (e.key === 'Escape' && ctaDrawer && !ctaDrawer.hidden) setDrawer(false);
    });

    // ---------------- BLOG
    $('#chapterCards').addEventListener('click', function (e) {
      var c = e.target.closest('.cc-card');
      if (!c) return;
      openBlog(c.dataset.blog, { scrollTop: true });
    });
    $('#blogToc').addEventListener('click', function (e) { /* 개별 리스너 */ });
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
      if (filters.sub !== 'ALL' && filters.area !== 'ALL' && subByCode(filters.sub) && subByCode(filters.sub).area !== filters.area) filters.sub = 'ALL';
      renderCatalog();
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
    $('#subSelect').addEventListener('change', function () {
      filters.sub = this.value;
      if (filters.sub !== 'ALL') {
        var s = subByCode(filters.sub);
        if (s && filters.area !== 'ALL' && s.area !== filters.area) filters.area = 'ALL';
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
      else if (k === 'sub') filters.sub = 'ALL';
      else if (k === 'exp') filters.exp = 'ALL';
      else if (k === 't3') filters.t3 = 'ALL';
      else if (k === 'kw') filters.kw = '';
      else if (k === 'src') filters.src = 'ALL';
      renderCatalog();
    });

    $('#catalogGrid').addEventListener('click', function (e) {
      var add = e.target.closest('[data-add]');
      if (add) { togglePortfolio(Number(add.dataset.add)); return; }
      var guide = e.target.closest('[data-guide]');
      if (guide) { pendingBlogId = guide.dataset.guide; goTab('blog'); return; }
      var sup = e.target.closest('.sup-badge');
      if (sup) { setKeyword(sup.dataset.kw); return; }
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
      filters.q = ''; filters.area = 'ALL'; filters.sub = 'ALL'; filters.exp = 'ALL'; filters.t3 = 'ALL'; filters.kw = '';
      filters.src = b.dataset.srcview;
      var si = $('#searchInput'); if (si) si.value = '';
      goTab('catalog');
      renderCatalog();
    });

    // ---------------- PRINT (브라우저 인쇄 단축키 포함)
    window.addEventListener('beforeprint', function () {
      if (document.body.classList.contains('printing-doc')) return;
      if (activeTab === 'blog' && activeBlog) preparePrint('blog');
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

    // 모바일에서는 목차를 접어서 시작
    if (window.matchMedia && window.matchMedia('(max-width: 980px)').matches) {
      var tb = $('#tocBox'); if (tb) tb.open = false;
    }

    var initial = location.hash.replace('#', '');
    activeTab = '__start__';
    setTab(TABS.indexOf(initial) >= 0 ? initial : 'home', { keepScroll: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
