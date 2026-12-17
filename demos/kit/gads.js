/* =====================================================================
   Google Ads API stand-in for the live demos.
   Answers Google Ads API queries (GAQL) from the demo kit's fictional
   portfolio, so a tool's real server code runs unchanged in the browser.
   Every community, campaign, keyword and number here is made up.
   Built by Debashish Kumar Bora.

   GADS.effects  changes in results from a day on: { ci or 'all', ago, conv, spend, clicks }
   GADS.events   changes Google Ads records (change_event, last 30 days)
   GADS.statusOf issues for the status pages (primary status, policy)
   ===================================================================== */
(function (W) {
  'use strict';
  var K = W.KIT, D = K.d, hr = K.hr;
  var G = W.GADS = { effects: [], events: [], summaries: [], assets: {}, deepAds: {}, zeroConv: {}, statusOf: null, log: [], manager: '9876543210' };

  /* ---------------- results, with the effects of changes on top ---------------- */
  var CACHE = {};
  /* an effect with camp: 'generic' moves only that campaign; the account moves by that campaign's share */
  function shareOf(ci, key) { var l = K.camps(ci).filter(function (k) { return k.key === key; })[0]; return l ? { spend: l.fs, clicks: l.fk, conv: l.fc } : { spend: 0, clicks: 0, conv: 0 }; }
  function mult(ci, iso, camp) {
    var ago = D.num(D.today) - D.num(iso), m = { conv: 1, spend: 1, clicks: 1 };
    G.effects.forEach(function (e) {
      if (!((e.ci === 'all' || e.ci === ci) && ago <= e.ago && (e.until === undefined || ago > e.until))) return;
      if (!e.camp) { m.conv *= e.conv || 1; m.spend *= e.spend || 1; m.clicks *= e.clicks || 1; return; }
      if (camp === e.camp) { m.conv *= e.conv || 1; m.spend *= e.spend || 1; m.clicks *= e.clicks || 1; return; }
      if (camp) return;
      var sh = shareOf(ci, e.camp);
      m.conv *= 1 + ((e.conv || 1) - 1) * sh.conv; m.spend *= 1 + ((e.spend || 1) - 1) * sh.spend; m.clicks *= 1 + ((e.clicks || 1) - 1) * sh.clicks;
    });
    return m;
  }
  function day(ci, iso, camp) {
    var key = ci + '|' + iso + '|' + (camp || '');
    if (CACHE[key]) return CACHE[key];
    var x = K.day(ci, iso), m = mult(ci, iso, camp);
    var out = { impr: Math.round(x.impr * m.clicks), clicks: Math.round(x.clicks * m.clicks), cost: Math.round(x.cost * m.spend * 100) / 100, conv: Math.round(x.conv * m.conv * 10) / 10 };
    CACHE[key] = out;
    return out;
  }
  G.day = day;

  /* ---------------- helpers ---------------- */
  function camel(s) { return s.replace(/_([a-z0-9])/g, function (m, c) { return c.toUpperCase(); }); }
  function setPath(o, field, v) {
    var p = field.split('.').map(camel), x = o;
    for (var i = 0; i < p.length - 1; i++) x = x[p[i]] = x[p[i]] || {};
    x[p[p.length - 1]] = v;
  }
  function getPath(o, field) {
    var p = field.split('.').map(camel), x = o;
    for (var i = 0; i < p.length; i++) { if (x === null || x === undefined) return undefined; x = x[p[i]]; }
    return x;
  }
  function ciOf(cid) { for (var i = 0; i < K.COMMS.length; i++) if (K.COMMS[i].id === cid) return i; return -1; }
  function lc(s) { return String(s || '').toLowerCase(); }
  function weights(n, seed) { var w = [], t = 0; for (var i = 0; i < n; i++) { var v = 0.5 + hr(seed, i + 11); w.push(v); t += v; } return w.map(function (v) { return v / t; }); }
  function ymd(n) { return D.add(D.today, -n); }
  G.ymd = ymd;

  /* ---------------- the account, campaign by campaign ---------------- */
  var BID = { brand: 'TARGET_IMPRESSION_SHARE', generic: 'MAXIMIZE_CONVERSIONS', bed: 'MAXIMIZE_CONVERSIONS', pmax: 'MAXIMIZE_CONVERSIONS', display: 'MAXIMIZE_CONVERSIONS', dg: 'MAXIMIZE_CONVERSIONS' };
  var ENT = {};
  function matchOf(t) { return /^".*"$/.test(t) ? ['PHRASE', t.slice(1, -1)] : (/^\[.*\]$/.test(t) ? ['EXACT', t.slice(1, -1)] : ['BROAD', t]); }
  function world(ci) {
    if (ENT[ci]) { if (G.mutate && !ENT[ci]._mut) { ENT[ci]._mut = 1; G.mutate(ci, ENT[ci]); } return ENT[ci]; }
    var c = K.COMMS[ci], cid = c.id, camps = K.camps(ci), W2 = { c: c, camps: [], ags: [], kws: [], ads: [], agroups: [], terms: [], lps: [] };
    camps.forEach(function (k, j) {
      var budget = Math.round(c.spend / 30.4 * k.fs * 1.18 / 5) * 5 || 5;
      var cr = { ci: ci, k: k, id: k.id, rn: 'customers/' + cid + '/campaigns/' + k.id, f: { i: k.fi, k: k.fk, c: k.fs, v: k.fc },
        row: { campaign: { resourceName: 'customers/' + cid + '/campaigns/' + k.id, id: k.id, name: k.name, status: k.status, advertisingChannelType: k.type, biddingStrategyType: BID[k.key] || 'MAXIMIZE_CONVERSIONS', servingStatus: 'SERVING', primaryStatus: k.status === 'PAUSED' ? 'PAUSED' : 'ELIGIBLE', primaryStatusReasons: k.status === 'PAUSED' ? ['CAMPAIGN_PAUSED'] : [], campaignBudget: 'customers/' + cid + '/campaignBudgets/' + (k.id.slice(-7)), startDate: D.add(D.today, -(c.start || 900)), endDate: '2037-12-30', biddingStrategySystemStatus: 'ENABLED' },
          campaignBudget: { resourceName: 'customers/' + cid + '/campaignBudgets/' + (k.id.slice(-7)), amountMicros: String(budget * 1e6), explicitlyShared: false, deliveryMethod: 'STANDARD', status: 'ENABLED' } } };
      W2.camps.push(cr);
      var gw = weights(k.adGroups.length, ci * 31 + j);
      k.adGroups.forEach(function (g, gi) {
        var gf = { i: cr.f.i * gw[gi], k: cr.f.k * gw[gi], c: cr.f.c * gw[gi], v: cr.f.v * gw[gi] * (0.8 + hr(ci, gi + j * 9) * 0.4) };
        var ag = { ci: ci, camp: cr, id: g.id, f: gf, row: { campaign: cr.row.campaign, adGroup: { resourceName: 'customers/' + cid + '/adGroups/' + g.id, id: g.id, name: g.name, status: g.status, type: k.type === 'SEARCH' ? 'SEARCH_STANDARD' : 'DISPLAY_STANDARD', primaryStatus: g.status === 'PAUSED' ? 'PAUSED' : 'ELIGIBLE', primaryStatusReasons: [] } } };
        W2.ags.push(ag);
        var kw = g.keywords || [], kwW = weights(kw.length || 1, ci * 53 + gi + j * 7);
        kw.forEach(function (t, ki) {
          var mt = matchOf(t), kid = String(10000 + ki + gi * 10 + j * 100);
          W2.kws.push({ ci: ci, camp: cr, ag: ag, f: { i: gf.i * kwW[ki], k: gf.k * kwW[ki], c: gf.c * kwW[ki], v: gf.v * kwW[ki] },
            row: { campaign: cr.row.campaign, adGroup: ag.row.adGroup, adGroupCriterion: { resourceName: 'customers/' + cid + '/adGroupCriteria/' + g.id + '~' + kid, criterionId: kid, status: 'ENABLED', type: 'KEYWORD', negative: false, keyword: { text: mt[1], matchType: mt[0] }, qualityInfo: { qualityScore: 5 + Math.floor(hr(ci, ki + gi * 3) * 5) }, primaryStatus: 'ELIGIBLE', primaryStatusReasons: [], cpcBidMicros: String(Math.round(c.cpc * 1.3 * 1e6 / 10000) * 10000), finalUrls: [c.url + '/'] } } });
        });
        if (k.type === 'SEARCH') {
          [0, 1].forEach(function (ai) {
            var aid = String(70000000000 + (+g.id.slice(-6)) * 10 + ai), share = ai ? 0.38 : 0.62;
            var hl = ai ? [c.name + ' Apartments', 'Tour ' + c.short + ' Today', c.amen[0].replace(/^\w/, function (x) { return x.toUpperCase(); }) + ' and More', 'Homes in ' + c.hood.replace(/^the /, ''), 'Schedule a Tour Online'] : [c.name, 'Apartments in ' + K.CITY, 'Now Leasing 1 and 2 Bedrooms', c.amen[1].replace(/^\w/, function (x) { return x.toUpperCase(); }), 'Book a Tour This Week'];
            W2.ads.push({ ci: ci, camp: cr, ag: ag, f: { i: gf.i * share, k: gf.k * share, c: gf.c * share, v: gf.v * share * (ai ? 1.12 : 0.93) },
              row: { campaign: cr.row.campaign, adGroup: ag.row.adGroup, adGroupAd: { resourceName: 'customers/' + cid + '/adGroupAds/' + g.id + '~' + aid, status: 'ENABLED', primaryStatus: 'ELIGIBLE', primaryStatusReasons: [], policySummary: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [] }, adStrength: ai ? 'GOOD' : 'EXCELLENT',
                ad: { resourceName: 'customers/' + cid + '/ads/' + aid, id: aid, name: '', type: 'RESPONSIVE_SEARCH_AD', finalUrls: [c.url + '/'], responsiveSearchAd: { headlines: hl.map(function (t) { return { text: t }; }), descriptions: [{ text: 'Find your new home at ' + c.name + ' in ' + c.hood + '. ' + c.amen[0].replace(/^\w/, function (x) { return x.toUpperCase(); }) + ' and ' + c.amen[1] + '.' }, { text: 'Tour today and see the floor plans, prices and move-in specials online.' }], path1: 'apartments', path2: c.short.toLowerCase().replace(/[^a-z]/g, '') } } } } });
          });
        }
      });
      k.assetGroups.forEach(function (a, ai) {
        var share = ai ? 0.4 : 0.6;
        W2.agroups.push({ ci: ci, camp: cr, id: a.id, f: { i: cr.f.i * share, k: cr.f.k * share, c: cr.f.c * share, v: cr.f.v * share },
          row: { campaign: cr.row.campaign, assetGroup: { resourceName: 'customers/' + cid + '/assetGroups/' + a.id, id: a.id, name: a.name, status: 'ENABLED', primaryStatus: 'ELIGIBLE', primaryStatusReasons: [], adStrength: ai ? 'GOOD' : 'EXCELLENT', finalUrls: [c.url + (ai ? '/specials' : '/floorplans')] } } });
      });
    });
    /* search terms: the kit's terms, placed in their campaign and ad group */
    var byKey = {}; W2.camps.forEach(function (cr) { byKey[cr.k.key] = cr; });
    K.terms(ci).forEach(function (t, ti) {
      var cr = byKey[t.camp] || byKey.generic, ag = null;
      W2.ags.forEach(function (a) { if (!ag && a.camp === cr) ag = a; });
      var gs = W2.ags.filter(function (a) { return a.camp === cr; }); if (gs.length) ag = gs[Math.min(t.group, gs.length - 1)];
      W2.terms.push({ ci: ci, camp: cr, ag: ag, t: t, row: { campaign: cr.row.campaign, adGroup: ag ? ag.row.adGroup : undefined, searchTermView: { resourceName: 'customers/' + cid + '/searchTermViews/' + cr.id + '~' + (ag ? ag.id : '0') + '~' + ti, searchTerm: t.term, status: ti % 7 === 0 ? 'ADDED' : 'NONE' } } });
    });
    [['/', 0.46], ['/floorplans', 0.24], ['/specials', 0.12], ['/amenities', 0.1], ['/contact', 0.08]].forEach(function (p, pi) {
      W2.lps.push({ ci: ci, f: { i: p[1], k: p[1], c: p[1], v: p[1] * (pi === 1 ? 1.3 : (pi === 4 ? 1.4 : 0.9)) }, row: { landingPageView: { resourceName: 'customers/' + cid + '/landingPageViews/' + (pi + 1), unexpandedFinalUrl: c.url + p[0] } }, speed: [7.1, 5.4, 4.2, 6.3, 8.0][pi] });
    });
    if (G.mutate) { W2._mut = 1; G.mutate(ci, W2); }
    ENT[ci] = W2;
    return W2;
  }
  G.world = world;

  /* ---------------- segments: how one day splits ---------------- */
  var DEV = [['MOBILE', 0.64, 0.6], ['DESKTOP', 0.3, 0.34], ['TABLET', 0.06, 0.06]];
  var NET = { SEARCH: [['SEARCH', 0.93, 0.95], ['SEARCH_PARTNERS', 0.07, 0.05]], PERFORMANCE_MAX: [['MIXED', 1, 1]], DISPLAY: [['CONTENT', 1, 1]], DEMAND_GEN: [['YOUTUBE', 0.5, 0.45], ['DISCOVER', 0.3, 0.35], ['CONTENT', 0.2, 0.2]], VIDEO: [['YOUTUBE', 1, 1]] };
  var CONV = [['Tour scheduled', 0.36], ['Calls from ads', 0.22], ['Contact form', 0.18], ['Lease application', 0.13], ['Chat started', 0.11]];
  var CONV_OBS = [['Website visit, 30 seconds', 0.9], ['Floor plans viewed', 0.6]];
  G.CONV = CONV;
  var DOW = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
  function weekOf(iso) { var d = D.dow(iso), back = (d + 6) % 7; return D.add(iso, -back); }

  /* ---------------- the query ---------------- */
  function parse(q) {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    var m = /^SELECT (.+?) FROM (\w+)(.*)$/i.exec(q) || [];
    var fields = (m[1] || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var rest = m[3] || '', lim = /\bLIMIT (\d+)/i.exec(rest), ord = /\bORDER BY (.+?)(?: LIMIT|$)/i.exec(rest);
    var where = (/\bWHERE (.+?)(?: ORDER BY| LIMIT|$)/i.exec(rest) || [])[1] || '';
    return { q: q, fields: fields, from: lc(m[2]), where: where, limit: lim ? Number(lim[1]) : 0, order: ord ? ord[1] : '' };
  }
  function splitAnd(w) {
    var out = [], depth = 0, inq = false, cur = '', i, up = w;
    for (i = 0; i < w.length; i++) {
      var ch = w.charAt(i);
      if (ch === "'" ) inq = !inq;
      if (!inq && ch === '(') depth++;
      if (!inq && ch === ')') depth--;
      if (!inq && !depth && / AND /i.test(up.substr(i, 5)) && !/BETWEEN '[^']*'$/i.test(cur)) { out.push(cur.trim()); cur = ''; i += 4; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }
  function literal(v) { v = v.trim(); if (/^'.*'$/.test(v)) return v.slice(1, -1); if (/^-?[\d.]+$/.test(v)) return Number(v); if (/^(TRUE|FALSE)$/i.test(v)) return /TRUE/i.test(v); return v; }
  function conds(where) {
    var out = [];
    splitAnd(where).forEach(function (c) {
      var m;
      if ((m = /^([\w.]+) BETWEEN '([^']+)' AND '([^']+)'$/i.exec(c))) out.push({ f: m[1], op: 'between', v: [m[2], m[3]] });
      else if ((m = /^([\w.]+) DURING (\w+)$/i.exec(c))) out.push({ f: m[1], op: 'during', v: m[2].toUpperCase() });
      else if ((m = /^([\w.]+) (NOT IN|IN) \((.*)\)$/i.exec(c))) out.push({ f: m[1], op: m[2].toUpperCase() === 'IN' ? 'in' : 'nin', v: m[3].split(',').map(literal) });
      else if ((m = /^([\w.]+) (CONTAINS ANY|CONTAINS ALL|CONTAINS NONE) \((.*)\)$/i.exec(c))) out.push({ f: m[1], op: lc(m[2]).replace(' ', '_'), v: m[3].split(',').map(literal) });
      else if ((m = /^([\w.]+) (NOT LIKE|LIKE|REGEXP_MATCH|NOT REGEXP_MATCH) '(.*)'$/i.exec(c))) out.push({ f: m[1], op: lc(m[2]).replace(' ', '_'), v: m[3] });
      else if ((m = /^([\w.]+) (IS NOT NULL|IS NULL)$/i.exec(c))) out.push({ f: m[1], op: lc(m[2]).replace(/ /g, '_'), v: null });
      else if ((m = /^([\w.]+) (>=|<=|!=|=|>|<) (.+)$/i.exec(c))) out.push({ f: m[1], op: m[2], v: literal(m[3]) });
    });
    return out;
  }
  function span(cs) {
    var y = D.yesterday, a = null, b = null;
    cs.forEach(function (c) {
      if (c.f !== 'segments.date') return;
      if (c.op === 'between') { a = c.v[0]; b = c.v[1]; }
      else if (c.op === '>=' || c.op === '>') a = c.op === '>' ? D.add(c.v, 1) : c.v;
      else if (c.op === '<=' || c.op === '<') b = c.op === '<' ? D.add(c.v, -1) : c.v;
      else if (c.op === '=') { a = c.v; b = c.v; }
      else if (c.op === 'during') {
        var n = { YESTERDAY: 1, LAST_7_DAYS: 7, LAST_14_DAYS: 14, LAST_30_DAYS: 30, LAST_90_DAYS: 90 }[c.v];
        if (c.v === 'TODAY') { a = D.today; b = D.today; }
        else if (c.v === 'THIS_MONTH') { a = D.monthStart(D.today, 0); b = D.today; }
        else if (c.v === 'LAST_MONTH') { a = D.monthStart(D.today, 1); b = D.monthEnd(a); }
        else if (c.v === 'LAST_BUSINESS_WEEK' || c.v === 'LAST_WEEK_MON_SUN') { var w = weekOf(D.today); a = D.add(w, -7); b = D.add(w, -1); }
        else { a = D.add(y, -((n || 30) - 1)); b = y; }
      }
    });
    if (!a && !b) return null;
    a = a || D.add(y, -29); b = b || y;
    if (b > y) b = y;
    return [a, b];
  }
  function test(c, row) {
    if (c.f === 'segments.date' || c.f.indexOf('metrics.') === 0) return true;
    var v = getPath(row, c.f);
    if (v === undefined && c.f === 'customer.id') return true;
    var s = v === undefined || v === null ? '' : v;
    switch (c.op) {
      case '=': return String(s) === String(c.v);
      case '!=': return String(s) !== String(c.v);
      case '>': return Number(s) > Number(c.v);
      case '<': return Number(s) < Number(c.v);
      case '>=': return Number(s) >= Number(c.v);
      case '<=': return Number(s) <= Number(c.v);
      case 'in': return c.v.map(String).indexOf(String(s)) > -1;
      case 'nin': return c.v.map(String).indexOf(String(s)) < 0;
      case 'like': return new RegExp('^' + String(c.v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(String(s));
      case 'not_like': return !new RegExp('^' + String(c.v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i').test(String(s));
      case 'regexp_match': try { return new RegExp(c.v).test(String(s)); } catch (e) { return true; }
      case 'not_regexp_match': try { return !new RegExp(c.v).test(String(s)); } catch (e2) { return true; }
      case 'contains_any': return [].concat(s || []).some(function (x) { return c.v.map(String).indexOf(String(x)) > -1; });
      case 'contains_none': return ![].concat(s || []).some(function (x) { return c.v.map(String).indexOf(String(x)) > -1; });
      case 'is_null': return v === undefined || v === null || v === '';
      case 'is_not_null': return !(v === undefined || v === null || v === '');
    }
    return true;
  }
  function mtest(c, m) {
    if (c.f.indexOf('metrics.') !== 0) return true;
    var v = Number(m[camel(c.f.slice(8))] || 0);
    switch (c.op) { case '>': return v > Number(c.v); case '<': return v < Number(c.v); case '>=': return v >= Number(c.v); case '<=': return v <= Number(c.v); case '=': return v === Number(c.v); case '!=': return v !== Number(c.v); }
    return true;
  }

  /* metrics for a share of an account over some days, split by one segment value */
  function metrics(acc, sel, extra) {
    var m = {}, i = acc.impr, k = acc.clicks, c = acc.cost, v = acc.conv;
    sel.forEach(function (f) {
      if (f.indexOf('metrics.') !== 0) return;
      var n = f.slice(8), key = camel(n);
      switch (n) {
        case 'impressions': m[key] = String(Math.round(i)); break;
        case 'clicks': m[key] = String(Math.round(k)); break;
        case 'cost_micros': m[key] = String(Math.round(c * 1e6)); break;
        case 'conversions': m[key] = Math.round(v * 100) / 100; break;
        case 'all_conversions': m[key] = Math.round(v * (extra && extra.allF || 1.38) * 100) / 100; break;
        case 'conversions_value': case 'all_conversions_value': m[key] = 0; break;
        case 'ctr': m[key] = i ? k / i : 0; break;
        case 'average_cpc': m[key] = k ? Math.round(c / k * 1e6) : 0; break;
        case 'average_cpm': m[key] = i ? Math.round(c / i * 1e9) : 0; break;
        case 'cost_per_conversion': m[key] = v ? Math.round(c / v * 1e6) : 0; break;
        case 'conversions_from_interactions_rate': m[key] = k ? v / k : 0; break;
        case 'interactions': m[key] = String(Math.round(k)); break;
        case 'interaction_rate': m[key] = i ? k / i : 0; break;
        case 'search_impression_share': case 'search_budget_lost_impression_share': case 'search_rank_lost_impression_share':
        case 'search_top_impression_share': case 'search_absolute_top_impression_share':
          if (extra && extra.is) {
            var s = extra.is;
            m[key] = n === 'search_impression_share' ? s.is : (n === 'search_budget_lost_impression_share' ? s.isB : (n === 'search_rank_lost_impression_share' ? s.isR : (n === 'search_top_impression_share' ? s.is * 0.72 : s.is * 0.41)));
          }
          break;
        case 'speed_score': if (extra && extra.speed) m[key] = String(Math.round(extra.speed * 10)); break;
        case 'mobile_friendly_clicks_percentage': if (extra && extra.speed) m[key] = 1; break;
        case 'video_views': m[key] = String(Math.round(i * 0.08)); break;
        case 'engagements': m[key] = String(Math.round(k * 1.4)); break;
        default: m[key] = 0;
      }
    });
    return m;
  }
  function addAcc(t, d, f, s) { t.impr += d.impr * f.i * s; t.clicks += d.clicks * f.k * s; t.cost += d.cost * f.c * s; t.conv += d.conv * f.v * s; }

  /* ---------------- rows ---------------- */
  function entities(from, ci, p) {
    var w = world(ci), c = w.c, cid = c.id;
    var acct = { campaign: undefined, customer: { resourceName: 'customers/' + cid, id: cid, descriptiveName: c.name, currencyCode: 'USD', timeZone: 'America/Chicago', status: 'ENABLED', manager: false, testAccount: false, optimizationScore: Math.round((0.72 + hr(ci, 77) * 0.22) * 1000) / 1000, autoTaggingEnabled: true } };
    function withCust(r) { var o = JSON.parse(JSON.stringify(r)); o.customer = acct.customer; return o; }
    switch (from) {
      case 'customer': return [{ f: { i: 1, k: 1, c: 1, v: 1 }, row: { customer: acct.customer }, all: true }];
      case 'campaign': case 'campaign_budget': return w.camps.map(function (x) { return { f: x.f, row: withCust(x.row), camp: x }; });
      case 'ad_group': return w.ags.map(function (x) { return { f: x.f, row: withCust(x.row), camp: x.camp }; });
      case 'keyword_view': return w.kws.map(function (x) { var r = withCust(x.row); r.keywordView = { resourceName: x.row.adGroupCriterion.resourceName.replace('adGroupCriteria', 'keywordViews') }; return { f: x.f, row: r, camp: x.camp }; });
      case 'ad_group_criterion': return w.kws.map(function (x) { return { f: x.f, row: withCust(x.row), camp: x.camp }; }).concat(negatives(w, 'ad_group'));
      case 'ad_group_ad': return w.ads.map(function (x) { return { f: x.f, row: withCust(x.row), camp: x.camp }; }).concat(deepAdRows(ci));
      case 'asset_group': return w.agroups.map(function (x) { return { f: x.f, row: withCust(x.row), camp: x.camp }; });
      case 'search_term_view': return w.terms.map(function (x) { return { term: x.t, row: withCust(x.row), camp: x.camp }; });
      case 'landing_page_view': return w.lps.map(function (x) { return { f: x.f, row: withCust(x.row), speed: x.speed }; });
      case 'campaign_criterion': return campCriteria(w);
      case 'conversion_action': return CONV.concat(CONV_OBS).map(function (a, i) { return { row: { conversionAction: { resourceName: 'customers/' + cid + '/conversionActions/' + (900 + i), id: String(900 + i), name: a[0], status: 'ENABLED', type: i === 1 ? 'AD_CALL' : 'WEBPAGE', category: i === 0 ? 'BOOK_APPOINTMENT' : (i === 3 ? 'SUBMIT_LEAD_FORM' : 'CONTACT'), primaryForGoal: i < CONV.length, includeInConversionsMetric: i < CONV.length, countingType: 'ONE_PER_CLICK', origin: i === 1 ? 'CALL_FROM_ADS' : 'WEBSITE' } } }; });
      case 'customer_asset': case 'campaign_asset': case 'ad_group_asset': case 'asset_group_asset': case 'asset': return assetRows(from, w, p);
      case 'recommendation': return recos(w);
      case 'account_budget': return [];
      case 'shared_criterion': case 'campaign_shared_set': case 'shared_set': return sharedRows(from, w);
      case 'geo_target_constant': return [];
      case 'ad_group_ad_asset_view': return deepAssetRows(ci);
    }
    return null;
  }
  function negatives(w) { return []; }
  function campCriteria(w) {
    var out = [], c = w.c, cid = c.id;
    w.camps.forEach(function (x, j) {
      if (x.k.type === 'VIDEO') return;
      out.push({ row: { customer: { id: cid }, campaign: x.row.campaign, campaignCriterion: { resourceName: 'customers/' + cid + '/campaignCriteria/' + x.id + '~1023191', criterionId: '1023191', type: 'PROXIMITY', status: 'ENABLED', negative: false, proximity: { radius: x.k.key === 'brand' ? 25 : 10, radiusUnits: 'MILES', address: { cityName: K.CITY } } } } });
      out.push({ row: { customer: { id: cid }, campaign: x.row.campaign, campaignCriterion: { resourceName: 'customers/' + cid + '/campaignCriteria/' + x.id + '~1000', criterionId: '1000', type: 'LANGUAGE', status: 'ENABLED', negative: false, language: { languageConstant: 'languageConstants/1000' } } } });
    });
    return out;
  }
  function sharedRows() { return []; }
  function recos(w) {
    var out = [], cid = w.c.id, list = ['KEYWORD', 'RESPONSIVE_SEARCH_AD_IMPROVE_AD_STRENGTH', 'SITELINK_ASSET', 'MAXIMIZE_CONVERSIONS_OPT_IN', 'CAMPAIGN_BUDGET', 'IMAGE_ASSET'];
    list.forEach(function (t, i) { if (hr(w.c.i, i + 300) < 0.55) out.push({ row: { recommendation: { resourceName: 'customers/' + cid + '/recommendations/' + (i + 1), type: t, campaign: w.camps[i % w.camps.length].rn, dismissed: false } } }); });
    return out;
  }
  function assetRows(from, w, p) {
    var cid = w.c.id, c = w.c, out = [];
    var SL = [['Floor Plans', '/floorplans'], ['Schedule a Tour', '/contact'], ['Amenities', '/amenities'], ['Move-In Specials', '/specials']];
    var CO = ['Pet Friendly', 'In-Unit Laundry', 'Online Leasing', 'Fitness Center'];
    if (from === 'asset') {
      var ids = (p.q.match(/'customers\/\d+\/assets\/(\d+)'/g) || []).map(function (s) { return s.replace(/\D+$/, '').split('/').pop(); });
      var inIds = (/asset\.id IN \(([^)]*)\)/i.exec(p.q) || [])[1];
      if (inIds) ids = ids.concat(inIds.split(',').map(function (s) { return s.trim(); }));
      return ids.map(function (id) { var a = G.assets[id] || { type: 'TEXT', textAsset: { text: 'Asset ' + id } }; var o = JSON.parse(JSON.stringify(a)); o.resourceName = 'customers/' + cid + '/assets/' + id; o.id = id; return { row: { asset: o } }; });
    }
    if (from === 'customer_asset') {
      SL.forEach(function (s, i) { out.push({ row: { customerAsset: { resourceName: 'customers/' + cid + '/customerAssets/' + (8000 + i) + '~SITELINK', fieldType: 'SITELINK', status: 'ENABLED', primaryStatus: 'ELIGIBLE', primaryStatusReasons: [] }, asset: { id: String(8000 + i), type: 'SITELINK', sitelinkAsset: { linkText: s[0], description1: 'See it at ' + c.name, description2: 'Tour online or in person' }, finalUrls: [c.url + s[1]], policySummary: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [] } } } }); });
      CO.forEach(function (s, i) { out.push({ row: { customerAsset: { resourceName: 'customers/' + cid + '/customerAssets/' + (8100 + i) + '~CALLOUT', fieldType: 'CALLOUT', status: 'ENABLED', primaryStatus: 'ELIGIBLE', primaryStatusReasons: [] }, asset: { id: String(8100 + i), type: 'CALLOUT', calloutAsset: { calloutText: s }, policySummary: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [] } } } }); });
      return out;
    }
    if (from === 'campaign_asset') {
      w.camps.forEach(function (x) { if (x.k.type !== 'SEARCH') return; out.push({ row: { campaign: x.row.campaign, campaignAsset: { resourceName: 'customers/' + cid + '/campaignAssets/' + x.id + '~' + (8200 + (+x.id.slice(-1))) + '~STRUCTURED_SNIPPET', fieldType: 'STRUCTURED_SNIPPET', status: 'ENABLED', primaryStatus: 'ELIGIBLE', primaryStatusReasons: [] }, asset: { id: String(8200 + (+x.id.slice(-1))), type: 'STRUCTURED_SNIPPET', structuredSnippetAsset: { header: 'Amenities', values: c.amen.slice(0, 3) }, policySummary: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [] } } } }); });
      return out;
    }
    if (from === 'asset_group_asset') {
      w.agroups.forEach(function (g) {
        var texts = [['HEADLINE', c.name], ['HEADLINE', 'Now Leasing in ' + c.hood.replace(/^the /, '')], ['HEADLINE', 'Tour ' + c.short + ' Today'], ['LONG_HEADLINE', 'Find your new home at ' + c.name + ' with ' + c.amen[0]], ['DESCRIPTION', 'Studios, 1 and 2 bedroom homes with ' + c.amen[1] + '.'], ['DESCRIPTION', 'Schedule a tour online and see the move-in specials.'], ['BUSINESS_NAME', c.name]];
        var labs = ['BEST', 'GOOD', 'GOOD', 'GOOD', 'BEST', 'LOW', 'PENDING'];
        texts.forEach(function (t, i) { out.push({ row: { campaign: g.row.campaign, assetGroup: g.row.assetGroup, assetGroupAsset: { resourceName: g.row.assetGroup.resourceName.replace('assetGroups', 'assetGroupAssets') + '~' + (8300 + i) + '~' + t[0], fieldType: t[0], status: 'ENABLED', performanceLabel: labs[i], primaryStatus: 'ELIGIBLE', primaryStatusReasons: [] }, asset: { id: String(8300 + i), type: 'TEXT', textAsset: { text: t[1] }, policySummary: { approvalStatus: 'APPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [] } } } }); });
      });
      return out;
    }
    return out;
  }

  /* ads and assets the demos describe in detail (set by each demo) */
  function deepAdRows(ci) {
    var list = G.deepAds[ci] || [];
    return list.map(function (a) { return { f: a.f, row: a.row }; });
  }
  function deepAssetRows(ci) {
    var list = (G.deepAds[ci] || []), out = [];
    list.forEach(function (a) { (a.assets || []).forEach(function (s) { out.push({ f: { i: a.f.i * s.w, k: a.f.k * s.w, c: a.f.c * s.w, v: a.f.v * s.w }, row: { adGroupAdAssetView: { resourceName: a.row.adGroupAd.resourceName + '~' + s.id, adGroupAd: a.row.adGroupAd.resourceName, asset: 'customers/' + K.COMMS[ci].id + '/assets/' + s.id, fieldType: s.ft, performanceLabel: s.label, enabled: true }, asset: { id: s.id, type: (G.assets[s.id] || {}).type, textAsset: (G.assets[s.id] || {}).textAsset } } }); }); });
    return out;
  }

  /* ---------------- one account, one query ---------------- */
  function run(cid, q) {
    var p = parse(q), ci = ciOf(cid);
    G.log.push(cid + ' ' + p.q.slice(0, 600));
    if (p.from === 'customer_client') return { results: [{ customerClient: { id: G.manager, descriptiveName: K.BRAND + ' Portfolio (manager)', manager: true, level: '0', status: 'ENABLED', currencyCode: 'USD', clientCustomer: 'customers/' + G.manager } }].concat(K.COMMS.map(function (c) { return { customerClient: { id: c.id, descriptiveName: c.name, manager: false, level: '1', status: c.stop ? 'ENABLED' : 'ENABLED', currencyCode: 'USD', timeZone: 'America/Chicago', testAccount: false, clientCustomer: 'customers/' + c.id } }; })) };
    if (ci < 0) return { error: 403, message: 'The caller does not have permission' };
    if (p.from === 'change_event') return { results: changeEvents(ci, p) };
    if (p.from === 'change_status') return { results: changeStatus(ci, p) };
    if (G.statusOf) { var st = G.statusOf(ci, p); if (st) return { results: st }; }
    var ents = entities(p.from, ci, p);
    if (!ents) return { error: 400, message: 'Unrecognized resource in the demo: ' + p.from };
    var cs = conds(p.where), sp = span(cs), hasM = p.fields.some(function (f) { return f.indexOf('metrics.') === 0; });
    var segs = p.fields.filter(function (f) { return f.indexOf('segments.') === 0; });
    ents = ents.filter(function (e) { return cs.every(function (c) { return test(c, e.row); }); });
    var rows = [];
    if (!hasM && !segs.length) rows = ents.map(function (e) { return pick(e.row, p.fields); });
    else {
      var a = sp ? sp[0] : D.add(D.yesterday, -29), b = sp ? sp[1] : D.yesterday;
      var extraM = cs.filter(function (c) { return c.f.indexOf('metrics.') === 0 && p.fields.indexOf(c.f) < 0; }).map(function (c) { return c.f; });
      ents.forEach(function (e) { expand(e, ci, a, b, segs, p.fields.concat(extraM)).forEach(function (r) { if (cs.every(function (c) { return mtest(c, r.metrics || {}); })) { extraM.forEach(function (f) { delete r.metrics[camel(f.slice(8))]; }); rows.push(r); } }); });
    }
    if (p.order) {
      var om = /^([\w.]+)(?: (ASC|DESC))?/i.exec(p.order.split(',')[0].trim());
      if (om) { var dir = /DESC/i.test(om[2] || '') ? -1 : 1, of = om[1]; rows.sort(function (x, y) { var va = getPath(x, of), vb = getPath(y, of); var na = Number(va), nb = Number(vb); if (!isNaN(na) && !isNaN(nb)) return (na - nb) * dir; return String(va).localeCompare(String(vb)) * dir; }); }
    }
    if (p.limit) rows = rows.slice(0, p.limit);
    return { results: rows, fieldMask: p.fields.join(',') };
  }
  function pick(row, fields) {
    var o = {};
    fields.forEach(function (f) { var v = getPath(row, f); if (v !== undefined) setPath(o, f, v); });
    return o;
  }
  /* one entity over some days, by its segments */
  function expand(e, ci, a, b, segs, fields) {
    var groups = {}, order = [], camp = e.camp, type = camp ? camp.k.type : 'SEARCH';
    var isSearch = type === 'SEARCH';
    var segVals = function (iso) {
      var keys = [{}];
      segs.forEach(function (s) {
        var n = s.slice(9), next = [];
        keys.forEach(function (k) {
          var add = function (v, w) { var o = {}; for (var x in k) o[x] = k[x]; o[n] = v; o.__w = (k.__w || 1) * w; o.__wv = (k.__wv || 1) * (arguments[2] === undefined ? w : arguments[2]); next.push(o); };
          if (n === 'date') add(iso, 1);
          else if (n === 'month') add(iso.slice(0, 7) + '-01', 1);
          else if (n === 'week') add(weekOf(iso), 1);
          else if (n === 'quarter') add(iso.slice(0, 5) + ('0' + (Math.floor((+iso.slice(5, 7) - 1) / 3) * 3 + 1)).slice(-2) + '-01', 1);
          else if (n === 'year') add(Number(iso.slice(0, 4)), 1);
          else if (n === 'day_of_week') add(DOW[D.dow(iso)], 1);
          else if (n === 'device') DEV.forEach(function (d) { add(d[0], d[1], d[2]); });
          else if (n === 'ad_network_type') (NET[type] || NET.SEARCH).forEach(function (d) { add(d[0], d[1], d[2]); });
          else if (n === 'hour') for (var h = 0; h < 24; h++) { var hw = h < 6 ? 0.012 : (h < 9 ? 0.035 : (h < 21 ? 0.06 : 0.03)); add(h, hw / 1.044); }
          else if (n === 'conversion_action_name') CONV.concat(CONV_OBS).forEach(function (d, di) { add(d[0], di < CONV.length ? 1 : 0, di < CONV.length ? d[1] : 0); });
          else if (n === 'conversion_action') CONV.forEach(function (d, di) { add('customers/' + K.COMMS[ci].id + '/conversionActions/' + (900 + di), 1, d[1]); });
          else if (n === 'conversion_action_category') add('BOOK_APPOINTMENT', 1);
          else if (n === 'click_type') add('URL_CLICKS', 1);
          else add('UNSPECIFIED', 1);
        });
        keys = next;
      });
      return keys;
    };
    var hasConvAction = segs.some(function (s) { return /conversion_action/.test(s); });
    var obsAll = 0;
    for (var n = D.num(a), z = D.num(b); n <= z; n++) {
      var iso = D.fromNum(n), d = day(ci, iso, camp && !e.all ? camp.k.key : undefined);
      if (!d.impr && !d.clicks) continue;
      segVals(iso).forEach(function (k) {
        var key = JSON.stringify(k), g = groups[key];
        if (!g) { g = groups[key] = { k: k, acc: { impr: 0, clicks: 0, cost: 0, conv: 0 }, days: 0, obs: 0 }; order.push(key); }
        g.days++;
        var w = k.__w || 1, wv = k.__wv || w;
        if (camp && G.zeroConv[ci + '|' + camp.k.key]) wv = 0;
        if (e.term) {
          var t = e.term, srch = 0.64, cpcK = d.clicks ? d.cost / d.clicks : 0, cl = d.clicks * srch * t.fc;
          g.acc.clicks += cl * w; g.acc.impr += cl / (t.camp === 'brand' ? 0.21 : 0.055) * w; g.acc.cost += cl * cpcK * (t.camp === 'brand' ? 0.55 : 1.12) * w; g.acc.conv += d.conv * 0.66 * t.fv * wv;
        } else if (e.all) {
          g.acc.impr += d.impr * w; g.acc.clicks += d.clicks * w; g.acc.cost += d.cost * w; g.acc.conv += d.conv * wv;
        } else {
          g.acc.impr += d.impr * e.f.i * w; g.acc.clicks += d.clicks * e.f.k * w; g.acc.cost += d.cost * e.f.c * w; g.acc.conv += d.conv * e.f.v * wv;
        }
        if (hasConvAction && k.conversion_action_name && /30 seconds|Floor plans/.test(k.conversion_action_name)) g.obs += (e.all ? d.clicks : d.clicks * (e.f ? e.f.k : 0)) * (/30/.test(k.conversion_action_name) ? 0.21 : 0.12);
      });
    }
    var out = [];
    order.forEach(function (key) {
      var g = groups[key];
      if (g.acc.impr < 0.5 && g.acc.clicks < 0.5 && g.acc.cost < 0.005) return;
      var r = pick(e.row, fields.filter(function (f) { return f.indexOf('metrics.') !== 0 && f.indexOf('segments.') !== 0; }));
      Object.keys(g.k).forEach(function (s) { if (s.indexOf('__') !== 0) setPath(r, 'segments.' + s, g.k[s]); });
      var extra = {};
      if (fields.some(function (f) { return /impression_share/.test(f); }) && isSearch) extra.is = K.share(ci, a);
      if (e.speed) extra.speed = e.speed;
      r.metrics = metrics(g.acc, fields, extra);
      if (g.obs && r.metrics.allConversions !== undefined) r.metrics.allConversions = Math.round(g.obs * 100) / 100;
      out.push(r);
    });
    return out;
  }

  /* ---------------- change history ---------------- */
  function changeEvents(ci, p) {
    var lo = (/change_event\.change_date_time >= '([^']+)'/i.exec(p.q) || [])[1] || '', hi = (/change_event\.change_date_time <= '([^']+)'/i.exec(p.q) || [])[1] || '9999';
    if (lo && lo.slice(0, 10) < D.add(D.today, -30)) return { __err: 'START_DATE_TOO_OLD' };
    var cid = K.COMMS[ci].id, out = [];
    G.events.forEach(function (e) {
      if (e.ci !== ci) return;
      var at = D.add(D.today, -e.ago) + ' ' + (e.time || '10:15:00') + '.000000';
      if (at < lo || at > hi + '.999999') return;
      var w = world(ci), camp = e.camp ? w.camps.filter(function (x) { return x.k.key === e.camp; })[0] : null;
      var ce = { resourceName: 'customers/' + cid + '/changeEvents/' + at.replace(/\D/g, '') + '~' + out.length, changeDateTime: at, changeResourceType: e.type, resourceChangeOperation: e.op || 'UPDATE', clientType: e.client || 'GOOGLE_ADS_WEB_CLIENT', userEmail: 'team@' + K.BRAND.toLowerCase() + '.example', campaign: camp ? camp.rn : '', adGroup: e.adGroup ? 'customers/' + cid + '/adGroups/' + e.adGroup : '', changedFields: e.fields || '', oldResource: e.old || {}, newResource: e.new || {}, changeResourceName: (e.rn || '').replace('{cid}', cid).replace('{camp}', camp ? camp.id : '') };
      out.push({ changeEvent: ce });
    });
    out.sort(function (a, b) { return a.changeEvent.changeDateTime < b.changeEvent.changeDateTime ? 1 : -1; });
    return out;
  }
  function changeStatus(ci, p) {
    var cid = K.COMMS[ci].id, out = [];
    (G.summaries || []).forEach(function (s) {
      if (s.ci !== ci) return;
      var w = world(ci), camp = s.camp ? w.camps.filter(function (x) { return x.k.key === s.camp; })[0] : null;
      for (var i = 0; i < (s.n || 1); i++) out.push({ changeStatus: { resourceName: 'customers/' + cid + '/changeStatus/' + s.ago + '~' + i, lastChangeDateTime: D.add(D.today, -s.ago) + ' 10:0' + (i % 10) + ':00.000000', resourceType: s.type, resourceStatus: s.status || 'CHANGED', campaign: camp ? camp.rn : '', adGroup: '' } });
    });
    return out;
  }

  /* ---------------- the web requests ---------------- */
  function handle(req) {
    var m = /googleads\.googleapis\.com\/v\d+\/customers\/(\d+)\/googleAds:(search|searchStream)/.exec(req.url);
    if (!m) {
      var mm = /googleads\.googleapis\.com\/v\d+\/customers:listAccessibleCustomers/.exec(req.url);
      if (mm) return { code: 200, body: { resourceNames: ['customers/' + G.manager] } };
      return { code: 404, body: { error: { code: 404, message: 'Not available in the demo.' } } };
    }
    var body = req.json || {}, out;
    try { out = run(m[1], body.query || ''); } catch (e) { return { code: 500, body: { error: { code: 500, message: 'Demo API error: ' + (e && e.message) } } }; }
    if (out.error) return { code: out.error, body: { error: { code: out.error, message: out.message } } };
    if (out.results && out.results.__err) return { code: 400, body: { error: { code: 400, message: 'Request contains an invalid argument.', details: [{ errors: [{ errorCode: { dateError: out.results.__err }, message: 'The requested start date is too old. It cannot be older than 30 days.' }] }] } } };
    if (m[2] === 'searchStream') return { code: 200, body: [{ results: out.results, fieldMask: out.fieldMask }] };
    var size = 10000, start = Number(body.pageToken || 0) || 0, rows = out.results;
    var page = { results: rows.slice(start, start + size), fieldMask: out.fieldMask };
    if (start + size < rows.length) page.nextPageToken = String(start + size);
    return { code: 200, body: page };
  }
  G.run = run;
  G.handle = handle;
  var E = W.__EMU;
  if (E) {
    E.routes.push({ match: function (r) { return r.host === 'googleads.googleapis.com'; }, handle: handle });
  }
})(typeof window !== 'undefined' ? window : globalThis);
