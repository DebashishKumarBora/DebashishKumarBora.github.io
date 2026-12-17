/* Performance Review server code (Code.gs), unchanged apart from the name, running in the browser for the live demo on sample data. Built by Debashish Kumar Bora. */
/*************************************************************
 * VERTEX GOOGLE ADS PERFORMANCE REVIEW  ·  Server (Code.gs)
 * Built by Debashish
 *
 * Compare any two date ranges across Vertex's Google Ads portfolio:
 * ad spend, results, what went well, limited results and
 * recommendations, with a present mode for the team meeting.
 *
 * Change history (Context page): changes pulled from Google Ads
 * (30 days in detail, 90 days in summary), the Change history
 * download imported for anything older (up to 2 years), and the
 * team's own entries. Each change is measured on its community
 * against the other communities over the same weeks.
 *
 * Safety
 *  - Read only. Nothing here changes anything in Google Ads.
 *  - Only account, campaign, month and device data is read. Never
 *    age, gender, parental status, income or location (Fair Housing).
 *  - Findings are written from the real numbers. When AI wording is
 *    on, every number in every AI sentence is checked against those
 *    numbers, and any sentence that fails the check is dropped.
 *  - Keys stay on the server and are never sent to the browser.
 *  - Who made a change in Google Ads is never read or saved.
 *  - The change history lives in a private Drive folder of the
 *    script owner. Run prAuthorize once from the editor to allow
 *    Drive and the daily save.
 *
 * Deploy: Execute as Me, Who has access: Anyone within Vertex.
 *************************************************************/

var PR_TZ = 'America/Chicago';
var PR_API_DEFAULT = 'v25';
var PR_MODEL_DEFAULT = 'claude-sonnet-5-5';
var PR_CACHE_SECONDS = 21600;
var PR_BATCH = 24;
var PR_KEYS = { dev: 'PR_DEV_TOKEN', cid: 'PR_CLIENT_ID', csec: 'PR_CLIENT_SECRET', rt: 'PR_REFRESH_TOKEN', ai: 'PR_ANTHROPIC_KEY' };

var PR_DEFAULTS = {
  title: 'Google Ads Performance Review',
  ownerName: 'Debashish',
  ownerRole: 'Digital Advertising & Production',
  tenureStart: '2026-03-01',
  milestoneLabel: '',
  milestoneOn: true,
  apiVersion: PR_API_DEFAULT,
  managerId: '',
  model: PR_MODEL_DEFAULT,
  aiOn: true,
  primary: 'cpa',
  targetCpa: 0,
  tierNames: ['Tier 1', 'Tier 2', 'Tier 3'],
  minSpend: 300,
  minConv: 5,
  zeroConvSpend: 150,
  admins: [],
  viewers: [],
  accounts: []
};

var PR_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var PR_MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

var PR_TYPES = {
  SEARCH: 'Search', PERFORMANCE_MAX: 'Performance Max', DISPLAY: 'Display', VIDEO: 'Video',
  DEMAND_GEN: 'Demand Gen', DISCOVERY: 'Demand Gen', SHOPPING: 'Shopping', SMART: 'Smart',
  LOCAL: 'Local', LOCAL_SERVICES: 'Local Services', MULTI_CHANNEL: 'App', HOTEL: 'Hotel', TRAVEL: 'Travel'
};
var PR_DEVICES = { MOBILE: 'Mobile', DESKTOP: 'Desktop', TABLET: 'Tablet', CONNECTED_TV: 'TV screens', OTHER: 'Other' };

var PR_STATUS_LABEL = {
  improved: 'Improved', steady: 'Steady', attention: 'Needs attention',
  'new': 'New this period', ended: 'Not running now', idle: 'No activity'
};

var PR_NEXT = {
  track: 'Check the conversion actions and tags for this community first, so the numbers can be trusted.',
  cvr: 'Review the landing page and the tour and contact flow, and confirm conversion tracking is firing.',
  cpc: 'Review search terms, add negatives and tighten match types to bring click costs down.',
  rank: 'Strengthen ad copy and landing page match to lift ad rank and Quality Score.',
  budget: 'Budget ran short more often. If results justify it, shift budget here from weaker campaigns.',
  ctr: 'Refresh headlines and descriptions to win back clicks.',
  mix: 'Check that the new campaign mix is pulling its weight, campaign by campaign.',
  mixpmax: 'Review Performance Max asset groups, audience signals and negative keywords.',
  newcamp: 'Give the new campaign a clear goal and compare it against the older campaigns monthly.',
  zero: 'Review each campaign. Keep the ones that support awareness on purpose, and pause or restructure the rest so the budget moves to campaigns that convert.',
  def: 'Open the community view to see which campaigns the change came from.'
};

/* ============================ web app ============================ */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Vertex · Google Ads Performance Review')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* ============================ storage ============================ */
function prP_() { return PropertiesService.getScriptProperties(); }
function prJson_(k, d) { try { var v = prP_().getProperty(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function prPutJson_(k, o) { prP_().setProperty(k, JSON.stringify(o)); }
function prCopy_(v) { return JSON.parse(JSON.stringify(v)); }
function prSettings_() {
  var s = prJson_('PR_SETTINGS', {}) || {};
  var out = {};
  for (var k in PR_DEFAULTS) out[k] = (s[k] === undefined || s[k] === null) ? prCopy_(PR_DEFAULTS[k]) : s[k];
  out.accounts = prLoadAccts_() || out.accounts || [];
  return out;
}
function prSaveChunks_(prefix, str) {
  var p = prP_(), old = Number(p.getProperty(prefix + '_N') || 0), n = Math.max(1, Math.ceil(str.length / 4000));
  for (var i = 0; i < n; i++) p.setProperty(prefix + '_' + i, str.slice(i * 4000, (i + 1) * 4000));
  for (var j = n; j < old; j++) p.deleteProperty(prefix + '_' + j);
  p.setProperty(prefix + '_N', String(n));
}
function prLoadChunks_(prefix) {
  var p = prP_(), n = Number(p.getProperty(prefix + '_N') || 0), str = '';
  for (var i = 0; i < n; i++) str += p.getProperty(prefix + '_' + i) || '';
  return str || null;
}
function prLoadAccts_() {
  var str = prLoadChunks_('PR_ACCTS');
  if (!str) return null;
  try {
    return JSON.parse(str).map(function (r) { return { id: r[0], name: r[1], display: r[2] || '', include: r[3] !== 0, tier: r[4] || 'auto' }; });
  } catch (e) { return null; }
}
function prSaveAccts_(list) {
  prSaveChunks_('PR_ACCTS', JSON.stringify(list.map(function (a) { return [a.id, a.name, a.display || '', a.include === false ? 0 : 1, a.tier || 'auto']; })));
}

/* ============================ helpers ============================ */
function prDigits_(s) { return String(s === undefined || s === null ? '' : s).replace(/\D/g, ''); }
function prNum_(v) { var n = Number(v); return isFinite(n) ? n : 0; }
function prOpt_(v) { if (v === undefined || v === null || v === '') return null; var n = Number(v); return isFinite(n) ? n : null; }
function prClean_(s, max) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ')
    .replace(/\u2014/g, ', ')
    .trim().slice(0, max || 500);
}
function prChg_(a, b) {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  if (!isFinite(a) || !isFinite(b) || b === 0) return null;
  return (a - b) / Math.abs(b);
}
function prSum_(list, fn) { var t = 0; for (var i = 0; i < list.length; i++) t += fn(list[i]) || 0; return t; }

/* ============================ dates ============================ */
function prToday_() { return Utilities.formatDate(new Date(), PR_TZ, 'yyyy-MM-dd'); }
function prD_(s) { var p = String(s).split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])); }
function prS_(d) {
  var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
  return y + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
}
function prAdd_(s, n) { var d = prD_(s); d.setUTCDate(d.getUTCDate() + n); return prS_(d); }
function prDays_(a, b) { return Math.round((prD_(b) - prD_(a)) / 86400000) + 1; }
function prValidDate_(s) { s = String(s || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; return prS_(prD_(s)) === s; }
function prShiftYear_(s, n) {
  var p = s.split('-'), y = +p[0] + n, m = +p[1], d = +p[2];
  if (m === 2 && d === 29) d = 28;
  return prS_(new Date(Date.UTC(y, m - 1, d)));
}
function prLabel_(a, b) {
  var A = a.split('-'), B = b.split('-');
  var ma = PR_MON[+A[1] - 1], mb = PR_MON[+B[1] - 1];
  if (a === b) return ma + ' ' + (+A[2]) + ', ' + A[0];
  if (A[0] === B[0] && A[1] === B[1]) return ma + ' ' + (+A[2]) + ' \u2013 ' + (+B[2]) + ', ' + A[0];
  if (A[0] === B[0]) return ma + ' ' + (+A[2]) + ' \u2013 ' + mb + ' ' + (+B[2]) + ', ' + A[0];
  return ma + ' ' + (+A[2]) + ', ' + A[0] + ' \u2013 ' + mb + ' ' + (+B[2]) + ', ' + B[0];
}
function prMonthSpan_(a, b) {
  var ma = PR_MON[+a.slice(5, 7) - 1], mb = PR_MON[+b.slice(5, 7) - 1];
  if (a === b) return ma + ' ' + a.slice(0, 4);
  if (a.slice(0, 4) === b.slice(0, 4)) return ma + ' \u2013 ' + mb + ' ' + a.slice(0, 4);
  return ma + ' ' + a.slice(0, 4) + ' \u2013 ' + mb + ' ' + b.slice(0, 4);
}
function prMonthName_(key) { return PR_MONTH[+key.slice(5, 7) - 1] + ' ' + key.slice(0, 4); }
function prMonthKeys_(a, b) {
  var out = [], y = +a.slice(0, 4), m = +a.slice(5, 7), ey = +b.slice(0, 4), em = +b.slice(5, 7);
  while ((y < ey || (y === ey && m <= em)) && out.length < 40) {
    out.push(y + '-' + (m < 10 ? '0' : '') + m);
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}
function prMonthFull_(key, a, b) {
  var first = key + '-01';
  var last = prS_(new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)));
  return a <= first && b >= last;
}
function prRange_(p) {
  p = p || {};
  var today = prToday_();
  var start = String(p.start || ''), end = String(p.end || '');
  if (!prValidDate_(start) || !prValidDate_(end)) throw new Error('Pick a valid date range.');
  if (end > today) end = today;
  if (start > end) throw new Error('The start date is after the end date.');
  var len = prDays_(start, end);
  if (len > 800) throw new Error('Pick a range of about two years or less.');
  var mode = p.compare || 'yoy', cs, ce;
  if (mode === 'prev') {
    ce = prAdd_(start, -1); cs = prAdd_(ce, -(len - 1));
  } else if (mode === 'custom') {
    cs = String(p.cmpStart || ''); ce = String(p.cmpEnd || '');
    if (!prValidDate_(cs) || !prValidDate_(ce)) throw new Error('Pick a valid comparison range.');
    if (ce > today) ce = today;
    if (cs > ce) throw new Error('The comparison start date is after its end date.');
    if (prDays_(cs, ce) > 800) throw new Error('Pick a comparison range of about two years or less.');
  } else {
    mode = 'yoy'; cs = prShiftYear_(start, -1); ce = prShiftYear_(end, -1);
  }
  var oneYear = start.slice(0, 4) === end.slice(0, 4) && cs.slice(0, 4) === ce.slice(0, 4) && start.slice(0, 4) !== cs.slice(0, 4);
  return {
    start: start, end: end, cmpStart: cs, cmpEnd: ce, compare: mode,
    days: len, cmpDays: prDays_(cs, ce), today: today,
    curLabel: prLabel_(start, end), cmpLabel: prLabel_(cs, ce),
    curName: oneYear ? start.slice(0, 4) : 'This period',
    cmpName: oneYear ? cs.slice(0, 4) : (mode === 'yoy' ? 'Year before' : (mode === 'prev' ? 'Period before' : 'Comparison'))
  };
}

/* ============================ formatting ============================ */
function prCommas_(n) { var s = String(Math.round(Math.abs(n))); return (n < 0 ? '-' : '') + s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function prMoney_(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  if (Math.abs(n) < 0.005) return '$0';
  if (Math.abs(n) < 100) return '$' + n.toFixed(2);
  return '$' + prCommas_(n);
}
function prInt_(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  if (Math.abs(n) < 10 && Math.abs(n - Math.round(n)) > 0.05) return n.toFixed(1);
  return prCommas_(n);
}
function prPct_(f) {
  if (f === null || f === undefined || !isFinite(f)) return 'n/a';
  var v = Math.abs(f) * 100;
  if (v < 10) { var t = (Math.round(v * 10) / 10).toFixed(1); return t.replace(/\.0$/, '') + '%'; }
  return prCommas_(v) + '%';
}
function prRate_(f) {
  if (f === null || f === undefined || !isFinite(f)) return 'n/a';
  var v = f * 100;
  return (v < 10 ? v.toFixed(2) : v.toFixed(1)) + '%';
}
function prShare_(f) { if (f === null || f === undefined || !isFinite(f)) return 'n/a'; return Math.round(f * 100) + '%'; }
function prUpDown_(f) {
  if (f === null || f === undefined || !isFinite(f)) return 'no comparison';
  if (Math.abs(f) < 0.005) return 'flat';
  return (f > 0 ? 'up ' : 'down ') + prPct_(f);
}
function prParen_(f) { return (f !== null && f !== undefined && isFinite(f) && Math.abs(f) < 0.005) ? 'about the same' : prUpDown_(f); }
function prList_(arr) {
  if (!arr.length) return '';
  if (arr.length === 1) return arr[0];
  if (arr.length === 2) return arr[0] + ' and ' + arr[1];
  return arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
}
function prNow_() { return Utilities.formatDate(new Date(), PR_TZ, 'MMM d, yyyy, h:mm a'); }

/* ============================ access ============================ */
function prUser_() { var e = ''; try { e = Session.getActiveUser().getEmail() || ''; } catch (x) { e = ''; } return String(e).toLowerCase(); }
function prOwner_() { var e = ''; try { e = Session.getEffectiveUser().getEmail() || ''; } catch (x) { e = ''; } return String(e).toLowerCase(); }
function prIsAdmin_(s, u) {
  s = s || prSettings_(); u = u === undefined ? prUser_() : u;
  if (!u) return false;
  if (u === prOwner_()) return true;
  return (s.admins || []).map(function (x) { return String(x).toLowerCase(); }).indexOf(u) >= 0;
}
function prGate_() {
  var s = prSettings_(), u = prUser_();
  if (prIsAdmin_(s, u)) return { user: u, admin: true };
  var v = (s.viewers || []).map(function (x) { return String(x).toLowerCase(); });
  if (v.length && v.indexOf(u) < 0) throw new Error('You do not have access to this report yet. Ask an admin to add you.');
  return { user: u, admin: false };
}
function prAdmin_() { if (!prIsAdmin_()) throw new Error('Only admins can change this.'); }

/* ============================ Google Ads ============================ */
function prToken_() {
  var c = CacheService.getScriptCache(), t = c.get('PR_TOKEN');
  if (t) return t;
  var p = prP_();
  var id = p.getProperty(PR_KEYS.cid), sec = p.getProperty(PR_KEYS.csec), rt = p.getProperty(PR_KEYS.rt);
  if (!id || !sec || !rt) throw new Error('Google Ads is not connected yet. An admin can add the keys in Settings.');
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post', muteHttpExceptions: true,
    payload: { client_id: id, client_secret: sec, refresh_token: rt, grant_type: 'refresh_token' }
  });
  var code = r.getResponseCode(), j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (code !== 200 || !j.access_token) {
    throw new Error('Google sign-in failed (' + code + '): ' + (j.error_description || j.error || 'no token returned') + '. Check the OAuth client and refresh token in Settings.');
  }
  c.put('PR_TOKEN', j.access_token, Math.max(60, Math.min(3000, (Number(j.expires_in) || 3600) - 300)));
  return j.access_token;
}
function prAdsReq_(cid, query, pageToken, s) {
  s = s || prSettings_();
  var dev = prP_().getProperty(PR_KEYS.dev);
  if (!dev) throw new Error('The developer token is missing. An admin can add it in Settings.');
  var body = { query: query };
  if (pageToken) body.pageToken = pageToken;
  var h = { 'Authorization': 'Bearer ' + prToken_(), 'developer-token': dev };
  var mid = prDigits_(s.managerId);
  if (mid) h['login-customer-id'] = mid;
  return {
    url: 'https://googleads.googleapis.com/' + (s.apiVersion || PR_API_DEFAULT) + '/customers/' + prDigits_(cid) + '/googleAds:search',
    method: 'post', contentType: 'application/json', headers: h,
    payload: JSON.stringify(body), muteHttpExceptions: true
  };
}
function prAdsErr_(code, body) {
  var msg = '';
  try {
    var j = JSON.parse(body);
    var e = j.error || (j[0] && j[0].error) || {};
    msg = e.message || '';
    var det = e.details && e.details[0] && e.details[0].errors && e.details[0].errors[0];
    if (det && det.message) msg = det.message;
  } catch (x) { msg = String(body || '').slice(0, 200); }
  if (code === 401) { try { CacheService.getScriptCache().remove('PR_TOKEN'); } catch (y) {} return 'Google sign-in was refused (401). The refresh token may need to be renewed in Settings.'; }
  if (code === 403) return 'Access denied (403): ' + (msg || 'check the developer token and manager account ID.');
  return 'Google Ads error ' + code + (msg ? ': ' + msg : '');
}

var PR_Q = {
  tot: {
    full: 'SELECT metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM customer WHERE segments.date BETWEEN {A} AND {B}',
    lite: 'SELECT metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN {A} AND {B}'
  },
  camp: {
    full: 'SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM campaign WHERE segments.date BETWEEN {A} AND {B} AND metrics.impressions > 0',
    lite: 'SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN {A} AND {B} AND metrics.impressions > 0'
  },
  mon: {
    full: 'SELECT segments.month, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN {A} AND {B}'
  },
  dev: {
    full: 'SELECT segments.device, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date BETWEEN {A} AND {B}'
  },
  cmon: {
    full: 'SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, segments.month, metrics.cost_micros, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN {A} AND {B} AND metrics.impressions > 0'
  }
};
function prQ_(type, which, a, b) { return PR_Q[type][which].replace('{A}', "'" + a + "'").replace('{B}', "'" + b + "'"); }

function prM_(m) {
  m = m || {};
  return { spend: prNum_(m.costMicros) / 1e6, impr: prNum_(m.impressions), clicks: prNum_(m.clicks), conv: prNum_(m.conversions), value: prNum_(m.conversionsValue) };
}
function prZero_() { return { spend: 0, impr: 0, clicks: 0, conv: 0, value: 0 }; }
function prAddM_(t, m) { t.spend += m.spend; t.impr += m.impr; t.clicks += m.clicks; t.conv += m.conv; t.value += m.value; return t; }
function prIS_(o, m) {
  var is = prOpt_(m.searchImpressionShare);
  var b = prOpt_(m.searchBudgetLostImpressionShare), r = prOpt_(m.searchRankLostImpressionShare);
  o.is = is;
  o.isB = is === null ? b : (b === null ? 0 : b);
  o.isR = is === null ? r : (r === null ? 0 : r);
  return o;
}
function prIdFromRn_(rn) { var m = String(rn || '').match(/(\d+)$/); return m ? m[1] : ''; }

var PR_PARSE = {
  tot: function (rows) {
    var t = prZero_();
    rows.forEach(function (r) { prAddM_(t, prM_(r.metrics)); });
    if (rows.length === 1) prIS_(t, rows[0].metrics || {}); else { t.is = null; t.isB = null; t.isR = null; }
    return { m: t };
  },
  camp: function (rows) {
    var map = {}, order = [];
    rows.forEach(function (r) {
      var c = r.campaign || {};
      var id = String(c.id || prIdFromRn_(c.resourceName));
      var o = map[id];
      if (!o) {
        o = map[id] = prZero_();
        o.id = id; o.name = prClean_(c.name || ('Campaign ' + id), 120); o.status = c.status || '';
        o.type = c.advertisingChannelType || 'UNKNOWN'; o.is = null; o.isB = null; o.isR = null;
        order.push(id);
      }
      prAddM_(o, prM_(r.metrics));
      if (r.metrics && r.metrics.searchImpressionShare !== undefined) prIS_(o, r.metrics);
    });
    return { rows: order.map(function (k) { return map[k]; }) };
  },
  mon: function (rows) {
    var map = {};
    rows.forEach(function (r) {
      var m = String((r.segments || {}).month || '').slice(0, 7);
      if (!m) return;
      if (!map[m]) { map[m] = prZero_(); map[m].m = m; }
      prAddM_(map[m], prM_(r.metrics));
    });
    return { rows: Object.keys(map).sort().map(function (k) { return map[k]; }) };
  },
  dev: function (rows) {
    var map = {};
    rows.forEach(function (r) {
      var d = String((r.segments || {}).device || 'OTHER');
      if (!PR_DEVICES[d]) d = 'OTHER';
      if (!map[d]) map[d] = prZero_();
      prAddM_(map[d], prM_(r.metrics));
    });
    return { rows: map };
  },
  cmon: function (rows) {
    var map = {};
    rows.forEach(function (r) {
      var c = r.campaign || {}, id = String(c.id || prIdFromRn_(c.resourceName));
      var m = String((r.segments || {}).month || '').slice(0, 7);
      if (!id || !m) return;
      var o = map[id];
      if (!o) o = map[id] = { name: prClean_(c.name || ('Campaign ' + id), 120), type: c.advertisingChannelType || 'UNKNOWN', status: c.status || '', mon: {} };
      var x = prM_(r.metrics), cur = o.mon[m] || [0, 0, 0];
      o.mon[m] = [Math.round((cur[0] + x.spend) * 100) / 100, cur[1] + x.clicks, Math.round((cur[2] + x.conv) * 100) / 100];
    });
    return { rows: map };
  }
};

function prGen_() { return prP_().getProperty('PR_GEN') || '1'; }
function prKey_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8);
  return 'PRJ' + prGen_() + '_' + Utilities.base64EncodeWebSafe(b);
}
function prCacheGetAll_(cache, keys) {
  var res = {};
  for (var i = 0; i < keys.length; i += 100) {
    try { var g = cache.getAll(keys.slice(i, i + 100)); for (var k in g) res[k] = g[k]; } catch (e) {}
  }
  return res;
}

function prRun_(jobs, fresh, s) {
  s = s || prSettings_();
  var cache = CacheService.getScriptCache(), out = {}, pending = [];
  jobs.forEach(function (j) {
    j.query = prQ_(j.type, 'full', j.a, j.b);
    j.key = prKey_(prDigits_(j.cid) + '|' + j.type + '|' + j.a + '|' + j.b + '|' + s.apiVersion + '|' + prDigits_(s.managerId));
  });
  var hits = fresh ? {} : prCacheGetAll_(cache, jobs.map(function (j) { return j.key; }));
  jobs.forEach(function (j) {
    if (hits[j.key]) { try { out[j.id] = JSON.parse(hits[j.key]); return; } catch (e) {} }
    pending.push(j);
  });
  for (var i = 0; i < pending.length; i += PR_BATCH) prFetchBatch_(pending.slice(i, i + PR_BATCH), out, s);
  var put = {}, n = 0;
  pending.forEach(function (j) {
    var r = out[j.id];
    if (r && !r.error) { var str = JSON.stringify(r); if (str.length < 95000) { put[j.key] = str; n++; } }
  });
  if (n) { try { cache.putAll(put, PR_CACHE_SECONDS); } catch (e) {} }
  return out;
}

function prFetchBatch_(list, out, s) {
  if (!list.length) return;
  var reqs = list.map(function (j) { return prAdsReq_(j.cid, j.query, null, s); });
  var resps = UrlFetchApp.fetchAll(reqs);
  var retry = [];
  list.forEach(function (j, i) {
    var r = resps[i], code = r.getResponseCode(), body = r.getContentText();
    if (code === 200) { out[j.id] = prFinish_(j, body, s); return; }
    if (code === 400 && PR_Q[j.type].lite && !j.lite) { j.lite = true; j.query = prQ_(j.type, 'lite', j.a, j.b); retry.push(j); return; }
    if ((code === 429 || code >= 500) && !j.retried) { j.retried = true; retry.push(j); return; }
    out[j.id] = { error: prAdsErr_(code, body) };
  });
  if (retry.length) { Utilities.sleep(1200); prFetchBatch_(retry, out, s); }
}

function prFinish_(j, body, s) {
  var data, rows = [], pages = 0;
  try { data = JSON.parse(body); } catch (e) { return { error: 'Google Ads sent a response that could not be read.' }; }
  while (true) {
    rows = rows.concat(data.results || []);
    if (!data.nextPageToken || ++pages > 20) break;
    var req = prAdsReq_(j.cid, j.query, data.nextPageToken, s);
    var r = UrlFetchApp.fetch(req.url, req);
    if (r.getResponseCode() !== 200) return { error: prAdsErr_(r.getResponseCode(), r.getContentText()) };
    try { data = JSON.parse(r.getContentText()); } catch (e2) { return { error: 'Google Ads sent a response that could not be read.' }; }
  }
  var parsed = PR_PARSE[j.type](rows);
  if (j.lite) parsed.lite = true;
  return parsed;
}

function prDiscover_() {
  var s = prSettings_(), mid = prDigits_(s.managerId);
  if (!mid) throw new Error('Add the manager account ID first.');
  var q = 'SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.status, customer_client.level, customer_client.currency_code FROM customer_client WHERE customer_client.level <= 3';
  var req = prAdsReq_(mid, q, null, s);
  var r = UrlFetchApp.fetch(req.url, req);
  if (r.getResponseCode() !== 200) throw new Error(prAdsErr_(r.getResponseCode(), r.getContentText()));
  var data = JSON.parse(r.getContentText()), rows = data.results || [], pages = 0;
  while (data.nextPageToken && pages++ < 10) {
    var req2 = prAdsReq_(mid, q, data.nextPageToken, s);
    var r2 = UrlFetchApp.fetch(req2.url, req2);
    if (r2.getResponseCode() !== 200) break;
    data = JSON.parse(r2.getContentText()); rows = rows.concat(data.results || []);
  }
  var seen = {}, list = [];
  rows.forEach(function (row) {
    var c = row.customerClient || {}, id = prDigits_(c.id);
    if (!id || id === mid || c.manager || seen[id]) return;
    seen[id] = 1;
    list.push({ id: id, name: prClean_(c.descriptiveName || ('Account ' + id), 80), status: c.status || '', currency: c.currencyCode || '' });
  });
  list.sort(function (a, b) { return a.name.localeCompare(b.name); });
  return list;
}

/* ============================ report ============================ */
function prAccounts_(s) {
  return (s.accounts || []).filter(function (a) { return a && a.include !== false && prDigits_(a.id).length >= 6; });
}

function prDerive_(m) {
  m.ctr = m.impr ? m.clicks / m.impr : null;
  m.cpc = m.clicks ? m.spend / m.clicks : null;
  m.cvr = m.clicks ? m.conv / m.clicks : null;
  m.cpa = m.conv >= 0.5 ? m.spend / m.conv : null;
  m.cpv = m.value > 0 ? m.spend / m.value : null;
  m.per1k = m.spend >= 1 ? m.conv / m.spend * 1000 : null;
  return m;
}
function prChgs_(a, b) {
  return {
    spend: prChg_(a.spend, b.spend), impr: prChg_(a.impr, b.impr), clicks: prChg_(a.clicks, b.clicks),
    conv: prChg_(a.conv, b.conv), value: prChg_(a.value, b.value), ctr: prChg_(a.ctr, b.ctr),
    cpc: prChg_(a.cpc, b.cpc), cvr: prChg_(a.cvr, b.cvr), cpa: prChg_(a.cpa, b.cpa), cpv: prChg_(a.cpv, b.cpv),
    per1k: prChg_(a.per1k, b.per1k)
  };
}
function prRound_(m) {
  if (!m) return m;
  var o = {};
  for (var k in m) { var v = m[k]; o[k] = (typeof v === 'number') ? Math.round(v * 10000) / 10000 : v; }
  return o;
}

function prCollect_(accts, r, fresh, s) {
  var jobs = [];
  accts.forEach(function (a) {
    var id = prDigits_(a.id);
    ['cur', 'cmp'].forEach(function (per) {
      var A = per === 'cur' ? r.start : r.cmpStart, B = per === 'cur' ? r.end : r.cmpEnd;
      ['tot', 'camp', 'mon', 'dev', 'cmon'].forEach(function (t) { jobs.push({ id: id + '|' + per + '|' + t, cid: id, type: t, a: A, b: B }); });
    });
  });
  var res = prRun_(jobs, fresh, s);
  return accts.map(function (a) {
    var id = prDigits_(a.id);
    var o = { id: id, name: prClean_(a.display || a.name || ('Account ' + id), 80), tierSet: String(a.tier || 'auto'), warn: [] };
    ['cur', 'cmp'].forEach(function (per) {
      var tot = res[id + '|' + per + '|tot'] || { error: 'No response.' };
      if (tot.error) { o.fatal = tot.error; return; }
      o[per] = tot.m;
      var camp = res[id + '|' + per + '|camp'] || {}, mon = res[id + '|' + per + '|mon'] || {}, dev = res[id + '|' + per + '|dev'] || {};
      o['camp_' + per] = camp.error ? [] : (camp.rows || []);
      o['mon_' + per] = mon.error ? [] : (mon.rows || []);
      o['dev_' + per] = dev.error ? {} : (dev.rows || {});
      var cmo = res[id + '|' + per + '|cmon'] || {};
      o['cmon_' + per] = cmo.error ? {} : (cmo.rows || {});
      if (camp.error) o.warn.push('Campaign detail did not load: ' + camp.error);
      if (mon.error) o.warn.push('Monthly detail did not load: ' + mon.error);
    });
    return o;
  });
}

function prTiers_(list) {
  var ranked = list.slice().sort(function (x, y) { return (y.cur.spend || y.cmp.spend * 0.01) - (x.cur.spend || x.cmp.spend * 0.01); });
  var n = ranked.length, t1 = Math.ceil(n / 3), t2 = Math.ceil(2 * n / 3);
  ranked.forEach(function (a, i) {
    a.tierAuto = i < t1 ? 1 : (i < t2 ? 2 : 3);
    a.tier = (a.tierSet === '1' || a.tierSet === '2' || a.tierSet === '3') ? Number(a.tierSet) : a.tierAuto;
  });
}

function prStatus_(c, s) {
  var a = c.cur, b = c.cmp, ch = c.chg;
  if (b.spend < 1 && a.spend >= 1) return 'new';
  if (a.spend < 1 && b.spend >= 1) return 'ended';
  if (a.spend < 1 && b.spend < 1) return 'idle';
  var meaningful = a.spend >= s.minSpend;
  var cpa = (a.conv >= s.minConv && b.conv >= s.minConv) ? ch.cpa : null;
  if (meaningful && a.conv < 0.5 && (b.conv >= s.minConv || a.spend >= s.minSpend * 2)) return 'attention';
  if (meaningful && cpa !== null && cpa >= 0.20) return 'attention';
  if (meaningful && ch.spend !== null && ch.spend >= 0.10 && ch.conv !== null && ch.conv <= -0.10) return 'attention';
  if (meaningful && ch.conv !== null && ch.conv <= -0.30 && b.conv >= s.minConv) return 'attention';
  if (cpa !== null && cpa <= -0.10 && (ch.conv === null || ch.conv >= -0.10)) return 'improved';
  if (ch.conv !== null && ch.conv >= 0.10 && b.conv >= s.minConv && (cpa === null || cpa <= 0.10)) return 'improved';
  return 'steady';
}

function prMergeCamps_(curRows, cmpRows) {
  var map = {}, order = [];
  function add(c, per) {
    var o = map[c.id];
    if (!o) { o = map[c.id] = { id: c.id, name: c.name, type: c.type, typeLabel: PR_TYPES[c.type] || 'Other', status: c.status, cur: prZero_(), cmp: prZero_() }; order.push(c.id); }
    var m = o[per];
    prAddM_(m, c); m.is = c.is; m.isB = c.isB; m.isR = c.isR;
    if (per === 'cur') { o.name = c.name; o.status = c.status; }
  }
  (curRows || []).forEach(function (c) { add(c, 'cur'); });
  (cmpRows || []).forEach(function (c) { add(c, 'cmp'); });
  var arr = order.map(function (k) { var o = map[k]; prDerive_(o.cur); prDerive_(o.cmp); return o; });
  arr.sort(function (x, y) { return (y.cur.spend - x.cur.spend) || (y.cmp.spend - x.cmp.spend); });
  return arr;
}

function prMixShares_(camps, per) {
  var total = prSum_(camps, function (k) { return k[per].spend; }), map = {};
  camps.forEach(function (k) {
    var t = k.type;
    if (!map[t]) map[t] = { type: t, label: k.typeLabel, m: prZero_() };
    prAddM_(map[t].m, k[per]);
  });
  for (var t in map) { map[t].share = total > 0 ? map[t].m.spend / total : 0; prDerive_(map[t].m); }
  return map;
}

function prTrackBreak_(c) {
  var b = c.cmp, months = (c.months || []).map(function (m) { return m.cur; }).filter(function (m) { return m && m.clicks > 0; });
  if (months.length < 2) return null;
  for (var k = 0; k < months.length; k++) {
    var prior = months.slice(0, k), pc = prSum_(prior, function (m) { return m.clicks; }), pv = prSum_(prior, function (m) { return m.conv; });
    var base = (b.clicks >= 100 && b.conv >= 10) ? b.conv / b.clicks : (pc >= 100 && pv >= 10 ? pv / pc : null);
    if (base === null || base <= 0) continue;
    var rest = months.slice(k), ok = rest.length && rest.every(function (m) { return m.clicks >= 20 && (m.conv / m.clicks) <= base * 0.4; });
    var avgClicks = pc ? pc / prior.length : b.clicks / Math.max(1, (c.months || []).filter(function (m) { return m.cmp; }).length);
    if (ok && months[k].conv / months[k].clicks <= base * 0.35 && months[k].clicks >= 0.6 * avgClicks * (months[k].partial ? 0.2 : 1)) {
      var rc = prSum_(rest, function (m) { return m.clicks; }), rv = prSum_(rest, function (m) { return m.conv; });
      return { month: months[k].m, level: (rv / rc) / base };
    }
  }
  return null;
}

function prDrivers_(c, s) {
  var a = c.cur, b = c.cmp, d = [];
  if (b.spend < 1 || a.spend < 1) return d;
  var cpc = prChg_(a.cpc, b.cpc), cvr = prChg_(a.cvr, b.cvr), ctr = prChg_(a.ctr, b.ctr);
  var tb = prTrackBreak_(c);
  if (tb) {
    d.push({ k: 'track', bad: true, good: false, mag: 9, text: 'Since ' + prMonthName_(tb.month) + ', conversions per click have run at about ' + prShare_(tb.level) + ' of their usual level while clicks held steady. A drop this sharp usually points to a tracking change, so the conversion setup is worth checking.' });
  } else if (b.conv >= 10 && b.clicks > 0 && a.clicks >= 0.7 * b.clicks && a.conv <= 0.3 * b.conv) {
    d.push({ k: 'track', bad: true, good: false, mag: 9, text: 'Conversions fell ' + prPct_(prChg_(a.conv, b.conv)) + ' while clicks held at ' + prPct_(a.clicks / b.clicks) + ' of the comparison period. A drop this sharp usually points to a tracking change, so the conversion setup is worth checking.' });
  }
  if (cvr !== null && Math.abs(cvr) >= 0.08 && a.clicks >= 30 && b.conv >= 0.5) {
    d.push({ k: 'cvr', bad: cvr < 0, good: cvr > 0, mag: Math.abs(cvr) * 1.2, text: cvr < 0
      ? 'Fewer clicks became conversions: conversion rate fell from ' + prRate_(b.cvr) + ' to ' + prRate_(a.cvr) + '.'
      : 'More clicks became conversions: conversion rate rose from ' + prRate_(b.cvr) + ' to ' + prRate_(a.cvr) + '.' });
  }
  if (cpc !== null && Math.abs(cpc) >= 0.08 && a.clicks >= 30) {
    d.push({ k: 'cpc', bad: cpc > 0, good: cpc < 0, mag: Math.abs(cpc) * 1.2, text: cpc > 0
      ? 'Clicks cost ' + prPct_(cpc) + ' more, from ' + prMoney_(b.cpc) + ' to ' + prMoney_(a.cpc) + '.'
      : 'Clicks cost ' + prPct_(cpc) + ' less, from ' + prMoney_(b.cpc) + ' to ' + prMoney_(a.cpc) + '.' });
  }
  if (ctr !== null && Math.abs(ctr) >= 0.10 && a.impr >= 1000) {
    d.push({ k: 'ctr', bad: ctr < 0, good: ctr > 0, mag: Math.abs(ctr) * 0.8, text: ctr < 0
      ? 'Ads drew fewer clicks per impression: click-through rate fell from ' + prRate_(b.ctr) + ' to ' + prRate_(a.ctr) + '.'
      : 'Ads drew more clicks per impression: click-through rate rose from ' + prRate_(b.ctr) + ' to ' + prRate_(a.ctr) + '.' });
  }
  if (a.isR !== null && b.isR !== null && a.isR !== undefined && b.isR !== undefined && Math.abs(a.isR - b.isR) >= 0.08) {
    d.push({ k: 'rank', bad: a.isR > b.isR, good: a.isR < b.isR, mag: Math.abs(a.isR - b.isR) * 1.2, text: a.isR > b.isR
      ? 'Lost more search impressions to ad rank: from ' + prShare_(b.isR) + ' to ' + prShare_(a.isR) + ' of eligible impressions.'
      : 'Lost fewer search impressions to ad rank: from ' + prShare_(b.isR) + ' to ' + prShare_(a.isR) + ' of eligible impressions.' });
  }
  if (a.isB !== null && b.isB !== null && a.isB !== undefined && b.isB !== undefined && Math.abs(a.isB - b.isB) >= 0.08) {
    var convDown = (prChg_(a.conv, b.conv) || 0) < 0;
    d.push({ k: 'budget', bad: a.isB > b.isB && convDown, good: a.isB < b.isB && !convDown, mag: Math.abs(a.isB - b.isB) * 1.5, text: a.isB > b.isB
      ? 'Missed more search impressions to budget: from ' + prShare_(b.isB) + ' to ' + prShare_(a.isB) + '.'
      : 'Missed fewer search impressions to budget: from ' + prShare_(b.isB) + ' to ' + prShare_(a.isB) + '.' });
  }
  var mc = prMixShares_(c.camps, 'cur'), mp = prMixShares_(c.camps, 'cmp'), best = null;
  for (var t in mc) {
    var from = mp[t] ? mp[t].share : 0, gain = mc[t].share - from;
    if (gain >= 0.15 && (!best || gain > best.gain)) best = { type: t, label: mc[t].label, from: from, to: mc[t].share, gain: gain, m: mc[t].m };
  }
  if (best) {
    var worse = best.m.conv < 0.5 || (a.cpa !== null && best.m.cpa !== null && best.m.cpa > a.cpa * 1.1);
    d.push({ k: best.type === 'PERFORMANCE_MAX' ? 'mixpmax' : 'mix', bad: worse, good: false, mag: best.gain, text: 'More of the budget went to ' + best.label + ': from ' + prShare_(best.from) + ' of spend to ' + prShare_(best.to) + (best.m.conv >= 0.5 ? ', at ' + prMoney_(best.m.cpa) + ' per conversion.' : ', with no conversions recorded there.') });
  }
  var nc = null;
  c.camps.forEach(function (k) { if (!nc && k.cmp.spend < 1 && k.cur.spend >= 0.15 * a.spend && k.cur.spend >= 100) nc = k; });
  if (nc) {
    d.push({ k: 'newcamp', bad: nc.cur.conv < 0.5 || (a.cpa !== null && nc.cur.cpa !== null && nc.cur.cpa > a.cpa * 1.2), good: false, mag: 0.3, text: 'A new campaign, ' + nc.name + ', took ' + prShare_(nc.cur.spend / a.spend) + ' of spend and produced ' + prInt_(nc.cur.conv) + ' conversions.' });
  }
  d.sort(function (x, y) { return y.mag - x.mag; });
  return d;
}

function prAlignMonths_(curRows, cmpRows, r) {
  var ck = prMonthKeys_(r.start, r.end), pk = prMonthKeys_(r.cmpStart, r.cmpEnd);
  var cm = {}, pm = {};
  (curRows || []).forEach(function (x) { cm[x.m] = x; });
  (cmpRows || []).forEach(function (x) { pm[x.m] = x; });
  var n = Math.max(ck.length, pk.length), out = [];
  function mk(key, src, a, b) {
    if (!key) return null;
    var m = src[key] ? prCopy_(src[key]) : prZero_();
    m.m = key; m.partial = !prMonthFull_(key, a, b);
    return prDerive_(m);
  }
  for (var i = 0; i < n; i++) out.push({ cur: mk(ck[i], cm, r.start, r.end), cmp: mk(pk[i], pm, r.cmpStart, r.cmpEnd) });
  return out;
}

function prSumMonths_(view, per) {
  var map = {};
  view.forEach(function (c) {
    (c['mon_' + per] || []).forEach(function (x) { if (!map[x.m]) { map[x.m] = prZero_(); map[x.m].m = x.m; } prAddM_(map[x.m], x); });
  });
  return Object.keys(map).sort().map(function (k) { return map[k]; });
}

function prNotesAll_() {
  var all = prP_().getProperties(), out = {};
  for (var k in all) {
    if (k.indexOf('PR_NOTE_') === 0) { try { out[k.slice(8)] = JSON.parse(all[k]); } catch (e) {} }
  }
  return out;
}

function apiGetReport(p) {
  prGate_();
  p = p || {};
  var s = prSettings_(), r = prRange_(p);
  var accts = prAccounts_(s);
  if (!accts.length) {
    throw new Error(prIsAdmin_(s) ? 'No accounts are selected yet. Open Settings, click Find accounts, then save.' : 'The report is not set up yet. Ask an admin to finish Settings.');
  }
  var list = prCollect_(accts, r, !!p.refresh, s);
  return prBuild_(list, r, s, String(p.tier || 'all'));
}

function prBuild_(list, r, s, tierFilter) {
  var ok = [], failed = [], warnings = [];
  list.forEach(function (a) {
    if (a.fatal) { failed.push({ name: a.name, id: a.id, error: a.fatal }); return; }
    prDerive_(a.cur); prDerive_(a.cmp);
    ok.push(a);
  });
  if (!ok.length) {
    var e = new Error('No accounts could be loaded. ' + (failed[0] ? failed[0].name + ': ' + failed[0].error : ''));
    throw e;
  }
  prTiers_(ok);
  var notes = prNotesAll_(), events = prEvents_();
  ok.forEach(function (a) {
    a.camps = prMergeCamps_(a.camp_cur, a.camp_cmp);
    a.chg = prChgs_(a.cur, a.cmp);
    a.status = prStatus_(a, s);
    a.months = prAlignMonths_(a.mon_cur, a.mon_cmp, r);
    a.drivers = prDrivers_(a, s);
    a.warn.forEach(function (w) { warnings.push(a.name + ': ' + w); });
  });
  var single = /^a\d+$/.test(tierFilter) ? tierFilter.slice(1) : '';
  var view = tierFilter === 'all' ? ok : (single ? ok.filter(function (a) { return a.id === single; }) : ok.filter(function (a) { return String(a.tier) === tierFilter; }));
  if (!view.length) throw new Error(single ? 'That community has no data in this range. It may not have loaded, or it is not included in Settings.' : 'No communities are in that tier.');
  var tierLabel = 'All communities';
  if (single) tierLabel = view[0].name;
  else if (tierFilter !== 'all') tierLabel = (s.tierNames || [])[Number(tierFilter) - 1] || ('Tier ' + tierFilter);

  var P = { cur: prZero_(), cmp: prZero_() };
  view.forEach(function (a) { prAddM_(P.cur, a.cur); prAddM_(P.cmp, a.cmp); });
  prDerive_(P.cur); prDerive_(P.cmp);
  ['cur', 'cmp'].forEach(function (per) {
    var isW = 0, bW = 0, rW = 0, isN = 0;
    view.forEach(function (a) {
      var m = a[per];
      if (m.is === null || m.is === undefined || !(m.spend > 0)) return;
      isW += m.is * m.spend; bW += (m.isB || 0) * m.spend; rW += (m.isR || 0) * m.spend; isN += m.spend;
    });
    P[per].is = isN > 0 ? isW / isN : null;
    P[per].isB = isN > 0 ? bW / isN : null;
    P[per].isR = isN > 0 ? rW / isN : null;
  });
  var pch = prChgs_(P.cur, P.cmp);

  var months = prAlignMonths_(prSumMonths_(view, 'cur'), prSumMonths_(view, 'cmp'), r);

  var allCamps = [];
  view.forEach(function (a) { a.camps.forEach(function (k) { allCamps.push(k); }); });
  var mc = prMixShares_(allCamps, 'cur'), mp = prMixShares_(allCamps, 'cmp'), mix = [];
  var types = {};
  for (var t1 in mc) types[t1] = 1;
  for (var t2 in mp) types[t2] = 1;
  for (var t in types) {
    var cu = mc[t] ? mc[t].m : prDerive_(prZero_()), cp = mp[t] ? mp[t].m : prDerive_(prZero_());
    mix.push({ type: t, label: PR_TYPES[t] || 'Other', cur: prRound_(cu), cmp: prRound_(cp), curShare: mc[t] ? mc[t].share : 0, cmpShare: mp[t] ? mp[t].share : 0 });
  }
  mix.sort(function (x, y) { return (y.cur.spend + y.cmp.spend) - (x.cur.spend + x.cmp.spend); });

  var dev = [], dc = {}, dp = {};
  view.forEach(function (a) {
    var k;
    for (k in a.dev_cur) { if (!dc[k]) dc[k] = prZero_(); prAddM_(dc[k], a.dev_cur[k]); }
    for (k in a.dev_cmp) { if (!dp[k]) dp[k] = prZero_(); prAddM_(dp[k], a.dev_cmp[k]); }
  });
  ['MOBILE', 'DESKTOP', 'TABLET', 'CONNECTED_TV', 'OTHER'].forEach(function (k) {
    var x = dc[k] || prZero_(), y = dp[k] || prZero_();
    if (x.spend + y.spend + x.clicks + y.clicks < 1) return;
    dev.push({ key: k, label: PR_DEVICES[k], cur: prRound_(prDerive_(x)), cmp: prRound_(prDerive_(y)) });
  });
  var dcT = prSum_(dev, function (d) { return d.cur.conv; }), dpT = prSum_(dev, function (d) { return d.cmp.conv; });
  dev.forEach(function (d) { d.curShare = dcT ? d.cur.conv / dcT : 0; d.cmpShare = dpT ? d.cmp.conv / dpT : 0; });

  var tiers = [1, 2, 3].map(function (n) {
    var g = ok.filter(function (a) { return a.tier === n; }), cu = prZero_(), cp = prZero_();
    g.forEach(function (a) { prAddM_(cu, a.cur); prAddM_(cp, a.cmp); });
    prDerive_(cu); prDerive_(cp);
    return { tier: n, count: g.length, names: g.map(function (a) { return a.name; }), cur: prRound_(cu), cmp: prRound_(cp), chg: prRound_(prChgs_(cu, cp)) };
  });

  var status = { improved: 0, steady: 0, attention: 0, 'new': 0, ended: 0, idle: 0 };
  view.forEach(function (a) { status[a.status]++; });

  var tenure = s.tenureStart && prValidDate_(s.tenureStart) ? s.tenureStart : '';
  var tenureInRange = !!tenure && tenure <= r.end;
  var ctx = { s: s, r: r, months: months, mix: mix, P: P, pch: pch };
  /* changes measured in this range: they feed What Went Well and the Changes That Paid Off section */
  var chg;
  try { chg = pcReport_(r, view, tierFilter); }
  catch (eC) { chg = { error: pcAuthErr_(eC) ? 'drive' : prClean_(String((eC && eC.message) || eC), 200), stats: { all: 0, measured: 0, wins: 0, inc: 0, saved: 0, early: 0 }, wins: [], list: [] }; }
  ctx.changeWins = pcReasonWins_(chg);
  ctx.measuredEv = {};
  (chg.list || []).forEach(function (b) { if (b.r && b.r.st === 'measured') (b.ev || []).forEach(function (id) { ctx.measuredEv[id] = 1; }); });
  var F = prFindings_(view, ctx);

  var inRangeEvents = events.filter(function (e) {
    return (e.date >= r.start && e.date <= r.end) || (e.date >= r.cmpStart && e.date <= r.cmpEnd);
  }).filter(function (e) {
    return e.acct === 'all' || view.some(function (a) { return a.id === e.acct; });
  }).map(function (e) {
    var a = null; ok.forEach(function (x) { if (x.id === e.acct) a = x; });
    return { id: e.id, date: e.date, dateLabel: prLabel_(e.date, e.date), acct: e.acct, community: a ? a.name : 'All communities', text: e.text, cat: e.cat || pcGuessCat_(e.text), camp: e.camp || '' };
  }).sort(function (x, y) { return x.date < y.date ? -1 : 1; });

  var reasons = prReasons_(view, ctx, events);
  var tiles = prTiles_(P, pch, s);
  var copy = prCopyText_(P, pch, r, s, view, F, tenureInRange, tenure);
  copy.changes = pcCopy_(chg);

  var communities = view.map(function (a) {
    return {
      id: a.id, name: a.name, tier: a.tier, tierAuto: a.tierAuto, tierSet: a.tierSet,
      status: a.status, statusLabel: PR_STATUS_LABEL[a.status],
      cur: prRound_(a.cur), cmp: prRound_(a.cmp), chg: prRound_(a.chg),
      drivers: a.drivers.map(function (d) { return { k: d.k, text: d.text, good: !!d.good, bad: !!d.bad }; }),
      camps: a.camps.slice(0, 40).map(function (k) { return { id: k.id, name: k.name, type: k.type, typeLabel: k.typeLabel, status: k.status, cur: prRound_(k.cur), cmp: prRound_(k.cmp) }; }),
      months: a.months.map(function (m) {
        return { cur: m.cur ? { m: m.cur.m, spend: Math.round(m.cur.spend * 100) / 100, conv: Math.round(m.cur.conv * 100) / 100, partial: m.cur.partial } : null,
                 cmp: m.cmp ? { m: m.cmp.m, spend: Math.round(m.cmp.spend * 100) / 100, conv: Math.round(m.cmp.conv * 100) / 100, partial: m.cmp.partial } : null };
      }),
      note: notes[a.id] || null,
      events: inRangeEvents.filter(function (e) { return e.acct === a.id; }),
      warn: a.warn
    };
  });
  communities.sort(function (x, y) { return y.cur.spend - x.cur.spend; });

  var movers = null;
  if (view.length >= 4) {
    var mv = view.map(function (a) { return { acct: a.id, name: a.name, delta: Math.round((a.cur.conv - a.cmp.conv) * 10) / 10, cur: Math.round(a.cur.conv * 10) / 10, cmp: Math.round(a.cmp.conv * 10) / 10 }; })
      .filter(function (x) { return Math.abs(x.delta) >= 3; });
    var up = mv.filter(function (x) { return x.delta > 0; }).sort(function (x, y) { return y.delta - x.delta; }).slice(0, 4);
    var down = mv.filter(function (x) { return x.delta < 0; }).sort(function (x, y) { return x.delta - y.delta; }).slice(0, 3);
    if (up.length + down.length >= 3) movers = { up: up, down: down };
  }

  return {
    ok: true,
    range: r,
    meta: {
      generated: prNow_(), title: s.title, ownerName: s.ownerName, ownerRole: s.ownerRole,
      tenureStart: tenure, tenureLabel: tenure ? PR_MONTH[+tenure.slice(5, 7) - 1] + ' ' + (+tenure.slice(8, 10)) + ', ' + tenure.slice(0, 4) : '',
      tenureMonth: tenure ? tenure.slice(0, 7) : '', tenureInRange: tenureInRange,
      primary: s.primary, targetCpa: Number(s.targetCpa) || 0, tier: tierFilter, tierLabel: tierLabel, tierNames: s.tierNames,
      communityCount: view.length, totalCommunities: ok.length, failed: failed, warnings: warnings.slice(0, 20),
      isAdmin: prIsAdmin_(s), thresholds: { minSpend: s.minSpend, minConv: s.minConv, zeroConvSpend: s.zeroConvSpend }
    },
    totals: { cur: prRound_(P.cur), cmp: prRound_(P.cmp), chg: prRound_(pch) },
    tiles: tiles,
    headline: copy.headline,
    copy: copy,
    months: months.map(function (m) { return { cur: prRound_(m.cur), cmp: prRound_(m.cmp) }; }),
    mix: mix, device: dev, tiers: tiers, status: status,
    communities: communities,
    movers: movers,
    quarters: prQuarters_(months),
    wins: F.wins, glance: F.glance, limits: F.limits, recs: F.recs, zeroCamps: F.zeroCamps,
    beforeAfter: prBeforeAfter_(months, tenure, r),
    milestone: pcMilestone_(s, r),
    changes: chg,
    events: inRangeEvents,
    reasons: reasons
  };
}

function prTiles_(P, ch, s) {
  var a = P.cur, b = P.cmp;
  function tile(key, label, cur, cmp, chg, fmt, fav) {
    var f = fav === 0 || chg === null ? null : (chg * fav > 0.0005 ? true : (chg * fav < -0.0005 ? false : null));
    return { key: key, label: label, cur: cur, cmp: cmp, chg: chg, fav: f, curText: fmt(cur), cmpText: fmt(cmp), chgText: prUpDown_(chg) };
  }
  var out = [
    tile('spend', 'Ad spend', a.spend, b.spend, ch.spend, prMoney_, 0),
    tile('conv', 'Conversions', a.conv, b.conv, ch.conv, prInt_, 1)
  ];
  if (s.primary === 'cpv' && (a.value > 0 || b.value > 0)) out.push(tile('cpv', 'Cost / conv. value', a.cpv, b.cpv, ch.cpv, function (v) { return v === null ? 'n/a' : (v < 10 ? v.toFixed(2) : prCommas_(v)); }, -1));
  else out.push(tile('cpa', 'Cost per conversion', a.cpa, b.cpa, ch.cpa, prMoney_, -1));
  out.push(tile('clicks', 'Clicks', a.clicks, b.clicks, ch.clicks, prInt_, 1));
  out.push(tile('ctr', 'Click-through rate', a.ctr, b.ctr, ch.ctr, prRate_, 1));
  out.push(tile('cvr', 'Conversion rate', a.cvr, b.cvr, ch.cvr, prRate_, 1));
  var tgt = Number(s.targetCpa) || 0;
  if (tgt > 0 && a.cpa !== null) {
    var gap = (a.cpa - tgt) / tgt;
    out[2].target = tgt;
    out[2].targetText = 'Target ' + prMoney_(tgt) + ' \u2013 ' + prPct_(gap) + (gap <= 0 ? ' under target' : ' over target');
  }
  return out;
}

function prHeadline_(P, ch) {
  var a = P.cur;
  if (ch.conv !== null && ch.conv >= 0.03 && ch.cpa !== null && ch.cpa <= -0.03) return 'Our ads delivered ' + prInt_(a.conv) + ' conversions, up ' + prPct_(ch.conv) + ', while cost per conversion fell ' + prPct_(ch.cpa) + '.';
  if (ch.spend !== null && ch.spend <= 0 && ch.conv !== null && ch.conv >= 0.03) return 'We spent ' + (ch.spend < -0.005 ? prPct_(ch.spend) + ' less' : 'about the same') + ' and delivered ' + prPct_(ch.conv) + ' more conversions.';
  if (ch.conv !== null && ch.conv >= 0.03) return 'Conversions grew ' + prPct_(ch.conv) + ' to ' + prInt_(a.conv) + '.';
  if (ch.cpa !== null && ch.cpa <= -0.03) return 'Cost per conversion improved ' + prPct_(ch.cpa) + ' to ' + prMoney_(a.cpa) + '.';
  if (ch.cvr !== null && ch.cvr >= 0.03) return 'More clicks turned into conversions, with conversion rate up ' + prPct_(ch.cvr) + '.';
  return 'Our ads delivered ' + prInt_(a.conv) + ' conversions on ' + prMoney_(a.spend) + ' of ad spend.';
}

function prCopyText_(P, ch, r, s, view, F, tenureInRange, tenure) {
  var a = P.cur, b = P.cmp;
  var lede = 'This review compares ' + r.curLabel + ' with ' + r.cmpLabel + ' across ' + view.length + (view.length === 1 ? ' community.' : ' communities.');
  var spend = 'Ad spend was ' + prMoney_(a.spend) + ', ' + prUpDown_(ch.spend) + ' from ' + prMoney_(b.spend) + '.';
  if (a.per1k !== null && b.per1k !== null) spend += ' Every $1,000 produced ' + a.per1k.toFixed(1) + ' conversions, compared with ' + b.per1k.toFixed(1) + '.';
  return {
    headline: prHeadline_(P, ch),
    lede: lede,
    spend: spend,
    wins: F.wins.length ? 'A few areas performed strongly across the portfolio.' : 'No area cleared the thresholds for a standout result in this range. A longer range or a different comparison may show more.',
    limits: F.limits.length ? 'These are the areas where spend did not produce the results we expected, with what drove each one and the next step.' : 'No community crossed the limited-results thresholds in this range.',
    recs: 'Where we can improve next, ranked by the spend or results at stake.'
  };
}

function prBeforeAfter_(months, tenure, r) {
  if (!tenure) return null;
  var tm = tenure.slice(0, 7), before = [], after = [], yb = [0, 0, 0], ya = [0, 0, 0];
  months.forEach(function (m) {
    if (!m.cur || m.cur.partial) return;
    var full = m.cmp && !m.cmp.partial;
    if (m.cur.m < tm) { before.push(m.cur); yb[2]++; if (full) { yb[0] += m.cur.conv; yb[1] += m.cmp.conv; } else yb[2] = -999; }
    else { after.push(m.cur); ya[2]++; if (full) { ya[0] += m.cur.conv; ya[1] += m.cmp.conv; } else ya[2] = -999; }
  });
  if (!before.length || !after.length) return null;
  function avg(list) {
    var t = prZero_(); list.forEach(function (x) { prAddM_(t, x); });
    prDerive_(t);
    return { months: list.length, label: prMonthSpan_(list[0].m, list[list.length - 1].m),
      spend: t.spend / list.length, conv: t.conv / list.length, clicks: t.clicks / list.length, cpa: t.cpa, cvr: t.cvr };
  }
  var B = avg(before), A = avg(after);
  var idx = yb[2] > 0 && ya[2] > 0 && yb[1] >= 5 && ya[1] >= 5 ? { before: yb[0] / yb[1], after: ya[0] / ya[1] } : null;
  return { before: prRound_(B), after: prRound_(A), chg: { conv: prChg_(A.conv, B.conv), cpa: prChg_(A.cpa, B.cpa), spend: prChg_(A.spend, B.spend), cvr: prChg_(A.cvr, B.cvr) }, idx: idx ? prRound_(idx) : null };
}

function prQuarters_(months) {
  var map = {}, order = [];
  months.forEach(function (m) {
    if (!m.cur) return;
    var q = Math.floor((+m.cur.m.slice(5, 7) - 1) / 3) + 1, k = m.cur.m.slice(0, 4) + 'Q' + q;
    var o = map[k];
    if (!o) { o = map[k] = { label: 'Q' + q + ' ' + m.cur.m.slice(0, 4), cur: prZero_(), cmp: prZero_(), n: 0, partial: false }; order.push(k); }
    o.n++;
    prAddM_(o.cur, m.cur);
    if (m.cur.partial) o.partial = true;
    if (m.cmp) { prAddM_(o.cmp, m.cmp); if (m.cmp.partial) o.partial = true; } else o.partial = true;
  });
  if (order.length < 2) return null;
  return order.map(function (k) {
    var o = map[k];
    if (o.n < 3) o.partial = true;
    prDerive_(o.cur); prDerive_(o.cmp);
    return { label: o.label, partial: o.partial, cur: prRound_(o.cur), cmp: prRound_(o.cmp), chg: prRound_(prChgs_(o.cur, o.cmp)) };
  });
}

/* ============================ reasons ============================ */
/* Each reason is built only from facts in the data or the Context log.
   Reasons for limited results describe what the numbers show. They never
   say who did or did not do something, and never guess at causes. */
function prMonSum_(o, from, to) {
  var t = [0, 0, 0];
  for (var k in o.mon) { if (k >= from && k <= to) { t[0] += o.mon[k][0]; t[1] += o.mon[k][1]; t[2] += o.mon[k][2]; } }
  return t;
}
function prFirstLast_(o) {
  var ks = Object.keys(o.mon).filter(function (k) { return o.mon[k][0] >= 1; }).sort();
  return ks.length ? { first: ks[0], last: ks[ks.length - 1] } : null;
}
function prReasonText_(list) { return list.filter(function (x) { return !!x; }).join(' '); }

function prReasons_(view, ctx, events) {
  var s = ctx.s, r = ctx.r, pc = ctx.P.cur, pp = ctx.P.cmp, ch = ctx.pch;
  var avg = pc.cpa, avgP = pp.cpa, cmpWord = /^\d{4}$/.test(r.cmpName) ? r.cmpName : 'the comparison period';
  var startM = r.start.slice(0, 7), endM = r.end.slice(0, 7);
  var lastFull = null;
  ctx.months.forEach(function (m) { if (m.cur && !m.cur.partial) lastFull = m.cur.m; });
  var W = [], L = [];
  function names(list) { return prList_(list.map(function (x) { return x.name; })); }

  /* campaigns launched, stopped and paused, from the campaign by month data */
  var launched = [], stopped = [];
  view.forEach(function (c) {
    var cur = c.cmon_cur || {}, cmp = c.cmon_cmp || {};
    var ids = {};
    Object.keys(cur).forEach(function (k) { ids[k] = 1; });
    Object.keys(cmp).forEach(function (k) { ids[k] = 1; });
    Object.keys(ids).forEach(function (id) {
      var a = cur[id], b = cmp[id];
      var aT = a ? prMonSum_(a, '0000', '9999') : [0, 0, 0], bT = b ? prMonSum_(b, '0000', '9999') : [0, 0, 0];
      var info = a || b, fl = a ? prFirstLast_(a) : null;
      var base = { acct: c.id, community: c.name, name: info.name, type: info.type, typeLabel: PR_TYPES[info.type] || 'Other' };
      if (bT[0] < 1 && aT[0] >= 50 && fl) {
        launched.push(prMerge_(base, { month: fl.first, mid: fl.first > startM, spend: aT[0], clicks: aT[1], conv: aT[2], cpa: aT[2] >= 0.5 ? aT[0] / aT[2] : null }));
      }
      var stoppedMid = fl && aT[0] >= s.zeroConvSpend && lastFull && fl.last < lastFull && fl.last < endM;
      var gone = bT[0] >= s.zeroConvSpend && aT[0] < bT[0] * 0.1;
      if (gone || stoppedMid) {
        var refSpend = gone ? bT[0] : aT[0], refConv = gone ? bT[2] : aT[2];
        stopped.push(prMerge_(base, { mid: !!stoppedMid && !gone, month: stoppedMid ? fl.last : null, spend: refSpend, conv: refConv, cpa: refConv >= 0.5 ? refSpend / refConv : null }));
      }
    });
  });

  /* ---------- what went well ---------- */
  var goodLaunch = launched.filter(function (x) { return x.conv >= s.minConv && (avg === null || x.cpa === null || x.cpa <= avg * 1.15); })
    .sort(function (x, y) { return y.conv - x.conv; });
  if (goodLaunch.length) {
    var gc = prSum_(goodLaunch, function (x) { return x.conv; }), gs = prSum_(goodLaunch, function (x) { return x.spend; });
    W.push({ k: 'w-launch', title: goodLaunch.length === 1 ? 'A new campaign added efficient results' : 'New campaigns added efficient results',
      detail: prReasonText_([
        goodLaunch.length + (goodLaunch.length === 1 ? ' campaign that was not running in ' : ' campaigns that were not running in ') + cmpWord + ' started during this period and produced ' + prInt_(gc) + ' conversions on ' + prMoney_(gs) + ' of spend' + (gc >= 0.5 ? ', or ' + prMoney_(gs / gc) + ' each' : '') + '.',
        avg !== null ? 'The portfolio average was ' + prMoney_(avg) + ' per conversion.' : ''
      ]),
      evidence: goodLaunch.slice(0, 5).map(function (x) { return x.name + ' at ' + x.community + ': started ' + prMonthName_(x.month) + ', ' + prInt_(x.conv) + ' conversions' + (x.cpa !== null ? ' at ' + prMoney_(x.cpa) + ' each' : '') + '.'; }),
      accts: goodLaunch.map(function (x) { return x.acct; }), impactText: prInt_(gc) + ' conversions from new campaigns', score: gc });
  }
  var weakStop = stopped.filter(function (x) { return x.conv < 0.5 || (avgP !== null && x.cpa !== null && x.cpa >= avgP * 1.5); })
    .sort(function (x, y) { return y.spend - x.spend; });
  if (weakStop.length) {
    var ws = prSum_(weakStop, function (x) { return x.spend; }), wc = prSum_(weakStop, function (x) { return x.conv; });
    W.push({ k: 'w-stop', title: 'Budget moved away from campaigns that were not converting',
      detail: prReasonText_([
        weakStop.length + (weakStop.length === 1 ? ' campaign' : ' campaigns') + ' with weak results ' + (weakStop.length === 1 ? 'is' : 'are') + ' no longer running.',
        'Together they had spent ' + prMoney_(ws) + ' for ' + prInt_(wc) + ' conversions' + (wc >= 0.5 ? ' (' + prMoney_(ws / wc) + ' each)' : '') + (avgP !== null ? ', against an average of ' + prMoney_(avgP) + ' in ' + cmpWord : '') + '.',
        'That budget is now available to campaigns that convert.'
      ]),
      evidence: weakStop.slice(0, 5).map(function (x) { return x.name + ' at ' + x.community + ': ' + prMoney_(x.spend) + ' for ' + prInt_(x.conv) + ' conversions' + (x.month ? ', last ran ' + prMonthName_(x.month) : ', ran in ' + cmpWord) + '.'; }),
      accts: weakStop.map(function (x) { return x.acct; }), impactText: prMoney_(ws) + ' moved off low-converting campaigns', score: avg ? ws / avg * 0.8 : ws / 40 });
  }
  var cpcDn = view.filter(function (c) { return c.cur.clicks >= 100 && c.chg.cpc !== null && c.chg.cpc <= -0.10; }).sort(function (x, y) { return x.chg.cpc - y.chg.cpc; });
  if (cpcDn.length) {
    var saved = prSum_(cpcDn, function (c) { return (c.cmp.cpc - c.cur.cpc) * c.cur.clicks; });
    W.push({ k: 'w-cpc', title: 'Clicks cost less, so the budget went further',
      detail: prReasonText_([
        'Average cost per click fell at ' + cpcDn.length + (cpcDn.length === 1 ? ' community.' : ' communities.'),
        'At the earlier click prices, this period\u2019s clicks there would have cost about ' + prMoney_(saved) + ' more.'
      ]),
      evidence: cpcDn.slice(0, 5).map(function (c) { return c.name + ': ' + prMoney_(c.cmp.cpc) + ' to ' + prMoney_(c.cur.cpc) + ' per click.'; }),
      accts: cpcDn.map(function (c) { return c.id; }), impactText: 'About ' + prMoney_(saved) + ' of click value gained', score: avg ? saved / avg : saved / 40 });
  }
  var cvrUp = view.filter(function (c) { return c.cur.clicks >= 100 && c.cmp.conv >= 0.5 && c.chg.cvr !== null && c.chg.cvr >= 0.10; }).sort(function (x, y) { return y.chg.cvr - x.chg.cvr; });
  if (cvrUp.length) {
    var extraC = prSum_(cvrUp, function (c) { return (c.cur.cvr - c.cmp.cvr) * c.cur.clicks; });
    W.push({ k: 'w-cvr', title: 'More clicks turned into leads',
      detail: prReasonText_([
        'Conversion rate rose at ' + cvrUp.length + (cvrUp.length === 1 ? ' community' : ' communities') + ', so the same traffic produced more tours, calls and applications.',
        'At the earlier rates, those clicks would have produced about ' + prInt_(extraC) + ' fewer conversions.'
      ]),
      evidence: cvrUp.slice(0, 5).map(function (c) { return c.name + ': ' + prRate_(c.cmp.cvr) + ' to ' + prRate_(c.cur.cvr) + '.'; }),
      accts: cvrUp.map(function (c) { return c.id; }), impactText: 'About ' + prInt_(extraC) + ' extra conversions', score: extraC });
  }
  var ctrUp = view.filter(function (c) { return c.cur.impr >= 5000 && c.chg.ctr !== null && c.chg.ctr >= 0.10; }).sort(function (x, y) { return y.chg.ctr - x.chg.ctr; });
  if (ctrUp.length) {
    var extraK = prSum_(ctrUp, function (c) { return (c.cur.ctr - c.cmp.ctr) * c.cur.impr; });
    W.push({ k: 'w-ctr', title: 'Ads earned more clicks from the same views',
      detail: prReasonText_([
        'Click-through rate rose at ' + ctrUp.length + (ctrUp.length === 1 ? ' community' : ' communities') + ', a sign the ads matched what searchers wanted.',
        'That added about ' + prInt_(extraK) + ' clicks over the earlier rates.'
      ]),
      evidence: ctrUp.slice(0, 5).map(function (c) { return c.name + ': ' + prRate_(c.cmp.ctr) + ' to ' + prRate_(c.cur.ctr) + '.'; }),
      accts: ctrUp.map(function (c) { return c.id; }), impactText: 'About ' + prInt_(extraK) + ' extra clicks', score: extraK * (pc.cvr || 0.05) });
  }
  ctx.mix.forEach(function (t) {
    var gain = t.curShare - t.cmpShare;
    if (gain >= 0.05 && t.cur.conv >= 10 && avg !== null && t.cur.cpa !== null && t.cur.cpa <= avg * 0.9) {
      W.push({ k: 'w-mix-' + t.type, title: 'More budget went to ' + t.label + ', which converts efficiently',
        detail: prReasonText_([
          t.label + ' grew from ' + prShare_(t.cmpShare) + ' to ' + prShare_(t.curShare) + ' of spend.',
          'It produced ' + prInt_(t.cur.conv) + ' conversions at ' + prMoney_(t.cur.cpa) + ' each, below the portfolio average of ' + prMoney_(avg) + '.'
        ]),
        evidence: [t.label + ' spend: ' + prMoney_(t.cmp.spend) + ' in ' + cmpWord + ', ' + prMoney_(t.cur.spend) + ' this period.'],
        accts: [], impactText: prInt_(t.cur.conv) + ' conversions from ' + t.label, score: gain * pc.spend / t.cur.cpa * 0.6 });
    }
  });
  var grew = view.filter(function (c) { return c.cmp.spend >= 1 && c.cur.spend - c.cmp.spend >= 300 && c.cur.conv >= s.minConv && avg !== null && c.cur.cpa !== null && c.cur.cpa <= avg; })
    .sort(function (x, y) { return (y.cur.spend - y.cmp.spend) - (x.cur.spend - x.cmp.spend); });
  if (grew.length >= 2) {
    var add = prSum_(grew, function (c) { return c.cur.spend - c.cmp.spend; });
    W.push({ k: 'w-alloc', title: 'Budget grew where it converts best',
      detail: prReasonText_([
        'Spend rose by ' + prMoney_(add) + ' across ' + grew.length + ' communities that convert at or below the portfolio average of ' + prMoney_(avg) + '.',
        'Added budget there turned into conversions at a good cost.'
      ]),
      evidence: grew.slice(0, 5).map(function (c) { return c.name + ': spend ' + prMoney_(c.cmp.spend) + ' to ' + prMoney_(c.cur.spend) + ', ' + prMoney_(c.cur.cpa) + ' per conversion.'; }),
      accts: grew.map(function (c) { return c.id; }), impactText: prMoney_(add) + ' added to efficient communities', score: add / avg * 0.5 });
  }
  var newC = view.filter(function (c) { return c.status === 'new' && c.cur.conv >= s.minConv; });
  if (newC.length) {
    var nc = prSum_(newC, function (c) { return c.cur.conv; });
    W.push({ k: 'w-newcomm', title: newC.length === 1 ? 'A community started advertising' : 'New communities started advertising',
      detail: names(newC) + (newC.length === 1 ? ' was' : ' were') + ' not running ads in ' + cmpWord + ' and added ' + prInt_(nc) + ' conversions this period.',
      evidence: newC.map(function (c) { return c.name + ': ' + prInt_(c.cur.conv) + ' conversions on ' + prMoney_(c.cur.spend) + '.'; }),
      accts: newC.map(function (c) { return c.id; }), impactText: prInt_(nc) + ' conversions from new communities', score: nc });
  }
  /* logged actions followed by better results, measured against the same months last year */
  (events || []).forEach(function (e) {
    if (e.date < r.start || e.date > r.end) return;
    if (ctx.measuredEv && ctx.measuredEv[e.id]) return;
    var em = e.date.slice(0, 7), rows;
    if (e.acct === 'all') rows = ctx.months;
    else { var c0 = null; view.forEach(function (c) { if (c.id === e.acct) c0 = c; }); if (!c0) return; rows = c0.months || []; }
    var bc = 0, bp = 0, ac = 0, ap = 0, na = 0, nb = 0;
    rows.forEach(function (m) {
      if (!m.cur || !m.cmp || m.cur.partial || m.cmp.partial) return;
      if (m.cur.m < em) { bc += m.cur.conv; bp += m.cmp.conv; nb++; }
      else if (m.cur.m > em) { ac += m.cur.conv; ap += m.cmp.conv; na++; }
    });
    if (nb < 1 || na < 2 || bp < 5 || ap < 5) return;
    var ib = bc / bp, ia = ac / ap;
    if (ia < ib * 1.12 || ia <= 1) return;
    var extra = (ia - ib) * ap, who = e.acct === 'all' ? 'the portfolio' : (function () { var n = ''; view.forEach(function (c) { if (c.id === e.acct) n = c.name; }); return n; })();
    W.push({ k: 'w-ev-' + e.id, title: 'Results improved after: ' + prClean_(e.text, 80),
      detail: prReasonText_([
        'This change was logged for ' + who + ' in ' + prMonthName_(em) + '.',
        'In the months after it, conversions ran at ' + prShare_(ia) + ' of the same months in ' + cmpWord + ', compared with ' + prShare_(ib) + ' in the months before it.'
      ]),
      evidence: [prLabel_(e.date, e.date) + ': ' + prClean_(e.text, 200), 'Before: ' + prInt_(bc) + ' conversions against ' + prInt_(bp) + ' in ' + cmpWord + ' (' + nb + (nb === 1 ? ' month).' : ' months).'), 'After: ' + prInt_(ac) + ' conversions against ' + prInt_(ap) + ' (' + na + ' months).'],
      accts: e.acct === 'all' ? [] : [e.acct], impactText: 'About ' + prInt_(extra) + ' extra conversions after the change', score: extra * 1.2 });
  });
  if (pc.is !== null && pp.is !== null && pc.is !== undefined && pp.is !== undefined && pc.is - pp.is >= 0.05) {
    W.push({ k: 'w-is', title: 'Ads showed for more of the searches that matter',
      detail: 'Search impression share rose from ' + prShare_(pp.is) + ' to ' + prShare_(pc.is) + ', weighted by spend, so the ads appeared for more of the searches they were eligible for.',
      evidence: ['Lost to budget: ' + prShare_(pp.isB) + ' to ' + prShare_(pc.isB) + '.', 'Lost to ad rank: ' + prShare_(pp.isR) + ' to ' + prShare_(pc.isR) + '.'],
      accts: [], impactText: '', score: (pc.is - pp.is) * pc.clicks * (pc.cvr || 0.05) });
  }

  /* ---------- what drove the limited results: facts only ---------- */
  if (ch.clicks !== null && ch.cvr !== null && ch.clicks >= 0.25 && ch.cvr <= -0.08) {
    var surge = view.filter(function (c) { return c.cur.clicks - c.cmp.clicks > 0; }).sort(function (x, y) { return (y.cur.clicks - y.cmp.clicks) - (x.cur.clicks - x.cmp.clicks); }).slice(0, 4);
    var addK = prSum_(surge, function (c) { return c.cur.clicks - c.cmp.clicks; });
    L.push({ k: 'l-volume', title: 'Click volume grew faster than conversions',
      detail: prReasonText_([
        'Clicks rose ' + prPct_(ch.clicks) + ' while conversions ' + (ch.conv !== null && ch.conv >= 0 ? 'rose ' : 'moved ') + prPct_(ch.conv) + ', so the conversion rate moved from ' + prRate_(pp.cvr) + ' to ' + prRate_(pc.cvr) + '.',
        surge.length ? 'Most of the added clicks came from ' + names(surge) + ', ' + prInt_(addK) + ' clicks between them.' : ''
      ]),
      evidence: surge.map(function (c) { return c.name + ': ' + prInt_(c.cmp.clicks) + ' to ' + prInt_(c.cur.clicks) + ' clicks, conversion rate ' + prRate_(c.cmp.cvr) + ' to ' + prRate_(c.cur.cvr) + '.'; }),
      accts: surge.map(function (c) { return c.id; }), impactText: 'Conversion rate ' + prRate_(pp.cvr) + ' to ' + prRate_(pc.cvr), score: (pp.cvr - pc.cvr) * pc.clicks });
  } else {
    var cvrDn = view.filter(function (c) { return c.cur.clicks >= 100 && c.chg.cvr !== null && c.chg.cvr <= -0.15 && !c.drivers.some(function (d) { return d.k === 'track'; }); }).sort(function (x, y) { return x.chg.cvr - y.chg.cvr; });
    if (cvrDn.length) {
      var lostC = prSum_(cvrDn, function (c) { return (c.cmp.cvr - c.cur.cvr) * c.cur.clicks; });
      L.push({ k: 'l-cvr', title: 'Fewer clicks turned into conversions at some communities',
        detail: 'Conversion rate was lower at ' + cvrDn.length + (cvrDn.length === 1 ? ' community' : ' communities') + '. At the earlier rates, those clicks would have produced about ' + prInt_(lostC) + ' more conversions.',
        evidence: cvrDn.slice(0, 5).map(function (c) { return c.name + ': ' + prRate_(c.cmp.cvr) + ' to ' + prRate_(c.cur.cvr) + '.'; }),
        accts: cvrDn.map(function (c) { return c.id; }), impactText: 'About ' + prInt_(lostC) + ' conversions', score: lostC });
    }
  }
  var trk = view.filter(function (c) { return c.drivers.some(function (d) { return d.k === 'track'; }); });
  if (trk.length) {
    var tl = prSum_(trk, function (c) { return Math.max(0, c.cmp.conv - c.cur.conv); });
    L.push({ k: 'l-measure', title: 'A measurement pattern, not a drop in demand',
      detail: prReasonText_([
        'At ' + names(trk) + ', recorded conversions per click fell sharply from one month to the next while clicks held steady.',
        'That pattern usually reflects a change in how conversions are recorded rather than fewer people reaching out.',
        'Confirming the conversion setup will show the true count.'
      ]),
      evidence: trk.map(function (c) { var d = c.drivers.filter(function (x) { return x.k === 'track'; })[0]; return c.name + ': ' + d.text.split('. ')[0] + '.'; }),
      accts: trk.map(function (c) { return c.id; }), impactText: prInt_(tl) + ' fewer recorded conversions than ' + cmpWord, score: tl * 1.1 });
  }
  var cpcUp = view.filter(function (c) { return c.cur.clicks >= 100 && c.chg.cpc !== null && c.chg.cpc >= 0.15; }).sort(function (x, y) { return y.chg.cpc - x.chg.cpc; });
  if (cpcUp.length) {
    var more = prSum_(cpcUp, function (c) { return (c.cur.cpc - c.cmp.cpc) * c.cur.clicks; });
    L.push({ k: 'l-cpc', title: 'Click prices rose in some markets',
      detail: 'Average cost per click went up at ' + cpcUp.length + (cpcUp.length === 1 ? ' community' : ' communities') + '. The same clicks cost about ' + prMoney_(more) + ' more than they would have at the earlier prices.',
      evidence: cpcUp.slice(0, 5).map(function (c) { return c.name + ': ' + prMoney_(c.cmp.cpc) + ' to ' + prMoney_(c.cur.cpc) + ' per click.'; }),
      accts: cpcUp.map(function (c) { return c.id; }), impactText: 'About ' + prMoney_(more) + ' in higher click prices', score: avg ? more / avg : more / 40 });
  }
  var ended = view.filter(function (c) { return c.status === 'ended' && c.cmp.conv >= 1; });
  if (ended.length) {
    var ec = prSum_(ended, function (c) { return c.cmp.conv; });
    L.push({ k: 'l-ended', title: ended.length === 1 ? 'One community was not advertising this period' : 'Some communities were not advertising this period',
      detail: names(ended) + (ended.length === 1 ? ' ran ads in ' : ' ran ads in ') + cmpWord + ' and produced ' + prInt_(ec) + ' conversions then, with no ads running in this period. That lowers the portfolio total without reflecting how the running campaigns performed.',
      evidence: ended.map(function (c) { return c.name + ': ' + prInt_(c.cmp.conv) + ' conversions on ' + prMoney_(c.cmp.spend) + ' in ' + cmpWord + '.'; }),
      accts: ended.map(function (c) { return c.id; }), impactText: prInt_(ec) + ' conversions from communities not advertising now', score: ec });
  }
  var cut = view.filter(function (c) { return c.status !== 'ended' && c.cmp.spend >= s.minSpend && c.chg.spend !== null && c.chg.spend <= -0.20 && c.chg.conv !== null && c.chg.conv < 0; })
    .sort(function (x, y) { return (y.cmp.conv - y.cur.conv) - (x.cmp.conv - x.cur.conv); });
  if (cut.length) {
    var cl = prSum_(cut, function (c) { return c.cmp.conv - c.cur.conv; });
    L.push({ k: 'l-budget', title: 'Lower budgets at some communities',
      detail: 'Spend was lower at ' + cut.length + (cut.length === 1 ? ' community' : ' communities') + ', and conversions there moved with it.',
      evidence: cut.slice(0, 5).map(function (c) { return c.name + ': spend ' + prMoney_(c.cmp.spend) + ' to ' + prMoney_(c.cur.spend) + ', conversions ' + prInt_(c.cmp.conv) + ' to ' + prInt_(c.cur.conv) + '.'; }),
      accts: cut.map(function (c) { return c.id; }), impactText: prInt_(cl) + ' fewer conversions where budgets were lower', score: cl });
  }
  ctx.mix.forEach(function (t) {
    var gain = t.curShare - t.cmpShare;
    if (gain >= 0.08 && t.cur.spend >= s.minSpend && avg !== null && (t.cur.conv < 0.5 || (t.cur.cpa !== null && t.cur.cpa >= avg * 1.25))) {
      L.push({ k: 'l-mix-' + t.type, title: 'A larger share of spend went to ' + t.label,
        detail: t.label + ' grew from ' + prShare_(t.cmpShare) + ' to ' + prShare_(t.curShare) + ' of spend' + (t.cur.conv >= 0.5 ? ', at ' + prMoney_(t.cur.cpa) + ' per conversion against a portfolio average of ' + prMoney_(avg) + '.' : ', and recorded no conversions.') + ' Campaign types differ in how directly they produce leads.',
        evidence: [t.label + ' spend: ' + prMoney_(t.cmp.spend) + ' to ' + prMoney_(t.cur.spend) + '.'],
        accts: [], impactText: '', score: gain * pc.spend / (avg || 40) * 0.4 });
    }
  });
  var zc = [];
  view.forEach(function (c) { c.camps.forEach(function (k) { if (k.cur.spend >= s.zeroConvSpend && k.cur.conv < 0.5) zc.push({ acct: c.id, community: c.name, name: k.name, type: k.type, typeLabel: k.typeLabel, spend: k.cur.spend }); }); });
  if (zc.length) {
    var zt = prSum_(zc, function (z) { return z.spend; });
    var aw = zc.filter(function (z) { return z.type === 'DISPLAY' || z.type === 'VIDEO' || z.type === 'DEMAND_GEN' || z.type === 'DISCOVERY'; }).length;
    L.push({ k: 'l-zero', title: 'Some campaigns recorded no conversions',
      detail: prReasonText_([
        zc.length + (zc.length === 1 ? ' campaign' : ' campaigns') + ' spent ' + prMoney_(zt) + ' without a recorded conversion.',
        aw ? aw + ' of them ' + (aw === 1 ? 'is a Display, Video or Demand Gen campaign' : 'are Display, Video or Demand Gen campaigns') + ', which mostly build awareness and are not expected to convert directly.' : ''
      ]),
      evidence: zc.sort(function (x, y) { return y.spend - x.spend; }).slice(0, 5).map(function (z) { return z.name + ' at ' + z.community + ' (' + z.typeLabel + '): ' + prMoney_(z.spend) + '.'; }),
      accts: [], impactText: prMoney_(zt) + ' of spend', score: avg ? zt / avg * 0.6 : zt / 50 });
  }
  if (pc.is !== null && pp.is !== null && pc.is !== undefined && pp.is !== undefined && pp.is - pc.is >= 0.05) {
    L.push({ k: 'l-is', title: 'Ads showed for a smaller share of searches',
      detail: 'Search impression share moved from ' + prShare_(pp.is) + ' to ' + prShare_(pc.is) + ', weighted by spend. Lost to budget moved from ' + prShare_(pp.isB) + ' to ' + prShare_(pc.isB) + ', and lost to ad rank from ' + prShare_(pp.isR) + ' to ' + prShare_(pc.isR) + '.',
      evidence: [], accts: [], impactText: '', score: (pp.is - pc.is) * pc.clicks * (pc.cvr || 0.05) });
  }

  (ctx.changeWins || []).forEach(function (x) { W.push(x); });
  W.sort(function (x, y) { return y.score - x.score; });
  L.sort(function (x, y) { return y.score - x.score; });
  function trimR(x) { return { k: x.k, title: x.title, detail: x.detail, evidence: x.evidence || [], accts: x.accts || [], impactText: x.impactText || '' }; }
  return { wins: W.slice(0, 8).map(trimR), limits: L.slice(0, 8).map(trimR), source: 'data' };
}
function prMerge_(a, b) { var o = {}, k; for (k in a) o[k] = a[k]; for (k in b) o[k] = b[k]; return o; }

/* ============================ findings ============================ */
function prFindings_(view, ctx) {
  var s = ctx.s, P = ctx.P, pc = P.cur, pp = P.cmp, ch = ctx.pch;
  var wins = [], limits = [], recs = [];

  /* ---- what went well: portfolio ---- */
  var lean = false;
  if (ch.conv !== null && ch.conv >= 0.03 && ch.spend !== null && ch.spend <= 0.01) {
    lean = true;
    wins.push({ k: 'p-lean', scope: 'Portfolio', title: 'More results from a leaner budget', metric: '+' + prPct_(ch.conv), metricLabel: 'conversions',
      detail: (ch.spend < -0.005 ? 'Spend was down ' + prPct_(ch.spend) : 'Spend held flat') + ' while conversions rose ' + prPct_(ch.conv) + ', from ' + prInt_(pp.conv) + ' to ' + prInt_(pc.conv) + '.', score: 60 + ch.conv * 100 });
  } else if (ch.conv !== null && ch.spend !== null && ch.conv >= 0.05 && ch.conv > ch.spend + 0.05) {
    lean = true;
    wins.push({ k: 'p-faster', scope: 'Portfolio', title: 'Results grew faster than spend', metric: '+' + prPct_(ch.conv), metricLabel: 'conversions',
      detail: 'Conversions rose ' + prPct_(ch.conv) + ' on ' + prPct_(ch.spend) + ' more spend, from ' + prInt_(pp.conv) + ' to ' + prInt_(pc.conv) + '.', score: 50 + (ch.conv - ch.spend) * 100 });
  }
  if (!lean && ch.conv !== null && ch.conv >= 0.03) wins.push({ k: 'p-conv', scope: 'Portfolio', title: 'Conversions grew ' + prPct_(ch.conv), metric: prInt_(pc.conv), metricLabel: 'conversions', detail: prInt_(pc.conv) + ' conversions, compared with ' + prInt_(pp.conv) + '.', score: ch.conv * 110 });
  if (ch.cpa !== null && ch.cpa <= -0.03) wins.push({ k: 'p-cpa', scope: 'Portfolio', title: 'Cost per conversion fell ' + prPct_(ch.cpa), metric: prMoney_(pc.cpa), metricLabel: 'per conversion', detail: 'Each conversion cost ' + prMoney_(pc.cpa) + ', compared with ' + prMoney_(pp.cpa) + '.', score: -ch.cpa * 120 });
  if (ch.cvr !== null && ch.cvr >= 0.03 && pc.clicks >= 200) wins.push({ k: 'p-cvr', scope: 'Portfolio', title: 'More clicks turned into conversions', metric: prRate_(pc.cvr), metricLabel: 'conversion rate', detail: 'Conversion rate rose from ' + prRate_(pp.cvr) + ' to ' + prRate_(pc.cvr) + '.', score: ch.cvr * 80 });
  if (ch.ctr !== null && ch.ctr >= 0.03 && pc.impr >= 5000) wins.push({ k: 'p-ctr', scope: 'Portfolio', title: 'Ads earned more clicks per impression', metric: prRate_(pc.ctr), metricLabel: 'click-through rate', detail: 'Click-through rate rose from ' + prRate_(pp.ctr) + ' to ' + prRate_(pc.ctr) + '.', score: ch.ctr * 60 });
  if (ch.cpc !== null && ch.cpc <= -0.03 && pc.clicks >= 200) wins.push({ k: 'p-cpc', scope: 'Portfolio', title: 'Clicks cost less', metric: prMoney_(pc.cpc), metricLabel: 'per click', detail: 'Average cost per click fell from ' + prMoney_(pp.cpc) + ' to ' + prMoney_(pc.cpc) + '.', score: -ch.cpc * 60 });
  if (ch.clicks !== null && ch.clicks >= 0.05) wins.push({ k: 'p-clicks', scope: 'Portfolio', title: 'More people clicked through', metric: prInt_(pc.clicks), metricLabel: 'clicks', detail: 'Clicks grew ' + prPct_(ch.clicks) + ' to ' + prInt_(pc.clicks) + '.', score: ch.clicks * 40 });

  /* ---- what went well: communities ---- */
  view.forEach(function (c) {
    var a = c.cur, b = c.cmp, cc = c.chg;
    if (c.status === 'improved' && a.conv >= s.minConv) {
      var upConv = cc.conv !== null && cc.conv >= 0.10, dnCpa = cc.cpa !== null && cc.cpa <= -0.10 && b.conv >= s.minConv;
      var detail, metric, metricLabel;
      if (upConv && dnCpa) { detail = 'Conversions up ' + prPct_(cc.conv) + ' to ' + prInt_(a.conv) + ', and each one cost ' + prPct_(cc.cpa) + ' less (' + prMoney_(a.cpa) + ').'; metric = '+' + prPct_(cc.conv); metricLabel = 'conversions'; }
      else if (upConv) { detail = 'Conversions up ' + prPct_(cc.conv) + ' to ' + prInt_(a.conv) + ', from ' + prInt_(b.conv) + '.'; metric = '+' + prPct_(cc.conv); metricLabel = 'conversions'; }
      else { detail = 'Cost per conversion down ' + prPct_(cc.cpa) + ' to ' + prMoney_(a.cpa) + (Math.abs(cc.conv || 0) < 0.10 ? ' on similar volume.' : '.'); metric = prMoney_(a.cpa); metricLabel = 'per conversion'; }
      var why = c.drivers.filter(function (d) { return d.good; }).slice(0, 2).map(function (d) { return d.text; });
      var score = 100 * (a.conv - b.conv) / Math.max(1, pp.conv) + 40 * Math.max(0, -(cc.cpa || 0)) + 20 * Math.min(1, Math.max(0, cc.conv || 0));
      wins.push({ k: 'c-' + c.id, scope: 'Community', acct: c.id, title: c.name, metric: metric, metricLabel: metricLabel, detail: detail, why: why, score: 10 + score });
    }
    if (c.status === 'new' && a.conv >= s.minConv && pc.cpa !== null && a.cpa !== null && a.cpa <= pc.cpa) {
      wins.push({ k: 'n-' + c.id, scope: 'New this period', acct: c.id, title: c.name, metric: prInt_(a.conv), metricLabel: 'conversions', detail: 'New this period: ' + prInt_(a.conv) + ' conversions at ' + prMoney_(a.cpa) + ' each, below the portfolio average of ' + prMoney_(pc.cpa) + '.', score: 15 });
    }
  });
  var elig = view.filter(function (c) { return c.cur.conv >= Math.max(10, 2 * s.minConv) && c.cur.cpa !== null; });
  if (elig.length >= 3 && pc.cpa !== null) {
    elig.sort(function (x, y) { return x.cur.cpa - y.cur.cpa; });
    var bst = elig[0];
    if (bst.cur.cpa <= pc.cpa * 0.85) wins.push({ k: 'best', scope: 'Most efficient', acct: bst.id, title: bst.name, metric: prMoney_(bst.cur.cpa), metricLabel: 'per conversion', detail: prMoney_(bst.cur.cpa) + ' per conversion across ' + prInt_(bst.cur.conv) + ' conversions, against a portfolio average of ' + prMoney_(pc.cpa) + '.', score: 24 });
  }
  if (view.length >= 4 && pc.conv > 0) {
    var vol = view.slice().sort(function (x, y) { return y.cur.conv - x.cur.conv; })[0];
    if (vol.cur.conv / pc.conv >= 0.15) wins.push({ k: 'vol', scope: 'Top volume', acct: vol.id, title: vol.name, metric: prInt_(vol.cur.conv), metricLabel: 'conversions', detail: prInt_(vol.cur.conv) + ' conversions, ' + prShare_(vol.cur.conv / pc.conv) + ' of the portfolio total.', score: 12 });
  }
  var cm = ctx.months.filter(function (m) { return m.cur && !m.cur.partial; }).map(function (m) { return m.cur; });
  var pm = ctx.months.filter(function (m) { return m.cmp && !m.cmp.partial; }).map(function (m) { return m.cmp; });
  if (cm.length >= 2 && cm.length + pm.length >= 3) {
    var top = cm.slice().sort(function (x, y) { return y.conv - x.conv; })[0];
    var maxP = pm.length ? Math.max.apply(null, pm.map(function (m) { return m.conv; })) : 0;
    if (top.conv > maxP && top.conv >= 1) wins.push({ k: 'rec', scope: 'Record month', title: 'Best month in this review: ' + prMonthName_(top.m), metric: prInt_(top.conv), metricLabel: 'conversions', detail: prInt_(top.conv) + ' conversions, more than any other month in either period.', score: 30 });
  }
  ctx.mix.forEach(function (t) {
    if (t.cur.conv >= 10 && t.cmp.conv >= 10) {
      var c = prChg_(t.cur.cpa, t.cmp.cpa);
      if (c !== null && c <= -0.10) wins.push({ k: 't-' + t.type, scope: 'Campaign type', title: t.label + ' got more efficient', metric: prMoney_(t.cur.cpa), metricLabel: 'per conversion', detail: 'Cost per conversion fell ' + prPct_(c) + ', from ' + prMoney_(t.cmp.cpa) + ' to ' + prMoney_(t.cur.cpa) + '.', score: 20 - c * 30 });
    }
  });
  var cmpWord = /^\d{4}$/.test(ctx.r.cmpName) ? ctx.r.cmpName : 'the comparison period';
  var fullPairs = ctx.months.filter(function (m) { return m.cur && m.cmp && !m.cur.partial && !m.cmp.partial; });
  var runN = 0, bestRun = 0, runStart = -1, bestStart = -1, bestEnd = -1;
  fullPairs.forEach(function (m, i) {
    if (m.cur.conv > m.cmp.conv) {
      if (!runN) runStart = i;
      runN++;
      if (runN > bestRun) { bestRun = runN; bestStart = runStart; bestEnd = i; }
    } else runN = 0;
  });
  if (bestRun >= 3) {
    wins.push({ k: 'streak', scope: 'Portfolio', title: 'Beat ' + cmpWord + ' in ' + bestRun + ' straight months', metric: String(bestRun), metricLabel: 'months in a row',
      detail: 'Monthly conversions were ahead of ' + cmpWord + ' every month from ' + prMonthName_(fullPairs[bestStart].cur.m) + ' through ' + prMonthName_(fullPairs[bestEnd].cur.m) + '.', score: 18 + bestRun });
  }
  var activeN = 0, impN = 0;
  view.forEach(function (c) { if (c.status === 'improved' || c.status === 'steady' || c.status === 'attention') { activeN++; if (c.status === 'improved') impN++; } });
  if (impN >= 3 && activeN >= 4 && impN * 2 >= activeN) {
    wins.push({ k: 'breadth', scope: 'Portfolio', title: impN + ' of ' + activeN + ' communities improved', metric: prShare_(impN / activeN), metricLabel: 'of communities',
      detail: impN + ' of the ' + activeN + ' communities that ran in both periods improved on conversions or cost per conversion.', score: 17 + 10 * impN / activeN });
  }
  var recNames = [];
  view.forEach(function (c) {
    var bc = 0, bp = 0;
    (c.months || []).forEach(function (m) {
      if (m.cur && !m.cur.partial && m.cur.conv > bc) bc = m.cur.conv;
      if (m.cmp && m.cmp.conv > bp) bp = m.cmp.conv;
    });
    if (bc > bp && bc >= Math.max(5, s.minConv)) recNames.push(c.name);
  });
  if (recNames.length >= 3) {
    wins.push({ k: 'recmonths', scope: 'Record months', title: recNames.length + ' communities set a best month', metric: String(recNames.length), metricLabel: 'record months',
      detail: 'Each had a month with more conversions than any month of ' + cmpWord + ', including ' + prList_(recNames.slice(0, 3)) + '.', score: 16 + recNames.length });
  }
  if (P.cur.is !== null && P.cmp.is !== null && P.cur.is !== undefined && P.cmp.is !== undefined) {
    var dIs = P.cur.is - P.cmp.is;
    if (dIs >= 0.05) wins.push({ k: 'isgain', scope: 'Portfolio', title: 'Won a larger share of search auctions', metric: prShare_(P.cur.is), metricLabel: 'impression share',
      detail: 'Search impression share rose from ' + prShare_(P.cmp.is) + ' to ' + prShare_(P.cur.is) + ', weighted by spend.', score: 15 + dIs * 40 });
    if (dIs <= -0.05) limits.push({ k: 'p-is', scope: 'Portfolio', title: 'A smaller share of search auctions',
      headline: 'Search impression share fell from ' + prShare_(P.cmp.is) + ' to ' + prShare_(P.cur.is),
      detail: 'Of the search impressions we were eligible for, more went unseen: lost to budget moved from ' + prShare_(P.cmp.isB) + ' to ' + prShare_(P.cur.isB) + ', and lost to ad rank from ' + prShare_(P.cmp.isR) + ' to ' + prShare_(P.cur.isR) + '.',
      why: [], next: (P.cur.isR || 0) > (P.cur.isB || 0) ? PR_NEXT.rank : PR_NEXT.budget, impact: 0, impactText: '', score: 140 });
  }
  wins.sort(function (x, y) { return y.score - x.score; });
  var seenW = {}, W = [];
  wins.forEach(function (w) { var key = w.acct ? 'a' + w.acct : w.k; if (seenW[key]) return; seenW[key] = 1; W.push(w); });
  W = W.slice(0, 8);
  var glance = [];
  var firstP = W.filter(function (w) { return w.scope === 'Portfolio'; })[0];
  if (firstP) glance.push(firstP);
  W.forEach(function (w) { if (glance.length < 3 && w.scope !== 'Portfolio' && glance.indexOf(w) < 0) glance.push(w); });
  W.forEach(function (w) { if (glance.length < 3 && glance.indexOf(w) < 0) glance.push(w); });

  /* ---- limited results ---- */
  var topBy = function (key, dir, n, minClicks) {
    return view.filter(function (c) { return c.cur.clicks >= (minClicks || 100) && c.chg[key] !== null && c.chg[key] * dir > 0.05; })
      .sort(function (x, y) { return (y.chg[key] - x.chg[key]) * dir; }).slice(0, n);
  };
  if (ch.cpa !== null && ch.cpa >= 0.10) {
    var whyA = [];
    if (ch.cpc !== null && Math.abs(ch.cpc) >= 0.03) whyA.push('Clicks cost ' + prPct_(ch.cpc) + (ch.cpc > 0 ? ' more' : ' less') + ', from ' + prMoney_(pp.cpc) + ' to ' + prMoney_(pc.cpc) + '.');
    if (ch.cvr !== null && Math.abs(ch.cvr) >= 0.03) whyA.push('Conversion rate moved from ' + prRate_(pp.cvr) + ' to ' + prRate_(pc.cvr) + '.');
    var contA = view.filter(function (c) { return c.cur.conv >= 0.5 && c.chg.cpa !== null && c.chg.cpa > 0.15 && c.cur.spend >= s.minSpend; })
      .sort(function (x, y) { return (y.cur.spend - y.cur.conv * (y.cmp.cpa || 0)) - (x.cur.spend - x.cur.conv * (x.cmp.cpa || 0)); }).slice(0, 3);
    if (contA.length) whyA.push('The largest contributors were ' + prList_(contA.map(function (c) { return c.name; })) + '.');
    limits.push({ k: 'p-cpa', scope: 'Portfolio', title: 'Cost per conversion rose across the portfolio', headline: 'Up ' + prPct_(ch.cpa) + ' to ' + prMoney_(pc.cpa), detail: 'Each conversion cost ' + prMoney_(pc.cpa) + ', compared with ' + prMoney_(pp.cpa) + '.', why: whyA, next: ch.cpc !== null && ch.cvr !== null && ch.cpc > -ch.cvr ? PR_NEXT.cpc : PR_NEXT.cvr, impact: 0, impactText: '', score: 1e9 });
  }
  if (ch.conv !== null && ch.conv <= -0.10) {
    var contC = view.filter(function (c) { return c.cmp.conv - c.cur.conv > 0; }).sort(function (x, y) { return (y.cmp.conv - y.cur.conv) - (x.cmp.conv - x.cur.conv); }).slice(0, 3);
    limits.push({ k: 'p-conv', scope: 'Portfolio', title: 'Conversions fell across the portfolio', headline: 'Down ' + prPct_(ch.conv) + ' to ' + prInt_(pc.conv), detail: prInt_(pc.conv) + ' conversions, compared with ' + prInt_(pp.conv) + (ch.spend !== null ? ', on spend that was ' + prUpDown_(ch.spend) + '.' : '.'),
      why: contC.length ? ['The largest declines were at ' + prList_(contC.map(function (c) { return c.name + ' (' + prInt_(c.cur.conv) + ' vs ' + prInt_(c.cmp.conv) + ')'; })) + '.'] : [], next: PR_NEXT.def, impact: 0, impactText: '', score: 1e9 - 1 });
  }
  if (ch.cpc !== null && ch.cpc >= 0.10) {
    var up = topBy('cpc', 1, 3);
    limits.push({ k: 'p-cpc', scope: 'Portfolio', title: 'Click costs rose', headline: 'Average cost per click up ' + prPct_(ch.cpc) + ' to ' + prMoney_(pc.cpc), detail: 'The average click cost ' + prMoney_(pc.cpc) + ', compared with ' + prMoney_(pp.cpc) + '.',
      why: up.length ? ['The largest increases were at ' + prList_(up.map(function (c) { return c.name + ' (up ' + prPct_(c.chg.cpc) + ')'; })) + '.'] : [], next: PR_NEXT.cpc, impact: (pc.cpc - pp.cpc) * pc.clicks, impactText: 'About ' + prMoney_((pc.cpc - pp.cpc) * pc.clicks) + ' more for the same number of clicks.', score: (pc.cpc - pp.cpc) * pc.clicks });
  }
  if (ch.cvr !== null && ch.cvr <= -0.10) {
    var dn = topBy('cvr', -1, 3);
    var lostC = (pp.cvr - pc.cvr) * pc.clicks;
    limits.push({ k: 'p-cvr', scope: 'Portfolio', title: 'Fewer clicks turned into conversions', headline: 'Conversion rate down from ' + prRate_(pp.cvr) + ' to ' + prRate_(pc.cvr), detail: 'At the comparison period\u2019s rate, this period\u2019s clicks would have produced about ' + prInt_(lostC) + ' more conversions.',
      why: dn.length ? ['The largest drops were at ' + prList_(dn.map(function (c) { return c.name + ' (' + prRate_(c.cmp.cvr) + ' to ' + prRate_(c.cur.cvr) + ')'; })) + '.'] : [], next: PR_NEXT.cvr, impact: lostC * (pc.cpa || 0), impactText: '', score: lostC * (pc.cpa || 30) });
  }
  if (ch.ctr !== null && ch.ctr <= -0.10 && pc.impr >= 5000) {
    var dct = topBy('ctr', -1, 3);
    limits.push({ k: 'p-ctr', scope: 'Portfolio', title: 'Ads drew fewer clicks per impression', headline: 'Click-through rate down from ' + prRate_(pp.ctr) + ' to ' + prRate_(pc.ctr), detail: 'Impressions were ' + prUpDown_(ch.impr) + ' and clicks were ' + prUpDown_(ch.clicks) + '.',
      why: dct.length ? ['The largest drops were at ' + prList_(dct.map(function (c) { return c.name; })) + '.'] : [], next: PR_NEXT.ctr, impact: 0, impactText: '', score: 150 });
  }
  view.forEach(function (c) {
    if (c.status !== 'attention') return;
    var a = c.cur, b = c.cmp, cc = c.chg, headline, detail;
    if (a.conv < 0.5) {
      headline = prMoney_(a.spend) + ' spent with no conversions recorded';
      detail = prInt_(a.clicks) + ' clicks and no conversions' + (b.conv >= 0.5 ? ', compared with ' + prInt_(b.conv) + ' conversions in the comparison period.' : '.');
    } else if (cc.cpa !== null && cc.cpa >= 0.20 && a.conv >= s.minConv && b.conv >= s.minConv) {
      headline = 'Cost per conversion up ' + prPct_(cc.cpa) + ' to ' + prMoney_(a.cpa);
      detail = 'Spend of ' + prMoney_(a.spend) + ' (' + prParen_(cc.spend) + ') for ' + prInt_(a.conv) + ' conversions (' + prParen_(cc.conv) + ').';
    } else if (cc.spend !== null && cc.spend > 0) {
      headline = 'Spend up ' + prPct_(cc.spend) + ', conversions down ' + prPct_(cc.conv);
      detail = prMoney_(a.spend) + ' for ' + prInt_(a.conv) + ' conversions, compared with ' + prMoney_(b.spend) + ' for ' + prInt_(b.conv) + '.';
    } else {
      headline = 'Conversions down ' + prPct_(cc.conv) + ' to ' + prInt_(a.conv);
      detail = prMoney_(a.spend) + ' for ' + prInt_(a.conv) + ' conversions, compared with ' + prMoney_(b.spend) + ' for ' + prInt_(b.conv) + '.';
    }
    var bad = c.drivers.filter(function (d) { return d.bad; });
    var why = bad.slice(0, 3).map(function (d) { return d.text; });
    if (!why.length) why = ['No single driver stands out. The change is spread across the funnel rather than one clear cause.'];
    var next = PR_NEXT[(bad[0] || {}).k] || PR_NEXT.def;
    var excess = (b.cpa !== null && a.conv >= 0.5) ? Math.max(0, a.spend - a.conv * b.cpa) : a.spend;
    var impactText = '';
    if (excess >= 1) impactText = (a.conv >= 0.5 && b.cpa !== null) ? 'At the comparison period\u2019s cost per conversion, these results would have cost about ' + prMoney_(excess) + ' less.' : prMoney_(excess) + ' of spend without a recorded conversion.';
    limits.push({ k: 'c-' + c.id, scope: 'Community', acct: c.id, title: c.name, headline: headline, detail: detail, why: why, next: next, impact: excess, impactText: impactText, score: excess + 1 });
  });
  var zc = [];
  view.forEach(function (c) {
    c.camps.forEach(function (k) {
      if (k.cur.spend >= s.zeroConvSpend && k.cur.conv < 0.5) zc.push({ acct: c.id, community: c.name, name: k.name, type: k.type, typeLabel: k.typeLabel, spend: Math.round(k.cur.spend * 100) / 100, clicks: k.cur.clicks, cmpConv: Math.round(k.cmp.conv * 10) / 10 });
    });
  });
  zc.sort(function (x, y) { return y.spend - x.spend; });
  var zcTotal = prSum_(zc, function (z) { return z.spend; });
  if (zc.length) {
    var aw = zc.filter(function (z) { return z.type === 'DISPLAY' || z.type === 'VIDEO' || z.type === 'DEMAND_GEN' || z.type === 'DISCOVERY'; }).length;
    var whyZ = [];
    var sr = zc.length - aw;
    if (aw === zc.length) whyZ.push((zc.length === 1 ? 'It is a Display, Video or Demand Gen campaign, which often supports' : 'All of them are Display, Video or Demand Gen campaigns, which often support') + ' awareness rather than direct conversions.');
    else if (sr === zc.length) whyZ.push((zc.length === 1 ? 'It is a Search or Performance Max campaign, which is' : 'All of them are Search or Performance Max campaigns, which are') + ' expected to convert.');
    else {
      whyZ.push((aw === 1 ? 'One is a Display, Video or Demand Gen campaign, which often supports' : aw + ' are Display, Video or Demand Gen campaigns, which often support') + ' awareness rather than direct conversions.');
      whyZ.push((sr === 1 ? 'One is a Search or Performance Max campaign, which is' : sr + ' are Search or Performance Max campaigns, which are') + ' expected to convert.');
    }
    limits.push({ k: 'zero', scope: 'Campaigns', title: 'Campaigns with spend and no conversions', headline: zc.length + (zc.length === 1 ? ' campaign spent ' : ' campaigns spent ') + prMoney_(zcTotal) + ' with no conversions',
      detail: 'The largest: ' + zc.slice(0, 3).map(function (z) { return z.name + ' at ' + z.community + ' (' + prMoney_(z.spend) + ')'; }).join(', ') + '.',
      why: whyZ, next: PR_NEXT.zero, impact: zcTotal, impactText: prMoney_(zcTotal) + ' to review or redirect.', score: zcTotal * 0.9 });
  }
  limits.sort(function (x, y) { return y.score - x.score; });
  limits = limits.slice(0, 7);

  /* ---- recommendations ---- */
  var avg = pc.cpa;
  var trk = view.filter(function (c) { return c.drivers.some(function (d) { return d.k === 'track'; }); });
  if (trk.length) recs.push({ k: 'r-track', title: 'Verify conversion tracking first', detail: prList_(trk.map(function (c) { return c.name; })) + ' recorded far fewer conversions while clicks held steady. Confirming the conversion actions and tags comes before any budget decision.', impactText: 'Protects the accuracy of every other number', accts: trk.map(function (c) { return c.id; }), score: 2e9 });
  var bl = view.filter(function (c) { return c.cur.isB !== null && c.cur.isB !== undefined && c.cur.isB >= 0.15 && c.cur.conv >= s.minConv && avg !== null && c.cur.cpa !== null && c.cur.cpa <= avg; })
    .sort(function (x, y) { return y.cur.isB - x.cur.isB; }).slice(0, 3);
  var one = bl.length === 1;
  var blText = prList_(bl.map(function (c) { return c.name + ' (' + prMoney_(c.cur.cpa) + ' per conversion, ' + prShare_(c.cur.isB) + ' of search impressions missed to budget)'; })) +
    (one ? ' converts at or below the portfolio average of ' : ' convert at or below the portfolio average of ') + prMoney_(avg) + (one ? ' but runs short of budget.' : ' but run short of budget.');
  if (zc.length && bl.length) recs.push({ k: 'r-shift', title: 'Move budget from campaigns with no conversions to efficient, budget-limited communities', detail: blText + ' Funding ' + (one ? 'it' : 'them') + ' from the ' + prMoney_(zcTotal) + ' spent on campaigns with no conversions keeps total spend flat.', impactText: 'About ' + prMoney_(zcTotal) + ' to redirect', accts: bl.map(function (c) { return c.id; }), score: zcTotal * 1.2 + 1000 });
  else if (zc.length) recs.push({ k: 'r-zero', title: 'Review or pause campaigns with no conversions', detail: zc.length + (zc.length === 1 ? ' campaign' : ' campaigns') + ' spent ' + prMoney_(zcTotal) + ' without a recorded conversion. Keep the ones that support awareness on purpose and redirect the rest.', impactText: 'About ' + prMoney_(zcTotal) + ' to review', accts: [], score: zcTotal });
  else if (bl.length) recs.push({ k: 'r-room', title: 'Give efficient communities more budget room', detail: blText + ' More room here should turn into more conversions at a good cost.', impactText: '', accts: bl.map(function (c) { return c.id; }), score: 600 });
  var cvrDrop = view.filter(function (c) { return c.cur.clicks >= 100 && c.chg.cvr !== null && c.chg.cvr <= -0.20 && !c.drivers.some(function (d) { return d.k === 'track'; }); })
    .sort(function (x, y) { return x.chg.cvr - y.chg.cvr; }).slice(0, 3);
  if (cvrDrop.length) {
    var lost = prSum_(cvrDrop, function (c) { return (c.cmp.cvr - c.cur.cvr) * c.cur.clicks; });
    recs.push({ k: 'r-cvr', title: 'Audit landing pages and the tour flow', detail: 'Fewer clicks turned into conversions at ' + prList_(cvrDrop.map(function (c) { return c.name + ' (conversion rate ' + prRate_(c.cmp.cvr) + ' to ' + prRate_(c.cur.cvr) + ')'; })) + '. Check the page, the tour and contact flow, and that tags are firing.', impactText: 'About ' + prInt_(lost) + ' conversions at stake', accts: cvrDrop.map(function (c) { return c.id; }), score: lost * (avg || 30) });
  }
  var cpcUp = view.filter(function (c) { return c.cur.clicks >= 100 && c.chg.cpc !== null && c.chg.cpc >= 0.20; }).sort(function (x, y) { return y.chg.cpc - x.chg.cpc; }).slice(0, 3);
  if (cpcUp.length) {
    var extra = prSum_(cpcUp, function (c) { return (c.cur.cpc - c.cmp.cpc) * c.cur.clicks; });
    recs.push({ k: 'r-cpc', title: 'Bring click costs down', detail: 'Click costs rose most at ' + prList_(cpcUp.map(function (c) { return c.name + ' (' + prMoney_(c.cmp.cpc) + ' to ' + prMoney_(c.cur.cpc) + ' per click)'; })) + '. A monthly search term review, negative keywords and tighter match types are the main levers.', impactText: 'About ' + prMoney_(extra) + ' in higher click costs', accts: cpcUp.map(function (c) { return c.id; }), score: extra });
  }
  var rk = view.filter(function (c) { return c.cur.isR !== null && c.cur.isR !== undefined && c.cur.isR >= 0.40 && c.cur.spend >= s.minSpend; }).sort(function (x, y) { return y.cur.isR - x.cur.isR; }).slice(0, 3);
  if (rk.length) recs.push({ k: 'r-rank', title: 'Lift ad rank where it holds us back', detail: 'A large share of search impressions is lost to ad rank at ' + prList_(rk.map(function (c) { return c.name + ' (' + prShare_(c.cur.isR) + ')'; })) + '. Stronger ad copy and closer landing page match raise Quality Score and win more of these auctions.', impactText: '', accts: rk.map(function (c) { return c.id; }), score: 300 });
  var ctrDn = view.filter(function (c) { return c.cur.impr >= 5000 && c.chg.ctr !== null && c.chg.ctr <= -0.15; }).sort(function (x, y) { return x.chg.ctr - y.chg.ctr; }).slice(0, 3);
  if (ctrDn.length) recs.push({ k: 'r-ctr', title: 'Refresh ad copy where engagement dropped', detail: 'Click-through rate fell at ' + prList_(ctrDn.map(function (c) { return c.name + ' (' + prRate_(c.cmp.ctr) + ' to ' + prRate_(c.cur.ctr) + ')'; })) + '. New headlines and descriptions, tested side by side, usually win back clicks.', impactText: '', accts: ctrDn.map(function (c) { return c.id; }), score: 200 });
  recs.sort(function (x, y) { return y.score - x.score; });
  if (recs.length < 5 && !(Number(s.targetCpa) > 0)) recs.push({ k: 'r-target', title: 'Set cost per conversion targets by tier', detail: 'This review compares against a past period only. A target for each tier lets the next review measure progress against goals as well, and we can track it monthly in this report.', impactText: '', accts: [], score: 1 });
  recs = recs.slice(0, 5);

  return { wins: W, glance: glance, limits: limits, recs: recs, zeroCamps: zc.slice(0, 40) };
}

/* ============================ AI wording ============================ */
function prNumsIn_(str) {
  var m = String(str).match(/\d[\d,]*(?:\.\d+)?/g) || [];
  return m.map(function (x) { return x.replace(/,/g, ''); }).filter(function (x) { return x.length; });
}
function prAllowed_(facts) {
  var set = {};
  prNumsIn_(JSON.stringify(facts)).forEach(function (n) { set[n] = 1; set[String(Number(n))] = 1; });
  return set;
}
function prSentenceOk_(t, set) {
  var nums = prNumsIn_(t);
  for (var i = 0; i < nums.length; i++) { if (!set[nums[i]] && !set[String(Number(nums[i]))]) return false; }
  return true;
}
function prAiText_(text, set, stats, max) {
  if (!text) return '';
  if (Object.prototype.toString.call(text) === '[object Array]') text = text.join(' ');
  text = prClean_(text, max || 900)
    .replace(/\btenants\b/gi, 'residents').replace(/\btenant\b/gi, 'resident')
    .replace(/\bproperties\b/g, 'communities').replace(/\bproperty\b/g, 'community')
    .replace(/\s+,/g, ',').replace(/,\s*,/g, ',');
  var parts = text.replace(/([.!?])\s+(?=[A-Z0-9$])/g, '$1\u0001').split('\u0001'), keep = [];
  parts.forEach(function (p) {
    p = p.trim();
    if (!p) return;
    stats.total++;
    if (prSentenceOk_(p, set)) keep.push(p); else stats.dropped++;
  });
  return keep.join(' ');
}
function prFacts_(R) {
  return {
    currentPeriod: R.range.curLabel,
    comparisonPeriod: R.range.cmpLabel,
    communities: String(R.meta.communityCount),
    tierShown: R.meta.tierLabel,
    totals: R.tiles.map(function (t) { return { metric: t.label, current: t.curText, comparison: t.cmpText, change: t.chgText, target: t.targetText || '' }; }),
    statusCounts: { improved: String(R.status.improved), steady: String(R.status.steady), needsAttention: String(R.status.attention), newThisPeriod: String(R.status['new']) },
    spendSummary: R.copy.spend,
    whatWentWell: R.wins.slice(0, 6).map(function (w) { return { scope: w.scope, title: w.title, detail: w.detail, why: w.why || [] }; }),
    limitedResults: R.limits.slice(0, 6).map(function (l) { return { scope: l.scope, title: l.title, headline: l.headline, detail: l.detail, drivers: l.why || [], nextStep: l.next, impact: l.impactText || '' }; }),
    recommendations: R.recs.map(function (x) { return { title: x.title, detail: x.detail, impact: x.impactText || '' }; }),
    contextNotes: R.events.map(function (e) { return e.dateLabel + ', ' + e.community + ': ' + e.text; }),
    changesThatPaidOff: ((R.changes && R.changes.wins) || []).slice(0, 5).map(function (w) { return { dates: prLabel_(w.f, w.t), community: w.cn, change: w.ti, result: (w.r && w.r.tx) || '' }; }),
    changesSummary: R.copy.changes || ''
  };
}
function prClaude_(system, user, maxTokens) {
  var s = prSettings_(), key = prP_().getProperty(PR_KEYS.ai);
  if (!key) throw new Error('The Anthropic API key is not set.');
  var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: s.model || PR_MODEL_DEFAULT, max_tokens: maxTokens || 1400, system: system, messages: [{ role: 'user', content: user }] })
  });
  var code = r.getResponseCode(), j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) { j = {}; }
  if (code !== 200) throw new Error('Claude error ' + code + ': ' + ((j.error && j.error.message) || 'no details'));
  return (j.content || []).filter(function (c) { return c.type === 'text'; }).map(function (c) { return c.text; }).join('');
}
var PR_AI_SYSTEM = [
  'You write the narrative for Vertex\'s internal performance review of its paid search advertising, presented to the marketing team.',
  'Never name any person, and never say who manages the accounts or since when.',
  'Use only the facts in the JSON you are given. Every number you write must appear in the facts exactly as it is written there, including the $ and % signs. Never round, total or derive a new number.',
  'Explain changes only with the drivers listed in the facts. Do not guess at causes.',
  'Lead with strengths. Then be candid and specific about limited results, and pair them with the next steps. Do not hide or soften declines, and do not exaggerate gains.',
  'Voice: warm, confident and polished, never hedging. Short sentences. Contractions are fine. No exclamation points.',
  'Never use em dashes. Say community, not property. Say resident, not tenant. Spell out average.',
  'The page already shows the two date ranges and the number of communities, so do not repeat them. Do not list every number; pick the few that matter most.',
  'changesThatPaidOff lists changes measured against communities that did not change over the same weeks. Mention the strongest one or two where they fit, and say results improved after them rather than claiming proof.',
  'Return JSON only, with these keys:',
  '{"headline": "one sentence under 25 words for the top of the report",',
  ' "summary": "two or three sentences for the At a Glance section",',
  ' "spend": "one or two sentences about ad spend",',
  ' "wins": "one or two sentences introducing what went well",',
  ' "limits": "one or two sentences introducing the limited results",',
  ' "recs": "one sentence introducing the recommendations",',
  ' "changes": "one or two sentences introducing the changes that paid off, or an empty string if there are none"}'
].join('\n');

function prParseAi_(raw) {
  var a = String(raw).indexOf('{'), b = String(raw).lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  var str = String(raw).slice(a, b + 1);
  try { return JSON.parse(str); } catch (e) {}
  try { return JSON.parse(str.replace(/[\u0000-\u001f]+/g, ' ')); } catch (e2) {}
  return null;
}

function apiAiSummary(p) {
  prGate_();
  p = p || {};
  var s = prSettings_();
  if (!s.aiOn) return { ok: false, off: true };
  var R = apiGetReport({ start: p.start, end: p.end, compare: p.compare, cmpStart: p.cmpStart, cmpEnd: p.cmpEnd, tier: p.tier });
  var facts = prFacts_(R);
  var factStr = JSON.stringify(facts);
  var cache = CacheService.getScriptCache();
  var key = prKey_('AI|' + (s.model || '') + '|' + factStr);
  if (!p.refresh) { var hit = cache.get(key); if (hit) { try { return JSON.parse(hit); } catch (e) {} } }
  var o = prParseAi_(prClaude_(PR_AI_SYSTEM, factStr, 2000));
  if (!o) o = prParseAi_(prClaude_(PR_AI_SYSTEM + '\nYour last reply could not be parsed. Return only the JSON object, with no code fences and no text around it.', factStr, 2000));
  if (!o) throw new Error('The AI summary could not be read. Try again.');
  var set = prAllowed_(facts), stats = { total: 0, dropped: 0 };
  var out = {
    ok: true,
    headline: prAiText_(o.headline, set, stats, 260),
    summary: prAiText_(o.summary, set, stats, 900),
    spend: prAiText_(o.spend, set, stats, 600),
    wins: prAiText_(o.wins, set, stats, 500),
    limits: prAiText_(o.limits, set, stats, 500),
    recs: prAiText_(o.recs, set, stats, 400),
    changes: prAiText_(o.changes, set, stats, 500),
    checked: stats.total - stats.dropped, total: stats.total, dropped: stats.dropped,
    model: s.model || PR_MODEL_DEFAULT, at: prNow_()
  };
  try { cache.put(key, JSON.stringify(out), PR_CACHE_SECONDS); } catch (e3) {}
  return out;
}

/* ============================ reasons audit ============================ */
var PR_BLAME = /\b(fail(ed|ure|ing)?|neglect\w*|should have|shouldn.t have|did not|didn.t|never|not (been )?(done|set|made|added|updated|reviewed|checked|monitored|managed|optimi[sz]ed)|forg[eo]t\w*|mistake\w*|oversight|lack(ed|ing)? of|missed (an )?opportunit\w*|ignor(ed|ing)|poor(ly)? (manag|optimi[sz]|set)\w*|mismanag\w*|fault\w*|careless\w*|overlook\w*|inattent\w*|blam\w*|error\w*|wast(e|ed|eful|ing)|negligen\w*|inadequate\w*|insufficient\w*)\b/i;
var PR_AUDIT_SYSTEM = [
  'You are auditing Vertex\'s Google Ads results for an internal performance review. You are given candidate reasons found in the data, each with a key, a title, a factual detail and evidence lines.',
  'Pick the five strongest reasons for what went well and the five strongest for what drove the limited results, mostly in the order given. Fewer than five is fine if fewer exist.',
  'For each, write a short title (under 12 words) and a detail of two to four sentences that explains the reason in plain language and why it mattered for results.',
  'Use only the facts given. Every number you write must appear in the facts exactly as written there, including $ and % signs. Never round, total or create new numbers.',
  'What went well: describe the changes made during the period and the results that followed them. Say "after" or "followed" rather than claiming proof of cause.',
  'Limited results: describe only what the numbers show, in neutral terms. Never say or imply that any person or team did something wrong, failed to act, missed something, or should have done something differently. Do not speculate about actions that were or were not taken. Do not invent outside causes such as competitors or the market unless the facts state them.',
  'Voice: warm, confident and polished. No exclamation points. Never use em dashes. Say community, not property. Say resident, not tenant. Never name any person.',
  'Return JSON only, no code fences: {"wins":[{"key":"...","title":"...","detail":"..."}],"limits":[{"key":"...","title":"...","detail":"..."}]}'
].join('\n');
function prCleanReason_(text, set, stats, guard) {
  var t = prAiText_(text, set, stats, 1200);
  if (!t) return '';
  var parts = t.replace(/([.!?])\s+(?=[A-Z0-9$])/g, '$1\u0001').split('\u0001');
  return parts.filter(function (p) { if (guard && PR_BLAME.test(p)) { stats.dropped++; return false; } return true; }).join(' ');
}
function apiAuditReasons(p) {
  prGate_();
  p = p || {};
  var s = prSettings_();
  var R = apiGetReport({ start: p.start, end: p.end, compare: p.compare, cmpStart: p.cmpStart, cmpEnd: p.cmpEnd, tier: p.tier });
  var base = R.reasons;
  if (!s.aiOn || !prP_().getProperty(PR_KEYS.ai)) return { ok: true, ai: false, wins: base.wins.slice(0, 5), limits: base.limits.slice(0, 5) };
  var facts = {
    currentPeriod: R.range.curLabel, comparisonPeriod: R.range.cmpLabel, scope: R.meta.tierLabel,
    totals: R.tiles.map(function (t) { return { metric: t.label, current: t.curText, comparison: t.cmpText, change: t.chgText }; }),
    wentWellCandidates: base.wins.map(function (x) { return { key: x.k, title: x.title, detail: x.detail, evidence: x.evidence, impact: x.impactText }; }),
    limitedResultCandidates: base.limits.map(function (x) { return { key: x.k, title: x.title, detail: x.detail, evidence: x.evidence, impact: x.impactText }; }),
    contextLog: R.events.map(function (e) { return e.dateLabel + ', ' + e.community + ': ' + e.text; })
  };
  var factStr = JSON.stringify(facts), cache = CacheService.getScriptCache();
  var key = prKey_('AUDIT|' + (s.model || '') + '|' + factStr);
  if (!p.refresh) { var hit = cache.get(key); if (hit) { try { return JSON.parse(hit); } catch (e) {} } }
  var o = null;
  try {
    o = prParseAi_(prClaude_(PR_AUDIT_SYSTEM, factStr, 3000));
    if (!o) o = prParseAi_(prClaude_(PR_AUDIT_SYSTEM + '\nYour last reply could not be parsed. Return only the JSON object.', factStr, 3000));
  } catch (err) {
    return { ok: true, ai: false, error: String(err.message || err), wins: base.wins.slice(0, 5), limits: base.limits.slice(0, 5) };
  }
  if (!o) return { ok: true, ai: false, error: 'The audit could not be read.', wins: base.wins.slice(0, 5), limits: base.limits.slice(0, 5) };
  var set = prAllowed_(facts), stats = { total: 0, dropped: 0 };
  function build(list, pool, guard) {
    var byK = {}, out = [], used = {};
    pool.forEach(function (x) { byK[x.k] = x; });
    (list || []).forEach(function (a) {
      var src = byK[a && a.key];
      if (!src || used[src.k] || out.length >= 5) return;
      used[src.k] = 1;
      var title = prCleanReason_(a.title, set, stats, guard).replace(/\.$/, '') || src.title;
      var detail = prCleanReason_(a.detail, set, stats, guard) || src.detail;
      out.push({ k: src.k, title: title, detail: detail, evidence: src.evidence, accts: src.accts, impactText: src.impactText, ai: true });
    });
    pool.forEach(function (x) { if (out.length < Math.min(5, pool.length) && !used[x.k]) { used[x.k] = 1; out.push(x); } });
    return out;
  }
  var res = { ok: true, ai: true, wins: build(o.wins, base.wins, false), limits: build(o.limits, base.limits, true), dropped: stats.dropped, model: s.model || PR_MODEL_DEFAULT, at: prNow_() };
  try { cache.put(key, JSON.stringify(res), PR_CACHE_SECONDS); } catch (e4) {}
  return res;
}

/* ============================ change history: core ============================ */
/* Where changes come from:
   - Google Ads API, change_event: every change with before and after, for the last 30 days.
   - Google Ads API, change_status: the latest change per item, for days 31 to 90 (summary only).
   - The Change history download from Google Ads (up to 2 years), imported as a CSV file.
   - Context entries the team writes.
   Each change is measured on its community against the other communities over the same weeks.
   Storage: context entries are split across Script Properties (each is capped at 9 KB); the change
   history and its results live in JSON files in a private Drive folder owned by the script owner. */
var PC_V = 1;
var PC_VF = 3;
var PC_DV = 2;
var PC_MIN_DAYS = 14, PC_LEARN = 7, PC_DELAY = 3;
var PC_CATS = ['Budget', 'Bidding', 'Bids', 'Keywords', 'Negatives', 'Ads', 'Assets', 'Targeting', 'Landing page', 'Tracking', 'Status', 'Structure', 'Settings', 'Other'];
var PC_CAT_NOUN = { Budget: 'budget changes', Bidding: 'bid strategy changes', Bids: 'bid changes', Keywords: 'keywords', Negatives: 'negative keywords', Ads: 'ads', Assets: 'assets', Targeting: 'targeting settings', 'Landing page': 'landing page changes', Tracking: 'tracking changes', Status: 'status changes', Structure: 'campaigns or ad groups', Settings: 'settings', Other: 'changes' };
var PC_DEF = { daily: false, weeks: 4, creditAuto: true, lastPull: 0, lastMeasure: 0, lastImport: 0, viewAt: 0, pullNote: '' };
/* the kind of change a written entry most likely is; entries saved before kinds existed are read with it, never rewritten */
var PC_GUESS = [
  ['Tracking', /track|conversion (action|goal)|\bgtm\b|tag manager|\bga4\b|pixel|\btag\b|form fill/i],
  ['Structure', /rebuil|restructur|new campaigns?\b|launch(ed)? (a |the )?(new )?campaign|new ad groups?|split .*campaign|consolidat|merged/i],
  ['Landing page', /landing|final url|website|web ?page|page speed/i],
  ['Negatives', /negative/i],
  ['Bidding', /bid strategy|bidding|maximi[sz]e (conversions|clicks|conversion value)|target cpa|\btcpa\b|target roas|\btroas\b|manual cpc|enhanced cpc|portfolio/i],
  ['Budget', /budget|spend cap|daily spend/i],
  ['Keywords', /keyword|match type|broad match|phrase match|exact match/i],
  ['Ads', /headline|description|ad copy|\bads?\b|responsive search|\brsa\b|creative/i],
  ['Assets', /asset|sitelink|callout|structured snippet|image|logo|promotion|extension/i],
  ['Targeting', /location|radius|\bgeo|\bzip|audience|demographic|targeting|language|ad schedule|dayparting/i],
  ['Bids', /\bbids?\b|max\.? cpc|\bcpc\b/i],
  ['Status', /paus|enabl|resum|turned (on|off)|launch|stopp|restart/i],
  ['Settings', /setting|search partners|display network|device|network/i]
];
function pcGuessCat_(text) {
  text = String(text || '');
  for (var i = 0; i < PC_GUESS.length; i++) if (PC_GUESS[i][1].test(text)) return PC_GUESS[i][0];
  return 'Other';
}

function pcCamel_(s) { return String(s).replace(/_([a-z0-9])/g, function (m, ch) { return ch.toUpperCase(); }); }
function pcPick_(row, field) { var o = row, p = String(field).split('.'); for (var i = 0; i < p.length && o !== undefined && o !== null; i++) o = o[pcCamel_(p[i])]; return o; }
function pcS_(row, f) { var v = pcPick_(row, f); return v === undefined || v === null ? '' : String(v); }
function pcPretty_(s) { return String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); }
function pcNoDash_(s) { return String(s || '').replace(/\s*\u2014\s*/g, ', '); }
function pcIdOk_(s) { return /^\d{1,20}$/.test(String(s || '')); }
function pcHash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(s), Utilities.Charset.UTF_8)).replace(/[^A-Za-z0-9]/g, '').slice(0, 12); }
function pcR_(v, d) { var f = Math.pow(10, d === undefined ? 2 : d); return Math.round(v * f) / f; }

/* one change at a time to the stored history */
function pcLocked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('Another update to the change history is running. Try again in a minute.');
  try { return fn(); } finally { try { lock.releaseLock(); } catch (e) {} }
}

/* ---------- settings for the change history ---------- */
function pcCfg_() { var c = prJson_('PR_CH', {}) || {}, o = {}; for (var k in PC_DEF) o[k] = c[k] === undefined ? PC_DEF[k] : c[k]; o.weeks = [2, 4, 6, 8].indexOf(Number(o.weeks)) > -1 ? Number(o.weeks) : 4; return o; }
function pcCfgPut_(o) { var c = pcCfg_(); for (var k in o) if (k in PC_DEF) c[k] = o[k]; prPutJson_('PR_CH', c); return c; }

/* ---------- context entries: split across properties ---------- */
function prEvents_() {
  var str = prLoadChunks_('PR_EV');
  if (str) { try { var l = JSON.parse(str); return Object.prototype.toString.call(l) === '[object Array]' ? l : []; } catch (e) { return []; } }
  var old = prJson_('PR_EVENTS', null);
  if (old && old.length) {
    /* move entries saved by the earlier version, then retire the old key */
    prSaveEvents_(old);
    try { prP_().deleteProperty('PR_EVENTS'); } catch (e2) {}
    return old;
  }
  return [];
}
function prSaveEvents_(list) { prSaveChunks_('PR_EV', JSON.stringify(list)); }

/* ---------- Drive files ---------- */
function pcAuthErr_(e) { return /authori[sz]|permission|scope|access denied|required permissions|not have access/i.test(String((e && e.message) || e)); }
function pcFolder_() {
  var p = prP_(), id = p.getProperty('PR_FOLDER');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { if (pcAuthErr_(e)) throw e; } }
  var f = DriveApp.createFolder('Vertex Performance Review, private data');
  p.setProperty('PR_FOLDER', f.getId());
  return f;
}
function pcRead_(name, d) {
  var id = prP_().getProperty('PR_FILE_' + name);
  if (!id) return d;
  try { return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString()); }
  catch (e) { if (pcAuthErr_(e)) throw e; return d; }
}
function pcWrite_(name, obj) {
  var json = JSON.stringify(obj), p = prP_(), id = p.getProperty('PR_FILE_' + name);
  if (id) { try { DriveApp.getFileById(id).setContent(json); return; } catch (e) { if (pcAuthErr_(e)) throw e; } }
  id = pcFolder_().createFile('performance-review-' + name + '.json', json, MimeType.PLAIN_TEXT).getId();
  p.setProperty('PR_FILE_' + name, id);
}
function pcDrive_() {
  try { pcFolder_(); return { ok: true }; }
  catch (e) { return { ok: false, auth: pcAuthErr_(e), error: prClean_(String((e && e.message) || e), 200) }; }
}
/* Run this once from the Apps Script editor (choose prAuthorize, then Run) to allow Drive and the daily schedule. */
function prAuthorize() {
  pcFolder_();
  ScriptApp.getProjectTriggers();
  return 'Done. The change history can now be saved.';
}

/* ---------- the stored change history ---------- */
function pcStore_() {
  var s = pcRead_('changes', null);
  if (!s || s.v !== PC_V) s = { v: PC_V, sets: {}, pulled: {}, imports: [], edits: {}, dismissed: {}, gone: {}, dvBy: {}, at: 0 };
  ['sets', 'pulled', 'edits', 'dismissed', 'gone', 'dvBy'].forEach(function (k) { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
  if (Object.prototype.toString.call(s.imports) !== '[object Array]') s.imports = [];
  return s;
}
function pcStoreSave_(s) { s.at = Date.now(); pcWrite_('changes', s); }

/* ---------- Google Ads queries in batches, following pages ---------- */
function pcRun_(jobs, s) {
  s = s || prSettings_();
  var out = new Array(jobs.length), todo = jobs.map(function (j, i) { return i; }), tries = 0;
  while (todo.length && tries < 2) {
    var again = [];
    for (var b = 0; b < todo.length; b += PR_BATCH) {
      var part = todo.slice(b, b + PR_BATCH);
      var resps = UrlFetchApp.fetchAll(part.map(function (ix) { return prAdsReq_(jobs[ix].cid, jobs[ix].q, null, s); }));
      part.forEach(function (ix, k) {
        var r = resps[k], code = r.getResponseCode(), body = r.getContentText();
        if (code !== 200) {
          if ((code === 429 || code >= 500) && tries === 0) { again.push(ix); return; }
          out[ix] = { error: prAdsErr_(code, body) }; return;
        }
        var data; try { data = JSON.parse(body); } catch (e) { out[ix] = { error: 'Google Ads sent a response that could not be read.' }; return; }
        var rows = data.results || [], pages = 0;
        while (data.nextPageToken && pages++ < 30) {
          var req = prAdsReq_(jobs[ix].cid, jobs[ix].q, data.nextPageToken, s), rr = UrlFetchApp.fetch(req.url, req);
          if (rr.getResponseCode() !== 200) break;
          try { data = JSON.parse(rr.getContentText()); } catch (e2) { break; }
          rows = rows.concat(data.results || []);
        }
        out[ix] = { rows: rows };
      });
    }
    todo = again; tries++;
    if (todo.length) Utilities.sleep(1500);
  }
  return out.map(function (x) { return x || { error: 'No response.' }; });
}

/* ---------- large values in the script cache, split under the 100 KB per key limit ---------- */
function pcCachePut_(key, str, secs) {
  var cache = CacheService.getScriptCache(), n = Math.ceil(str.length / 90000), put = {};
  if (n > 20) return false;
  for (var i = 0; i < n; i++) put[key + '_' + i] = str.slice(i * 90000, (i + 1) * 90000);
  put[key + '_n'] = String(n);
  try { cache.putAll(put, secs || PR_CACHE_SECONDS); return true; } catch (e) { return false; }
}
function pcCacheGet_(key) {
  var cache = CacheService.getScriptCache(), n = Number(cache.get(key + '_n') || 0);
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(key + '_' + i);
  var got = prCacheGetAll_(cache, keys), str = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] === undefined || got[keys[j]] === null) return null; str += got[keys[j]]; }
  return str;
}

var PC_KEY = { CAMPAIGN: 'campaign', CAMPAIGN_BUDGET: 'campaignBudget', AD_GROUP: 'adGroup', AD_GROUP_CRITERION: 'adGroupCriterion', AD_GROUP_AD: 'adGroupAd', AD: 'ad', CAMPAIGN_CRITERION: 'campaignCriterion', AD_GROUP_BID_MODIFIER: 'adGroupBidModifier', ASSET: 'asset', CAMPAIGN_ASSET: 'campaignAsset', AD_GROUP_ASSET: 'adGroupAsset', CUSTOMER_ASSET: 'customerAsset', ASSET_GROUP: 'assetGroup', ASSET_GROUP_ASSET: 'assetGroupAsset', CAMPAIGN_SHARED_SET: 'campaignSharedSet', SHARED_SET: 'sharedSet', SHARED_CRITERION: 'sharedCriterion', CAMPAIGN_BID_MODIFIER: 'campaignBidModifier' };
var PC_NOUN = { CAMPAIGN: 'Campaign', CAMPAIGN_BUDGET: 'Budget', AD_GROUP: 'Ad group', AD_GROUP_CRITERION: 'Keyword', AD_GROUP_AD: 'Ad', AD: 'Ad', CAMPAIGN_CRITERION: 'Campaign setting', AD_GROUP_BID_MODIFIER: 'Bid adjustment', ASSET: 'Asset', CAMPAIGN_ASSET: 'Campaign asset', AD_GROUP_ASSET: 'Ad group asset', CUSTOMER_ASSET: 'Account asset', ASSET_GROUP: 'Asset group', ASSET_GROUP_ASSET: 'Asset group asset', CAMPAIGN_SHARED_SET: 'Shared negative list', SHARED_SET: 'Shared negative list', SHARED_CRITERION: 'Shared negative keyword', CAMPAIGN_BID_MODIFIER: 'Bid adjustment' };
function pcMicros_(v){ return v === undefined || v === null || v === '' ? '' : prMoney_(Number(v) / 1e6); }
function pcBidName_(o){ var t = pcPick_(o, 'bidding_strategy_type'); return t ? pcPretty_(t) : ''; }
function pcText_(r){
  var type = pcS_(r, 'change_event.change_resource_type'), op = pcS_(r, 'change_event.resource_change_operation'), key = PC_KEY[type] || '';
  var oldR = pcPick_(r, 'change_event.old_resource') || {}, newR = pcPick_(r, 'change_event.new_resource') || {};
  if (typeof oldR === 'string'){ try { oldR = JSON.parse(oldR); } catch (e) { oldR = {}; } }
  if (typeof newR === 'string'){ try { newR = JSON.parse(newR); } catch (e) { newR = {}; } }
  var o = (key && oldR[key]) || {}, n = (key && newR[key]) || {}, noun = PC_NOUN[type] || pcPretty_(type);
  var fields = String(pcPick_(r, 'change_event.changed_fields') || '').split(',').map(function(f){ return f.trim(); }).filter(function(f){ return f; });
  var norm = fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); });
  function has(x){ return norm.some(function(f){ return f.indexOf(x) > -1; }); }
  var kw = pcPick_(n, 'keyword.text') || pcPick_(o, 'keyword.text'), neg = pcPick_(n, 'negative') || pcPick_(o, 'negative');
  var sensitive = /location|geo|proximity|ageRange|gender|parental|income|userList|audience|userInterest/i.test(JSON.stringify(n) + JSON.stringify(o) + fields.join(','));
  var group = noun + ' ' + op, text = '', impact = 'low';
  if (op === 'CREATE'){
    if (kw){ text = (neg ? 'Added negative keyword "' : 'Added keyword "') + kw + '"' + (pcPick_(n, 'keyword.match_type') ? ' (' + String(pcPick_(n, 'keyword.match_type')).toLowerCase() + ')' : ''); group = neg ? 'Added negative keywords' : 'Added keywords'; impact = neg ? 'medium' : 'medium'; }
    else if (type === 'AD_GROUP_AD' || type === 'AD'){ text = 'Created a new ad'; group = 'Created ads'; impact = 'medium'; }
    else if (sensitive){ text = 'Changed a targeting setting'; group = 'Targeting settings'; impact = 'medium'; }
    else { text = 'Created ' + noun.toLowerCase(); group = 'Created ' + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'low'; }
  } else if (op === 'REMOVE'){
    if (kw){ text = (neg ? 'Removed negative keyword "' : 'Removed keyword "') + kw + '"'; group = neg ? 'Removed negative keywords' : 'Removed keywords'; impact = 'medium'; }
    else if (sensitive){ text = 'Removed a targeting setting'; group = 'Targeting settings'; impact = 'medium'; }
    else { text = 'Removed ' + noun.toLowerCase(); group = 'Removed ' + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'medium'; }
  } else {
    var bits = [];
    if (has('status')){ var s0 = pcPick_(o, 'status'), s1 = pcPick_(n, 'status'); if (s1){ bits.push((s1 === 'PAUSED' ? 'Paused' : (s1 === 'ENABLED' ? 'Turned on' : (s1 === 'REMOVED' ? 'Removed' : pcPretty_(s1)))) + (kw ? ' keyword "' + kw + '"' : ' ' + noun.toLowerCase())); group = (s1 === 'PAUSED' ? 'Paused ' : (s1 === 'ENABLED' ? 'Turned on ' : 'Status of ')) + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'medium'; void s0; } }
    if (has('amountmicros')){ bits.push('Daily budget ' + pcMicros_(pcPick_(o, 'amount_micros')) + ' to ' + pcMicros_(pcPick_(n, 'amount_micros'))); group = 'Budget changes'; impact = 'high'; }
    if (has('cpcbidmicros')){ bits.push('Max CPC ' + (pcMicros_(pcPick_(o, 'cpc_bid_micros')) || 'none') + ' to ' + (pcMicros_(pcPick_(n, 'cpc_bid_micros')) || 'none') + (kw ? ' on "' + kw + '"' : '')); group = 'Bid changes'; impact = 'medium'; }
    if (has('targetcpamicros')){ var tc = function(x){ return pcMicros_(pcPick_(x, 'target_cpa.target_cpa_micros') || pcPick_(x, 'maximize_conversions.target_cpa_micros')); }; bits.push('Target CPA ' + (tc(o) || 'none') + ' to ' + (tc(n) || 'none')); group = 'Bid strategy changes'; impact = 'high'; }
    if (has('biddingstrategytype')){ bits.push('Bid strategy ' + (pcBidName_(o) || 'unknown') + ' to ' + (pcBidName_(n) || 'unknown')); group = 'Bid strategy changes'; impact = 'high'; }
    if (has('finalurls')){ bits.push('Final URL changed'); group = 'Ad and URL edits'; impact = 'medium'; }
    if (has('headlines') || has('descriptions')){ bits.push('Ad text edited'); group = 'Ad and URL edits'; impact = 'medium'; }
    if (has('bidmodifier') && !sensitive){ bits.push('Bid adjustment changed'); group = 'Bid adjustments'; impact = 'medium'; }
    if (sensitive && !bits.length){ bits.push('Changed a targeting setting'); group = 'Targeting settings'; impact = 'medium'; }
    if (has('name') && !bits.length){ bits.push('Renamed ' + noun.toLowerCase()); group = 'Renames'; }
    if (!bits.length){ var shown = pcFieldList_(fields); bits.push(noun + ' edited' + (shown.length && !sensitive ? ': ' + shown.slice(0, 3).join(', ').toLowerCase() : '')); group = noun + ' edits'; }
    text = bits.join('. ');
  }
  return { text: text, group: group, impact: impact, type: type };
}
var PC_BIDNAME = { MANUAL_CPC: 'Manual CPC', ENHANCED_CPC: 'Enhanced CPC', MAXIMIZE_CONVERSIONS: 'Maximize conversions', MAXIMIZE_CONVERSION_VALUE: 'Maximize conversion value', TARGET_CPA: 'Target CPA', TARGET_ROAS: 'Target ROAS', TARGET_SPEND: 'Maximize clicks', TARGET_IMPRESSION_SHARE: 'Target impression share', MANUAL_CPM: 'Manual CPM', MANUAL_CPV: 'Manual CPV', TARGET_CPM: 'Target CPM', TARGET_CPV: 'Target CPV', FIXED_CPM: 'Fixed CPM', COMMISSION: 'Commission', PERCENT_CPC: 'Percent CPC' };
function pcBidLabel_(v){ return PC_BIDNAME[v] || pcPretty_(v); }
var PC_SENS = /location|geo|proximity|ageRange|gender|parental|income|userList|audience|userInterest|customAudience|combinedAudience|lifeEvent/i;
function pcJson_(v){ if (typeof v === 'string'){ try { return JSON.parse(v); } catch (e) { return {}; } } return v || {}; }
function pcMoney_(v){ return v === undefined || v === null || v === '' ? '' : prMoney_(Number(v) / 1e6); }
function pcOnOff_(v){ return v === true ? 'On' : (v === false ? 'Off' : ''); }
function pcStatus_(s){ return { ENABLED: 'On', PAUSED: 'Paused', REMOVED: 'Removed' }[s] || (s ? pcPretty_(s) : ''); }
function pcLines_(x, f){ var v = pcPick_(x, f); return (Array.isArray(v) ? v : []).map(function(h){ return String((h && h.text) || ''); }).filter(function(t){ return t; }); }
function pcAd_(x){ return x && x.ad ? x.ad : (x || {}); }
function pcDiff_(type, op, o, n, fields){
  var out = [], norm = fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); });
  function has(x){ return norm.some(function(f){ return f.indexOf(x) > -1; }); }
  function push(f, a, b, an, bn){ if (a === b && op === 'UPDATE') return; out.push({ f: f, a: a === undefined || a === null ? '' : String(a), b: b === undefined || b === null ? '' : String(b), an: an, bn: bn }); }
  if (PC_SENS.test(JSON.stringify(o) + JSON.stringify(n) + fields.join(','))) return out;
  var kw = pcPick_(n, 'keyword.text') || pcPick_(o, 'keyword.text');
  if (op === 'CREATE' || op === 'REMOVE'){
    var src = op === 'CREATE' ? n : o, mt = pcPick_(src, 'keyword.match_type');
    if (kw) push(pcPick_(src, 'negative') ? 'Negative keyword' : 'Keyword', op === 'CREATE' ? '' : kw + (mt ? ' (' + String(mt).toLowerCase() + ')' : ''), op === 'CREATE' ? kw + (mt ? ' (' + String(mt).toLowerCase() + ')' : '') : '');
    else if (type === 'CAMPAIGN_BUDGET' && pcPick_(n, 'amount_micros')) push('Daily budget', '', pcMoney_(pcPick_(n, 'amount_micros')), null, Number(pcPick_(n, 'amount_micros')) / 1e6);
    else if ((type === 'AD_GROUP_AD' || type === 'AD') && op === 'CREATE'){ var ad = pcAd_(n), hl = pcLines_(ad, 'responsive_search_ad.headlines'); if (hl.length) push('Headlines', '', hl.slice(0, 15).join(' | ')); var fu = (pcPick_(ad, 'final_urls') || [])[0]; if (fu) push('Final URL', '', fu); }
    else if (pcPick_(src, 'name')) push(op === 'CREATE' ? 'Created' : 'Removed', op === 'CREATE' ? '' : pcPick_(src, 'name'), op === 'CREATE' ? pcPick_(src, 'name') : '');
    return out;
  }
  if (has('status')) push('Status', pcStatus_(pcPick_(o, 'status')), pcStatus_(pcPick_(n, 'status')));
  if (has('amountmicros')){ var a0 = pcPick_(o, 'amount_micros'), a1 = pcPick_(n, 'amount_micros'); push('Daily budget', pcMoney_(a0), pcMoney_(a1), a0 ? Number(a0) / 1e6 : null, a1 ? Number(a1) / 1e6 : null); }
  if (has('biddingstrategytype')) push('Bid strategy', pcBidLabel_(pcPick_(o, 'bidding_strategy_type')), pcBidLabel_(pcPick_(n, 'bidding_strategy_type')));
  if (has('targetcpamicros')){ var tc = function(x){ return pcPick_(x, 'target_cpa.target_cpa_micros') || pcPick_(x, 'maximize_conversions.target_cpa_micros'); }; push('Target CPA', pcMoney_(tc(o)) || 'None', pcMoney_(tc(n)) || 'None', tc(o) ? Number(tc(o)) / 1e6 : null, tc(n) ? Number(tc(n)) / 1e6 : null); }
  if (has('targetroas')){ var tr = function(x){ var v = pcPick_(x, 'target_roas.target_roas') || pcPick_(x, 'maximize_conversion_value.target_roas'); return v ? Math.round(Number(v) * 100) + '%' : 'None'; }; push('Target ROAS', tr(o), tr(n)); }
  if (has('cpcbidceiling')) push('Max CPC limit', pcMoney_(pcPick_(o, 'maximize_clicks.cpc_bid_ceiling_micros') || pcPick_(o, 'target_spend.cpc_bid_ceiling_micros')) || 'None', pcMoney_(pcPick_(n, 'maximize_clicks.cpc_bid_ceiling_micros') || pcPick_(n, 'target_spend.cpc_bid_ceiling_micros')) || 'None');
  if (has('cpcbidmicros')) push('Max CPC' + (kw ? ' for "' + kw + '"' : ''), pcMoney_(pcPick_(o, 'cpc_bid_micros')) || 'None', pcMoney_(pcPick_(n, 'cpc_bid_micros')) || 'None', Number(pcPick_(o, 'cpc_bid_micros') || 0) / 1e6, Number(pcPick_(n, 'cpc_bid_micros') || 0) / 1e6);
  if (has('matchtype')) push('Match type', String(pcPick_(o, 'keyword.match_type') || '').toLowerCase(), String(pcPick_(n, 'keyword.match_type') || '').toLowerCase());
  if (has('targetsearchnetwork')) push('Search partners', pcOnOff_(pcPick_(o, 'network_settings.target_search_network')), pcOnOff_(pcPick_(n, 'network_settings.target_search_network')));
  if (has('targetcontentnetwork')) push('Display Network', pcOnOff_(pcPick_(o, 'network_settings.target_content_network')), pcOnOff_(pcPick_(n, 'network_settings.target_content_network')));
  if (has('finalurls')){ var u0 = (pcPick_(pcAd_(o), 'final_urls') || pcPick_(o, 'final_urls') || [])[0], u1 = (pcPick_(pcAd_(n), 'final_urls') || pcPick_(n, 'final_urls') || [])[0]; push('Final URL', u0 || '', u1 || ''); }
  ['headlines', 'descriptions'].forEach(function(part){
    if (!has(part)) return;
    var x0 = pcLines_(pcAd_(o), 'responsive_search_ad.' + part), x1 = pcLines_(pcAd_(n), 'responsive_search_ad.' + part);
    var gone = x0.filter(function(t){ return x1.indexOf(t) < 0; }), added = x1.filter(function(t){ return x0.indexOf(t) < 0; });
    if (gone.length || added.length) push(part === 'headlines' ? 'Headlines' : 'Descriptions', gone.join(' | ') || 'Nothing removed', added.join(' | ') || 'Nothing added');
  });
  if (has('name') && !out.length) push('Name', pcPick_(o, 'name'), pcPick_(n, 'name'));
  if (has('bidmodifier')) push('Bid adjustment', pcPick_(o, 'bid_modifier') ? Math.round((Number(pcPick_(o, 'bid_modifier')) - 1) * 100) + '%' : 'None', pcPick_(n, 'bid_modifier') ? Math.round((Number(pcPick_(n, 'bid_modifier')) - 1) * 100) + '%' : 'None');
  return out;
}
function pcCat_(type, op, o, n, fields, diff){
  var f = fields.join(',').toLowerCase().replace(/_/g, ''), kw = pcPick_(n, 'keyword.text') || pcPick_(o, 'keyword.text'), neg = pcPick_(n, 'negative') || pcPick_(o, 'negative');
  if (/^(SHARED_SET|SHARED_CRITERION|CAMPAIGN_SHARED_SET)$/.test(type)) return 'Negatives';
  if (type === 'CAMPAIGN_BUDGET') return 'Budget';
  if (/BID_MODIFIER/.test(type)) return 'Targeting';
  if (/ASSET/.test(type)) return 'Assets';
  if (type === 'AD_GROUP_AD' || type === 'AD') return op === 'UPDATE' && /status/.test(f) && !/ad\./.test(f) && !/headlines|descriptions|finalurls/.test(f) ? 'Ads' : 'Ads';
  if (type === 'AD_GROUP_CRITERION' || type === 'CAMPAIGN_CRITERION'){
    if (kw) return neg ? 'Negatives' : (/cpcbid/.test(f) ? 'Bids' : 'Keywords');
    return 'Targeting';
  }
  if (type === 'CAMPAIGN'){
    if (op !== 'UPDATE') return 'Structure';
    if (/bidding|targetcpa|targetroas|maximize|targetspend|targetimpression|manualcpc|biddingstrategy/.test(f)) return 'Bidding';
    if (/status/.test(f)) return 'Status';
    return 'Settings';
  }
  if (type === 'AD_GROUP'){
    if (op !== 'UPDATE') return 'Structure';
    if (/cpcbid|cpmbid|targetcpa/.test(f)) return 'Bids';
    if (/status/.test(f)) return 'Status';
    return 'Settings';
  }
  return 'Other';
}
/* ===== What each change was, in plain words =====
   Google's change history often holds only the fields that changed, not the item itself.
   So every changed item is looked up by its ID: the keyword, the place, the sitelink, the ad.
   Audiences stay generic, and demographic or ZIP code targeting is flagged for Fair Housing. */
var PC_LANG = { '1000': 'English', '1001': 'German', '1002': 'French', '1003': 'Spanish', '1004': 'Italian', '1005': 'Japanese', '1009': 'Danish', '1010': 'Dutch', '1012': 'Korean', '1014': 'Portuguese', '1017': 'Chinese (simplified)', '1018': 'Chinese (traditional)', '1019': 'Arabic', '1023': 'Hindi', '1031': 'Russian', '1040': 'Vietnamese', '1042': 'Tagalog' };
var PC_DAY = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday' };
var PC_DEVICE = { '30000': 'Computers', '30001': 'Mobile phones', '30002': 'Tablets', '30004': 'TV screens' };
var PC_DEVTYPE = { DESKTOP: 'Computers', MOBILE: 'Mobile phones', TABLET: 'Tablets', CONNECTED_TV: 'TV screens', OTHER: 'Other devices' };
var PC_ASSET = {
  SITELINK: ['Sitelink', 'sitelinks', 'An extra link shown under the ad.'],
  CALLOUT: ['Callout', 'callouts', 'A short extra line shown with the ad.'],
  STRUCTURED_SNIPPET: ['Structured snippet', 'structured snippets', 'A list of features shown with the ad.'],
  CALL: ['Call', 'call assets', 'The phone number shown with the ad.'],
  IMAGE: ['Image', 'images', 'A picture shown with the ad.'],
  AD_IMAGE: ['Image', 'images', 'A picture shown with the ad.'],
  MARKETING_IMAGE: ['Image', 'images', 'A picture Google can use in ads.'],
  SQUARE_MARKETING_IMAGE: ['Square image', 'square images', 'A picture Google can use in ads.'],
  PORTRAIT_MARKETING_IMAGE: ['Portrait image', 'portrait images', 'A picture Google can use in ads.'],
  LOGO: ['Logo', 'logos', 'The logo shown with the ad.'],
  LANDSCAPE_LOGO: ['Wide logo', 'wide logos', 'The logo shown with the ad.'],
  BUSINESS_NAME: ['Business name', 'business names', 'The name shown with the ad.'],
  BUSINESS_LOGO: ['Logo', 'logos', 'The logo shown with the ad.'],
  HEADLINE: ['Headline', 'headlines', 'A headline Google can use in ads.'],
  LONG_HEADLINE: ['Long headline', 'long headlines', 'A long headline Google can use in ads.'],
  DESCRIPTION: ['Description', 'descriptions', 'A description Google can use in ads.'],
  YOUTUBE_VIDEO: ['Video', 'videos', 'A video Google can use in ads.'],
  LEAD_FORM: ['Lead form', 'lead forms', 'A form people can fill in straight from the ad.'],
  PROMOTION: ['Promotion', 'promotions', 'An offer shown with the ad.'],
  PRICE: ['Price', 'price assets', 'Prices shown with the ad.'],
  CALL_TO_ACTION_SELECTION: ['Call to action', 'calls to action', 'The button text on the ad.'],
  CALL_TO_ACTION: ['Call to action', 'calls to action', 'The button text on the ad.'],
  MOBILE_APP: ['App', 'app assets', 'An app link shown with the ad.'],
  LOCATION: ['Location', 'location assets', 'The address shown with the ad.'],
  TEXT: ['Text', 'text assets', 'Text Google can use in ads.'],
  PAGE_FEED: ['Page feed', 'page feeds', 'Pages Google can send people to.']
};
var PC_ASSET_LVL = { CUSTOMER_ASSET: 'account', CAMPAIGN_ASSET: 'campaign', AD_GROUP_ASSET: 'ad group', ASSET_GROUP_ASSET: 'asset group', ASSET_SET_ASSET: 'asset set', ASSET: '' };
var PC_LOCOPT = { PRESENCE: 'People in your locations', PRESENCE_OR_INTEREST: 'People in or interested in your locations', SEARCH_INTEREST: 'People searching for your locations' };
function pcHour_(h, m){ h = Number(h) || 0; var mm = { ZERO: '00', FIFTEEN: '15', THIRTY: '30', FORTY_FIVE: '45' }[m] || '00'; return (h % 12 === 0 ? 12 : h % 12) + ':' + mm + (h < 12 || h === 24 ? ' AM' : ' PM'); }
function pcRnIds_(rn){ return (String(rn || '').split('/').pop() || '').split('~'); }
function pcVal_(v){ return v !== undefined && v !== null && v !== ''; }
function pcPctMod_(x){ return pcVal_(x) ? (Number(x) >= 1 ? '+' : '') + Math.round((Number(x) - 1) * 100) + '%' : ''; }
function pcField_(f){ var last = pcSnake_(String(f || '').split('.').pop()); if (PC_FIELD_NAME[last]) return PC_FIELD_NAME[last]; if (PC_AD_FIELD[last]) return PC_AD_FIELD[last]; return String(f || '').split('.').pop().replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, function(c){ return c.toUpperCase(); }); }

/* one change event, before it is described */
function pcParse_(r){
  var type = pcS_(r, 'change_event.change_resource_type'), op = pcS_(r, 'change_event.resource_change_operation'), key = PC_KEY[type] || pcCamel_(String(type || '').toLowerCase());
  var oldR = pcJson_(pcPick_(r, 'change_event.old_resource')), newR = pcJson_(pcPick_(r, 'change_event.new_resource'));
  var fields = String(pcPick_(r, 'change_event.changed_fields') || '').split(',').map(function(f){ return f.trim(); }).filter(function(f){ return f; });
  var at = pcS_(r, 'change_event.change_date_time'), ct = pcS_(r, 'change_event.client_type');
  var campId = (/campaigns\/(\d+)/.exec(pcS_(r, 'change_event.campaign')) || [])[1] || '', agId = (/adGroups\/(\d+)/.exec(pcS_(r, 'change_event.ad_group')) || [])[1] || '';
  return { at: at.slice(0, 19), day: at.slice(0, 10), type: type, op: op, o: (key && oldR[key]) || {}, n: (key && newR[key]) || {}, fields: fields, rn: pcS_(r, 'change_event.change_resource_name'),
    campId: campId, agId: /^(CAMPAIGN|CAMPAIGN_BUDGET|CUSTOMER_ASSET|CAMPAIGN_ASSET|CAMPAIGN_CRITERION|CAMPAIGN_ASSET_SET|CAMPAIGN_BID_MODIFIER)$/.test(type) ? '' : agId,
    auto: ct === 'GOOGLE_ADS_RECOMMENDATIONS_SUBSCRIPTION' || ct === 'INTERNAL_TOOL', rec: ct === 'GOOGLE_ADS_RECOMMENDATIONS', raw: r };
}
/* the asset behind an asset link, as a resource name */
function pcAssetRn_(e, cid){
  if (!(e.type in PC_ASSET_LVL)) return '';
  if (e.type === 'ASSET') return e.rn;
  var a = pcPick_(e.n, 'asset') || pcPick_(e.o, 'asset'); if (a) return String(a);
  var ids = pcRnIds_(e.rn), id = e.type === 'CUSTOMER_ASSET' ? ids[0] : ids[1];
  var c = cid || ((/customers\/(\d+)/.exec(e.rn) || [])[1] || '');
  return pcIdOk_(id) && c ? 'customers/' + c + '/assets/' + id : '';
}
function pcAssetFt_(e, asset){
  var ids = pcRnIds_(e.rn), ft = pcPick_(e.n, 'field_type') || pcPick_(e.o, 'field_type');
  if (!ft) ft = e.type === 'CUSTOMER_ASSET' ? ids[1] : (/^(CAMPAIGN|AD_GROUP|ASSET_GROUP)_ASSET$/.test(e.type) ? ids[2] : '');
  if (!ft || !PC_ASSET[ft]) ft = pcPick_(asset, 'type') || pcPick_(e.n, 'type') || pcPick_(e.o, 'type') || ft || '';
  return String(ft || '');
}
function pcAssetLabel_(x){
  if (!x) return '';
  var v = pcPick_(x, 'sitelink_asset.link_text') || pcPick_(x, 'callout_asset.callout_text') || pcPick_(x, 'text_asset.text') || pcPick_(x, 'call_asset.phone_number') || pcPick_(x, 'lead_form_asset.headline') || pcPick_(x, 'promotion_asset.promotion_target') || pcPick_(x, 'youtube_video_asset.youtube_video_title');
  if (v) return String(v);
  var sh = pcPick_(x, 'structured_snippet_asset.header'); if (sh) return sh + ': ' + [].concat(pcPick_(x, 'structured_snippet_asset.values') || []).slice(0, 6).join(', ');
  var w = pcPick_(x, 'image_asset.full_size.width_pixels'), h = pcPick_(x, 'image_asset.full_size.height_pixels');
  if (w && h) return (pcPick_(x, 'name') ? pcPick_(x, 'name') + ', ' : 'Image, ') + w + ' by ' + h;
  if (pcPick_(x, 'youtube_video_asset.youtube_video_id')) return 'YouTube video ' + pcPick_(x, 'youtube_video_asset.youtube_video_id');
  return pcPick_(x, 'name') ? String(pcPick_(x, 'name')) : '';
}


/* ===== exact detail: every headline, image and video that changed ===== */
/* fields Google writes on every save, which nobody can change: never listed as edits */
var PC_HIDE = /(^|\.)(added_by_google_ads|addedbygoogleads|resource_name|id|policy_summary\w*|ad_strength|action_items|primary_status\w*|system_managed_resource_source)$/i;
var PC_FIELD_NAME = { ad_group_ad_asset_automation_settings: 'Google automatic asset settings', asset_automation_settings: 'Google automatic asset settings', final_urls: 'Final URL', final_mobile_urls: 'Mobile final URL', cpc_bid_micros: 'Max CPC', tracking_url_template: 'Tracking template', final_url_suffix: 'Final URL suffix', url_custom_parameters: 'Custom parameters', display_url: 'Display URL' };
var PC_AD_FIELD = { headlines: 'Headlines', long_headlines: 'Long headlines', long_headline: 'Long headline', descriptions: 'Descriptions', marketing_images: 'Images', square_marketing_images: 'Square images', portrait_marketing_images: 'Portrait images', tall_portrait_marketing_images: 'Tall images', logo_images: 'Logos', square_logo_images: 'Logos', landscape_logo_images: 'Wide logos', videos: 'Videos', youtube_videos: 'Videos', images: 'Images', business_name: 'Business name', call_to_action_text: 'Call to action', call_to_actions: 'Calls to action', carousel_cards: 'Carousel cards', path1: 'Display path 1', path2: 'Display path 2', breadcrumb1: 'Display path 1', breadcrumb2: 'Display path 2', lead_form_only: 'Lead form only', companion_banners: 'Companion banners', in_stream: 'Video settings' };
var PC_AD_KIND = { RESPONSIVE_SEARCH_AD: 'Responsive search ad', EXPANDED_TEXT_AD: 'Text ad', RESPONSIVE_DISPLAY_AD: 'Responsive display ad', DEMAND_GEN_MULTI_ASSET_AD: 'Demand Gen image ad', DEMAND_GEN_VIDEO_RESPONSIVE_AD: 'Demand Gen video ad', DEMAND_GEN_CAROUSEL_AD: 'Demand Gen carousel ad', DEMAND_GEN_PRODUCT_AD: 'Demand Gen product ad', VIDEO_RESPONSIVE_AD: 'Video ad', VIDEO_AD: 'Video ad', IMAGE_AD: 'Image ad', CALL_AD: 'Call ad', APP_AD: 'App ad', LOCAL_AD: 'Local ad', SMART_CAMPAIGN_AD: 'Smart campaign ad' };
var PC_AUTO_TYPE = { TEXT_ASSET_AUTOMATION: 'Google writes extra text', GENERATE_VERTICAL_YOUTUBE_VIDEOS: 'Google makes vertical videos', GENERATE_SHORTER_YOUTUBE_VIDEOS: 'Google makes shorter videos', GENERATE_ENHANCED_YOUTUBE_VIDEOS: 'Google improves videos', GENERATE_IMAGE_ENHANCEMENT: 'Google improves images', GENERATE_IMAGE_EXTRACTION: 'Google takes images from the website', GENERATE_DESIGN_VERSIONS_FOR_IMAGES: 'Google makes design versions of images', GENERATE_LANDING_PAGE_PREVIEW: 'Google shows a landing page preview', FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION: 'Google writes text from the final URL' };
function pcSnake_(k) { return String(k || '').replace(/([A-Z])/g, '_$1').toLowerCase(); }
function pcFieldList_(fields) {
  var seen = {}, out = [];
  (fields || []).forEach(function (f) { if (PC_HIDE.test(pcSnake_(f))) return; var n = pcField_(f); if (!seen[n]) { seen[n] = 1; out.push(n); } });
  return out;
}
function pcAssetItem_(rn, L) {
  rn = String(rn || '');
  var a = (L && L.asset && L.asset[rn]) || {}, it = { rn: rn, id: rn.split('/').pop() };
  var ty = pcPick_(a, 'type'); if (ty) it.ty = String(ty);
  var nm = pcPick_(a, 'name'); if (pcVal_(nm)) it.nm = prClean_(String(nm), 120);
  var tx = pcPick_(a, 'text_asset.text') || pcPick_(a, 'sitelink_asset.link_text') || pcPick_(a, 'callout_asset.callout_text'); if (pcVal_(tx)) it.t = pcNoDash_(prClean_(String(tx), 200));
  var u = String(pcPick_(a, 'image_asset.full_size.url') || ''); if (/^https:\/\/[\w.-]+\//.test(u)) it.u = u.slice(0, 500);
  var w = pcPick_(a, 'image_asset.full_size.width_pixels'), h = pcPick_(a, 'image_asset.full_size.height_pixels'); if (w && h) { it.w = Number(w); it.h = Number(h); }
  var yt = String(pcPick_(a, 'youtube_video_asset.youtube_video_id') || ''); if (/^[\w-]{6,20}$/.test(yt)) it.yt = yt;
  var ytt = pcPick_(a, 'youtube_video_asset.youtube_video_title'); if (pcVal_(ytt)) it.nm = pcNoDash_(prClean_(String(ytt), 120));
  if (!it.t && !it.nm && !it.u && !it.yt) it.nm = pcAssetLabel_(a) || 'Asset ' + it.id;
  return it;
}
function pcItem_(x, L) {
  if (x === undefined || x === null || x === '') return null;
  if (typeof x === 'string') return /customers\/\d+\/assets\/\d+$/.test(x) ? pcAssetItem_(x, L) : { t: pcNoDash_(prClean_(x, 200)) };
  if (typeof x !== 'object') return null;
  if (pcVal_(x.text)) return { t: pcNoDash_(prClean_(String(x.text), 200)) };
  if (x.asset) return pcAssetItem_(x.asset, L);
  return null;
}
function pcItems_(v, L) {
  if (Object.prototype.toString.call(v) === '[object Array]') { var l = v.map(function (x) { return pcItem_(x, L); }).filter(function (x) { return x; }); return l.length || !v.length ? l : null; }
  if (v && typeof v === 'object' && (pcVal_(v.text) || v.asset)) return [pcItem_(v, L)];
  return null;
}
function pcItemKey_(it) { return it.rn || 't:' + (it.t || ''); }
function pcItemLabel_(it) { return it.t ? '"' + it.t + '"' : (it.nm || (it.yt ? 'Video ' + it.yt : (it.w ? 'Image, ' + it.w + ' by ' + it.h : 'Asset ' + it.id))); }
function pcPrim_(v) { if (v === true) return 'On'; if (v === false) return 'Off'; if (v === undefined || v === null) return ''; if (typeof v === 'object') return ''; return pcNoDash_(prClean_(String(v), 200)); }
/* the ad's own kind of content, such as responsiveSearchAd or demandGenMultiAssetAd */
function pcTyped_(ad) { var out = {}; Object.keys(ad || {}).forEach(function (k) { var v = ad[k]; if (v && typeof v === 'object' && Object.prototype.toString.call(v) !== '[object Array]' && /Ad$/.test(k)) out[k] = v; }); return out; }
function pcFirstHeadline_(ad) {
  var t = pcTyped_(ad), ks = Object.keys(t);
  for (var i = 0; i < ks.length; i++) { var h = t[ks[i]].headlines || t[ks[i]].longHeadlines || (t[ks[i]].longHeadline ? [t[ks[i]].longHeadline] : null); if (h && h.length && h[0] && h[0].text) return String(h[0].text); }
  return '';
}
function pcAdRows_(e, L) {
  var oA = pcAd_(e.o), nA = pcAd_(e.n), rows = [], to = pcTyped_(oA), tn = pcTyped_(nA), keys = {};
  Object.keys(to).concat(Object.keys(tn)).forEach(function (k) { keys[k] = 1; });
  Object.keys(keys).forEach(function (tk) {
    var a = to[tk] || {}, b = tn[tk] || {}, fk = {};
    Object.keys(a).concat(Object.keys(b)).forEach(function (f) { fk[f] = 1; });
    Object.keys(fk).forEach(function (f) {
      var sn = pcSnake_(f), va = a[f], vb = b[f];
      if (PC_HIDE.test(sn) || JSON.stringify(va) === JSON.stringify(vb)) return;
      var label = PC_AD_FIELD[sn] || pcField_(sn), la = pcItems_(va, L), lb = pcItems_(vb, L);
      if (la || lb) {
        la = la || []; lb = lb || [];
        var ka = {}, kb = {};
        la.forEach(function (x) { ka[pcItemKey_(x)] = 1; }); lb.forEach(function (x) { kb[pcItemKey_(x)] = 1; });
        var add = e.op === 'REMOVE' ? [] : lb.filter(function (x) { return e.op === 'CREATE' || !ka[pcItemKey_(x)]; });
        var rem = e.op === 'CREATE' ? [] : la.filter(function (x) { return e.op === 'REMOVE' || !kb[pcItemKey_(x)]; });
        if (!add.length && !rem.length) { rows.push({ f: label, a: '', b: 'Order or pinning changed', m: 'The same items, arranged differently.' }); return; }
        rows.push({ f: label, add: add.slice(0, 15), rem: rem.slice(0, 15), more: Math.max(0, add.length - 15) + Math.max(0, rem.length - 15), a: rem.map(pcItemLabel_).join(' | '), b: add.map(pcItemLabel_).join(' | '), m: /image|logo|banner/i.test(label) ? 'Pictures the ad can show.' : (/video/i.test(label) ? 'Videos the ad can show.' : (/headline|description|business|call/i.test(label) ? 'Text the ad can show.' : '')) });
      } else if (typeof va !== 'object' && typeof vb !== 'object') rows.push({ f: label, a: pcPrim_(va), b: pcPrim_(vb) });
    });
  });
  [['final_urls', 'Final URL'], ['final_mobile_urls', 'Mobile final URL'], ['display_url', 'Display URL']].forEach(function (p) {
    var va = pcPick_(oA, p[0]), vb = pcPick_(nA, p[0]);
    if (JSON.stringify(va) === JSON.stringify(vb)) return;
    va = [].concat(va || [])[0] || ''; vb = [].concat(vb || [])[0] || '';
    if (va || vb) rows.push({ f: p[1], a: String(va), b: String(vb), m: 'The page people land on after a click.' });
  });
  if (e.op === 'UPDATE') {
    var n0 = pcPick_(oA, 'name'), n1 = pcPick_(nA, 'name');
    if (pcVal_(n1) && n0 !== n1 && pcVal_(n0)) rows.push({ f: 'Ad name', a: String(n0), b: String(n1), m: 'Only the name changed.' });
  }
  var s0 = pcPick_(e.o, 'ad_group_ad_asset_automation_settings') || [], s1 = pcPick_(e.n, 'ad_group_ad_asset_automation_settings') || [], st = {};
  [].concat(s0).forEach(function (x) { if (x && x.assetAutomationType) (st[x.assetAutomationType] = st[x.assetAutomationType] || {}).a = x.assetAutomationStatus; });
  [].concat(s1).forEach(function (x) { if (x && x.assetAutomationType) (st[x.assetAutomationType] = st[x.assetAutomationType] || {}).b = x.assetAutomationStatus; });
  Object.keys(st).forEach(function (k) {
    var v = st[k], on = function (x) { return x === 'OPTED_IN' ? 'On' : (x === 'OPTED_OUT' ? 'Off' : ''); };
    if (v.a === v.b) return;
    rows.push({ f: PC_AUTO_TYPE[k] || pcPretty_(k), a: on(v.a), b: on(v.b) || 'Changed', m: 'Whether Google may create or improve this ad\u2019s content on its own.' });
  });
  return rows;
}
function pcRowLine_(d) {
  if (d.add || d.rem) {
    var bits = [];
    if (d.add && d.add.length) bits.push('added ' + d.add.slice(0, 3).map(pcItemLabel_).join(', ') + (d.add.length > 3 ? ' and ' + (d.add.length - 3) + ' more' : ''));
    if (d.rem && d.rem.length) bits.push('removed ' + d.rem.slice(0, 3).map(pcItemLabel_).join(', ') + (d.rem.length > 3 ? ' and ' + (d.rem.length - 3) + ' more' : ''));
    return d.f + ': ' + (bits.join('; ') || d.b);
  }
  return d.f + (d.a && d.b ? ': ' + d.a + ' to ' + d.b : (d.b ? ': ' + d.b : (d.a ? ': ' + d.a + ' (removed)' : '')));
}

/* look up every item that changed, by its ID; a failed lookup retries with fewer fields */
function PC_LOOKUP_SPECS_(P){
  return [
    ['cc', 'campaign_criterion', 'campaign_criterion.resource_name', true, [
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'bid_modifier', 'keyword.text', 'keyword.match_type', 'location.geo_target_constant', 'language.language_constant', 'ad_schedule.day_of_week', 'ad_schedule.start_hour', 'ad_schedule.start_minute', 'ad_schedule.end_hour', 'ad_schedule.end_minute', 'proximity.radius', 'proximity.radius_units', 'proximity.address.city_name', 'device.type', 'placement.url', 'content_label.type', 'ip_block.ip_address', 'mobile_application.name', 'youtube_channel.channel_id', 'youtube_video.video_id', 'topic.path', 'webpage.criterion_name', 'keyword_theme.free_form_keyword_theme', 'negative_keyword_list.shared_set']),
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'keyword.text', 'keyword.match_type', 'location.geo_target_constant', 'language.language_constant', 'device.type', 'placement.url']),
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative'])]],
    ['agc', 'ad_group_criterion', 'ad_group_criterion.resource_name', true, [
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'bid_modifier', 'keyword.text', 'keyword.match_type', 'placement.url', 'youtube_channel.channel_id', 'youtube_video.video_id', 'topic.path', 'mobile_application.name', 'webpage.criterion_name']),
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'keyword.text', 'keyword.match_type']),
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative'])]],
    ['asset', 'asset', 'asset.resource_name', true, [
      P('asset', ['resource_name', 'id', 'name', 'type', 'final_urls', 'sitelink_asset.link_text', 'sitelink_asset.description1', 'sitelink_asset.description2', 'callout_asset.callout_text', 'text_asset.text', 'structured_snippet_asset.header', 'structured_snippet_asset.values', 'call_asset.phone_number', 'youtube_video_asset.youtube_video_title', 'youtube_video_asset.youtube_video_id', 'lead_form_asset.headline', 'promotion_asset.promotion_target', 'image_asset.full_size.width_pixels', 'image_asset.full_size.height_pixels', 'image_asset.full_size.url']),
      P('asset', ['resource_name', 'id', 'name', 'type', 'final_urls', 'sitelink_asset.link_text', 'callout_asset.callout_text', 'text_asset.text', 'youtube_video_asset.youtube_video_title', 'youtube_video_asset.youtube_video_id', 'image_asset.full_size.width_pixels', 'image_asset.full_size.height_pixels']),
      P('asset', ['resource_name', 'id', 'name', 'type', 'sitelink_asset.link_text', 'callout_asset.callout_text', 'text_asset.text']),
      P('asset', ['resource_name', 'id', 'name', 'type'])]],
    ['ad', 'ad_group_ad', 'ad_group_ad.resource_name', true, [
      P('ad_group_ad', ['resource_name', 'status', 'ad.id', 'ad.type', 'ad.name', 'ad.final_urls', 'ad.responsive_search_ad.headlines', 'ad.responsive_display_ad.headlines']),
      P('ad_group_ad', ['resource_name', 'status', 'ad.id', 'ad.type', 'ad.final_urls']),
      P('ad_group_ad', ['resource_name', 'ad.id', 'ad.type'])]],
    ['adId', 'ad_group_ad', 'ad_group_ad.ad.id', false, [
      P('ad_group_ad', ['resource_name', 'status', 'ad.id', 'ad.type', 'ad.name', 'ad.final_urls', 'ad.responsive_search_ad.headlines', 'ad.responsive_display_ad.headlines']),
      P('ad_group_ad', ['resource_name', 'ad.id', 'ad.type'])]],
    ['ag', 'ad_group', 'ad_group.id', false, ['ad_group.id, ad_group.name']],
    ['bm', 'ad_group_bid_modifier', 'ad_group_bid_modifier.resource_name', true, [P('ad_group_bid_modifier', ['resource_name', 'criterion_id', 'device.type', 'bid_modifier']), P('ad_group_bid_modifier', ['resource_name', 'criterion_id'])]],
    ['aset', 'asset_set', 'asset_set.resource_name', true, [P('asset_set', ['resource_name', 'name', 'type'])]]
  ];
}
/* looks up every changed item by its ID, for all communities in one pass. Resource names carry the
   account ID, so one table serves every community. A lookup Google rejects is retried with fewer fields. */
function pcLookup_(s, groups){
  var L = { cc: {}, agc: {}, asset: {}, ad: {}, adId: {}, ag: {}, bm: {}, aset: {}, geo: {} }, pending = [], allEvents = [];
  var P = function(pre, list){ return list.map(function(f){ return pre + '.' + f; }).join(', '); };
  var specs = PC_LOOKUP_SPECS_(P);
  groups.forEach(function(gp){
  var cid = gp.cid, events = gp.events;
  var want = { cc: {}, agc: {}, asset: {}, ad: {}, adId: {}, ag: {}, bm: {}, aset: {} };
  allEvents = allEvents.concat(events);
  events.forEach(function(e){
    var ids = pcRnIds_(e.rn);
    if (e.type === 'CAMPAIGN_CRITERION' && e.rn) want.cc[e.rn] = 1;
    else if (e.type === 'AD_GROUP_CRITERION' && e.rn) want.agc[e.rn] = 1;
    else if (e.type === 'AD_GROUP_AD' && e.rn) want.ad[e.rn] = 1;
    else if (e.type === 'AD' && pcIdOk_(ids[0])) want.adId[ids[0]] = 1;
    else if (e.type === 'AD_GROUP_BID_MODIFIER' && e.rn) want.bm[e.rn] = 1;
    else if (e.type === 'CAMPAIGN_ASSET_SET' && pcIdOk_(ids[1])) want.aset['customers/' + cid + '/assetSets/' + ids[1]] = 1;
    else if (e.type === 'ASSET_SET' && e.rn) want.aset[e.rn] = 1;
    var arn = pcAssetRn_(e, cid); if (arn) want.asset[arn] = 1;
    if (e.type === 'AD_GROUP_AD' || e.type === 'AD') (JSON.stringify([e.o, e.n]).match(/customers\/\d+\/assets\/\d+/g) || []).forEach(function(rn){ want.asset[rn] = 1; });
    if (e.agId && pcIdOk_(e.agId)) want.ag[e.agId] = 1;
  });
  specs.forEach(function(sp){
    var list = Object.keys(want[sp[0]]).slice(0, sp[0] === 'asset' ? 1200 : 600);
    for (var i = 0; i < list.length; i += 150) pending.push({ cid: cid, sp: sp, part: list.slice(i, i + 150), t: 0 });
  });
  });
  function q(p){ return 'SELECT ' + p.sp[4][p.t] + ' FROM ' + p.sp[1] + ' WHERE ' + p.sp[2] + ' IN (' + (p.sp[3] ? "'" + p.part.join("', '") + "'" : p.part.join(', ')) + ')'; }
  function take(kind, row){
    if (kind === 'cc') L.cc[pcS_(row, 'campaign_criterion.resource_name')] = row.campaignCriterion;
    else if (kind === 'agc') L.agc[pcS_(row, 'ad_group_criterion.resource_name')] = row.adGroupCriterion;
    else if (kind === 'asset') L.asset[pcS_(row, 'asset.resource_name')] = row.asset;
    else if (kind === 'ad' || kind === 'adId'){ L.ad[pcS_(row, 'ad_group_ad.resource_name')] = row.adGroupAd; L.adId[pcS_(row, 'ad_group_ad.ad.id')] = row.adGroupAd; }
    else if (kind === 'ag') L.ag[pcS_(row, 'ad_group.id')] = pcS_(row, 'ad_group.name');
    else if (kind === 'bm') L.bm[pcS_(row, 'ad_group_bid_modifier.resource_name')] = row.adGroupBidModifier;
    else if (kind === 'aset') L.aset[pcS_(row, 'asset_set.resource_name')] = row.assetSet;
  }
  try {
    for (var round = 0; round < 3 && pending.length; round++){
      var res = pcRun_(pending.map(function(p){ return { cid: p.cid, q: q(p) }; }), s), next = [];
      res.forEach(function(r, i){
        var p = pending[i];
        if (r.error){ if (p.t + 1 < p.sp[4].length) next.push({ cid: p.cid, sp: p.sp, part: p.part, t: p.t + 1 }); return; }
        (r.rows || []).forEach(function(row){ take(p.sp[0], row); });
      });
      pending = next;
    }
  } catch (err) {}
  /* places: named from Google's own list, including removed ones found by their ID */
  var geo = {};
  allEvents.forEach(function(e){ var g = e.type === 'CAMPAIGN_CRITERION' ? pcCritGeo_(e, L) : ''; if (g) geo[g] = 1; });
  var gl = Object.keys(geo).slice(0, 600);
  if (gl.length){
    try {
      var gj = []; for (var j = 0; j < gl.length; j += 150) gj.push({ cid: groups[0].cid, q: "SELECT geo_target_constant.resource_name, geo_target_constant.canonical_name, geo_target_constant.name, geo_target_constant.target_type FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('" + gl.slice(j, j + 150).map(function(id){ return 'geoTargetConstants/' + id; }).join("', '") + "')" });
      pcRun_(gj, s).forEach(function(r){ (r.rows || []).forEach(function(g){
        var id = pcS_(g, 'geo_target_constant.resource_name').replace(/\D/g, ''), ty = pcS_(g, 'geo_target_constant.target_type');
        L.geo[id] = { name: String(pcS_(g, 'geo_target_constant.canonical_name') || pcS_(g, 'geo_target_constant.name')).split(',').join(', '), type: ty, zip: /postal/i.test(ty) };
      }); });
    } catch (err) {}
  }
  return L;
}
/* the place ID of a location setting; a setting Google says nothing about is tried as a place by its own ID */
function pcCritGeo_(e, L){
  var live = L.cc[e.rn] || {}, src = e.op === 'REMOVE' ? e.o : e.n;
  var g = pcPick_(src, 'location.geo_target_constant') || pcPick_(e.o, 'location.geo_target_constant') || pcPick_(live, 'location.geo_target_constant');
  if (g) return String(g).replace(/\D/g, '');
  var crit = pcRnIds_(e.rn)[1] || '', type = pcPick_(live, 'type') || pcPick_(src, 'type');
  if (type && type !== 'LOCATION') return '';
  var known = ['keyword', 'language', 'adSchedule', 'proximity', 'device', 'placement', 'userList', 'userInterest', 'ageRange', 'gender', 'parentalStatus', 'incomeRange', 'contentLabel', 'ipBlock', 'topic', 'webpage', 'youtubeChannel', 'youtubeVideo', 'mobileApplication', 'keywordTheme', 'negativeKeywordList', 'customAudience', 'combinedAudience', 'audience'];
  var any = known.some(function(k){ return src[k] || e.o[k] || live[k]; }) || /keyword|language|schedule|proximity|device|placement|audience|userlist|age|gender|parental|income/i.test(e.fields.join(','));
  if (any || !pcIdOk_(crit) || PC_DEVICE[crit] || PC_LANG[crit]) return '';
  return crit;
}

/* plain meaning of one before and after row */
function pcMean_(f, a, b){
  var add = !a && b, gone = a && !b;
  if (/^Daily budget/.test(f)) return 'How much the campaign can spend on an average day.';
  if (/^Bid strategy/.test(f)) return 'How Google sets each bid. A new strategy relearns for about a week.';
  if (/^Target CPA/.test(f)) return 'The cost per lead Google aims for.';
  if (/^Target ROAS/.test(f)) return 'The return on ad spend Google aims for.';
  if (/^Max CPC/.test(f)) return 'The most Google can bid for one click.';
  if (/^Match type/.test(f)) return 'How closely a search must match the keyword.';
  if (/^Search partners/.test(f)) return 'Whether ads also show on Google partner search sites.';
  if (/^Display Network/.test(f)) return 'Whether search ads also show on websites in the Display Network.';
  if (/^Final URL/.test(f)) return 'The page people land on after a click.';
  if (/^Headlines|^Descriptions/.test(f)) return 'Text shown in the ad.';
  if (/^Location option/.test(f)) return 'Who counts as being in your target area.';
  if (/^(Name|Renamed)\b|\(name\)$/.test(f)) return 'Only the name changed. Results are not affected.';
  if (/tracking|url suffix|custom parameter/i.test(f)) return 'Tracking on the links. Ads are not affected unless a link breaks.';
  if (/^Bid adjustment/.test(f)) return 'Bids go up or down by this much in this case.';
  if (/^(Status|.*\(status\))$/.test(f) || /^(On|Paused|Removed)$/.test(b)) return b === 'Paused' ? 'It stopped running.' : (b === 'On' ? 'It started running.' : (b === 'Removed' ? 'It was deleted.' : 'Whether it can run.'));
  if (/^Start date|^End date/.test(f)) return 'When the campaign is allowed to run.';
  if (add) return 'New.';
  if (gone) return 'Taken away.';
  return '';
}
function pcCritMean_(kind, op, neg, st){
  var add = op === 'CREATE', rm = op === 'REMOVE';
  if (st === 'Paused') return kind === 'Keyword' ? (neg ? 'This blocked term stopped applying.' : 'Ads stopped showing for this keyword.') : 'This setting stopped applying.';
  if (st === 'On') return kind === 'Keyword' ? (neg ? 'This term is blocked again.' : 'Ads can show for this keyword again.') : 'This setting applies again.';
  if (st === 'Removed') return kind === 'Keyword' ? 'This keyword was deleted.' : 'This setting was deleted.';
  var M = {
    'Keyword': [add ? 'Ads can show for searches like this.' : (rm ? 'Ads no longer show for searches like this.' : 'This keyword changed.'), add ? 'Ads stop showing for searches with this term.' : (rm ? 'Searches with this term can show ads again.' : 'This blocked term changed.')],
    'Location': [add ? 'Ads can show to people in this place.' : (rm ? 'This place is no longer targeted.' : 'Bids for this place changed.'), add ? 'Ads stop showing to people in this place.' : (rm ? 'People in this place can see ads again.' : 'This excluded place changed.')],
    'Radius': [add ? 'Ads can show to people within this distance.' : (rm ? 'This area is no longer targeted.' : 'Bids for this area changed.'), add ? 'Ads stop showing within this distance.' : 'People in this area can see ads again.'],
    'Language': [add ? 'Ads show to people who use Google in this language.' : (rm ? 'This language is no longer targeted.' : 'This language setting changed.')],
    'Ad schedule': [add ? 'Ads run during these hours on this day.' : (rm ? 'These hours are no longer in the schedule.' : 'Bids during these hours went up or down.')],
    'Device': ['Bids on this device go up or down by this much. Minus 100% stops ads on it.'],
    'Placement': [add ? 'Ads can show on this site, app or video.' : (rm ? 'This site is no longer targeted.' : 'This placement changed.'), add ? 'Ads stop showing on this site, app or video.' : 'Ads can show on this site again.'],
    'YouTube channel': [add ? 'Ads can show on this channel.' : 'This channel is no longer targeted.', add ? 'Ads stop showing on this channel.' : 'Ads can show on this channel again.'],
    'YouTube video': [add ? 'Ads can show on this video.' : 'This video is no longer targeted.', add ? 'Ads stop showing on this video.' : 'Ads can show on this video again.'],
    'App': [add ? 'Ads can show in this app.' : 'This app is no longer targeted.', add ? 'Ads stop showing in this app.' : 'Ads can show in this app again.'],
    'Content exclusion': ['Ads stop showing next to this kind of content.', add ? 'Ads stop showing next to this kind of content.' : 'Ads can show next to this content again.'],
    'Topic': [add ? 'Ads can show on pages about this topic.' : 'This topic is no longer targeted.', add ? 'Ads stop showing on pages about this topic.' : 'Ads can show on these pages again.'],
    'IP exclusion': ['People on this internet address stop seeing ads.', add ? 'People on this internet address, often the office, stop seeing ads.' : 'This internet address can see ads again.'],
    'Webpage': [add ? 'Dynamic ads can send people to these pages.' : 'These pages are no longer used.', add ? 'Dynamic ads stop using these pages.' : 'These pages can be used again.'],
    'Keyword theme': [add ? 'A theme Google uses to find searches for this campaign.' : 'This theme is no longer used.'],
    'Negative keyword list': ['A shared list of blocked search terms.', add ? 'A shared list of blocked search terms now applies here.' : (rm ? 'This shared list of blocked terms no longer applies here.' : 'This shared list changed.')],
    'Audience': ['An audience list or segment. Details are not shown, for Fair Housing.'],
    'Demographic': ['Housing ads must not target by age, gender, family status or income. Check this setting.'],
    'Brand list': [add ? 'Ads can show for searches about these brands.' : 'This brand list no longer applies.', add ? 'Ads stop showing for searches about these brands.' : 'This brand exclusion no longer applies.'],
    'Product group': ['Which products this campaign can show.']
  };
  var m = M[kind]; if (!m) return add ? 'A targeting setting was added.' : (rm ? 'A targeting setting was taken away.' : 'A targeting setting changed.');
  return neg && m[1] ? m[1] : m[0];
}

/* targeting settings and keywords */
function pcCritDesc_(e, L){
  var live = (e.type === 'CAMPAIGN_CRITERION' ? L.cc : L.agc)[e.rn] || {}, src = e.op === 'REMOVE' ? e.o : e.n;
  function g(p){ var v = pcPick_(src, p); if (!pcVal_(v)) v = pcPick_(e.o, p); if (!pcVal_(v)) v = pcPick_(live, p); return v; }
  var crit = String(g('criterion_id') || pcRnIds_(e.rn)[1] || ''), neg = !!g('negative'), type = String(g('type') || ''), fl = e.fields.join(',');
  function is(t, path, re){ return type === t || (path && pcVal_(g(path))) || (re && re.test(fl)); }
  var kind = '', val = '', fh = false, kw = '';
  if (is('KEYWORD', 'keyword.text', /keyword\.(text|matchType)/)){ kind = 'Keyword'; kw = g('keyword.text') || ''; var mt = g('keyword.match_type'); val = kw ? '"' + kw + '"' + (mt ? ' (' + String(mt).toLowerCase() + ')' : '') : 'Keyword ' + crit; }
  else if (is('LOCATION', 'location', /(^|,)location\./) || (e.type === 'CAMPAIGN_CRITERION' && L.geo[pcCritGeo_(e, L)])){ kind = 'Location'; var byId = !type && !pcVal_(g('location')), gid = pcCritGeo_(e, L) || String(g('location.geo_target_constant') || '').replace(/\D/g, ''); var gi = L.geo[gid]; val = gi ? gi.name + ' (' + (gi.zip ? 'ZIP code, housing ads must not target ZIP codes' : pcPretty_(gi.type).toLowerCase()) + (byId ? ', matched by its ID' : '') + ')' : 'Place ' + gid; if (gi && gi.zip) fh = true; }
  else if (is('PROXIMITY', 'proximity', /proximity/)){ kind = 'Radius'; var rad = g('proximity.radius'); val = (rad ? rad + ' ' + String(g('proximity.radius_units') || 'MILES').toLowerCase() : 'A radius') + (g('proximity.address.city_name') ? ' around ' + g('proximity.address.city_name') : ''); }
  else if (is('LANGUAGE', 'language', /(^|,)language/) || (!type && PC_LANG[crit] && e.type === 'CAMPAIGN_CRITERION')){ kind = 'Language'; var lid = String(g('language.language_constant') || crit).replace(/\D/g, ''); val = PC_LANG[lid] || 'Language ' + lid; }
  else if (is('AD_SCHEDULE', 'ad_schedule', /adSchedule/)){ kind = 'Ad schedule'; val = g('ad_schedule.day_of_week') ? (PC_DAY[g('ad_schedule.day_of_week')] || pcPretty_(g('ad_schedule.day_of_week'))) + ' ' + pcHour_(g('ad_schedule.start_hour'), g('ad_schedule.start_minute')) + ' to ' + pcHour_(g('ad_schedule.end_hour'), g('ad_schedule.end_minute')) : 'Schedule slot ' + crit; }
  else if (is('DEVICE', 'device', /(^|,)device/) || (!type && PC_DEVICE[crit])){ kind = 'Device'; val = PC_DEVTYPE[g('device.type')] || PC_DEVICE[crit] || pcPretty_(g('device.type')); }
  else if (is('PLACEMENT', 'placement.url', /placement/)){ kind = 'Placement'; val = g('placement.url') || 'Placement ' + crit; }
  else if (is('YOUTUBE_CHANNEL', 'youtube_channel', /youtubeChannel/)){ kind = 'YouTube channel'; val = g('youtube_channel.channel_id') || 'Channel ' + crit; }
  else if (is('YOUTUBE_VIDEO', 'youtube_video', /youtubeVideo/)){ kind = 'YouTube video'; val = g('youtube_video.video_id') || 'Video ' + crit; }
  else if (is('MOBILE_APPLICATION', 'mobile_application', /mobileApplication/)){ kind = 'App'; val = g('mobile_application.name') || 'App ' + crit; }
  else if (is('MOBILE_APP_CATEGORY', 'mobile_app_category', /mobileAppCategory/)){ kind = 'App'; val = 'An app category'; }
  else if (is('CONTENT_LABEL', 'content_label', /contentLabel/)){ kind = 'Content exclusion'; val = g('content_label.type') ? pcPretty_(g('content_label.type')) : 'Content type ' + crit; }
  else if (is('TOPIC', 'topic', /(^|,)topic/)){ kind = 'Topic'; var tp = g('topic.path'); val = tp ? [].concat(tp).join(' > ') : 'Topic ' + crit; }
  else if (is('IP_BLOCK', 'ip_block', /ipBlock/)){ kind = 'IP exclusion'; val = g('ip_block.ip_address') || 'An IP address'; neg = true; }
  else if (is('WEBPAGE', 'webpage', /webpage/)){ kind = 'Webpage'; val = g('webpage.criterion_name') || 'Pages ' + crit; }
  else if (is('KEYWORD_THEME', 'keyword_theme', /keywordTheme/)){ kind = 'Keyword theme'; val = g('keyword_theme.free_form_keyword_theme') || 'Theme ' + crit; }
  else if (is('NEGATIVE_KEYWORD_LIST', 'negative_keyword_list', /negativeKeywordList/)){ kind = 'Negative keyword list'; val = 'List ' + (String(g('negative_keyword_list.shared_set') || '').split('/').pop() || crit); }
  else if (is('BRAND_LIST', 'brand_list', /brandList/)){ kind = 'Brand list'; val = 'A brand list'; }
  else if (is('LISTING_SCOPE', 'listing_scope', /listingScope/) || is('LISTING_GROUP', 'listing_group', /listingGroup/)){ kind = 'Product group'; val = 'Product group ' + crit; }
  else if (/^(AGE_RANGE|GENDER|PARENTAL_STATUS|INCOME_RANGE)$/.test(type) || pcVal_(g('age_range')) || pcVal_(g('gender')) || pcVal_(g('parental_status')) || pcVal_(g('income_range')) || /ageRange|gender|parentalStatus|incomeRange/.test(fl)){ kind = 'Demographic'; val = 'Demographic setting'; fh = true; }
  else if (/^(USER_LIST|USER_INTEREST|CUSTOM_AUDIENCE|COMBINED_AUDIENCE|AUDIENCE|CUSTOM_AFFINITY|CUSTOM_INTENT|LIFE_EVENT)$/.test(type) || /userList|userInterest|customAudience|combinedAudience|audience|customAffinity|customIntent|lifeEvent/.test(JSON.stringify(src) + JSON.stringify(live) + fl)){ kind = 'Audience'; val = 'Audience segment'; }
  else { kind = type ? pcPretty_(type) : 'Targeting setting'; val = type ? kind + ' ' + crit : 'Setting ID ' + crit + ' (Google did not say what kind)'; }
  var st0 = pcPick_(e.o, 'status'), st1 = pcPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && pcVal_(st1) && st1 !== st0 ? pcStatus_(st1) : '';
  var kwv = kind === 'Keyword' || kind === 'Negative keyword list';
  var verb = e.op === 'CREATE' ? (neg && !kwv ? 'Excluded' : 'Added') : (e.op === 'REMOVE' ? (neg && !kwv ? 'Stopped excluding' : 'Removed') : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : 'Changed')));
  var label = kind === 'Keyword' ? (neg ? 'Negative keyword' : 'Keyword') : (neg && kind !== 'IP exclusion' && kind !== 'Content exclusion' && kind !== 'Negative keyword list' ? 'Excluded ' + kind.toLowerCase() : kind);
  var plural = { 'Keyword': neg ? 'negative keywords' : 'keywords', 'Location': 'locations', 'Radius': 'radius targets', 'Language': 'languages', 'Ad schedule': 'ad schedule times', 'Device': 'device bids', 'Placement': 'placements', 'App': 'apps', 'Content exclusion': 'content exclusions', 'Topic': 'topics', 'IP exclusion': 'IP exclusions', 'Webpage': 'webpages', 'Audience': 'audience segments', 'Demographic': 'demographic settings', 'Negative keyword list': 'negative keyword lists', 'YouTube channel': 'YouTube channels', 'YouTube video': 'YouTube videos', 'Keyword theme': 'keyword themes', 'Brand list': 'brand lists', 'Product group': 'product groups' }[kind] || kind.toLowerCase() + 's';
  var diff = [], mean = pcCritMean_(kind, e.op, neg, stTo);
  if (e.op === 'CREATE' || e.op === 'REMOVE'){
    var bm = pcPick_(e.n, 'bid_modifier');
    diff.push({ f: label, k: label, a: e.op === 'REMOVE' ? val : '', b: e.op === 'CREATE' ? val + (pcVal_(bm) && Number(bm) !== 1 ? ', bid ' + pcPctMod_(bm) : '') : '', m: mean });
  } else {
    var nf = e.fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); }), has = function(x){ return nf.some(function(f){ return f.indexOf(x) > -1; }); }, ch = 0;
    var row = function(a, b, m){ diff.push({ f: label + ': ' + val, k: label, a: a, b: b, m: m }); ch++; };
    if (has('status')) row(pcStatus_(st0) || 'Unknown', pcStatus_(st1) || 'Unknown', mean);
    if (has('bidmodifier')) row('Bid ' + (pcPctMod_(pcPick_(e.o, 'bid_modifier')) || '0%'), 'Bid ' + (pcPctMod_(pcPick_(e.n, 'bid_modifier')) || '0%'), kind === 'Device' ? pcCritMean_('Device') : 'Bids for this setting go up or down by this much.');
    if (has('cpcbidmicros')) row('Max CPC ' + (pcMoney_(pcPick_(e.o, 'cpc_bid_micros')) || 'none'), 'Max CPC ' + (pcMoney_(pcPick_(e.n, 'cpc_bid_micros')) || 'none'), 'The most Google can bid for one click on this keyword.');
    if (has('matchtype')) row(String(pcPick_(e.o, 'keyword.match_type') || '').toLowerCase() || 'Old match type', String(pcPick_(e.n, 'keyword.match_type') || '').toLowerCase() || 'New match type', 'How closely a search must match the keyword.');
    if (has('finalurls')) row((pcPick_(e.o, 'final_urls') || [])[0] || 'None', (pcPick_(e.n, 'final_urls') || [])[0] || 'None', 'The page people land on after a click.');
    if (!ch) { var fl2 = pcFieldList_(e.fields); row('', fl2.length ? 'Edited: ' + fl2.join(', ') : 'Saved again, with nothing a person can change', mean); }
  }
  var imp = /^(Location|Radius|Language|Audience|Demographic|Ad schedule|Device|Keyword|Negative keyword list)$/.test(kind) ? 'medium' : 'low';
  if (kind === 'Device' && /stops|-100/.test(JSON.stringify(diff))) imp = 'high';
  var cat = kind === 'Keyword' ? (neg ? 'Negatives' : (/Max CPC/.test(JSON.stringify(diff)) ? 'Bids' : 'Keywords')) : (kind === 'Negative keyword list' ? 'Negatives' : 'Targeting');
  return { text: verb + ' ' + (kind === 'Keyword' ? (neg ? 'negative keyword ' : 'keyword ') + val : kind.toLowerCase() + ': ' + val), group: verb + ' ' + plural, impact: imp, diff: diff, fh: fh, cat: cat };
}
/* sitelinks, callouts, images and every other asset */
function pcAssetDesc_(e, L){
  var arn = pcAssetRn_(e), live = L.asset[arn] || {}, ft = pcAssetFt_(e, live);
  var info = PC_ASSET[ft] || [ft ? pcPretty_(ft) : 'Asset', ft ? pcPretty_(ft).toLowerCase() + 's' : 'assets', 'Extra detail shown with the ad.'];
  var lvl = PC_ASSET_LVL[e.type] || '', id = arn.split('/').pop();
  var label = pcAssetLabel_(live) || pcAssetLabel_(e.op === 'REMOVE' ? e.o : e.n) || pcAssetLabel_(e.o) || (info[0] + ' ' + id);
  var st0 = pcPick_(e.o, 'status'), st1 = pcPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && pcVal_(st1) && st1 !== st0 ? pcStatus_(st1) : '';
  var verb = e.op === 'CREATE' ? 'Added' : (e.op === 'REMOVE' ? 'Removed' : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : (stTo === 'Removed' ? 'Removed' : 'Edited'))));
  var where = lvl === 'account' ? ' Applies to every campaign in the account.' : '';
  var diff = [];
  if (e.op === 'CREATE') diff.push({ f: info[0], k: info[0], a: '', b: label, m: info[2] + where });
  else if (e.op === 'REMOVE' || stTo === 'Removed') diff.push({ f: info[0], k: info[0], a: label, b: '', m: 'No longer shown. ' + info[2] + where });
  else if (stTo) diff.push({ f: info[0] + ': ' + label, k: info[0], a: pcStatus_(st0) || 'On', b: stTo, m: (stTo === 'Paused' ? 'Stopped showing. ' : 'Showing again. ') + info[2] });
  else {
    ['name', 'sitelink_asset.link_text', 'sitelink_asset.description1', 'sitelink_asset.description2', 'callout_asset.callout_text', 'text_asset.text', 'structured_snippet_asset.header', 'call_asset.phone_number', 'lead_form_asset.headline', 'promotion_asset.promotion_target'].forEach(function(p){
      var a0 = pcPick_(e.o, p), b0 = pcPick_(e.n, p); if ((pcVal_(a0) || pcVal_(b0)) && a0 !== b0) diff.push({ f: info[0] + ' ' + pcField_(p).toLowerCase(), k: info[0], a: pcVal_(a0) ? String(a0) : '', b: pcVal_(b0) ? String(b0) : '', m: info[2] });
    });
    var u0 = (pcPick_(e.o, 'final_urls') || [])[0], u1 = (pcPick_(e.n, 'final_urls') || [])[0]; if (u0 !== u1 && (u0 || u1)) diff.push({ f: info[0] + ' link: ' + label, k: info[0], a: u0 || '', b: u1 || '', m: 'The page people land on from this ' + info[0].toLowerCase() + '.' });
    if (!diff.length) { var fl1 = pcFieldList_(e.fields); diff.push({ f: info[0] + ': ' + label, k: info[0], a: '', b: fl1.length ? 'Edited: ' + fl1.join(', ') : 'Saved again, with nothing a person can change', m: info[2] }); }
  }
  if (arn && (e.op === 'CREATE' || e.op === 'REMOVE' || stTo)) { var ai = pcAssetItem_(arn, L); diff[0].fl = info[0]; if (e.op === 'REMOVE' || stTo === 'Removed' || stTo === 'Paused') diff[0].rem = [ai]; else diff[0].add = [ai]; }
  return { text: verb + ' ' + (lvl ? lvl + ' ' : '') + info[0].toLowerCase() + ': ' + label, group: verb + ' ' + (lvl ? lvl + ' ' : '') + info[1], impact: e.op === 'UPDATE' && !stTo ? 'low' : 'medium', diff: diff, cat: 'Assets' };
}
/* ads, named by their first headline */
function pcAdDesc_(e, L, out){
  var ids = pcRnIds_(e.rn), adId = e.type === 'AD' ? ids[0] : ids[1], live = (e.type === 'AD' ? L.adId[adId] : L.ad[e.rn]) || L.adId[adId] || {};
  var ad = pcPick_(live, 'ad') || {}, own = pcAd_(e.op === 'REMOVE' ? e.o : e.n);
  var hl = pcLines_(own, 'responsive_search_ad.headlines');
  if (!hl.length) { var fh0 = pcFirstHeadline_(own) || pcFirstHeadline_(pcAd_(e.o)); if (fh0) hl = [fh0]; }
  if (!hl.length) hl = pcLines_(ad, 'responsive_search_ad.headlines');
  if (!hl.length) hl = pcLines_(ad, 'responsive_display_ad.headlines');
  if (!hl.length) { var fh1 = pcFirstHeadline_(ad); if (fh1) hl = [fh1]; }
  var tk0 = Object.keys(pcTyped_(own)).concat(Object.keys(pcTyped_(pcAd_(e.o))))[0] || '';
  var tp = pcPick_(own, 'type') || (tk0 ? pcSnake_(tk0).toUpperCase() : '') || pcPick_(ad, 'type');
  var kind = PC_AD_KIND[tp] || (tp ? pcPretty_(tp).replace(/ ad$/i, '') + ' ad' : 'Ad');
  var nm0 = pcPick_(ad, 'name') || pcPick_(own, 'name') || pcPick_(pcAd_(e.o), 'name');
  var label = nm0 && !/^Migrated Ad \d+$/.test(nm0) ? String(nm0) : (hl[0] ? '"' + hl[0] + '"' + (hl.length > 1 ? ' and ' + (hl.length - 1) + (hl.length === 2 ? ' more headline' : ' more headlines') : '') : (nm0 || 'ad ID ' + adId));
  var st0 = pcPick_(e.o, 'status'), st1 = pcPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && pcVal_(st1) && st1 !== st0 ? pcStatus_(st1) : '';
  var verb = e.op === 'CREATE' ? 'Created' : (e.op === 'REMOVE' || stTo === 'Removed' ? 'Removed' : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : 'Edited')));
  var rich = pcAdRows_(e, L);
  var diff = rich.length ? rich : (out.diff || []).filter(function(d){ return d.f !== 'Status'; });
  if (verb === 'Removed') diff = [{ f: kind, k: 'Ad', a: label, b: '', m: 'This ad no longer runs.' }];
  else if (stTo) diff.unshift({ f: kind + ': ' + label, k: 'Ad', a: pcStatus_(st0) || 'On', b: stTo, m: stTo === 'Paused' ? 'This ad stopped running.' : 'This ad started running.' });
  else if (e.op === 'CREATE') diff.unshift({ f: kind, k: 'Ad', a: '', b: label, m: 'A new ad that can start running.' });
  else if (!diff.length) { var fl0 = pcFieldList_(e.fields); diff.push({ f: kind + ': ' + label, k: 'Ad', a: '', b: fl0.length ? 'Edited: ' + fl0.join(', ') : 'Saved again, with nothing a person can change', m: 'The ad changed. An edited ad goes back through Google review.' }); }
  else diff.forEach(function(d){ d.k = 'Ad'; d.fl = d.f; d.f = d.f + ' of ' + label; });
  return { text: verb + ' ' + (/^Demand Gen/.test(kind) ? kind : kind.toLowerCase()) + ': ' + label, group: verb + ' ads', impact: 'medium', diff: diff, cat: 'Ads', adLabel: kind + ': ' + label, adRn: e.type === 'AD_GROUP_AD' ? e.rn : String(pcPick_(live, 'resource_name') || '') };
}
function pcBmDesc_(e, L, out){
  var live = L.bm[e.rn] || {}, ids = pcRnIds_(e.rn), crit = String(pcPick_(live, 'criterion_id') || ids[1] || '');
  var dev = PC_DEVTYPE[pcPick_(e.n, 'device.type') || pcPick_(e.o, 'device.type') || pcPick_(live, 'device.type')] || PC_DEVICE[crit];
  var it = pcPick_(e.n, 'interaction_type.type') || pcPick_(e.o, 'interaction_type.type');
  var what = dev ? dev : (it ? pcPretty_(it) : 'Setting ' + crit), k = dev ? 'Device bid' : (it ? 'Call bid' : 'Bid adjustment');
  var b0 = pcPick_(e.o, 'bid_modifier'), b1 = pcPick_(e.op === 'REMOVE' ? {} : e.n, 'bid_modifier');
  var diff = [{ f: k + ': ' + what, k: k, a: e.op === 'CREATE' ? '' : (pcPctMod_(b0) || '0%'), b: e.op === 'REMOVE' ? 'No adjustment' : (pcPctMod_(b1) || '0%'), m: dev ? pcCritMean_('Device') : 'Bids go up or down by this much in this case.' }];
  return { text: (e.op === 'REMOVE' ? 'Removed ' : 'Changed ') + k.toLowerCase() + ' for ' + what.toLowerCase(), group: (e.op === 'REMOVE' ? 'Removed ' : 'Changed ') + k.toLowerCase() + 's', impact: /-100/.test(diff[0].b) ? 'high' : 'medium', diff: diff, cat: 'Targeting' };
}
function pcAsetDesc_(e, L, out){
  var ids = pcRnIds_(e.rn), rn = e.type === 'ASSET_SET' ? e.rn : (pcPick_(e.n, 'asset_set') || pcPick_(e.o, 'asset_set') || ''), live = L.aset[rn] || L.aset[String(e.rn).replace(/campaignAssetSets\/\d+~/, 'assetSets/')] || {};
  var name = pcPick_(live, 'name') || pcPick_(e.n, 'name') || pcPick_(e.o, 'name') || 'Asset set ' + (ids[1] || ids[0]), tp = pcPick_(live, 'type') ? pcPretty_(pcPick_(live, 'type')).toLowerCase() : 'asset set';
  var verb = e.op === 'CREATE' ? (e.type === 'CAMPAIGN_ASSET_SET' ? 'Linked' : 'Created') : (e.op === 'REMOVE' ? (e.type === 'CAMPAIGN_ASSET_SET' ? 'Unlinked' : 'Removed') : 'Edited');
  return { text: verb + ' ' + tp + ': ' + name, group: verb + ' asset sets', impact: 'low', diff: [{ f: 'Asset set (' + tp + ')', k: 'Asset set', a: e.op === 'CREATE' ? '' : name, b: e.op === 'REMOVE' ? '' : name, m: 'A group of assets, such as locations, that ads can use.' }], cat: 'Assets' };
}
/* fields Google lists for campaigns and ad groups that the main diff does not cover */
function pcMoreRows_(e, rows){
  if (rows.length || e.op !== 'UPDATE') return rows;
  var fl = e.fields.join(',');
  if (/geoTargetTypeSetting/.test(fl)){
    ['positive_geo_target_type', 'negative_geo_target_type'].forEach(function(p, i){ var a0 = pcPick_(e.o, 'geo_target_type_setting.' + p), b0 = pcPick_(e.n, 'geo_target_type_setting.' + p); if (a0 !== b0 && (a0 || b0)) rows.push({ f: 'Location option' + (i ? ' for exclusions' : ''), k: 'Location option', a: PC_LOCOPT[a0] || pcPretty_(a0), b: PC_LOCOPT[b0] || pcPretty_(b0) }); });
    if (!rows.length) rows.push({ f: 'Location option', k: 'Location option', a: '', b: 'Changed' });
    return rows;
  }
  if (/targetingSetting|audience/i.test(fl)) return [{ f: 'Audience setting', k: 'Audience setting', a: '', b: 'Changed', m: 'How audience lists are used. Details are not shown, for Fair Housing.' }];
  e.fields.filter(function(f){ return !PC_HIDE.test(pcSnake_(f)); }).slice(0, 8).forEach(function(f){
    var a0 = pcPick_(e.o, f), b0 = pcPick_(e.n, f), prim = function(v){ return v === undefined || v === null || typeof v !== 'object'; };
    if (/status/i.test(f)) return;
    rows.push({ f: pcField_(f), k: pcField_(f), a: prim(a0) && pcVal_(a0) ? String(a0) : '', b: prim(b0) && pcVal_(b0) ? String(b0) : 'Changed' });
  });
  return rows;
}
/* puts the words on one event, after the lookups */
function pcDescribe_(e, L, names){
  var t = pcText_(e.raw), out = { text: t.text, group: t.group, impact: t.impact, diff: [], fh: false, cat: '' };
  var sens = PC_SENS.test(JSON.stringify(e.o) + JSON.stringify(e.n) + e.fields.join(','));
  if (/CRITERION$/.test(e.type)) out = pcCritDesc_(e, L);
  else if (e.type in PC_ASSET_LVL) out = pcAssetDesc_(e, L);
  else {
    out.diff = pcDiff_(e.type, e.op, e.o, e.n, e.fields);
    if (e.type === 'AD_GROUP_AD' || e.type === 'AD') out = pcAdDesc_(e, L, out);
    else if (/BID_MODIFIER$/.test(e.type)) out = pcBmDesc_(e, L, out);
    else if (/ASSET_SET$/.test(e.type)) out = pcAsetDesc_(e, L, out);
    else {
      out.diff = pcMoreRows_(e, out.diff);
      if (/Location option/.test(JSON.stringify(out.diff))){ out.text = 'Changed location options'; out.group = 'Location option changes'; out.cat = 'Targeting'; }
      if (e.type === 'AD_GROUP'){
        var agName = L.ag[e.agId] || pcPick_(e.n, 'name') || pcPick_(e.o, 'name') || ('ad group ' + e.agId);
        out.diff.forEach(function(d){ d.f = agName + ' (' + d.f.toLowerCase() + ')'; });
        if (!/"/.test(out.text)) out.text = out.text + ': ' + agName;
      }
      if (e.type === 'CAMPAIGN' && e.op !== 'UPDATE'){ var cn = (names.camps[e.campId] || {}).name || pcPick_(e.n, 'name') || pcPick_(e.o, 'name') || ''; if (cn) out.text = (e.op === 'CREATE' ? 'Created campaign: ' : 'Removed campaign: ') + cn; }
    }
  }
  var diff = out.diff && out.diff.length ? out.diff : [{ f: out.text, k: out.text, a: '', b: '' }];
  diff.forEach(function(d){ if (!d.m) d.m = pcMean_(d.f, d.a, d.b); if (!d.k) d.k = d.f; });
  e.text = pcNoDash_(out.text); e.group = out.group; e.impact = out.impact || 'low'; e.diff = diff; e.adRn = out.adRn || ''; e.adLabel = out.adLabel || '';
  e.fh = !!out.fh || (sens && /Demographic/.test(JSON.stringify(diff)));
  e.cat = out.cat || pcCat_(e.type, e.op, e.o, e.n, e.fields, diff);
  e.stOnly = e.op === 'UPDATE' && e.fields.length > 0 && e.fields.every(function(f){ return /status/i.test(f); });
  e.whole = e.type === 'CAMPAIGN' && (e.op !== 'UPDATE' || e.stOnly);
  delete e.raw; delete e.o; delete e.n;
  return e;
}

/* ============================ change history: pull from Google Ads ============================ */
var PC_EV_FIELDS = 'change_event.change_date_time, change_event.change_resource_type, change_event.resource_change_operation, change_event.changed_fields, change_event.client_type, change_event.old_resource, change_event.new_resource, change_event.campaign, change_event.ad_group, change_event.change_resource_name';
var PC_SUM_NOUN = { AD_GROUP: ['ad group', 'ad groups', 'Structure'], AD_GROUP_AD: ['ad', 'ads', 'Ads'], AD_GROUP_CRITERION: ['keyword or ad group setting', 'keywords or ad group settings', 'Keywords'], CAMPAIGN: ['campaign setting', 'campaign settings', 'Settings'], CAMPAIGN_CRITERION: ['campaign targeting or negative', 'campaign targeting or negatives', 'Targeting'], AD_GROUP_BID_MODIFIER: ['bid adjustment', 'bid adjustments', 'Targeting'], CAMPAIGN_SHARED_SET: ['shared list on a campaign', 'shared lists on campaigns', 'Negatives'], SHARED_SET: ['shared list', 'shared lists', 'Negatives'], ASSET: ['asset', 'assets', 'Assets'], CUSTOMER_ASSET: ['account asset', 'account assets', 'Assets'], CAMPAIGN_ASSET: ['campaign asset', 'campaign assets', 'Assets'], AD_GROUP_ASSET: ['ad group asset', 'ad group assets', 'Assets'], ASSET_GROUP: ['asset group', 'asset groups', 'Structure'], ASSET_GROUP_ASSET: ['asset group asset', 'asset group assets', 'Assets'], CAMPAIGN_ASSET_SET: ['asset set', 'asset sets', 'Assets'], ASSET_SET: ['asset set', 'asset sets', 'Assets'], COMBINED_AUDIENCE: ['audience', 'audiences', 'Targeting'] };

/* reads new changes for every included community and saves them */
function pcPull_(s) {
  var accts = prAccounts_(s), today = prToday_(), oldest = prAdd_(today, -29), sumFrom = prAdd_(today, -89);
  if (!accts.length) throw new Error('No communities are selected yet. Open Settings first.');
  var store = pcStore_(), jobs = [], froms = {}, prevIds = {};
  accts.forEach(function (a) {
    var id = prDigits_(a.id), last = store.pulled[id] || '', fresh = store.dvBy[id] !== PC_DV;
    var from = !fresh && last && prAdd_(last, -2) > oldest ? prAdd_(last, -2) : oldest;
    froms[id] = from;
    jobs.push({ cid: id, kind: 'ev', q: 'SELECT ' + PC_EV_FIELDS + " FROM change_event WHERE change_event.change_date_time >= '" + from + " 00:00:00' AND change_event.change_date_time <= '" + today + " 23:59:59' ORDER BY change_event.change_date_time DESC LIMIT 10000" });
    jobs.push({ cid: id, kind: 'names', q: 'SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.status FROM campaign' });
    if (!last) jobs.push({ cid: id, kind: 'sum', q: "SELECT change_status.resource_name, change_status.last_change_date_time, change_status.resource_type, change_status.resource_status, change_status.campaign, change_status.ad_group FROM change_status WHERE change_status.last_change_date_time >= '" + sumFrom + " 00:00:00' AND change_status.last_change_date_time < '" + oldest + " 00:00:00' ORDER BY change_status.last_change_date_time DESC LIMIT 10000" });
  });
  var res = pcRun_(jobs, s), by = {};
  jobs.forEach(function (j, i) { (by[j.cid] = by[j.cid] || {})[j.kind] = res[i]; });
  var groups = [], names = {}, failed = [], partial = [];
  accts.forEach(function (a) {
    var id = prDigits_(a.id), r = by[id] || {}, ev = r.ev || {};
    if (ev.error) { failed.push(prClean_(a.display || a.name, 60) + ': ' + ev.error); return; }
    var nm = { camps: {}, ags: {} };
    ((r.names || {}).rows || []).forEach(function (cr) { nm.camps[pcS_(cr, 'campaign.id')] = { name: prClean_(pcS_(cr, 'campaign.name'), 120), type: pcS_(cr, 'campaign.advertising_channel_type'), status: pcS_(cr, 'campaign.status') }; });
    names[id] = nm;
    if ((ev.rows || []).length >= 10000) partial.push(prClean_(a.display || a.name, 60));
    groups.push({ cid: id, events: (ev.rows || []).map(pcParse_).filter(function (e) { return e.day && e.day <= today; }) });
  });
  var L = groups.length ? pcLookup_(s, groups) : null, added = 0, seen = 0;
  groups.forEach(function (g) {
    var nm = names[g.cid];
    /* described again in full: the older words for these days give way to the new ones */
    if (store.dvBy[g.cid] !== PC_DV) Object.keys(store.sets).forEach(function (sid) { var st = store.sets[sid]; if (st.s === 'api' && st.a === g.cid && st.d >= froms[g.cid]) { prevIds[sid] = 1; delete store.sets[sid]; } });
    if (L) Object.keys(L.ag).forEach(function (k) { nm.ags[k] = L.ag[k]; });
    g.events.forEach(function (e) { pcDescribe_(e, L, nm); });
    pcSetsFrom_(g.cid, g.events, nm).forEach(function (set) {
      if (store.gone[set.id]) return;
      if (!store.sets[set.id] && !prevIds[set.id]) added++;
      seen++;
      store.sets[set.id] = set;
    });
    var sum = (by[g.cid] || {}).sum;
    if (sum && !sum.error) pcSumSets_(g.cid, sum.rows || [], nm).forEach(function (set) { if (!store.sets[set.id] && !store.gone[set.id]) { store.sets[set.id] = set; added++; } });
    store.pulled[g.cid] = today;
    store.dvBy[g.cid] = PC_DV;
  });
  pcStoreSave_(store);
  var note = failed.length ? failed.length + (failed.length === 1 ? ' community could not be read: ' : ' communities could not be read: ') + failed.slice(0, 3).join('; ') : '';
  if (partial.length) note += (note ? ' ' : '') + 'Google returned its 10,000 change limit for ' + partial.join(', ') + ', so the oldest of those days may be missing.';
  pcCfgPut_({ lastPull: Date.now(), pullNote: note });
  return { added: added, seen: seen, failed: failed, note: note };
}

/* same day, same campaign, same kind of change: one change set */
function pcSetsFrom_(cid, events, names) {
  var by = {}, order = [];
  events.forEach(function (e) {
    var k = e.day + '|' + (e.campId || '-') + '|' + e.cat + '|' + e.group + (e.whole ? '|whole' : '') + (e.auto ? '|auto' : '');
    if (!by[k]) { by[k] = []; order.push(k); }
    by[k].push(e);
  });
  var rank = { high: 0, medium: 1, low: 2 };
  return order.map(function (k) {
    var ev = by[k].sort(function (p, q) { return p.at < q.at ? -1 : 1; }), f = ev[0];
    var c = names.camps[f.campId] || null;
    var merged = [], seenF = {};
    ev.forEach(function (e) {
      (e.diff || []).forEach(function (d) {
        if (ev.length > 1 && /^(Daily budget|Bid strategy|Target CPA|Target ROAS|Status|Max CPC limit|Search partners|Display Network)$/.test(d.f)) {
          if (seenF[d.f]) { seenF[d.f].b = d.b; seenF[d.f].bn = d.bn; return; }
          var cp = { f: d.f, a: d.a, b: d.b, an: d.an, bn: d.bn, k: d.k }; seenF[d.f] = cp; merged.push(cp); return;
        }
        merged.push(d);
      });
    });
    var title = ev.length === 1 ? f.text : '';
    var main = merged.filter(function (d) { return /^(Daily budget|Bid strategy|Target CPA|Target ROAS|Max CPC limit)$/.test(d.f) && d.a !== d.b; })[0];
    if (main) { title = main.f + ' ' + (main.a || 'none') + ' to ' + (main.b || 'none'); if (main.an && main.bn) title += ' (' + (main.bn >= main.an ? '+' : '') + Math.round((main.bn / main.an - 1) * 100) + '%)'; }
    if (!title) { var vm = /^(Turned on|Stopped excluding|Added|Excluded|Removed|Changed|Paused|Edited|Created|Linked|Unlinked) (.+)$/.exec(f.group || ''); title = vm ? vm[1] + ' ' + ev.length + ' ' + vm[2] : (f.group || 'Changes') + ' (' + ev.length + ')'; }
    var imp = ev.map(function (e) { return e.impact || 'low'; }).sort(function (p, q) { return rank[p] - rank[q]; })[0];
    var counts = {}, ord = [];
    merged.forEach(function (d) {
      var line = pcNoDash_(prClean_(pcRowLine_(d), 200));
      if (!counts[line]) { counts[line] = 0; ord.push(line); }
      counts[line]++;
    });
    var items = ord.slice(0, 20).map(function (l) { return counts[l] > 1 ? l + ' (' + counts[l] + ' times)' : l; });
    var clip = function (v, n) { return v === undefined || v === null ? '' : pcNoDash_(prClean_(String(v), n)); };
    var dx = ev.slice(0, 25).map(function (e) {
      return { t: e.at.slice(11, 16), w: clip(e.text, 200), al: clip(e.adLabel || '', 200), ag: clip(names.ags[e.agId] || '', 120), ad: e.adRn || '', rows: (e.diff || []).slice(0, 12).map(function (d) {
        var r = { f: clip(d.fl || d.f, 160) };
        if (d.a) r.a = clip(d.a, 300);
        if (d.b) r.b = clip(d.b, 300);
        if (d.m) r.m = clip(d.m, 200);
        if (d.add && d.add.length) r.add = d.add;
        if (d.rem && d.rem.length) r.rem = d.rem;
        if (d.more) r.more = d.more;
        return r;
      }) };
    });
    return {
      id: 'g' + pcHash_(cid + '|' + k), a: cid, d: f.day, t: f.at.slice(11, 16), c: f.campId || '', cn: c ? c.name : (f.campId ? 'Campaign ' + f.campId : ''),
      k: f.cat, ti: pcNoDash_(prClean_(title, 160)), it: items, more: Math.max(0, ord.length - 20), n: ev.length, s: 'api', dx: dx, dxm: Math.max(0, ev.length - 25),
      au: ev.every(function (e) { return e.auto; }), fh: ev.some(function (e) { return e.fh; }), im: imp, so: ev.every(function (e) { return e.stOnly; }), w: !!f.whole
    };
  });
}

/* days 31 to 90: Google keeps only the latest change per item, so these sets are summaries */
function pcSumSets_(cid, rows, names) {
  var by = {}, order = [];
  rows.forEach(function (r) {
    var type = pcS_(r, 'change_status.resource_type'), st = pcS_(r, 'change_status.resource_status'), at = pcS_(r, 'change_status.last_change_date_time');
    var campId = (/campaigns\/(\d+)/.exec(pcS_(r, 'change_status.campaign')) || [])[1] || '';
    if (!at || !PC_SUM_NOUN[type]) return;
    var k = at.slice(0, 10) + '|' + (campId || '-') + '|' + type + '|' + st;
    if (!by[k]) { by[k] = { day: at.slice(0, 10), at: at, campId: campId, type: type, st: st, n: 0 }; order.push(k); }
    by[k].n++;
  });
  return order.map(function (k) {
    var g = by[k], noun = PC_SUM_NOUN[g.type], c = names.camps[g.campId] || null;
    var verb = g.st === 'ADDED' ? 'Added' : (g.st === 'REMOVED' ? 'Removed' : 'Changed');
    var cat = noun[2];
    if (g.type === 'CAMPAIGN' && g.st !== 'CHANGED') cat = 'Structure';
    var title = verb + ' ' + (g.n === 1 ? (/^[aeiou]/.test(noun[0]) ? 'an ' : 'a ') + noun[0] : g.n + ' ' + noun[1]);
    return {
      id: 'u' + pcHash_(cid + '|' + k), a: cid, d: g.day, t: g.at.slice(11, 16), c: g.campId, cn: c ? c.name : (g.campId ? 'Campaign ' + g.campId : ''),
      k: cat, ti: title, it: [title + '. Google keeps the details of changes for 30 days, so this one is a summary.'], more: 0, n: g.n, s: 'sum',
      au: false, fh: false, im: g.type === 'CAMPAIGN' || g.type === 'AD_GROUP' ? 'medium' : (g.n >= 5 ? 'medium' : 'low'), so: false, w: g.type === 'CAMPAIGN' && g.st !== 'CHANGED'
    };
  });
}

/* ============================ change history: import the Google Ads download ============================ */
/* The browser reads the Change history file and sends rows as
   [date and time, account ID, campaign, ad group, change text, 'auto' or '', item, change type].
   Who made a change is never sent or stored. Demographic, ZIP and audience details are replaced with
   a generic line before anything is saved, so they are never kept (Fair Housing). */
var PC_FH_LINE = /\b(age|ages|gender|male|female|parental|parent|household income|income|zip|zips|postal|postcode)\b/i;
var PC_AUD_LINE = /\b(audience|audiences|segment|segments|remarketing|customer list|user list|in-market|affinity|life event|detailed demographics?)\b/i;

function pcCsvKind_(text, item, type) {
  var t = (item + ' ' + type + ' ' + text).toLowerCase();
  if (/conversion action|conversion goal|tracking template|final url suffix|custom parameter|\btag\b|tracking/.test(t)) return 'Tracking';
  if (/negative/.test(t)) return 'Negatives';
  if (/budget/.test(t)) return 'Budget';
  if (/bid strategy|bidding strategy|target cpa|target roas|maximi[sz]e (conversions|clicks|conversion value)|target impression share|enhanced cpc|portfolio (bid )?strateg/.test(t)) return 'Bidding';
  if (/bid adjustment|bid modifier/.test(t)) return 'Targeting';
  if (/keyword/.test(t)) return 'Keywords';
  if (/max\.? cpc|cpc bid|default bid|ad group bid|bid changed|bid (raised|lowered|increased|decreased)/.test(t)) return 'Bids';
  if (/sitelink|callout|structured snippet|\bimage\b|\blogo\b|\basset\b|assets|business name|call extension|extension|lead form|promotion|price/.test(t)) return 'Assets';
  if (/location|radius|language|schedule|device|audience|demographic|\bage\b|gender|parental|income|placement|topic|content exclusion|ip exclusion|network|search partners|display network|targeting|zip|postal/.test(t)) return 'Targeting';
  if (/\bad\b|\bads\b|headline|description|responsive|display path|final url|ad text/.test(t)) return 'Ads';
  if (/(campaign|ad group) (created|added|removed)|created (campaign|ad group)|new campaign|new ad group/.test(t)) return 'Structure';
  if (/paused|enabled|resumed|status|removed|turned on/.test(t)) return 'Status';
  return 'Settings';
}
function pcCsvSafe_(line) {
  if (PC_FH_LINE.test(line)) return { text: 'Demographic or ZIP targeting setting changed (details hidden for Fair Housing)', fh: true };
  if (PC_AUD_LINE.test(line)) return { text: 'Audience setting changed (details hidden for Fair Housing)', fh: false };
  return { text: line, fh: false };
}
function pcCsvVerb_(lines) {
  var j = lines.join(' ').toLowerCase();
  if (/\bpaused\b/.test(j) && !/added|created/.test(j)) return 'Paused';
  if (/\b(removed|deleted)\b/.test(j) && !/added|created|changed/.test(j)) return 'Removed';
  if (/\b(added|created)\b/.test(j) && !/changed|removed|edited/.test(j)) return 'Added';
  if (/\b(enabled|resumed|turned on)\b/.test(j) && !/added|created|changed/.test(j)) return 'Turned on';
  return 'Changed';
}

/* one chunk of rows from the browser; sets are keyed by day, campaign and kind so a second import of
   the same file adds nothing, and rows already saved are skipped */
function pcImportRows_(store, rows, accts) {
  var known = {}, added = 0, dupes = 0, bad = 0, from = '', to = '';
  accts.forEach(function (a) { known[prDigits_(a.id)] = 1; });
  var today = prToday_();
  rows.forEach(function (r) {
    if (!r || r.length < 5) { bad++; return; }
    var dt = String(r[0] || ''), id = prDigits_(r[1]), camp = prClean_(r[2], 120), ag = prClean_(r[3], 120), raw = String(r[4] || '');
    var auto = String(r[5] || '') === 'auto', item = prClean_(r[6], 80), type = prClean_(r[7], 80);
    var day = dt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !prValidDate_(day) || day > today || !known[id]) { bad++; return; }
    var lines = raw.split(/\r?\n|\s*;\s+(?=[A-Z])/).map(function (x) { return pcNoDash_(prClean_(x, 240)); }).filter(function (x) { return x; });
    if (!lines.length && item) lines = [item + (type ? ' ' + type.toLowerCase() : '')];
    if (!lines.length) { bad++; return; }
    var fh = false;
    lines = lines.map(function (l) { var sf = pcCsvSafe_(l); if (sf.fh) fh = true; return sf.text; });
    var kind = pcCsvKind_(raw, item, type);
    var h = pcHash_(id + '|' + dt + '|' + camp + '|' + ag + '|' + raw).slice(0, 10);
    var key = day + '|' + (camp || '-') + '|' + kind + (auto ? '|auto' : '');
    var sid = 'c' + pcHash_(id + '|' + key);
    var set = store.sets[sid];
    if (set && set.h && set.h.indexOf(h) > -1) { dupes++; return; }
    if (!set) {
      set = { id: sid, a: id, d: day, t: dt.slice(11, 16), c: '', cn: camp, k: kind, ti: '', it: [], more: 0, n: 0, s: 'csv', au: auto, fh: false, im: 'low', so: false, w: false, h: [], lines: [] };
      store.sets[sid] = set;
    }
    set.h.push(h); set.n++;
    if (fh) set.fh = true;
    if (dt.slice(11, 16) && (!set.t || dt.slice(11, 16) < set.t)) set.t = dt.slice(11, 16);
    lines.forEach(function (l) {
      var line = (ag && kind !== 'Budget' && kind !== 'Bidding' ? ag + ': ' : '') + l;
      if (set.lines.indexOf(line) < 0 && set.lines.length < 60) set.lines.push(line);
    });
    pcCsvTitle_(set);
    added++;
    if (!from || day < from) from = day;
    if (!to || day > to) to = day;
  });
  return { added: added, dupes: dupes, bad: bad, from: from, to: to };
}
function pcCsvTitle_(set) {
  var lines = set.lines, verb = pcCsvVerb_(lines), noun = PC_CAT_NOUN[set.k] || 'changes';
  var main = lines.filter(function (l) { return /budget|bid strategy|target cpa|target roas/i.test(l); })[0];
  if (set.n === 1 || main) set.ti = pcNoDash_(prClean_((main || lines[0]).replace(/^[^:]{1,120}:\s(?=(Budget|Bid|Target|Status))/i, ''), 160));
  else set.ti = verb + ' ' + set.n + ' ' + noun;
  set.it = lines.slice(0, 20);
  set.more = Math.max(0, lines.length - 20);
  set.im = /^(Budget|Bidding|Structure|Status|Tracking)$/.test(set.k) ? 'high' : (/^(Keywords|Negatives|Ads|Targeting|Bids)$/.test(set.k) ? 'medium' : (set.n >= 5 ? 'medium' : 'low'));
  set.so = set.k === 'Status';
}

/* ============================ change history: measuring results ============================ */
/* Changes to one community within 7 days of each other form one bundle, measured once:
   N days before the first change against N days after the last one (default 28, set in Settings),
   compared with the other communities over the same days (difference in differences on the log
   scale, with a Poisson z-score). A change to all communities is compared with the same weeks a
   year earlier instead. A new bid strategy gets 7 days to learn before the after window starts. */
var PC_NEXT_STEP = {
  Budget: { helped: 'Keep it. If the campaign still misses searches to budget, the next step of about 20% is worth testing.', hurt: 'Leads did not follow the money. Check search terms for waste before adding more, or step the budget back.', mixed: 'More leads, each costing more. Keep it if the extra leads are worth the higher cost per lead.', flat: 'Spend moved but leads did not. The budget may not have been the limit.' },
  Bidding: { helped: 'Keep the new strategy and avoid big edits while it settles.', hurt: 'Consider the previous strategy again, or loosen the target by 15 to 20% for two more weeks.', mixed: 'The strategy traded cost for volume. Adjust the target to move the balance.', flat: 'No clear change after learning. Give it one more conversion cycle.' },
  Bids: { helped: 'Keep the new bids.', hurt: 'Step the bids back toward where they were.', mixed: 'Higher bids bought more leads at a higher cost.', flat: 'The bid change did not move results.' },
  Keywords: { helped: 'Keep the new keywords and review their search terms monthly.', hurt: 'Check the search terms the new keywords matched and pause the ones without leads.', mixed: 'More reach, but pricier leads. Trim the weakest new keywords.', flat: 'The keywords barely changed results.' },
  Negatives: { helped: 'The negatives cut waste. Keep them and repeat the search term review monthly.', hurt: 'A negative may block searches that brought leads. Check it against converting search terms.', mixed: 'Lower cost but fewer leads. One negative may be too broad.', flat: 'Little change, which is fine for a cleanup.' },
  Ads: { helped: 'The new ad copy works. Use its best lines in other ad groups.', hurt: 'Compare the new ad with the old one and bring back the lines that worked.', mixed: 'The ad brings more leads at a higher cost. Test one more variation.', flat: 'The ad edit did not move results. Test a bigger change in the message.' },
  Assets: { helped: 'Keep the new assets.', hurt: 'Check the new assets were approved and point to working pages.', mixed: 'Mixed result from the assets.', flat: 'Assets rarely move results quickly. Leave them in place.' },
  Targeting: { helped: 'Keep the targeting change.', hurt: 'Review the targeting change and consider reverting it.', mixed: 'The targeting change traded cost for volume.', flat: 'No clear effect from the targeting change.' },
  'Landing page': { helped: 'The page change works. Carry it to other community sites.', hurt: 'Check the page loads fast and the tour and contact forms still work.', mixed: 'Mixed effect from the page change.', flat: 'No clear effect from the page change yet.' },
  Tracking: { helped: 'Recorded conversions rose after the tracking change. Confirm they are real leads before reading it as a gain.', hurt: 'Recorded conversions fell after the tracking change. Check the conversion actions first.', mixed: 'Tracking changes move what is counted. Confirm the setup.', flat: 'The tracking change did not move recorded results.' },
  Status: { helped: 'Keep it as it is.', hurt: 'Turning this on or off cost leads. Consider reversing it.', mixed: 'Mixed effect on the community.', flat: 'The community barely noticed this change.' },
  Structure: { helped: 'The new structure works. Keep it.', hurt: 'Check the new campaign or ad group has approved ads and enough budget.', mixed: 'Mixed effect from the restructure.', flat: 'No clear effect yet from the restructure.' },
  Settings: { helped: 'Keep the setting.', hurt: 'Consider reverting the setting change.', mixed: 'Mixed effect from the setting.', flat: 'No clear effect from the setting.' },
  Other: { helped: 'Keep it.', hurt: 'Consider reverting it.', mixed: 'Mixed effect.', flat: 'No clear effect.' }
};
var PC_RANK = { high: 0, medium: 1, low: 2 };
var PC_Z = { likely: 1.96, strong: 2.58, early: 1.0 };
function pcYr_(d) { return prAdd_(d, -364); }
function pcPct_(x) { return x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 1000) / 10; }
function pcSigned_(p) { return p === null || p === undefined ? 'n/a' : (p > 0 ? '+' : (p < 0 ? '-' : '')) + (Math.abs(p) >= 10 ? Math.round(Math.abs(p)) : Math.abs(p).toFixed(1)) + '%'; }
function pcZ_(x0, x1, y0, y1) { x0 += 0.5; x1 += 0.5; var v = 1 / x0 + 1 / x1, d = Math.log(x1 / x0); if (y0 !== null) { y0 += 0.5; y1 += 0.5; v += 1 / y0 + 1 / y1; d -= Math.log(y1 / y0); } return d / Math.sqrt(v); }
function pcLower_(s) { s = String(s || ''); return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

/* ---------- daily numbers for every community, packed for the cache ---------- */
function pcSeries_(accts, from, to, s, fresh) {
  var cache = CacheService.getScriptCache(), out = {}, jobs = [], n = prDays_(from, to), idx = {};
  for (var t0 = 0, d0 = from; t0 < n; t0++, d0 = prAdd_(d0, 1)) idx[d0] = t0;
  accts.forEach(function (a) {
    var id = prDigits_(a.id), key = prKey_('DAY|' + id + '|' + from + '|' + to + '|' + (s.apiVersion || '') + '|' + prDigits_(s.managerId));
    if (!fresh) { var hit = cache.get(key); if (hit) { try { out[id] = JSON.parse(hit); return; } catch (e) {} } }
    jobs.push({ cid: id, key: key, q: "SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM customer WHERE segments.date BETWEEN '" + from + "' AND '" + to + "'" });
  });
  if (jobs.length) {
    var res = pcRun_(jobs, s), put = {};
    jobs.forEach(function (j, i) {
      var r = res[i];
      if (r.error) { out[j.cid] = null; return; }
      var pk = { i: [], k: [], c: [], v: [] };
      for (var t = 0; t < n; t++) { pk.i.push(0); pk.k.push(0); pk.c.push(0); pk.v.push(0); }
      (r.rows || []).forEach(function (row) {
        var tt = idx[pcS_(row, 'segments.date')], m = row.metrics || {};
        if (tt === undefined) return;
        pk.i[tt] += prNum_(m.impressions); pk.k[tt] += prNum_(m.clicks);
        pk.c[tt] += Math.round(prNum_(m.costMicros) / 1e4); pk.v[tt] += Math.round(prNum_(m.conversions) * 100);
      });
      out[j.cid] = pk;
      var str = JSON.stringify(pk); if (str.length < 95000) put[j.key] = str;
    });
    try { if (Object.keys(put).length) cache.putAll(put, PR_CACHE_SECONDS); } catch (e) {}
  }
  return out;
}
/* running totals, so any window sums in one step */
function pcPrefix_(ser, accts, from, to) {
  var n = prDays_(from, to), P = { from: from, to: to, n: n, acc: {}, port: null, idx: {}, ids: [] };
  for (var t = 0, d = from; t < n; t++, d = prAdd_(d, 1)) P.idx[d] = t;
  function pre(arr) { var p = [0]; for (var u = 0; u < n; u++) p.push(p[u] + (arr[u] || 0)); return p; }
  var port = { i: [], k: [], c: [], v: [] };
  for (t = 0; t < n; t++) { port.i.push(0); port.k.push(0); port.c.push(0); port.v.push(0); }
  accts.forEach(function (a) {
    var id = prDigits_(a.id), pk = ser[id];
    if (!pk) return;
    P.ids.push(id);
    P.acc[id] = { i: pre(pk.i), k: pre(pk.k), c: pre(pk.c), v: pre(pk.v) };
    for (var u = 0; u < n; u++) { port.i[u] += pk.i[u]; port.k[u] += pk.k[u]; port.c[u] += pk.c[u]; port.v[u] += pk.v[u]; }
  });
  P.port = { i: pre(port.i), k: pre(port.k), c: pre(port.c), v: pre(port.v) };
  return P;
}
function pcWin_(P, key, a, b) {
  var pr = key === 'port' ? P.port : P.acc[key];
  if (!pr) return null;
  var x = P.idx[a], y = P.idx[b];
  if (x === undefined || y === undefined || y < x) return null;
  return { i: pr.i[y + 1] - pr.i[x], k: pr.k[y + 1] - pr.k[x], c: (pr.c[y + 1] - pr.c[x]) / 100, v: (pr.v[y + 1] - pr.v[x]) / 100 };
}
function pcSub_(a, b) { if (!a || !b) return null; return { i: Math.max(0, a.i - b.i), k: Math.max(0, a.k - b.k), c: Math.max(0, a.c - b.c), v: Math.max(0, a.v - b.v) }; }
function pcWinIds_(P, ids, a, b) {
  var o = { i: 0, k: 0, c: 0, v: 0 }, ok = false;
  ids.forEach(function (id) { var w = pcWin_(P, id, a, b); if (w) { ok = true; o.i += w.i; o.k += w.k; o.c += w.c; o.v += w.v; } });
  return ok ? o : null;
}
/* The comparison should be communities that were left alone. Communities with their own big change
   (budget, bid strategy, tracking, structure, status, landing page or a context entry) or a sudden
   jump or drop in the same weeks are left out, while at least 3 others remain. */
function pcMajor_(b) { return b.evs.length > 0 || b.sets.some(function (st) { return st.im === 'high'; }) || b.cats.some(function (k) { return /^(Budget|Bidding|Tracking|Structure|Landing page|Status)$/.test(k); }); }
function pcCtrlCtx_(P, list, turns) {
  var major = {}, tw = {};
  list.forEach(function (b) { if (b.g || b.minor || b.a === 'all' || !pcMajor_(b)) return; (major[b.a] = major[b.a] || []).push([b.from, b.to]); });
  (turns || []).forEach(function (t) { (tw[t.a] = tw[t.a] || []).push(t.wk); });
  return { ids: P.ids, major: major, turns: tw };
}
function pcCtrl_(C, a, from, to) {
  var others = C.ids.filter(function (id) { return id !== a; }), lo = prAdd_(from, -7);
  function hitR(r) { return (r || []).some(function (x) { return x[0] <= to && x[1] >= from; }); }
  function hitT(w) { return (w || []).some(function (d) { return d >= lo && d <= to; }); }
  var clean = others.filter(function (id) { return !hitR(C.major[id]) && !hitT(C.turns[id]); });
  if (clean.length >= 3 && clean.length >= others.length * 0.4) return { ids: clean, left: others.length - clean.length };
  var calm = others.filter(function (id) { return !hitT(C.turns[id]); });
  if (calm.length >= 3) return { ids: calm, left: others.length - calm.length };
  return { ids: others, left: 0 };
}
function pcDay_(P, key, d, m) { var pr = key === 'port' ? P.port : P.acc[key], x = P.idx[d]; if (!pr || x === undefined) return null; return (pr[m][x + 1] - pr[m][x]) / (m === 'c' || m === 'v' ? 100 : 1); }

/* ---------- bundles ---------- */
function pcBundles_(store, events, accts, cfg) {
  var inc = {}, byA = {};
  accts.forEach(function (a) { inc[prDigits_(a.id)] = 1; });
  Object.keys(store.sets).forEach(function (id) {
    var st = store.sets[id];
    if (!inc[st.a]) return;
    var g = st.au && !cfg.creditAuto;
    var key = st.a + (g ? '|g' : '');
    (byA[key] = byA[key] || []).push({ kind: 'set', d: st.d, set: st });
  });
  events.forEach(function (e) {
    var a = e.acct === 'all' || !e.acct ? 'all' : prDigits_(e.acct);
    if ((a !== 'all' && !inc[a]) || !prValidDate_(e.date)) return;
    (byA[a] = byA[a] || []).push({ kind: 'ev', d: e.date, ev: e });
  });
  var list = [];
  Object.keys(byA).forEach(function (key) {
    var units = byA[key].sort(function (x, y) { return x.d < y.d ? -1 : (x.d > y.d ? 1 : 0); }), cur = null;
    units.forEach(function (u) {
      if (!cur || u.d > prAdd_(cur.from, 6)) { cur = { a: key.split('|')[0], g: /\|g$/.test(key), from: u.d, to: u.d, units: [] }; list.push(cur); }
      cur.units.push(u);
      if (u.d > cur.to) cur.to = u.d;
    });
  });
  list.forEach(function (b) {
    b.id = 'b' + pcHash_(b.a + '|' + b.from + (b.g ? '|g' : ''));
    b.sets = b.units.filter(function (u) { return u.kind === 'set'; }).map(function (u) { return u.set; });
    b.evs = b.units.filter(function (u) { return u.kind === 'ev'; }).map(function (u) { return u.ev; });
    b.sets.sort(function (x, y) { return (PC_RANK[x.im] - PC_RANK[y.im]) || ((y.n || 1) - (x.n || 1)); });
    var cats = {};
    b.evs.forEach(function (e) { cats[e.cat || pcGuessCat_(e.text)] = 1; });
    b.sets.forEach(function (st) { cats[st.k] = 1; });
    b.cats = Object.keys(cats);
    b.n = b.evs.length + b.sets.reduce(function (t, st) { return t + (st.n || 1); }, 0);
    var srcs = {};
    b.sets.forEach(function (st) { srcs[st.s] = 1; });
    if (b.evs.length) srcs.man = 1;
    b.srcs = Object.keys(srcs);
    b.fh = b.sets.some(function (st) { return st.fh; });
    b.minor = !b.evs.length && b.sets.every(function (st) { return st.im === 'low'; });
    b.status = !b.evs.length && b.sets.length > 0 && b.sets.every(function (st) { return st.so; });
    b.sig = pcHash_(b.units.map(function (u) { return u.kind === 'set' ? u.set.id + ':' + (u.set.n || 1) : 'e' + u.ev.id + ':' + u.ev.date; }).sort().join(',') + '|' + cfg.weeks + '|' + (cfg.creditAuto ? 1 : 0));
    var ed = store.edits[b.id] || {};
    b.title = ed.t || (b.evs.length ? b.evs[0].text : pcBundleTitle_(b.sets));
    b.custom = !!ed.t;
    b.show = ed.show === false ? false : (ed.show === true ? true : null);
    b.items = [];
    b.evs.forEach(function (e) { b.items.push((e.camp ? e.camp + ': ' : '') + e.text); });
    b.sets.forEach(function (st) { b.items.push((st.cn ? st.cn + ': ' : '') + st.ti); });
  });
  return list;
}
function pcBundleTitle_(sets) {
  if (!sets.length) return 'Changes';
  var t = sets.map(function (st) { return st.ti; });
  if (t.length === 1) return t[0];
  if (t.length === 2) return t[0] + ' and ' + pcLower_(t[1]);
  return t[0] + ', ' + pcLower_(t[1]) + ' and ' + (t.length - 2) + (t.length === 3 ? ' more change' : ' more changes');
}
function pcMainCat_(b) {
  var order = ['Bidding', 'Budget', 'Structure', 'Status', 'Tracking', 'Landing page', 'Targeting', 'Keywords', 'Negatives', 'Ads', 'Bids', 'Assets', 'Settings', 'Other'];
  for (var i = 0; i < order.length; i++) if (b.cats.indexOf(order[i]) > -1) return order[i];
  return 'Other';
}

/* ---------- one bundle, measured ---------- */
/* which way a budget, bid or target moved: up, down, or not clear */
function pcDir_(b) {
  var txt = [b.title || ''], up = 0, down = 0, re = /(daily budget|budget|max\.? cpc|target cpa)[^$\n]*?\$([\d,]+(?:\.\d+)?)[^$\n]*? to \$([\d,]+(?:\.\d+)?)/ig, m;
  (b.sets || []).forEach(function (st) { txt.push(st.ti || ''); (st.it || []).forEach(function (x) { txt.push(x); }); });
  (b.evs || []).forEach(function (e) { txt.push(e.text || ''); });
  txt.forEach(function (t) { re.lastIndex = 0; while ((m = re.exec(t))) { var x0 = Number(m[2].replace(/,/g, '')), x1 = Number(m[3].replace(/,/g, '')); if (x1 > x0) up++; else if (x1 < x0) down++; } });
  return up && !down ? 'up' : (down && !up ? 'down' : '');
}
function pcMeasure_(b, P, list, cfg, y, C) {
  var W = cfg.weeks * 7, L = b.cats.indexOf('Bidding') > -1 ? PC_LEARN : 0;
  var aFrom = prAdd_(b.to, 1 + L), avail = aFrom > y ? 0 : prDays_(aFrom, y);
  var n = avail >= W ? W : (avail >= PC_MIN_DAYS ? PC_MIN_DAYS : 0);
  if (!n) return { st: 'early', lag: L, ready: prAdd_(aFrom, PC_MIN_DAYS - 1 + PC_DELAY), fin: false };
  /* the baseline is twice as long as the after window, so one quiet or busy stretch before the change
     cannot make a change look better or worse than it was */
  var nb = 2 * n;
  var bFrom = prAdd_(b.from, -nb), bTo = prAdd_(b.from, -1), aTo = prAdd_(aFrom, n - 1);
  var all = b.a === 'all', key = all ? 'port' : b.a;
  var sA = pcWin_(P, key, bFrom, bTo), sB = pcWin_(P, key, aFrom, aTo);
  if (!sA || !sB) return { st: 'nodata', fin: true };
  var cA, cB, ctrl, cc = null;
  if (all) { cA = pcWin_(P, 'port', pcYr_(bFrom), pcYr_(bTo)); cB = pcWin_(P, 'port', pcYr_(aFrom), pcYr_(aTo)); ctrl = 'the same weeks a year earlier'; }
  else {
    cc = C ? pcCtrl_(C, b.a, bFrom, aTo) : { ids: P.ids.filter(function (id) { return id !== b.a; }), left: 0 };
    cA = pcWinIds_(P, cc.ids, bFrom, bTo); cB = pcWinIds_(P, cc.ids, aFrom, aTo);
    ctrl = cc.left ? 'the other communities that were left alone' : 'the other communities';
  }
  var hasC = !!(cA && cB && cA.k >= 40 && cB.k >= 40 && (all || P.ids.length >= 3));
  if (!hasC) { cA = null; cB = null; ctrl = ''; }
  if (sA.k + sB.k < 40 && sA.v + sB.v < 4) return { st: 'thin', n: n, lag: L, fin: true, clicks: sA.k + sB.k };
  var useConv = sA.v + sB.v >= 10, kk = useConv ? 'v' : 'k', basis = useConv ? 'conv' : 'clicks';
  var q = nb / n;
  var raw = (sB[kk] + 0.5) / (sA[kk] + 0.5) * q, rc = hasC ? (cB[kk] + 0.5) / (cA[kk] + 0.5) * q : 1, lift = raw / rc - 1;
  var z = (Math.log(raw) - Math.log(rc)) / Math.sqrt(1 / (sA[kk] + 0.5) + 1 / (sB[kk] + 0.5) + (hasC ? 1 / (cA[kk] + 0.5) + 1 / (cB[kk] + 0.5) : 0));
  var rawC = (sB.c + 0.01) / (sA.c + 0.01) * q, rcC = hasC ? (cB.c + 0.01) / (cA.c + 0.01) * q : 1, liftC = rawC / rcC - 1;
  var zC = (Math.log(rawC) - Math.log(rcC)) / Math.sqrt(1 / (sA.k + 0.5) + 1 / (sB.k + 0.5) + (hasC ? 1 / (cA.k + 0.5) + 1 / (cB.k + 0.5) : 0));
  var effLift = (1 + liftC) / (1 + lift) - 1;
  function judge(T, minLift) {
    var more = z >= T && lift >= minLift, fewer = z <= -T && lift <= -minLift, spendUp = zC >= T && liftC >= minLift, spendDown = zC <= -T && liftC <= -minLift;
    if (more && effLift >= 0.25) return ['mixed', 'more_dearer', Math.abs(z)];
    if (fewer && effLift <= -0.25) return ['mixed', 'fewer_cheaper', Math.abs(z)];
    if (more) return ['helped', 'more', Math.abs(z)];
    if (fewer) return ['hurt', 'fewer', Math.abs(z)];
    if (spendDown && z > -1 && lift > -0.15) return ['helped', 'saved', Math.min(Math.abs(zC), 2.0)];
    if (spendUp && z < 1 && lift < 0.15) return ['hurt', 'wasted', Math.min(Math.abs(zC), 2.0)];
    return null;
  }
  var j1 = judge(PC_Z.likely, 0.1), j0 = j1 || judge(PC_Z.early, 0.2), verdict = j0 ? j0[0] : 'flat', how = j0 ? j0[1] : '';
  var conf = !j0 ? (Math.abs(lift) >= 0.2 ? 'thin' : 'enough') : (!j1 ? 'possible' : (j1[2] >= PC_Z.strong ? 'strong' : 'likely'));
  var down1 = function () { conf = conf === 'strong' ? 'likely' : (conf === 'likely' ? 'possible' : conf); };
  var notes = [], dir = pcDir_(b);
  if (dir === 'up' && how === 'saved') { verdict = 'flat'; how = ''; conf = 'enough'; notes.push('Spend fell even though this change raised a budget or bid, so the saving is not credited to it.'); }
  if (dir === 'down' && how === 'wasted') { verdict = 'flat'; how = ''; conf = 'enough'; notes.push('Spend rose even though this change lowered a budget or bid, so the extra spend is not blamed on it.'); }
  var over = list.filter(function (o) { return o.id !== b.id && o.a === b.a && !o.minor && o.from <= aTo && o.to >= bFrom; });
  var ours = over.filter(function (o) { return !o.g; }), goog = over.filter(function (o) { return o.g; });
  if (ours.length && verdict !== 'flat') { down1(); notes.push(ours.length + (ours.length === 1 ? ' other change' : ' other changes') + ' to this community overlap these weeks, so part of the effect may be theirs.'); }
  if (goog.length) notes.push('Google also applied ' + (goog.length === 1 ? 'a recommendation' : goog.length + ' sets of recommendations') + ' on its own during these weeks.');
  if (verdict !== 'flat') {
    var half = Math.floor(nb / 2), h1 = pcWin_(P, key, bFrom, prAdd_(bFrom, half - 1)), h2 = pcWin_(P, key, prAdd_(bFrom, half), bTo);
    if (h1 && h2) {
      var pre = (h2[kk] + 0.5) / (h1[kk] + 0.5);
      if ((how === 'more' && pre >= 1.3) || (how === 'fewer' && pre <= 0.77)) { down1(); notes.push('Results were already ' + (pre > 1 ? 'rising' : 'falling') + ' in the weeks before the change, so the change may not be the whole story.'); }
    }
  }
  if (hasC && Math.abs(rc - 1) >= 0.5) { if (verdict !== 'flat') down1(); notes.push('The comparison itself moved ' + pcSigned_(pcPct_(rc - 1)) + ' over the same days, so something wider changed too (tracking, billing or the season).'); }
  if (useConv && sA.v / nb >= 0.5 && sB.v === 0) notes.push('No conversions were recorded after the change. Check conversion tracking before trusting this read.');
  if (b.cats.indexOf('Tracking') > -1) notes.push('This includes a tracking change, which changes what is counted as well as results.');
  if (hasC && cc && cc.left) notes.push(cc.left + (cc.left === 1 ? ' community that had its own big change or a sudden move in these weeks is' : ' communities that had their own big changes or sudden moves in these weeks are') + ' left out of the comparison.');
  if (L) notes.push('The first ' + L + ' days after the change are left out while the bid strategy learned.');
  if (!hasC) notes.push(all ? 'There was no data for the same weeks a year earlier, so seasonality is not ruled out.' : 'There was no comparison group with enough data, so seasonality is not ruled out.');
  var fin = n === W && prDays_(aTo, y) > PC_DELAY;
  if (!fin) notes.push(n < W ? 'Early read on ' + n + ' days after the change. The full read comes after ' + W + ' days.' : 'The last days may still gain conversions Google reports late.');
  var expV = sA[kk] / q * (hasC ? rc : 1);
  var inc = sB[kk] - expV, sv = sA.c / q * rcC - sB.c;
  /* did it last: the next one or two windows against the same before window */
  var held = '', heldDays = 0;
  if (verdict === 'helped' && how === 'more') {
    var tries = 0, hits = 0;
    for (var w = 1; w <= 2; w++) {
      var f2 = prAdd_(aTo, 1 + (w - 1) * n), t2 = prAdd_(f2, n - 1);
      if (t2 > y) break;
      var s2 = pcWin_(P, key, f2, t2), c2 = null, cA2 = null;
      if (hasC && all) { c2 = pcWin_(P, 'port', pcYr_(f2), pcYr_(t2)); cA2 = cA; }
      else if (hasC) { var cc2 = C ? pcCtrl_(C, b.a, bFrom, t2) : cc; c2 = pcWinIds_(P, cc2.ids, f2, t2); cA2 = pcWinIds_(P, cc2.ids, bFrom, bTo); }
      if (!s2 || (hasC && (!c2 || !cA2))) break;
      tries++;
      var l2 = ((s2[kk] + 0.5) / (sA[kk] + 0.5) * q) / (hasC ? (c2[kk] + 0.5) / (cA2[kk] + 0.5) * q : 1) - 1;
      if (l2 >= lift / 2) hits++;
    }
    if (tries) { held = hits === tries ? 'held' : 'faded'; heldDays = n * (tries + 1); }
  }
  var series = [];
  for (var d = bFrom; d <= aTo; d = prAdd_(d, 1)) { var dv = pcDay_(P, key, d, kk); series.push(dv === null ? null : pcR_(dv, 2)); }
  var r = {
    st: 'measured', fin: fin, n: n, nb: nb, lag: L, ctrl: ctrl, bs: basis, v: verdict, how: how, cf: conf,
    l: pcPct_(how === 'saved' || how === 'wasted' ? liftC : lift), lv: pcPct_(lift), sp: pcPct_(liftC), raw: pcPct_(raw - 1), cc: hasC ? pcPct_(rc - 1) : null, ccC: hasC ? pcPct_(rcC - 1) : null, eff: pcPct_(effLift),
    z: pcR_(z, 2), zc: pcR_(zC, 2), b: pcR_(sA[kk] / nb, 2), af: pcR_(sB[kk] / n, 2), ex: pcR_(expV / n, 2), inc: pcR_(inc, 1), sv: pcR_(sv, 0), held: held, hd: heldDays,
    w: { bf: bFrom, bt: bTo, af: aFrom, at: aTo },
    agg: [sA, sB, cA, cB].map(function (x) { return x ? [x.i, x.k, pcR_(x.c, 2), pcR_(x.v, 2)] : null; }),
    notes: notes, series: series
  };
  r.tx = pcStory_(b, r);
  r.vt = pcVerdictText_(r);
  return r;
}
function pcFmtN_(v) { return v >= 10 ? Math.round(v).toLocaleString('en-US') : (Math.round(v * 10) / 10).toString(); }
function pcStory_(b, r) {
  var unit = r.bs === 'conv' ? 'conversions' : 'clicks', who = b.a === 'all' ? 'the portfolio' : 'the community', s = [];
  s.push('In the ' + r.n + ' days after' + (r.lag ? ' learning' : '') + ', ' + who + ' got ' + pcFmtN_(r.af) + ' ' + unit + ' a day, ' + (r.af >= r.b ? 'up' : 'down') + ' from ' + pcFmtN_(r.b) + ' a day in the ' + (r.nb || r.n) + ' days before (' + pcSigned_(r.raw) + ').');
  if (r.ctrl) s.push('Over the same days ' + r.ctrl + ' moved ' + pcSigned_(r.cc) + ', so the change itself accounts for about ' + pcSigned_(r.lv) + '.');
  if (r.v === 'helped' && r.how === 'more' && r.inc >= 1) s.push('That is about ' + pcFmtN_(r.inc) + ' more ' + unit + ' than the trend predicted.');
  if (r.how === 'saved' && r.sv >= 1) s.push('Spend came in about ' + prMoney_(r.sv) + ' under the trend, with ' + unit + ' holding.');
  var a = r.agg[0], c = r.agg[1];
  if (r.bs === 'conv' && a && c && a[3] >= 1 && c[3] >= 1) s.push('Cost per conversion went from ' + prMoney_(a[2] / a[3]) + ' to ' + prMoney_(c[2] / c[3]) + '.');
  if (r.held === 'held') s.push('The gain held for the ' + r.hd + ' days that followed.');
  return pcNoDash_(s.join(' '));
}
function pcVerdictText_(r) {
  var unit = r.bs === 'conv' ? 'conversions' : 'clicks';
  var v = { more: 'it brought more ' + unit, fewer: 'it cost ' + unit, saved: 'it saved money without losing ' + unit, wasted: 'it added spend without more ' + unit, more_dearer: 'it brought more ' + unit + ', each costing more', fewer_cheaper: 'it brought fewer ' + unit + ', each costing less' }[r.how] || (r.cf === 'thin' ? 'it is not clear yet, because the move is within normal swings for this much data' : 'it made no clear difference');
  var c = { strong: 'Strong evidence that ', likely: 'Most likely ', possible: 'Early signs that ' }[r.cf] || '';
  return pcNoDash_((c ? c + v : v.charAt(0).toUpperCase() + v.slice(1)) + '.');
}

/* ---------- turning points: weeks when results stepped up or down and stayed there ---------- */
function pcTurns_(P, accts, list, y) {
  var dow = new Date(P.from + 'T12:00:00Z').getUTCDay(), start = prAdd_(P.from, (8 - dow) % 7), weeks = [];
  for (var d = start; prAdd_(d, 6) <= y; d = prAdd_(d, 7)) weeks.push(d);
  var out = [];
  if (P.ids.length < 3) return out;
  accts.forEach(function (a) {
    var id = prDigits_(a.id);
    if (!P.acc[id]) return;
    var wk = weeks.map(function (wd) { var e = prAdd_(wd, 6), s = pcWin_(P, id, wd, e), p = pcWin_(P, 'port', wd, e); return { d: wd, v: s.v, k: s.k, cv: p.v - s.v, ck: p.k - s.k }; });
    var cands = [];
    for (var t = 8; t + 6 <= wk.length; t++) {
      var bv = 0, av = 0, bcv = 0, acv = 0, bk = 0, ak = 0, bck = 0, ack = 0, j;
      for (j = t - 8; j < t; j++) { bv += wk[j].v; bcv += wk[j].cv; bk += wk[j].k; bck += wk[j].ck; }
      for (j = t; j < t + 6; j++) { av += wk[j].v; acv += wk[j].cv; ak += wk[j].k; ack += wk[j].ck; }
      if (bv < 8 || bcv < 20) continue;
      var bwk = bv / 8, awk = av / 6, net = ((awk + 0.1) / (bwk + 0.1)) / (((acv / 6) + 0.1) / ((bcv / 8) + 0.1));
      var z = (Math.log((av + 0.5) / 6) - Math.log((bv + 0.5) / 8) - (Math.log((acv + 0.5) / 6) - Math.log((bcv + 0.5) / 8))) / Math.sqrt(1 / (av + 0.5) + 1 / (bv + 0.5) + 1 / (acv + 0.5) + 1 / (bcv + 0.5));
      var tail = (wk[t + 4].v + wk[t + 5].v) / 2;
      var up = net >= 1.3 && z >= 3 && awk >= 2 && tail >= bwk * 1.15;
      var down = net <= 0.75 && z <= -3 && tail <= bwk * 0.85;
      if (!up && !down) continue;
      var kr = ((ak / 6 + 0.1) / (bk / 8 + 0.1)) / ((ack / 6 + 0.1) / (bck / 8 + 0.1));
      cands.push({ t: t, z: z, net: net, dir: up ? 'up' : 'down', bw: bwk, aw: awk, kr: kr });
    }
    cands.sort(function (p, q) { return Math.abs(q.z) - Math.abs(p.z); });
    var kept = [];
    cands.forEach(function (c) { if (kept.length < 3 && kept.every(function (k) { return Math.abs(k.t - c.t) >= 6; })) kept.push(c); });
    kept.forEach(function (c) {
      var wkStart = wk[c.t].d;
      var ex = list.filter(function (b) { return b.a === id && !b.minor && b.from >= prAdd_(wkStart, -21) && b.from <= prAdd_(wkStart, 10); })[0];
      out.push({ key: id + '|' + wkStart, a: id, wk: wkStart, dir: c.dir, bw: pcR_(c.bw, 1), aw: pcR_(c.aw, 1), net: Math.round((c.net - 1) * 100), z: pcR_(c.z, 1), track: c.dir === 'down' && c.kr >= 0.85, ex: ex ? ex.id : '' });
    });
  });
  out.sort(function (p, q) { return Math.abs(q.net) - Math.abs(p.net); });
  return out.slice(0, 60);
}

/* ---------- the lean list the pages read ---------- */
function pcLean_(b, r, names) {
  var o = { id: b.id, a: b.a, cn: b.a === 'all' ? 'All communities' : (names[b.a] || ('Account ' + b.a)), f: b.from, t: b.to, ti: pcNoDash_(prClean_(b.title, 200)), it: b.items.slice(0, 6).map(function (x) { return pcNoDash_(prClean_(x, 220)); }), mi: Math.max(0, b.items.length - 6),
    k: b.cats, mk: pcMainCat_(b), n: b.n, src: b.srcs, fh: b.fh, mn: b.minor, so: b.status, g: b.g, sh: b.show, cu: b.custom, ev: b.evs.map(function (e) { return e.id; }) };
  if (r) {
    o.r = { st: r.st, fin: !!r.fin, ready: r.ready || '' };
    if (r.st === 'measured') {
      ['v', 'how', 'cf', 'l', 'lv', 'sp', 'cc', 'bs', 'inc', 'sv', 'b', 'af', 'ex', 'n', 'held', 'hd', 'lag'].forEach(function (k) { o.r[k] = r[k]; });
      if (r.v !== 'flat') { o.r.tx = r.tx; o.r.vt = r.vt; }
      var a = r.agg[0], c = r.agg[1];
      if (r.bs === 'conv' && a && c && a[3] >= 1 && c[3] >= 1) o.r.cpa = [pcR_(a[2] / a[3], 2), pcR_(c[2] / c[3], 2)];
      var nb = r.nb || r.n, ca = r.agg[2], cb = r.agg[3];
      if (a && c && r.n) {
        var sbd = a[2] / nb, sad = c[2] / r.n, cr = ca && cb && ca[2] > 0 ? (cb[2] / r.n) / (ca[2] / nb) : null;
        o.r.spd = [pcR_(sbd, 2), pcR_(sad, 2), cr === null ? null : pcR_(sbd * cr, 2)];
      }
    }
  }
  return o;
}
function pcViewFrom_(store, R, events, accts, cfg, list) {
  var names = {};
  accts.forEach(function (a) { names[prDigits_(a.id)] = prClean_(a.display || a.name, 80); });
  list = list || pcBundles_(store, events, accts, cfg);
  var res = (R && R.res) || {};
  var bundles = list.map(function (b) { var r = res[b.id]; return pcLean_(b, r && r.sig === b.sig ? r : null, names); });
  bundles.sort(function (x, y) { return x.f < y.f ? 1 : (x.f > y.f ? -1 : 0); });
  var turns = ((R && R.turns) || []).filter(function (t) { return !store.dismissed[t.key] && names[t.a]; }).map(function (t) { var o = JSON.parse(JSON.stringify(t)); o.cn = names[t.a]; return o; });
  var sets = Object.keys(store.sets).length;
  return { v: PC_V, vf: PC_VF, at: Date.now(), bundles: bundles, turns: turns, sets: sets, imports: store.imports.slice(-12).reverse(), measuredAt: (R && R.at) || 0 };
}
function pcRebuildView_(s, store) {
  var accts = prAccounts_(s), cfg = pcCfg_();
  store = store || pcStore_();
  var R = pcRead_('results', null);
  var V = pcViewFrom_(store, R, prEvents_(), accts, cfg);
  pcWrite_('view', V);
  pcCfgPut_({ viewAt: V.at });
  pcCachePut_('PCV' + V.at, JSON.stringify(V));
  return V;
}
function pcViewCached_() {
  var cfg = pcCfg_();
  if (!cfg.viewAt) return null;
  var hit = pcCacheGet_('PCV' + cfg.viewAt), V = null;
  if (hit) { try { V = JSON.parse(hit); } catch (e) { V = null; } }
  if (!V) { V = pcRead_('view', null); if (V && V.vf === PC_VF) pcCachePut_('PCV' + cfg.viewAt, JSON.stringify(V)); }
  return V && V.vf === PC_VF ? V : null;
}

/* ---------- measure everything that needs it ---------- */
function pcMeasureAll_(s, force) {
  var accts = prAccounts_(s), cfg = pcCfg_(), store = pcStore_(), events = prEvents_();
  var list = pcBundles_(store, events, accts, cfg), R = pcRead_('results', null);
  if (!R || R.v !== PC_V) R = { v: PC_V, res: {}, turns: [] };
  var y = prAdd_(prToday_(), -1), W = cfg.weeks * 7;
  var need = list.filter(function (b) { var r = R.res[b.id]; return !b.minor && (force || !r || r.sig !== b.sig || !r.fin); });
  var from = prAdd_(y, -420);
  need.forEach(function (b) { var f = prAdd_(b.from, -2 * W - (b.a === 'all' ? 371 : 0)); if (f < from) from = f; });
  if (from < prAdd_(y, -760)) from = prAdd_(y, -760);
  var ser = pcSeries_(accts, from, y, s, !!force), P = pcPrefix_(ser, accts, from, y);
  var turns = pcTurns_(P, accts, list, y), C = pcCtrlCtx_(P, list, turns);
  need.forEach(function (b) { var res = pcMeasure_(b, P, list, cfg, y, C); res.sig = b.sig; R.res[b.id] = res; });
  var live = {};
  list.forEach(function (b) { live[b.id] = 1; });
  Object.keys(R.res).forEach(function (k) { if (!live[k]) delete R.res[k]; });
  R.turns = turns;
  R.at = Date.now();
  pcWrite_('results', R);
  var V = pcViewFrom_(store, R, events, accts, cfg, list);
  pcWrite_('view', V);
  pcCfgPut_({ lastMeasure: Date.now(), viewAt: V.at });
  pcCachePut_('PCV' + V.at, JSON.stringify(V));
  var failed = accts.filter(function (a) { return !ser[prDigits_(a.id)]; }).length;
  return { measured: need.length, bundles: list.length, failed: failed };
}

/* ---------- for the report: wins in the range and scope ---------- */
function pcReport_(r, view, tierFilter) {
  var V = pcViewCached_();
  if (!V && pcCfg_().viewAt) { try { V = pcLocked_(function () { return pcRebuildView_(prSettings_()); }); } catch (eV) { V = null; } }
  if (!V) return { none: true, stats: { all: 0, measured: 0, wins: 0, inc: 0, saved: 0, early: 0 }, wins: [], list: [] };
  var cfg = pcCfg_(), ids = {};
  view.forEach(function (a) { ids[a.id] = 1; });
  var inRange = V.bundles.filter(function (b) { return !b.g && !b.mn && b.f >= r.start && b.f <= r.end && (ids[b.a] || (b.a === 'all' && tierFilter === 'all')); });
  var measured = inRange.filter(function (b) { return b.r && b.r.st === 'measured'; });
  function score(b) { return b.r.how === 'saved' ? b.r.sv / 40 : (b.r.bs === 'conv' ? b.r.inc : b.r.inc / 20); }
  var wins = measured.filter(function (b) { return b.r.v === 'helped' && (b.r.cf === 'strong' || b.r.cf === 'likely') && b.sh !== false; })
    .sort(function (x, y) { return score(y) - score(x); });
  var early = measured.filter(function (b) { return b.r.v === 'helped' && b.r.cf === 'possible'; }).length;
  var inc = 0, saved = 0;
  wins.forEach(function (b) { if (b.r.how === 'more' && b.r.bs === 'conv') inc += b.r.inc; if (b.r.how === 'saved') saved += b.r.sv; });
  return {
    wins: wins.slice(0, 8),
    list: inRange.slice(0, 400).map(function (b) { return { id: b.id, a: b.a, f: b.f, ti: b.ti, mk: b.mk, ev: b.ev, r: b.r ? { st: b.r.st, v: b.r.v, cf: b.r.cf, lv: b.r.lv, l: b.r.l, how: b.r.how, bs: b.r.bs, fin: b.r.fin, sv: b.r.sv, ready: b.r.ready } : null }; }),
    stats: { all: inRange.length, measured: measured.length, wins: wins.length, inc: pcR_(inc, 0), saved: pcR_(saved, 0), early: early },
    weeks: cfg.weeks, measuredAt: V.measuredAt || 0
  };
}

/* ============================ change history: what the pages call ============================ */
function pcCommunities_(s) {
  return prAccounts_(s).map(function (a) { return { id: prDigits_(a.id), name: prClean_(a.display || a.name, 80), gname: prClean_(a.name, 80) }; });
}
function pcCfgOut_() {
  var c = pcCfg_();
  return { daily: !!c.daily, weeks: c.weeks, creditAuto: !!c.creditAuto, lastPull: c.lastPull ? Utilities.formatDate(new Date(c.lastPull), PR_TZ, 'MMM d, yyyy, h:mm a') : '', lastMeasure: c.lastMeasure ? Utilities.formatDate(new Date(c.lastMeasure), PR_TZ, 'MMM d, yyyy, h:mm a') : '', note: c.pullNote || '' };
}
function apiChangesGet() {
  var g = prGate_(), s = prSettings_();
  var out = { ok: true, admin: g.admin, today: prToday_(), cfg: pcCfgOut_(), communities: pcCommunities_(s), drive: pcDrive_(), bundles: [], turns: [], imports: [], sets: 0, ai: !!(s.aiOn && prP_().getProperty(PR_KEYS.ai)) };
  if (!out.drive.ok) return out;
  var V = pcViewCached_();
  if (!V) V = pcLocked_(function () { return pcRebuildView_(s); });
  out.bundles = V.bundles || []; out.turns = V.turns || []; out.imports = V.imports || []; out.sets = V.sets || 0; out.measuredAt = V.measuredAt || 0;
  return out;
}
function apiChangeDetail(id) {
  prGate_();
  var s = prSettings_(), accts = prAccounts_(s), cfg = pcCfg_(), store = pcStore_(), events = prEvents_();
  var list = pcBundles_(store, events, accts, cfg), b = null;
  list.forEach(function (x) { if (x.id === id) b = x; });
  if (!b) throw new Error('This change is no longer in the history. Reload the page.');
  var R = pcRead_('results', null), r = R && R.res && R.res[id] && R.res[id].sig === b.sig ? R.res[id] : null;
  var names = {};
  accts.forEach(function (a) { names[prDigits_(a.id)] = prClean_(a.display || a.name, 80); });
  var parts = [];
  b.evs.forEach(function (e) { parts.push({ src: 'man', d: e.date, t: '', camp: e.camp || '', cat: e.cat || pcGuessCat_(e.text), title: e.text, items: [], more: 0, n: 1, eid: e.id }); });
  b.sets.forEach(function (st) { parts.push({ src: st.s, d: st.d, t: st.t || '', camp: st.cn || '', cat: st.k, title: st.ti, items: st.it || [], more: st.more || 0, n: st.n || 1, au: !!st.au && !cfg.creditAuto, fh: !!st.fh, dx: st.dx || null, dxm: st.dxm || 0 }); });
  var out = { id: b.id, a: b.a, cn: b.a === 'all' ? 'All communities' : (names[b.a] || ('Account ' + b.a)), f: b.from, t: b.to, ti: pcNoDash_(b.title), cu: b.custom, sh: b.show, k: b.cats, mk: pcMainCat_(b), parts: parts, g: b.g, minor: b.minor, weeks: cfg.weeks, credit: !!cfg.creditAuto, deep: b.sets.some(function (st) { return (st.dx || []).some(function (x) { return !!x.ad; }); }), r: null };
  if (r) {
    out.r = JSON.parse(JSON.stringify(r));
    var nx = PC_NEXT_STEP[out.mk] || PC_NEXT_STEP.Other;
    out.r.next = r.st === 'measured' ? pcNoDash_(nx[r.v] || '') : '';
    if (r.st === 'measured') out.r.rows = pcRows_(r);
  }
  return out;
}
/* the before and after table, from the stored totals */
function pcRows_(r) {
  var a = r.agg[0], b = r.agg[1], c = r.agg[2], d = r.agg[3], n = r.n, nb = r.nb || r.n;
  function per(x, i) { return x ? x[i] / (x === a || x === c ? nb : n) : null; }
  function div(x, i, j) { return x && x[j] ? x[i] / x[j] : null; }
  var defs = [
    ['Conversions a day', function (x) { return per(x, 3); }, 'num'], ['Cost per conversion', function (x) { return div(x, 2, 3); }, 'money'],
    ['Clicks a day', function (x) { return per(x, 1); }, 'num'], ['Spend a day', function (x) { return per(x, 2); }, 'money'],
    ['Click-through rate', function (x) { return div(x, 1, 0); }, 'rate'], ['Conversion rate', function (x) { return div(x, 3, 1); }, 'rate'], ['Cost per click', function (x) { return div(x, 2, 1); }, 'money']
  ];
  return defs.map(function (df) {
    var va = df[1](a), vb = df[1](b), ca = df[1](c), cb = df[1](d);
    var ch = va && vb !== null ? vb / va - 1 : null, cc = ca && cb !== null ? cb / ca - 1 : null;
    return { m: df[0], k: df[2], a: va === null ? null : pcR_(va, 4), b: vb === null ? null : pcR_(vb, 4), ch: pcPct_(ch), cc: pcPct_(cc), net: ch !== null && cc !== null ? pcPct_((1 + ch) / (1 + cc) - 1) : null };
  });
}
function apiChangesPull() {
  prAdmin_();
  var s = prSettings_();
  var p = pcLocked_(function () { return pcPull_(s); });
  var m = pcLocked_(function () { return pcMeasureAll_(s, false); });
  return { ok: true, added: p.added, note: p.note, measured: m.measured };
}
function apiChangesMeasure(force) {
  prAdmin_();
  var s = prSettings_();
  var m = pcLocked_(function () { return pcMeasureAll_(s, !!force); });
  return { ok: true, measured: m.measured, failed: m.failed };
}
function apiChangesImport(o) {
  prAdmin_();
  o = o || {};
  var s = prSettings_(), accts = prAccounts_(s), rows = Object.prototype.toString.call(o.rows) === '[object Array]' ? o.rows.slice(0, 5000) : [];
  return pcLocked_(function () {
    var store = pcStore_(), res = pcImportRows_(store, rows, accts);
    if (o.last) {
      var tot = o.total || {};
      store.imports.push({ id: prClean_(o.id, 20), name: prClean_(o.name, 80), at: prToday_(), rows: Number(tot.rows) || 0, added: (Number(tot.added) || 0) + res.added, from: prClean_(tot.from, 10), to: prClean_(tot.to, 10) });
      if (store.imports.length > 40) store.imports = store.imports.slice(-40);
      pcCfgPut_({ lastImport: Date.now() });
    }
    pcStoreSave_(store);
    if (o.last) pcRebuildView_(s, store);
    return { ok: true, added: res.added, dupes: res.dupes, bad: res.bad, from: res.from, to: res.to };
  });
}
function apiChangesSettings(o) {
  prAdmin_();
  o = o || {};
  var put = {};
  if (o.daily !== undefined) put.daily = !!o.daily;
  if (o.weeks !== undefined) put.weeks = [2, 4, 6, 8].indexOf(Number(o.weeks)) > -1 ? Number(o.weeks) : 4;
  if (o.creditAuto !== undefined) put.creditAuto = !!o.creditAuto;
  pcCfgPut_(put);
  if (o.daily !== undefined) pcSchedule_(!!o.daily);
  return pcCfgOut_();
}
function apiChangeEdit(id, o) {
  prAdmin_();
  o = o || {};
  var s = prSettings_();
  return pcLocked_(function () {
    var store = pcStore_(), ed = store.edits[id] || {};
    if (o.title !== undefined) { var t = pcNoDash_(prClean_(o.title, 200)); if (t) ed.t = t; else delete ed.t; }
    if (o.show !== undefined) { if (o.show === null) delete ed.show; else ed.show = !!o.show; }
    if (Object.keys(ed).length) store.edits[id] = ed; else delete store.edits[id];
    pcStoreSave_(store);
    pcRebuildView_(s, store);
    return { ok: true };
  });
}
function apiChangeForget(id) {
  prAdmin_();
  var s = prSettings_();
  return pcLocked_(function () {
    var store = pcStore_(), accts = prAccounts_(s), list = pcBundles_(store, prEvents_(), accts, pcCfg_()), n = 0;
    list.forEach(function (b) { if (b.id === id) b.sets.forEach(function (st) { delete store.sets[st.id]; store.gone[st.id] = prToday_(); n++; }); });
    pcStoreSave_(store);
    pcRebuildView_(s, store);
    return { ok: true, removed: n };
  });
}
function apiTurnDismiss(key, undo) {
  prAdmin_();
  var s = prSettings_();
  return pcLocked_(function () {
    var store = pcStore_();
    if (undo) delete store.dismissed[key]; else store.dismissed[prClean_(key, 60)] = prToday_();
    pcStoreSave_(store);
    pcRebuildView_(s, store);
    return { ok: true };
  });
}
function apiChangesClear(what) {
  prAdmin_();
  var s = prSettings_();
  return pcLocked_(function () {
    var store = pcStore_(), n = 0;
    Object.keys(store.sets).forEach(function (id) { if (what === 'all' || (what === 'imports' && store.sets[id].s === 'csv')) { delete store.sets[id]; n++; } });
    if (what === 'all') { store.pulled = {}; store.gone = {}; }
    if (what === 'imports' || what === 'all') store.imports = [];
    pcStoreSave_(store);
    pcRebuildView_(s, store);
    return { ok: true, removed: n };
  });
}
/* Claude writes a one-line headline from the measured numbers; every number is checked */
function apiChangeHeadline(id) {
  prAdmin_();
  var s = prSettings_();
  if (!s.aiOn || !prP_().getProperty(PR_KEYS.ai)) throw new Error('Turn on the AI summary in Settings first.');
  var d = apiChangeDetail(id);
  if (!d.r || d.r.st !== 'measured') throw new Error('This change has no measured result yet.');
  var facts = { community: d.cn, date: prLabel_(d.f, d.t), changes: d.parts.map(function (p) { return (p.camp ? p.camp + ': ' : '') + p.title; }).slice(0, 8), result: d.r.tx, verdict: d.r.vt };
  var sys = 'You write one headline for a single Google Ads change in Vertex\'s performance review. Under 16 words. Say what was changed and what followed, using only the facts given. Every number must appear in the facts exactly as written. Say "after" rather than claiming proof. No exclamation points. Never use em dashes. Say community, not property. Never name a person. Return only the headline.';
  var raw = prClaude_(sys, JSON.stringify(facts), 120), stats = { total: 0, dropped: 0 };
  var t = prAiText_(String(raw || '').split('\n')[0].replace(/^["']|["']$/g, ''), prAllowed_(facts), stats, 200).replace(/\.$/, '');
  if (!t) throw new Error('The headline did not match the numbers, so it was left out. Try again or write your own.');
  return { title: t };
}

/* ---------- the daily save ---------- */
function pcSchedule_(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'prDailyChanges') ScriptApp.deleteTrigger(t); });
  if (on) ScriptApp.newTrigger('prDailyChanges').timeBased().everyDays(1).atHour(6).nearMinute(20).inTimezone(PR_TZ).create();
}
function prDailyChanges() {
  var s = prSettings_();
  if (!prAccounts_(s).length) return;
  try { pcLocked_(function () { pcPull_(s); }); }
  catch (e) { try { pcCfgPut_({ pullNote: 'The daily save could not finish: ' + prClean_(String((e && e.message) || e), 160) }); } catch (e2) {} }
  try { pcLocked_(function () { pcMeasureAll_(s, false); }); } catch (e3) {}
}

/* ---------- ideas for next year, from the data ---------- */
var PR_IDEA_FROM_CAT = { Budget: 'Budget', Bidding: 'Campaign', Bids: 'Campaign', Keywords: 'Campaign', Negatives: 'Campaign', Targeting: 'Campaign', Structure: 'Campaign', Status: 'Campaign', Settings: 'Campaign', Ads: 'Creative', Assets: 'Creative', 'Landing page': 'Landing page', Tracking: 'Tracking', Other: 'Other' };
function apiSuggestIdeas(p) {
  prGate_();
  var R = apiGetReport(p || {}), have = {}, out = [];
  prIdeas_().forEach(function (i) { have[String(i.title).toLowerCase()] = 1; });
  function add(o) { if (!have[o.title.toLowerCase()] && out.length < 9) { have[o.title.toLowerCase()] = 1; out.push(o); } }
  var full = R.months.filter(function (m) { return m.cur && !m.cur.partial && m.cur.conv > 0; }).map(function (m) { return m.cur; });
  if (full.length >= 6) {
    var eff = full.filter(function (m) { return m.conv >= 10 && m.cpa !== null; }).sort(function (x, y) { return x.cpa - y.cpa; })[0], effUsed = false;
    full.slice().sort(function (x, y) { return y.conv - x.conv; }).slice(0, 2).forEach(function (m) {
      var mi = +m.m.slice(5, 7), prev = mi === 1 ? 12 : mi - 1, also = '';
      if (eff && eff.m === m.m) { also = ' Leads also cost least that month, at ' + prMoney_(eff.cpa) + ' each, so extra budget went furthest.'; effUsed = true; }
      add({ month: prev, cat: 'Budget', title: 'Raise budgets ahead of ' + PR_MONTH[mi - 1], detail: prMonthName_(m.m) + ' was one of the strongest months in this review, with ' + prInt_(m.conv) + ' conversions.' + also + ' Setting budgets in ' + PR_MONTH[prev - 1] + ' lets campaigns ramp up before the peak.', why: 'Seasonal peak' });
    });
    if (eff && !effUsed) { var em = +eff.m.slice(5, 7); add({ month: em, cat: 'Budget', title: 'Lean into ' + PR_MONTH[em - 1] + ', when leads cost least', detail: 'Cost per conversion was lowest in ' + prMonthName_(eff.m) + ', at ' + prMoney_(eff.cpa) + '. Extra budget that month went furthest.', why: 'Most efficient month' }); }
  }
  ((R.changes && R.changes.wins) || []).slice(0, 3).forEach(function (w) {
    var r = w.r || {}, unit = r.bs === 'conv' ? 'conversions' : 'clicks';
    var res = r.how === 'saved' ? 'it saved about ' + prMoney_(r.sv) + ' against the trend while ' + unit + ' held' : 'it brought ' + pcSigned_(r.lv) + ' ' + unit + ' against the communities that were left alone' + (r.inc >= 1 ? ', about ' + pcFmtN_(r.inc) + ' more than the trend predicted' : '');
    add({ month: 0, cat: PR_IDEA_FROM_CAT[w.mk] || 'Other', title: 'Repeat what worked at ' + w.cn, detail: w.ti.replace(/\.$/, '') + ' (' + prLabel_(w.f, w.t) + '): ' + res + '. Try the same change at communities that have not had it yet.', why: 'Proven change' });
  });
  (R.recs || []).slice(0, 3).forEach(function (rc) {
    var cat = /track/i.test(rc.title) ? 'Tracking' : (/landing|tour/i.test(rc.title) ? 'Landing page' : (/copy|creative|headline/i.test(rc.title) ? 'Creative' : (/budget/i.test(rc.title) ? 'Budget' : 'Campaign')));
    add({ month: 0, cat: cat, title: rc.title, detail: rc.detail, why: 'From the recommendations' });
  });
  return { ideas: out.map(function (o) { o.title = prClean_(o.title, 120); o.detail = prClean_(o.detail, 500); return o; }) };
}

/* ---------- how each ad and asset in a change did ---------- */
var PC_PERF = { BEST: 'Best', GOOD: 'Good', LOW: 'Low', LEARNING: 'Learning', PENDING: 'Learning' };
function apiChangeDeep(id) {
  prGate_();
  var s = prSettings_(), accts = prAccounts_(s), cfg = pcCfg_(), store = pcStore_(), events = prEvents_();
  var list = pcBundles_(store, events, accts, cfg), b = null;
  list.forEach(function (x) { if (x.id === id) b = x; });
  if (!b) throw new Error('This change is no longer in the history. Reload the page.');
  var ck = 'PCD' + pcHash_(id + '|' + b.sig + '|' + prToday_()), hit = pcCacheGet_(ck);
  if (hit) { try { return JSON.parse(hit); } catch (eC) {} }
  var R = pcRead_('results', null), r = R && R.res && R.res[id] && R.res[id].sig === b.sig ? R.res[id] : null;
  var y = prAdd_(prToday_(), -1), W = cfg.weeks * 7, w;
  if (r && r.w && r.w.af) w = { bf: r.w.bf, bt: r.w.bt, af: r.w.af, at: r.w.at };
  else { var af = prAdd_(b.to || b.from, 1), at = prAdd_(af, W - 1); w = { bf: prAdd_(b.from, -2 * W), bt: prAdd_(b.from, -1), af: af, at: at > y ? y : at }; }
  var out = { w: w, nb: prDays_(w.bf, w.bt), n: w.at >= w.af ? prDays_(w.af, w.at) : 0, ads: [], assets: [], note: '' };
  if (!out.n) { out.note = 'There are no days after this change yet.'; return out; }
  var ads = {}, added = {}, adName = {};
  b.sets.forEach(function (st) {
    (st.dx || []).forEach(function (x) {
      if (!x.ad || x.ad.indexOf('customers/' + st.a + '/') !== 0) return;
      (ads[st.a] = ads[st.a] || {})[x.ad] = 1;
      adName[x.ad] = x.al || x.w;
      (x.rows || []).forEach(function (row) { (row.add || []).forEach(function (it) { if (it.rn) added[it.rn] = 1; }); });
    });
  });
  var cids = Object.keys(ads);
  if (!cids.length) { out.note = 'Results for each ad and asset are kept for changes to ads. This change did not edit an ad.'; return out; }
  var jobs = [], M = 'metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros';
  cids.forEach(function (cid) {
    var rns = Object.keys(ads[cid]).slice(0, 100), inl = "'" + rns.join("', '") + "'";
    var aq = 'SELECT ad_group_ad.resource_name, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group.name, campaign.name, ' + M + ' FROM ad_group_ad WHERE ad_group_ad.resource_name IN (' + inl + ') AND segments.date BETWEEN ';
    jobs.push({ cid: cid, kind: 'b', q: aq + "'" + w.bf + "' AND '" + w.bt + "'" });
    jobs.push({ cid: cid, kind: 'a', q: aq + "'" + w.af + "' AND '" + w.at + "'" });
    var vq = function (lab) { return 'SELECT ad_group_ad_asset_view.ad_group_ad, ad_group_ad_asset_view.asset, ad_group_ad_asset_view.field_type, ' + (lab ? 'ad_group_ad_asset_view.performance_label, ' : '') + M + ' FROM ad_group_ad_asset_view WHERE ad_group_ad_asset_view.ad_group_ad IN (' + inl + ") AND segments.date BETWEEN '" + w.af + "' AND '" + w.at + "'"; };
    jobs.push({ cid: cid, kind: 'v', q: vq(true), q2: vq(false) });
  });
  var res = pcRun_(jobs, s), retry = [];
  jobs.forEach(function (j, i) { if (j.kind === 'v' && res[i].error) retry.push(i); });
  if (retry.length) { var r2 = pcRun_(retry.map(function (i) { return { cid: jobs[i].cid, q: jobs[i].q2 }; }), s); retry.forEach(function (i, k) { res[i] = r2[k]; }); }
  function m4(row) { return { i: Number(pcS_(row, 'metrics.impressions')) || 0, k: Number(pcS_(row, 'metrics.clicks')) || 0, c: pcR_((Number(pcS_(row, 'metrics.cost_micros')) || 0) / 1e6, 2), v: pcR_(Number(pcS_(row, 'metrics.conversions')) || 0, 2) }; }
  function add4(t, x) { t.i += x.i; t.k += x.k; t.c = pcR_(t.c + x.c, 2); t.v = pcR_(t.v + x.v, 2); }
  var byAd = {}, vrows = [], failed = 0, want = {};
  jobs.forEach(function (j, i) {
    var rr = res[i] || {};
    if (rr.error) { failed++; return; }
    (rr.rows || []).forEach(function (row) {
      if (j.kind === 'v') { vrows.push({ cid: j.cid, row: row }); want[pcS_(row, 'ad_group_ad_asset_view.asset')] = j.cid; return; }
      var rn = pcS_(row, 'ad_group_ad.resource_name'), o = byAd[rn] = byAd[rn] || { rn: rn, b: { i: 0, k: 0, c: 0, v: 0 }, a: { i: 0, k: 0, c: 0, v: 0 } };
      o.nm = pcS_(row, 'ad_group_ad.ad.name'); o.ag = pcS_(row, 'ad_group.name'); o.cp = pcS_(row, 'campaign.name');
      add4(o[j.kind], m4(row));
    });
  });
  Object.keys(ads).forEach(function (cid) { Object.keys(ads[cid]).forEach(function (rn) { if (!byAd[rn]) byAd[rn] = { rn: rn, b: { i: 0, k: 0, c: 0, v: 0 }, a: { i: 0, k: 0, c: 0, v: 0 } }; }); });
  out.ads = Object.keys(byAd).map(function (rn) { var o = byAd[rn]; return { label: pcNoDash_(prClean_(adName[rn] || o.nm || 'Ad ' + rn.split('~').pop(), 160)), camp: prClean_(o.cp || '', 120), ag: prClean_(o.ag || '', 120), b: o.b, a: o.a }; })
    .sort(function (p, q) { return q.a.v - p.a.v || q.a.k - p.a.k; }).slice(0, 60);
  /* the assets themselves, by name, picture or video */
  var L = { asset: {} }, rnl = Object.keys(want).slice(0, 600);
  if (rnl.length) {
    var lj = [], F = 'asset.resource_name, asset.name, asset.type, asset.text_asset.text, asset.image_asset.full_size.url, asset.image_asset.full_size.width_pixels, asset.image_asset.full_size.height_pixels, asset.youtube_video_asset.youtube_video_id, asset.youtube_video_asset.youtube_video_title';
    for (var k = 0; k < rnl.length; k += 150) { var part = rnl.slice(k, k + 150); lj.push({ cid: want[part[0]], q: 'SELECT ' + F + " FROM asset WHERE asset.resource_name IN ('" + part.join("', '") + "')" }); }
    try { pcRun_(lj, s).forEach(function (rr) { (rr.rows || []).forEach(function (row) { L.asset[pcS_(row, 'asset.resource_name')] = row.asset; }); }); } catch (eL) {}
  }
  var agg = {};
  vrows.forEach(function (x) {
    var rn = pcS_(x.row, 'ad_group_ad_asset_view.asset'), ad = pcS_(x.row, 'ad_group_ad_asset_view.ad_group_ad'), ft = pcS_(x.row, 'ad_group_ad_asset_view.field_type'), key = ad + '|' + rn + '|' + ft;
    var o = agg[key] = agg[key] || { rn: rn, ad: ad, ft: ft, pl: '', m: { i: 0, k: 0, c: 0, v: 0 } };
    add4(o.m, m4(x.row));
    var pl = PC_PERF[pcS_(x.row, 'ad_group_ad_asset_view.performance_label')]; if (pl) o.pl = pl;
  });
  out.assets = Object.keys(agg).map(function (k2) {
    var o = agg[k2];
    return { it: pcAssetItem_(o.rn, L), ft: (PC_ASSET[o.ft] || [o.ft ? pcPretty_(o.ft) : 'Asset'])[0], ad: pcNoDash_(prClean_(adName[o.ad] || (byAd[o.ad] || {}).nm || '', 160)), pl: o.pl, isNew: !!added[o.rn], m: o.m };
  }).filter(function (x) { return x.m.i > 0 || x.isNew; }).sort(function (p, q) { return q.m.v - p.m.v || q.m.k - p.m.k || q.m.i - p.m.i; }).slice(0, 80);
  if (failed) out.note = 'Google did not return every part of this, so some ads or assets may be missing.';
  else if (!out.assets.length) out.note = 'Google does not report results for each asset of these ads, so only the ads are shown.';
  pcCachePut_(ck, JSON.stringify(out), 21600);
  return out;
}

/* ============================ change history: report helpers ============================ */
/* one write at a time to context entries and ideas */
function prLocked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('Someone else is saving right now. Try again in a moment.');
  try { return fn(); } finally { try { lock.releaseLock(); } catch (e) {} }
}
/* context entries join the change history, so the list the pages read is rebuilt (no Google Ads calls) */
function pcAfterEvents_() {
  try { if (pcCfg_().viewAt) pcLocked_(function () { pcRebuildView_(prSettings_()); }); } catch (e) {}
}
function pcMilestone_(s, r) {
  var d = s.tenureStart && prValidDate_(s.tenureStart) ? s.tenureStart : '';
  if (!d || s.milestoneOn === false) return null;
  var label = prClean_(s.milestoneLabel, 40) || ('Since ' + PR_MONTH[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4));
  return { date: d, month: d.slice(0, 7), label: label, inRange: d >= r.start && d <= r.end };
}
function pcCopy_(chg) {
  var st = (chg && chg.stats) || {}, wk = (chg && chg.weeks) || 4;
  if (chg && chg.error === 'drive') return 'The change history needs a one-time permission before it can be read. An admin can find the step in Settings.';
  if (!st.all) return 'No changes are logged for this period yet. Pull them from Google Ads or import the change history on the Context page, and each one is measured here.';
  if (!st.measured) return st.all + (st.all === 1 ? ' change is' : ' changes are') + ' logged for this period. Measure them on the Context page to see which ones paid off.';
  if (!st.wins) return st.measured + (st.measured === 1 ? ' change was' : ' changes were') + ' measured in this period, and none stood out yet as a clear win against the other communities.' + (st.early ? ' ' + st.early + ' show early signs.' : '');
  var t = st.wins + (st.wins === 1 ? ' change' : ' changes') + ' in this period measured as clear wins against the communities that did not change';
  if (st.inc >= 1) t += ', adding about ' + prInt_(st.inc) + ' conversions in the ' + (wk * 7) + ' days after each';
  if (st.saved >= 1) t += (st.inc >= 1 ? ', and ' : ', ') + 'saving about ' + prMoney_(st.saved);
  return t + '.';
}
function pcReasonWins_(chg) {
  return ((chg && chg.wins) || []).slice(0, 6).map(function (w) {
    var r = w.r, unit = r.bs === 'conv' ? 'conversions' : 'clicks';
    var ev = [prLabel_(w.f, w.t) + ', ' + w.cn + ': ' + w.ti];
    ev.push('Before: ' + pcFmtN_(r.b) + ' ' + unit + ' a day. After: ' + pcFmtN_(r.af) + ' ' + unit + ' a day, over ' + r.n + ' days each.');
    if (r.cc !== null && r.cc !== undefined) ev.push((w.a === 'all' ? 'The same weeks a year earlier' : 'Other communities over the same days') + ': ' + pcSigned_(r.cc) + '.');
    var impact = r.how === 'saved' ? 'About ' + prMoney_(r.sv) + ' under the trend' : 'About ' + pcFmtN_(r.inc) + ' more ' + unit + ' than the trend predicted';
    var score = r.how === 'saved' ? r.sv / 40 : (r.bs === 'conv' ? r.inc * 1.3 : r.inc / 15);
    var ti = w.ti.length > 96 ? w.ti.slice(0, 94).replace(/\s+\S*$/, '') + '\u2026' : w.ti;
    return { k: 'w-chg-' + w.id, title: 'A change that paid off: ' + ti, detail: r.tx || '', evidence: ev, accts: w.a === 'all' ? [] : [w.a], impactText: impact, score: score };
  });
}
function apiChangesStatus() {
  prAdmin_();
  var out = { cfg: pcCfgOut_(), drive: pcDrive_(), sets: 0, changes: 0, imports: [] };
  if (out.drive.ok) { try { var V = pcViewCached_(); if (V) { out.sets = V.sets || 0; out.changes = (V.bundles || []).length; out.imports = V.imports || []; } } catch (e) {} }
  return out;
}

/* ---------- help writing an entry ---------- */
function apiTidyEntry(text) {
  prAdmin_();
  var s = prSettings_();
  if (!s.aiOn || !prP_().getProperty(PR_KEYS.ai)) throw new Error('Turn on the AI summary in Settings first.');
  text = prClean_(text, 300);
  if (!text) throw new Error('Write a few words about the change first.');
  var sys = 'You tidy one entry in Vertex\'s log of Google Ads changes for apartment communities. Rewrite the note as one clear sentence in the past tense, under 25 words, starting with a verb, for example "Added new headlines about the renovated homes". ' +
    'Keep every fact in the note and add none: no numbers, dates, names, places or results that the note does not have. Never name a person. Say community, not property, and resident, not tenant. ' +
    'Never mention age, gender, family or parental status, income, ZIP codes or audiences. No em dashes, no exclamation points. ' +
    'Also pick the kind of change from this list: ' + PC_CATS.join(', ') + '. Return only JSON: {"text": "...", "kind": "..."}';
  var raw = prClaude_(sys, text, 200), j = null;
  try { j = JSON.parse(String(raw || '').replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch (e) { j = null; }
  if (!j || !j.text) throw new Error('Claude did not return a tidy version. Try again or keep your wording.');
  var stats = { total: 0, dropped: 0 };
  var out = prAiText_(String(j.text), prAllowed_({ note: text }), stats, 300);
  if (!out || stats.dropped) throw new Error('The tidy version did not match your note, so it was left out. Keep your wording or try again.');
  if (PC_FH_LINE.test(out) && !PC_FH_LINE.test(text)) throw new Error('The tidy version added targeting details, so it was left out.');
  out = pcNoDash_(out).replace(/\s*!+/g, '.');
  return { text: out, cat: PC_CATS.indexOf(j.kind) > -1 ? j.kind : pcGuessCat_(out) };
}

/* ============================ bootstrap ============================ */
function apiBootstrap() {
  var g = prGate_(), s = prSettings_(), p = prP_();
  var today = prToday_();
  var accts = prAccounts_(s);
  return {
    user: g.user, admin: g.admin, today: today, yesterday: prAdd_(today, -1),
    title: s.title, ownerName: s.ownerName, ownerRole: s.ownerRole, tenureStart: s.tenureStart, primary: s.primary, tierNames: s.tierNames,
    def: prGetDefault_(g.user),
    connected: !!(p.getProperty(PR_KEYS.dev) && p.getProperty(PR_KEYS.rt) && p.getProperty(PR_KEYS.cid) && prDigits_(s.managerId)),
    accounts: accts.length,
    ai: !!(s.aiOn && p.getProperty(PR_KEYS.ai)),
    communities: accts.map(function (a) { return { id: prDigits_(a.id), name: prClean_(a.display || a.name, 80) }; }),
    changesDaily: !!pcCfg_().daily
  };
}

/* ============================ saved default view ============================ */
function prDefKey_(u) { return 'PR_DEF_' + prKey_('DEF|' + (u || 'anon')).slice(-22); }
function prGetDefault_(u) { return prJson_(prDefKey_(u), null); }
function apiSaveDefault(p) {
  var g = prGate_();
  p = p || {};
  var d = { preset: String(p.preset || 'l12').replace(/[^a-z0-9]/gi, '').slice(0, 12), compare: p.compare === 'prev' || p.compare === 'custom' ? p.compare : 'yoy', tier: /^(all|[123]|a\d{6,12})$/.test(String(p.tier || '')) ? String(p.tier) : 'all' };
  if (d.preset === 'custom') {
    if (!prValidDate_(p.start) || !prValidDate_(p.end)) throw new Error('Pick a valid date range first.');
    d.start = p.start; d.end = p.end;
  }
  if (d.compare === 'custom') {
    if (!prValidDate_(p.cmpStart) || !prValidDate_(p.cmpEnd)) throw new Error('Pick a valid comparison range first.');
    d.cmpStart = p.cmpStart; d.cmpEnd = p.cmpEnd;
  }
  prPutJson_(prDefKey_(g.user), d);
  return { ok: true, def: d };
}
function apiClearDefault() { var g = prGate_(); prP_().deleteProperty(prDefKey_(g.user)); return { ok: true, def: null }; }

/* ============================ context and notes ============================ */
function apiGetContext() {
  prGate_();
  var s = prSettings_(), names = {};
  prAccounts_(s).forEach(function (a) { names[prDigits_(a.id)] = prClean_(a.display || a.name, 80); });
  var notes = prNotesAll_(), nl = [];
  for (var id in notes) nl.push({ id: id, community: names[id] || ('Account ' + id), text: notes[id].text, by: notes[id].by, at: notes[id].at });
  nl.sort(function (x, y) { return x.community.localeCompare(y.community); });
  var ev = prEvents_().map(function (e) {
    return { id: e.id, date: e.date, dateLabel: prLabel_(e.date, e.date), acct: e.acct, community: e.acct === 'all' ? 'All communities' : (names[e.acct] || ('Account ' + e.acct)), text: e.text, by: e.by, cat: e.cat || pcGuessCat_(e.text), camp: e.camp || '' };
  });
  return { events: ev, notes: nl, admin: prIsAdmin_(s) };
}
function apiSaveNote(id, text) {
  prAdmin_();
  id = prDigits_(id);
  if (!id) throw new Error('Missing community.');
  text = prClean_(text, 1200);
  var k = 'PR_NOTE_' + id;
  if (!text) { prP_().deleteProperty(k); return { ok: true, note: null }; }
  var note = { text: text, by: prUser_(), at: prToday_() };
  prP_().setProperty(k, JSON.stringify(note));
  return { ok: true, note: note };
}
function apiAddEvent(e) {
  prAdmin_();
  e = e || {};
  var date = String(e.date || '');
  if (!prValidDate_(date)) throw new Error('Pick a date for this change.');
  var text = prClean_(e.text, 300);
  if (!text) throw new Error('Describe what changed.');
  var acct = e.acct === 'all' || !e.acct ? 'all' : prDigits_(e.acct);
  var cat = PC_CATS.indexOf(e.cat) > -1 ? e.cat : pcGuessCat_(text), camp = prClean_(e.camp, 120), nid = Utilities.getUuid().slice(0, 8);
  prLocked_(function () {
    var list = prEvents_();
    if (list.length >= 400) throw new Error('The context list is full. Remove an older entry first.');
    list.push({ id: nid, date: date, acct: acct, text: text, cat: cat, camp: camp, by: prUser_(), at: prToday_() });
    list.sort(function (x, y) { return x.date < y.date ? -1 : 1; });
    prSaveEvents_(list);
  });
  pcAfterEvents_();
  var ctx = apiGetContext();
  ctx.added = nid;
  return ctx;
}
function apiUpdateEvent(e) {
  prAdmin_();
  e = e || {};
  var date = String(e.date || '');
  if (!prValidDate_(date)) throw new Error('Pick a date for this change.');
  var text = prClean_(e.text, 300);
  if (!text) throw new Error('Describe what changed.');
  prLocked_(function () {
    var list = prEvents_(), hit = false;
    list.forEach(function (x) {
      if (x.id !== e.id) return;
      hit = true;
      x.date = date; x.text = text;
      x.acct = e.acct === 'all' || !e.acct ? 'all' : prDigits_(e.acct);
      x.cat = PC_CATS.indexOf(e.cat) > -1 ? e.cat : 'Other';
      x.camp = prClean_(e.camp, 120);
      x.at = prToday_();
    });
    if (!hit) throw new Error('That entry was removed. Reload the page.');
    list.sort(function (x, y) { return x.date < y.date ? -1 : 1; });
    prSaveEvents_(list);
  });
  pcAfterEvents_();
  return apiGetContext();
}
function apiDeleteEvent(id) {
  prAdmin_();
  prLocked_(function () { prSaveEvents_(prEvents_().filter(function (e) { return e.id !== id; })); });
  pcAfterEvents_();
  return apiGetContext();
}

/* ============================ next year ideas ============================ */
var PR_IDEA_CATS = ['Campaign', 'Budget', 'Creative', 'Landing page', 'Tracking', 'Other'];
function prIdeas_() {
  var str = prLoadChunks_('PR_IDEAS');
  if (!str) return [];
  try {
    return JSON.parse(str).map(function (r) { return { id: r[0], month: r[1], acct: r[2], cat: r[3], title: r[4], detail: r[5], by: r[6], at: r[7] }; });
  } catch (e) { return []; }
}
function prSaveIdeas_(list) {
  prSaveChunks_('PR_IDEAS', JSON.stringify(list.map(function (i) { return [i.id, i.month, i.acct, i.cat, i.title, i.detail, i.by, i.at]; })));
}
function apiGetIdeas() {
  var g = prGate_(), s = prSettings_(), names = {};
  prAccounts_(s).forEach(function (a) { names[prDigits_(a.id)] = prClean_(a.display || a.name, 80); });
  var ideas = prIdeas_().map(function (i) {
    return { id: i.id, month: i.month, acct: i.acct, community: i.acct === 'all' ? 'All communities' : (names[i.acct] || ('Account ' + i.acct)), cat: i.cat, title: i.title, detail: i.detail, by: i.by, at: i.at, mine: !!g.user && i.by === g.user };
  });
  return { ideas: ideas, admin: g.admin, user: g.user, cats: PR_IDEA_CATS };
}
function apiAddIdea(o) {
  var g = prGate_();
  o = o || {};
  var title = prClean_(o.title, 120);
  if (!title) throw new Error('Give the idea a short title.');
  var month = Math.round(Number(o.month));
  if (!isFinite(month) || month < 0 || month > 12) month = 0;
  prLocked_(function () {
  var list = prIdeas_();
  if (list.length >= 120) throw new Error('The idea board is full. Remove some older ideas first.');
  list.push({
    id: Utilities.getUuid().slice(0, 8), month: month,
    acct: o.acct === 'all' || !o.acct ? 'all' : prDigits_(o.acct),
    cat: PR_IDEA_CATS.indexOf(o.cat) >= 0 ? o.cat : 'Other',
    title: title, detail: prClean_(o.detail, 500), by: g.user, at: prToday_()
  });
  prSaveIdeas_(list);
  });
  return apiGetIdeas();
}
function apiDeleteIdea(id) {
  var g = prGate_();
  prLocked_(function () {
    var list = prIdeas_(), item = null;
    list.forEach(function (i) { if (i.id === id) item = i; });
    if (item) {
      if (!g.admin && item.by !== g.user) throw new Error('Only the person who added an idea, or an admin, can remove it.');
      prSaveIdeas_(list.filter(function (i) { return i.id !== id; }));
    }
  });
  return apiGetIdeas();
}

/* ============================ settings ============================ */
function prEmails_(v) {
  var arr = Object.prototype.toString.call(v) === '[object Array]' ? v : String(v || '').split(/[\s,;]+/);
  var out = [];
  arr.forEach(function (x) {
    x = String(x || '').trim().toLowerCase();
    if (x && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x) && out.indexOf(x) < 0) out.push(x);
  });
  return out.slice(0, 60);
}
function apiGetSettings() {
  prAdmin_();
  var s = prSettings_(), p = prP_();
  var out = prCopy_(s);
  out.secrets = { dev: !!p.getProperty(PR_KEYS.dev), cid: !!p.getProperty(PR_KEYS.cid), csec: !!p.getProperty(PR_KEYS.csec), rt: !!p.getProperty(PR_KEYS.rt), ai: !!p.getProperty(PR_KEYS.ai) };
  out.owner = prOwner_();
  return out;
}
function apiSaveSettings(o) {
  prAdmin_();
  o = o || {};
  var s = prSettings_(), p = prP_(), resetCache = false, resetToken = false;
  if (o.title !== undefined) s.title = prClean_(o.title, 80) || PR_DEFAULTS.title;
  if (o.ownerName !== undefined) s.ownerName = prClean_(o.ownerName, 60);
  if (o.ownerRole !== undefined) s.ownerRole = prClean_(o.ownerRole, 80);
  if (o.tenureStart !== undefined) {
    if (o.tenureStart && !prValidDate_(o.tenureStart)) throw new Error('The milestone date must be a valid date.');
    s.tenureStart = o.tenureStart || '';
  }
  if (o.milestoneLabel !== undefined) s.milestoneLabel = prClean_(o.milestoneLabel, 40);
  if (o.milestoneOn !== undefined) s.milestoneOn = !!o.milestoneOn;
  if (o.apiVersion !== undefined) {
    var v = String(o.apiVersion || '').trim().toLowerCase();
    if (!/^v\d{2,3}$/.test(v)) throw new Error('The API version looks like v25.');
    if (v !== s.apiVersion) resetCache = true;
    s.apiVersion = v;
  }
  if (o.managerId !== undefined) {
    var mid = prDigits_(o.managerId);
    if (mid && mid.length !== 10) throw new Error('The manager account ID should have 10 digits.');
    if (mid !== prDigits_(s.managerId)) resetCache = true;
    s.managerId = mid;
  }
  if (o.model !== undefined) s.model = prClean_(o.model, 60) || PR_MODEL_DEFAULT;
  if (o.aiOn !== undefined) s.aiOn = !!o.aiOn;
  if (o.primary !== undefined) s.primary = o.primary === 'cpv' ? 'cpv' : 'cpa';
  if (o.targetCpa !== undefined) { var tc = Number(o.targetCpa) || 0; s.targetCpa = tc > 0 && tc < 100000 ? Math.round(tc * 100) / 100 : 0; }
  if (o.tierNames !== undefined) {
    var tn = [];
    for (var tni = 0; tni < 3; tni++) tn.push(prClean_((o.tierNames || [])[tni], 24) || ('Tier ' + (tni + 1)));
    s.tierNames = tn;
  }
  function bound(k, lo, hi) { if (o[k] !== undefined) { var n = Number(o[k]); if (isFinite(n)) s[k] = Math.max(lo, Math.min(hi, n)); } }
  bound('minSpend', 0, 100000); bound('minConv', 1, 1000); bound('zeroConvSpend', 1, 100000);
  if (o.admins !== undefined) s.admins = prEmails_(o.admins);
  if (o.viewers !== undefined) s.viewers = prEmails_(o.viewers);
  if (o.accounts !== undefined) {
    var seen = {}, acc = [];
    (o.accounts || []).slice(0, 120).forEach(function (a) {
      var id = prDigits_(a && a.id);
      if (!id || seen[id]) return;
      seen[id] = 1;
      var tier = String(a.tier || 'auto');
      acc.push({ id: id, name: prClean_(a.name, 80), display: prClean_(a.display, 80), include: a.include !== false, tier: (tier === '1' || tier === '2' || tier === '3') ? tier : 'auto' });
    });
    s.accounts = acc;
  }
  var sec = o.secrets || {};
  for (var k in PR_KEYS) {
    if (sec[k] === undefined || sec[k] === null) continue;
    var val = String(sec[k]).trim();
    if (val === '__clear__') { p.deleteProperty(PR_KEYS[k]); if (k !== 'ai') resetToken = true; continue; }
    if (!val) continue;
    if (k === 'cid' || k === 'csec' || k === 'rt') resetToken = true;
    p.setProperty(PR_KEYS[k], val.replace(/^["']|["']$/g, ''));
  }
  var accts = s.accounts || [];
  var core = prCopy_(s); delete core.accounts;
  var str = JSON.stringify(core);
  if (str.length > 8800) throw new Error('Settings are too large to save. Remove some people from the lists.');
  p.setProperty('PR_SETTINGS', str);
  if (o.accounts !== undefined) prSaveAccts_(accts);
  if (resetToken) { try { CacheService.getScriptCache().remove('PR_TOKEN'); } catch (e) {} }
  if (resetCache) prBumpGen_();
  return apiGetSettings();
}
function prBumpGen_() { prP_().setProperty('PR_GEN', String((Number(prGen_()) || 1) + 1)); }
function apiClearCache() { prAdmin_(); prBumpGen_(); try { CacheService.getScriptCache().remove('PR_TOKEN'); } catch (e) {} return { ok: true }; }
function apiFindAccounts() {
  prAdmin_();
  var found = prDiscover_(), s = prSettings_(), byId = {};
  (s.accounts || []).forEach(function (a) { byId[prDigits_(a.id)] = a; });
  var merged = found.map(function (f) {
    var e = byId[f.id];
    return { id: f.id, name: f.name, status: f.status, display: e ? (e.display || '') : '', include: e ? e.include !== false : f.status === 'ENABLED', tier: e ? (e.tier || 'auto') : 'auto', found: true };
  });
  (s.accounts || []).forEach(function (a) {
    var id = prDigits_(a.id);
    if (!found.some(function (f) { return f.id === id; })) merged.push({ id: id, name: a.name, display: a.display || '', include: a.include !== false, tier: a.tier || 'auto', found: false, status: 'NOT FOUND' });
  });
  return { accounts: merged, count: found.length };
}
function apiTestConnection() {
  prAdmin_();
  try { CacheService.getScriptCache().remove('PR_TOKEN'); } catch (e) {}
  prToken_();
  var list = prDiscover_();
  return { ok: true, message: 'Connected. The manager account can see ' + list.length + (list.length === 1 ? ' account.' : ' accounts.') };
}
function apiTestClaude() {
  prAdmin_();
  var t = prClaude_('Reply with the single word OK.', 'Test', 20);
  return { ok: true, message: 'Claude replied: ' + prClean_(t, 40) };
}
