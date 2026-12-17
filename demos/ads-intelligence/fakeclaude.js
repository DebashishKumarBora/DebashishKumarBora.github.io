/* =====================================================================
   Ads Intelligence live demo: a stand-in for the Claude API.
   The real tool sends each question to Claude, which calls the tools
   (performance, search terms, audit, status, changes) and writes the
   answer. Here the same tool calls are chosen by simple rules, the real
   server code runs them on sample data, and the answer is written from
   those results, so every number in it is real for this dataset.
   Nothing here reaches Anthropic. Built by Debashish Kumar Bora.
   ===================================================================== */
(function (W) {
  'use strict';
  var K = W.KIT, E = W.__EMU, FC = W.FAKE_CLAUDE = { log: [] };

  /* ---------------- formatting, the way the real prompt asks ---------------- */
  function money(n) { n = Number(n) || 0; var a = Math.abs(n); return (n < 0 ? '-' : '') + '$' + (a < 1000 ? a.toFixed(2) : Math.round(a).toLocaleString('en-US')); }
  function num(n) { n = Number(n) || 0; return Math.abs(n) < 10 ? (Math.round(n * 10) / 10).toString() : Math.round(n).toLocaleString('en-US'); }
  function pct(n) { return (Math.round(Number(n) * 10) / 10).toFixed(1) + '%'; }
  function chg(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; n = Math.round(n * 10) / 10; return (n > 0 ? '+' : (n < 0 ? '-' : '')) + Math.abs(n).toFixed(1) + '%'; }
  function lc(s) { return String(s || '').toLowerCase(); }
  function textOf(c) { if (typeof c === 'string') return c; return (c || []).map(function (b) { return b.type === 'text' ? b.text : (b.type === 'tool_result' ? (typeof b.content === 'string' ? b.content : JSON.stringify(b.content)) : ''); }).join('\n'); }
  function reply(text, stop, extra) { return { code: 200, body: { id: 'msg_demo_' + Date.now().toString(36), type: 'message', role: 'assistant', model: 'claude-sonnet-5-5', content: (text ? [{ type: 'text', text: text }] : []).concat(extra || []), stop_reason: stop || 'end_turn', usage: { input_tokens: 1200, output_tokens: 420 } } }; }
  function json(o) { return reply(JSON.stringify(o)); }
  function firstJson(s, after) {
    var i = after ? s.indexOf(after) : -1; i = i > -1 ? i + after.length : s.indexOf('{');
    var j = s.indexOf('{', i); if (j < 0) return null;
    var depth = 0, inq = false, esc = false;
    for (var k = j; k < s.length; k++) {
      var ch = s.charAt(k);
      if (inq) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inq = false; continue; }
      if (ch === '"') inq = true; else if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) { try { return JSON.parse(s.slice(j, k + 1)); } catch (e) { return null; } } }
    }
    return null;
  }
  function namesIn(q) {
    var out = []; q = lc(q);
    K.COMMS.forEach(function (c) { if (q.indexOf(lc(c.name)) > -1 || new RegExp('\\b' + lc(c.short).replace(/[^a-z ]/g, '') + '\\b').test(q)) out.push(c.name); });
    return out;
  }

  /* ---------------- chat: which tools to call ---------------- */
  function intent(q) {
    q = lc(q);
    if (/fix first|what should we fix|priorit|audit/.test(q)) return 'fix';
    if (/disapprov|not running|limited by|policy|status|stopped/.test(q)) return 'status';
    if (/what (did we|was) change|changes? (we|that) made|did the change|helped|hurt|recent changes/.test(q)) return 'changes';
    if (/search term|never convert|wasted?|negative/.test(q)) return 'waste';
    if (/cost per conversion|cpa|cost per lead/.test(q)) return 'cpa';
    if (/trend|by day|daily|over time|each day|by week/.test(q)) return 'trend';
    if (/device|mobile|phone|desktop/.test(q)) return 'device';
    if (/campaign/.test(q)) return 'campaign';
    if (/keyword/.test(q)) return 'keyword';
    if (/lead|conversion/.test(q) && /why|drop|fell|change|down/.test(q)) return 'why';
    return 'summary';
  }
  function periodOf(q) {
    q = lc(q);
    if (/yesterday/.test(q)) return 'yesterday';
    if (/this month/.test(q)) return 'thisMonth';
    if (/last month/.test(q)) return 'lastMonth';
    if (/last 7|past week|this week|last week/.test(q)) return 'last7';
    if (/last 14|two weeks/.test(q)) return 'last14';
    if (/last 90|quarter|3 months/.test(q)) return 'last90';
    return 'last30';
  }
  var N = 0;
  function use(name, input) { N++; return { type: 'tool_use', id: 'toolu_demo_' + N + '_' + Date.now().toString(36), name: name, input: input }; }
  function plan(q, accts) {
    var it = intent(q), p = periodOf(q), a = accts.length ? accts : ['all'];
    if (it === 'fix') return { it: it, calls: [use('get_audit', { accounts: a }), use('get_status', { accounts: a })], note: 'I will start with the latest audit and Google\u2019s own status checks.' };
    if (it === 'status') return { it: it, calls: [use('get_status', { accounts: a })], note: 'Checking Google\u2019s live status for everything that is switched on.' };
    if (it === 'changes') return { it: it, calls: [use('get_changes', { accounts: a, days: 90 })], note: 'Reading the change history and the measured effect of each change.' };
    if (it === 'waste') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['account', 'search_term'], metrics: ['cost', 'clicks', 'conversions'], period: p, sort_by: 'cost', limit: 200 })], note: 'Pulling search terms with their cost and conversions.' };
    if (it === 'cpa') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['account'], metrics: ['cost', 'conversions', 'cpa', 'clicks', 'conv_rate'], period: /this month/.test(lc(q)) ? 'thisMonth' : p, compare_to: 'previous', sort_by: 'cost' }), use('get_performance', { accounts: a, breakdown: ['date'], metrics: ['cost', 'conversions', 'cpa'], period: 'last30' })], note: 'Comparing cost per conversion by account with the period before, and the daily trend.' };
    if (it === 'trend') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['date'], metrics: ['cost', 'clicks', 'conversions', 'cpa'], period: p === 'last30' ? 'last30' : p })], note: 'Pulling the daily trend.' };
    if (it === 'device') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['device'], metrics: ['clicks', 'cost', 'conversions', 'cpa', 'conv_rate'], period: p, compare_to: 'previous' })], note: 'Breaking results down by device.' };
    if (it === 'campaign') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['campaign'], metrics: ['cost', 'clicks', 'conversions', 'cpa'], period: p, compare_to: 'previous', sort_by: 'cost', limit: 40 })], note: 'Pulling campaigns with their cost and conversions.' };
    if (it === 'keyword') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['keyword'], metrics: ['clicks', 'cost', 'conversions', 'cpa'], period: p, sort_by: 'cost', limit: 40 })], note: 'Pulling keywords with their results.' };
    if (it === 'why') return { it: it, calls: [use('get_performance', { accounts: a, breakdown: ['account'], metrics: ['clicks', 'cost', 'conversions', 'cpa', 'conv_rate'], period: p === 'last30' ? 'last14' : p, compare_to: 'previous', sort_by: 'conversions' }), use('get_changes', { accounts: a, days: 30 })], note: 'Comparing leads with the period before, and checking what changed in the accounts.' };
    return { it: 'summary', calls: [use('get_performance', { accounts: a, breakdown: ['account'], metrics: ['cost', 'clicks', 'conversions', 'cpa', 'conv_rate'], period: p, compare_to: 'previous', sort_by: 'conversions' })], note: 'Pulling results for every account against the period before.' };
  }

  /* ---------------- chat: the answer from the tool results ---------------- */
  function results(msgs) {
    var out = [];
    msgs.forEach(function (m) { if (m.role === 'user' && Array.isArray(m.content)) m.content.forEach(function (b) { if (b.type === 'tool_result' && !b.is_error) { var t = typeof b.content === 'string' ? b.content : textOf(b.content); try { out.push(JSON.parse(t)); } catch (e) {} } }); });
    return out;
  }
  function rowsOf(r) { var cols = r.columns || []; return (r.rows || []).map(function (row) { var o = {}; cols.forEach(function (c, i) { o[c] = Array.isArray(row) ? row[i] : row[c]; }); return o; }); }
  function v(x) { if (x === null || x === undefined || x === '') return null; if (typeof x === 'number') return x; var n = Number(String(x).replace(/[$,%\s]/g, '')); return isFinite(n) ? n : null; }
  function key(cols, re) { for (var i = 0; i < cols.length; i++) if (re.test(cols[i])) return cols[i]; return null; }
  function nextBlock(list) { return '```next\n' + JSON.stringify(list) + '\n```'; }
  function fixBlock(items) { return items.length ? '```fixes\n' + JSON.stringify({ items: items.slice(0, 6) }) + '\n```' : ''; }
  function tableBlock(o) { return '```table\n' + JSON.stringify(o) + '\n```'; }
  function chartBlock(o) { return '```chart\n' + JSON.stringify(o) + '\n```'; }

  function answer(it, q, res) {
    var r = res[0];
    if (!r) return 'I could not get data for that from Google Ads just now. Try again, or ask about a single account.\n\n' + nextBlock(['Give me a portfolio summary for the last 30 days', 'What should we fix first?', 'Which campaigns are limited by budget?']);
    if (it === 'fix') return answerFix(res);
    if (it === 'status') return answerStatus(r);
    if (it === 'changes') return answerChanges(r);
    if (it === 'waste') return answerWaste(r);
    if (it === 'trend') return answerTrend(r);
    if (it === 'cpa') return answerCpa(r, res[1]);
    if (it === 'why') return answerWhy(r, res[1]);
    return answerBreakdown(it, r);
  }
  function totalsOf(r) {
    var t = r.totals || {}, rows = rowsOf(r), cols = r.columns || [];
    function tot(k) { if (t[k] !== undefined && !Array.isArray(t)) return v(t[k]); if (Array.isArray(t)) { var i = cols.indexOf(k); return i > -1 ? v(t[i]) : null; } var s = 0; rows.forEach(function (x) { s += v(x[k]) || 0; }); return s; }
    return { cost: tot('cost'), conv: tot('conversions'), clicks: tot('clicks') };
  }
  function changeKey(cols, m) { return key(cols, new RegExp('^' + m + '_(chg|change|vs|diff|pct)')) || key(cols, new RegExp('^' + m + '.*(chg|change)')); }
  function answerBreakdown(it, r) {
    var cols = r.columns || [], rows = rowsOf(r), dim = cols[0], t = totalsOf(r);
    var cpa = t.conv ? t.cost / t.conv : null, cc = changeKey(cols, 'conversions'), pc = changeKey(cols, 'cpa');
    var byConv = rows.slice().sort(function (a, b) { return (v(b.conversions) || 0) - (v(a.conversions) || 0); });
    var withCpa = rows.filter(function (x) { return (v(x.conversions) || 0) >= 5; }).sort(function (a, b) { return (v(a.cpa) || 0) - (v(b.cpa) || 0); });
    var best = withCpa[0], worst = withCpa[withCpa.length - 1];
    var lines = [];
    var label = { account: 'accounts', campaign: 'campaigns', device: 'devices', keyword: 'keywords', search_term: 'search terms' }[dim] || 'rows';
    lines.push('Across ' + rows.length + ' ' + label + ', the ads drove ' + num(t.conv) + ' conversions on ' + money(t.cost) + (cpa ? ', at ' + money(cpa) + ' per conversion' : '') + (r.range ? ' (' + r.range + ')' : '') + '.');
    if (byConv[0]) lines.push((dim === 'account' ? byConv[0][dim] + ' led the portfolio' : byConv[0][dim] + ' brought the most') + ' with ' + num(v(byConv[0].conversions)) + ' conversions' + (cc && v(byConv[0][cc]) !== null ? ' (' + chg(v(byConv[0][cc])) + ' on the period before)' : '') + '.');
    if (best && worst && best !== worst) lines.push('The most efficient was ' + best[dim] + ' at ' + money(v(best.cpa)) + ' per conversion. The least efficient was ' + worst[dim] + ' at ' + money(v(worst.cpa)) + (pc && v(worst[pc]) !== null ? ', ' + chg(v(worst[pc])) + ' on the period before' : '') + '.');
    var down = cc ? rows.filter(function (x) { return v(x[cc]) !== null && v(x[cc]) < -15 && (v(x.conversions) || 0) >= 1; }).sort(function (a, b) { return v(a[cc]) - v(b[cc]); }) : [];
    var h = lines.join(' ') + '\n\n';
    h += tableBlock({ source: r.source, columns: cols.filter(function (c) { return !/_prev$/.test(c); }).slice(0, 8), sort: '-conversions', limit: 16, title: (dim === 'account' ? 'Accounts' : dim.replace(/_/g, ' ').replace(/^\w/, function (x) { return x.toUpperCase(); }) + 's') + ' by conversions' }) + '\n\n';
    if (dim === 'account' || dim === 'device' || dim === 'campaign') h += chartBlock({ source: r.source, type: 'bar', x: dim, y: ['conversions'], title: 'Conversions by ' + dim.replace(/_/g, ' ') }) + '\n\n';
    var fixes = [];
    if (down.length) {
      h += '## What needs a look\n\n' + down.slice(0, 3).map(function (x) { return '- ' + x[dim] + ': conversions ' + chg(v(x[cc])) + ' on the period before, at ' + money(v(x.cpa)) + ' each.'; }).join('\n') + '\n\n';
      down.slice(0, 3).forEach(function (x, i) { fixes.push({ title: 'Find what changed at ' + x[dim], why: 'Conversions fell ' + chg(v(x[cc])).replace('-', '') + ' on the period before.', priority: i ? 'medium' : 'high', account: dim === 'account' ? x[dim] : '', area: 'overview' }); });
    }
    if (worst && best && worst !== best) fixes.push({ title: 'Move budget toward ' + best[dim], why: 'It converts at ' + money(v(best.cpa)) + ', against ' + money(v(worst.cpa)) + ' at ' + worst[dim] + '.', priority: 'medium', account: dim === 'account' ? best[dim] : '', area: 'campaigns' });
    h += fixBlock(fixes) + '\n\n' + nextBlock([down[0] ? 'Why did conversions drop at ' + down[0][dim] + '?' : 'Which campaigns drove the most conversions?', 'Which search terms wasted the most money?', 'What should we fix first?']);
    return h;
  }
  function answerWaste(r) {
    var rows = rowsOf(r), cols = r.columns || [], by = {}, list = [];
    rows.forEach(function (x) { if ((v(x.conversions) || 0) > 0) return; var a = x.account || 'All accounts'; by[a] = by[a] || { cost: 0, n: 0, terms: [] }; by[a].cost += v(x.cost) || 0; by[a].n++; by[a].terms.push(x); });
    Object.keys(by).forEach(function (a) { list.push({ a: a, cost: by[a].cost, n: by[a].n, terms: by[a].terms }); });
    list.sort(function (x, y) { return y.cost - x.cost; });
    var total = list.reduce(function (s, x) { return s + x.cost; }, 0);
    var h = 'Search terms with no conversions cost ' + money(total) + (r.range ? ' (' + r.range + ')' : '') + ', spread across ' + list.length + ' accounts. ' + (list[0] ? list[0].a + ' spent the most, ' + money(list[0].cost) + ' on ' + list[0].n + (list[0].n === 1 ? ' term' : ' terms') + (list[1] ? ', then ' + list[1].a + ' at ' + money(list[1].cost) : '') + '.' : '') + '\n\n';
    h += '## The biggest leaks\n\n' + list.slice(0, 4).map(function (x) { var top = x.terms.sort(function (a, b) { return (v(b.cost) || 0) - (v(a.cost) || 0); }).slice(0, 2); return '- ' + x.a + ': ' + top.map(function (t) { return '"' + t.search_term + '" (' + money(v(t.cost)) + ')'; }).join(' and ') + '.'; }).join('\n') + '\n\n';
    h += 'Most of this is searches from people who are not looking to rent, like jobs, homes for sale and short term stays, plus price hunters who rarely book a tour. These are safe negatives.\n\n';
    h += tableBlock({ source: r.source, columns: cols.slice(0, 5), sort: '-cost', limit: 15, title: 'Search terms by cost' }) + '\n\n';
    h += fixBlock(list.slice(0, 4).map(function (x, i) { var top = x.terms.slice(0, 3).map(function (t) { return t.search_term; }); return { title: 'Add ' + (top.length === 1 ? 'a negative keyword' : top.length + ' negative keywords') + ' at ' + x.a, why: '"' + top.join('", "') + '" cost ' + money(x.terms.slice(0, 3).reduce(function (s, t) { return s + (v(t.cost) || 0); }, 0)) + ' with no conversions.', priority: i < 2 ? 'high' : 'medium', account: x.a, area: 'searchterms' }; })) + '\n\n';
    h += nextBlock(['Build the negative keyword list for ' + (list[0] ? list[0].a : 'the top account'), 'Which search terms converted best?', 'Show wasted spend by week']);
    return h;
  }
  function answerTrend(r) {
    var rows = rowsOf(r), cols = r.columns || [], dk = cols[0], t = totalsOf(r);
    var half = Math.floor(rows.length / 2), a = rows.slice(0, half), b = rows.slice(half);
    function s(l, k) { return l.reduce(function (x, y) { return x + (v(y[k]) || 0); }, 0); }
    var c1 = s(a, 'conversions') / Math.max(1, a.length), c2 = s(b, 'conversions') / Math.max(1, b.length);
    var peak = rows.slice().sort(function (x, y) { return (v(y.conversions) || 0) - (v(x.conversions) || 0); })[0];
    var h = 'Over ' + rows.length + ' days the ads brought ' + num(t.conv) + ' conversions on ' + money(t.cost) + '. The second half averaged ' + num(c2) + ' a day, against ' + num(c1) + ' in the first half (' + chg((c2 - c1) / (c1 || 1) * 100) + ').' + (peak ? ' The best day was ' + K.d.text(String(peak[dk]).slice(0, 10)) + ' with ' + num(v(peak.conversions)) + '.' : '') + '\n\n';
    h += chartBlock({ source: r.source, type: 'line', x: dk, y: ['conversions'], title: 'Conversions by day' }) + '\n\n' + chartBlock({ source: r.source, type: 'line', x: dk, y: ['cost'], title: 'Cost by day' }) + '\n\n';
    h += 'Weekends run lower every week, which is normal for leasing searches, so compare week on week rather than day to day.\n\n';
    h += nextBlock(['Which accounts drove the change?', 'Show the same trend by week', 'Compare with the same period last year']);
    return h;
  }
  function answerCpa(r, r2) {
    var rows = rowsOf(r), cols = r.columns || [], t = totalsOf(r), pc = changeKey(cols, 'cpa'), cc = changeKey(cols, 'conversions');
    var cpa = t.conv ? t.cost / t.conv : null;
    var up = pc ? rows.filter(function (x) { return v(x[pc]) !== null && (v(x.conversions) || 0) >= 3; }).sort(function (a, b) { return v(b[pc]) - v(a[pc]); }) : [];
    var h = 'Cost per conversion is ' + money(cpa) + ' across the portfolio' + (r.range ? ' (' + r.range + ')' : '') + ', on ' + num(t.conv) + ' conversions and ' + money(t.cost) + ' of spend.';
    if (up[0]) h += ' The biggest rise was at ' + up[0].account + ' (' + chg(v(up[0][pc])) + ' to ' + money(v(up[0].cpa)) + ')' + (up[up.length - 1] && v(up[up.length - 1][pc]) < 0 ? ', and the biggest improvement at ' + up[up.length - 1].account + ' (' + chg(v(up[up.length - 1][pc])) + ' to ' + money(v(up[up.length - 1].cpa)) + ').' : '.');
    h += '\n\n' + tableBlock({ source: r.source, columns: cols.slice(0, 8), sort: '-cost', limit: 16, title: 'Cost per conversion by account' }) + '\n\n';
    if (r2) h += chartBlock({ source: r2.source, type: 'line', x: (r2.columns || [])[0], y: ['cpa'], title: 'Cost per conversion by day' }) + '\n\n';
    var fixes = up.filter(function (x) { return v(x[pc]) > 10; }).slice(0, 3).map(function (x, i) { return { title: 'Check what changed at ' + x.account, why: 'Cost per conversion rose ' + chg(v(x[pc])).replace('+', '') + ' to ' + money(v(x.cpa)) + '.', priority: i ? 'medium' : 'high', account: x.account, area: 'overview' }; });
    h += fixBlock(fixes) + '\n\n' + nextBlock([up[0] ? 'Why did cost per conversion rise at ' + up[0].account + '?' : 'Which campaigns cost the most per conversion?', 'Which search terms wasted the most money?', 'Show cost per conversion by week']);
    return h;
  }
  function answerWhy(r, ch) {
    var rows = rowsOf(r), cols = r.columns || [], cc = changeKey(cols, 'conversions');
    var down = cc ? rows.filter(function (x) { return v(x[cc]) !== null; }).sort(function (a, b) { return v(a[cc]) - v(b[cc]); }) : [];
    var x = down[0], h = '';
    if (x) h += 'The clearest move is at ' + x.account + ': conversions ' + chg(v(x[cc])) + ' on the period before, to ' + num(v(x.conversions)) + ', while clicks held up. When clicks hold and leads fall that sharply, the usual cause is tracking rather than demand.\n\n';
    var crow = ch ? rowsOf(ch) : [];
    if (crow.length) h += '## What changed in the accounts\n\n' + crow.slice(0, 4).map(function (c) { return '- ' + [c.date || c.day, c.account, c.change || c.title].filter(function (y) { return y; }).join(', ') + (c.verdict ? ' (' + c.verdict + ')' : ''); }).join('\n') + '\n\n';
    h += tableBlock({ source: r.source, columns: cols.slice(0, 8), sort: cc || '-conversions', limit: 12, title: 'Conversions against the period before' }) + '\n\n';
    h += fixBlock(x ? [{ title: 'Check the conversion tags at ' + x.account, why: 'Conversions fell ' + chg(v(x[cc])).replace('-', '') + ' with no matching drop in clicks.', priority: 'high', account: x.account, area: 'conversions' }] : []) + '\n\n';
    h += nextBlock(['Show ' + (x ? x.account : 'the account') + ' conversions by day', 'Which conversion actions dropped?', 'What else changed in the last 30 days?']);
    return h;
  }
  function answerFix(res) {
    var a = res[0], s = res[1], ar = rowsOf(a), sr = s ? rowsOf(s) : [];
    var rank = { critical: 0, high: 1, medium: 2, low: 3 };
    ar.sort(function (x, y) { return (rank[x.severity] || 9) - (rank[y.severity] || 9) || (v(y.at_stake) || 0) - (v(x.at_stake) || 0); });
    var crit = ar.filter(function (x) { return x.severity === 'critical'; }).length, high = ar.filter(function (x) { return x.severity === 'high'; }).length;
    var stake = ar.reduce(function (t, x) { return t + (v(x.at_stake) || 0); }, 0);
    var h = 'Start with ' + (ar[0] ? ar[0].finding.replace(/\.$/, '') + ' at ' + ar[0].account : 'the critical items') + '. The latest audit found ' + crit + ' critical and ' + high + ' high priority ' + (crit + high === 1 ? 'issue' : 'issues') + (stake >= 1 ? ', with about ' + money(stake) + ' at stake' : '') + ', and Google\u2019s own status check shows ' + sr.length + (sr.length === 1 ? ' item' : ' items') + ' that are stopped or limited.\n\n';
    h += '## In order\n\n' + ar.slice(0, 5).map(function (x, i) { return (i + 1) + '. ' + x.account + ': ' + x.finding.replace(/\.$/, '') + '. ' + (x.fix || ''); }).join('\n') + '\n\n';
    h += tableBlock({ source: a.source, columns: ['account', 'severity', 'finding', 'at_stake', 'fix'], limit: 10, title: 'Audit findings, most urgent first' }) + '\n\n';
    if (s && sr.length) h += tableBlock({ source: s.source, columns: ['account', 'severity', 'issue', 'item', 'fix'], limit: 8, title: 'Stopped or limited by Google' }) + '\n\n';
    h += fixBlock(ar.slice(0, 5).map(function (x) { return { title: x.finding.replace(/\.$/, ''), why: x.fix || '', priority: x.severity === 'critical' ? 'high' : (x.severity === 'high' ? 'high' : 'medium'), account: x.account, area: x.area || 'overview' }; })) + '\n\n';
    h += nextBlock(['Show the disapproved ads and why', 'Which campaigns are limited by budget?', 'How much did wasted search terms cost?']);
    return h;
  }
  function answerStatus(r) {
    var rows = rowsOf(r), rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
    rows.sort(function (a, b) { return (rank[a.severity] || 9) - (rank[b.severity] || 9); });
    var accts = {}; rows.forEach(function (x) { accts[x.account] = 1; });
    var h = rows.length ? rows.length + (rows.length === 1 ? ' thing is' : ' things are') + ' stopped or limited right now, across ' + Object.keys(accts).length + (Object.keys(accts).length === 1 ? ' account' : ' accounts') + '. The most urgent: ' + rows[0].issue.toLowerCase() + ' at ' + rows[0].account + (rows[0].item ? ' (' + rows[0].item + ')' : '') + '.\n\n' : 'Nothing is stopped or limited right now. Every campaign, ad, keyword and asset that is switched on is eligible to show.\n\n';
    if (rows.length) {
      h += rows.slice(0, 6).map(function (x) { return '- ' + x.account + ': ' + x.issue + (x.campaign ? ' in ' + x.campaign : '') + '. ' + (x.fix || ''); }).join('\n') + '\n\n';
      h += tableBlock({ source: r.source, columns: ['account', 'severity', 'issue', 'campaign', 'item', 'fix'], limit: 12, title: 'Status issues' }) + '\n\n';
      h += fixBlock(rows.slice(0, 5).map(function (x) { return { title: x.issue + ' at ' + x.account, why: x.fix || '', priority: rank[x.severity] <= 1 ? 'high' : 'medium', account: x.account, area: /ad/i.test(x.issue) ? 'ads' : 'campaigns' }; })) + '\n\n';
    }
    h += nextBlock(['Which of these cost us the most?', 'Show campaigns limited by budget', 'What should we fix first?']);
    return h;
  }
  function answerChanges(r) {
    var rows = rowsOf(r), cols = r.columns || [];
    var vk = key(cols, /verdict|result/), ek = key(cols, /effect|lift|change_pct|net/);
    var helped = rows.filter(function (x) { return /help/i.test(x[vk]); }), hurt = rows.filter(function (x) { return /hurt/i.test(x[vk]); });
    var h = rows.length + (rows.length === 1 ? ' change was' : ' changes were') + ' made in the last 90 days. ' + helped.length + ' helped and ' + hurt.length + ' hurt, measured against the accounts that were left alone over the same days.\n\n';
    if (helped.length) h += '## What worked\n\n' + helped.slice(0, 3).map(function (x) { return '- ' + [x.account, x.change || x.title].filter(function (y) { return y; }).join(': ') + (ek && x[ek] !== undefined ? ' (' + x[ek] + ')' : ''); }).join('\n') + '\n\n';
    if (hurt.length) h += '## What to undo or watch\n\n' + hurt.slice(0, 3).map(function (x) { return '- ' + [x.account, x.change || x.title].filter(function (y) { return y; }).join(': ') + (ek && x[ek] !== undefined ? ' (' + x[ek] + ')' : ''); }).join('\n') + '\n\n';
    h += tableBlock({ source: r.source, columns: cols.slice(0, 6), limit: 12, title: 'Changes and their measured effect' }) + '\n\n';
    h += nextBlock(['Should we undo the changes that hurt?', 'Which change saved the most money?', 'What changed at ' + (rows[0] ? rows[0].account : 'Aster Yards') + '?']);
    return h;
  }

  function chat(body) {
    var msgs = body.messages || [], last = msgs[msgs.length - 1] || {};
    var lastBlocks = Array.isArray(last.content) ? last.content : [{ type: 'text', text: String(last.content || '') }];
    var hasResult = lastBlocks.some(function (b) { return b.type === 'tool_result'; }) || /You have what you need/.test(textOf(last.content));
    var q = '';
    for (var i = msgs.length - 1; i >= 0 && !q; i--) {
      var m = msgs[i]; if (m.role !== 'user') continue;
      var t = (Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content) }]).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text; }).join('\n');
      if (t && !/You have what you need|maximum number of steps/.test(t)) q = t.replace(/\n*\[Context from the app:[^\]]*\]\s*$/, '');
    }
    var accts = namesIn(q);
    FC.log.push({ q: q.slice(0, 300), hasResult: hasResult });
    if (!hasResult) {
      var p = plan(q, accts);
      FC.last = p.it;
      return reply(p.note, 'tool_use', p.calls);
    }
    var it = FC.last || intent(q), res = results(msgs.slice(-2));
    if (!res.length) res = results(msgs);
    return reply(answer(it, q, res));
  }

  /* ---------------- the writing tasks ---------------- */
  function adcopy(prompt) {
    var name = ((/Property: ([^\n]+)/.exec(prompt) || /Account: ([^\n]+)/.exec(prompt) || [])[1] || K.COMMS[0].name).trim();
    var c = K.byName(name) || K.COMMS.filter(function (x) { return prompt.indexOf(x.name) > -1; })[0] || K.COMMS[0];
    var shape = prompt.slice(prompt.lastIndexOf('Reply with JSON exactly like:'));
    var keys = []; shape.replace(/"(\w+)":\[\{"text":""(,"pin":0)?/g, function (m, k, pin) { keys.push({ k: k, pin: !!pin }); });
    var parts = []; prompt.replace(/exactly (\d+) ([a-z ]+?) of at most (\d+) characters/g, function (m, n, label, max) { parts.push({ n: Number(n), label: label, max: Number(max) }); });
    var cap = function (x) { return x.replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }); };
    var hood = c.hood.replace(/^the /, ''), am = c.amen.map(cap);
    var pool = {
      h: [c.name, c.short + ' Apartments', 'Apartments in ' + hood, 'Now Leasing in ' + K.CITY, am[0], am[1] + ' On Site', 'Studio, 1 and 2 Bedrooms', 'Tour ' + c.short + ' Today', 'Book a Tour This Week', 'See Floor Plans and Prices', 'Pet Friendly Homes', 'Apply Online in Minutes', 'Move-In Ready Homes', am[2], 'Homes Near ' + hood + ' Shops', 'Schedule Your Tour'],
      lh: ['Find your new home at ' + c.name + ' in ' + hood, 'Tour ' + c.name + ' and see the ' + c.amen[0], 'Studio, 1 and 2 bedroom homes with ' + c.amen[1], 'Book a tour at ' + c.name + ' this week', 'Bright homes in ' + hood + ' with ' + c.amen[0]],
      d: ['Studio, 1 and 2 bedroom homes in ' + hood + ' with ' + c.amen[0] + ' and ' + c.amen[1] + '.', 'See floor plans, prices and move-in dates online, then book a tour that fits your day.', 'Tour ' + c.name + ' in person or by video. Apply online in minutes.', c.amen[2].replace(/^\w/, function (x) { return x.toUpperCase(); }) + ', ' + c.amen[3] + ' and a friendly leasing team. Book a tour today.', 'Homes close to ' + hood + ' shops and parks, with pet friendly floor plans.'],
      cta: ['Book a tour', 'See floor plans', 'Apply now', 'Learn more'],
      bh: [c.name, 'Tour ' + c.short + ' Today', 'Now Leasing', 'See Floor Plans']
    };
    function fit(t, max) { if (t.length <= max) return t; var w = t.split(' '); while (w.length > 1 && w.join(' ').length > max) w.pop(); return w.join(' ').replace(/[,.]$/, ''); }
    var angle = (/Its angle: ([^.]+)/.exec(prompt) || /Angle: ([^.]+)/.exec(prompt) || [])[1] || 'Tour and floor plans';
    var off = Number((/ad (\d+) of/.exec(prompt) || [])[1] || 1) - 1;
    var ad = { name: angle.slice(0, 40) };
    keys.forEach(function (kk, i) {
      var part = parts[i] || { n: 3, max: 30 }, src = pool[kk.k] || pool[/long/.test(part.label) ? 'lh' : (/desc/.test(part.label) ? 'd' : (/call/.test(part.label) ? 'cta' : 'h'))], seen = {}, list = [];
      for (var j = 0; list.length < part.n && j < src.length * 3; j++) {
        var t = fit(src[(j + off * 3) % src.length], part.max);
        if (!t || seen[lc(t)]) continue; seen[lc(t)] = 1;
        var o = { text: t }; if (kk.pin) o.pin = j === 0 && kk.k === 'h' ? 1 : 0; o.why = /tour|book|schedule|apply/i.test(t) ? 'A clear next step for people ready to visit' : (t.indexOf(c.short) > -1 ? 'Puts the property name in front of searchers' : 'Matches what renters search for here'); if (kk.k === 'h' || kk.k === 'd') o.keep = false;
        list.push(o);
      }
      while (list.length < part.n) list.push({ text: fit('Homes in ' + hood + ' ' + (list.length + 1), part.max), why: 'Location' });
      ad[kk.k] = list;
    });
    if (/"path1"/.test(shape)) { ad.path1 = 'apartments'; ad.path2 = hood.toLowerCase().replace(/[^a-z]+/g, '-').slice(0, 15); }
    if (/"business"/.test(shape)) ad.business = c.name.slice(0, 25);
    var out = { ad: ad };
    if (/"summary"/.test(shape)) { out.summary = 'Lead with the community name and the two amenities renters search for most here, then give a clear next step in every ad. Each ad takes one angle so Google can test them against each other.'; out.insights = ['Brand searches convert best, so the name stays pinned to headline 1.', 'Searches for ' + c.amen[0] + ' and floor plans bring the most new visitors.', 'Tour and apply lines give people a next step.']; }
    return json(out);
  }
  function assets(prompt) {
    var name = ((/Property: ([^\n]+)/.exec(prompt) || [])[1] || '').trim(), c = K.byName(name) || K.COMMS[0], u = 'https://www.' + c.domain;
    var cap = function (x) { return x.replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }); };
    var sl = [['Floor Plans', 'Studios, 1 and 2 bedrooms', 'See layouts and prices', '/floorplans'], ['Schedule a Tour', 'Tour in person or by video', 'Pick a time that suits you', '/contact'], ['Amenities', cap(c.amen[0]), cap(c.amen[1]) + ' and more', '/amenities'], ['Move-In Specials', 'See this month\u2019s offers', 'Ask the leasing team', '/specials'], ['Photo Gallery', 'See the homes and spaces', 'Kitchens, views and more', '/gallery'], ['Neighborhood', 'Life in ' + c.hood.replace(/^the /, ''), 'Shops, parks and dining nearby', '/neighborhood'], ['Apply Online', 'Apply in a few minutes', 'Secure your new home', '/apply'], ['Pet Friendly Homes', 'Pets welcome', 'See the pet policy', '/amenities']];
    return json({ sitelinks: sl.map(function (s) { return { text: s[0], d1: s[1].slice(0, 35), d2: s[2].slice(0, 35), url: u + s[3] }; }), callouts: [cap(c.amen[0]).slice(0, 25), cap(c.amen[1]).slice(0, 25), 'Online Leasing', 'Pet Friendly', 'In-Unit Laundry', 'Flexible Lease Terms', 'Video Tours Available', 'Package Lockers', 'On-Site Maintenance', 'Close to Shops'], snippet: { header: 'Amenities', values: c.amen.map(cap).concat(['Fitness Center', 'Package Lockers', 'Bike Storage']).map(function (x) { return x.slice(0, 25); }).slice(0, 8) } });
  }
  function adline(prompt) {
    var lim = Number((/of at most (\d+) characters/.exec(prompt) || [])[1] || 30), old = (/to replace "([^"]*)"/.exec(prompt) || [])[1] || '';
    var c = K.COMMS.filter(function (x) { return prompt.indexOf(x.name) > -1; })[0] || K.COMMS[0];
    var opts = lim > 40 ? ['Tour ' + c.name + ' and see the floor plans and prices online today.', 'Studio, 1 and 2 bedroom homes in ' + c.hood + ' with ' + c.amen[0] + '.', 'Book a tour at ' + c.name + ' this week and apply online in minutes.'] : ['Tour ' + c.short + ' This Week', 'Homes With ' + c.amen[0].replace(/(^|\s)\S/g, function (m) { return m.toUpperCase(); }), 'See Floor Plans and Prices'];
    return json({ options: opts.map(function (t) { return { text: t.slice(0, lim), why: old ? 'Describes the homes and a next step instead' : 'Clear and specific' }; }) });
  }
  function why(prompt) {
    var f = firstJson(prompt, '[TASK:why]') || {}, ch = f.changes_made_in_google_ads || [], parts = f.parts || [];
    var dir = /^-/.test(String(f.change || '')) ? 'down' : 'up';
    var pos = parts.filter(function (p) { return /^\+/.test(String(p.effect_on_metric)); }), neg = parts.filter(function (p) { return /^-/.test(String(p.effect_on_metric)); });
    var drv = []; Object.keys(f).forEach(function (k) { if (/^drivers_by_/.test(k)) drv = drv.concat((f[k] || []).map(function (x) { x.by = k.slice(11); return x; })); });
    var dPos = drv.filter(function (x) { return /^\+/.test(String(x.effect)); }), dNeg = drv.filter(function (x) { return /^-/.test(String(x.effect)); });
    return json({
      headline: f.metric + ' went ' + dir + ' from ' + f.before + ' to ' + f.after + ' (' + f.change + ') for ' + f.accounts + ', ' + f.period + '.',
      summary: f.metric + ' moved from ' + f.before + ' to ' + f.after + ' against ' + f.compared_with + '. ' + (parts[0] ? 'The biggest part was ' + parts[0].part.toLowerCase() + ', which went from ' + parts[0].from + ' to ' + parts[0].to + '. ' : '') + (dPos[0] ? dPos[0].name + ' helped most (' + dPos[0].effect + '). ' : '') + (dNeg[0] ? dNeg[0].name + ' held it back (' + dNeg[0].effect + '). ' : '') + (ch.length ? ch.length + (ch.length === 1 ? ' change was' : ' changes were') + ' made in the accounts around these dates; the ones that line up with the move are listed below.' : 'No changes were made in the accounts over these dates, so the move came from demand and the auctions rather than edits.'),
      helped: pos.slice(0, 2).map(function (p) { return { point: p.part, evidence: p.from + ' to ' + p.to + ' (' + p.effect_on_metric + ')' }; }).concat(dPos.slice(0, 2).map(function (x) { return { point: x.name, evidence: x.before + ' to ' + x.after + ' (' + x.effect + ')' }; })).slice(0, 4),
      hurt: neg.slice(0, 2).map(function (p) { return { point: p.part, evidence: p.from + ' to ' + p.to + ' (' + p.effect_on_metric + ')' }; }).concat(dNeg.slice(0, 2).map(function (x) { return { point: x.name, evidence: x.before + ' to ' + x.after + ' (' + x.effect + ')' }; })).slice(0, 4),
      changes: ch.slice(0, 4).map(function (c) { return { when: c.date, what: c.change, likely_effect: c.when === 'during this period' ? 'Likely part of the move, since the dates line up' : 'Before this period, so it shaped the starting point' }; }),
      missed: dNeg[0] ? [{ point: 'Budget could have moved away from ' + dNeg[0].name + ' sooner', evidence: dNeg[0].before + ' to ' + dNeg[0].after }] : [],
      actions: (dNeg.length ? [{ title: 'Review ' + dNeg[0].name, why: 'It held the result back (' + dNeg[0].effect + ').', priority: 'high' }] : []).concat(dPos.length ? [{ title: 'Give more room to ' + dPos[0].name, why: 'It drove the biggest gain (' + dPos[0].effect + ').', priority: 'medium' }] : [])
    });
  }
  function recap(prompt) {
    var f = firstJson(prompt, 'Facts: ') || {}, name = (/Greeting: "Hi ([^,"]+),"/.exec(prompt) || [])[1];
    var wins = (f.wins || []).slice(0, 2);
    var body = (name ? 'Hi ' + name + ',' : 'Hello,') + '\n\nHere is a quick look at how Google Ads did for ' + f.property + ' in ' + f.month + '.\n\n'
      + 'The ads were seen ' + Number(f.impressions || 0).toLocaleString('en-US') + ' times and brought ' + Number(f.clicks || 0).toLocaleString('en-US') + ' visits to the website, with ' + Math.round(Number(f.leads || 0)).toLocaleString('en-US') + ' leads from people asking about a home. '
      + (f.top_campaign ? 'The strongest campaign was ' + f.top_campaign + '. ' : '') + (f.top_searches && f.top_searches.length ? 'People found the community by searching for things like ' + f.top_searches.slice(0, 2).join(' and ') + '. ' : '')
      + (wins.length ? wins.join('. ') + '. ' : '') + '\n\nNext month we will keep the budget focused on the searches that bring tours, and refresh the ads with new photos of the community.\n\nThank you for the partnership. We are glad to be working on this together.\n\nThe Vertex Marketing Team';
    return json({ subject: f.property + ': your Google Ads recap for ' + f.month, body: body });
  }
  function takeaway(prompt) {
    var f = firstJson(prompt, 'Data: ') || {}, tool = (/Tool: ([^\n]+)/.exec(prompt) || [])[1] || 'this tool';
    var flat = []; (function walk(o, path) { if (o === null || o === undefined) return; if (typeof o !== 'object') { flat.push([path, o]); return; } Object.keys(o).slice(0, 30).forEach(function (k) { walk(o[k], path ? path + ' ' + k : k); }); })(f, '');
    var nums = flat.filter(function (x) { return typeof x[1] === 'number' || /^[$\d]/.test(String(x[1])); }).slice(0, 4);
    return json({ headline: 'Here is the short read of ' + tool.toLowerCase() + ' for the selected accounts.', points: nums.map(function (x) { return x[0].replace(/_/g, ' ') + ': ' + (typeof x[1] === 'number' ? x[1].toLocaleString('en-US') : x[1]); }), actions: [{ title: 'Act on the top item first', why: 'It carries the most money or leads in this view.', priority: 'high' }] });
  }
  function changeRead(prompt) {
    var f = firstJson(prompt, 'Facts: ') || {}, v = String(f.verdict || ''), lift = f.change_after_comparison_pct;
    var verdict = /help/.test(v) ? 'keep' : (/hurt/.test(v) ? 'revert' : (/early|thin/.test(v) ? 'wait' : 'adjust'));
    var rows = f.metrics_per_day || [];
    return json({ verdict: verdict,
      headline: (verdict === 'keep' ? 'Keep it: ' : (verdict === 'revert' ? 'Undo it: ' : (verdict === 'wait' ? 'Wait: ' : 'Adjust it: '))) + f.change + (lift !== undefined && lift !== null ? ' moved results ' + chg(lift) + ' against ' + (f.compared_with || 'the comparison group') + '.' : '.'),
      why: [(f.compared_with ? 'The comparison group (' + f.compared_with + ') takes the season and the market out, so the move is down to the change.' : 'There is no comparison group here, so read it with care.'), (f.learning_days_left_out ? 'The first ' + f.learning_days_left_out + ' days were left out while Google learned.' : 'Results are compared over the same number of days on each side.'), (f.confidence ? 'Confidence: ' + f.confidence + '.' : '')].filter(function (x) { return x; }),
      next: verdict === 'keep' ? 'Apply the same change to similar campaigns in other accounts.' : (verdict === 'revert' ? 'Undo the change in Google Ads and check again in two weeks.' : 'Leave it running and read it again once there are 28 days after the change.'),
      watch: 'Conversions a day and cost per conversion against the other accounts.' });
  }

  /* ---------------- the web request ---------------- */
  function handle(req) {
    var body = req.json || {}, sys = typeof body.system === 'string' ? body.system : (body.system || []).map(function (b) { return b.text || ''; }).join('\n');
    var first = (body.messages || [])[0] || {}, prompt = textOf(first.content);
    if (/Reply with the word ready/.test(prompt)) return reply('ready');
    if (body.tools && body.tools.length) return chat(body);
    var all = prompt;
    if (/\[TASK:adcopy\]/.test(all)) return adcopy(all);
    if (/\[TASK:adcopy_fix\]/.test(all)) return json({ fixes: [], adds: [] });
    if (/\[TASK:adline\]/.test(all)) return adline(all);
    if (/\[TASK:assets\]/.test(all)) return assets(all);
    if (/\[TASK:why\]/.test(all)) return why(all);
    if (/\[TASK:recap\]/.test(all)) return recap(all);
    if (/\[TASK:takeaway\]/.test(all)) return takeaway(all);
    if (/\[TASK:change_read\]/.test(all)) return changeRead(all);
    return json({});
  }
  if (E) E.routes.push({ match: function (r) { return r.host === 'api.anthropic.com'; }, handle: function (r) { try { return handle(r); } catch (e) { FC.log.push('error: ' + (e && e.stack || e)); return { code: 500, body: { type: 'error', error: { type: 'api_error', message: 'The demo writer hit a problem: ' + (e && e.message) } } }; } } });
})(window);
