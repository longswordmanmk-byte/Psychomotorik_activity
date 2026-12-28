/* psychomotor-webbook · 경량 Markdown 렌더러 (외부 라이브러리 없음)
   지원: 제목(#~######) · 문단/줄바꿈 · 굵게(**) · 기울임(*) · 인라인 코드(`) · 표 · 인용(>) ·
         순서/비순서 목록(중첩·잇는 줄) · 구분선(---) · 코드 펜스 · 링크([]()·자동·맨 URL)
   - 원문의 HTML은 전부 이스케이프한 뒤 다시 조립합니다(원문 안의 태그/스크립트 실행 불가). */
(function (global) {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return ESC[c]; });
  }
  function unesc(s) {
    return String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  }

  function placeholder(store, tag, html) {
    store.push(html);
    return '\u0000' + tag + (store.length - 1) + '\u0000';
  }

  /* ---------- inline ---------- */
  function renderInline(text) {
    if (text == null) return '';
    var held = [];
    var t = esc(String(text));

    // 1) 인라인 코드 보호
    t = t.replace(/`([^`]+)`/g, function (m, c) {
      return placeholder(held, 'I', '<code>' + c + '</code>');
    });

    // 2) 맨 URL → 링크
    t = t.replace(/(^|[\s(])(https?:\/\/[^\s<>"'\u0000]+)/g, function (m, pre, url) {
      var trail = '';
      var mm;
      while ((mm = url.match(/[.,;:!?)\]]$/))) {
        trail = mm[0] + trail;
        url = url.slice(0, -1);
      }
      return pre + placeholder(held, 'I', '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>') + trail;
    });

    // 3) [라벨](URL)
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
      return placeholder(held, 'I', '<a href="' + esc(unesc(url)) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>');
    });

    // 4) <https://...> 자동 링크 (이스케이프된 형태)
    t = t.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, function (m, url) {
      return placeholder(held, 'I', '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>');
    });

    // 5) 굵게 → 기울임
    t = t.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?!\*)/g, '$1<em>$2</em>');

    // 6) 보호해 둔 조각 복원
    t = t.replace(/\u0000I(\d+)\u0000/g, function (m, i) { return held[+i]; });
    return t;
  }

  /* ---------- block helpers ---------- */
  function isHr(s) { return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(s); }
  function isTableLine(s) { return /^\s*\|/.test(s); }
  function isTableSep(s) { return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s) && s.indexOf('|') !== -1; }
  function headingMatch(s) { return s.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/); }
  function listMatch(s) { return s.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/); }
  function isQuote(s) { return /^\s{0,3}>/.test(s); }
  function isFence(s) { return /^\s*```/.test(s); }

  function splitRow(s) {
    var t = s.trim();
    if (t.charAt(0) === '|') t = t.slice(1);
    if (t.charAt(t.length - 1) === '|') t = t.slice(0, -1);
    return t.split('|').map(function (c) { return c.trim(); });
  }

  function parseTable(lines, i) {
    var head = splitRow(lines[i]);
    var sep = splitRow(lines[i + 1]);
    var align = sep.map(function (c) {
      var l = c.charAt(0) === ':', r = c.charAt(c.length - 1) === ':';
      return (l && r) ? 'center' : r ? 'right' : l ? 'left' : '';
    });
    var rows = [], j = i + 2;
    while (j < lines.length && isTableLine(lines[j]) && lines[j].trim().indexOf('|') !== -1) {
      if (isTableSep(lines[j])) { j++; continue; }
      rows.push(splitRow(lines[j]));
      j++;
    }
    var html = '<div class="tbl"><table><thead><tr>';
    head.forEach(function (c, k) {
      html += '<th' + (align[k] ? ' class="al-' + align[k] + '"' : '') + '>' + renderInline(c) + '</th>';
    });
    html += '</tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr>';
      for (var k = 0; k < head.length; k++) {
        var cell = (r[k] == null) ? '' : r[k];
        html += '<td' + (align[k] ? ' class="al-' + align[k] + '"' : '') + '>' + renderInline(cell) + '</td>';
      }
      html += '</tr>';
    });
    html += '</tbody></table></div>';
    return { html: html, next: j };
  }

  function parseList(lines, i) {
    var first = listMatch(lines[i]);
    var baseIndent = first[1].length;
    var ordered = /^\d/.test(first[2]);
    var start = ordered ? parseInt(first[2], 10) : 1;
    var items = [];
    var n = lines.length;
    while (i < n) {
      var line = lines[i];
      if (!line.trim()) break;
      var mm = listMatch(line);
      if (mm && mm[1].length === baseIndent) {
        items.push({ text: mm[3], extra: [] });
        i++;
        continue;
      }
      if (mm && mm[1].length > baseIndent) {
        if (!items.length) break;
        var sub = parseList(lines, i);
        items[items.length - 1].extra.push(sub.html);
        i = sub.next;
        continue;
      }
      // 목록 항목에 딸린 잇는 줄 (들여쓴 보통 문장)
      if (items.length && /^\s+\S/.test(line) && !/^\s*(>|\||#)/.test(line) && !isHr(line) && !isFence(line)) {
        items[items.length - 1].extra.push('<span class="li-cont">' + renderInline(line.trim()) + '</span>');
        i++;
        continue;
      }
      break;
    }
    var html = '<' + (ordered ? 'ol' : 'ul') + (ordered && start !== 1 ? ' start="' + start + '"' : '') + '>';
    items.forEach(function (it) {
      html += '<li>' + renderInline(it.text) + (it.extra.length ? it.extra.join('') : '') + '</li>';
    });
    html += '</' + (ordered ? 'ol' : 'ul') + '>';
    return { html: html, next: i };
  }

  function parseBlocks(lines) {
    var out = [], i = 0, n = lines.length;
    while (i < n) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (isFence(line)) {
        var code = [], j = i + 1;
        while (j < n && !isFence(lines[j])) { code.push(lines[j]); j++; }
        out.push('<pre><code>' + esc(code.join('\n')) + '</code></pre>');
        i = j + 1;
        continue;
      }

      var hm = headingMatch(line);
      if (hm) {
        var lv = hm[1].length;
        out.push('<h' + lv + '>' + renderInline(hm[2]) + '</h' + lv + '>');
        i++;
        continue;
      }

      if (isHr(line)) { out.push('<hr>'); i++; continue; }

      if (isTableLine(line) && i + 1 < n && isTableSep(lines[i + 1])) {
        var tb = parseTable(lines, i);
        out.push(tb.html);
        i = tb.next;
        continue;
      }

      if (isQuote(line)) {
        var q = [], k = i;
        while (k < n && isQuote(lines[k])) {
          q.push(lines[k].replace(/^\s{0,3}>\s?/, ''));
          k++;
        }
        out.push('<blockquote class="md-quote">' + parseBlocks(q) + '</blockquote>');
        i = k;
        continue;
      }

      if (listMatch(line)) {
        var ls = parseList(lines, i);
        out.push(ls.html);
        i = ls.next;
        continue;
      }

      // 문단 (줄바꿈은 <br>)
      var para = [line.trim()];
      i++;
      while (i < n) {
        var l2 = lines[i];
        if (!l2.trim()) break;
        if (headingMatch(l2) || isHr(l2) || isQuote(l2) || listMatch(l2) || isFence(l2)) break;
        if (isTableLine(l2) && i + 1 < n && isTableSep(lines[i + 1])) break;
        para.push(l2.trim());
        i++;
      }
      out.push('<p>' + para.map(renderInline).join('<br>') + '</p>');
    }
    return out.join('\n');
  }

  function render(md) {
    if (!md) return '';
    return parseBlocks(String(md).replace(/\r\n?/g, '\n').split('\n'));
  }

  /* ---------- plain text (네이버 블로그 평문 붙여넣기용) ---------- */
  function plainInline(text) {
    var t = String(text);
    t = t.replace(/`([^`]+)`/g, '$1');
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1 ($2)');
    t = t.replace(/\*\*([^*]+?)\*\*/g, '$1');
    t = t.replace(/(^|[^*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?!\*)/g, '$1$2');
    return t;
  }

  function plainBlocks(lines, out) {
    var i = 0, n = lines.length;
    while (i < n) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (isFence(line)) {
        var code = [], j = i + 1;
        while (j < n && !isFence(lines[j])) { code.push(lines[j]); j++; }
        out.push(code.join('\n'));
        i = j + 1;
        continue;
      }
      var hm = headingMatch(line);
      if (hm) {
        var lv = hm[1].length;
        var h = plainInline(hm[2]);
        if (out.length) out.push('');
        if (lv === 2) out.push('■ ' + h);
        else if (lv === 3) out.push('▸ ' + h);
        else out.push(h);
        i++;
        continue;
      }
      if (isHr(line)) { out.push('────────────────────'); i++; continue; }
      if (isTableLine(line) && i + 1 < n && isTableSep(lines[i + 1])) {
        var head = splitRow(lines[i]);
        var j2 = i + 2, rows = [];
        while (j2 < n && isTableLine(lines[j2]) && lines[j2].trim().indexOf('|') !== -1) {
          if (!isTableSep(lines[j2])) rows.push(splitRow(lines[j2]));
          j2++;
        }
        if (head.length === 2) {
          rows.forEach(function (r) { out.push('• ' + plainInline(r[0] || '') + ': ' + plainInline(r[1] || '')); });
        } else {
          out.push(head.map(plainInline).join(' | '));
          rows.forEach(function (r) {
            out.push(r.slice(0, head.length).map(function (c) { return plainInline(c || ''); }).join(' | '));
          });
        }
        i = j2;
        continue;
      }
      if (isQuote(line)) {
        var q = [], k = i;
        while (k < n && isQuote(lines[k])) { q.push(lines[k].replace(/^\s{0,3}>\s?/, '')); k++; }
        plainBlocks(q, out);
        i = k;
        continue;
      }
      if (listMatch(line)) {
        var ls = plainList(lines, i, out);
        i = ls.next;
        continue;
      }
      var para = [plainInline(line.trim())];
      i++;
      while (i < n) {
        var l2 = lines[i];
        if (!l2.trim()) break;
        if (headingMatch(l2) || isHr(l2) || isQuote(l2) || listMatch(l2) || isFence(l2)) break;
        if (isTableLine(l2) && i + 1 < n && isTableSep(lines[i + 1])) break;
        para.push(plainInline(l2.trim()));
        i++;
      }
      out.push(para.join('\n'));
      out.push('');
    }
  }

  function plainList(lines, i, out) {
    var first = listMatch(lines[i]);
    var baseIndent = first[1].length;
    var ordered = /^\d/.test(first[2]);
    var counter = ordered ? parseInt(first[2], 10) : 1;
    var n = lines.length;
    while (i < n) {
      var line = lines[i];
      if (!line.trim()) break;
      var mm = listMatch(line);
      if (mm && mm[1].length === baseIndent) {
        var pad = new Array(Math.max(0, Math.floor(baseIndent / 2)) + 1).join('  ');
        out.push(pad + (ordered ? (counter++) + '. ' : '- ') + plainInline(mm[3]));
        i++;
        continue;
      }
      if (mm && mm[1].length > baseIndent) {
        var sub = plainList(lines, i, out);
        i = sub.next;
        continue;
      }
      if (/^\s+\S/.test(line) && !/^\s*(>|\||#)/.test(line) && !isHr(line) && !isFence(line)) {
        out.push('  ' + plainInline(line.trim()));
        i++;
        continue;
      }
      break;
    }
    return { next: i };
  }

  function toPlain(md) {
    if (!md) return '';
    var out = [];
    plainBlocks(String(md).replace(/\r\n?/g, '\n').split('\n'), out);
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  }

  /* ---------- 인라인만 (홈 화면 흐름 목록 등) ---------- */
  function inline(text) { return renderInline(text); }

  global.MD = { render: render, toPlain: toPlain, inline: inline, esc: esc };
})(window);
