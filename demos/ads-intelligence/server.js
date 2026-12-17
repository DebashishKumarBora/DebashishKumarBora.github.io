/* Ads Intelligence server code (Code.gs), unchanged apart from the name, running in the browser for the live demo on sample data. Built by Debashish Kumar Bora. */
/*************************************************************
 * VERTEX ADS INTELLIGENCE  ·  Server (Code.gs)
 * Built by Debashish
 *
 * Talk to Vertex's Google Ads accounts the way you talk to Claude,
 * explore any breakdown like a reporting connector, get a daily
 * audit of what to fix first, see every campaign, ad, keyword and
 * asset Google has stopped or limited with the fix, and see every
 * change made and what it did to results.
 *
 * Safety
 *  - Read only. Nothing here changes anything in Google Ads.
 *  - Only people on the access list can open it. Settings are for admins.
 *  - Claude can only run read queries, only on Vertex's own accounts, and
 *    never on age, gender, parental status, income or location data
 *    (Fair Housing). Every table and chart in an answer is drawn from
 *    the real query results, never typed in by the AI.
 *  - Keys stay on the server and are never sent to the browser.
 *
 * Deploy: Execute as Me, Who has access: Anyone. The app has its own
 *   sign in (work email, team code and a 6 digit emailed code), so the
 *   page shows nothing until someone signs in.
 *************************************************************/

var AI_TZ = 'America/Chicago';
var AI_API_DEFAULT = 'v25';
var AI_MODEL_DEFAULT = 'claude-sonnet-5-5';
var AI_MAX_ROUNDS = 10;
var AI_RESULT_ROWS_TO_MODEL = 150;
var AI_RESULT_ROWS_STORED = 1000;
var AI_SECONDS = 270;

/* ============================== storage ============================== */
function aiP_(){ return PropertiesService.getScriptProperties(); }
function aiGet_(k, d){ var v = aiP_().getProperty(k); return v === null || v === undefined ? d : v; }
function aiJson_(k, d){ try { var v = aiP_().getProperty(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
function aiPut_(k, o){ aiP_().setProperty(k, JSON.stringify(o)); }
function aiClean_(s, n){ return String(s === null || s === undefined ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, n || 200); }
function aiDigits_(s){ return String(s || '').replace(/\D/g, ''); }
function aiHash_(s){ return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))).replace(/[^A-Za-z0-9]/g, '').slice(0, 14); }
function aiTopics_(v){ if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { return v; } } return (Array.isArray(v) ? v : []).map(function(t){ return String((t && (t.topic || t.type)) || '').replace(/_/g, ' '); }).filter(function(x){ return x; }).join(', '); }
function aiNoDash_(s){ return String(s || '').replace(/\s*—\s*/g, ', '); }
function aiFolder_(){
  var id = aiGet_('AI_FOLDER', '');
  if (id){ try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('Vertex Ads Intelligence, private data');
  aiP_().setProperty('AI_FOLDER', f.getId());
  return f;
}
function aiReadFile_(id){ if (!id) return null; try { return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString()); } catch (e) { return null; } }
function aiWriteFile_(id, name, obj){
  var json = JSON.stringify(obj);
  if (id){ try { DriveApp.getFileById(id).setContent(json); return id; } catch (e) {} }
  return aiFolder_().createFile(name, json, MimeType.PLAIN_TEXT).getId();
}

/* settings that can grow past the 9KB property limit live in a Drive file */
function aiStoreGet_(name, d){ var v = aiReadFile_(aiGet_('AI_FILE_' + name, '')); return v === null ? d : v; }
function aiStorePut_(name, obj){ aiP_().setProperty('AI_FILE_' + name, aiWriteFile_(aiGet_('AI_FILE_' + name, ''), name + '.json', obj)); }

/* ============================== access ============================== */
/* who is asking: the signed in person for this request (see apiCall) */
function aiViewer_(){ return AI_REQ && AI_REQ.email ? AI_REQ.email : ''; }
function aiOwner_(){ try { return String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); } catch (e) { return ''; } }
function aiAdmins_(){ var l = aiJson_('AI_ADMINS', []).map(function(x){ return String(x).toLowerCase(); }), o = aiOwner_(); if (o && l.indexOf(o) < 0) l.unshift(o); return l; }
function aiUsers_(){ return aiJson_('AI_USERS', []).map(function(x){ return String(x).toLowerCase(); }); }
function aiIsAdmin_(){ var v = aiViewer_(); return !!v && aiAdmins_().indexOf(v) > -1; }
function aiCanUse_(){ var v = aiViewer_(); return !!v && aiAllowed_(v); }
function aiFirstName_(email){ var known = aiNames_()[email]; if (known) return String(known).split(/\s+/)[0]; var n = String(email || '').split('@')[0].split(/[._-]/)[0]; return n ? n.charAt(0).toUpperCase() + n.slice(1) : ''; }

/* ============================== the page ============================== */
function doGet(e){
  /* the page always loads; it shows the sign in screen until there is a valid session */
  var boot = { today: aiToday_(), periods: aiPeriodList_() };
  var html = HtmlService.createHtmlOutputFromFile('Index').getContent();
  var tag = '<script>window.__BOOT__=' + JSON.stringify(boot).replace(/</g, '\\u003c') + ';</script>';
  var i = html.indexOf('</head>');
  html = i > -1 ? (html.slice(0, i) + tag + html.slice(i)) : (tag + html);
  return HtmlService.createHtmlOutput(html).setTitle('Vertex Ads Intelligence').addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
function aiEsc_(s){ return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

/* ============================== Google Ads ============================== */
function aiCreds_(){ return aiJson_('AI_CREDS', {}); }
function aiReady_(c){ return !!(c.devToken && c.clientId && c.clientSecret && c.refreshToken && aiDigits_(c.managerId)); }
function aiToken_(c){
  var cache = CacheService.getScriptCache(), hit = cache.get('AI_AT');
  if (hit) return hit;
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', muteHttpExceptions: true,
    payload: { client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' } });
  var j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (r.getResponseCode() !== 200 || !j.access_token) throw new Error('Google did not accept the Google Ads sign in details' + (j.error_description ? ' (' + j.error_description + ').' : '.'));
  cache.put('AI_AT', j.access_token, 2700);
  return j.access_token;
}
function aiReq_(c, token, cid, q, pageToken){
  var body = { query: q }; if (pageToken) body.pageToken = pageToken;
  return { url: 'https://googleads.googleapis.com/' + (c.apiVersion || AI_API_DEFAULT) + '/customers/' + aiDigits_(cid) + '/googleAds:search',
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + token, 'developer-token': c.devToken, 'login-customer-id': aiDigits_(c.managerId) } };
}
function aiRead_(resp){
  var code = resp.getResponseCode(), txt = resp.getContentText(), j = {};
  try { j = JSON.parse(txt); } catch (e) {}
  if (code === 200) return { rows: j.results || [], next: j.nextPageToken || '' };
  var msg = (j.error && j.error.message) || ('HTTP ' + code);
  try { var d = j.error.details[0].errors[0]; if (d && d.message) msg = d.message; } catch (e) {}
  if (code === 429 || /RESOURCE_EXHAUSTED/.test(txt)) msg = 'The Google Ads daily query limit has been reached. Please try again later.';
  return { error: String(msg).slice(0, 400) };
}
/* many queries at once, then any further pages */
function aiRun_(c, token, jobs){
  var out = [];
  for (var i = 0; i < jobs.length; i += 20){
    var resps = UrlFetchApp.fetchAll(jobs.slice(i, i + 20).map(function(j){ return aiReq_(c, token, j.cid, j.q); }));
    for (var k = 0; k < resps.length; k++) out.push(aiRead_(resps[k]));
  }
  out.forEach(function(r, n){
    var guard = 0;
    while (r && r.next && guard < 20){
      var rq = aiReq_(c, token, jobs[n].cid, jobs[n].q, r.next), more = aiRead_(UrlFetchApp.fetch(rq.url, rq));
      if (more.error){ r.error = more.error; break; }
      r.rows = r.rows.concat(more.rows); r.next = more.next; guard++;
    }
  });
  return out;
}
function aiAds_(){
  var c = aiCreds_();
  if (!aiReady_(c)) throw new Error('Google Ads is not connected yet. An admin can connect it under Settings.');
  return { c: c, token: aiToken_(c) };
}

/* the accounts under Vertex's manager account, refreshed every 6 hours */
function aiAccounts_(force){
  var hit = aiJson_('AI_ACCOUNTS', null);
  if (!force && hit && hit.list && hit.list.length && Date.now() - hit.at < 6 * 3600000) return hit.list;
  var a = aiAds_();
  var r = aiRun_(a.c, a.token, [{ cid: a.c.managerId, q: "SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.status = 'ENABLED'" }])[0];
  if (r.error){ aiPut_('AI_ADS_ERR', { at: Date.now(), error: r.error }); throw new Error(r.error); }
  aiP_().deleteProperty('AI_ADS_ERR');
  var list = r.rows.map(function(x){ return x.customerClient || {}; }).filter(function(x){ return !x.manager && x.id; })
    .map(function(x){ return { id: aiDigits_(x.id), name: aiClean_(x.descriptiveName, 120) || aiDigits_(x.id) }; })
    .sort(function(p, q){ return p.name.localeCompare(q.name); });
  aiPut_('AI_ACCOUNTS', { at: Date.now(), list: list });
  return list;
}
/* "Norra", "369-164-7548", ["all"] or [] all become account objects */
function aiResolve_(refs){
  var all = aiAccounts_(false);
  if (refs === undefined || refs === null || refs === '' || refs === 'all') return all;
  if (!Array.isArray(refs)) refs = [refs];
  if (!refs.length || refs.some(function(r){ return String(r).toLowerCase() === 'all'; })) return all;
  var out = [], miss = [];
  refs.forEach(function(ref){
    var s = String(ref).trim(), d = aiDigits_(s), l = s.toLowerCase(), hit = null;
    if (d.length === 10) hit = all.filter(function(a){ return a.id === d; })[0];
    if (!hit) hit = all.filter(function(a){ return a.name.toLowerCase() === l; })[0];
    if (!hit) hit = all.filter(function(a){ return a.name.toLowerCase().indexOf(l) > -1 || l.indexOf(a.name.toLowerCase()) > -1; })[0];
    if (hit){ if (out.indexOf(hit) < 0) out.push(hit); } else miss.push(s);
  });
  if (miss.length) throw new Error('No Vertex account matches ' + miss.join(', ') + '. Accounts: ' + all.map(function(a){ return a.name; }).join(', ') + '.');
  return out;
}

/* ============================== dates ============================== */
function aiToday_(){ return Utilities.formatDate(new Date(), AI_TZ, 'yyyy-MM-dd'); }
function aiAdd_(s, n){ var d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function aiDays_(a, b){ return Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 86400000) + 1; }
function aiMonthStart_(s, back){ var d = new Date(s.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - (back || 0)); return d.toISOString().slice(0, 10); }
function aiMonthEnd_(s){ var d = new Date(s.slice(0, 7) + '-01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); }
var AI_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function aiDateText_(s, year){ return AI_MON[Number(s.slice(5, 7)) - 1].slice(0, 3) + ' ' + Number(s.slice(8, 10)) + (year ? ', ' + s.slice(0, 4) : ''); }
var AI_PERIODS = { yesterday: 'Yesterday', last7: 'Last 7 days', last14: 'Last 14 days', last30: 'Last 30 days', last90: 'Last 90 days', thisMonth: 'This month', lastMonth: 'Last month' };
function aiPeriodList_(){ return Object.keys(AI_PERIODS).map(function(k){ return { key: k, label: AI_PERIODS[k] }; }); }
/* complete days only, ending yesterday, the same as Google Ads reports */
function aiRange_(period, from, to){
  var t = aiToday_(), y = aiAdd_(t, -1), f, e, label;
  if (period === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(to || ''))){
    f = from <= to ? from : to; e = from <= to ? to : from; if (e > y) e = y; if (f > e) f = e;
    label = aiDateText_(f) + ' to ' + aiDateText_(e, true);
  } else {
    if (!AI_PERIODS[period]) period = 'last30';
    label = AI_PERIODS[period];
    if (period === 'yesterday'){ f = y; e = y; }
    else if (period === 'thisMonth'){ f = aiMonthStart_(t, 0); e = y; if (f > e){ f = aiMonthStart_(t, 1); e = aiMonthEnd_(f); label = AI_MON[Number(f.slice(5, 7)) - 1]; } }
    else if (period === 'lastMonth'){ f = aiMonthStart_(t, 1); e = aiMonthEnd_(f); label = AI_MON[Number(f.slice(5, 7)) - 1]; }
    else { var n = { last7: 7, last14: 14, last30: 30, last90: 90 }[period]; e = y; f = aiAdd_(y, -(n - 1)); }
  }
  var len = aiDays_(f, e), pe = aiAdd_(f, -1), pf = aiAdd_(pe, -(len - 1));
  if (period === 'lastMonth'){ pf = aiMonthStart_(t, 2); pe = aiMonthEnd_(pf); }
  return { period: period || 'custom', from: f, to: e, prevFrom: pf, prevTo: pe, days: len, label: label, text: aiDateText_(f) + ' to ' + aiDateText_(e, true) };
}

/* ============================== turning API rows into tables ============================== */
function aiCamel_(s){ return s.replace(/_([a-z0-9])/g, function(m, ch){ return ch.toUpperCase(); }); }
function aiPick_(row, field){ var o = row, p = field.split('.'); for (var i = 0; i < p.length && o !== undefined && o !== null; i++) o = o[aiCamel_(p[i])]; return o; }
var AI_KEYS = { 'customer.descriptive_name': 'account_name', 'campaign.name': 'campaign', 'ad_group.name': 'ad_group', 'ad_group_criterion.keyword.text': 'keyword', 'ad_group_criterion.keyword.match_type': 'match_type',
  'search_term_view.search_term': 'search_term', 'search_term_view.status': 'search_term_status', 'campaign.advertising_channel_type': 'campaign_type', 'campaign.status': 'campaign_status',
  'ad_group_criterion.quality_info.quality_score': 'quality_score', 'ad_group_ad.ad_strength': 'ad_strength', 'ad_group_ad.policy_summary.approval_status': 'approval_status',
  'campaign_budget.amount_micros': 'daily_budget', 'campaign.bidding_strategy_type': 'bidding_strategy', 'conversion_action.name': 'conversion_action', 'segments.conversion_action_name': 'conversion_action' };
function aiKey_(field){
  if (AI_KEYS[field]) return AI_KEYS[field];
  if (field.indexOf('metrics.') === 0) return field.slice(8).replace(/_micros$/, '');
  if (field.indexOf('segments.') === 0) return field.slice(9);
  return field.replace(/^ad_group_ad\.ad\./, 'ad_').replace(/^ad_group_criterion\./, 'criterion_').replace(/\./g, '_').replace(/_micros$/, '');
}
function aiVal_(field, v){
  if (v === undefined || v === null) return null;
  if (/_micros$/.test(field)) return Math.round(Number(v) / 10000) / 100;
  if (Array.isArray(v)) return v.map(function(x){ return x && typeof x === 'object' ? (x.text || x.topic || x.name || JSON.stringify(x)) : String(x); }).slice(0, 15).join(' | ');
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 300);
  if (field.indexOf('metrics.') === 0){ var n = Number(v); return isFinite(n) ? n : v; }
  if (typeof v === 'string' && /^\d+$/.test(v) && /\.(id|criterion_id)$/.test(field)) return v;
  return v;
}
function aiFields_(q){
  var m = /^\s*SELECT\s+([\s\S]+?)\s+FROM\s+([a-z_]+)/i.exec(q);
  if (!m) return null;
  return { fields: m[1].split(',').map(function(s){ return s.trim(); }).filter(function(s){ return !!s; }), from: m[2].toLowerCase() };
}
function aiTable_(fields, rowsByAccount){
  var cols = ['account'], seen = { account: 1 };
  fields.forEach(function(f){ var k = aiKey_(f); if (!seen[k]){ seen[k] = 1; cols.push(k); } });
  var rows = [];
  rowsByAccount.forEach(function(x){
    x.rows.forEach(function(r){
      var o = [x.account.name];
      fields.forEach(function(f){ var k = aiKey_(f), i = cols.indexOf(k); o[i] = aiVal_(f, aiPick_(r, f)); });
      rows.push(o);
    });
  });
  return { columns: cols, rows: rows };
}

/* ============================== safe queries for Claude ============================== */
var AI_FROM_OK = ['customer', 'campaign', 'ad_group', 'ad_group_ad', 'keyword_view', 'search_term_view', 'campaign_budget', 'conversion_action', 'ad_group_criterion', 'campaign_criterion',
  'landing_page_view', 'expanded_landing_page_view', 'asset_group', 'asset', 'ad_group_ad_asset_view', 'bidding_strategy', 'recommendation', 'label', 'campaign_label', 'ad_group_label'];
/* Fair Housing: no age, gender, parental status, income, location or audience data */
var AI_FORBIDDEN = /(age_range|gender|parental_status|income_range|geographic_view|user_location|location_view|geo_target|postal|zip_code|segments\.geo|\.location|demographic|user_list|audience|user_interest|life_event|detailed_demographic)/i;
function aiGuardQuery_(q){
  q = String(q || '').replace(/\s+/g, ' ').trim().replace(/;+$/, '');
  if (!/^SELECT\s/i.test(q)) return { error: 'Only SELECT queries are allowed. This tool is read only.' };
  if (/\b(mutate|create|update|remove|delete|insert)\b\s*\(/i.test(q)) return { error: 'Only read queries are allowed.' };
  var f = aiFields_(q);
  if (!f) return { error: 'The query must look like: SELECT field, field FROM resource WHERE ...' };
  if (AI_FORBIDDEN.test(q)) return { error: 'That query touches age, gender, parental status, income, location or audience data. Vertex does not use these for housing ads (Fair Housing), so they are not available. Please answer without them.' };
  if (AI_FROM_OK.indexOf(f.from) < 0) return { error: 'FROM ' + f.from + ' is not available here. Use one of: ' + AI_FROM_OK.join(', ') + '.' };
  var hasMetrics = f.fields.some(function(x){ return x.indexOf('metrics.') === 0; });
  if (hasMetrics && !/segments\.date/i.test(q.split(/\sWHERE\s/i)[1] || '')) return { error: 'Add a date filter when selecting metrics, for example WHERE segments.date DURING LAST_30_DAYS or segments.date BETWEEN \'2026-10-01\' AND \'2026-10-31\'.' };
  if (f.from === 'campaign_criterion' || f.from === 'ad_group_criterion') q = aiCritOnly_(q, f.from);
  var lim = /\sLIMIT\s+(\d+)/i.exec(q);
  if (!lim) q += ' LIMIT 1000';
  else if (Number(lim[1]) > 2000) q = q.replace(/\sLIMIT\s+\d+/i, ' LIMIT 2000');
  return { q: q, fields: f.fields, from: f.from };
}
var AI_CRIT_OK = ['KEYWORD', 'PLACEMENT', 'WEBPAGE', 'CONTENT_LABEL', 'YOUTUBE_CHANNEL', 'YOUTUBE_VIDEO', 'MOBILE_APP_CATEGORY', 'MOBILE_APPLICATION', 'KEYWORD_THEME', 'BRAND_LIST', 'AD_SCHEDULE', 'DEVICE', 'LANGUAGE', 'TOPIC', 'IP_BLOCK'];
function aiCritOnly_(q, from){
  var m = /^(.*?\sFROM\s+[a-z_]+)(?:\s+WHERE\s+(.*?))?(\s+ORDER\s+BY\s+.*?)?(\s+LIMIT\s+\d+)?(\s+PARAMETERS\s+.*)?$/i.exec(q);
  if (!m) return q;
  var only = from + ".type IN ('" + AI_CRIT_OK.join("', '") + "')";
  return m[1] + ' WHERE ' + (m[2] ? m[2] + ' AND ' : '') + only + (m[3] || '') + (m[4] || '') + (m[5] || '');
}
function aiGaql_(accountsRef, query){
  var g = aiGuardQuery_(query); if (g.error) return { error: g.error };
  var accts = aiResolve_(accountsRef), a = aiAds_();
  var res = aiRun_(a.c, a.token, accts.map(function(x){ return { cid: x.id, q: g.q }; }));
  var parts = [], errs = [];
  res.forEach(function(r, i){ if (r.error) errs.push(accts[i].name + ': ' + r.error); else parts.push({ account: accts[i], rows: r.rows }); });
  if (!parts.length) return { error: 'Google Ads rejected the query. ' + errs.slice(0, 3).join(' ') };
  var t = aiTable_(g.fields, parts);
  t.query = g.q; t.accounts = accts.map(function(x){ return x.name; }); t.errors = errs;
  return t;
}

/* ============================== explore engine ============================== */
var AI_DIMS = {
  account: { label: 'Account' },
  campaign: { label: 'Campaign', field: 'campaign.name', from: 'campaign', entity: 1 },
  campaign_type: { label: 'Campaign type', field: 'campaign.advertising_channel_type', from: 'campaign' },
  ad_group: { label: 'Ad group', field: 'ad_group.name', from: 'ad_group', extra: ['campaign.name'], entity: 1 },
  keyword: { label: 'Keyword', field: 'ad_group_criterion.keyword.text', from: 'keyword_view', extra: ['ad_group_criterion.keyword.match_type', 'campaign.name'], entity: 1 },
  search_term: { label: 'Search term', field: 'search_term_view.search_term', from: 'search_term_view', extra: ['campaign.name'], entity: 1 },
  date: { label: 'Day', field: 'segments.date', seg: 1 },
  week: { label: 'Week', field: 'segments.week', seg: 1 },
  month: { label: 'Month', field: 'segments.month', seg: 1 },
  day_of_week: { label: 'Day of week', field: 'segments.day_of_week', seg: 1 },
  device: { label: 'Device', field: 'segments.device', seg: 1 },
  network: { label: 'Network', field: 'segments.ad_network_type', seg: 1 }
};
var AI_METRICS = {
  impressions: { label: 'Impressions', field: 'metrics.impressions', kind: 'int' },
  clicks: { label: 'Clicks', field: 'metrics.clicks', kind: 'int' },
  cost: { label: 'Cost', field: 'metrics.cost_micros', kind: 'money' },
  conversions: { label: 'Conversions', field: 'metrics.conversions', kind: 'num' },
  conv_value: { label: 'Conv. value', field: 'metrics.conversions_value', kind: 'money' },
  ctr: { label: 'CTR', from: ['clicks', 'impressions'], mul: 100, kind: 'pct' },
  avg_cpc: { label: 'Avg. CPC', from: ['cost', 'clicks'], kind: 'money' },
  cpa: { label: 'Cost / conv.', from: ['cost', 'conversions'], kind: 'money' },
  conv_rate: { label: 'Conv. rate', from: ['conversions', 'clicks'], mul: 100, kind: 'pct' },
  cost_per_value: { label: 'Cost / conv. value', from: ['cost', 'conv_value'], kind: 'money' },
  search_is: { label: 'Search impr. share', field: 'metrics.search_impression_share', kind: 'share', only: ['customer', 'campaign', 'ad_group', 'keyword_view'] },
  lost_is_budget: { label: 'Lost IS (budget)', field: 'metrics.search_budget_lost_impression_share', kind: 'share', only: ['customer', 'campaign'] },
  lost_is_rank: { label: 'Lost IS (rank)', field: 'metrics.search_rank_lost_impression_share', kind: 'share', only: ['customer', 'campaign', 'ad_group'] }
};
var AI_FROM_ORDER = ['search_term_view', 'keyword_view', 'ad_group', 'campaign', 'customer'];
function aiExploreSpec_(o){
  o = o || {};
  var dims = (o.breakdown || []).map(String).filter(function(d){ return AI_DIMS[d]; }).filter(function(d, i, a){ return a.indexOf(d) === i; }).slice(0, 2);
  var mets = (o.metrics || []).map(String).filter(function(m){ return AI_METRICS[m]; }).filter(function(m, i, a){ return a.indexOf(m) === i; });
  if (!mets.length) mets = ['impressions', 'clicks', 'cost', 'conversions', 'cpa'];
  var f = o.filters || {};
  return { accounts: o.accounts || 'all', breakdown: dims, metrics: mets.slice(0, 12), period: o.period || 'last30', from: o.from || '', to: o.to || '',
    compare: o.compare === 'year' || o.compare_to === 'year' ? 'year' : (!!o.compare_previous || !!o.compare || o.compare_to === 'previous' ? 'previous' : false), sort: AI_METRICS[o.sort_by] ? o.sort_by : '', limit: Math.max(1, Math.min(5000, Number(o.limit) || 200)),
    filters: { min_impressions: Number(f.min_impressions) || 0, min_clicks: Number(f.min_clicks) || 0, min_cost: Number(f.min_cost) || 0, contains: aiClean_(f.contains, 80).toLowerCase() } };
}
function aiExplore_(spec){
  spec = aiExploreSpec_(spec);
  var accts = aiResolve_(spec.accounts), range = aiRangeFor_({ period: spec.period, from: spec.from, to: spec.to, compare: spec.compare === 'year' ? 'year' : '' }), a = aiAds_(), notes = [];
  var from = 'customer';
  spec.breakdown.forEach(function(d){ var r = AI_DIMS[d].from; if (r && AI_FROM_ORDER.indexOf(r) < AI_FROM_ORDER.indexOf(from)) from = r; });
  var base = {}, fields = [], keyFields = [];
  function need(m){ var M = AI_METRICS[m]; if (M.from) M.from.forEach(need); else if (!M.only || M.only.indexOf(from) > -1) base[m] = M.field; }
  spec.metrics.forEach(function(m){ var M = AI_METRICS[m]; if (M.only && M.only.indexOf(from) < 0){ notes.push(M.label + ' is not available for this breakdown.'); return; } need(m); });
  if (spec.filters.min_impressions) need('impressions');
  if (spec.filters.min_clicks) need('clicks');
  if (spec.filters.min_cost) need('cost');
  var mets = spec.metrics.filter(function(m){ var M = AI_METRICS[m]; return !(M.only && M.only.indexOf(from) < 0); });
  spec.breakdown.forEach(function(d){ var D = AI_DIMS[d]; if (D.field){ keyFields.push(D.field); (D.extra || []).forEach(function(x){ if (keyFields.indexOf(x) < 0) keyFields.push(x); }); } });
  fields = keyFields.concat(Object.keys(base).map(function(k){ return base[k]; }));
  if (!fields.length) fields = ['metrics.impressions'];
  var showAccount = spec.breakdown.indexOf('account') > -1 || (accts.length > 1 && spec.breakdown.some(function(d){ return AI_DIMS[d].entity; }));
  var orderBy = base.cost ? ' ORDER BY metrics.cost_micros DESC' : (base.clicks ? ' ORDER BY metrics.clicks DESC' : '');
  function q(f, t){
    var w = "segments.date BETWEEN '" + f + "' AND '" + t + "'";
    if (from !== 'customer') w += ' AND metrics.impressions > 0';
    if (from === 'keyword_view') w += " AND ad_group_criterion.status != 'REMOVED'";
    return 'SELECT ' + fields.join(', ') + ' FROM ' + from + ' WHERE ' + w + orderBy + ' LIMIT 10000';
  }
  function pull(f, t){
    var res = aiRun_(a.c, a.token, accts.map(function(x){ return { cid: x.id, q: q(f, t) }; })), map = {}, errs = [];
    res.forEach(function(r, i){
      if (r.error){ errs.push(accts[i].name + ': ' + r.error); return; }
      r.rows.forEach(function(row){
        var keyVals = keyFields.map(function(kf){ var v = aiVal_(kf, aiPick_(row, kf)); return v === null ? '' : String(v); });
        if (showAccount) keyVals.unshift(accts[i].name);
        var key = keyVals.join('\u0001'), o = map[key];
        if (!o){ o = map[key] = { k: keyVals, m: {}, w: 0 }; Object.keys(base).forEach(function(m){ o.m[m] = 0; }); }
        var impr = Number(aiPick_(row, 'metrics.impressions')) || 0;
        Object.keys(base).forEach(function(m){
          var v = Number(aiVal_(base[m], aiPick_(row, base[m]))) || 0;
          if (AI_METRICS[m].kind === 'share') o.m[m] += v * (impr || 1); else o.m[m] += v;
        });
        o.w += impr || 1;
      });
    });
    Object.keys(map).forEach(function(k){ var o = map[k]; Object.keys(base).forEach(function(m){ if (AI_METRICS[m].kind === 'share') o.m[m] = o.w ? o.m[m] / o.w : 0; }); });
    return { map: map, errs: errs };
  }
  var cur = pull(range.from, range.to), prev = spec.compare ? pull(range.prevFrom, range.prevTo) : null;
  if (cur.errs.length && cur.errs.length === accts.length) throw new Error('Google Ads rejected the request. ' + cur.errs[0]);
  function derive(m, o){
    var M = AI_METRICS[m];
    if (!M.from) return o[m] === undefined ? null : o[m];
    var a1 = o[M.from[0]], b1 = o[M.from[1]];
    return b1 ? (a1 / b1) * (M.mul || 1) : null;
  }
  var colKeys = [], cols = [];
  if (showAccount){ colKeys.push('account'); cols.push({ key: 'account', label: 'Account', kind: 'text' }); }
  keyFields.forEach(function(kf){
    var d = Object.keys(AI_DIMS).filter(function(x){ return AI_DIMS[x].field === kf; })[0];
    var key = d || aiKey_(kf);
    colKeys.push(key); cols.push({ key: key, label: d ? AI_DIMS[d].label : (kf === 'campaign.name' ? 'Campaign' : (kf === 'ad_group_criterion.keyword.match_type' ? 'Match type' : aiKey_(kf))), kind: 'text' });
  });
  mets.forEach(function(m){
    cols.push({ key: m, label: AI_METRICS[m].label, kind: AI_METRICS[m].kind });
    if (prev) cols.push({ key: m + '_change', label: AI_METRICS[m].label + ' change', kind: 'change' });
  });
  var rows = Object.keys(cur.map).map(function(k){
    var o = cur.map[k], p = prev && prev.map[k], r = o.k.slice();
    mets.forEach(function(m){
      var v = derive(m, o.m); r.push(v === null ? null : Math.round(v * 100) / 100);
      if (prev){ var pv = p ? derive(m, p.m) : null; r.push(pv && v !== null ? Math.round((v - pv) / Math.abs(pv) * 1000) / 10 : null); }
    });
    r._raw = o.m; return r;
  });
  var F = spec.filters, mi = function(r, m){ return r._raw[m] || 0; };
  rows = rows.filter(function(r){
    if (F.min_impressions && mi(r, 'impressions') < F.min_impressions) return false;
    if (F.min_clicks && mi(r, 'clicks') < F.min_clicks) return false;
    if (F.min_cost && mi(r, 'cost') < F.min_cost) return false;
    if (F.contains && r.slice(0, colKeys.length).join(' ').toLowerCase().indexOf(F.contains) < 0) return false;
    return true;
  });
  var sortKey = spec.sort || (spec.breakdown.length && AI_DIMS[spec.breakdown[0]].seg && ['date', 'week', 'month'].indexOf(spec.breakdown[0]) > -1 ? '' : (mets.indexOf('cost') > -1 ? 'cost' : mets[0]));
  if (sortKey){ var si = cols.map(function(c){ return c.key; }).indexOf(sortKey); rows.sort(function(x, y){ return (Number(y[si]) || 0) - (Number(x[si]) || 0); }); }
  else rows.sort(function(x, y){ return String(x[0]).localeCompare(String(y[0])); });
  function totalsOf(maps){
    var t = {}; Object.keys(base).forEach(function(m){ t[m] = 0; });
    var w = 0;
    Object.keys(maps).forEach(function(k){ var o = maps[k]; Object.keys(base).forEach(function(m){ if (AI_METRICS[m].kind === 'share') t[m] += o.m[m] * o.w; else t[m] += o.m[m]; }); w += o.w; });
    Object.keys(base).forEach(function(m){ if (AI_METRICS[m].kind === 'share') t[m] = w ? t[m] / w : 0; });
    var out = {}; mets.forEach(function(m){ var v = derive(m, t); out[m] = v === null ? null : Math.round(v * 100) / 100; });
    return out;
  }
  var totals = totalsOf(cur.map), prevTotals = prev ? totalsOf(prev.map) : null;
  var total = rows.length;
  rows = rows.slice(0, spec.limit).map(function(r){ var c = r.slice(); return c; });
  return { columns: cols, rows: rows, totals: totals, prevTotals: prevTotals, rowCount: total, truncated: total > rows.length, range: range,
    accounts: accts.map(function(x){ return x.name; }), notes: notes.concat(cur.errs.map(function(e){ return 'Skipped ' + e; })), spec: spec };
}

/** Explore page: run a breakdown */
function apiExplore(spec){
  if (!aiCanUse_()) return { denied: true };
  try { return { ok: true, result: aiExplore_(spec) }; } catch (e) { return { error: String(e.message || e) }; }
}
/** Explore page: export to a Google Sheet the viewer can open */
function apiExportSheet(spec, title){
  if (!aiCanUse_()) return { denied: true };
  try {
    spec = spec || {}; spec.limit = 5000;
    var r = aiExplore_(spec), ss = SpreadsheetApp.create(aiClean_(title, 80) || ('Vertex Google Ads export, ' + r.range.text));
    var sh = ss.getSheets()[0], data = [r.columns.map(function(c){ return c.label; })].concat(r.rows.map(function(x){ return x.map(function(v){ return v === null ? '' : v; }); }));
    sh.getRange(1, 1, data.length, data[0].length).setValues(data);
    try { sh.setFrozenRows(1); } catch (e) {}
    var file = DriveApp.getFileById(ss.getId());
    try { file.moveTo(aiFolder_()); } catch (e) {}
    var v = aiViewer_(); if (v && v !== aiOwner_()){ try { file.addEditor(v); } catch (e) {} }
    return { ok: true, url: ss.getUrl(), rows: r.rows.length };
  } catch (e) { return { error: String(e.message || e) }; }
}
function aiViewsKey_(){ return 'AI_VIEWS_' + aiHash_(aiViewer_()); }
function apiViews(){ if (!aiCanUse_()) return { denied: true }; return { ok: true, views: aiJson_(aiViewsKey_(), []) }; }
function apiSaveView(name, spec){
  if (!aiCanUse_()) return { denied: true };
  name = aiClean_(name, 60); if (!name) return { error: 'Give the view a name.' };
  var list = aiJson_(aiViewsKey_(), []).filter(function(v){ return v.name !== name; });
  list.unshift({ id: 'v' + Date.now(), name: name, spec: aiExploreSpec_(spec) });
  aiPut_(aiViewsKey_(), list.slice(0, 25));
  return { ok: true, views: list.slice(0, 25) };
}
function apiDeleteView(id){
  if (!aiCanUse_()) return { denied: true };
  var list = aiJson_(aiViewsKey_(), []).filter(function(v){ return v.id !== id; });
  aiPut_(aiViewsKey_(), list); return { ok: true, views: list };
}

/* ============================== the audit ============================== */
/* Ad copy that can fall foul of the Fair Housing Act or Google's housing ad policy */
var AI_RISKY_COPY = /\b(family[- ]friendly|perfect for (families|singles|couples|retirees|students|young professionals|seniors)|ideal for (families|singles|couples|retirees|students|young professionals|seniors)|adults? only|no (kids|children)|kid[- ]free|child[- ]free|singles|empty[- ]nesters?|bachelors?|mature (adults|residents|community)|retirement community|senior living|55\s*\+|62\s*\+|christian|catholic|jewish|muslim|near (church|churches|synagogue|mosque)|able[- ]bodied|no section 8|no vouchers|english only|exclusive community|safe neighborhood)\b/i;
var AI_SENSITIVE_TERM = /\b(senior|seniors|elderly|retire\w*|55\s*\+|62\s*\+|over 55|kids?|child\w*|famil(y|ies)|single|singles|married|couples?|pregnan\w*|christian\w*|church\w*|jewish|muslim\w*|catholic\w*|mosque|synagogue|black|hispanic|latin[oax]|asian|african|immigra\w*|disab\w*|wheelchair\w*|handicap\w*|section\s*8|vouchers?|welfare|veterans?)\b/i;
var AI_SEV = { critical: 25, high: 10, medium: 4, low: 1 };
var AI_CHECKS = [
  ['no_conversions', 'Tracking', 'critical'], ['conv_stopped', 'Tracking', 'critical'], ['no_primary_goal', 'Tracking', 'high'], ['goal_silent', 'Tracking', 'medium'],
  ['budget_limited', 'Budget', 'high'], ['spend_no_conv_campaign', 'Budget', 'high'], ['underspend', 'Budget', 'low'],
  ['wasted_terms', 'Wasted spend', 'high'], ['wasted_keywords', 'Wasted spend', 'high'],
  ['low_qs', 'Keywords', 'medium'], ['rank_lost', 'Keywords', 'medium'],
  ['disapproved', 'Ads', 'critical'], ['no_ads', 'Ads', 'high'], ['limited', 'Ads', 'medium'], ['weak_ads', 'Ads', 'medium'], ['few_headlines', 'Ads', 'low'],
  ['demo_targeting', 'Fair Housing', 'critical'], ['zip_targeting', 'Fair Housing', 'critical'], ['risky_copy', 'Fair Housing', 'high'], ['sensitive_terms', 'Fair Housing', 'medium'],
  ['broken_pages', 'Landing pages', 'critical'], ['mixed_domains', 'Landing pages', 'medium'],
  ['manual_bidding', 'Bidding', 'low'], ['opt_score', 'Bidding', 'low']
];
function aiAuditCfg_(){ var c = aiJson_('AI_AUDIT_CFG', {}); return { hour: Number(c.hour) || 0, wasteTerm: Number(c.wasteTerm) || 20, wasteKeyword: Number(c.wasteKeyword) || 50 }; }
function aiLink_(cid, area){
  var path = { campaigns: 'campaigns', keywords: 'keywords', searchterms: 'searchterms', ads: 'ads', conversions: 'conversions', demographics: 'demographics', locations: 'locations', adgroups: 'adgroups', overview: 'overview' }[area] || 'overview';
  return 'https://ads.google.com/aw/' + path + '?__e=' + aiDigits_(cid);
}
function aiMoney_(n){ n = Number(n) || 0; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: n >= 1000 ? 0 : 2, maximumFractionDigits: n >= 1000 ? 0 : 2 }); }
function aiPct_(f){ return Math.round((Number(f) || 0) * 100) + '%'; }
var AI_AUDIT_Q = {
  camp: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share, metrics.search_impression_share FROM campaign WHERE campaign.status = 'ENABLED' AND segments.date DURING LAST_30_DAYS",
  camp7: "SELECT campaign.id, campaign.name, campaign_budget.amount_micros, metrics.cost_micros FROM campaign WHERE campaign.status = 'ENABLED' AND segments.date DURING LAST_7_DAYS",
  daily: 'SELECT segments.date, metrics.clicks, metrics.conversions, metrics.cost_micros FROM customer WHERE segments.date DURING LAST_30_DAYS',
  terms: 'SELECT search_term_view.search_term, search_term_view.status, campaign.name, ad_group.name, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date DURING LAST_30_DAYS AND metrics.cost_micros > 0 ORDER BY metrics.cost_micros DESC LIMIT 500',
  kw: "SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.quality_info.quality_score, campaign.name, ad_group.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE segments.date DURING LAST_30_DAYS AND ad_group_criterion.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND metrics.impressions > 0 ORDER BY metrics.cost_micros DESC LIMIT 1000",
  ads: "SELECT ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad_strength, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.policy_topic_entries, ad_group_ad.ad.final_urls, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.responsive_search_ad.descriptions, campaign.name, ad_group.id, ad_group.name FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED'",
  adgroups: "SELECT ad_group.id, ad_group.name, campaign.name FROM ad_group WHERE ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND campaign.advertising_channel_type = 'SEARCH'",
  goals: "SELECT conversion_action.name, conversion_action.include_in_conversions_metric, conversion_action.category FROM conversion_action WHERE conversion_action.status = 'ENABLED'",
  goalHits: 'SELECT segments.conversion_action_name, metrics.all_conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS',
  demoAg: "SELECT ad_group_criterion.type, ad_group_criterion.negative, ad_group_criterion.bid_modifier, ad_group_criterion.age_range.type, ad_group_criterion.parental_status.type, campaign.name, ad_group.name FROM ad_group_criterion WHERE ad_group_criterion.type IN ('AGE_RANGE', 'GENDER', 'PARENTAL_STATUS', 'INCOME_RANGE') AND ad_group_criterion.status != 'REMOVED' AND campaign.status = 'ENABLED'",
  loc: "SELECT campaign.name, campaign_criterion.location.geo_target_constant, campaign_criterion.negative FROM campaign_criterion WHERE campaign_criterion.type = 'LOCATION' AND campaign.status = 'ENABLED'",
  cust: 'SELECT customer.optimization_score FROM customer'
};
function aiAuditRun_(){
  var a = aiAds_(), accts = aiAccounts_(true), cfg = aiAuditCfg_(), start = Date.now();
  var names = Object.keys(AI_AUDIT_Q), jobs = [];
  accts.forEach(function(x){ names.forEach(function(n){ jobs.push({ cid: x.id, q: AI_AUDIT_Q[n], n: n, acct: x }); }); });
  var res = aiRun_(a.c, a.token, jobs), D = {}, failed = [];
  res.forEach(function(r, i){ var j = jobs[i]; D[j.acct.id] = D[j.acct.id] || {}; if (r.error){ D[j.acct.id][j.n] = null; failed.push({ account: j.acct.name, query: j.n, error: r.error }); } else D[j.acct.id][j.n] = r.rows; });
  /* phase two: which location targets are ZIP codes */
  var geoJobs = [];
  accts.forEach(function(x){
    var ids = {}; (D[x.id].loc || []).forEach(function(r){ var g = aiPick_(r, 'campaign_criterion.location.geo_target_constant'); if (g) ids[g] = 1; });
    var list = Object.keys(ids).slice(0, 200);
    if (list.length) geoJobs.push({ cid: x.id, acct: x, q: "SELECT geo_target_constant.resource_name, geo_target_constant.name, geo_target_constant.target_type FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('" + list.join("', '") + "')" });
  });
  if (geoJobs.length) aiRun_(a.c, a.token, geoJobs).forEach(function(r, i){ D[geoJobs[i].acct.id].geo = r.error ? null : r.rows; });
  /* phase three: landing pages, the most used per account */
  var urlJobs = [];
  accts.forEach(function(x){
    var cnt = {}; (D[x.id].ads || []).forEach(function(r){ var u = (aiPick_(r, 'ad_group_ad.ad.final_urls') || [])[0]; if (u) cnt[u] = (cnt[u] || 0) + 1; });
    Object.keys(cnt).sort(function(p, q){ return cnt[q] - cnt[p]; }).slice(0, 8).forEach(function(u){ if (/^https?:\/\//i.test(u)) urlJobs.push({ acct: x, url: u }); });
  });
  var urlStatus = {};
  if (urlJobs.length && (Date.now() - start) / 1000 < AI_SECONDS - 60){
    var vis = aiVisitMany_(urlJobs.map(function(j){ return j.url; }), 60);
    var doubt = Object.keys(vis).filter(function(u){ return vis[u].state === 'broken'; }).slice(0, 12);
    var gp = doubt.length && (Date.now() - start) / 1000 < AI_SECONDS - 90 ? aiPsi_(doubt, 60) : {};
    Object.keys(vis).forEach(function(u){ urlStatus[u] = aiPageVerdict_(vis[u], gp[u]); urlStatus[u].code = vis[u].code; });
  }
  var findings = [], scores = {};
  accts.forEach(function(x){
    var f = aiAuditAccount_(x, D[x.id], cfg, urlStatus);
    findings = findings.concat(f);
    var s = 100; f.forEach(function(k){ s -= AI_SEV[k.severity] || 0; });
    scores[x.id] = { id: x.id, name: x.name, score: Math.max(0, Math.round(s)), counts: { critical: 0, high: 0, medium: 0, low: 0 }, atStake: 0 };
    f.forEach(function(k){ scores[x.id].counts[k.severity]++; scores[x.id].atStake += k.impact || 0; });
    scores[x.id].atStake = Math.round(scores[x.id].atStake);
  });
  var order = { critical: 0, high: 1, medium: 2, low: 3 };
  findings.sort(function(p, q){ return order[p.severity] - order[q.severity] || (q.impact || 0) - (p.impact || 0); });
  var out = { at: Date.now(), atText: Utilities.formatDate(new Date(), AI_TZ, "MMM d 'at' h:mm a") + ' Central', findings: findings, accounts: scores, failed: failed.slice(0, 40), checks: AI_CHECKS.length };
  aiP_().setProperty('AI_AUDIT_FILE', aiWriteFile_(aiGet_('AI_AUDIT_FILE', ''), 'audit-latest.json', out));
  var hist = aiStoreGet_('history', {}), day = aiToday_();
  hist[day] = {}; Object.keys(scores).forEach(function(id){ hist[day][id] = scores[id].score; });
  var days = Object.keys(hist).sort().slice(-30), h2 = {}; days.forEach(function(d){ h2[d] = hist[d]; });
  aiStorePut_('history', h2);
  return out;
}
function aiAuditAccount_(acct, d, cfg, urlStatus){
  var out = [], N = function(v){ return Number(v) || 0; }, M = function(v){ return N(v) / 1e6; };
  function add(id, title, detail, fix, area, impact, items, cols){
    var c = AI_CHECKS.filter(function(x){ return x[0] === id; })[0];
    out.push({ key: id + ':' + acct.id, check: id, category: c[1], severity: c[2], account: acct.name, accountId: acct.id, title: aiNoDash_(title), detail: aiNoDash_(detail), fix: aiNoDash_(fix),
      area: area, link: aiLink_(acct.id, area), impact: impact ? Math.round(impact * 100) / 100 : null, items: (items || []).slice(0, 25), itemColumns: cols || [], itemCount: (items || []).length });
  }
  var camp = d.camp || [], daily = d.daily || [];
  /* tracking */
  var clicks30 = 0, conv30 = 0; daily.forEach(function(r){ clicks30 += N(aiPick_(r, 'metrics.clicks')); conv30 += N(aiPick_(r, 'metrics.conversions')); });
  if (d.daily && clicks30 >= 100 && conv30 === 0) add('no_conversions', 'No conversions recorded in 30 days', clicks30.toLocaleString('en-US') + ' clicks in the last 30 days and not one conversion. Conversion tracking may be broken.', 'Open Goals > Conversions, check each goal shows Recording, and test the website tag with Tag Assistant.', 'conversions', null);
  if (d.daily && daily.length >= 10){
    var byDay = daily.map(function(r){ return { d: aiPick_(r, 'segments.date'), c: N(aiPick_(r, 'metrics.conversions')), k: N(aiPick_(r, 'metrics.clicks')) }; }).sort(function(p, q){ return p.d < q.d ? -1 : 1; });
    var last3 = byDay.slice(-3), before = byDay.slice(0, -3), avg = before.reduce(function(s, x){ return s + x.c; }, 0) / Math.max(1, before.length);
    var l3c = last3.reduce(function(s, x){ return s + x.c; }, 0), l3k = last3.reduce(function(s, x){ return s + x.k; }, 0);
    if (avg >= 1 && l3c === 0 && l3k >= 20 && !(clicks30 >= 100 && conv30 === 0)) add('conv_stopped', 'Conversions stopped in the last 3 days', 'This account averaged ' + avg.toFixed(1) + ' conversions a day, but recorded none in the last 3 days despite ' + l3k + ' clicks.', 'Check the conversion tag on the website and the goal status. Google can also report conversions a day or two late, so re-check tomorrow.', 'conversions', null);
  }
  if (d.goals){
    var prim = d.goals.filter(function(r){ return aiPick_(r, 'conversion_action.include_in_conversions_metric'); });
    if (!prim.length) add('no_primary_goal', 'No goal counts toward Conversions', 'None of the enabled conversion goals is set as a primary goal, so Conversions and smart bidding have nothing to work with.', 'In Goals > Conversions, set the lead goals (calls, forms, tours) as primary.', 'conversions', null);
    else if (d.goalHits){
      var hits = {}; d.goalHits.forEach(function(r){ var n = aiPick_(r, 'segments.conversion_action_name'); hits[n] = (hits[n] || 0) + N(aiPick_(r, 'metrics.all_conversions')); });
      var silent = prim.filter(function(r){ return !hits[aiPick_(r, 'conversion_action.name')]; }).map(function(r){ return [aiPick_(r, 'conversion_action.name'), String(aiPick_(r, 'conversion_action.category') || '')]; });
      if (silent.length && clicks30 >= 50) add('goal_silent', silent.length + ' primary ' + (silent.length === 1 ? 'goal has' : 'goals have') + ' recorded nothing in 30 days', 'These goals count toward Conversions but have not fired once in 30 days.', 'Check whether each goal is still needed. Remove or demote goals that no longer exist on the website, and fix the tag for the ones that should.', 'conversions', null, silent, ['Goal', 'Category']);
    }
  }
  /* budget */
  var cpaAll = conv30 ? camp.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0) / conv30 : 0;
  var lim = camp.filter(function(r){ return N(aiPick_(r, 'metrics.search_budget_lost_impression_share')) >= 0.2 && N(aiPick_(r, 'metrics.conversions')) >= 1; })
    .map(function(r){ var cv = N(aiPick_(r, 'metrics.conversions')), co = M(aiPick_(r, 'metrics.cost_micros')); return [aiPick_(r, 'campaign.name'), aiPct_(aiPick_(r, 'metrics.search_budget_lost_impression_share')), aiMoney_(M(aiPick_(r, 'campaign_budget.amount_micros'))) + '/day', cv ? aiMoney_(co / cv) : 'n/a']; });
  if (lim.length) add('budget_limited', lim.length + (lim.length === 1 ? ' converting campaign is' : ' converting campaigns are') + ' held back by budget', 'These campaigns convert but miss at least 20% of searches because the daily budget runs out.', 'Raise the daily budget on the best converting of these, or move budget from campaigns that spend without converting.', 'campaigns', null, lim, ['Campaign', 'Searches lost to budget', 'Budget', 'Cost / conv.']);
  var dead = camp.filter(function(r){ return M(aiPick_(r, 'metrics.cost_micros')) >= 100 && N(aiPick_(r, 'metrics.conversions')) === 0; });
  if (dead.length && conv30 > 0) add('spend_no_conv_campaign', dead.length + (dead.length === 1 ? ' campaign spent' : ' campaigns spent') + ' over $100 with no conversions', 'In the last 30 days these campaigns spent money without a single conversion, while the account as a whole did convert.', 'Review targeting, keywords and landing pages for these campaigns, or pause them and move the budget to converting campaigns.', 'campaigns', dead.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0), dead.map(function(r){ return [aiPick_(r, 'campaign.name'), aiMoney_(M(aiPick_(r, 'metrics.cost_micros'))), N(aiPick_(r, 'metrics.clicks')).toLocaleString('en-US')]; }), ['Campaign', 'Cost', 'Clicks']);
  if (d.camp7){
    var under = d.camp7.filter(function(r){ var b = M(aiPick_(r, 'campaign_budget.amount_micros')); return b >= 5 && M(aiPick_(r, 'metrics.cost_micros')) < b * 7 * 0.5; })
      .map(function(r){ var b = M(aiPick_(r, 'campaign_budget.amount_micros')); return [aiPick_(r, 'campaign.name'), aiMoney_(b) + '/day', aiMoney_(M(aiPick_(r, 'metrics.cost_micros'))), Math.round(M(aiPick_(r, 'metrics.cost_micros')) / (b * 7) * 100) + '%']; });
    if (under.length) add('underspend', under.length + (under.length === 1 ? ' campaign uses' : ' campaigns use') + ' less than half its budget', 'Over the last 7 days these campaigns spent under half of what their daily budget allows.', 'Fine if intended. Otherwise widen keywords or bids, or move the unused budget to campaigns held back by budget.', 'campaigns', null, under, ['Campaign', 'Budget', 'Cost, 7 days', 'Budget used']);
  }
  /* wasted spend */
  if (d.terms){
    var waste = d.terms.filter(function(r){ return M(aiPick_(r, 'metrics.cost_micros')) >= cfg.wasteTerm && N(aiPick_(r, 'metrics.conversions')) === 0 && aiPick_(r, 'search_term_view.status') !== 'EXCLUDED'; });
    if (waste.length) add('wasted_terms', waste.length + ' search ' + (waste.length === 1 ? 'term' : 'terms') + ' cost ' + aiMoney_(waste.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0)) + ' with no conversions', 'Each of these searches cost at least ' + aiMoney_(cfg.wasteTerm) + ' in the last 30 days and never converted.', 'Add the irrelevant ones as negative keywords (exact or phrase). Keep any that are clearly relevant and give them more time.', 'searchterms',
      waste.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0), waste.map(function(r){ return [aiPick_(r, 'search_term_view.search_term'), aiPick_(r, 'campaign.name'), aiMoney_(M(aiPick_(r, 'metrics.cost_micros'))), N(aiPick_(r, 'metrics.clicks'))]; }), ['Search term', 'Campaign', 'Cost', 'Clicks']);
    var sens = d.terms.filter(function(r){ return AI_SENSITIVE_TERM.test(String(aiPick_(r, 'search_term_view.search_term') || '')) && aiPick_(r, 'search_term_view.status') !== 'EXCLUDED'; });
    if (sens.length) add('sensitive_terms', sens.length + ' search ' + (sens.length === 1 ? 'term mentions' : 'terms mention') + ' a protected group', 'Ads showed for searches that mention a protected characteristic (for example age, family status, religion or disability). Showing for these is not a violation by itself, but Vertex should not appear to target them.', 'Review each one. Add as negative keywords where the search is clearly about the protected group, and never write ad copy that answers it.', 'searchterms',
      null, sens.map(function(r){ return [aiPick_(r, 'search_term_view.search_term'), aiPick_(r, 'campaign.name'), aiMoney_(M(aiPick_(r, 'metrics.cost_micros')))]; }), ['Search term', 'Campaign', 'Cost']);
  }
  if (d.kw){
    var wk = d.kw.filter(function(r){ return M(aiPick_(r, 'metrics.cost_micros')) >= cfg.wasteKeyword && N(aiPick_(r, 'metrics.conversions')) === 0; });
    if (wk.length) add('wasted_keywords', wk.length + (wk.length === 1 ? ' keyword' : ' keywords') + ' cost ' + aiMoney_(wk.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0)) + ' with no conversions', 'Each of these keywords cost at least ' + aiMoney_(cfg.wasteKeyword) + ' in the last 30 days without a conversion.', 'Lower bids, tighten match types, or pause the weakest. Check their search terms first.', 'keywords',
      wk.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0), wk.map(function(r){ return [aiPick_(r, 'ad_group_criterion.keyword.text'), String(aiPick_(r, 'ad_group_criterion.keyword.match_type') || '').toLowerCase(), aiPick_(r, 'campaign.name'), aiMoney_(M(aiPick_(r, 'metrics.cost_micros')))]; }), ['Keyword', 'Match', 'Campaign', 'Cost']);
    var lqs = d.kw.filter(function(r){ var q = N(aiPick_(r, 'ad_group_criterion.quality_info.quality_score')); return q > 0 && q <= 4 && N(aiPick_(r, 'metrics.impressions')) >= 100; });
    if (lqs.length) add('low_qs', lqs.length + (lqs.length === 1 ? ' keyword has' : ' keywords have') + ' a Quality Score of 4 or lower', 'Low Quality Score means higher costs per click and fewer impressions. Spend on these: ' + aiMoney_(lqs.reduce(function(s, r){ return s + M(aiPick_(r, 'metrics.cost_micros')); }, 0)) + ' in 30 days.', 'Make the ad headlines match the keyword more closely and check the landing page answers the search.', 'keywords',
      null, lqs.map(function(r){ return [aiPick_(r, 'ad_group_criterion.keyword.text'), N(aiPick_(r, 'ad_group_criterion.quality_info.quality_score')), aiPick_(r, 'campaign.name'), aiMoney_(M(aiPick_(r, 'metrics.cost_micros')))]; }), ['Keyword', 'Quality Score', 'Campaign', 'Cost']);
  }
  var rank = camp.filter(function(r){ return N(aiPick_(r, 'metrics.search_rank_lost_impression_share')) >= 0.5 && N(aiPick_(r, 'metrics.impressions')) >= 500; })
    .map(function(r){ return [aiPick_(r, 'campaign.name'), aiPct_(aiPick_(r, 'metrics.search_rank_lost_impression_share')), aiPct_(aiPick_(r, 'metrics.search_impression_share'))]; });
  if (rank.length) add('rank_lost', rank.length + (rank.length === 1 ? ' campaign loses' : ' campaigns lose') + ' half its searches to ad rank', 'These campaigns miss at least 50% of eligible searches because their ads rank too low (bid or quality), not because of budget.', 'Improve ad relevance and Quality Score first, then test higher bids or a bidding strategy target.', 'campaigns', null, rank, ['Campaign', 'Lost to rank', 'Impression share']);
  /* ads */
  if (d.ads){
    var ads = d.ads, rsa = ads.filter(function(r){ return aiPick_(r, 'ad_group_ad.ad.type') === 'RESPONSIVE_SEARCH_AD'; });
    function headlines(r){ return (aiPick_(r, 'ad_group_ad.ad.responsive_search_ad.headlines') || []).map(function(h){ return h.text; }); }
    var dis = ads.filter(function(r){ return aiPick_(r, 'ad_group_ad.policy_summary.approval_status') === 'DISAPPROVED'; });
    if (dis.length) add('disapproved', dis.length + (dis.length === 1 ? ' ad is' : ' ads are') + ' disapproved', 'Disapproved ads do not run at all.', 'Open each ad, read the policy reason, fix the text or landing page and resubmit. Housing policy reasons need the Fair Housing checklist.', 'ads', null,
      dis.map(function(r){ return [headlines(r)[0] || 'Ad ' + aiPick_(r, 'ad_group_ad.ad.id'), aiPick_(r, 'ad_group.name'), aiTopics_(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries')) || 'See Google Ads']; }), ['Ad', 'Ad group', 'Policy']);
    var lmt = ads.filter(function(r){ return aiPick_(r, 'ad_group_ad.policy_summary.approval_status') === 'APPROVED_LIMITED'; });
    if (lmt.length) add('limited', lmt.length + (lmt.length === 1 ? ' ad runs' : ' ads run') + ' with limits', 'These ads are approved but limited, so they show less often or not everywhere.', 'Check the policy note on each and remove the restricted wording or claim.', 'ads', null,
      lmt.map(function(r){ return [headlines(r)[0] || 'Ad ' + aiPick_(r, 'ad_group_ad.ad.id'), aiPick_(r, 'ad_group.name'), aiTopics_(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries')) || 'See Google Ads']; }), ['Ad', 'Ad group', 'Policy']);
    var weak = rsa.filter(function(r){ var s = aiPick_(r, 'ad_group_ad.ad_strength'); return s === 'POOR' || s === 'AVERAGE'; });
    if (weak.length) add('weak_ads', weak.length + ' search ' + (weak.length === 1 ? 'ad has' : 'ads have') + ' Poor or Average ad strength', 'Weaker ad strength usually means fewer impressions and a lower click rate.', 'Add more unique headlines (aim for 10 to 15), include the property name and key amenities, and avoid pinning every headline.', 'ads', null,
      weak.map(function(r){ return [headlines(r)[0] || '', aiPick_(r, 'ad_group.name'), String(aiPick_(r, 'ad_group_ad.ad_strength') || '').toLowerCase()]; }), ['First headline', 'Ad group', 'Strength']);
    var few = rsa.filter(function(r){ return headlines(r).length < 8; });
    if (few.length) add('few_headlines', few.length + ' search ' + (few.length === 1 ? 'ad has' : 'ads have') + ' fewer than 8 headlines', 'Google can test more combinations when an ad has more headlines.', 'Add headlines until each ad has at least 8, ideally 12 or more.', 'ads', null,
      few.map(function(r){ return [headlines(r)[0] || '', aiPick_(r, 'ad_group.name'), headlines(r).length]; }), ['First headline', 'Ad group', 'Headlines']);
    var risky = [];
    rsa.forEach(function(r){
      headlines(r).concat((aiPick_(r, 'ad_group_ad.ad.responsive_search_ad.descriptions') || []).map(function(x){ return x.text; })).forEach(function(t){ var m = AI_RISKY_COPY.exec(String(t || '')); if (m) risky.push([t, m[0], aiPick_(r, 'ad_group.name')]); });
    });
    if (risky.length) add('risky_copy', risky.length + ' ad ' + (risky.length === 1 ? 'line uses' : 'lines use') + ' wording that can raise Fair Housing concerns', 'Phrases that describe who a home suits (for example family friendly, perfect for singles, adults only) can read as a preference for or against a protected group.', 'Rewrite these lines to describe the home and amenities instead of the people, for example "Spacious 3 bedroom homes" instead of "Family friendly apartments".', 'ads', null, risky, ['Ad line', 'Wording', 'Ad group']);
    /* landing pages */
    var urls = {}, domains = {};
    ads.forEach(function(r){ var u = (aiPick_(r, 'ad_group_ad.ad.final_urls') || [])[0]; if (!u) return; urls[u] = (urls[u] || 0) + 1; var h = String(u).replace(/^https?:\/\//i, '').split(/[\/?#]/)[0].replace(/^www\./, '').toLowerCase(); domains[h] = (domains[h] || 0) + 1; });
    var broken = Object.keys(urls).filter(function(u){ return urlStatus[u] && urlStatus[u].state === 'broken'; });
    if (broken.length) add('broken_pages', broken.length + ' landing ' + (broken.length === 1 ? 'page does' : 'pages do') + ' not load', 'Ads send people to these pages, but the page returned a real error (not found or a server error). Pages where the website firewall only blocked our automated check are not counted.', 'Fix or redirect the page on the website, or update the ad final URL.', 'ads', null, broken.map(function(u){ return [u, urlStatus[u].text, urls[u]]; }), ['Page', 'What we saw', 'Ads using it']);
    var dk = Object.keys(domains).sort(function(p, q){ return domains[q] - domains[p]; });
    if (dk.length > 1) add('mixed_domains', 'Ads point to ' + dk.length + ' different websites', 'Most ads go to ' + dk[0] + ', but some go elsewhere. That can be correct, or it can be an ad sending people to the wrong property.', 'Check the ads using the other websites and confirm each belongs to this property.', 'ads', null, dk.slice(1).map(function(h){ return [h, domains[h]]; }), ['Other website', 'Ads']);
  }
  if (d.adgroups && d.ads){
    var withAds = {}; d.ads.forEach(function(r){ withAds[aiPick_(r, 'ad_group.id')] = 1; });
    var empty = d.adgroups.filter(function(r){ return !withAds[aiPick_(r, 'ad_group.id')]; });
    if (empty.length) add('no_ads', empty.length + ' search ad ' + (empty.length === 1 ? 'group has' : 'groups have') + ' no running ads', 'These ad groups are on but have no enabled ads, so their keywords cannot show.', 'Add a responsive search ad to each, or pause the ad group.', 'adgroups', null, empty.map(function(r){ return [aiPick_(r, 'ad_group.name'), aiPick_(r, 'campaign.name')]; }), ['Ad group', 'Campaign']);
  }
  /* Fair Housing targeting */
  if (d.demoAg){
    var demo = d.demoAg.filter(function(r){
      var t = aiPick_(r, 'ad_group_criterion.type'), neg = aiPick_(r, 'ad_group_criterion.negative'), bm = aiPick_(r, 'ad_group_criterion.bid_modifier');
      var undetermined = /UNDETERMINED/.test(String(aiPick_(r, 'ad_group_criterion.age_range.type') || '') + String(aiPick_(r, 'ad_group_criterion.parental_status.type') || ''));
      return !undetermined && (neg === true || (bm !== undefined && bm !== null && Number(bm) !== 1 && Number(bm) !== 0));
    });
    if (demo.length) add('demo_targeting', 'Demographic targeting found in ' + demo.length + (demo.length === 1 ? ' place' : ' places'), 'Housing ads may not exclude or adjust bids by age, gender, parental status or income. Google can stop these ads, and it conflicts with Fair Housing.', 'In each ad group, open Audiences > Demographics, remove every exclusion and reset every bid adjustment to 0%. Leave Unknown as it is.', 'demographics', null,
      demo.map(function(r){ return [String(aiPick_(r, 'ad_group_criterion.type') || '').toLowerCase().replace(/_/g, ' '), aiPick_(r, 'ad_group_criterion.negative') ? 'Excluded' : 'Bid adjusted', aiPick_(r, 'ad_group.name'), aiPick_(r, 'campaign.name')]; }), ['Type', 'Setting', 'Ad group', 'Campaign']);
  }
  if (d.geo){
    var zips = {}; d.geo.forEach(function(r){ if (/postal/i.test(String(aiPick_(r, 'geo_target_constant.target_type') || ''))) zips[aiPick_(r, 'geo_target_constant.resource_name')] = aiPick_(r, 'geo_target_constant.name'); });
    var zl = (d.loc || []).filter(function(r){ return zips[aiPick_(r, 'campaign_criterion.location.geo_target_constant')]; });
    if (zl.length) add('zip_targeting', 'ZIP code targeting found in ' + zl.length + (zl.length === 1 ? ' place' : ' places'), 'Housing ads in the US may not target or exclude by ZIP code.', 'Replace ZIP code locations with a city, county or a radius around the property.', 'locations', null,
      zl.map(function(r){ return [zips[aiPick_(r, 'campaign_criterion.location.geo_target_constant')], aiPick_(r, 'campaign_criterion.negative') ? 'Excluded' : 'Targeted', aiPick_(r, 'campaign.name')]; }), ['ZIP code', 'Setting', 'Campaign']);
  }
  /* bidding */
  var man = camp.filter(function(r){ return /MANUAL_CPC|ENHANCED_CPC/.test(String(aiPick_(r, 'campaign.bidding_strategy_type') || '')) && N(aiPick_(r, 'metrics.conversions')) >= 15; });
  if (man.length) add('manual_bidding', man.length + ' converting ' + (man.length === 1 ? 'campaign uses' : 'campaigns use') + ' manual bidding', 'These campaigns have enough conversions (15 or more in 30 days) for automated bidding to work well.', 'Test Maximize conversions, or Target CPA set near the current cost per conversion, as a campaign experiment.', 'campaigns', null,
    man.map(function(r){ var cv = N(aiPick_(r, 'metrics.conversions')); return [aiPick_(r, 'campaign.name'), cv.toFixed(0), aiMoney_(M(aiPick_(r, 'metrics.cost_micros')) / cv)]; }), ['Campaign', 'Conversions', 'Cost / conv.']);
  if (d.cust && d.cust[0]){
    var os = aiPick_(d.cust[0], 'customer.optimization_score');
    if (os !== undefined && os !== null && Number(os) < 0.7) add('opt_score', 'Google optimization score is ' + aiPct_(os), 'Google rates the account below 70%. Not every Google recommendation is right for Vertex, but the list often catches missing basics.', 'Open Recommendations in Google Ads and apply the ones that fit. Dismiss any that add demographic or audience targeting.', 'overview', null);
  }
  return out;
}
function aiAuditLatest_(){ return aiReadFile_(aiGet_('AI_AUDIT_FILE', '')); }
/** Audit page */
function apiAudit(){
  if (!aiCanUse_()) return { denied: true };
  var a = aiAuditLatest_();
  return { ok: true, audit: aiBinCopy_(a, 'findings', 'audit'), dismissed: aiStoreGet_('dismissed', {}), history: aiStoreGet_('history', {}), cfg: aiAuditCfg_() };
}
function apiAuditRun(){
  if (!aiCanUse_()) return { denied: true };
  try { var a = aiAuditRun_(); return { ok: true, audit: aiBinCopy_(a, 'findings', 'audit'), dismissed: aiStoreGet_('dismissed', {}), history: aiStoreGet_('history', {}) }; } catch (e) { return { error: String(e.message || e) }; }
}
function apiDismiss(key, days){
  if (!aiCanUse_()) return { denied: true };
  var m = aiStoreGet_('dismissed', {}), now = Date.now();
  Object.keys(m).forEach(function(k){ if (m[k].until < now) delete m[k]; });
  if (Number(days) > 0) m[String(key).slice(0, 80)] = { until: now + Number(days) * 86400000, by: aiViewer_() };
  else delete m[String(key).slice(0, 80)];
  aiStorePut_('dismissed', m);
  return { ok: true, dismissed: m };
}
/** Runs on the daily timer */
function aiDailyAudit(){ return aiAuditRun_(); }
/** Runs on the daily timer, half an hour after the audit */
function aiDailyAlerts(){ return aiAlertsRun_(30); }

/* ============================== Websites: visits, Google PageSpeed, Google Analytics 4 ============================== */
/* Many property websites sit behind a firewall that turns away servers (403, 429, challenge pages) while people get in
   fine. A turned away visit is "blocked", never "not loading". Only 404, 410, server errors and dead addresses count as
   broken, and Google's own PageSpeed test is the tie breaker. */
var AI_UA_DESK = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
var AI_UA_MOB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1';
var AI_WALL = /cf-browser-verification|challenge-platform|cf-chl-|Just a moment\.\.\.|Attention Required! \| Cloudflare|_Incapsula_Resource|Incapsula incident|Pardon Our Interruption|px-captcha|perimeterx|Sucuri WebSite Firewall|<title>\s*Access Denied|You don't have permission to access|errors\.edgesuite\.net|captcha-delivery|DataDome|Request blocked|Web Page Blocked|Bot protection/i;
function aiVisitReq_(url, mobile){ return { url: url, method: 'get', muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': mobile ? AI_UA_MOB : AI_UA_DESK, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' } }; }
/* ok, blocked (a firewall turned our server away, people may get in fine), broken, or unknown */
function aiPageState_(code, html, err){
  if (!code) return /dns|address unavailable|unknown host|could not resolve|name not resolved|ENOTFOUND|NXDOMAIN/i.test(err || '') ? 'broken' : 'unknown';
  var wall = AI_WALL.test(String(html || '').slice(0, 30000));
  if (code >= 200 && code < 400) return wall ? 'blocked' : 'ok';
  if (code === 401 || code === 403 || code === 405 || code === 406 || code === 429 || code === 451 || code === 999) return 'blocked';
  if (wall) return 'blocked';
  if (code === 404 || code === 410 || code >= 500) return 'broken';
  return 'unknown';
}
var AI_STATE_TEXT = { ok: 'Loads', blocked: 'Website firewall blocked our check', broken: 'Not loading', unknown: 'Could not check' };
function aiVisitOut_(url, r, err, ms){
  var code = 0, html = '';
  if (r){ try { code = r.getResponseCode(); html = String(r.getContentText() || ''); } catch (e) { err = String(e.message || e); } }
  return { url: url, code: code, state: aiPageState_(code, html, err), ms: ms || null, kb: Math.round(html.length / 1024), viewport: /<meta[^>]+name=["']viewport["']/i.test(html), https: /^https:/i.test(url),
    title: aiClean_(((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '').replace(/\s+/g, ' '), 140), error: String(err || '').slice(0, 160), html: html };
}
/* many pages at once; one bad address no longer fails the whole batch, and a blocked visit is tried again as a phone */
function aiVisitMany_(urls, budgetSec){
  var out = {}, start = Date.now(), list = [];
  urls.forEach(function(u){ if (u && list.indexOf(u) < 0) list.push(u); });
  for (var i = 0; i < list.length; i += 20){
    if (budgetSec && (Date.now() - start) / 1000 > budgetSec) break;
    var chunk = list.slice(i, i + 20), resps = null;
    try { resps = UrlFetchApp.fetchAll(chunk.map(function(u){ return aiVisitReq_(u); })); } catch (e) { resps = null; }
    chunk.forEach(function(u, k){
      var r = resps ? resps[k] : null, err = '';
      if (!resps){ try { r = UrlFetchApp.fetch(u, aiVisitReq_(u)); } catch (e) { err = String(e.message || e); } }
      out[u] = aiVisitOut_(u, r, err, null);
    });
    var again = chunk.filter(function(u){ return out[u].state === 'blocked' || out[u].state === 'unknown'; });
    if (again.length){ var r2 = null; try { r2 = UrlFetchApp.fetchAll(again.map(function(u){ return aiVisitReq_(u, true); })); } catch (e) {} if (r2) again.forEach(function(u, k){ var o = aiVisitOut_(u, r2[k], '', null); if (o.state === 'ok' || o.state === 'broken') out[u] = o; }); }
  }
  Object.keys(out).forEach(function(u){ delete out[u].html; });
  return out;
}

/* ---------------- Google PageSpeed: Google's own test of the page ---------------- */
function aiPsiUrl_(u){ var key = aiGet_('AI_PSI_KEY', ''); return 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed?strategy=mobile&category=performance&url=' + encodeURIComponent(u) + (key ? '&key=' + encodeURIComponent(key) : ''); }
function aiPsiParse_(r, err){
  if (!r) return { state: 'error', note: err ? 'Google PageSpeed took too long.' : 'Google PageSpeed did not answer.' };
  var code = r.getResponseCode(), j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  var msg = (j.error && j.error.message) || '';
  if (code === 429 || /quota|rate limit/i.test(msg)) return { state: 'error', quota: true, note: 'Google PageSpeed daily limit reached. Add a free PageSpeed key in Settings.' };
  function failed(m){ var sc = /Status code:\s*(\d{3})/i.exec(m || ''), c = sc ? Number(sc[1]) : 0; return { state: c === 401 || c === 403 || c === 429 ? 'blocked' : 'broken', status: c, note: aiClean_(String(m || '').replace(/\s+/g, ' '), 220) }; }
  if (code !== 200){ if (/FAILED_DOCUMENT_REQUEST|ERRORED_DOCUMENT_REQUEST|DNS_FAILURE|Status code|unable to reliably load/i.test(msg)) return failed(msg); return { state: 'error', note: aiClean_(msg || 'Error ' + code, 200) }; }
  var lr = j.lighthouseResult || {}, rt = lr.runtimeError;
  if (rt && rt.code && rt.code !== 'NO_ERROR') return failed(rt.message || rt.code);
  var perf = lr.categories && lr.categories.performance ? lr.categories.performance.score : null, au = lr.audits || {};
  var lcp = au['largest-contentful-paint'] && au['largest-contentful-paint'].numericValue;
  var fe = (j.loadingExperience && j.loadingExperience.metrics) || {}, ofe = (j.originLoadingExperience && j.originLoadingExperience.metrics) || {};
  var fl = fe.LARGEST_CONTENTFUL_PAINT_MS || ofe.LARGEST_CONTENTFUL_PAINT_MS || null;
  return { state: 'ok', score: perf === null || perf === undefined ? null : Math.round(perf * 100), lcp: lcp ? aiR2_(lcp / 1000) : null,
    fieldLcp: fl && fl.percentile ? aiR2_(fl.percentile / 1000) : null, fieldCat: fl ? String(fl.category || '') : '', fieldScope: fe.LARGEST_CONTENTFUL_PAINT_MS ? 'page' : (ofe.LARGEST_CONTENTFUL_PAINT_MS ? 'site' : '') };
}
/* results are kept for the day, since Google's test takes 10 to 40 seconds a page */
function aiPsi_(urls, budgetSec){
  var day = aiToday_(), store = aiStoreGet_('psi', {}), out = {}, need = [], start = Date.now();
  if (store.day !== day) store = { day: day, r: {} };
  urls.forEach(function(u){ if (!u) return; if (store.r[u]) out[u] = store.r[u]; else if (need.indexOf(u) < 0) need.push(u); });
  var quota = false;
  for (var i = 0; i < need.length && !quota; i += 8){
    if ((Date.now() - start) / 1000 > Math.max(5, (budgetSec || 100) - 45)) break;
    var chunk = need.slice(i, i + 8), resps = null, err = '';
    try { resps = UrlFetchApp.fetchAll(chunk.map(function(u){ return { url: aiPsiUrl_(u), method: 'get', muteHttpExceptions: true }; })); } catch (e) { resps = null; err = String(e.message || e); }
    chunk.forEach(function(u, k){ var o = aiPsiParse_(resps ? resps[k] : null, err); out[u] = o; if (o.quota) quota = true; if (o.state !== 'error') store.r[u] = o; });
  }
  try { aiStorePut_('psi', store); } catch (e) {}
  return out;
}
/* one line a person can read */
function aiPsiText_(p){
  if (!p) return 'Not tested';
  if (p.state === 'broken') return 'Google could not open it' + (p.status ? ' (error ' + p.status + ')' : '');
  if (p.state === 'blocked') return 'Firewall blocked Google\'s test too';
  if (p.state === 'error') return p.note || 'Not tested';
  var bits = []; if (p.score !== null) bits.push('Speed ' + p.score + '/100'); if (p.fieldCat) bits.push('real visitors: ' + ({ FAST: 'fast', AVERAGE: 'average', SLOW: 'slow' }[p.fieldCat] || p.fieldCat.toLowerCase())); else if (p.lcp) bits.push('loads in ' + p.lcp + 's');
  return 'Loads for Google' + (bits.length ? ', ' + bits.join(', ') : '');
}
/** the page check behind every tool: our visit plus Google's test, in one verdict */
function aiPageVerdict_(visit, psi){
  var v = visit ? visit.state : 'unknown', g = psi ? psi.state : '';
  if (g === 'ok') return { state: 'ok', text: aiPsiText_(psi) };
  if (g === 'broken' && v !== 'ok') return { state: 'broken', text: aiPsiText_(psi) + (visit && visit.code ? ', our visit got ' + visit.code : '') };
  if (v === 'broken' && g !== 'ok') return { state: 'broken', text: visit.code ? 'Error ' + visit.code + ' on our visit' + (g === 'broken' ? ' and Google\'s test' : '') : 'The web address does not exist' };
  if (v === 'ok') return { state: 'ok', text: 'Loads' };
  if (v === 'blocked') return { state: 'blocked', text: 'Website firewall blocked our check' + (g === 'blocked' ? ' and Google\'s' : '') + ', people can usually still get in' };
  return { state: 'unknown', text: 'Could not check' };
}

/* ---------------- Google Analytics 4 ---------------- */
/* Uses the Google Analytics Data API service in Apps Script (Services, plus sign, Google Analytics Data API). The
   Admin API service is optional and only used to find the properties automatically. */
function aiGa4Ok_(){ try { return typeof AnalyticsData !== 'undefined' && !!AnalyticsData.Properties; } catch (e) { return false; } }
function aiGa4AdminOk_(){ try { return typeof AnalyticsAdmin !== 'undefined' && !!AnalyticsAdmin.AccountSummaries; } catch (e) { return false; } }
function aiGa4Map_(){ return aiJson_('AI_GA4', {}); }
function aiGa4Id_(v){ var d = String(v || '').replace(/^properties\//, '').replace(/\D/g, ''); return d.length >= 6 && d.length <= 14 ? d : ''; }
function aiGa4Report_(prop, body){ return AnalyticsData.Properties.runReport(body, 'properties/' + prop); }
function aiGa4Val_(row, i){ return Number(((row.metricValues || [])[i] || {}).value) || 0; }
function aiGa4Dim_(row, i){ return String(((row.dimensionValues || [])[i] || {}).value || ''); }
/* sessions, engaged sessions and key events by source, this period and the one before, plus the top pages from ads */
function aiGa4Summary_(prop, W, P){
  var mets = ['sessions', 'engagedSessions', 'keyEvents'], rep;
  function run(m){ return aiGa4Report_(prop, { dateRanges: [{ startDate: W.from, endDate: W.to, name: 'cur' }, { startDate: P.from, endDate: P.to, name: 'prev' }], dimensions: [{ name: 'sessionSourceMedium' }], metrics: m.map(function(x){ return { name: x }; }), limit: 500 }); }
  try { rep = run(mets); } catch (e) { if (/keyEvents/i.test(String(e.message || e))){ mets = ['sessions', 'engagedSessions', 'conversions']; rep = run(mets); } else throw e; }
  var o = { cur: { all: 0, allEng: 0, paid: 0, paidEng: 0, paidKey: 0, org: 0, orgEng: 0, allKey: 0 }, prev: { all: 0, allEng: 0, paid: 0, paidEng: 0, paidKey: 0, org: 0, orgEng: 0, allKey: 0 } };
  (rep.rows || []).forEach(function(row){
    var sm = aiGa4Dim_(row, 0).toLowerCase(), dr = aiGa4Dim_(row, 1) === 'prev' ? 'prev' : 'cur', t = o[dr], s = aiGa4Val_(row, 0), e = aiGa4Val_(row, 1), k = aiGa4Val_(row, 2);
    t.all += s; t.allEng += e; t.allKey += k;
    if (/^google \/ cpc$/.test(sm)){ t.paid += s; t.paidEng += e; t.paidKey += k; }
    if (/^google \/ organic$/.test(sm)){ t.org += s; t.orgEng += e; }
  });
  var pages = [];
  try {
    var lp = aiGa4Report_(prop, { dateRanges: [{ startDate: W.from, endDate: W.to }], dimensions: [{ name: 'landingPage' }], metrics: [{ name: 'sessions' }, { name: 'engagedSessions' }, { name: mets[2] }], dimensionFilter: { filter: { fieldName: 'sessionSourceMedium', stringFilter: { matchType: 'EXACT', value: 'google / cpc' } } }, orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 10 });
    pages = (lp.rows || []).map(function(row){ var s = aiGa4Val_(row, 0); return { page: aiGa4Dim_(row, 0), sessions: s, engagement: s ? aiR2_(aiGa4Val_(row, 1) / s * 100) : 0, keyEvents: aiR2_(aiGa4Val_(row, 2)) }; });
  } catch (e) {}
  return { cur: o.cur, prev: o.prev, pages: pages };
}
/* GA4 for every linked account, kept for the day */
function aiGa4All_(accts, W, P, force, budgetSec){
  var map = aiGa4Map_(), out = {}, start = Date.now();
  if (!aiGa4Ok_() || !Object.keys(map).length) return { on: false, linked: Object.keys(map).length, ready: aiGa4Ok_(), data: out };
  var store = aiStoreGet_('ga4', {}), key = aiToday_() + '|' + W.from + '|' + W.to;
  if (store.key !== key || force) store = { key: key, r: {} };
  accts.forEach(function(a){
    var m = map[a.id]; if (!m || !m.property) return;
    if (store.r[a.id]){ out[a.id] = store.r[a.id]; return; }
    if ((Date.now() - start) / 1000 > (budgetSec || 80)){ out[a.id] = { error: 'Skipped to stay within the time limit. Press Refresh later.' }; return; }
    try { out[a.id] = aiGa4Summary_(m.property, W, P); out[a.id].property = m.property; out[a.id].name = m.name || ''; store.r[a.id] = out[a.id]; }
    catch (e) { out[a.id] = { error: aiClean_(String(e.message || e), 200) }; }
  });
  try { aiStorePut_('ga4', store); } catch (e) {}
  return { on: true, linked: Object.keys(map).length, ready: true, data: out };
}
/** Settings: what is connected */
function apiGa4State(){
  if (!aiIsAdmin_()) return { denied: true };
  var map = aiGa4Map_(), acc = aiAccounts_(false);
  return { ok: true, dataApi: aiGa4Ok_(), adminApi: aiGa4AdminOk_(), psiKey: aiMask_(aiGet_('AI_PSI_KEY', '')), hasPsiKey: !!aiGet_('AI_PSI_KEY', ''),
    accounts: acc.map(function(a){ var m = map[a.id] || {}; return { id: a.id, name: a.name, property: m.property || '', propertyName: m.name || '' }; }) };
}
function aiNameWords_(s){ return String(s || '').toLowerCase().replace(/\b(the|apartments?|apts|residences|homes|lofts|ga4|website|site|property|www|com|llc)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(function(w){ return w.length > 1; }); }
/** Finds the GA4 properties this Google account can see and suggests one for each Google Ads account */
function apiGa4Find(){
  if (!aiIsAdmin_()) return { denied: true };
  if (!aiGa4AdminOk_()) return { error: 'Add the Google Analytics Admin API service in Apps Script to find properties automatically, or type each property ID.' };
  try {
    var props = [], token;
    do { var r = AnalyticsAdmin.AccountSummaries.list({ pageSize: 200, pageToken: token }); (r.accountSummaries || []).forEach(function(a){ (a.propertySummaries || []).forEach(function(p){ props.push({ id: aiGa4Id_(p.property), name: p.displayName || '', account: a.displayName || '' }); }); }); token = r.nextPageToken; } while (token);
    var suggest = {};
    aiAccounts_(false).forEach(function(a){
      var aw = aiNameWords_(a.name), best = null, bs = 0;
      props.forEach(function(p){ var pw = aiNameWords_(p.name); var hit = aw.filter(function(w){ return pw.indexOf(w) > -1; }).length; var s = aw.length ? hit / aw.length : 0; if (s > bs){ bs = s; best = p; } });
      if (best && bs >= 0.5) suggest[a.id] = { property: best.id, name: best.name, score: aiR2_(bs) };
    });
    return { ok: true, properties: props, suggest: suggest };
  } catch (e) { return { error: aiClean_(String(e.message || e), 300) }; }
}
/** Saves the GA4 property for each account, and the optional PageSpeed key */
function apiGa4Save(o){
  if (!aiIsAdmin_()) return { denied: true };
  o = o || {};
  if (o.map){ var m = {}; Object.keys(o.map).forEach(function(id){ var v = o.map[id] || {}, p = aiGa4Id_(v.property || v); if (aiIdOk_(id) && p) m[id] = { property: p, name: aiClean_(v.name, 80) }; }); aiPut_('AI_GA4', m); aiStorePut_('ga4', {}); }
  if (o.psiKey !== undefined){ var k = aiClean_(o.psiKey, 120); if (k === '-') aiP_().deleteProperty('AI_PSI_KEY'); else if (k) aiP_().setProperty('AI_PSI_KEY', k); }
  return apiGa4State();
}
/** Tries one small report so the person knows the link works */
function apiGa4Test(prop){
  if (!aiIsAdmin_()) return { denied: true };
  if (!aiGa4Ok_()) return { error: 'Add the Google Analytics Data API service in Apps Script first.' };
  var p = aiGa4Id_(prop); if (!p) return { error: 'Type the numeric GA4 property ID, for example 312345678.' };
  try { var r = aiGa4Report_(p, { dateRanges: [{ startDate: '7daysAgo', endDate: 'yesterday' }], metrics: [{ name: 'sessions' }] }); return { ok: true, sessions: Number((((r.rows || [])[0] || {}).metricValues || [{}])[0].value) || 0 }; }
  catch (e) { return { error: aiClean_(String(e.message || e), 300) }; }
}

/* ============================== Alerts ============================== */
/* The important things Google Ads would notify about, plus Vertex's own checks: budget hogs, negatives that block
   converting searches, tracking that counts page views, broken pages and big changes. Built once a day on first open. */
var AI_ALERT_SEV = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
/* saved checks from an older version are rebuilt, not shown */
var AI_ALERTS_V = 2;
var AI_ALERT_ISSUE = { all_paused: 'Every campaign is paused', no_spend: 'No spend yesterday', spend_spike: 'Spend jumped yesterday', spend_drop: 'Spend dropped yesterday', conv_stopped: 'Conversions stopped', conv_drop: 'Conversions fell this week', cpa_jump: 'Cost per conversion rose', soft_conversions: 'Conversions are mostly page views', goal_silent: 'Goals that record nothing',
  hog_keywords: 'Keywords eating the budget', hog_terms: 'Search terms with spend and no conversions', hog_term_costly: 'Expensive converting searches', neg_conflict: 'Negatives blocking your own keywords', neg_blocks_leads: 'Negatives blocking converting searches', budget_limited: 'Converting campaigns held back by budget', rank_lost: 'Searches lost to ad rank',
  campaign_status: 'Campaigns limited or not running', disapproved: 'Disapproved ads', limited_ads: 'Ads running with limits', page_down: 'Landing pages not loading', page_slow: 'Slow landing pages on phones', page_no_conv: 'Busy pages with no conversions', page_policy: 'Google flags the landing page',
  tracking_gap: 'Ad clicks missing in Google Analytics', ga_paid_drop: 'Visits from ads fell in Google Analytics', ga_no_key_events: 'No key events from ads in Google Analytics', ga_low_engagement: 'Visitors from ads leave quickly', ga_error: 'Google Analytics could not be read',
  big_changes: 'Big changes this week', auto_applied: 'Recommendations Google applied', google_recs: 'Google recommendations worth a look' };

var AI_REC_OK = /KEYWORD|BUDGET|TARGET_CPA|TARGET_ROAS|MAXIMIZE|RESPONSIVE_SEARCH_AD|SITELINK|CALLOUT|CALL_ASSET|STRUCTURED_SNIPPET|IMAGE_ASSET|MATCH_TYPE|CONVERSION|ENHANCED_CPC|SEARCH_PARTNERS|DISPLAY_EXPANSION|PERFORMANCE_MAX|LEAD_FORM|LOWER_TARGET|RAISE_TARGET|CAMPAIGN/;
var AI_REC_NO = /AUDIENCE|DEMOGRAPH|CUSTOMER_MATCH|LOOKALIKE|USER_LIST|LOCATION|GEO|AGE|GENDER|INCOME|PARENTAL/;
function aiWords_(s){ return String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim(); }
/* does a negative keyword block this text? exact: same words, phrase: words in order, broad: every word anywhere */
function aiNegBlocks_(neg, match, text){
  var n = aiWords_(neg), t = aiWords_(text); if (!n || !t) return false;
  match = String(match || 'BROAD').toUpperCase();
  if (match === 'EXACT') return n === t;
  if (match === 'PHRASE') return (' ' + t + ' ').indexOf(' ' + n + ' ') > -1;
  var tw = ' ' + t + ' '; return n.split(' ').every(function(w){ return tw.indexOf(' ' + w + ' ') > -1; });
}
function aiAlertSpecs_(W, y, Pw){
  var b = function(f, t){ return "segments.date BETWEEN '" + f + "' AND '" + t + "'"; }, w = b(W.from, W.to), n90 = b(aiAdd_(y, -89), y);
  return [
    { id: 'day', q: 'SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM customer WHERE ' + b(aiAdd_(y, -13), y) },
    { id: 'totW', q: 'SELECT metrics.clicks, metrics.conversions, metrics.cost_micros FROM customer WHERE ' + w },
    { id: 'totP', q: 'SELECT metrics.clicks, metrics.conversions, metrics.cost_micros FROM customer WHERE ' + b(Pw.from, Pw.to) },
    { id: 'camp', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign_budget.amount_micros, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share, metrics.search_impression_share FROM campaign WHERE " + w + " AND campaign.status = 'ENABLED'" },
    { id: 'status', q: "SELECT campaign.id, campaign.name, campaign.status, campaign.primary_status, campaign.primary_status_reasons FROM campaign WHERE campaign.status != 'REMOVED'" },
    { id: 'kw', q: "SELECT ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.name, ad_group.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM keyword_view WHERE " + w + " AND ad_group_criterion.status = 'ENABLED' AND metrics.cost_micros > 0 ORDER BY metrics.cost_micros DESC LIMIT 300" },
    { id: 'st', q: 'SELECT search_term_view.search_term, search_term_view.status, campaign.name, ad_group.name, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE ' + w + ' AND metrics.cost_micros > 0 ORDER BY metrics.cost_micros DESC LIMIT 1000' },
    { id: 'stc', q: 'SELECT search_term_view.search_term, campaign.id, ad_group.id, metrics.conversions, metrics.clicks FROM search_term_view WHERE ' + n90 + ' AND metrics.conversions > 0 LIMIT 3000' },
    { id: 'pos', q: "SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.id, campaign.name, ad_group.id, ad_group.name, metrics.conversions, metrics.clicks FROM keyword_view WHERE " + n90 + " AND ad_group_criterion.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED'" },
    { id: 'negAg', q: "SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, campaign.id, campaign.name, ad_group.id, ad_group.name FROM ad_group_criterion WHERE ad_group_criterion.negative = TRUE AND ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.status != 'REMOVED' AND campaign.status = 'ENABLED'" },
    { id: 'negCamp', q: "SELECT campaign_criterion.keyword.text, campaign_criterion.keyword.match_type, campaign.id, campaign.name FROM campaign_criterion WHERE campaign_criterion.negative = TRUE AND campaign_criterion.type = 'KEYWORD' AND campaign.status = 'ENABLED'" },
    { id: 'shared', q: "SELECT shared_criterion.keyword.text, shared_criterion.keyword.match_type, shared_set.id, shared_set.name FROM shared_criterion WHERE shared_set.type = 'NEGATIVE_KEYWORDS' AND shared_set.status = 'ENABLED'" },
    { id: 'sharedLink', q: "SELECT campaign.id, campaign.name, shared_set.id, shared_set.name FROM campaign_shared_set WHERE campaign_shared_set.status = 'ENABLED' AND campaign.status = 'ENABLED'" },
    { id: 'goals', q: "SELECT conversion_action.name, conversion_action.category, conversion_action.include_in_conversions_metric FROM conversion_action WHERE conversion_action.status = 'ENABLED'" },
    { id: 'goalHits', q: 'SELECT segments.conversion_action_name, metrics.conversions, metrics.all_conversions FROM campaign WHERE ' + w },
    { id: 'policy', q: "SELECT ad_group_ad.ad.id, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.policy_topic_entries, campaign.name, ad_group.name FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND campaign.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND ad_group_ad.policy_summary.approval_status IN ('DISAPPROVED', 'APPROVED_LIMITED')" },
    { id: 'lp', q: 'SELECT landing_page_view.unexpanded_final_url, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.speed_score, metrics.mobile_friendly_clicks_percentage FROM landing_page_view WHERE ' + w + ' AND metrics.clicks > 0 ORDER BY metrics.clicks DESC LIMIT 10' },
    { id: 'lpBasic', q: 'SELECT landing_page_view.unexpanded_final_url, metrics.clicks, metrics.cost_micros, metrics.conversions FROM landing_page_view WHERE ' + w + ' AND metrics.clicks > 0 ORDER BY metrics.clicks DESC LIMIT 10' },
    { id: 'recs', q: 'SELECT recommendation.type, recommendation.campaign FROM recommendation LIMIT 300' },
    { id: 'chg', q: "SELECT change_event.change_date_time, change_event.change_resource_type, change_event.resource_change_operation, change_event.changed_fields, change_event.user_email, change_event.client_type, change_event.old_resource, change_event.new_resource, change_event.campaign FROM change_event WHERE change_event.change_date_time >= '" + aiAdd_(y, -6) + " 00:00:00' AND change_event.change_date_time <= '" + y + " 23:59:59' ORDER BY change_event.change_date_time DESC LIMIT 1000" }
  ];
}
function aiAlertsRun_(win, force){
  win = [30, 60, 90].indexOf(Number(win)) > -1 ? Number(win) : 30;
  var accts = aiAccounts_(false), today = aiToday_(), y = aiAdd_(today, -1), W = { from: aiAdd_(y, -(win - 1)), to: y }, Pw = { from: aiAdd_(y, -(2 * win - 1)), to: aiAdd_(y, -win) }, cfg = aiAuditCfg_(), start = Date.now();
  var a = aiAds_(), specs = aiAlertSpecs_(W, y, Pw), jobs = [];
  accts.forEach(function(x){ specs.forEach(function(sp){ jobs.push({ cid: x.id, q: sp.q, id: sp.id, acct: x }); }); });
  var res = aiRun_(a.c, a.token, jobs), D = {}, failed = [];
  accts.forEach(function(x){ D[x.id] = {}; });
  res.forEach(function(r, i){ var j = jobs[i]; if (r.error){ D[j.acct.id][j.id] = null; if (j.id !== 'lp' && j.id !== 'recs' && j.id !== 'lpBasic') failed.push({ account: j.acct.name, check: j.id, error: r.error }); } else D[j.acct.id][j.id] = r.rows; });
  /* the website side: our own visit to the 3 busiest landing pages, and Google's test of the busiest one */
  var top = {}, visitUrls = [], psiUrls = [];
  accts.forEach(function(x){ var lp = D[x.id].lp || D[x.id].lpBasic || []; top[x.id] = lp.map(function(r){ return aiS_(r, 'landing_page_view.unexpanded_final_url'); }).filter(function(u){ return /^https?:\/\//i.test(u); }).slice(0, 3); top[x.id].forEach(function(u, i){ visitUrls.push(u); if (i === 0) psiUrls.push(u); }); });
  var visits = aiVisitMany_(visitUrls, 45);
  /* Google's test also runs first on any page that looked broken on our visit, to confirm it */
  var doubt = Object.keys(visits).filter(function(u){ return (visits[u].state === 'broken' || visits[u].state === 'unknown') && psiUrls.indexOf(u) < 0; });
  psiUrls = doubt.concat(psiUrls).slice(0, 24);
  var left = AI_SECONDS - (Date.now() - start) / 1000;
  var psi = left > 120 ? aiPsi_(psiUrls, Math.min(100, left - 100)) : {};
  left = AI_SECONDS - (Date.now() - start) / 1000;
  var ga = left > 60 ? aiGa4All_(accts, W, Pw, force, Math.min(80, left - 40)) : { on: false, skipped: true, data: {} };
  var items = [], overview = [];
  accts.forEach(function(x){ var o = aiAlertAccount_(x, D[x.id], W, y, win, cfg, { visits: visits, psi: psi, top: top[x.id] }, ga.data[x.id], Pw); items = items.concat(o.items); overview.push(o.overview); });
  try { var ids = {}; accts.forEach(function(x){ ids[x.id] = 1; }); items = items.concat(aiChAlertItems_().filter(function(o){ return ids[o.accountId]; })); } catch (e) {}
  items.sort(function(p, q){ return AI_ALERT_SEV[p.severity] - AI_ALERT_SEV[q.severity] || (q.impact || 0) - (p.impact || 0); });
  var hist = aiAlertHistory_(items, win, today);
  var out = { v: AI_ALERTS_V, day: today, at: Date.now(), atText: Utilities.formatDate(new Date(), AI_TZ, "MMM d 'at' h:mm a") + ' Central', win: win, range: { from: W.from, to: W.to, text: aiDateText_(W.from) + ' to ' + aiDateText_(W.to, true) }, prevRange: { from: Pw.from, to: Pw.to }, through: aiDateText_(y, true), items: items, overview: overview, failed: failed.slice(0, 30),
    pagesChecked: Object.keys(visits).length, googleTested: Object.keys(psi).length, psiQuota: Object.keys(psi).some(function(u){ return psi[u].quota; }), ga4: { on: !!ga.on, ready: aiGa4Ok_(), linked: ga.linked || 0, skipped: !!ga.skipped },
    resolved: hist.resolved, firstCheck: hist.firstCheck, prevCheck: hist.prevCheck };
  var store = aiStoreGet_('alerts', {}); if (store.day !== today) store = { day: today }; store['w' + win] = out; aiStorePut_('alerts', store);
  return out;
}
function aiAlertAccount_(acct, d, W, y, win, cfg, web, ga, Pw){
  var items = [], N = function(v){ return Number(v) || 0; }, M = function(v){ return N(v) / 1e6; };
  function add(o){ o.account = acct.name; o.accountId = acct.id; o.key = 'alert:' + o.id + ':' + acct.id; o.issue = AI_ALERT_ISSUE[o.id] || o.title; o.link = aiLink_(acct.id, o.area || 'overview'); o.items = (o.items || []).slice(0, 30); o.cols = o.cols || []; ['title', 'detail', 'why'].forEach(function(k){ o[k] = aiNoDash_(o[k] || ''); }); o.steps = (o.steps || []).map(aiNoDash_); items.push(o); }
  /* days */
  var days = (d.day || []).map(function(r){ return { d: aiS_(r, 'segments.date'), cost: aiN_(r, 'metrics.cost_micros'), conv: aiN_(r, 'metrics.conversions'), clicks: aiN_(r, 'metrics.clicks'), impr: aiN_(r, 'metrics.impressions') }; });
  var byD = {}; days.forEach(function(o){ var e = byD[o.d] = byD[o.d] || { cost: 0, conv: 0, clicks: 0, impr: 0 }; e.cost += o.cost; e.conv += o.conv; e.clicks += o.clicks; e.impr += o.impr; });
  function sum(from, to, k){ var s = 0; for (var dd = from; dd <= to; dd = aiAdd_(dd, 1)) s += (byD[dd] || {})[k] || 0; return s; }
  var yc = sum(y, y, 'cost'), avg7 = sum(aiAdd_(y, -7), aiAdd_(y, -1), 'cost') / 7;
  var c7 = sum(aiAdd_(y, -6), y, 'cost'), cp7 = sum(aiAdd_(y, -13), aiAdd_(y, -7), 'cost'), v7 = sum(aiAdd_(y, -6), y, 'conv'), vp7 = sum(aiAdd_(y, -13), aiAdd_(y, -7), 'conv'), k7 = sum(aiAdd_(y, -6), y, 'clicks');
  var l3c = sum(aiAdd_(y, -2), y, 'conv'), l3k = sum(aiAdd_(y, -2), y, 'clicks'), prev11 = sum(aiAdd_(y, -13), aiAdd_(y, -3), 'conv') / 11;
  var camp = d.camp || [], wCost = camp.reduce(function(s, r){ return s + aiN_(r, 'metrics.cost_micros'); }, 0), wConv = camp.reduce(function(s, r){ return s + aiN_(r, 'metrics.conversions'); }, 0), cpa = wConv ? wCost / wConv : 0;
  var overview = { account: acct.name, accountId: acct.id, yesterday: aiR2_(yc), avg7: aiR2_(avg7), cost7: aiR2_(c7), costPrev7: aiR2_(cp7), conv7: aiR2_(v7), convPrev7: aiR2_(vp7), cost: aiR2_(wCost), conv: aiR2_(wConv), cpa: cpa ? aiR2_(cpa) : null };
  /* spend */
  var running = (d.status || []).filter(function(r){ return aiS_(r, 'campaign.status') === 'ENABLED'; });
  if (d.status && !running.length && avg7 > 0) add({ id: 'all_paused', severity: 'critical', category: 'Spend and budget', title: 'Every campaign is paused', detail: 'This account spent ' + aiMoney_(avg7) + ' a day on average last week, and no campaign is on now.', why: 'Nothing will show until a campaign is turned back on. If this is planned, you can ignore it.', steps: ['Confirm with the community team whether ads should be off.', 'If not, turn the main search campaign back on in Google Ads.'], area: 'campaigns' });
  else if (avg7 >= 10 && yc === 0) add({ id: 'no_spend', severity: 'critical', category: 'Spend and budget', title: 'No spend yesterday', detail: 'The account averaged ' + aiMoney_(avg7) + ' a day over the 7 days before, and spent nothing yesterday.', why: 'Ads usually stop because of a billing problem, paused campaigns or disapproved ads.', steps: ['Open Billing in Google Ads and check for a payment problem.', 'Check that the main campaigns are on and their ads are approved.'], area: 'overview', impact: aiR2_(avg7) });
  else if (avg7 >= 10 && yc > avg7 * 1.6 && yc - avg7 >= 25) add({ id: 'spend_spike', severity: 'high', category: 'Spend and budget', title: 'Spend jumped yesterday to ' + aiMoney_(yc), detail: 'That is ' + Math.round((yc / avg7 - 1) * 100) + '% above the average of ' + aiMoney_(avg7) + ' a day over the 7 days before.', why: 'A sudden jump often comes from a budget change, a new broad keyword or a bid strategy change.', steps: ['Look at the recent changes below for a budget or bid change.', 'Check search terms from yesterday for anything unrelated.'], area: 'campaigns', impact: aiR2_(yc - avg7) });
  else if (avg7 >= 20 && yc < avg7 * 0.4) add({ id: 'spend_drop', severity: 'high', category: 'Spend and budget', title: 'Spend dropped yesterday to ' + aiMoney_(yc), detail: 'The account averaged ' + aiMoney_(avg7) + ' a day over the 7 days before.', why: 'A sharp drop can mean ads stopped showing: a paused campaign, a disapproval, or a budget that ran out early.', steps: ['Check campaign status and ad approvals.', 'Look at the recent changes below.'], area: 'campaigns' });
  /* conversions */
  if (prev11 >= 1 && l3c === 0 && l3k >= 20) add({ id: 'conv_stopped', severity: 'critical', category: 'Conversions and tracking', title: 'No conversions in the last 3 days', detail: 'The account averaged ' + prev11.toFixed(1) + ' conversions a day before, and recorded none in the last 3 days despite ' + l3k + ' clicks.', why: 'This is usually a broken tag on the website, or a form or call tracking number that changed.', steps: ['Submit a test lead on the website and check it shows in Google Ads within a few hours.', 'In Goals, check each conversion shows Recording.', 'Google can report conversions a day or two late, so check again tomorrow.'], area: 'conversions' });
  else if (vp7 >= 6 && v7 <= vp7 * 0.5) add({ id: 'conv_drop', severity: 'high', category: 'Conversions and tracking', title: 'Conversions fell ' + Math.round((1 - v7 / vp7) * 100) + '% this week', detail: aiFmt_(v7, 'num') + ' conversions in the last 7 days against ' + aiFmt_(vp7, 'num') + ' the week before, on ' + aiMoney_(c7) + ' of spend.', why: 'A drop this size is worth explaining before it costs a full month of leads.', steps: ['Open Why Did It Change for this account with the last 7 days.', 'Check the conversion actions and the landing page.'], area: 'conversions', tool: 'why' });
  if (v7 >= 5 && vp7 >= 5){ var a7 = c7 / v7, b7 = cp7 / vp7; if (a7 > b7 * 1.4) add({ id: 'cpa_jump', severity: 'medium', category: 'Conversions and tracking', title: 'Cost per conversion rose to ' + aiMoney_(a7), detail: 'From ' + aiMoney_(b7) + ' the week before, a ' + Math.round((a7 / b7 - 1) * 100) + '% increase.', why: 'Rising cost per lead usually comes from pricier clicks, weaker searches or a landing page problem.', steps: ['Open Why Did It Change for this account.', 'Review search terms from the last 7 days.'], area: 'campaigns', tool: 'why' }); }
  /* tracking quality: are most conversions page views? */
  if (d.goals && d.goalHits){
    var gm = {}; d.goals.forEach(function(r){ gm[aiS_(r, 'conversion_action.name')] = { cat: aiS_(r, 'conversion_action.category'), primary: !!aiPick_(r, 'conversion_action.include_in_conversions_metric') }; });
    var hits = {}; d.goalHits.forEach(function(r){ var n = aiS_(r, 'segments.conversion_action_name'); hits[n] = (hits[n] || 0) + aiN_(r, 'metrics.conversions'); });
    var tot = 0, soft = 0, softList = [];
    Object.keys(hits).forEach(function(n){ var g = gm[n] || {}; tot += hits[n]; if (/PAGE_VIEW|ENGAGEMENT|DEFAULT|OTHER/.test(g.cat || '') && hits[n] > 0){ soft += hits[n]; softList.push([n, pretty_(g.cat), aiFmt_(hits[n], 'num')]); } });
    if (tot >= 10 && soft / tot >= 0.5) add({ id: 'soft_conversions', severity: 'high', category: 'Conversions and tracking', title: Math.round(soft / tot * 100) + '% of conversions are page views or engagement', detail: aiFmt_(soft, 'num') + ' of ' + aiFmt_(tot, 'num') + ' conversions in the last ' + win + ' days are not leads, so cost per conversion looks much better than cost per real lead.', why: 'Smart bidding also chases these cheap actions instead of tours, calls and forms.', steps: ['In Goals, set calls, forms, chats and tour requests as primary.', 'Change page view and engagement actions to secondary so they stop counting as conversions.', 'Expect reported conversions to drop, while real leads stay the same or improve.'], items: softList, cols: ['Conversion action', 'Type', 'Conversions'], area: 'conversions' });
    var silent = Object.keys(gm).filter(function(n){ return gm[n].primary && !hits[n] && !/PAGE_VIEW|ENGAGEMENT/.test(gm[n].cat); });
    if (silent.length && wCost >= 200) add({ id: 'goal_silent', severity: 'medium', category: 'Conversions and tracking', title: silent.length + ' primary ' + (silent.length === 1 ? 'goal has' : 'goals have') + ' recorded nothing in ' + win + ' days', detail: 'These goals count toward conversions but did not fire once.', why: 'Either the goal is no longer used, or its tag is broken.', steps: ['Remove or demote goals the website no longer uses.', 'Fix the tag for the ones that should fire.'], items: silent.map(function(n){ return [n, pretty_(gm[n].cat)]; }), cols: ['Goal', 'Type'], area: 'conversions' });
  }
  /* budget hogs: keywords */
  if (d.kw && wCost > 0){
    var hog = d.kw.filter(function(r){ var c = aiN_(r, 'metrics.cost_micros'), v = aiN_(r, 'metrics.conversions'); return c >= Math.max(cfg.wasteKeyword, wCost * 0.08) && (v === 0 || (cpa && c / v >= cpa * 2)); });
    if (hog.length){
      var hc = hog.reduce(function(s, r){ return s + aiN_(r, 'metrics.cost_micros'); }, 0), hv = hog.reduce(function(s, r){ return s + aiN_(r, 'metrics.conversions'); }, 0);
      add({ id: 'hog_keywords', severity: hv === 0 ? 'high' : 'medium', category: 'Keywords and search terms', title: hog.length + (hog.length === 1 ? ' keyword takes ' : ' keywords take ') + Math.round(hc / wCost * 100) + '% of the budget with weak results', detail: aiMoney_(hc) + ' in the last ' + win + ' days for ' + aiFmt_(hv, 'num') + ' conversions' + (cpa ? ', against an account average of ' + aiMoney_(cpa) + ' per conversion' : '') + '.', why: 'A few expensive keywords can starve the ones that bring leads.', steps: ['Check the search terms each keyword matched to.', 'Lower bids or move broad keywords to phrase match.', 'Pause a keyword only after it has had enough clicks to judge.'], items: hog.map(function(r){ var c = aiN_(r, 'metrics.cost_micros'), v = aiN_(r, 'metrics.conversions'); return [aiS_(r, 'ad_group_criterion.keyword.text'), aiS_(r, 'ad_group_criterion.keyword.match_type').toLowerCase(), aiS_(r, 'campaign.name'), aiMoney_(c), Math.round(c / wCost * 100) + '%', aiFmt_(v, 'num'), v ? aiMoney_(c / v) : 'none']; }), cols: ['Keyword', 'Match', 'Campaign', 'Cost', 'Share of spend', 'Conv.', 'Cost / conv.'], area: 'keywords', impact: aiR2_(hv === 0 ? hc : Math.max(0, hc - hv * cpa)) });
    }
  }
  /* budget hogs: search terms */
  if (d.st && wCost > 0){
    var bad = d.st.filter(function(r){ return aiS_(r, 'search_term_view.status') !== 'EXCLUDED' && aiN_(r, 'metrics.conversions') === 0 && aiN_(r, 'metrics.cost_micros') >= Math.max(cfg.wasteTerm, wCost * 0.01) && !AI_SENSITIVE_TERM.test(aiS_(r, 'search_term_view.search_term')); });
    if (bad.length){ var bc = bad.reduce(function(s, r){ return s + aiN_(r, 'metrics.cost_micros'); }, 0);
      add({ id: 'hog_terms', severity: 'high', category: 'Keywords and search terms', title: bad.length + ' search ' + (bad.length === 1 ? 'term' : 'terms') + ' cost ' + aiMoney_(bc) + ' with no conversions', detail: 'Over the last ' + win + ' days, ' + Math.round(bc / wCost * 100) + '% of spend went to searches that never converted.', why: 'Each one is a candidate negative keyword, unless it is clearly a renter looking for this community.', steps: ['Add unrelated searches (jobs, residents paying rent, other cities, other communities) as negative keywords.', 'Keep searches that are clearly relevant and give them more time.', 'Use the Keyword and Negative Builder in Explore to make the list.'], items: bad.map(function(r){ return [aiS_(r, 'search_term_view.search_term'), aiS_(r, 'campaign.name'), aiMoney_(aiN_(r, 'metrics.cost_micros')), aiFmt_(aiN_(r, 'metrics.clicks'), 'int')]; }), cols: ['Search term', 'Campaign', 'Cost', 'Clicks'], area: 'searchterms', impact: aiR2_(bc), tool: 'keywords' }); }
    var big = d.st.filter(function(r){ var c = aiN_(r, 'metrics.cost_micros'), v = aiN_(r, 'metrics.conversions'); return c >= wCost * 0.1 && v > 0 && cpa && c / v >= cpa * 2; });
    if (big.length) add({ id: 'hog_term_costly', severity: 'medium', category: 'Keywords and search terms', title: big.length + ' search ' + (big.length === 1 ? 'term uses' : 'terms use') + ' over 10% of spend at twice the usual cost per conversion', detail: 'They convert, but expensively.', why: 'Worth a lower bid or its own ad group with a tighter ad.', steps: ['Give the search its own exact match keyword with a lower bid.', 'Check that the ad and landing page answer this search.'], items: big.map(function(r){ var c = aiN_(r, 'metrics.cost_micros'), v = aiN_(r, 'metrics.conversions'); return [aiS_(r, 'search_term_view.search_term'), aiS_(r, 'campaign.name'), aiMoney_(c), aiFmt_(v, 'num'), aiMoney_(c / v)]; }), cols: ['Search term', 'Campaign', 'Cost', 'Conv.', 'Cost / conv.'], area: 'searchterms' });
  }
  /* negative keywords that block keywords or searches that convert */
  var negs = [];
  (d.negAg || []).forEach(function(r){ negs.push({ text: aiS_(r, 'ad_group_criterion.keyword.text'), match: aiS_(r, 'ad_group_criterion.keyword.match_type'), level: 'Ad group: ' + aiS_(r, 'ad_group.name'), camp: aiS_(r, 'campaign.id'), campName: aiS_(r, 'campaign.name'), ag: aiS_(r, 'ad_group.id') }); });
  (d.negCamp || []).forEach(function(r){ negs.push({ text: aiS_(r, 'campaign_criterion.keyword.text'), match: aiS_(r, 'campaign_criterion.keyword.match_type'), level: 'Campaign', camp: aiS_(r, 'campaign.id'), campName: aiS_(r, 'campaign.name'), ag: '' }); });
  if (d.shared && d.sharedLink){
    var links = {}; d.sharedLink.forEach(function(r){ var s = aiS_(r, 'shared_set.id'); (links[s] = links[s] || []).push({ id: aiS_(r, 'campaign.id'), name: aiS_(r, 'campaign.name') }); });
    d.shared.forEach(function(r){ var s = aiS_(r, 'shared_set.id'); (links[s] || []).forEach(function(c){ negs.push({ text: aiS_(r, 'shared_criterion.keyword.text'), match: aiS_(r, 'shared_criterion.keyword.match_type'), level: 'List: ' + aiS_(r, 'shared_set.name'), camp: c.id, campName: c.name, ag: '' }); }); });
  }
  if (negs.length){
    var byCamp = {}; negs.forEach(function(n){ (byCamp[n.camp] = byCamp[n.camp] || []).push(n); });
    var conflicts = [], seenC = {};
    (d.pos || []).forEach(function(r){
      var cid = aiS_(r, 'campaign.id'), gid = aiS_(r, 'ad_group.id'), kt = aiS_(r, 'ad_group_criterion.keyword.text'), list = byCamp[cid] || [];
      list.forEach(function(n){ if (n.ag && n.ag !== gid) return; if (!aiNegBlocks_(n.text, n.match, kt)) return; var k = n.text + '|' + n.level + '|' + kt + '|' + gid; if (seenC[k]) return; seenC[k] = 1; conflicts.push([n.text + ' (' + n.match.toLowerCase() + ')', n.level, 'Keyword: ' + kt, aiS_(r, 'ad_group.name'), aiFmt_(aiN_(r, 'metrics.conversions'), 'num')]); });
    });
    if (conflicts.length) add({ id: 'neg_conflict', severity: 'high', category: 'Negative keywords', title: conflicts.length + ' negative ' + (conflicts.length === 1 ? 'keyword blocks' : 'keywords block') + ' your own keywords', detail: 'Each of these keywords is switched on, but a negative in the same campaign stops it from showing.', why: 'Google calls this a negative keyword conflict. The keyword spends nothing and brings nothing until it is fixed.', steps: ['Decide which one is right for each pair.', 'Remove the negative, or narrow it to exact match, if the keyword should show.', 'Pause the keyword if the negative is right.'], items: conflicts, cols: ['Negative', 'Where', 'Blocks', 'Ad group', 'Conv. in 90 days'], area: 'keywords' });
    var killed = {}, kl = [];
    (d.stc || []).forEach(function(r){
      var cid = aiS_(r, 'campaign.id'), gid = aiS_(r, 'ad_group.id'), t = aiS_(r, 'search_term_view.search_term'), v = aiN_(r, 'metrics.conversions'), list = byCamp[cid] || [];
      list.forEach(function(n){ if (n.ag && n.ag !== gid) return; if (!aiNegBlocks_(n.text, n.match, t)) return; var k = n.text + '|' + n.level + '|' + n.camp; var o = killed[k]; if (!o){ o = killed[k] = { neg: n, terms: [], conv: 0 }; kl.push(o); } if (o.terms.indexOf(t) < 0) o.terms.push(t); o.conv += v; });
    });
    kl = kl.filter(function(o){ return o.conv >= 1; }).sort(function(a, b){ return b.conv - a.conv; });
    if (kl.length) add({ id: 'neg_blocks_leads', severity: 'high', category: 'Negative keywords', title: kl.length + ' negative ' + (kl.length === 1 ? 'keyword now blocks searches that converted' : 'keywords now block searches that converted'), detail: 'In the last 90 days these searches brought ' + aiFmt_(kl.reduce(function(s, o){ return s + o.conv; }, 0), 'num') + ' conversions in the same campaign, and a negative there would stop them showing today.', why: 'The data says these searches bring leads. The negative was probably added later, or is broader than intended.', steps: ['Check each negative and the searches it blocks.', 'Remove it, or change it to exact match so it only blocks the search it was meant for.', 'If the searches were not real leads, keep the negative and fix the conversion tracking instead.'], items: kl.map(function(o){ return [o.neg.text + ' (' + o.neg.match.toLowerCase() + ')', o.neg.level, o.neg.campName, o.terms.slice(0, 3).join(', ') + (o.terms.length > 3 ? ' and ' + (o.terms.length - 3) + ' more' : ''), aiFmt_(o.conv, 'num')]; }), cols: ['Negative', 'Where', 'Campaign', 'Searches it blocks', 'Conv. in 90 days'], area: 'keywords' });
  }
  /* budget */
  var lim = camp.filter(function(r){ return aiN_(r, 'metrics.search_budget_lost_impression_share') >= 0.2 && aiN_(r, 'metrics.conversions') >= 1; });
  if (lim.length) add({ id: 'budget_limited', severity: 'high', category: 'Spend and budget', title: lim.length + (lim.length === 1 ? ' converting campaign is' : ' converting campaigns are') + ' held back by budget', detail: 'These campaigns miss at least 20% of searches because the daily budget runs out.', why: 'They bring leads at a known cost, so more budget here is usually the safest growth.', steps: ['Raise the daily budget on the best converting one, in steps of 20%.', 'Or move budget from the keywords and searches flagged as budget hogs.'], items: lim.map(function(r){ var v = aiN_(r, 'metrics.conversions'); return [aiS_(r, 'campaign.name'), aiPct_(aiN_(r, 'metrics.search_budget_lost_impression_share')), aiMoney_(M(aiPick_(r, 'campaign_budget.amount_micros'))) + '/day', v ? aiMoney_(aiN_(r, 'metrics.cost_micros') / v) : 'n/a']; }), cols: ['Campaign', 'Searches lost to budget', 'Budget', 'Cost / conv.'], area: 'campaigns' });
  var rank = camp.filter(function(r){ return aiN_(r, 'metrics.search_rank_lost_impression_share') >= 0.5 && aiN_(r, 'metrics.impressions') >= 500; });
  if (rank.length) add({ id: 'rank_lost', severity: 'medium', category: 'Spend and budget', title: rank.length + (rank.length === 1 ? ' campaign loses' : ' campaigns lose') + ' half its searches to ad rank', detail: 'They miss at least half of eligible searches because bids or ad quality are too low.', why: 'More budget will not help these. Better ads and landing pages, or higher bids, will.', steps: ['Improve headline match to the top keywords.', 'Check Quality Score on the main keywords.', 'Then test a higher bid or target.'], items: rank.map(function(r){ return [aiS_(r, 'campaign.name'), aiPct_(aiN_(r, 'metrics.search_rank_lost_impression_share')), aiPct_(aiN_(r, 'metrics.search_impression_share'))]; }), cols: ['Campaign', 'Lost to rank', 'Impression share'], area: 'campaigns' });
  /* campaign status from Google */
  var limited = running.filter(function(r){ var s = aiS_(r, 'campaign.primary_status'); return s === 'NOT_ELIGIBLE' || s === 'LIMITED'; });
  if (limited.length){
    var reasons = function(r){ var v = aiPick_(r, 'campaign.primary_status_reasons') || []; if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = [v]; } } return (v || []).map(function(x){ return pretty_(x); }).join(', '); };
    var notRun = limited.filter(function(r){ return aiS_(r, 'campaign.primary_status') === 'NOT_ELIGIBLE'; });
    add({ id: 'campaign_status', severity: notRun.length ? 'critical' : 'medium', category: 'Ads and policy', title: (notRun.length ? notRun.length + (notRun.length === 1 ? ' campaign is on but not running' : ' campaigns are on but not running') : limited.length + (limited.length === 1 ? ' campaign is limited' : ' campaigns are limited')), detail: 'Google reports these campaigns as ' + (notRun.length ? 'not eligible to show.' : 'limited.'), why: 'This is the same status Google shows in the campaign list.', steps: ['Open the Status page for each reason in plain words, the fix and a link to the exact place in Google Ads.', 'Fix the reason shown, such as an ended date, a disapproved ad or a budget limit.'], items: limited.map(function(r){ return [aiS_(r, 'campaign.name'), pretty_(aiS_(r, 'campaign.primary_status')), reasons(r) || 'See Google Ads']; }), cols: ['Campaign', 'Status', 'Reason'], area: 'campaigns', tool: 'status' });
  }
  /* ads and policy */
  if (d.policy && d.policy.length){
    var dis = d.policy.filter(function(r){ return aiS_(r, 'ad_group_ad.policy_summary.approval_status') === 'DISAPPROVED'; }), lmt = d.policy.filter(function(r){ return aiS_(r, 'ad_group_ad.policy_summary.approval_status') === 'APPROVED_LIMITED'; });
    var row = function(r){ var t = aiTopics_(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries')); return [aiS_(r, 'campaign.name'), aiS_(r, 'ad_group.name'), t ? t.toLowerCase().replace(/(^|, )([a-z])/g, function(m, a, c){ return a + c.toUpperCase(); }) : 'See Google Ads']; };
    if (dis.length) add({ id: 'disapproved', severity: 'critical', category: 'Ads and policy', title: dis.length + (dis.length === 1 ? ' ad is' : ' ads are') + ' disapproved', detail: 'Disapproved ads do not run at all.', why: 'Housing ads follow Google\'s housing policy and Fair Housing rules, so a wording fix is often enough.', steps: ['Open each ad and read the policy reason.', 'Fix the wording or the landing page, then resubmit.', 'Use the Ad Copy Creator to write a compliant replacement.'], items: dis.map(row), cols: ['Campaign', 'Ad group', 'Policy'], area: 'ads', tool: 'adcopy' });
    if (lmt.length) add({ id: 'limited_ads', severity: 'medium', category: 'Ads and policy', title: lmt.length + (lmt.length === 1 ? ' ad runs' : ' ads run') + ' with limits', detail: 'Approved, but shown less often or not everywhere.', why: 'Limits often come from trademark, housing or claims policies.', steps: ['Read the policy note on each ad.', 'Remove the restricted wording or claim.'], items: lmt.map(row), cols: ['Campaign', 'Ad group', 'Policy'], area: 'ads', tool: 'status' });
  }
  /* the website: our visit, Google's own test, and the speed score Google Ads keeps */
  var lp = d.lp || d.lpBasic || [];
  var pages = lp.map(function(r){ var u = aiS_(r, 'landing_page_view.unexpanded_final_url'), v = web.visits[u] || null, g = web.psi[u] || null, vd = v || g ? aiPageVerdict_(v, g) : null; return { url: u, clicks: aiN_(r, 'metrics.clicks'), cost: aiN_(r, 'metrics.cost_micros'), conv: aiN_(r, 'metrics.conversions'), speed: d.lp ? aiN_(r, 'metrics.speed_score') : 0, visit: v, psi: g, verdict: vd }; });
  overview.pages = pages.slice(0, 3).map(function(p){ return { url: p.url, clicks: p.clicks, conv: aiR2_(p.conv), state: p.verdict ? p.verdict.state : '', text: p.verdict ? p.verdict.text : 'Not checked', code: p.visit ? p.visit.code : null, score: p.psi && p.psi.state === 'ok' ? p.psi.score : null, field: p.psi && p.psi.fieldCat ? p.psi.fieldCat : '', adsSpeed: p.speed || null }; });
  var down = pages.filter(function(p){ return p.verdict && p.verdict.state === 'broken'; });
  if (down.length) add({ id: 'page_down', severity: 'critical', category: 'Website and landing pages', title: down.length + ' landing ' + (down.length === 1 ? 'page is' : 'pages are') + ' not loading', detail: 'Ads send people to ' + (down.length === 1 ? 'a page that' : 'pages that') + ' returned a real error (not found or a server error)' + (down.some(function(p){ return p.psi && p.psi.state === 'broken'; }) ? ', and Google\'s own test could not open ' + (down.length === 1 ? 'it' : 'them') : '') + '.', why: 'Every click to a broken page is wasted, and Google will soon disapprove the ads.', steps: ['Open the page yourself to confirm.', 'Ask the web team to fix or redirect it, or change the ad final URL.'], items: down.map(function(p){ return [p.url, p.verdict.text, aiFmt_(p.clicks, 'int'), aiMoney_(p.cost)]; }), cols: ['Page', 'What we saw', 'Clicks', 'Cost'], area: 'ads', impact: aiR2_(down.reduce(function(s, p){ return s + p.cost; }, 0)) });
  var slow = pages.filter(function(p){ var g = p.psi; if (g && g.state === 'ok') return g.fieldCat === 'SLOW' || (g.score !== null && g.score < 40) || (g.lcp && g.lcp > 6); return !g && p.speed && p.speed <= 3; });
  if (slow.length) add({ id: 'page_slow', severity: 'medium', category: 'Website and landing pages', title: slow.length + ' landing ' + (slow.length === 1 ? 'page is' : 'pages are') + ' slow on phones', detail: 'From Google\'s own PageSpeed test on a phone' + (slow.some(function(p){ return p.psi && p.psi.fieldCat; }) ? ', real Chrome visitors over the last 28 days,' : '') + ' and the mobile speed score Google Ads keeps for each landing page.', why: 'Slow pages lose people before the page even shows, and Google lowers ad quality for them.', steps: ['Ask the web team to compress large images and remove unused scripts.', 'Open the page in Google PageSpeed Insights for the full list of fixes.'], items: slow.map(function(p){ var g = p.psi && p.psi.state === 'ok' ? p.psi : null; return [p.url, g && g.score !== null ? g.score + '/100' : 'Not tested', g && g.lcp ? g.lcp + 's' : 'n/a', g ? (g.fieldCat ? ({ FAST: 'Fast', AVERAGE: 'Average', SLOW: 'Slow' }[g.fieldCat] || g.fieldCat) : 'Not enough visitors yet') : 'Not tested', p.speed ? p.speed + '/10' : 'n/a', aiFmt_(p.clicks, 'int')]; }), cols: ['Page', 'Google speed score', 'Main content shows', 'Real visitors', 'Google Ads mobile speed', 'Clicks'], area: 'ads' });
  var noConvPage = pages.filter(function(p){ return p.clicks >= 100 && p.conv === 0 && !(p.verdict && p.verdict.state === 'broken'); });
  if (noConvPage.length) add({ id: 'page_no_conv', severity: 'medium', category: 'Website and landing pages', title: noConvPage.length + ' busy landing ' + (noConvPage.length === 1 ? 'page has' : 'pages have') + ' no conversions', detail: 'Over 100 clicks each in the last ' + win + ' days, and not one conversion.', why: 'Either the page does not lead to a tour or contact, or its conversion tag is missing.', steps: ['Check the page has a clear way to schedule a tour or call.', 'Check the conversion tag fires on that page\'s form.'], items: noConvPage.map(function(p){ return [p.url, aiFmt_(p.clicks, 'int'), aiMoney_(p.cost)]; }), cols: ['Page', 'Clicks', 'Cost'], area: 'ads' });
  if (d.policy && d.policy.length){
    var dest = d.policy.filter(function(r){ return /DESTINATION/i.test(JSON.stringify(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries') || '')); });
    if (dest.length) add({ id: 'page_policy', severity: dest.some(function(r){ return aiS_(r, 'ad_group_ad.policy_summary.approval_status') === 'DISAPPROVED'; }) ? 'critical' : 'high', category: 'Website and landing pages', title: 'Google flags the landing page on ' + dest.length + (dest.length === 1 ? ' ad' : ' ads'), detail: 'Google\'s own review says the destination has a problem, such as not working or not matching the ad.', why: 'This is Google\'s judgment, so it is the most reliable sign a landing page is broken for Google.', steps: ['Open the ad in Google Ads and read the destination policy note.', 'Fix the page or the final URL, then ask Google to review the ad again.'], items: dest.map(function(r){ var t = aiTopics_(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries')); return [aiS_(r, 'campaign.name'), aiS_(r, 'ad_group.name'), t ? t.toLowerCase().replace(/(^|, )([a-z])/g, function(m, x, c){ return x + c.toUpperCase(); }) : 'Destination']; }), cols: ['Campaign', 'Ad group', 'Policy'], area: 'ads' });
  }
  /* Google Analytics 4: does the site see the people the ads send? */
  var tW = (d.totW || [])[0], tP = (d.totP || [])[0], clicksW = tW ? aiN_(tW, 'metrics.clicks') : 0, clicksP = tP ? aiN_(tP, 'metrics.clicks') : 0, convW = tW ? aiN_(tW, 'metrics.conversions') : 0;
  if (ga && ga.error){
    overview.ga = { error: ga.error };
    add({ id: 'ga_error', severity: 'low', category: 'Website analytics', title: 'Google Analytics could not be read', detail: ga.error, why: 'Without it, ad clicks cannot be compared with visits on the website.', steps: ['In Settings, check the GA4 property ID for this account.', 'Make sure the Google account that owns this app can see that property in Google Analytics.'], area: 'overview' });
  } else if (ga){
    var c = ga.cur, pv = ga.prev, reach = clicksW ? c.paid / clicksW : null;
    overview.ga = { property: ga.property, sessions: c.all, paid: c.paid, paidPrev: pv.paid, clicks: clicksW, reach: reach === null ? null : aiR2_(reach * 100), eng: c.paid ? aiR2_(c.paidEng / c.paid * 100) : null, orgEng: c.org ? aiR2_(c.orgEng / c.org * 100) : null, keyPaid: aiR2_(c.paidKey), keyAll: aiR2_(c.allKey), adsConv: aiR2_(convW), pages: ga.pages };
    if (clicksW >= 100 && reach !== null && reach < 0.5) add({ id: 'tracking_gap', severity: 'high', category: 'Website analytics', title: 'Only ' + Math.round(reach * 100) + '% of ad clicks show up as visits in Google Analytics', detail: aiFmt_(clicksW, 'int') + ' ad clicks in the last ' + win + ' days, but Google Analytics shows ' + aiFmt_(c.paid, 'int') + ' visits from Google Ads.', why: 'The two never match exactly, but a gap this big usually means auto tagging is off, a redirect drops the click ID, the GA4 tag is missing on the landing page, or a cookie banner blocks it. Leads may be undercounted too.', steps: ['In Google Ads, Settings, Account settings: check Auto tagging is on.', 'Click an ad yourself and check the address bar keeps gclid after the page loads.', 'Check the GA4 tag fires on the landing page with Google Tag Assistant.'], items: [['Ad clicks (Google Ads)', aiFmt_(clicksW, 'int')], ['Visits from Google Ads (GA4)', aiFmt_(c.paid, 'int')], ['All visits to the site (GA4)', aiFmt_(c.all, 'int')]], cols: ['Measure', 'Last ' + win + ' days'], area: 'overview' });
    if (pv.paid >= 100 && c.paid <= pv.paid * 0.5 && clicksP && clicksW >= clicksP * 0.75) add({ id: 'ga_paid_drop', severity: 'high', category: 'Website analytics', title: 'Visits from ads fell ' + Math.round((1 - c.paid / pv.paid) * 100) + '% in Google Analytics, but ad clicks did not', detail: 'Google Analytics shows ' + aiFmt_(c.paid, 'int') + ' visits from Google Ads against ' + aiFmt_(pv.paid, 'int') + ' the period before, while ad clicks went from ' + aiFmt_(clicksP, 'int') + ' to ' + aiFmt_(clicksW, 'int') + '.', why: 'When clicks hold and visits drop, the tracking broke, usually after a website update.', steps: ['Check the GA4 tag is still on the landing pages.', 'Ask the web team what changed on the site and when.'], area: 'overview' });
    if (convW >= 10 && c.paidKey === 0) add({ id: 'ga_no_key_events', severity: 'medium', category: 'Website analytics', title: c.allKey ? 'Google Analytics records no key events from ad visitors' : 'Google Analytics has no key events set up', detail: 'Google Ads counted ' + aiFmt_(convW, 'num') + ' conversions in the last ' + win + ' days' + (c.allKey ? ', and Google Analytics recorded ' + aiFmt_(c.allKey, 'num') + ' key events from other visitors, but none from Google Ads.' : ', but Google Analytics recorded no key events at all.'), why: 'The two systems should roughly agree on leads. When they do not, one of them is counting the wrong thing.', steps: [c.allKey ? 'Check auto tagging and that the lead form keeps the visit source.' : 'Mark tour requests, calls and form submissions as key events in GA4.', 'Compare which actions each system counts as a lead.'], area: 'conversions' });
    var ec = c.paid ? c.paidEng / c.paid : 1, eo = c.org ? c.orgEng / c.org : 0;
    if (c.paid >= 200 && ec < 0.45 && eo - ec >= 0.15) add({ id: 'ga_low_engagement', severity: 'medium', category: 'Website analytics', title: 'Visitors from ads leave quickly: ' + Math.round(ec * 100) + '% engaged', detail: 'Only ' + Math.round(ec * 100) + '% of visits from Google Ads were engaged, against ' + Math.round(eo * 100) + '% of visits from Google search results.', why: 'Ad visitors are not finding what the ad promised, or the page is slow. That wastes clicks.', steps: ['Check that the busiest landing pages match the ad and the search.', 'Send floor plan searches to the floor plans page, not the home page.', 'Check page speed on phones.'], items: (ga.pages || []).slice(0, 8).map(function(pg){ return [pg.page, aiFmt_(pg.sessions, 'int'), pg.engagement + '%', aiFmt_(pg.keyEvents, 'num')]; }), cols: ['Landing page', 'Visits from ads', 'Engaged', 'Key events'], area: 'ads' });
  }
  /* changes in the last 7 days */
  if (d.chg && d.chg.length){
    var names = {}; camp.forEach(function(r){ names[aiS_(r, 'campaign.id')] = aiS_(r, 'campaign.name'); }); (d.status || []).forEach(function(r){ names[aiS_(r, 'campaign.id')] = aiS_(r, 'campaign.name'); });
    var ev = d.chg.map(function(r){ var t = aiChangeText_(r), cid = (/campaigns\/(\d+)/.exec(aiS_(r, 'change_event.campaign')) || [])[1]; return { date: aiS_(r, 'change_event.change_date_time').slice(0, 10), text: t.text, impact: t.impact, group: t.group, campaign: cid ? names[cid] || 'Campaign ' + cid : '', who: aiS_(r, 'change_event.user_email') || AI_CLIENT[aiS_(r, 'change_event.client_type')] || '' }; });
    var bigC = ev.filter(function(e){ return e.impact === 'high'; });
    var auto = ev.filter(function(e){ return /Auto applied|Applied recommendation/.test(e.who) || /recommendation/i.test(e.who); });
    if (bigC.length) add({ id: 'big_changes', severity: 'info', category: 'Recent changes', title: bigC.length + ' big ' + (bigC.length === 1 ? 'change' : 'changes') + ' in the last 7 days', detail: ev.length + ' changes in total. These are the ones most likely to move results: budgets, bid strategies, and campaigns or ad groups turned on or off.', why: 'Useful context when numbers move this week.', steps: ['Check each was intended.', 'Give bid strategy changes one to two weeks before judging them.'], items: bigC.slice(0, 30).map(function(e){ return [dateShort_(e.date), e.text, e.campaign, e.who]; }), cols: ['Date', 'Change', 'Campaign', 'By'], area: 'overview' });
    if (auto.length) add({ id: 'auto_applied', severity: 'medium', category: 'Recent changes', title: 'Google applied ' + auto.length + ' ' + (auto.length === 1 ? 'recommendation' : 'recommendations') + ' this week', detail: 'Changes made by applied or auto applied recommendations.', why: 'Auto applied recommendations can add broad keywords or change bids without anyone noticing.', steps: ['Review each change.', 'Turn off auto apply in Recommendations if these were not wanted.'], items: auto.slice(0, 30).map(function(e){ return [dateShort_(e.date), e.text, e.campaign]; }), cols: ['Date', 'Change', 'Campaign'], area: 'overview' });
  }
  /* Google recommendations, without audience or location ones */
  if (d.recs && d.recs.length){
    var rc = {}; d.recs.forEach(function(r){ var t = aiS_(r, 'recommendation.type'); if (!t || AI_REC_NO.test(t) || !AI_REC_OK.test(t)) return; rc[t] = (rc[t] || 0) + 1; });
    var rk = Object.keys(rc).sort(function(a, b){ return rc[b] - rc[a]; });
    if (rk.length) add({ id: 'google_recs', severity: 'low', category: 'Google recommendations', title: 'Google has ' + rk.reduce(function(s, k){ return s + rc[k]; }, 0) + ' recommendations worth a look', detail: 'Audience, demographic and location recommendations are left out on purpose (Fair Housing).', why: 'Some are useful (budgets, assets, keywords). Others just raise spend.', steps: ['Open Recommendations in Google Ads.', 'Apply only the ones that fit the community\'s goals, and dismiss the rest.'], items: rk.map(function(k){ return [pretty_(k), rc[k]]; }), cols: ['Recommendation', 'Count'], area: 'overview' });
  }
  overview.counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 }; items.forEach(function(i){ overview.counts[i.severity]++; });
  return { items: items, overview: overview };
}
/* ---------------- what is new, ongoing, fixed and done ---------------- */
function aiDaysApart_(a, b){ return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5); }
function aiAlertHistory_(items, win, today){
  var all = aiStoreGet_('alerthist', {}), h = all['w' + win] || { seen: {} }, firstCheck = !h.lastDay, cur = {};
  items.forEach(function(x){ cur[x.key] = 1; });
  items.forEach(function(x){
    var e = h.seen[x.key]; if (!e) e = h.seen[x.key] = { first: today, fresh: !firstCheck };
    e.last = today; e.title = x.title; e.issue = x.issue; e.account = x.account; e.accountId = x.accountId; e.severity = x.severity; e.category = x.category;
    x.first = e.first; x.days = aiDaysApart_(e.first, today) + 1; x.isNew = !!e.fresh && e.first === today;
  });
  var fixed = (h.lastKeys || []).filter(function(k){ return !cur[k]; }).map(function(k){ var e = h.seen[k] || {}; return { key: k, title: e.title || '', issue: e.issue || '', account: e.account || '', accountId: e.accountId || '', severity: e.severity || '', category: e.category || '', first: e.first || '', fixedOn: today }; });
  if (h.resolvedDay === today){ var have = {}; fixed.forEach(function(r){ have[r.key] = 1; }); fixed = fixed.concat((h.resolved || []).filter(function(r){ return !cur[r.key] && !have[r.key]; })); }
  h.resolved = fixed.slice(0, 120); h.resolvedDay = today;
  Object.keys(h.seen).forEach(function(k){ if (!cur[k] && h.seen[k].last < aiAdd_(today, -45)) delete h.seen[k]; });
  if (h.lastDay && h.lastDay !== today) h.prevDay = h.lastDay;
  h.lastDay = today; h.lastKeys = Object.keys(cur);
  /* marked done, but still there on a later day */
  var st = aiStoreGet_('alertstatus', {}), changed = false;
  items.forEach(function(x){ var s0 = st[x.key]; if (s0 && s0.state === 'done' && s0.day < today){ s0.state = 'open'; s0.cameBack = today; s0.note = 'Came back after it was marked done on ' + aiDateText_(s0.day) + '.'; changed = true; } });
  if (changed) aiStorePut_('alertstatus', st);
  all['w' + win] = h; aiStorePut_('alerthist', all);
  return { resolved: h.resolved, firstCheck: firstCheck, prevCheck: h.prevDay || '' };
}
function aiAlertTeam_(){
  var names = aiNames_(), list = [aiOwner_()].concat(aiAdmins_(), aiUsers_(), Object.keys(aiAuthDb_())), out = [], seen = {};
  list.forEach(function(e){ e = aiNorm2_(e); if (!e || seen[e] || !aiAllowed_(e)) return; seen[e] = 1; out.push({ email: e, name: names[e] || e.split('@')[0] }); });
  return out.sort(function(a, b){ return a.name.localeCompare(b.name); });
}
function aiAlertStatusOut_(st){
  var names = aiNames_(), out = {};
  Object.keys(st).forEach(function(k){ var s0 = st[k]; out[k] = { state: s0.state || 'open', day: s0.day || '', at: s0.at || 0, by: s0.by ? names[s0.by] || s0.by.split('@')[0] : '', assignee: s0.assignee || '', assigneeName: s0.assignee ? names[s0.assignee] || s0.assignee.split('@')[0] : '', assignedBy: s0.assignedBy ? names[s0.assignedBy] || s0.assignedBy.split('@')[0] : '', note: s0.note || '', cameBack: s0.cameBack || '' }; });
  return out;
}
/** Mark an alert done, reopen it, assign it to a teammate, or leave a note. Shared with the whole team. */
function apiAlertStatus(key, action, value){
  if (!aiCanUse_()) return { denied: true };
  key = String(key || ''); if (!/^alert:[a-z_0-9]+:\d+$/.test(key)) return { error: 'Unknown alert.' };
  var st = aiStoreGet_('alertstatus', {}), s0 = st[key] || { state: 'open' }, me = aiViewer_();
  if (action === 'done'){ s0.state = 'done'; s0.day = aiToday_(); s0.at = Date.now(); s0.by = me; s0.cameBack = ''; if (value) s0.note = aiClean_(value, 300); }
  else if (action === 'reopen'){ s0.state = 'open'; s0.day = aiToday_(); s0.at = Date.now(); s0.by = me; s0.cameBack = ''; }
  else if (action === 'assign'){ var e = aiNorm2_(value); if (e && !aiAllowed_(e)) return { error: 'That person does not have access.' }; s0.assignee = e; s0.assignedBy = me; s0.assignedAt = Date.now(); }
  else if (action === 'note'){ s0.note = aiClean_(value, 300); s0.noteBy = me; }
  else return { error: 'Unknown action.' };
  st[key] = s0; aiStorePut_('alertstatus', st);
  return { ok: true, status: aiAlertStatusOut_(st) };
}
function dateShort_(s){ return s ? aiDateText_(s) : ''; }
/** Alerts page. Builds today's alerts the first time anyone opens it each day. */
function apiAlerts(win, force){
  if (!aiCanUse_()) return { denied: true };
  try {
    win = [30, 60, 90].indexOf(Number(win)) > -1 ? Number(win) : 30;
    var store = aiStoreGet_('alerts', {}), hit = store.day === aiToday_() ? store['w' + win] : null;
    if (hit && hit.v !== AI_ALERTS_V) hit = null;
    var out = hit && !force ? hit : aiAlertsRun_(win, !!force);
    return { ok: true, alerts: aiBinCopy_(out, 'items', 'alerts'), dismissed: aiStoreGet_('dismissed', {}), status: aiAlertStatusOut_(aiStoreGet_('alertstatus', {})), team: aiAlertTeam_(), me: aiViewer_(), fresh: out !== hit };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** cached alerts only, so the page can paint at once */
function apiAlertsCached(win){
  if (!aiCanUse_()) return { denied: true };
  win = [30, 60, 90].indexOf(Number(win)) > -1 ? Number(win) : 30;
  var store = aiStoreGet_('alerts', {});
  var any = [store['w' + win], store.w30, store.w60, store.w90].filter(function(x){ return x && x.v === AI_ALERTS_V; })[0] || null;
  return { ok: true, alerts: aiBinCopy_(any, 'items', 'alerts'), today: store.day === aiToday_(), dismissed: aiStoreGet_('dismissed', {}), status: aiAlertStatusOut_(aiStoreGet_('alertstatus', {})), team: aiAlertTeam_(), me: aiViewer_() };
}

/* ============================== Status ============================== */
/* Google's own status for everything that is switched on: campaigns, ad groups, ads, keywords, Performance Max
   asset groups, assets and the account budget. Each problem comes with what it means, why it happens, how to fix
   it and a link that opens the exact place in Google Ads. Read only, like the rest of the app. */
var AI_STATUS_V = 1;
var AI_STATUS_SEV = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
/* where each fix happens in Google Ads */
var AI_ST_DEST = {
  campaign: ['overview', 'Open campaign'], adgroups: ['adgroups', 'Open ad groups'], ads: ['ads', 'Open ads'], keywords: ['keywords', 'Open keywords'],
  assetgroups: ['assetgroups', 'Open asset groups'], policy: ['policymanager/issues', 'Open Policy manager'], billing: ['billing/summary', 'Open billing'],
  bidstrategies: ['bidstrategies', 'Open bid strategies'], conversions: ['conversions', 'Open conversions'], locations: ['locations', 'Open locations'], campaigns: ['campaigns', 'Open campaigns']
};
function aiStLink_(cid, dest, campId, agId){
  var d = AI_ST_DEST[dest] || AI_ST_DEST.campaign, url = 'https://ads.google.com/aw/' + d[0] + '?__e=' + aiDigits_(cid);
  var scoped = ['overview', 'adgroups', 'ads', 'keywords', 'assetgroups', 'locations'].indexOf(d[0]) > -1;
  if (scoped && aiIdOk_(campId)) url += '&campaignId=' + campId;
  if (scoped && aiIdOk_(agId) && (d[0] === 'ads' || d[0] === 'keywords')) url += '&adGroupId=' + agId;
  return url;
}
/* The issue catalog. t: title as Google words it, sev: default severity, kind, lvl: level, what / why / steps: shown on the page, dest: where the fix happens */
var AI_ST = {
  /* not running */
  c_not_eligible: { t: 'Campaign not running', sev: 'critical', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'The campaign is switched on, but Google says it is not eligible to show any ads.', why: 'Google did not give a more specific reason through the API. It is usually ads, keywords or ad groups that are all off or disapproved, an end date, or billing.', steps: ['Open the campaign and hover the status in the campaign list to read Google\'s reason.', 'Fix what it names, then check the status changes to Eligible within a few hours.'] },
  c_no_adgroups: { t: 'Campaign has no ad groups', sev: 'critical', kind: 'Setup', lvl: 'Campaign', dest: 'adgroups', what: 'The campaign is on but has no ad groups, so there is nothing to show.', why: 'Usually the ad groups were removed, or the campaign was created and never finished.', steps: ['Open the campaign\'s ad groups.', 'Add an ad group with keywords and at least one responsive search ad, or pause the campaign if it is not needed.'] },
  c_no_assetgroups: { t: 'Campaign has no asset groups', sev: 'critical', kind: 'Setup', lvl: 'Campaign', dest: 'assetgroups', what: 'This Performance Max campaign has no asset groups, so it cannot show anything.', why: 'The asset groups were removed, or the campaign was never finished.', steps: ['Open the campaign\'s asset groups.', 'Add an asset group with images, logos, headlines and descriptions for the community, or pause the campaign.'] },
  c_adgroups_paused: { t: 'Every ad group is paused', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'adgroups', what: 'The campaign is on, but all of its ad groups are paused, so it shows nothing.', why: 'Usually a pause that was meant to be temporary, or a campaign that should be paused too.', steps: ['Open the ad groups.', 'Turn on the ad groups that should run, or pause the campaign so the account is clear about what is live.'] },
  c_ads_paused: { t: 'Every ad is paused', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'ads', what: 'The campaign is on, but every ad in it is paused.', why: 'Ads were paused during a review or a refresh and not turned back on.', steps: ['Open the ads.', 'Turn on at least one approved ad in each ad group, or pause the campaign.'] },
  c_kw_paused: { t: 'Every keyword is paused', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'keywords', what: 'The campaign is on, but all of its keywords are paused, so it cannot match any search.', why: 'Keywords were paused in bulk and not turned back on.', steps: ['Open the keywords.', 'Turn on the keywords that should run, or pause the campaign.'] },
  c_ag_paused: { t: 'Every asset group is paused', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'assetgroups', what: 'This Performance Max campaign is on, but every asset group is paused.', why: 'The asset groups were paused and not turned back on.', steps: ['Open the asset groups.', 'Turn on the one that should run, or pause the campaign.'] },
  c_no_ads: { t: 'Campaign has no active ads', sev: 'critical', kind: 'Setup', lvl: 'Campaign', dest: 'ads', what: 'The campaign is on, but it has no active ads, so it cannot show.', why: 'All ads were removed or paused.', steps: ['Open the ads.', 'Add or turn on a responsive search ad in each ad group.'] },
  c_no_keywords: { t: 'Campaign has no active keywords', sev: 'critical', kind: 'Setup', lvl: 'Campaign', dest: 'keywords', what: 'The campaign is on, but it has no active keywords to match searches.', why: 'All keywords were removed or paused.', steps: ['Open the keywords.', 'Add keywords for the community name and the main searches renters use, or pause the campaign.'] },
  c_location: { t: 'No location targeting', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'locations', what: 'The campaign has no locations set, so Google will not show it.', why: 'Locations were removed, or the campaign was created without any.', steps: ['Open the campaign\'s locations.', 'Add the city or a radius around the community. Housing ads cannot target by ZIP code, so use a city or radius.', 'Keep "Presence: people in or regularly in your targeted locations" unless the team decided otherwise.'] },
  c_ended: { t: 'Campaign ended', sev: 'medium', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'The campaign\'s end date has passed, so it stopped showing, but it is still switched on.', why: 'The end date was set for a seasonal special or a test.', steps: ['If it should run again, open Settings for the campaign and remove or move the end date.', 'If it is done, pause it so the list of live campaigns stays clean.'] },
  c_pending: { t: 'Scheduled to start later', sev: 'info', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'The campaign has a start date in the future.', why: 'It was scheduled ahead on purpose.', steps: ['Nothing to do if the start date is right.', 'If it should be live now, change the start date in the campaign settings.'] },
  c_draft: { t: 'Campaign is a draft', sev: 'low', kind: 'Setup', lvl: 'Campaign', dest: 'campaigns', what: 'The campaign was saved as a draft and never published.', why: 'Someone started building it and did not finish.', steps: ['Finish and publish it, or remove the draft.'] },
  c_group: { t: 'Campaign group paused or ended', sev: 'high', kind: 'Budget', lvl: 'Campaign', dest: 'campaigns', what: 'The campaign group this campaign belongs to is paused, or all of its group budgets have ended.', why: 'Group budgets and group pauses stop every campaign in the group.', steps: ['Open the campaign group.', 'Turn it back on or add a new group budget, or move the campaign out of the group.'] },
  c_booking: { t: 'Reservation booking problem', sev: 'high', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'This reservation campaign is not booked, its hold expired or the booking was cancelled.', why: 'Reservation campaigns only run once the booking is confirmed.', steps: ['Open the campaign and check the booking.', 'Book it again or pause the campaign.'] },
  c_app: { t: 'App not available', sev: 'medium', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'The app this campaign promotes is not released everywhere it targets, or the ad groups have no app set.', why: 'App campaigns need a released app.', steps: ['Check the app listing, or pause the campaign.'] },
  c_call: { t: 'Call asset missing or not approved', sev: 'high', kind: 'Assets', lvl: 'Campaign', dest: 'policy', what: 'This campaign needs a call asset to run, and it is missing, disapproved or still in review.', why: 'Call ads and call campaigns only run with an approved phone number.', steps: ['Add a call asset with the leasing office number, or fix the one that was disapproved.', 'Make sure the number is shown on the community website, which Google checks.'] },
  c_leadform: { t: 'Lead form missing or not approved', sev: 'high', kind: 'Assets', lvl: 'Campaign', dest: 'policy', what: 'This campaign needs a lead form asset, and it is missing, disapproved or still in review.', why: 'Lead form campaigns only run with an approved form and a privacy policy link.', steps: ['Add the lead form asset or fix the one that was disapproved.', 'Check the privacy policy link opens.'] },
  c_other: { t: 'Other status from Google', sev: 'low', kind: 'Setup', lvl: 'Campaign', dest: 'campaign', what: 'Google reports a status this page does not explain yet.', why: 'Google adds new reasons from time to time.', steps: ['Open the campaign and hover the status for Google\'s explanation.'] },
  /* budget and bidding */
  c_budget: { t: 'Limited by budget', sev: 'medium', kind: 'Budget', lvl: 'Campaign', dest: 'campaign', what: 'The daily budget runs out before the day ends, so the campaign misses searches it could have shown on.', why: 'The budget is low for the searches and bids in the campaign. It matters most when the campaign brings leads at a good cost.', steps: ['If it brings leads at a good cost, open the campaign, then Settings, Budget, and raise it in steps of about 20%. Watch it for a week.', 'If budget is fixed, move it from campaigns or keywords that spend without leads.', 'Or tighten the campaign: remove broad keywords and add negatives so the budget goes further.'] },
  c_budget_bad: { t: 'Budget set up wrong', sev: 'high', kind: 'Budget', lvl: 'Campaign', dest: 'campaign', what: 'Google says the budget is misconfigured, for example a shared budget that does not fit the campaign.', why: 'This happens after budgets are shared or the campaign type changes.', steps: ['Open the campaign settings and check the budget.', 'Give the campaign its own daily budget if the shared one does not fit.'] },
  c_bid_limited: { t: 'Bid strategy limited', sev: 'medium', kind: 'Bidding', lvl: 'Campaign', dest: 'campaign', what: 'The bid strategy is running, but something holds it back from reaching its goal.', why: 'The common causes are a max or min CPC limit, too little conversion data, low ad quality or too few searches. The reason for each campaign is listed below.', steps: ['Read the reason next to each campaign below.', 'Open the campaign settings, Bidding, and change what holds it back.', 'Give any change one to two weeks before judging it.'] },
  c_bid_bad: { t: 'Bid strategy misconfigured', sev: 'high', kind: 'Bidding', lvl: 'Campaign', dest: 'campaign', what: 'The bid strategy cannot work as set up, so the campaign shows little or nothing.', why: 'Most often the strategy optimizes for conversions but the conversion actions it needs are not set up or not recording.', steps: ['Read the reason next to each campaign below.', 'Check Goals: at least one primary conversion action (tour, call or form) is recording.', 'Or switch to a strategy that fits, such as Maximize clicks, until conversions record.'] },
  c_bid_constrained: { t: 'Bid strategy constrained', sev: 'medium', kind: 'Bidding', lvl: 'Campaign', dest: 'campaign', what: 'The bid strategy is constrained by its target or bid limits.', why: 'A target cost per action that is too low, or a bid cap, keeps it from bidding enough.', steps: ['Open the campaign settings, Bidding.', 'Loosen the target or remove the bid cap a little at a time.'] },
  c_bid_learning: { t: 'Bid strategy learning', sev: 'info', kind: 'Bidding', lvl: 'Campaign', dest: 'campaign', what: 'The bid strategy is relearning after a change. Results can move around for a few days.', why: 'A new strategy, or a change to budget, target, conversions or settings, starts a learning period of about one to two weeks.', steps: ['Nothing to fix. Avoid more big changes until learning ends.', 'Judge the change once learning ends.'] },
  c_volume: { t: 'Low search volume', sev: 'low', kind: 'Reach', lvl: 'Campaign', dest: 'keywords', what: 'Few people search for what this campaign targets, so it shows rarely.', why: 'Narrow keywords, a small area or exact match only.', steps: ['Add a few broader keywords people use for apartments in the area, in phrase match.', 'Keep negatives in place so the new keywords stay relevant.'] },
  /* ad groups */
  g_all_disapproved: { t: 'All ads disapproved', sev: 'critical', kind: 'Ads and policy', lvl: 'Ad group', dest: 'ads', what: 'Every ad in the ad group is disapproved, so the ad group shows nothing.', why: 'Each ad\'s policy reason is listed below it. For housing ads the usual ones are a landing page that did not load, a special that is not on the page, or wording Google reads as misleading.', steps: ['Open the ads and read the policy note on each one.', 'Fix the wording or the landing page and save. Saving sends it for review again.', 'If you think Google is wrong, use Appeal in Policy manager.', 'Add a new, compliant ad so the ad group runs while the others are reviewed.'] },
  g_all_limited: { t: 'All ads limited by policy', sev: 'high', kind: 'Ads and policy', lvl: 'Ad group', dest: 'ads', what: 'Every ad in the ad group is approved with limits, so it shows less often or not everywhere.', why: 'A policy such as trademarks or housing limits where and how often the ads show. The policy for each ad is listed below.', steps: ['Open the ads and read the policy note.', 'Remove the restricted wording, such as another company\'s brand name, and save.', 'Add one ad without the restricted wording so the ad group can show everywhere.'] },
  g_all_review: { t: 'All ads under review', sev: 'medium', kind: 'Ads and policy', lvl: 'Ad group', dest: 'ads', what: 'Every ad in the ad group is waiting for Google\'s review, so it does not show yet.', why: 'New and edited ads are reviewed, usually within one business day.', steps: ['Wait one business day.', 'If it takes more than two, check Policy manager or contact Google Ads support.'] },
  g_no_ads: { t: 'Ad group has no active ads', sev: 'critical', kind: 'Setup', lvl: 'Ad group', dest: 'ads', what: 'The ad group is on but has no active ads, so its keywords cannot show anything.', why: 'Ads were removed or paused and none replaced them.', steps: ['Open the ad group\'s ads.', 'Add a responsive search ad, or pause the ad group if it is not needed.'] },
  g_no_keywords: { t: 'Ad group has no active keywords', sev: 'critical', kind: 'Setup', lvl: 'Ad group', dest: 'keywords', what: 'The ad group is on but has no active keywords, so it cannot match searches.', why: 'Keywords were removed or paused.', steps: ['Open the ad group\'s keywords.', 'Add keywords, or pause the ad group.'] },
  g_ads_paused: { t: 'Every ad in the ad group is paused', sev: 'high', kind: 'Setup', lvl: 'Ad group', dest: 'ads', what: 'The ad group is on, but all of its ads are paused.', why: 'Ads were paused and not turned back on.', steps: ['Open the ads and turn on at least one approved ad, or pause the ad group.'] },
  g_kw_paused: { t: 'Every keyword in the ad group is paused', sev: 'high', kind: 'Setup', lvl: 'Ad group', dest: 'keywords', what: 'The ad group is on, but all of its keywords are paused.', why: 'Keywords were paused and not turned back on.', steps: ['Open the keywords and turn on the ones that should run, or pause the ad group.'] },
  g_incomplete: { t: 'Ad group incomplete', sev: 'high', kind: 'Setup', lvl: 'Ad group', dest: 'ads', what: 'Google says the ad group is missing something it needs to run.', why: 'Usually it is missing ads, keywords or a required setting for its type.', steps: ['Open the ad group and finish its setup.'] },
  g_low_activity: { t: 'Ad group paused for low activity', sev: 'low', kind: 'Setup', lvl: 'Ad group', dest: 'adgroups', what: 'Google paused the ad group because it had no impressions for a long time.', why: 'Google pauses ad groups with no activity for about 13 months.', steps: ['Turn it back on only if it is still needed, with refreshed keywords and ads.'] },
  /* ads */
  a_disapproved: { t: 'Ads disapproved', sev: 'high', kind: 'Ads and policy', lvl: 'Ad', dest: 'ads', what: 'These ads do not run. Other ads in the same ad group still run, so the ad group is not stopped.', why: 'Each ad\'s policy reason is listed. For housing ads the usual ones are a landing page that did not load, a special or price the page does not show, or wording Google reads as misleading.', steps: ['Open the ad and read the policy note.', 'Fix the wording or the landing page and save, which sends it for review again.', 'If you think Google is wrong, appeal it from Policy manager.', 'Or remove the ad if a better one already runs.'] },
  a_limited: { t: 'Ads limited by policy', sev: 'medium', kind: 'Ads and policy', lvl: 'Ad', dest: 'ads', what: 'These ads are approved but limited, so they show less often or not in every place.', why: 'Policies such as trademarks or housing limit them. The policy for each ad is listed.', steps: ['Open the ad and read the policy note.', 'Remove the restricted wording and save. The new version is reviewed again.'] },
  a_area: { t: 'Ads shown only in some locations', sev: 'low', kind: 'Ads and policy', lvl: 'Ad', dest: 'ads', what: 'These ads are approved only for some of the locations the campaign targets.', why: 'Rules in some places restrict the ad\'s content.', steps: ['Read the policy note on the ad.', 'Adjust the wording if the ad needs to show in every location.'] },
  a_poor: { t: 'Low quality ads', sev: 'medium', kind: 'Reach', lvl: 'Ad', dest: 'ads', what: 'Google limits these ads because it rates their quality as low.', why: 'Headlines that do not match the keywords, or a weak landing page experience.', steps: ['Rewrite headlines to match the main keywords in the ad group.', 'Make sure the landing page is fast and about the same thing as the ad.'] },
  a_review: { t: 'Ads under review', sev: 'low', kind: 'Ads and policy', lvl: 'Ad', dest: 'ads', what: 'These ads are waiting for Google\'s review and do not show yet.', why: 'New and edited ads are reviewed, usually within one business day.', steps: ['Wait one business day.', 'If one takes more than two, check it in Policy manager.'] },
  a_appeal: { t: 'Ads under appeal', sev: 'info', kind: 'Ads and policy', lvl: 'Ad', dest: 'policy', what: 'An appeal has been sent for these ads and Google is reviewing it.', why: 'Someone appealed a disapproval.', steps: ['Wait for Google\'s decision, shown in Policy manager.'] },
  /* keywords */
  k_disapproved: { t: 'Keywords disapproved', sev: 'high', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'Google disapproved these keywords, so they never trigger an ad.', why: 'The keyword itself breaks a policy, often a trademark or a restricted term.', steps: ['Open the keyword and hover the status for the policy.', 'Remove it, or replace it with wording that follows the policy.'] },
  k_restricted: { t: 'Keywords restricted by policy', sev: 'medium', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'These keywords are restricted by policy and cannot serve here.', why: 'The term is restricted for this kind of ad or this location.', steps: ['Hover the status for the policy.', 'Remove or replace the keyword.'] },
  k_negative: { t: 'Keywords blocked by a negative', sev: 'high', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'A negative keyword in the same campaign or ad group stops these keywords from ever showing.', why: 'Google calls this a negative keyword conflict. Usually a broad negative was added later.', steps: ['Hover the keyword\'s status to see which negative blocks it.', 'If the keyword should show, remove that negative or change it to exact match.', 'If the negative is right, pause the keyword.'] },
  k_rare: { t: 'Keywords with low search volume', sev: 'low', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'So few people search these keywords that Google rarely shows them.', why: 'Long or very specific keywords. They start showing again if searches pick up.', steps: ['No urgent fix. They cost nothing while inactive.', 'Pause the ones that will never be searched, to keep the list clean.', 'Cover the idea with a shorter phrase match keyword.'] },
  k_below_bid: { t: 'Keywords below first page bid', sev: 'medium', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'The bid is below what Google estimates is needed to show on the first page of results.', why: 'Manual bids that are too low, or a max CPC limit on the bid strategy.', steps: ['Compare each bid with the first page estimate listed.', 'Raise bids on keywords that bring leads, or let a smart bid strategy set them.'] },
  k_low_quality: { t: 'Keywords with low Quality Score', sev: 'medium', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'Google rates these keywords\' quality as low, so they show less and cost more.', why: 'The ad or landing page does not match the keyword closely enough.', steps: ['Move the keyword into an ad group whose ads use the same words.', 'Point it to the page that best answers the search, such as floor plans for floor plan searches.'] },
  k_review: { t: 'Keywords under review', sev: 'low', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'These keywords are waiting for Google\'s review.', why: 'New keywords and some edits are reviewed.', steps: ['Wait one business day.'] },
  k_low_activity: { t: 'Keywords paused for low activity', sev: 'low', kind: 'Keywords', lvl: 'Keyword', dest: 'keywords', what: 'Google paused these keywords because they had no impressions for a long time.', why: 'Google pauses long inactive keywords automatically.', steps: ['Leave them paused unless they matter, then turn them back on.'] },
  /* Performance Max */
  ag_disapproved: { t: 'Asset groups disapproved', sev: 'critical', kind: 'Assets', lvl: 'Asset group', dest: 'assetgroups', what: 'These Performance Max asset groups are disapproved and do not run.', why: 'One or more of their assets, or the final URL, breaks a policy.', steps: ['Open the asset group and look for assets marked Disapproved.', 'Replace those assets or fix the landing page, then save.', 'Check Policy manager for the exact policy.'] },
  ag_limited: { t: 'Asset groups limited by policy', sev: 'medium', kind: 'Assets', lvl: 'Asset group', dest: 'assetgroups', what: 'These asset groups run, but some assets are limited by policy.', why: 'An asset uses restricted wording or images.', steps: ['Open the asset group and find assets marked Limited.', 'Replace them with compliant ones.'] },
  ag_review: { t: 'Asset groups under review', sev: 'low', kind: 'Assets', lvl: 'Asset group', dest: 'assetgroups', what: 'These asset groups are waiting for Google\'s review.', why: 'New and edited asset groups are reviewed.', steps: ['Wait one business day.'] },
  /* assets */
  as_disapproved: { t: 'Assets disapproved', sev: 'medium', kind: 'Assets', lvl: 'Asset', dest: 'policy', what: 'These sitelinks, callouts, images or other assets are disapproved and never show with the ads.', why: 'The asset text or its link breaks a policy, often an offer the page does not show or a link that does not load.', steps: ['Open Policy manager and find the asset.', 'Edit the text or link, or replace the asset, then save.'] },
  as_limited: { t: 'Assets limited by policy', sev: 'low', kind: 'Assets', lvl: 'Asset', dest: 'policy', what: 'These assets are approved with limits, so they show less often.', why: 'Restricted wording such as a trademark.', steps: ['Open Policy manager and read the policy note.', 'Remove the restricted wording if the asset matters.'] },
  as_review: { t: 'Assets under review', sev: 'info', kind: 'Assets', lvl: 'Asset', dest: 'policy', what: 'These assets are waiting for Google\'s review.', why: 'New and edited assets are reviewed.', steps: ['Wait one business day.'] },
  /* account */
  b_used: { t: 'Account budget used up', sev: 'critical', kind: 'Budget', lvl: 'Account', dest: 'billing', what: 'The account budget (the approved spending limit for invoicing) is used up or has ended, so every campaign stops.', why: 'Accounts on monthly invoicing run on account budgets with an end date and a spending limit.', steps: ['Open Billing, Account budget.', 'Ask for a new account budget, or raise the limit or move the end date, through the person who manages invoicing.'] },
  b_ending: { t: 'Account budget ending soon', sev: 'high', kind: 'Budget', lvl: 'Account', dest: 'billing', what: 'The account budget ends soon or is almost used up. When it runs out, every campaign stops.', why: 'Account budgets have an end date and a spending limit.', steps: ['Open Billing, Account budget, and check the end date and what is left.', 'Arrange the next account budget before it runs out.'] }
};
/* campaign reasons to issue codes. Reasons about children (ads, keywords, asset groups) are shown at the child's level instead. */
var AI_ST_CAMP = {
  BUDGET_CONSTRAINED: 'c_budget', BUDGET_MISCONFIGURED: 'c_budget_bad', BIDDING_STRATEGY_LIMITED: 'c_bid_limited', BIDDING_STRATEGY_MISCONFIGURED: 'c_bid_bad', BIDDING_STRATEGY_CONSTRAINED: 'c_bid_constrained', BIDDING_STRATEGY_LEARNING: 'c_bid_learning',
  SEARCH_VOLUME_LIMITED: 'c_volume', CAMPAIGN_ENDED: 'c_ended', CAMPAIGN_PENDING: 'c_pending', CAMPAIGN_DRAFT: 'c_draft', NO_AD_GROUPS: 'c_no_adgroups', NO_ASSET_GROUPS: 'c_no_assetgroups', AD_GROUPS_PAUSED: 'c_adgroups_paused', ASSET_GROUPS_PAUSED: 'c_ag_paused',
  MISSING_LOCATION_TARGETING: 'c_location', MISSING_CALL_EXTENSION: 'c_call', CALL_EXTENSION_DISAPPROVED: 'c_call', CALL_EXTENSION_UNDER_REVIEW: 'c_call', MISSING_LEAD_FORM_EXTENSION: 'c_leadform', LEAD_FORM_EXTENSION_DISAPPROVED: 'c_leadform', LEAD_FORM_EXTENSION_UNDER_REVIEW: 'c_leadform',
  BOOKING_CANCELLED: 'c_booking', BOOKING_HOLD_EXPIRED: 'c_booking', BOOKING_HOLD_EXPIRING: 'c_booking', CAMPAIGN_NOT_BOOKED: 'c_booking', CAMPAIGN_GROUP_ALL_GROUP_BUDGETS_ENDED: 'c_group', CAMPAIGN_GROUP_PAUSED: 'c_group',
  APP_NOT_RELEASED: 'c_app', APP_PARTIALLY_RELEASED: 'c_app', NO_MOBILE_APPLICATION_AD_GROUP_CRITERIA: 'c_app',
  /* shown at a lower level when that level could be read, else at the campaign */
  HAS_ADS_DISAPPROVED: '>ads:a_disapproved', HAS_ADS_LIMITED_BY_POLICY: '>ads:a_limited', MOST_ADS_UNDER_REVIEW: '>ads:a_review', NO_AD_GROUP_ADS: '>adgroups:c_no_ads', AD_GROUP_ADS_PAUSED: '>adgroups:c_ads_paused', NO_KEYWORDS: '>adgroups:c_no_keywords', KEYWORDS_PAUSED: '>adgroups:c_kw_paused',
  HAS_ASSET_GROUPS_DISAPPROVED: '>assetgroups:ag_disapproved', HAS_ASSET_GROUPS_LIMITED_BY_POLICY: '>assetgroups:ag_limited', MOST_ASSET_GROUPS_UNDER_REVIEW: '>assetgroups:ag_review',
  CAMPAIGN_PAUSED: '', CAMPAIGN_REMOVED: '', UNSPECIFIED: '', UNKNOWN: ''
};
var AI_ST_AG = { NO_AD_GROUP_ADS: 'g_no_ads', NO_KEYWORDS: 'g_no_keywords', AD_GROUP_ADS_PAUSED: 'g_ads_paused', KEYWORDS_PAUSED: 'g_kw_paused', AD_GROUP_INCOMPLETE: 'g_incomplete', AD_GROUP_PAUSED_DUE_TO_LOW_ACTIVITY: 'g_low_activity' };
var AI_ST_AD = { AD_GROUP_AD_DISAPPROVED: 'a_disapproved', AD_GROUP_AD_APPROVED_LABELED: 'a_limited', AD_GROUP_AD_AREA_OF_INTEREST_ONLY: 'a_area', AD_GROUP_AD_POOR_QUALITY: 'a_poor', AD_GROUP_AD_UNDER_REVIEW: 'a_review', AD_GROUP_AD_UNDER_APPEAL: 'a_appeal' };
var AI_ST_KW = { AD_GROUP_CRITERION_DISAPPROVED: 'k_disapproved', AD_GROUP_CRITERION_RESTRICTED: 'k_restricted', AD_GROUP_CRITERION_NEGATIVE: 'k_negative', CAMPAIGN_CRITERION_NEGATIVE: 'k_negative', AD_GROUP_CRITERION_RARELY_SERVED: 'k_rare', AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID: 'k_below_bid', AD_GROUP_CRITERION_LOW_QUALITY: 'k_low_quality', AD_GROUP_CRITERION_UNDER_REVIEW: 'k_review', AD_GROUP_CRITERION_PENDING_REVIEW: 'k_review', AD_GROUP_CRITERION_PAUSED_DUE_TO_LOW_ACTIVITY: 'k_low_activity' };
var AI_ST_AGRP = { ASSET_GROUP_DISAPPROVED: 'ag_disapproved', ASSET_GROUP_LIMITED: 'ag_limited', ASSET_GROUP_UNDER_REVIEW: 'ag_review' };
var AI_ST_ASSET = { ASSET_DISAPPROVED: 'as_disapproved', ASSET_APPROVED_LABELED: 'as_limited', ASSET_UNDER_REVIEW: 'as_review' };
/* what holds a bid strategy back, in plain words, and the fix for that campaign */
var AI_ST_BID = {
  LIMITED_BY_BUDGET: ['Held back by the daily budget', 'Raise the budget, or lower the target so the strategy fits the budget.'],
  LIMITED_BY_CPC_BID_CEILING: ['Held back by its max CPC bid limit', 'Raise or remove the maximum CPC bid limit in the bid strategy.'],
  LIMITED_BY_CPC_BID_FLOOR: ['Held back by its min CPC bid limit', 'Lower or remove the minimum CPC bid limit.'],
  LIMITED_BY_DATA: ['Not enough conversion data yet', 'Wait for more conversions, or use Maximize conversions without a target until there are about 15 a month.'],
  LIMITED_BY_INVENTORY: ['Too few searches to bid on', 'Add relevant keywords or a wider radius around the community (no ZIP code targeting for housing).'],
  LIMITED_BY_LOW_PRIORITY_SPEND: ['Spend held back by lower priority traffic', 'Check the campaign\'s priority and network settings.'],
  LIMITED_BY_LOW_QUALITY: ['Held back by low ad quality', 'Improve headlines and landing pages for the main keywords.'],
  MULTIPLE_LIMITED: ['Limited for more than one reason', 'Open the bid strategy report in Google Ads for the full list.'],
  MISCONFIGURED_CONVERSION_TYPES: ['No conversion actions it can use', 'Make sure a primary conversion action such as a tour, call or form is set up and recording.'],
  MISCONFIGURED_CONVERSION_SETTINGS: ['Conversion settings do not fit this strategy', 'Check the campaign\'s conversion goals under Settings, Goals.'],
  MISCONFIGURED_SHARED_BUDGET: ['Shared budget does not fit this strategy', 'Give the campaign its own budget.'],
  MISCONFIGURED_STRATEGY_TYPE: ['Strategy type does not fit this campaign', 'Choose a bid strategy this campaign type supports.'],
  MISCONFIGURED_ZERO_ELIGIBILITY: ['Nothing in the campaign can run', 'Check that ads, keywords and ad groups are on and approved.'],
  MULTIPLE_MISCONFIGURED: ['Set up wrong in more than one way', 'Open the campaign\'s Bidding settings and check each part.'],
  LEARNING_NEW: ['New strategy, still learning', ''], LEARNING_SETTING_CHANGE: ['Learning after a setting change', ''], LEARNING_BUDGET_CHANGE: ['Learning after a budget change', ''],
  LEARNING_COMPOSITION_CHANGE: ['Learning after campaigns were added or removed', ''], LEARNING_CONVERSION_TYPE_CHANGE: ['Learning after conversion actions changed', ''], LEARNING_CONVERSION_SETTING_CHANGE: ['Learning after conversion settings changed', ''], MULTIPLE_LEARNING: ['Learning after several changes', '']
};
/* the policy behind a disapproval, in plain words, with the fix that usually works */
var AI_ST_POLICY = [
  [/DESTINATION_NOT_WORKING|DESTINATION_NOT_ACCESSIBLE|DESTINATION_ERROR|DESTINATION_NOT_CRAWLABLE|LINK_BROKEN/, 'The landing page did not load for Google. Open the final URL on a phone, fix it or point the ad to a page that loads, then save to resubmit.'],
  [/DESTINATION_MISMATCH|DISPLAY_URL/, 'The display URL and the final URL are on different domains. Use the community website for both.'],
  [/DESTINATION_EXPERIENCE|INSUFFICIENT_ORIGINAL_CONTENT|UNDER_CONSTRUCTION/, 'Google rates the landing page as a poor experience. Send the ad to a page with real content about the community.'],
  [/TRADEMARK/, 'Another company\'s brand name is in the text. Remove it, or ask the owner for authorization in Google Ads.'],
  [/MISLEAD|MISREPRESENT|UNRELIABLE|UNAVAILABLE_OFFER|UNAVAILABLE_PROMOTION|INACCURATE|CLAIM/, 'A claim or offer is not backed up on the landing page, for example a special that ended. Remove it or add it to the page.'],
  [/HOUSING|PERSONALIZED|DISCRIMINAT|FAIR_HOUSING/, 'Housing policy: describe the property, never the people. Remove wording about who the home is for.'],
  [/PHONE_NUMBER|PHONE/, 'Phone numbers are not allowed in ad text. Use a call asset instead.'],
  [/CAPITALIZATION|PUNCTUATION|SYMBOL|REPETITION|SPACING|GIMMICK|EDITORIAL|STYLE|SPELLING|GRAMMAR/, 'Editorial rules: remove extra capitals, repeated punctuation, symbols or repeated words.'],
  [/ADULT|ALCOHOL|GAMBLING|WEAPON|DRUG|HEALTH/, 'A restricted topic was detected. Read the policy note and remove the wording that triggers it.']
];
var AI_ST_BIDNAME = { MANUAL_CPC: 'Manual CPC', ENHANCED_CPC: 'Enhanced CPC', MAXIMIZE_CONVERSIONS: 'Maximize conversions', MAXIMIZE_CONVERSION_VALUE: 'Maximize conversion value', TARGET_CPA: 'Target CPA', TARGET_ROAS: 'Target ROAS', TARGET_SPEND: 'Maximize clicks', TARGET_IMPRESSION_SHARE: 'Target impression share', MANUAL_CPM: 'Manual CPM', MANUAL_CPV: 'Manual CPV', TARGET_CPM: 'Target CPM', TARGET_CPV: 'Target CPV', FIXED_CPM: 'Fixed CPM', COMMISSION: 'Commission', PERCENT_CPC: 'Percent CPC' };
var AI_ST_TYPE = { SEARCH: 'Search', PERFORMANCE_MAX: 'Performance Max', DISPLAY: 'Display', VIDEO: 'Video', DEMAND_GEN: 'Demand Gen', DISCOVERY: 'Demand Gen', LOCAL: 'Local', SMART: 'Smart', SHOPPING: 'Shopping', MULTI_CHANNEL: 'App', LOCAL_SERVICES: 'Local Services', HOTEL: 'Hotel', TRAVEL: 'Travel' };
var AI_ST_FIELD = { SITELINK: 'Sitelink', CALLOUT: 'Callout', CALL: 'Call asset', STRUCTURED_SNIPPET: 'Structured snippet', MARKETING_IMAGE: 'Image', SQUARE_MARKETING_IMAGE: 'Square image', PORTRAIT_MARKETING_IMAGE: 'Portrait image', LOGO: 'Logo', LANDSCAPE_LOGO: 'Landscape logo', BUSINESS_NAME: 'Business name', BUSINESS_LOGO: 'Business logo', HEADLINE: 'Headline', LONG_HEADLINE: 'Long headline', DESCRIPTION: 'Description', YOUTUBE_VIDEO: 'Video', LEAD_FORM: 'Lead form', PRICE: 'Price', PROMOTION: 'Promotion', AD_IMAGE: 'Image', MOBILE_APP: 'App link', HOTEL_CALLOUT: 'Callout', CALL_TO_ACTION_SELECTION: 'Call to action', LOCATION: 'Location' };
function aiStBidName_(v){ return AI_ST_BIDNAME[v] || pretty_(v); }
function aiStType_(v){ return AI_ST_TYPE[v] || pretty_(v); }
function aiStField_(v){ return AI_ST_FIELD[v] || pretty_(v); }
function aiStTopics_(v){
  if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = []; } }
  return (Array.isArray(v) ? v : []).map(function(t){ return String((t && (t.topic || t.type)) || ''); }).filter(function(x){ return x; });
}
function aiStTopicText_(raw){ return String(raw || '').replace(/_/g, ' ').toLowerCase().replace(/^./, function(c){ return c.toUpperCase(); }); }
function aiStPolicyTip_(topics){
  var s = topics.join(' ').toUpperCase(), out = [];
  AI_ST_POLICY.forEach(function(p){ if (p[0].test(s) && out.indexOf(p[1]) < 0) out.push(p[1]); });
  return out.length ? out.join(' ') : (topics.length ? 'Open the ad and read Google\'s policy note for ' + aiStTopicText_(topics[0]).toLowerCase() + '.' : '');
}
function aiStReasons_(v){
  if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = [v]; } }
  return (Array.isArray(v) ? v : []).map(function(x){ return String(x || ''); }).filter(function(x){ return x; });
}
function aiStSpecs_(W){
  var w = "segments.date BETWEEN '" + W.from + "' AND '" + W.to + "'", bad = "('NOT_ELIGIBLE', 'LIMITED', 'PENDING')";
  return [
    { id: 'camp', q: "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.primary_status, campaign.primary_status_reasons, campaign.bidding_strategy_type, campaign.bidding_strategy_system_status, campaign.bidding_strategy, campaign_budget.amount_micros, campaign_budget.explicitly_shared FROM campaign WHERE campaign.status = 'ENABLED'", must: true },
    { id: 'perf', q: 'SELECT campaign.id, metrics.cost_micros, metrics.conversions, metrics.impressions, metrics.clicks, metrics.search_budget_lost_impression_share FROM campaign WHERE ' + w + " AND campaign.status = 'ENABLED'" },
    { id: 'ag', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group.id, ad_group.name, ad_group.status, ad_group.primary_status, ad_group.primary_status_reasons FROM ad_group WHERE campaign.status = 'ENABLED' AND ad_group.status != 'REMOVED' AND ad_group.primary_status IN " + bad,
      q2: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group.id, ad_group.name, ad_group.status, ad_group.primary_status, ad_group.primary_status_reasons FROM ad_group WHERE campaign.status = 'ENABLED' AND ad_group.status != 'REMOVED'" },
    { id: 'ad', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad.name, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.final_urls, ad_group_ad.primary_status, ad_group_ad.primary_status_reasons, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status, ad_group_ad.policy_summary.policy_topic_entries FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND ad_group_ad.primary_status IN " + bad,
      q2: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.type, ad_group_ad.ad.name, ad_group_ad.ad.responsive_search_ad.headlines, ad_group_ad.ad.final_urls, ad_group_ad.policy_summary.approval_status, ad_group_ad.policy_summary.review_status, ad_group_ad.policy_summary.policy_topic_entries FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND ad_group_ad.policy_summary.approval_status IN ('DISAPPROVED', 'APPROVED_LIMITED', 'AREA_OF_INTEREST_ONLY')" },
    { id: 'adAll', q: "SELECT ad_group.id, ad_group_ad.primary_status FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED'" },
    { id: 'kw', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.bidding_strategy_type, ad_group.id, ad_group.name, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.primary_status, ad_group_criterion.primary_status_reasons, ad_group_criterion.quality_info.quality_score, ad_group_criterion.position_estimates.first_page_cpc_micros, ad_group_criterion.cpc_bid_micros FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.negative = FALSE AND ad_group_criterion.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND ad_group_criterion.primary_status IN " + bad + ' LIMIT 3000',
      q2: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.bidding_strategy_type, ad_group.id, ad_group.name, ad_group_criterion.criterion_id, ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, ad_group_criterion.primary_status, ad_group_criterion.primary_status_reasons, ad_group_criterion.quality_info.quality_score, ad_group_criterion.position_estimates.first_page_cpc_micros, ad_group_criterion.cpc_bid_micros FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.negative = FALSE AND ad_group_criterion.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' LIMIT 5000" },
    { id: 'agrp', q: "SELECT campaign.id, campaign.name, asset_group.id, asset_group.name, asset_group.status, asset_group.primary_status, asset_group.primary_status_reasons, asset_group.ad_strength FROM asset_group WHERE asset_group.status = 'ENABLED' AND campaign.status = 'ENABLED'" },
    { id: 'aCamp', lvl: 'campaign', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, asset.id, asset.type, asset.name, asset.sitelink_asset.link_text, asset.callout_asset.callout_text, asset.structured_snippet_asset.header, asset.text_asset.text, asset.policy_summary.approval_status, asset.policy_summary.policy_topic_entries, campaign_asset.field_type, campaign_asset.primary_status, campaign_asset.primary_status_reasons FROM campaign_asset WHERE campaign_asset.status = 'ENABLED' AND campaign.status = 'ENABLED' AND campaign_asset.primary_status IN " + bad },
    { id: 'aAg', lvl: 'adgroup', q: "SELECT campaign.id, campaign.name, campaign.advertising_channel_type, ad_group.id, ad_group.name, asset.id, asset.type, asset.name, asset.sitelink_asset.link_text, asset.callout_asset.callout_text, asset.structured_snippet_asset.header, asset.text_asset.text, asset.policy_summary.approval_status, asset.policy_summary.policy_topic_entries, ad_group_asset.field_type, ad_group_asset.primary_status, ad_group_asset.primary_status_reasons FROM ad_group_asset WHERE ad_group_asset.status = 'ENABLED' AND ad_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND ad_group_asset.primary_status IN " + bad },
    { id: 'aCust', lvl: 'customer', q: "SELECT asset.id, asset.type, asset.name, asset.sitelink_asset.link_text, asset.callout_asset.callout_text, asset.structured_snippet_asset.header, asset.text_asset.text, asset.policy_summary.approval_status, asset.policy_summary.policy_topic_entries, customer_asset.field_type, customer_asset.primary_status, customer_asset.primary_status_reasons FROM customer_asset WHERE customer_asset.status = 'ENABLED' AND customer_asset.primary_status IN " + bad },
    { id: 'aGrp', lvl: 'assetgroup', q: "SELECT campaign.id, campaign.name, asset_group.id, asset_group.name, asset.id, asset.type, asset.name, asset.text_asset.text, asset.policy_summary.approval_status, asset.policy_summary.policy_topic_entries, asset_group_asset.field_type, asset_group_asset.primary_status, asset_group_asset.primary_status_reasons FROM asset_group_asset WHERE asset_group_asset.status = 'ENABLED' AND asset_group.status = 'ENABLED' AND campaign.status = 'ENABLED' AND asset_group_asset.primary_status IN " + bad },
    { id: 'budget', q: "SELECT account_budget.id, account_budget.name, account_budget.status, account_budget.approved_start_date_time, account_budget.approved_end_date_time, account_budget.approved_end_time_type, account_budget.approved_spending_limit_micros, account_budget.approved_spending_limit_type, account_budget.amount_served_micros FROM account_budget WHERE account_budget.status = 'APPROVED'", quiet: true }
  ];
}
/* runs every status query for these accounts; a query that Google rejects is retried once in its simpler form */
function aiStatusPull_(accts){
  var y = aiAdd_(aiToday_(), -1), W = { from: aiAdd_(y, -6), to: y }, specs = aiStSpecs_(W), a = aiAds_(), jobs = [];
  /* asset checks fall back to the asset's own policy summary if the link status cannot be read */
  specs.forEach(function(sp){ if (sp.lvl && !sp.q2){ var link = { campaign: 'campaign_asset', adgroup: 'ad_group_asset', customer: 'customer_asset', assetgroup: 'asset_group_asset' }[sp.lvl]; sp.q2 = sp.q.replace(', ' + link + '.primary_status, ' + link + '.primary_status_reasons', '').replace(' AND ' + link + ".primary_status IN ('NOT_ELIGIBLE', 'LIMITED', 'PENDING')", " AND asset.policy_summary.approval_status IN ('DISAPPROVED', 'APPROVED_LIMITED', 'AREA_OF_INTEREST_ONLY')"); } });
  accts.forEach(function(x){ specs.forEach(function(sp){ jobs.push({ cid: x.id, q: sp.q, sp: sp, acct: x }); }); });
  var res = aiRun_(a.c, a.token, jobs), retry = [];
  res.forEach(function(r, i){ if (r.error && jobs[i].sp.q2) retry.push(i); });
  if (retry.length){ var res2 = aiRun_(a.c, a.token, retry.map(function(i){ return { cid: jobs[i].cid, q: jobs[i].sp.q2 }; })); retry.forEach(function(i, n){ res[i] = res2[n]; res[i].fallback = true; }); }
  var D = {}, failed = [];
  accts.forEach(function(x){ D[x.id] = {}; });
  res.forEach(function(r, i){ var j = jobs[i]; if (r.error){ D[j.acct.id][j.sp.id] = null; if (!j.sp.quiet) failed.push({ account: j.acct.name, accountId: j.acct.id, check: j.sp.id, error: r.error }); } else D[j.acct.id][j.sp.id] = r.rows; });
  return { D: D, failed: failed, range: W };
}
function aiStatusAccount_(acct, d){
  var items = [], seen = {}, camps = {}, N = function(r, f){ return aiN_(r, f); };
  function add(code, o){
    var c = AI_ST[code]; if (!c) return;
    o.c = code; o.sev = o.sev || c.sev; o.acct = acct.name; o.acctId = acct.id; o.lvl = c.lvl;
    o.k = 'st:' + code + ':' + acct.id + ':' + (o.eid || o.campId || '0');
    if (seen[o.k]) return; seen[o.k] = 1;
    var cm = camps[o.campId]; if (cm){ o.camp = o.camp || cm.name; o.ctype = o.ctype || cm.type; o.cs = cm.primary; o.spend7 = cm.cost; o.conv7 = cm.conv; }
    o.link = aiStLink_(acct.id, o.dest || c.dest, o.campId, o.agId); o.ll = (AI_ST_DEST[o.dest || c.dest] || AI_ST_DEST.campaign)[1];
    ['name', 'det', 'tip'].forEach(function(k){ if (o[k]) o[k] = aiNoDash_(o[k]); });
    delete o.dest; delete o.eid; delete o.topics; delete o.code;
    items.push(o);
  }
  /* campaigns */
  var perf = {}; (d.perf || []).forEach(function(r){ perf[aiS_(r, 'campaign.id')] = { cost: N(r, 'metrics.cost_micros'), conv: N(r, 'metrics.conversions'), lostB: N(r, 'metrics.search_budget_lost_impression_share'), clicks: N(r, 'metrics.clicks') }; });
  (d.camp || []).forEach(function(r){
    var id = aiS_(r, 'campaign.id'), p = perf[id] || { cost: 0, conv: 0, lostB: 0 };
    camps[id] = { id: id, name: aiS_(r, 'campaign.name'), type: aiS_(r, 'campaign.advertising_channel_type'), primary: aiS_(r, 'campaign.primary_status'), reasons: aiStReasons_(aiPick_(r, 'campaign.primary_status_reasons')), bidType: aiS_(r, 'campaign.bidding_strategy_type'), bidSys: aiS_(r, 'campaign.bidding_strategy_system_status'), portfolio: !!aiS_(r, 'campaign.bidding_strategy'), budget: N(r, 'campaign_budget.amount_micros'), shared: !!aiPick_(r, 'campaign_budget.explicitly_shared'), cost: aiR2_(p.cost), conv: aiR2_(p.conv), lostB: p.lostB };
  });
  var have = { ads: !!d.ad, adgroups: !!d.ag, assetgroups: !!d.agrp };
  Object.keys(camps).forEach(function(id){
    var cm = camps[id], codes = [];
    cm.reasons.forEach(function(rsn){
      var m = AI_ST_CAMP[rsn];
      if (m === undefined){ codes.push(['c_other', rsn]); return; }
      if (!m) return;
      if (m.charAt(0) === '>'){ var part = m.slice(1).split(':'); if (!have[part[0]] && !(part[0] === 'ads' && have.adgroups)) codes.push([part[1], rsn, 1]); return; }
      codes.push([m, rsn]);
    });
    /* the bid strategy can be limited or wrong without the campaign saying so */
    var sys = cm.bidSys;
    if (/^LIMITED_BY_(?!BUDGET)/.test(sys) || sys === 'MULTIPLE_LIMITED'){ if (!codes.some(function(x){ return x[0] === 'c_bid_limited'; })) codes.push(['c_bid_limited', '']); }
    if (/^MISCONFIGURED/.test(sys) || sys === 'MULTIPLE_MISCONFIGURED'){ if (!codes.some(function(x){ return x[0] === 'c_bid_bad'; })) codes.push(['c_bid_bad', '']); }
    if (sys === 'LIMITED_BY_BUDGET' && !codes.some(function(x){ return x[0] === 'c_budget'; })) codes.push(['c_budget', '']);
    /* limited by budget already explains a bid strategy held back by budget */
    if (sys === 'LIMITED_BY_BUDGET' && codes.some(function(x){ return x[0] === 'c_budget'; })) codes = codes.filter(function(x){ return x[0] !== 'c_bid_limited'; });
    /* a campaign that is not running with no reason, or only reasons shown at a lower level */
    if (!codes.length && !cm.reasons.length && cm.primary === 'NOT_ELIGIBLE') codes.push(['c_not_eligible', '']);
    if (!codes.length && !cm.reasons.length && cm.primary === 'MISCONFIGURED') codes.push(['c_bid_bad', '']);
    codes.forEach(function(x){
      var code = x[0], o = { campId: id, name: cm.name, eid: id };
      if (code === 'c_other'){ o.det = 'Google says: ' + pretty_(x[1] || cm.primary); o.eid = id + '~' + (x[1] || cm.primary); }
      if (x[2]){ o.det = 'Google reports this for the campaign: ' + pretty_(x[1]).toLowerCase() + '. The details could not be read, so open the campaign to see which ones.'; }
      if (code === 'c_budget'){
        var need = cm.lostB > 0.02 && cm.lostB < 0.95 ? cm.budget / (1 - cm.lostB) : 0;
        o.det = aiMoney_(cm.budget) + ' a day' + (cm.shared ? ' (shared budget)' : '') + (cm.lostB ? '. Missed ' + aiPct_(cm.lostB) + ' of searches to budget in the last 7 days' : '') + '. ' + aiFmt_(cm.conv, 'num') + ' conversions on ' + aiMoney_(cm.cost) + ' in 7 days.';
        if (need) o.tip = 'Roughly ' + aiMoney_(need) + ' a day would cover the searches it misses (an estimate from lost impression share).';
        o.sev = cm.conv >= 1 ? 'high' : 'medium';
        o.metric = cm.lostB ? aiPct_(cm.lostB) + ' lost' : '';
      }
      if (code === 'c_bid_limited' || code === 'c_bid_bad' || code === 'c_bid_learning' || code === 'c_bid_constrained'){
        var b = AI_ST_BID[sys] || null;
        o.det = aiStBidName_(cm.bidType) + (cm.portfolio ? ' (portfolio strategy)' : '') + (b ? ': ' + b[0].charAt(0).toLowerCase() + b[0].slice(1) + '.' : '.');
        if (b && b[1]) o.tip = b[1];
        if (cm.portfolio && code !== 'c_bid_learning') o.dest = 'bidstrategies';
        if (code === 'c_bid_bad' && (cm.primary === 'NOT_ELIGIBLE' || cm.primary === 'MISCONFIGURED')) o.sev = 'critical';
        if (/CONVERSION/.test(sys) && code === 'c_bid_bad') o.dest = 'conversions';
      }
      if (code === 'c_not_eligible' || code === 'c_no_adgroups' || code === 'c_no_assetgroups' || code === 'c_no_ads' || code === 'c_no_keywords' || code === 'c_location') o.det = (o.det ? o.det + ' ' : '') + aiMoney_(cm.budget) + ' a day budget sits unused.';
      if (code === 'c_ended' || code === 'c_draft' || code === 'c_pending') o.det = aiStType_(cm.type) + ' campaign, ' + aiMoney_(cm.budget) + ' a day budget.';
      if (code === 'c_volume') o.det = aiFmt_(perf[id] ? perf[id].clicks : 0, 'int') + ' clicks in the last 7 days.';
      add(code, o);
    });
  });
  /* ad groups */
  var agInfo = {};
  (d.adAll || []).forEach(function(r){ var g = aiS_(r, 'ad_group.id'), e = agInfo[g] = agInfo[g] || { n: 0, ok: 0, lim: 0, dis: 0, rev: 0 }; var ps = aiS_(r, 'ad_group_ad.primary_status'); e.n++; if (ps === 'ELIGIBLE') e.ok++; else if (ps === 'LIMITED') e.lim++; else if (ps === 'NOT_ELIGIBLE') e.dis++; else if (ps === 'PENDING') e.rev++; });
  var agRows = {}, stopped = {};
  (d.ag || []).forEach(function(r){
    var ps = aiS_(r, 'ad_group.primary_status'); if (ps === 'ELIGIBLE' || ps === 'PAUSED' || ps === 'REMOVED') return;
    var gid = aiS_(r, 'ad_group.id'), cid = aiS_(r, 'campaign.id'), reasons = aiStReasons_(aiPick_(r, 'ad_group.primary_status_reasons')), st = aiS_(r, 'ad_group.status');
    if (st !== 'ENABLED' && reasons.indexOf('AD_GROUP_PAUSED_DUE_TO_LOW_ACTIVITY') < 0) return;
    agRows[gid] = { id: gid, name: aiS_(r, 'ad_group.name'), campId: cid, camp: aiS_(r, 'campaign.name'), type: aiS_(r, 'campaign.advertising_channel_type'), primary: ps, reasons: reasons, subs: [] };
    reasons.forEach(function(rsn){
      var code = AI_ST_AG[rsn];
      if (code === 'g_no_keywords' && aiS_(r, 'campaign.advertising_channel_type') !== 'SEARCH') return;
      if (code){ add(code, { campId: cid, agId: gid, eid: gid, name: agRows[gid].name, camp: agRows[gid].camp }); if (/^g_no_|_paused$/.test(code)) stopped[gid] = 1; }
    });
  });
  /* ads: grouped under the ad group when every ad there has the same problem */
  var adsBy = {};
  (d.ad || []).forEach(function(r){
    var ps = aiS_(r, 'ad_group_ad.primary_status'), reasons = aiStReasons_(aiPick_(r, 'ad_group_ad.primary_status_reasons')), appr = aiS_(r, 'ad_group_ad.policy_summary.approval_status');
    if (ps === 'ELIGIBLE' && !/DISAPPROVED|APPROVED_LIMITED|AREA_OF_INTEREST_ONLY/.test(appr)) return;
    if (!reasons.length){ if (appr === 'DISAPPROVED') reasons = ['AD_GROUP_AD_DISAPPROVED']; else if (appr === 'APPROVED_LIMITED') reasons = ['AD_GROUP_AD_APPROVED_LABELED']; else if (appr === 'AREA_OF_INTEREST_ONLY') reasons = ['AD_GROUP_AD_AREA_OF_INTEREST_ONLY']; }
    var code = null; ['AD_GROUP_AD_DISAPPROVED', 'AD_GROUP_AD_APPROVED_LABELED', 'AD_GROUP_AD_AREA_OF_INTEREST_ONLY', 'AD_GROUP_AD_POOR_QUALITY', 'AD_GROUP_AD_UNDER_APPEAL', 'AD_GROUP_AD_UNDER_REVIEW'].some(function(x){ if (reasons.indexOf(x) > -1){ code = AI_ST_AD[x]; return true; } return false; });
    if (!code) return;
    var hl = aiPick_(r, 'ad_group_ad.ad.responsive_search_ad.headlines') || [], h1 = (hl[0] && hl[0].text) || aiS_(r, 'ad_group_ad.ad.name') || pretty_(aiS_(r, 'ad_group_ad.ad.type')) || 'Ad';
    var topics = aiStTopics_(aiPick_(r, 'ad_group_ad.policy_summary.policy_topic_entries')), gid = aiS_(r, 'ad_group.id');
    var url = (aiPick_(r, 'ad_group_ad.ad.final_urls') || [])[0] || '';
    var o = { code: code, campId: aiS_(r, 'campaign.id'), camp: aiS_(r, 'campaign.name'), ctype: aiS_(r, 'campaign.advertising_channel_type'), agId: gid, ag: aiS_(r, 'ad_group.name'), eid: gid + '~' + aiS_(r, 'ad_group_ad.ad.id'), name: aiClean_(h1, 90), topics: topics.map(aiStTopicText_), url: aiClean_(url, 200) };
    if (topics.length) o.tip = aiStPolicyTip_(topics);
    o.det = topics.length ? 'Policy: ' + o.topics.join(', ') + '.' : (code === 'a_review' ? 'Waiting for review.' : '');
    /* the landing page only matters when the policy is about it */
    if (!/DESTINATION|LINK|LANDING/.test(topics.join(' ').toUpperCase()) || !/^https?:\/\//i.test(o.url)) delete o.url;
    (adsBy[gid] = adsBy[gid] || []).push(o);
  });
  Object.keys(adsBy).forEach(function(gid){
    var list = adsBy[gid], inf = agInfo[gid] || null, dis = list.filter(function(o){ return o.code === 'a_disapproved'; }), lim = list.filter(function(o){ return o.code === 'a_limited'; }), rev = list.filter(function(o){ return o.code === 'a_review'; });
    var total = inf ? inf.n : 0, rolled = {};
    function roll(code, arr){
      if (!arr.length || !total || arr.length < total) return false;
      var f = arr[0], tips = [], tps = [];
      arr.forEach(function(o){ if (o.tip && tips.indexOf(o.tip) < 0) tips.push(o.tip); o.topics.forEach(function(t){ if (tps.indexOf(t) < 0) tps.push(t); }); rolled[o.eid] = 1; });
      var lp = ''; arr.some(function(o){ if (o.url){ lp = o.url; return true; } return false; });
      add(code, { campId: f.campId, camp: f.camp, ctype: f.ctype, agId: gid, eid: gid, name: f.ag, url: lp, det: arr.length + (arr.length === 1 ? ' ad' : ' ads') + (tps.length ? '. Policy: ' + tps.join(', ') + '.' : '.'), tip: tips.join(' '), sub: arr.map(function(o){ return [o.name, o.topics.join(', ') || (code === 'g_all_review' ? 'Under review' : ''), aiStLink_(acct.id, 'ads', o.campId, gid)]; }) });
      return true;
    }
    roll('g_all_disapproved', dis);
    if (inf && inf.ok === 0 && lim.length && lim.length === inf.lim){ total = lim.length; roll('g_all_limited', lim); total = inf.n; }
    roll('g_all_review', rev);
    list.forEach(function(o){ if (rolled[o.eid]) return; var c = o.code; delete o.code; add(c, o); });
  });
  /* ad groups Google reports as having bad ads, where the ads themselves could not be read */
  if (!d.ad) Object.keys(agRows).forEach(function(gid){
    var g = agRows[gid];
    {
      if (g.primary === 'NOT_ELIGIBLE' && g.reasons.indexOf('HAS_ADS_DISAPPROVED') > -1) add('g_all_disapproved', { campId: g.campId, camp: g.camp, agId: gid, eid: gid, name: g.name, det: 'Google reports the ads in this ad group as disapproved.' });
      else if (g.reasons.indexOf('HAS_ADS_LIMITED_BY_POLICY') > -1) add('a_limited', { campId: g.campId, camp: g.camp, agId: gid, eid: gid, name: g.name, det: 'Google reports some ads here as limited by policy.' });
    }
  });
  /* keywords */
  (d.kw || []).forEach(function(r){
    var ps = aiS_(r, 'ad_group_criterion.primary_status'); if (ps === 'ELIGIBLE' || ps === 'PAUSED' || ps === 'REMOVED') return;
    var reasons = aiStReasons_(aiPick_(r, 'ad_group_criterion.primary_status_reasons')), gid = aiS_(r, 'ad_group.id'), cid = aiS_(r, 'campaign.id');
    if (stopped[gid]) return;
    var code = null; ['CAMPAIGN_CRITERION_NEGATIVE', 'AD_GROUP_CRITERION_NEGATIVE', 'AD_GROUP_CRITERION_DISAPPROVED', 'AD_GROUP_CRITERION_RESTRICTED', 'AD_GROUP_CRITERION_BELOW_FIRST_PAGE_BID', 'AD_GROUP_CRITERION_LOW_QUALITY', 'AD_GROUP_CRITERION_RARELY_SERVED', 'AD_GROUP_CRITERION_UNDER_REVIEW', 'AD_GROUP_CRITERION_PENDING_REVIEW', 'AD_GROUP_CRITERION_PAUSED_DUE_TO_LOW_ACTIVITY'].some(function(x){ if (reasons.indexOf(x) > -1){ code = AI_ST_KW[x]; return true; } return false; });
    if (!code) return;
    var mt = aiS_(r, 'ad_group_criterion.keyword.match_type'), kt = aiS_(r, 'ad_group_criterion.keyword.text'), qs = N(r, 'ad_group_criterion.quality_info.quality_score'), fp = N(r, 'ad_group_criterion.position_estimates.first_page_cpc_micros'), bid = N(r, 'ad_group_criterion.cpc_bid_micros');
    var o = { campId: cid, camp: aiS_(r, 'campaign.name'), ctype: aiS_(r, 'campaign.advertising_channel_type'), agId: gid, ag: aiS_(r, 'ad_group.name'), eid: gid + '~' + aiS_(r, 'ad_group_criterion.criterion_id'), name: kt + (mt ? ' (' + mt.toLowerCase() + ')' : '') };
    if (code === 'k_below_bid') o.det = (fp ? 'First page bid about ' + aiMoney_(fp) : 'First page bid not shown') + (bid ? ', current bid ' + aiMoney_(bid) : '') + (/MANUAL/.test(aiS_(r, 'campaign.bidding_strategy_type')) ? '' : '. The bid strategy sets bids here, so check its max CPC limit') + '.';
    if (code === 'k_low_quality') o.det = qs ? 'Quality Score ' + qs + ' out of 10.' : 'Quality Score is low.';
    if (code === 'k_negative') o.det = 'A negative keyword ' + (reasons.indexOf('CAMPAIGN_CRITERION_NEGATIVE') > -1 ? 'in the campaign or a shared negative list' : 'in the ad group') + ' blocks it.';
    add(code, o);
  });
  /* Performance Max asset groups */
  (d.agrp || []).forEach(function(r){
    var ps = aiS_(r, 'asset_group.primary_status'); if (ps === 'ELIGIBLE' || ps === 'PAUSED' || ps === 'REMOVED') return;
    var reasons = aiStReasons_(aiPick_(r, 'asset_group.primary_status_reasons')), code = null;
    ['ASSET_GROUP_DISAPPROVED', 'ASSET_GROUP_LIMITED', 'ASSET_GROUP_UNDER_REVIEW'].some(function(x){ if (reasons.indexOf(x) > -1){ code = AI_ST_AGRP[x]; return true; } return false; });
    if (!code && ps === 'NOT_ELIGIBLE') code = 'ag_disapproved';
    if (!code) return;
    var strength = aiS_(r, 'asset_group.ad_strength');
    add(code, { campId: aiS_(r, 'campaign.id'), camp: aiS_(r, 'campaign.name'), ctype: 'PERFORMANCE_MAX', eid: aiS_(r, 'asset_group.id'), name: aiS_(r, 'asset_group.name'), det: strength && strength !== 'UNSPECIFIED' && strength !== 'UNKNOWN' ? 'Ad strength: ' + pretty_(strength).toLowerCase() + '.' : '' });
  });
  /* assets at every level */
  [['aCamp', 'campaign_asset', 'Campaign'], ['aAg', 'ad_group_asset', 'Ad group'], ['aCust', 'customer_asset', 'Account'], ['aGrp', 'asset_group_asset', 'Asset group']].forEach(function(spec){
    (d[spec[0]] || []).forEach(function(r){
      var ps = aiS_(r, spec[1] + '.primary_status'); if (ps === 'ELIGIBLE' || ps === 'PAUSED' || ps === 'REMOVED') return;
      var reasons = aiStReasons_(aiPick_(r, spec[1] + '.primary_status_reasons')), code = null, appr = aiS_(r, 'asset.policy_summary.approval_status');
      if (!reasons.length){ if (appr === 'DISAPPROVED') reasons = ['ASSET_DISAPPROVED']; else if (appr === 'APPROVED_LIMITED' || appr === 'AREA_OF_INTEREST_ONLY') reasons = ['ASSET_APPROVED_LABELED']; }
      ['ASSET_DISAPPROVED', 'ASSET_APPROVED_LABELED', 'ASSET_UNDER_REVIEW'].some(function(x){ if (reasons.indexOf(x) > -1){ code = AI_ST_ASSET[x]; return true; } return false; });
      if (!code) return;
      var type = aiS_(r, 'asset.type'), field = aiS_(r, spec[1] + '.field_type'), text = aiS_(r, 'asset.sitelink_asset.link_text') || aiS_(r, 'asset.callout_asset.callout_text') || aiS_(r, 'asset.structured_snippet_asset.header') || aiS_(r, 'asset.text_asset.text') || aiS_(r, 'asset.name');
      var topics = aiStTopics_(aiPick_(r, 'asset.policy_summary.policy_topic_entries')).map(aiStTopicText_);
      var where = spec[2] === 'Account' ? 'Account level' : (spec[2] === 'Asset group' ? 'Asset group ' + aiS_(r, 'asset_group.name') : (spec[2] === 'Ad group' ? 'Ad group ' + aiS_(r, 'ad_group.name') : 'Campaign level'));
      var o = { campId: aiS_(r, 'campaign.id'), camp: aiS_(r, 'campaign.name'), ctype: aiS_(r, 'campaign.advertising_channel_type') || (spec[1] === 'asset_group_asset' ? 'PERFORMANCE_MAX' : ''), agId: aiS_(r, 'ad_group.id'), ag: aiS_(r, 'ad_group.name'), eid: spec[0] + '~' + (aiS_(r, 'campaign.id') || '0') + '~' + (aiS_(r, 'ad_group.id') || aiS_(r, 'asset_group.id') || '0') + '~' + aiS_(r, 'asset.id') + '~' + field,
        name: aiStField_(field || type) + (text ? ': ' + aiClean_(text, 80) : ''), det: where + (topics.length ? '. Policy: ' + topics.join(', ') + '.' : '.'), where: spec[2] };
      if (topics.length) o.tip = aiStPolicyTip_(aiStTopics_(aiPick_(r, 'asset.policy_summary.policy_topic_entries')));
      add(code, o);
    });
  });
  /* the account budget, for accounts on monthly invoicing */
  if (d.budget && d.budget.length){
    var now = Date.now(), cur = null, last = null;
    d.budget.forEach(function(r){
      var st = Date.parse(String(aiS_(r, 'account_budget.approved_start_date_time')).replace(' ', 'T')) || 0, endS = aiS_(r, 'account_budget.approved_end_date_time'), en = endS ? Date.parse(endS.replace(' ', 'T')) : Infinity;
      var b = { name: aiS_(r, 'account_budget.name') || 'Account budget', start: st, end: en, endText: endS ? aiDateText_(endS.slice(0, 10), true) : '', limit: aiS_(r, 'account_budget.approved_spending_limit_type') === 'INFINITE' ? 0 : N(r, 'account_budget.approved_spending_limit_micros'), served: N(r, 'account_budget.amount_served_micros') };
      if (st <= now && en > now){ if (!cur || b.end < cur.end) cur = b; }
      if (en <= now && (!last || en > last.end)) last = b;
    });
    var spentAny = Object.keys(camps).some(function(k){ return camps[k].cost > 0; });
    if (cur){
      var daysLeft = cur.end === Infinity ? 999 : Math.ceil((cur.end - now) / 864e5), share = cur.limit ? cur.served / cur.limit : 0;
      if (share >= 0.98) add('b_used', { eid: 'budget', name: cur.name, det: aiMoney_(cur.served) + ' of ' + aiMoney_(cur.limit) + ' used' + (cur.endText ? ', ends ' + cur.endText : '') + '.' });
      else if (daysLeft <= 7 || share >= 0.9) add('b_ending', { eid: 'budget', name: cur.name, det: (daysLeft <= 7 ? 'Ends ' + cur.endText + ', in ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') : 'Ends ' + (cur.endText || 'with no end date')) + (cur.limit ? '. ' + aiMoney_(cur.served) + ' of ' + aiMoney_(cur.limit) + ' used (' + aiPct_(share) + ')' : '') + '.', sev: daysLeft <= 3 || share >= 0.95 ? 'critical' : 'high' });
    } else if (last && now - last.end < 60 * 864e5 && !spentAny) add('b_used', { eid: 'budget', name: last.name, det: 'Ended ' + last.endText + ', and no new account budget has started.' });
  }
  items.forEach(function(o){ if (o.sev === 'high' && o.cs === 'NOT_ELIGIBLE' && /^[gak]_|^ag_/.test(o.c) && o.c !== 'k_rare') o.sev = 'critical'; });
  var list = Object.keys(camps).map(function(k){ return camps[k]; });
  var summary = { account: acct.name, accountId: acct.id, campaigns: list.length, notRunning: list.filter(function(c){ return c.primary === 'NOT_ELIGIBLE' || c.primary === 'MISCONFIGURED'; }).length, limited: list.filter(function(c){ return c.primary === 'LIMITED'; }).length, learning: list.filter(function(c){ return c.primary === 'LEARNING'; }).length, ended: list.filter(function(c){ return c.primary === 'ENDED'; }).length, eligible: list.filter(function(c){ return c.primary === 'ELIGIBLE'; }).length, spend7: aiR2_(list.reduce(function(s, c){ return s + c.cost; }, 0)), notRunningCamps: list.filter(function(c){ return c.primary === 'NOT_ELIGIBLE' || c.primary === 'MISCONFIGURED'; }).map(function(c){ return c.name; }) };
  return { items: items, summary: summary };
}
/* the catalog the page shows, without the lookup tables */
function aiStCatalog_(){ var out = {}; Object.keys(AI_ST).forEach(function(k){ var c = AI_ST[k]; out[k] = { t: c.t, sev: c.sev, kind: c.kind, lvl: c.lvl, what: c.what, why: c.why, steps: c.steps, dest: c.dest }; }); return out; }
/* runs the check for every account (or one), saves it, and works out what is new and what got fixed */
function aiStatusRun_(onlyId){
  var all = aiAccounts_(false), accts = onlyId ? all.filter(function(a){ return a.id === onlyId; }) : all;
  if (onlyId && !accts.length) throw new Error('Unknown account.');
  var prev = aiStoreGet_('status', null); if (prev && prev.v !== AI_STATUS_V) prev = null;
  if (onlyId && !prev) { accts = all; onlyId = ''; }
  var pull = aiStatusPull_(accts), items = [], sums = [];
  accts.forEach(function(x){ var o = aiStatusAccount_(x, pull.D[x.id]); items = items.concat(o.items); sums.push(o.summary); });
  if (onlyId){
    items = prev.items.filter(function(i){ return i.acctId !== onlyId; }).concat(items);
    sums = prev.summary.filter(function(s){ return s.accountId !== onlyId; }).concat(sums).sort(function(a, b){ return a.account.localeCompare(b.account); });
    pull.failed = (prev.failed || []).filter(function(f){ return f.accountId !== onlyId; }).concat(pull.failed);
  }
  items.sort(function(p, q){ return AI_STATUS_SEV[p.sev] - AI_STATUS_SEV[q.sev] || (q.spend7 || 0) - (p.spend7 || 0); });
  /* history: when each problem was first seen, and what is gone since the last check */
  var h = aiStoreGet_('stathist', { seen: {} }), now = Date.now(), cur = {}, firstCheck = !h.lastAt;
  items.forEach(function(i){ cur[i.k] = 1; var e = h.seen[i.k]; if (!e) e = h.seen[i.k] = { first: now, fresh: !firstCheck }; e.last = now; e.t = AI_ST[i.c].t; e.name = i.name; e.acct = i.acct; e.acctId = i.acctId; e.camp = i.camp || ''; i.first = e.first; i.isNew = !!e.fresh && e.first === now; });
  var scope = function(k){ return !onlyId || k.split(':')[2] === onlyId; };
  var fixed = (h.lastKeys || []).filter(function(k){ return !cur[k] && scope(k); }).map(function(k){ var e = h.seen[k] || {}; return { k: k, t: e.t || '', name: e.name || '', acct: e.acct || '', acctId: e.acctId || '', camp: e.camp || '', first: e.first || 0, at: now }; });
  var keepOld = (h.fixed || []).filter(function(f){ return !cur[f.k] && now - f.at < 7 * 864e5 && !fixed.some(function(x){ return x.k === f.k; }); });
  h.fixed = fixed.concat(keepOld).slice(0, 150);
  Object.keys(h.seen).forEach(function(k){ if (!cur[k] && h.seen[k].last < now - 30 * 864e5) delete h.seen[k]; });
  h.prevAt = h.lastAt || 0; h.lastAt = now; h.lastKeys = Object.keys(cur);
  aiStorePut_('stathist', h);
  var atText = Utilities.formatDate(new Date(), AI_TZ, "MMM d 'at' h:mm a") + ' Central';
  var out = { v: AI_STATUS_V, at: now, atText: atText, fullAt: onlyId ? (prev.fullAt || prev.at) : now, fullAtText: onlyId ? (prev.fullAtText || prev.atText) : atText, day: aiToday_(), items: items, summary: sums, failed: pull.failed.slice(0, 40), fixed: h.fixed, prevAt: h.prevAt, firstCheck: firstCheck, range: { from: pull.range.from, to: pull.range.to }, accounts: all.length,
    partial: onlyId ? ((accts[0] || {}).name || 'One account') + ' checked again ' + Utilities.formatDate(new Date(), AI_TZ, "'at' h:mm a") : '' };
  aiStorePut_('status', out);
  return out;
}
function aiStatusHidden_(){ var h = aiStoreGet_('stathide', {}), now = Date.now(), out = {}; Object.keys(h).forEach(function(k){ if (h[k] && h[k].until > now) out[k] = h[k]; }); return out; }
/** Status page: the last check straight away, so the page paints at once */
function apiStatusCached(){
  if (!aiCanUse_()) return { denied: true };
  var s = aiStoreGet_('status', null); if (s && s.v !== AI_STATUS_V) s = null;
  return { ok: true, status: aiBinCopy_(s, 'items', 'status'), catalog: aiStCatalog_(), hidden: aiStatusHidden_(), stale: !s || Date.now() - (s.fullAt || s.at) > 3 * 3600000 };
}
/** Status page: check every account now, or just one account after a fix */
function apiStatus(force, acctId){
  if (!aiCanUse_()) return { denied: true };
  try {
    var s = aiStoreGet_('status', null); if (s && s.v !== AI_STATUS_V) s = null;
    var id = aiDigits_(acctId);
    var out = !force && !id && s && Date.now() - (s.fullAt || s.at) < 20 * 60000 ? s : aiStatusRun_(id.length === 10 ? id : '');
    aiEnsureDaily_();
    return { ok: true, status: aiBinCopy_(out, 'items', 'status'), catalog: aiStCatalog_(), hidden: aiStatusHidden_() };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Hide one item for a while (for example a campaign that ended on purpose). Shared with the team. */
function apiStatusHide(key, days){
  if (!aiCanUse_()) return { denied: true };
  key = String(key || ''); if (!/^st:[a-z_]+:\d+:[A-Za-z0-9~_]+$/.test(key)) return { error: 'Unknown item.' };
  var h = aiStoreGet_('stathide', {}), n = Number(days) || 0;
  if (n > 0) h[key] = { until: Date.now() + Math.min(n, 90) * 864e5, by: aiViewer_(), at: Date.now() }; else delete h[key];
  Object.keys(h).forEach(function(k){ if (!h[k] || h[k].until < Date.now()) delete h[k]; });
  aiStorePut_('stathide', h);
  return { ok: true, hidden: aiStatusHidden_() };
}
function aiDailyStatus(){ return aiStatusRun_(''); }
/* the daily runs for Status and Changes are added on their own once a daily hour is set */
function aiEnsureDaily_(){
  try {
    var h = aiAuditCfg_().hour; if (!h) return;
    var have = {}; ScriptApp.getProjectTriggers().forEach(function(t){ have[t.getHandlerFunction()] = 1; });
    if (!have.aiDailyStatus) ScriptApp.newTrigger('aiDailyStatus').timeBased().everyDays(1).atHour(h).nearMinute(50).inTimezone(AI_TZ).create();
    if (!have.aiDailyChanges) ScriptApp.newTrigger('aiDailyChanges').timeBased().everyDays(1).atHour(h).nearMinute(15).inTimezone(AI_TZ).create();
  } catch (e) {}
}

/* ============================== Bin ============================== */
/* Admins can remove an item from Alerts, Status, Audit or Changes. It disappears for everyone, Claude included,
   and waits in the Bin, which only the owner sees on the Admin page. The owner can put it back, or delete it
   for good. A deleted change record is erased; an issue Google still reports shows again at the next check. */
var AI_BIN_SRC = { alerts: 'Alerts', status: 'Status', audit: 'Audit', changes: 'Changes' };
function aiBin_(){ return aiStoreGet_('bin', {}); }
function aiBinKeys_(src){ var b = aiBin_(), out = {}; Object.keys(b).forEach(function(k){ if (b[k].src === src) out[b[k].key] = 1; }); return out; }
function aiBinCount_(){ return Object.keys(aiBin_()).length; }
function aiBinCopy_(o, field, src){
  if (!o || !o[field]) return o;
  var bin = aiBinKeys_(src), c = {}; Object.keys(o).forEach(function(k){ c[k] = o[k]; });
  c[field] = o[field].filter(function(x){ return !bin[x.key || x.k]; });
  return c;
}
/** Remove one or more items: they go to the Bin. Admins only. */
function apiBinAdd(src, list){
  if (!aiIsAdmin_()) return { error: 'Only admins can remove items.' };
  if (!AI_BIN_SRC[src]) return { error: 'Unknown page.' };
  list = (Array.isArray(list) ? list : [list]).slice(0, 500);
  var b = aiBin_(), me = aiViewer_(), now = Date.now(), n = 0;
  list.forEach(function(it){
    it = it || {}; var key = aiClean_(it.key, 200); if (!key) return;
    b[src + '|' + key] = { src: src, key: key, title: aiNoDash_(aiClean_(it.title, 200)), account: aiClean_(it.account, 120), accountId: aiDigits_(it.accountId).slice(0, 10), detail: aiNoDash_(aiClean_(it.detail, 400)), at: now, by: me };
    n++;
  });
  aiStorePut_('bin', b);
  return { ok: true, removed: n, count: aiIsOwner_() ? Object.keys(b).length : null };
}
/* is the item still there in the latest data? */
function aiBinLive_(){
  var live = { alerts: {}, status: {}, audit: {}, changes: {} };
  try { var al = aiStoreGet_('alerts', {}); ['w30', 'w60', 'w90'].forEach(function(w){ ((al[w] || {}).items || []).forEach(function(x){ live.alerts[x.key] = 1; }); }); } catch (e) {}
  try { (((aiStoreGet_('status', null) || {}).items) || []).forEach(function(x){ live.status[x.k] = 1; }); } catch (e) {}
  try { ((aiAuditLatest_() || {}).findings || []).forEach(function(x){ live.audit[x.key] = 1; }); } catch (e) {}
  try { var ch = aiStoreGet_('chlog', null); if (ch && ch.sets) Object.keys(ch.sets).forEach(function(id){ live.changes[id] = 1; }); } catch (e) {}
  return live;
}
/** The Bin, for the owner */
function apiBin(){
  if (!aiIsOwner_()) return { denied: true };
  var b = aiBin_(), live = aiBinLive_(), names = aiNames_();
  var items = Object.keys(b).map(function(id){ var x = b[id]; return { id: id, src: x.src, from: AI_BIN_SRC[x.src] || x.src, key: x.key, title: x.title, account: x.account, detail: x.detail, at: x.at, by: x.by ? (names[x.by] || x.by.split('@')[0]) : '', live: !!(live[x.src] || {})[x.key] }; }).sort(function(p, q){ return q.at - p.at; });
  return { ok: true, items: items };
}
/** Put items back for everyone */
function apiBinRestore(ids){
  if (!aiIsOwner_()) return { denied: true };
  var b = aiBin_(); (Array.isArray(ids) ? ids : [ids]).forEach(function(id){ delete b[String(id)]; });
  aiStorePut_('bin', b);
  var r = apiBin(); r.restored = true; return r;
}
/** Delete for good. A change record is erased from the saved history. */
function apiBinDelete(ids){
  if (!aiIsOwner_()) return { denied: true };
  var b = aiBin_(), ch = null, now = Date.now();
  (Array.isArray(ids) ? ids : [ids]).forEach(function(id){
    id = String(id); var x = b[id]; if (!x) return;
    if (x.src === 'changes'){ if (!ch) ch = aiStoreGet_('chlog', null); if (ch && ch.sets){ delete ch.sets[x.key]; ch.gone = ch.gone || {}; ch.gone[x.key] = now; } }
    delete b[id];
  });
  if (ch) aiStorePut_('chlog', ch);
  aiStorePut_('bin', b);
  var r = apiBin(); r.deleted = true; return r;
}

/* ============================== Changes ============================== */
/* Every change made in Google Ads, what it changed (before and after), and what it did to results.
   Google's API keeps change details for 30 days, so each check saves them; the history grows from the first check.
   Each change is measured on what it touched (ad group, campaign or account) against a comparison group that did
   not change (the rest of the account, or the other accounts), over equal windows of whole weeks, so a busy
   season does not get the credit. Who made a change is never read. */
var AI_CH_V = 3;
AI_ALERT_ISSUE.change_hurt = 'Changes that may have hurt results';
var AI_CH_WIN = 14, AI_CH_MIN = 7, AI_CH_DELAY = 3, AI_CH_LEARN = 7, AI_CH_KEEP_DAYS = 730;
var AI_CH_CATS = ['Budget', 'Bidding', 'Bids', 'Keywords', 'Negatives', 'Ads', 'Assets', 'Targeting', 'Status', 'Structure', 'Settings', 'Other'];
var AI_CH_SENS = /location|geo|proximity|ageRange|gender|parental|income|userList|audience|userInterest|customAudience|combinedAudience|lifeEvent/i;
function aiChJson_(v){ if (typeof v === 'string'){ try { return JSON.parse(v); } catch (e) { return {}; } } return v || {}; }
function aiChMoney_(v){ return v === undefined || v === null || v === '' ? '' : aiMoney_(Number(v) / 1e6); }
function aiChOnOff_(v){ return v === true ? 'On' : (v === false ? 'Off' : ''); }
function aiChStatus_(s){ return { ENABLED: 'On', PAUSED: 'Paused', REMOVED: 'Removed' }[s] || (s ? pretty_(s) : ''); }
function aiChLines_(x, f){ var v = aiPick_(x, f); return (Array.isArray(v) ? v : []).map(function(h){ return String((h && h.text) || ''); }).filter(function(t){ return t; }); }
function aiChAd_(x){ return x && x.ad ? x.ad : (x || {}); }
/* what changed, as before and after pairs; nothing about who the ads reach is ever shown */
function aiChDiff_(type, op, o, n, fields){
  var out = [], norm = fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); });
  function has(x){ return norm.some(function(f){ return f.indexOf(x) > -1; }); }
  function push(f, a, b, an, bn){ if (a === b && op === 'UPDATE') return; out.push({ f: f, a: a === undefined || a === null ? '' : String(a), b: b === undefined || b === null ? '' : String(b), an: an, bn: bn }); }
  if (AI_CH_SENS.test(JSON.stringify(o) + JSON.stringify(n) + fields.join(','))) return out;
  var kw = aiPick_(n, 'keyword.text') || aiPick_(o, 'keyword.text');
  if (op === 'CREATE' || op === 'REMOVE'){
    var src = op === 'CREATE' ? n : o, mt = aiPick_(src, 'keyword.match_type');
    if (kw) push(aiPick_(src, 'negative') ? 'Negative keyword' : 'Keyword', op === 'CREATE' ? '' : kw + (mt ? ' (' + String(mt).toLowerCase() + ')' : ''), op === 'CREATE' ? kw + (mt ? ' (' + String(mt).toLowerCase() + ')' : '') : '');
    else if (type === 'CAMPAIGN_BUDGET' && aiPick_(n, 'amount_micros')) push('Daily budget', '', aiChMoney_(aiPick_(n, 'amount_micros')), null, Number(aiPick_(n, 'amount_micros')) / 1e6);
    else if ((type === 'AD_GROUP_AD' || type === 'AD') && op === 'CREATE'){ var ad = aiChAd_(n), hl = aiChLines_(ad, 'responsive_search_ad.headlines'); if (hl.length) push('Headlines', '', hl.slice(0, 15).join(' | ')); var fu = (aiPick_(ad, 'final_urls') || [])[0]; if (fu) push('Final URL', '', fu); }
    else if (aiPick_(src, 'name')) push(op === 'CREATE' ? 'Created' : 'Removed', op === 'CREATE' ? '' : aiPick_(src, 'name'), op === 'CREATE' ? aiPick_(src, 'name') : '');
    return out;
  }
  if (has('status')) push('Status', aiChStatus_(aiPick_(o, 'status')), aiChStatus_(aiPick_(n, 'status')));
  if (has('amountmicros')){ var a0 = aiPick_(o, 'amount_micros'), a1 = aiPick_(n, 'amount_micros'); push('Daily budget', aiChMoney_(a0), aiChMoney_(a1), a0 ? Number(a0) / 1e6 : null, a1 ? Number(a1) / 1e6 : null); }
  if (has('biddingstrategytype')) push('Bid strategy', aiStBidName_(aiPick_(o, 'bidding_strategy_type')), aiStBidName_(aiPick_(n, 'bidding_strategy_type')));
  if (has('targetcpamicros')){ var tc = function(x){ return aiPick_(x, 'target_cpa.target_cpa_micros') || aiPick_(x, 'maximize_conversions.target_cpa_micros'); }; push('Target CPA', aiChMoney_(tc(o)) || 'None', aiChMoney_(tc(n)) || 'None', tc(o) ? Number(tc(o)) / 1e6 : null, tc(n) ? Number(tc(n)) / 1e6 : null); }
  if (has('targetroas')){ var tr = function(x){ var v = aiPick_(x, 'target_roas.target_roas') || aiPick_(x, 'maximize_conversion_value.target_roas'); return v ? Math.round(Number(v) * 100) + '%' : 'None'; }; push('Target ROAS', tr(o), tr(n)); }
  if (has('cpcbidceiling')) push('Max CPC limit', aiChMoney_(aiPick_(o, 'maximize_clicks.cpc_bid_ceiling_micros') || aiPick_(o, 'target_spend.cpc_bid_ceiling_micros')) || 'None', aiChMoney_(aiPick_(n, 'maximize_clicks.cpc_bid_ceiling_micros') || aiPick_(n, 'target_spend.cpc_bid_ceiling_micros')) || 'None');
  if (has('cpcbidmicros')) push('Max CPC' + (kw ? ' for "' + kw + '"' : ''), aiChMoney_(aiPick_(o, 'cpc_bid_micros')) || 'None', aiChMoney_(aiPick_(n, 'cpc_bid_micros')) || 'None', Number(aiPick_(o, 'cpc_bid_micros') || 0) / 1e6, Number(aiPick_(n, 'cpc_bid_micros') || 0) / 1e6);
  if (has('matchtype')) push('Match type', String(aiPick_(o, 'keyword.match_type') || '').toLowerCase(), String(aiPick_(n, 'keyword.match_type') || '').toLowerCase());
  if (has('targetsearchnetwork')) push('Search partners', aiChOnOff_(aiPick_(o, 'network_settings.target_search_network')), aiChOnOff_(aiPick_(n, 'network_settings.target_search_network')));
  if (has('targetcontentnetwork')) push('Display Network', aiChOnOff_(aiPick_(o, 'network_settings.target_content_network')), aiChOnOff_(aiPick_(n, 'network_settings.target_content_network')));
  if (has('finalurls')){ var u0 = (aiPick_(aiChAd_(o), 'final_urls') || aiPick_(o, 'final_urls') || [])[0], u1 = (aiPick_(aiChAd_(n), 'final_urls') || aiPick_(n, 'final_urls') || [])[0]; push('Final URL', u0 || '', u1 || ''); }
  ['headlines', 'descriptions'].forEach(function(part){
    if (!has(part)) return;
    var x0 = aiChLines_(aiChAd_(o), 'responsive_search_ad.' + part), x1 = aiChLines_(aiChAd_(n), 'responsive_search_ad.' + part);
    var gone = x0.filter(function(t){ return x1.indexOf(t) < 0; }), added = x1.filter(function(t){ return x0.indexOf(t) < 0; });
    if (gone.length || added.length) push(part === 'headlines' ? 'Headlines' : 'Descriptions', gone.join(' | ') || 'Nothing removed', added.join(' | ') || 'Nothing added');
  });
  if (has('name') && !out.length) push('Name', aiPick_(o, 'name'), aiPick_(n, 'name'));
  if (has('bidmodifier')) push('Bid adjustment', aiPick_(o, 'bid_modifier') ? Math.round((Number(aiPick_(o, 'bid_modifier')) - 1) * 100) + '%' : 'None', aiPick_(n, 'bid_modifier') ? Math.round((Number(aiPick_(n, 'bid_modifier')) - 1) * 100) + '%' : 'None');
  return out;
}
/* the kind of change, for filters and for what to expect from it */
function aiChCat_(type, op, o, n, fields, diff){
  var f = fields.join(',').toLowerCase().replace(/_/g, ''), kw = aiPick_(n, 'keyword.text') || aiPick_(o, 'keyword.text'), neg = aiPick_(n, 'negative') || aiPick_(o, 'negative');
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
var AI_CH_LANG = { '1000': 'English', '1001': 'German', '1002': 'French', '1003': 'Spanish', '1004': 'Italian', '1005': 'Japanese', '1009': 'Danish', '1010': 'Dutch', '1012': 'Korean', '1014': 'Portuguese', '1017': 'Chinese (simplified)', '1018': 'Chinese (traditional)', '1019': 'Arabic', '1023': 'Hindi', '1031': 'Russian', '1040': 'Vietnamese', '1042': 'Tagalog' };
var AI_CH_DAY = { MONDAY: 'Monday', TUESDAY: 'Tuesday', WEDNESDAY: 'Wednesday', THURSDAY: 'Thursday', FRIDAY: 'Friday', SATURDAY: 'Saturday', SUNDAY: 'Sunday' };
var AI_CH_DEVICE = { '30000': 'Computers', '30001': 'Mobile phones', '30002': 'Tablets', '30004': 'TV screens' };
var AI_CH_DEVTYPE = { DESKTOP: 'Computers', MOBILE: 'Mobile phones', TABLET: 'Tablets', CONNECTED_TV: 'TV screens', OTHER: 'Other devices' };
var AI_CH_ASSET = {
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
var AI_CH_ASSET_LVL = { CUSTOMER_ASSET: 'account', CAMPAIGN_ASSET: 'campaign', AD_GROUP_ASSET: 'ad group', ASSET_GROUP_ASSET: 'asset group', ASSET_SET_ASSET: 'asset set', ASSET: '' };
var AI_CH_LOCOPT = { PRESENCE: 'People in your locations', PRESENCE_OR_INTEREST: 'People in or interested in your locations', SEARCH_INTEREST: 'People searching for your locations' };
function aiChHour_(h, m){ h = Number(h) || 0; var mm = { ZERO: '00', FIFTEEN: '15', THIRTY: '30', FORTY_FIVE: '45' }[m] || '00'; return (h % 12 === 0 ? 12 : h % 12) + ':' + mm + (h < 12 || h === 24 ? ' AM' : ' PM'); }
function aiChRnIds_(rn){ return (String(rn || '').split('/').pop() || '').split('~'); }
function aiChVal_(v){ return v !== undefined && v !== null && v !== ''; }
function aiChPctMod_(x){ return aiChVal_(x) ? (Number(x) >= 1 ? '+' : '') + Math.round((Number(x) - 1) * 100) + '%' : ''; }
function aiChField_(f){ return String(f || '').split('.').pop().replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, function(c){ return c.toUpperCase(); }); }

/* one change event, before it is described */
function aiChParse_(r){
  var type = aiS_(r, 'change_event.change_resource_type'), op = aiS_(r, 'change_event.resource_change_operation'), key = AI_CHANGE_KEY[type] || aiCamel_(String(type || '').toLowerCase());
  var oldR = aiChJson_(aiPick_(r, 'change_event.old_resource')), newR = aiChJson_(aiPick_(r, 'change_event.new_resource'));
  var fields = String(aiPick_(r, 'change_event.changed_fields') || '').split(',').map(function(f){ return f.trim(); }).filter(function(f){ return f; });
  var at = aiS_(r, 'change_event.change_date_time'), ct = aiS_(r, 'change_event.client_type');
  var campId = (/campaigns\/(\d+)/.exec(aiS_(r, 'change_event.campaign')) || [])[1] || '', agId = (/adGroups\/(\d+)/.exec(aiS_(r, 'change_event.ad_group')) || [])[1] || '';
  return { at: at.slice(0, 19), day: at.slice(0, 10), type: type, op: op, o: (key && oldR[key]) || {}, n: (key && newR[key]) || {}, fields: fields, rn: aiS_(r, 'change_event.change_resource_name'),
    campId: campId, agId: /^(CAMPAIGN|CAMPAIGN_BUDGET|CUSTOMER_ASSET|CAMPAIGN_ASSET|CAMPAIGN_CRITERION|CAMPAIGN_ASSET_SET|CAMPAIGN_BID_MODIFIER)$/.test(type) ? '' : agId,
    auto: ct === 'GOOGLE_ADS_RECOMMENDATIONS_SUBSCRIPTION' || ct === 'INTERNAL_TOOL', rec: ct === 'GOOGLE_ADS_RECOMMENDATIONS', raw: r };
}
/* the asset behind an asset link, as a resource name */
function aiChAssetRn_(e, cid){
  if (!(e.type in AI_CH_ASSET_LVL)) return '';
  if (e.type === 'ASSET') return e.rn;
  var a = aiPick_(e.n, 'asset') || aiPick_(e.o, 'asset'); if (a) return String(a);
  var ids = aiChRnIds_(e.rn), id = e.type === 'CUSTOMER_ASSET' ? ids[0] : ids[1];
  var c = cid || ((/customers\/(\d+)/.exec(e.rn) || [])[1] || '');
  return aiIdOk_(id) && c ? 'customers/' + c + '/assets/' + id : '';
}
function aiChAssetFt_(e, asset){
  var ids = aiChRnIds_(e.rn), ft = aiPick_(e.n, 'field_type') || aiPick_(e.o, 'field_type');
  if (!ft) ft = e.type === 'CUSTOMER_ASSET' ? ids[1] : (/^(CAMPAIGN|AD_GROUP|ASSET_GROUP)_ASSET$/.test(e.type) ? ids[2] : '');
  if (!ft || !AI_CH_ASSET[ft]) ft = aiPick_(asset, 'type') || aiPick_(e.n, 'type') || aiPick_(e.o, 'type') || ft || '';
  return String(ft || '');
}
function aiChAssetLabel_(x){
  if (!x) return '';
  var v = aiPick_(x, 'sitelink_asset.link_text') || aiPick_(x, 'callout_asset.callout_text') || aiPick_(x, 'text_asset.text') || aiPick_(x, 'call_asset.phone_number') || aiPick_(x, 'lead_form_asset.headline') || aiPick_(x, 'promotion_asset.promotion_target') || aiPick_(x, 'youtube_video_asset.youtube_video_title');
  if (v) return String(v);
  var sh = aiPick_(x, 'structured_snippet_asset.header'); if (sh) return sh + ': ' + [].concat(aiPick_(x, 'structured_snippet_asset.values') || []).slice(0, 6).join(', ');
  var w = aiPick_(x, 'image_asset.full_size.width_pixels'), h = aiPick_(x, 'image_asset.full_size.height_pixels');
  if (w && h) return (aiPick_(x, 'name') ? aiPick_(x, 'name') + ', ' : 'Image, ') + w + ' by ' + h;
  if (aiPick_(x, 'youtube_video_asset.youtube_video_id')) return 'YouTube video ' + aiPick_(x, 'youtube_video_asset.youtube_video_id');
  return aiPick_(x, 'name') ? String(aiPick_(x, 'name')) : '';
}

/* look up every item that changed, by its ID; a failed lookup retries with fewer fields */
function aiChLookup_(a, acct, events){
  var L = { cc: {}, agc: {}, asset: {}, ad: {}, adId: {}, ag: {}, bm: {}, aset: {}, geo: {} }, cid = acct.id;
  var want = { cc: {}, agc: {}, asset: {}, ad: {}, adId: {}, ag: {}, bm: {}, aset: {} };
  events.forEach(function(e){
    var ids = aiChRnIds_(e.rn);
    if (e.type === 'CAMPAIGN_CRITERION' && e.rn) want.cc[e.rn] = 1;
    else if (e.type === 'AD_GROUP_CRITERION' && e.rn) want.agc[e.rn] = 1;
    else if (e.type === 'AD_GROUP_AD' && e.rn) want.ad[e.rn] = 1;
    else if (e.type === 'AD' && aiIdOk_(ids[0])) want.adId[ids[0]] = 1;
    else if (e.type === 'AD_GROUP_BID_MODIFIER' && e.rn) want.bm[e.rn] = 1;
    else if (e.type === 'CAMPAIGN_ASSET_SET' && aiIdOk_(ids[1])) want.aset['customers/' + cid + '/assetSets/' + ids[1]] = 1;
    else if (e.type === 'ASSET_SET' && e.rn) want.aset[e.rn] = 1;
    var arn = aiChAssetRn_(e, cid); if (arn) want.asset[arn] = 1;
    if (e.agId && aiIdOk_(e.agId)) want.ag[e.agId] = 1;
  });
  var P = function(pre, list){ return list.map(function(f){ return pre + '.' + f; }).join(', '); };
  var specs = [
    ['cc', 'campaign_criterion', 'campaign_criterion.resource_name', true, [
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'bid_modifier', 'keyword.text', 'keyword.match_type', 'location.geo_target_constant', 'language.language_constant', 'ad_schedule.day_of_week', 'ad_schedule.start_hour', 'ad_schedule.start_minute', 'ad_schedule.end_hour', 'ad_schedule.end_minute', 'proximity.radius', 'proximity.radius_units', 'proximity.address.city_name', 'device.type', 'placement.url', 'content_label.type', 'ip_block.ip_address', 'mobile_application.name', 'youtube_channel.channel_id', 'youtube_video.video_id', 'topic.path', 'webpage.criterion_name', 'keyword_theme.free_form_keyword_theme', 'negative_keyword_list.shared_set']),
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'keyword.text', 'keyword.match_type', 'location.geo_target_constant', 'language.language_constant', 'device.type', 'placement.url']),
      P('campaign_criterion', ['resource_name', 'criterion_id', 'type', 'negative'])]],
    ['agc', 'ad_group_criterion', 'ad_group_criterion.resource_name', true, [
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'bid_modifier', 'keyword.text', 'keyword.match_type', 'placement.url', 'youtube_channel.channel_id', 'youtube_video.video_id', 'topic.path', 'mobile_application.name', 'webpage.criterion_name']),
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative', 'status', 'keyword.text', 'keyword.match_type']),
      P('ad_group_criterion', ['resource_name', 'criterion_id', 'type', 'negative'])]],
    ['asset', 'asset', 'asset.resource_name', true, [
      P('asset', ['resource_name', 'id', 'name', 'type', 'final_urls', 'sitelink_asset.link_text', 'sitelink_asset.description1', 'sitelink_asset.description2', 'callout_asset.callout_text', 'text_asset.text', 'structured_snippet_asset.header', 'structured_snippet_asset.values', 'call_asset.phone_number', 'youtube_video_asset.youtube_video_title', 'youtube_video_asset.youtube_video_id', 'lead_form_asset.headline', 'promotion_asset.promotion_target', 'image_asset.full_size.width_pixels', 'image_asset.full_size.height_pixels']),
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
  var pending = [];
  specs.forEach(function(sp){
    var list = Object.keys(want[sp[0]]).slice(0, 600);
    for (var i = 0; i < list.length; i += 150) pending.push({ sp: sp, part: list.slice(i, i + 150), t: 0 });
  });
  function q(p){ return 'SELECT ' + p.sp[4][p.t] + ' FROM ' + p.sp[1] + ' WHERE ' + p.sp[2] + ' IN (' + (p.sp[3] ? "'" + p.part.join("', '") + "'" : p.part.join(', ')) + ')'; }
  function take(kind, row){
    if (kind === 'cc') L.cc[aiS_(row, 'campaign_criterion.resource_name')] = row.campaignCriterion;
    else if (kind === 'agc') L.agc[aiS_(row, 'ad_group_criterion.resource_name')] = row.adGroupCriterion;
    else if (kind === 'asset') L.asset[aiS_(row, 'asset.resource_name')] = row.asset;
    else if (kind === 'ad' || kind === 'adId'){ L.ad[aiS_(row, 'ad_group_ad.resource_name')] = row.adGroupAd; L.adId[aiS_(row, 'ad_group_ad.ad.id')] = row.adGroupAd; }
    else if (kind === 'ag') L.ag[aiS_(row, 'ad_group.id')] = aiS_(row, 'ad_group.name');
    else if (kind === 'bm') L.bm[aiS_(row, 'ad_group_bid_modifier.resource_name')] = row.adGroupBidModifier;
    else if (kind === 'aset') L.aset[aiS_(row, 'asset_set.resource_name')] = row.assetSet;
  }
  try {
    for (var round = 0; round < 3 && pending.length; round++){
      var res = aiRun_(a.c, a.token, pending.map(function(p){ return { cid: cid, q: q(p) }; })), next = [];
      res.forEach(function(r, i){
        var p = pending[i];
        if (r.error){ if (p.t + 1 < p.sp[4].length) next.push({ sp: p.sp, part: p.part, t: p.t + 1 }); return; }
        (r.rows || []).forEach(function(row){ take(p.sp[0], row); });
      });
      pending = next;
    }
  } catch (err) {}
  /* places: named from Google's own list, including removed ones found by their ID */
  var geo = {};
  events.forEach(function(e){ var g = e.type === 'CAMPAIGN_CRITERION' ? aiChCritGeo_(e, L) : ''; if (g) geo[g] = 1; });
  var gl = Object.keys(geo).slice(0, 600);
  if (gl.length){
    try {
      var gj = []; for (var j = 0; j < gl.length; j += 150) gj.push({ cid: cid, q: "SELECT geo_target_constant.resource_name, geo_target_constant.canonical_name, geo_target_constant.name, geo_target_constant.target_type FROM geo_target_constant WHERE geo_target_constant.resource_name IN ('" + gl.slice(j, j + 150).map(function(id){ return 'geoTargetConstants/' + id; }).join("', '") + "')" });
      aiRun_(a.c, a.token, gj).forEach(function(r){ (r.rows || []).forEach(function(g){
        var id = aiS_(g, 'geo_target_constant.resource_name').replace(/\D/g, ''), ty = aiS_(g, 'geo_target_constant.target_type');
        L.geo[id] = { name: String(aiS_(g, 'geo_target_constant.canonical_name') || aiS_(g, 'geo_target_constant.name')).split(',').join(', '), type: ty, zip: /postal/i.test(ty) };
      }); });
    } catch (err) {}
  }
  return L;
}
/* the place ID of a location setting; a setting Google says nothing about is tried as a place by its own ID */
function aiChCritGeo_(e, L){
  var live = L.cc[e.rn] || {}, src = e.op === 'REMOVE' ? e.o : e.n;
  var g = aiPick_(src, 'location.geo_target_constant') || aiPick_(e.o, 'location.geo_target_constant') || aiPick_(live, 'location.geo_target_constant');
  if (g) return String(g).replace(/\D/g, '');
  var crit = aiChRnIds_(e.rn)[1] || '', type = aiPick_(live, 'type') || aiPick_(src, 'type');
  if (type && type !== 'LOCATION') return '';
  var known = ['keyword', 'language', 'adSchedule', 'proximity', 'device', 'placement', 'userList', 'userInterest', 'ageRange', 'gender', 'parentalStatus', 'incomeRange', 'contentLabel', 'ipBlock', 'topic', 'webpage', 'youtubeChannel', 'youtubeVideo', 'mobileApplication', 'keywordTheme', 'negativeKeywordList', 'customAudience', 'combinedAudience', 'audience'];
  var any = known.some(function(k){ return src[k] || e.o[k] || live[k]; }) || /keyword|language|schedule|proximity|device|placement|audience|userlist|age|gender|parental|income/i.test(e.fields.join(','));
  if (any || !aiIdOk_(crit) || AI_CH_DEVICE[crit] || AI_CH_LANG[crit]) return '';
  return crit;
}

/* plain meaning of one before and after row */
function aiChMean_(f, a, b){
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
function aiChCritMean_(kind, op, neg, st){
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
function aiChCritDesc_(e, L){
  var live = (e.type === 'CAMPAIGN_CRITERION' ? L.cc : L.agc)[e.rn] || {}, src = e.op === 'REMOVE' ? e.o : e.n;
  function g(p){ var v = aiPick_(src, p); if (!aiChVal_(v)) v = aiPick_(e.o, p); if (!aiChVal_(v)) v = aiPick_(live, p); return v; }
  var crit = String(g('criterion_id') || aiChRnIds_(e.rn)[1] || ''), neg = !!g('negative'), type = String(g('type') || ''), fl = e.fields.join(',');
  function is(t, path, re){ return type === t || (path && aiChVal_(g(path))) || (re && re.test(fl)); }
  var kind = '', val = '', fh = false, kw = '';
  if (is('KEYWORD', 'keyword.text', /keyword\.(text|matchType)/)){ kind = 'Keyword'; kw = g('keyword.text') || ''; var mt = g('keyword.match_type'); val = kw ? '"' + kw + '"' + (mt ? ' (' + String(mt).toLowerCase() + ')' : '') : 'Keyword ' + crit; }
  else if (is('LOCATION', 'location', /(^|,)location\./) || (e.type === 'CAMPAIGN_CRITERION' && L.geo[aiChCritGeo_(e, L)])){ kind = 'Location'; var byId = !type && !aiChVal_(g('location')), gid = aiChCritGeo_(e, L) || String(g('location.geo_target_constant') || '').replace(/\D/g, ''); var gi = L.geo[gid]; val = gi ? gi.name + ' (' + (gi.zip ? 'ZIP code, housing ads must not target ZIP codes' : pretty_(gi.type).toLowerCase()) + (byId ? ', matched by its ID' : '') + ')' : 'Place ' + gid; if (gi && gi.zip) fh = true; }
  else if (is('PROXIMITY', 'proximity', /proximity/)){ kind = 'Radius'; var rad = g('proximity.radius'); val = (rad ? rad + ' ' + String(g('proximity.radius_units') || 'MILES').toLowerCase() : 'A radius') + (g('proximity.address.city_name') ? ' around ' + g('proximity.address.city_name') : ''); }
  else if (is('LANGUAGE', 'language', /(^|,)language/) || (!type && AI_CH_LANG[crit] && e.type === 'CAMPAIGN_CRITERION')){ kind = 'Language'; var lid = String(g('language.language_constant') || crit).replace(/\D/g, ''); val = AI_CH_LANG[lid] || 'Language ' + lid; }
  else if (is('AD_SCHEDULE', 'ad_schedule', /adSchedule/)){ kind = 'Ad schedule'; val = g('ad_schedule.day_of_week') ? (AI_CH_DAY[g('ad_schedule.day_of_week')] || pretty_(g('ad_schedule.day_of_week'))) + ' ' + aiChHour_(g('ad_schedule.start_hour'), g('ad_schedule.start_minute')) + ' to ' + aiChHour_(g('ad_schedule.end_hour'), g('ad_schedule.end_minute')) : 'Schedule slot ' + crit; }
  else if (is('DEVICE', 'device', /(^|,)device/) || (!type && AI_CH_DEVICE[crit])){ kind = 'Device'; val = AI_CH_DEVTYPE[g('device.type')] || AI_CH_DEVICE[crit] || pretty_(g('device.type')); }
  else if (is('PLACEMENT', 'placement.url', /placement/)){ kind = 'Placement'; val = g('placement.url') || 'Placement ' + crit; }
  else if (is('YOUTUBE_CHANNEL', 'youtube_channel', /youtubeChannel/)){ kind = 'YouTube channel'; val = g('youtube_channel.channel_id') || 'Channel ' + crit; }
  else if (is('YOUTUBE_VIDEO', 'youtube_video', /youtubeVideo/)){ kind = 'YouTube video'; val = g('youtube_video.video_id') || 'Video ' + crit; }
  else if (is('MOBILE_APPLICATION', 'mobile_application', /mobileApplication/)){ kind = 'App'; val = g('mobile_application.name') || 'App ' + crit; }
  else if (is('MOBILE_APP_CATEGORY', 'mobile_app_category', /mobileAppCategory/)){ kind = 'App'; val = 'An app category'; }
  else if (is('CONTENT_LABEL', 'content_label', /contentLabel/)){ kind = 'Content exclusion'; val = g('content_label.type') ? pretty_(g('content_label.type')) : 'Content type ' + crit; }
  else if (is('TOPIC', 'topic', /(^|,)topic/)){ kind = 'Topic'; var tp = g('topic.path'); val = tp ? [].concat(tp).join(' > ') : 'Topic ' + crit; }
  else if (is('IP_BLOCK', 'ip_block', /ipBlock/)){ kind = 'IP exclusion'; val = g('ip_block.ip_address') || 'An IP address'; neg = true; }
  else if (is('WEBPAGE', 'webpage', /webpage/)){ kind = 'Webpage'; val = g('webpage.criterion_name') || 'Pages ' + crit; }
  else if (is('KEYWORD_THEME', 'keyword_theme', /keywordTheme/)){ kind = 'Keyword theme'; val = g('keyword_theme.free_form_keyword_theme') || 'Theme ' + crit; }
  else if (is('NEGATIVE_KEYWORD_LIST', 'negative_keyword_list', /negativeKeywordList/)){ kind = 'Negative keyword list'; val = 'List ' + (String(g('negative_keyword_list.shared_set') || '').split('/').pop() || crit); }
  else if (is('BRAND_LIST', 'brand_list', /brandList/)){ kind = 'Brand list'; val = 'A brand list'; }
  else if (is('LISTING_SCOPE', 'listing_scope', /listingScope/) || is('LISTING_GROUP', 'listing_group', /listingGroup/)){ kind = 'Product group'; val = 'Product group ' + crit; }
  else if (/^(AGE_RANGE|GENDER|PARENTAL_STATUS|INCOME_RANGE)$/.test(type) || aiChVal_(g('age_range')) || aiChVal_(g('gender')) || aiChVal_(g('parental_status')) || aiChVal_(g('income_range')) || /ageRange|gender|parentalStatus|incomeRange/.test(fl)){ kind = 'Demographic'; val = 'Demographic setting'; fh = true; }
  else if (/^(USER_LIST|USER_INTEREST|CUSTOM_AUDIENCE|COMBINED_AUDIENCE|AUDIENCE|CUSTOM_AFFINITY|CUSTOM_INTENT|LIFE_EVENT)$/.test(type) || /userList|userInterest|customAudience|combinedAudience|audience|customAffinity|customIntent|lifeEvent/.test(JSON.stringify(src) + JSON.stringify(live) + fl)){ kind = 'Audience'; val = 'Audience segment'; }
  else { kind = type ? pretty_(type) : 'Targeting setting'; val = type ? kind + ' ' + crit : 'Setting ID ' + crit + ' (Google did not say what kind)'; }
  var st0 = aiPick_(e.o, 'status'), st1 = aiPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && aiChVal_(st1) && st1 !== st0 ? aiChStatus_(st1) : '';
  var kwv = kind === 'Keyword' || kind === 'Negative keyword list';
  var verb = e.op === 'CREATE' ? (neg && !kwv ? 'Excluded' : 'Added') : (e.op === 'REMOVE' ? (neg && !kwv ? 'Stopped excluding' : 'Removed') : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : 'Changed')));
  var label = kind === 'Keyword' ? (neg ? 'Negative keyword' : 'Keyword') : (neg && kind !== 'IP exclusion' && kind !== 'Content exclusion' && kind !== 'Negative keyword list' ? 'Excluded ' + kind.toLowerCase() : kind);
  var plural = { 'Keyword': neg ? 'negative keywords' : 'keywords', 'Location': 'locations', 'Radius': 'radius targets', 'Language': 'languages', 'Ad schedule': 'ad schedule times', 'Device': 'device bids', 'Placement': 'placements', 'App': 'apps', 'Content exclusion': 'content exclusions', 'Topic': 'topics', 'IP exclusion': 'IP exclusions', 'Webpage': 'webpages', 'Audience': 'audience segments', 'Demographic': 'demographic settings', 'Negative keyword list': 'negative keyword lists', 'YouTube channel': 'YouTube channels', 'YouTube video': 'YouTube videos', 'Keyword theme': 'keyword themes', 'Brand list': 'brand lists', 'Product group': 'product groups' }[kind] || kind.toLowerCase() + 's';
  var diff = [], mean = aiChCritMean_(kind, e.op, neg, stTo);
  if (e.op === 'CREATE' || e.op === 'REMOVE'){
    var bm = aiPick_(e.n, 'bid_modifier');
    diff.push({ f: label, k: label, a: e.op === 'REMOVE' ? val : '', b: e.op === 'CREATE' ? val + (aiChVal_(bm) && Number(bm) !== 1 ? ', bid ' + aiChPctMod_(bm) : '') : '', m: mean });
  } else {
    var nf = e.fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); }), has = function(x){ return nf.some(function(f){ return f.indexOf(x) > -1; }); }, ch = 0;
    var row = function(a, b, m){ diff.push({ f: label + ': ' + val, k: label, a: a, b: b, m: m }); ch++; };
    if (has('status')) row(aiChStatus_(st0) || 'Unknown', aiChStatus_(st1) || 'Unknown', mean);
    if (has('bidmodifier')) row('Bid ' + (aiChPctMod_(aiPick_(e.o, 'bid_modifier')) || '0%'), 'Bid ' + (aiChPctMod_(aiPick_(e.n, 'bid_modifier')) || '0%'), kind === 'Device' ? aiChCritMean_('Device') : 'Bids for this setting go up or down by this much.');
    if (has('cpcbidmicros')) row('Max CPC ' + (aiChMoney_(aiPick_(e.o, 'cpc_bid_micros')) || 'none'), 'Max CPC ' + (aiChMoney_(aiPick_(e.n, 'cpc_bid_micros')) || 'none'), 'The most Google can bid for one click on this keyword.');
    if (has('matchtype')) row(String(aiPick_(e.o, 'keyword.match_type') || '').toLowerCase() || 'Old match type', String(aiPick_(e.n, 'keyword.match_type') || '').toLowerCase() || 'New match type', 'How closely a search must match the keyword.');
    if (has('finalurls')) row((aiPick_(e.o, 'final_urls') || [])[0] || 'None', (aiPick_(e.n, 'final_urls') || [])[0] || 'None', 'The page people land on after a click.');
    if (!ch) row('', 'Edited: ' + (e.fields.map(aiChField_).join(', ') || 'details not given by Google'), mean);
  }
  var imp = /^(Location|Radius|Language|Audience|Demographic|Ad schedule|Device|Keyword|Negative keyword list)$/.test(kind) ? 'medium' : 'low';
  if (kind === 'Device' && /stops|-100/.test(JSON.stringify(diff))) imp = 'high';
  var cat = kind === 'Keyword' ? (neg ? 'Negatives' : (/Max CPC/.test(JSON.stringify(diff)) ? 'Bids' : 'Keywords')) : (kind === 'Negative keyword list' ? 'Negatives' : 'Targeting');
  return { text: verb + ' ' + (kind === 'Keyword' ? (neg ? 'negative keyword ' : 'keyword ') + val : kind.toLowerCase() + ': ' + val), group: verb + ' ' + plural, impact: imp, diff: diff, fh: fh, cat: cat };
}
/* sitelinks, callouts, images and every other asset */
function aiChAssetDesc_(e, L){
  var arn = aiChAssetRn_(e), live = L.asset[arn] || {}, ft = aiChAssetFt_(e, live);
  var info = AI_CH_ASSET[ft] || [ft ? pretty_(ft) : 'Asset', ft ? pretty_(ft).toLowerCase() + 's' : 'assets', 'Extra detail shown with the ad.'];
  var lvl = AI_CH_ASSET_LVL[e.type] || '', id = arn.split('/').pop();
  var label = aiChAssetLabel_(live) || aiChAssetLabel_(e.op === 'REMOVE' ? e.o : e.n) || aiChAssetLabel_(e.o) || (info[0] + ' ' + id);
  var st0 = aiPick_(e.o, 'status'), st1 = aiPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && aiChVal_(st1) && st1 !== st0 ? aiChStatus_(st1) : '';
  var verb = e.op === 'CREATE' ? 'Added' : (e.op === 'REMOVE' ? 'Removed' : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : (stTo === 'Removed' ? 'Removed' : 'Edited'))));
  var where = lvl === 'account' ? ' Applies to every campaign in the account.' : '';
  var diff = [];
  if (e.op === 'CREATE') diff.push({ f: info[0], k: info[0], a: '', b: label, m: info[2] + where });
  else if (e.op === 'REMOVE' || stTo === 'Removed') diff.push({ f: info[0], k: info[0], a: label, b: '', m: 'No longer shown. ' + info[2] + where });
  else if (stTo) diff.push({ f: info[0] + ': ' + label, k: info[0], a: aiChStatus_(st0) || 'On', b: stTo, m: (stTo === 'Paused' ? 'Stopped showing. ' : 'Showing again. ') + info[2] });
  else {
    ['name', 'sitelink_asset.link_text', 'sitelink_asset.description1', 'sitelink_asset.description2', 'callout_asset.callout_text', 'text_asset.text', 'structured_snippet_asset.header', 'call_asset.phone_number', 'lead_form_asset.headline', 'promotion_asset.promotion_target'].forEach(function(p){
      var a0 = aiPick_(e.o, p), b0 = aiPick_(e.n, p); if ((aiChVal_(a0) || aiChVal_(b0)) && a0 !== b0) diff.push({ f: info[0] + ' ' + aiChField_(p).toLowerCase(), k: info[0], a: aiChVal_(a0) ? String(a0) : '', b: aiChVal_(b0) ? String(b0) : '', m: info[2] });
    });
    var u0 = (aiPick_(e.o, 'final_urls') || [])[0], u1 = (aiPick_(e.n, 'final_urls') || [])[0]; if (u0 !== u1 && (u0 || u1)) diff.push({ f: info[0] + ' link: ' + label, k: info[0], a: u0 || '', b: u1 || '', m: 'The page people land on from this ' + info[0].toLowerCase() + '.' });
    if (!diff.length) diff.push({ f: info[0] + ': ' + label, k: info[0], a: '', b: 'Edited: ' + (e.fields.map(aiChField_).join(', ') || 'details not given by Google'), m: info[2] });
  }
  return { text: verb + ' ' + (lvl ? lvl + ' ' : '') + info[0].toLowerCase() + ': ' + label, group: verb + ' ' + (lvl ? lvl + ' ' : '') + info[1], impact: e.op === 'UPDATE' && !stTo ? 'low' : 'medium', diff: diff, cat: 'Assets' };
}
/* ads, named by their first headline */
function aiChAdDesc_(e, L, out){
  var ids = aiChRnIds_(e.rn), adId = e.type === 'AD' ? ids[0] : ids[1], live = (e.type === 'AD' ? L.adId[adId] : L.ad[e.rn]) || L.adId[adId] || {};
  var ad = aiPick_(live, 'ad') || {}, own = aiChAd_(e.op === 'REMOVE' ? e.o : e.n);
  var hl = aiChLines_(own, 'responsive_search_ad.headlines'); if (!hl.length) hl = aiChLines_(ad, 'responsive_search_ad.headlines'); if (!hl.length) hl = aiChLines_(ad, 'responsive_display_ad.headlines');
  var tp = aiPick_(ad, 'type') || aiPick_(own, 'type'), kind = tp ? pretty_(tp).replace(/ ad$/i, '') + ' ad' : 'Ad';
  var label = hl[0] ? '"' + hl[0] + '"' + (hl.length > 1 ? ' and ' + (hl.length - 1) + ' more headlines' : '') : (aiPick_(ad, 'name') || aiPick_(own, 'name') || 'ad ID ' + adId);
  var st0 = aiPick_(e.o, 'status'), st1 = aiPick_(e.n, 'status'), stTo = e.op === 'UPDATE' && aiChVal_(st1) && st1 !== st0 ? aiChStatus_(st1) : '';
  var verb = e.op === 'CREATE' ? 'Created' : (e.op === 'REMOVE' || stTo === 'Removed' ? 'Removed' : (stTo === 'Paused' ? 'Paused' : (stTo === 'On' ? 'Turned on' : 'Edited')));
  var diff = (out.diff || []).filter(function(d){ return d.f !== 'Status'; });
  if (verb === 'Removed') diff = [{ f: kind, k: 'Ad', a: label, b: '', m: 'This ad no longer runs.' }];
  else if (stTo) diff.unshift({ f: kind + ': ' + label, k: 'Ad', a: aiChStatus_(st0) || 'On', b: stTo, m: stTo === 'Paused' ? 'This ad stopped running.' : 'This ad started running.' });
  else if (e.op === 'CREATE') diff.unshift({ f: kind, k: 'Ad', a: '', b: label, m: 'A new ad that can start running.' });
  else if (!diff.length) diff.push({ f: kind + ': ' + label, k: 'Ad', a: '', b: 'Edited: ' + (e.fields.map(aiChField_).join(', ') || 'details not given by Google'), m: 'The ad changed. An edited ad goes back through Google review.' });
  else diff.forEach(function(d){ d.k = 'Ad'; d.f = d.f + ' of ' + label; });
  return { text: verb + ' ' + kind.toLowerCase() + ': ' + label, group: verb + ' ads', impact: 'medium', diff: diff, cat: 'Ads' };
}
function aiChBmDesc_(e, L, out){
  var live = L.bm[e.rn] || {}, ids = aiChRnIds_(e.rn), crit = String(aiPick_(live, 'criterion_id') || ids[1] || '');
  var dev = AI_CH_DEVTYPE[aiPick_(e.n, 'device.type') || aiPick_(e.o, 'device.type') || aiPick_(live, 'device.type')] || AI_CH_DEVICE[crit];
  var it = aiPick_(e.n, 'interaction_type.type') || aiPick_(e.o, 'interaction_type.type');
  var what = dev ? dev : (it ? pretty_(it) : 'Setting ' + crit), k = dev ? 'Device bid' : (it ? 'Call bid' : 'Bid adjustment');
  var b0 = aiPick_(e.o, 'bid_modifier'), b1 = aiPick_(e.op === 'REMOVE' ? {} : e.n, 'bid_modifier');
  var diff = [{ f: k + ': ' + what, k: k, a: e.op === 'CREATE' ? '' : (aiChPctMod_(b0) || '0%'), b: e.op === 'REMOVE' ? 'No adjustment' : (aiChPctMod_(b1) || '0%'), m: dev ? aiChCritMean_('Device') : 'Bids go up or down by this much in this case.' }];
  return { text: (e.op === 'REMOVE' ? 'Removed ' : 'Changed ') + k.toLowerCase() + ' for ' + what.toLowerCase(), group: (e.op === 'REMOVE' ? 'Removed ' : 'Changed ') + k.toLowerCase() + 's', impact: /-100/.test(diff[0].b) ? 'high' : 'medium', diff: diff, cat: 'Targeting' };
}
function aiChAsetDesc_(e, L, out){
  var ids = aiChRnIds_(e.rn), rn = e.type === 'ASSET_SET' ? e.rn : (aiPick_(e.n, 'asset_set') || aiPick_(e.o, 'asset_set') || ''), live = L.aset[rn] || L.aset[String(e.rn).replace(/campaignAssetSets\/\d+~/, 'assetSets/')] || {};
  var name = aiPick_(live, 'name') || aiPick_(e.n, 'name') || aiPick_(e.o, 'name') || 'Asset set ' + (ids[1] || ids[0]), tp = aiPick_(live, 'type') ? pretty_(aiPick_(live, 'type')).toLowerCase() : 'asset set';
  var verb = e.op === 'CREATE' ? (e.type === 'CAMPAIGN_ASSET_SET' ? 'Linked' : 'Created') : (e.op === 'REMOVE' ? (e.type === 'CAMPAIGN_ASSET_SET' ? 'Unlinked' : 'Removed') : 'Edited');
  return { text: verb + ' ' + tp + ': ' + name, group: verb + ' asset sets', impact: 'low', diff: [{ f: 'Asset set (' + tp + ')', k: 'Asset set', a: e.op === 'CREATE' ? '' : name, b: e.op === 'REMOVE' ? '' : name, m: 'A group of assets, such as locations, that ads can use.' }], cat: 'Assets' };
}
/* fields Google lists for campaigns and ad groups that the main diff does not cover */
function aiChMoreRows_(e, rows){
  if (rows.length || e.op !== 'UPDATE') return rows;
  var fl = e.fields.join(',');
  if (/geoTargetTypeSetting/.test(fl)){
    ['positive_geo_target_type', 'negative_geo_target_type'].forEach(function(p, i){ var a0 = aiPick_(e.o, 'geo_target_type_setting.' + p), b0 = aiPick_(e.n, 'geo_target_type_setting.' + p); if (a0 !== b0 && (a0 || b0)) rows.push({ f: 'Location option' + (i ? ' for exclusions' : ''), k: 'Location option', a: AI_CH_LOCOPT[a0] || pretty_(a0), b: AI_CH_LOCOPT[b0] || pretty_(b0) }); });
    if (!rows.length) rows.push({ f: 'Location option', k: 'Location option', a: '', b: 'Changed' });
    return rows;
  }
  if (/targetingSetting|audience/i.test(fl)) return [{ f: 'Audience setting', k: 'Audience setting', a: '', b: 'Changed', m: 'How audience lists are used. Details are not shown, for Fair Housing.' }];
  e.fields.slice(0, 8).forEach(function(f){
    var a0 = aiPick_(e.o, f), b0 = aiPick_(e.n, f), prim = function(v){ return v === undefined || v === null || typeof v !== 'object'; };
    if (/status/i.test(f)) return;
    rows.push({ f: aiChField_(f), k: aiChField_(f), a: prim(a0) && aiChVal_(a0) ? String(a0) : '', b: prim(b0) && aiChVal_(b0) ? String(b0) : 'Changed' });
  });
  return rows;
}
/* puts the words on one event, after the lookups */
function aiChDescribe_(e, L, names){
  var t = aiChangeText_(e.raw), out = { text: t.text, group: t.group, impact: t.impact, diff: [], fh: false, cat: '' };
  var sens = AI_CH_SENS.test(JSON.stringify(e.o) + JSON.stringify(e.n) + e.fields.join(','));
  if (/CRITERION$/.test(e.type)) out = aiChCritDesc_(e, L);
  else if (e.type in AI_CH_ASSET_LVL) out = aiChAssetDesc_(e, L);
  else {
    out.diff = aiChDiff_(e.type, e.op, e.o, e.n, e.fields);
    if (e.type === 'AD_GROUP_AD' || e.type === 'AD') out = aiChAdDesc_(e, L, out);
    else if (/BID_MODIFIER$/.test(e.type)) out = aiChBmDesc_(e, L, out);
    else if (/ASSET_SET$/.test(e.type)) out = aiChAsetDesc_(e, L, out);
    else {
      out.diff = aiChMoreRows_(e, out.diff);
      if (/Location option/.test(JSON.stringify(out.diff))){ out.text = 'Changed location options'; out.group = 'Location option changes'; out.cat = 'Targeting'; }
      if (e.type === 'AD_GROUP'){
        var agName = L.ag[e.agId] || aiPick_(e.n, 'name') || aiPick_(e.o, 'name') || ('ad group ' + e.agId);
        out.diff.forEach(function(d){ d.f = agName + ' (' + d.f.toLowerCase() + ')'; });
        if (!/"/.test(out.text)) out.text = out.text + ': ' + agName;
      }
      if (e.type === 'CAMPAIGN' && e.op !== 'UPDATE'){ var cn = (names.camps[e.campId] || {}).name || aiPick_(e.n, 'name') || aiPick_(e.o, 'name') || ''; if (cn) out.text = (e.op === 'CREATE' ? 'Created campaign: ' : 'Removed campaign: ') + cn; }
    }
  }
  var diff = out.diff && out.diff.length ? out.diff : [{ f: out.text, k: out.text, a: '', b: '' }];
  diff.forEach(function(d){ if (!d.m) d.m = aiChMean_(d.f, d.a, d.b); if (!d.k) d.k = d.f; });
  e.text = aiNoDash_(out.text); e.group = out.group; e.impact = out.impact || 'low'; e.diff = diff;
  e.fh = !!out.fh || (sens && /Demographic/.test(JSON.stringify(diff)));
  e.cat = out.cat || aiChCat_(e.type, e.op, e.o, e.n, e.fields, diff);
  e.stOnly = e.op === 'UPDATE' && e.fields.length > 0 && e.fields.every(function(f){ return /status/i.test(f); });
  e.whole = e.type === 'CAMPAIGN' && (e.op !== 'UPDATE' || e.stOnly);
  delete e.raw; delete e.o; delete e.n;
  return e;
}

/* same day, same campaign, same kind of change: one change set */
function aiChSets_(acct, events, names){
  var by = {}, order = [];
  events.forEach(function(e){
    var k = e.day + '|' + (e.campId || '-') + '|' + e.cat + '|' + e.group + (e.whole ? '|whole' : '');
    if (!by[k]){ by[k] = []; order.push(k); }
    by[k].push(e);
  });
  var rank = { high: 0, medium: 1, low: 2 };
  return order.map(function(k){
    var ev = by[k].sort(function(p, q){ return p.at < q.at ? -1 : 1; }), f = ev[0], last = ev[ev.length - 1];
    var ags = {}; ev.forEach(function(e){ if (e.agId) ags[e.agId] = 1; }); var agList = Object.keys(ags);
    var imp = ev.map(function(e){ return e.impact; }).sort(function(p, q){ return rank[p] - rank[q]; })[0] || 'low';
    var c = names.camps[f.campId] || null;
    /* collapse edits of the same field on the same day: first before, last after */
    var merged = [], seenF = {};
    ev.forEach(function(e){ e.diff.forEach(function(d){ var fk = d.f; if (ev.length > 1 && /^(Daily budget|Bid strategy|Target CPA|Target ROAS|Status|Max CPC limit|Search partners|Display Network)$/.test(fk)){ if (seenF[fk]){ seenF[fk].b = d.b; seenF[fk].bn = d.bn; return; } var cp = { f: d.f, a: d.a, b: d.b, an: d.an, bn: d.bn, m: d.m, k: d.k }; seenF[fk] = cp; merged.push(cp); return; } merged.push(d); }); });
    var title = ev.length === 1 ? f.text : '';
    var main = merged.filter(function(d){ return /^(Daily budget|Bid strategy|Target CPA|Target ROAS|Max CPC limit)$/.test(d.f) && d.a !== d.b; })[0];
    if (main){ title = main.f + ' ' + (main.a || 'none') + ' to ' + (main.b || 'none'); if (main.an && main.bn) title += ' (' + (main.bn >= main.an ? '+' : '') + Math.round((main.bn / main.an - 1) * 100) + '%)'; }
    if (!title){ var vm = /^(Turned on|Stopped excluding|Added|Excluded|Removed|Changed|Paused|Edited|Created|Linked|Unlinked) (.+)$/.exec(f.group || ''); title = vm ? vm[1] + ' ' + ev.length + ' ' + vm[2] : (f.group || 'Changes') + ' (' + ev.length + ')'; }
    var scope = f.whole || !f.campId ? 'account' : (agList.length === 1 && /Keywords|Negatives|Ads|Bids/.test(f.cat) && f.cat !== 'Negatives' ? 'adgroup' : 'campaign');
    var id = 'ch' + aiHash_(acct.id + '|' + k);
    return { id: id, acct: acct.name, acctId: acct.id, day: f.day, time: f.at.slice(11, 16), campId: f.campId, camp: c ? c.name : (f.campId ? 'Campaign ' + f.campId : ''), ctype: c ? c.type : '', agId: agList.length === 1 ? agList[0] : '', ag: agList.length === 1 ? (names.ags[agList[0]] || '') : (agList.length > 1 ? agList.length + ' ad groups' : ''),
      cat: f.cat, group: f.group, title: aiNoDash_(aiClean_(title, 160)), count: ev.length, impact: imp, auto: ev.some(function(e){ return e.auto; }), rec: ev.some(function(e){ return e.rec; }), whole: !!f.whole, scope: scope,
      diff: merged.slice(0, 120).map(function(d){ return { f: aiNoDash_(aiClean_(d.f, 160)), a: aiNoDash_(aiClean_(d.a, 400)), b: aiNoDash_(aiClean_(d.b, 400)), m: aiNoDash_(aiClean_(d.m || '', 200)) }; }), more: Math.max(0, merged.length - 120),
      stOnly: ev.every(function(e){ return e.stOnly; }), campStatus: c ? c.status || '' : '',
      texts: (function(){ var c = {}, ord = []; ev.forEach(function(e){ if (!c[e.text]){ c[e.text] = 0; ord.push(e.text); } c[e.text]++; }); return ord.slice(0, 40).map(function(t){ return c[t] > 1 ? t + ' (' + c[t] + ' times)' : t; }); })(),
      kinds: (function(){ var c = {}, ord = []; merged.forEach(function(d){ var k2 = (d.k || d.f) + (d.a && !d.b && !/^(Removed|Stopped)/.test(f.group || '') ? ' removed' : ''); if (!c[k2]){ c[k2] = 0; ord.push(k2); } c[k2]++; }); return ord.slice(0, 12).map(function(k2){ return [k2, c[k2]]; }); })(),
      fh: ev.some(function(e){ return e.fh || /ZIP code/.test(JSON.stringify(e.diff)); }) };
  });
}
/* ---------------- measuring one change ---------------- */
function aiChZero_(){ return { i: 0, k: 0, c: 0, v: 0 }; }
function aiChSum_(m, from, to){ var s = aiChZero_(); if (!m) return s; for (var d = from; d <= to; d = aiAdd_(d, 1)){ var x = m[d]; if (x){ s.i += x.i; s.k += x.k; s.c += x.c; s.v += x.v; } } return s; }
function aiChSub_(a, b){ return { i: Math.max(0, a.i - b.i), k: Math.max(0, a.k - b.k), c: Math.max(0, a.c - b.c), v: Math.max(0, a.v - b.v) }; }
function aiChZ_(x0, x1, y0, y1){ x0 += 0.5; x1 += 0.5; var v = 1 / x0 + 1 / x1, d = Math.log(x1 / x0); if (y0 !== null){ y0 += 0.5; y1 += 0.5; v += 1 / y0 + 1 / y1; d -= Math.log(y1 / y0); } return d / Math.sqrt(v); }
function aiChPct_(x){ return x === null || !isFinite(x) ? null : Math.round(x * 1000) / 10; }
function aiChSigned_(p){ return p === null ? 'n/a' : (p > 0 ? '+' : '') + (Math.abs(p) >= 10 ? Math.round(p) : p.toFixed(1)) + '%'; }
var AI_CH_NEXT = {
  Budget: { helped: 'Keep it. If the campaign still misses searches to budget, the next step of about 20% is worth testing.', hurt: 'Leads did not follow the money. Check search terms for waste before adding more, or step the budget back.', mixed: 'More leads, each costing more. Keep it if the extra leads are worth the higher cost per lead.', flat: 'Spend moved but leads did not. The budget may not have been the limit; look at bids, ads or the landing page next.' },
  Bidding: { helped: 'Keep the new strategy and avoid big edits for two more weeks while it settles.', hurt: 'Consider going back to the previous strategy, or loosen the target by 15 to 20% and give it two more weeks.', mixed: 'The strategy traded cost for volume. Adjust the target to move the balance.', flat: 'No clear change after learning. Give it one more conversion cycle before judging.' },
  Bids: { helped: 'Keep the new bids.', hurt: 'Step the bids back toward where they were.', mixed: 'Higher bids bought more leads at a higher cost. Decide which matters more.', flat: 'The bid change did not move results. Leave it or revert, it makes little difference.' },
  Keywords: { helped: 'Keep the new keywords and watch their search terms weekly.', hurt: 'Check the search terms the new keywords matched. Pause the ones that brought clicks without leads.', mixed: 'More reach, but pricier leads. Trim the weakest new keywords.', flat: 'The new keywords barely changed results. Check whether they get impressions at all.' },
  Negatives: { helped: 'The negatives cut waste. Keep them and repeat the search term review monthly.', hurt: 'A new negative may block searches that brought leads. Check the list against converting search terms.', mixed: 'Lower cost but fewer leads. One of the negatives may be too broad.', flat: 'Little change, which is fine for a cleanup.' },
  Ads: { helped: 'The new ad copy works. Use its best lines in other ad groups.', hurt: 'Compare the new ad with the old one; bring back the lines that worked, or check the ad was approved.', mixed: 'The ad brings more leads but each costs more. Test one more variation.', flat: 'The ad edit did not move results. Test a bigger change in the message.' },
  Assets: { helped: 'Keep the new assets.', hurt: 'Check the new assets were approved and point to working pages.', mixed: 'Mixed result from the assets. Review which ones show most.', flat: 'Assets rarely move results quickly. Leave them in place.' },
  Targeting: { helped: 'Keep the targeting change.', hurt: 'Review the targeting change and consider reverting it. Housing ads cannot use ZIP, age or gender targeting.', mixed: 'The targeting change traded cost for volume.', flat: 'No clear effect from the targeting change.' },
  Status: { helped: 'Keep it as it is.', hurt: 'Turning this on or off cost leads. Consider reversing it.', mixed: 'Mixed effect on the account.', flat: 'The account barely noticed this change.' },
  Structure: { helped: 'The new structure works. Keep it.', hurt: 'The restructure cost leads. Check the new campaign or ad group has approved ads and enough budget.', mixed: 'Mixed effect from the restructure.', flat: 'No clear effect yet from the restructure.' },
  Settings: { helped: 'Keep the setting.', hurt: 'Consider reverting the setting change.', mixed: 'Mixed effect from the setting.', flat: 'No clear effect from the setting.' },
  Other: { helped: 'Keep it.', hurt: 'Consider reverting it.', mixed: 'Mixed effect.', flat: 'No clear effect.' }
};
var AI_CH_EXPECT = {
  Budget: 'A budget change mostly moves volume: more budget usually buys more clicks and leads, at a similar or slightly higher cost per lead, when the campaign was missing searches to budget.',
  Bidding: 'A new bid strategy or target needs about a week to learn, so that week is left out, and conversions reported late can take another conversion cycle.',
  Bids: 'Bid changes mostly move position and cost per click, and through them clicks and leads.',
  Keywords: 'New keywords add reach. They help when they bring searches that convert, and hurt when they pull in loose matches.',
  Negatives: 'Negatives should lower spend and keep leads steady. A drop in leads means a negative is too broad.',
  Ads: 'Ad edits move click rate first, then leads. A changed ad is reviewed again, which can pause it for a day.',
  Assets: 'Assets add space and links to an ad, which usually lifts click rate a little.',
  Targeting: 'Targeting changes move who can see the ads, which changes volume and cost.',
  Status: 'Turning a campaign on or off is measured on the whole account, since the campaign itself simply starts or stops.',
  Structure: 'New or removed campaigns and ad groups are measured on the whole account.',
  Settings: 'Setting changes can move reach and cost.',
  Other: ''
};
function aiChMeasure_(set, S, sets, today){
  var y = aiAdd_(today, -1), L = set.cat === 'Bidding' ? AI_CH_LEARN : 0, afterFrom = aiAdd_(set.day, 1 + L);
  var avail = afterFrom > y ? 0 : aiDays_(afterFrom, y), n = avail >= AI_CH_WIN ? AI_CH_WIN : (avail >= AI_CH_MIN ? AI_CH_MIN : 0);
  if (!n) return { state: 'early', lag: L, daysAfter: Math.max(0, avail), readyOn: aiAdd_(afterFrom, AI_CH_MIN - 1 + 1) };
  var bFrom = aiAdd_(set.day, -n), bTo = aiAdd_(set.day, -1), aTo = aiAdd_(afterFrom, n - 1);
  var acc = S.acct[set.acctId] || {}, port = S.port, campS = set.campId ? (S.camp[set.acctId] || {})[set.campId] : null, agS = set.agId ? (S.ag[set.acctId] || {})[set.agId] : null;
  var scopeName = 'Account', sA, sB, cA, cB, ctrl = 'other accounts';
  var accA = aiChSum_(acc, bFrom, bTo), accB = aiChSum_(acc, afterFrom, aTo), portA = aiChSub_(aiChSum_(port, bFrom, bTo), accA), portB = aiChSub_(aiChSum_(port, afterFrom, aTo), accB);
  if (set.scope === 'adgroup' && agS){ var gA = aiChSum_(agS, bFrom, bTo), gB = aiChSum_(agS, afterFrom, aTo); if (gA.k + gB.k >= 60){ scopeName = 'Ad group'; sA = gA; sB = gB; var cpA = campS ? aiChSum_(campS, bFrom, bTo) : gA, cpB = campS ? aiChSum_(campS, afterFrom, aTo) : gB; cA = aiChSub_(accA, cpA); cB = aiChSub_(accB, cpB); ctrl = 'the other campaigns in the account'; } }
  if (!sA && set.scope !== 'account' && campS){ scopeName = 'Campaign'; sA = aiChSum_(campS, bFrom, bTo); sB = aiChSum_(campS, afterFrom, aTo); cA = aiChSub_(accA, sA); cB = aiChSub_(accB, sB); ctrl = 'the rest of the account'; }
  if (!sA){ sA = accA; sB = accB; cA = portA; cB = portB; ctrl = 'the other accounts'; }
  if (ctrl !== 'the other accounts' && (cA.k < 40 || cB.k < 40)){ cA = portA; cB = portB; ctrl = 'the other accounts'; }
  var hasC = cA.k >= 40 && cB.k >= 40;
  if (!hasC) ctrl = '';
  if (sA.k + sB.k < 40 && sA.v + sB.v < 4) return { state: 'thin', lag: L, n: n, scope: scopeName, clicks: sA.k + sB.k };
  var useConv = sA.v + sB.v >= 10, basis = useConv ? 'conv' : 'clicks';
  function ratio(a, b){ return a > 0 ? b / a : null; }
  /* volume: leads (or clicks when leads are too few), against the comparison group */
  var key = useConv ? 'v' : 'k', raw = ratio(sA[key] + 0.5, sB[key] + 0.5), rc = hasC ? ratio(cA[key] + 0.5, cB[key] + 0.5) : 1, lift = raw / rc - 1;
  var z = aiChZ_(sA[key], sB[key], hasC ? cA[key] : null, hasC ? cB[key] : null);
  /* spend a day, with the noise of the clicks behind it */
  var rawC = ratio(sA.c + 0.01, sB.c + 0.01), rcC = hasC ? ratio(cA.c + 0.01, cB.c + 0.01) : 1, liftC = rawC / rcC - 1;
  var zC = (Math.log(rawC) - Math.log(rcC)) / Math.sqrt(1 / (sA.k + 0.5) + 1 / (sB.k + 0.5) + (hasC ? 1 / (cA.k + 0.5) + 1 / (cB.k + 0.5) : 0));
  /* cost per lead (or per click), from the two above */
  var effLift = (1 + liftC) / (1 + lift) - 1;
  function judge(T, minLift){
    var more = z >= T && lift >= minLift, fewer = z <= -T && lift <= -minLift, spendUp = zC >= T && liftC >= minLift, spendDown = zC <= -T && liftC <= -minLift;
    if (more && effLift >= 0.25) return ['mixed', 'more_dearer', Math.abs(z)];
    if (fewer && effLift <= -0.25) return ['mixed', 'fewer_cheaper', Math.abs(z)];
    if (more) return ['helped', 'more', Math.abs(z)];
    if (fewer) return ['hurt', 'fewer', Math.abs(z)];
    if (spendDown && z > -1 && lift > -0.15) return ['helped', 'saved', Math.min(Math.abs(zC), 2.0)];
    if (spendUp && z < 1 && lift < 0.15) return ['hurt', 'wasted', Math.min(Math.abs(zC), 2.0)];
    return null;
  }
  var j1 = judge(1.65, 0.1), j0 = j1 || judge(1.0, 0.2), verdict = j0 ? j0[0] : 'flat', how = j0 ? j0[1] : '';
  var conf = !j0 ? (Math.abs(lift) >= 0.2 ? 'thin' : 'enough') : (!j1 ? 'possible' : (j1[2] >= 2.58 ? 'strong' : 'likely'));
  var notes = [];
  /* other changes in the same place during the windows */
  var over = sets.filter(function(o){ return o.id !== set.id && o.acctId === set.acctId && o.day >= bFrom && o.day <= aTo && (set.scope === 'account' || !o.campId || o.campId === set.campId || o.scope === 'account') && o.impact !== 'low'; });
  var bigOver = over.filter(function(o){ return o.impact === 'high' || o.cat === set.cat; });
  if (bigOver.length && verdict !== 'flat'){ conf = conf === 'strong' ? 'likely' : 'possible'; notes.push(bigOver.length + (bigOver.length === 1 ? ' other change' : ' other changes') + ' in the same place overlap these days, so part of the effect may be theirs.'); }
  /* was it already moving before the change? */
  if (n >= 14 && verdict !== 'flat'){
    var h1 = aiChSum_(scopeName === 'Campaign' ? campS : (scopeName === 'Ad group' ? agS : acc), bFrom, aiAdd_(bFrom, 6)), h2 = aiChSum_(scopeName === 'Campaign' ? campS : (scopeName === 'Ad group' ? agS : acc), aiAdd_(bFrom, 7), bTo), pre = (h2[key] + 0.5) / (h1[key] + 0.5);
    if ((how === 'more' && pre >= 1.3) || (how === 'fewer' && pre <= 0.77)){ conf = conf === 'strong' ? 'likely' : 'possible'; notes.push('It was already ' + (pre > 1 ? 'rising' : 'falling') + ' in the week before the change, so the change may not be the whole story.'); }
  }
  var down1 = function(){ conf = conf === 'strong' ? 'likely' : (conf === 'likely' ? 'possible' : conf); };
  if (hasC && Math.abs(rc - 1) >= 0.5){ if (verdict !== 'flat') down1(); notes.push('The comparison group itself moved ' + aiChSigned_(aiChPct_(rc - 1)) + ' over the same days. Something account wide changed (tracking, billing, a paused campaign or the season), so read this with care.'); }
  if (useConv && sA.v / n >= 0.5 && sB.v === 0) notes.push('No conversions were recorded after the change. Check conversion tracking before trusting this read.');
  if (L) notes.push('The first ' + L + ' days after the change are left out while the bid strategy learned.');
  if (!hasC) notes.push('There was no comparison group with enough data, so seasonality is not ruled out.');
  var final = n === AI_CH_WIN && aiDays_(aTo, y) > AI_CH_DELAY;
  if (!final) notes.push(n < AI_CH_WIN ? 'Early read on ' + n + ' days after the change. The full read comes after ' + AI_CH_WIN + ' days.' : 'The last days may still gain conversions Google reports late.');
  var rows = [
    ['Conversions a day', sA.v / n, sB.v / n, 'num'], ['Cost per conversion', sA.v ? sA.c / sA.v : null, sB.v ? sB.c / sB.v : null, 'money'], ['Clicks a day', sA.k / n, sB.k / n, 'num'],
    ['Cost a day', sA.c / n, sB.c / n, 'money'], ['Click rate', sA.i ? sA.k / sA.i : null, sB.i ? sB.k / sB.i : null, 'share'], ['Conversion rate', sA.k ? sA.v / sA.k : null, sB.k ? sB.v / sB.k : null, 'share'], ['Cost per click', sA.k ? sA.c / sA.k : null, sB.k ? sB.c / sB.k : null, 'money']
  ];
  var cRow = { 'Conversions a day': [cA.v, cB.v], 'Cost per conversion': [cA.v ? cA.c / cA.v : null, cB.v ? cB.c / cB.v : null], 'Clicks a day': [cA.k, cB.k], 'Cost a day': [cA.c, cB.c], 'Click rate': [cA.i ? cA.k / cA.i : null, cB.i ? cB.k / cB.i : null], 'Conversion rate': [cA.k ? cA.v / cA.k : null, cB.k ? cB.v / cB.k : null], 'Cost per click': [cA.k ? cA.c / cA.k : null, cB.k ? cB.c / cB.k : null] };
  rows = rows.map(function(r){ var ch = r[1] && r[2] !== null ? r[2] / r[1] - 1 : null, cr = hasC ? cRow[r[0]] : null, cc = cr && cr[0] && cr[1] !== null ? cr[1] / cr[0] - 1 : null; return { m: r[0], a: r[1] === null ? null : Math.round(r[1] * 10000) / 10000, b: r[2] === null ? null : Math.round(r[2] * 10000) / 10000, k: r[3], ch: aiChPct_(ch), cc: aiChPct_(cc), net: ch !== null && cc !== null ? aiChPct_((1 + ch) / (1 + cc) - 1) : null }; });
  /* the chart: daily values for what changed, and what the comparison group says it would have been */
  var src = scopeName === 'Campaign' ? campS : (scopeName === 'Ad group' ? agS : acc), series = [];
  for (var d = bFrom; d <= aTo; d = aiAdd_(d, 1)){ var x = (src || {})[d] || aiChZero_(); series.push([d, Math.round(x.v * 100) / 100, Math.round(x.k), Math.round(x.c * 100) / 100]); }
  var r2 = function(v){ return Math.round(v * 100) / 100; };
  var lines = { v: { b: r2(sA.v / n), a: r2(sB.v / n), e: r2(sA.v / n * (hasC ? (cB.v + 0.5) / (cA.v + 0.5) : 1)) }, k: { b: r2(sA.k / n), a: r2(sB.k / n), e: r2(sA.k / n * (hasC ? (cB.k + 0.5) / (cA.k + 0.5) : 1)) }, c: { b: r2(sA.c / n), a: r2(sB.c / n), e: r2(sA.c / n * rcC) } };
  var expect = lines[key].e;
  var res = { state: 'measured', final: final, n: n, lag: L, scope: scopeName, ctrl: ctrl, basis: basis, verdict: verdict, how: how, conf: conf, lift: aiChPct_(how === 'saved' || how === 'wasted' ? liftC : lift), liftV: aiChPct_(lift), spend: aiChPct_(liftC), lines: lines, raw: aiChPct_(raw - 1), ctrlCh: hasC ? aiChPct_(rc - 1) : null, eff: aiChPct_(effLift), z: Math.round(z * 100) / 100, zc: Math.round(zC * 100) / 100,
    win: { bFrom: bFrom, bTo: bTo, aFrom: afterFrom, aTo: aTo }, rows: rows, series: series, before: Math.round((sA[key] / n) * 100) / 100, after: Math.round((sB[key] / n) * 100) / 100, expect: expect, overlap: over.slice(0, 6).map(function(o){ return { day: o.day, title: o.title, camp: o.camp }; }), notes: notes };
  res.text = aiChStory_(set, res);
  res.verdictText = aiChVerdictText_(res);
  res.next = aiNoDash_(((AI_CH_NEXT[set.cat] || AI_CH_NEXT.Other)[verdict]) || '');
  return res;
}
/* the read, in plain words, from the numbers only */
function aiChStory_(set, r){
  var unit = r.basis === 'conv' ? 'conversions' : 'clicks', what = r.scope === 'Account' ? 'the account' : 'the ' + r.scope.toLowerCase();
  var fmt = function(v){ return v >= 10 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1); };
  var s = [];
  s.push('In the ' + r.n + ' days after' + (r.lag ? ' learning' : '') + ', ' + what + ' got ' + fmt(r.after) + ' ' + unit + ' a day, ' + (r.after >= r.before ? 'up' : 'down') + ' from ' + fmt(r.before) + ' (' + aiChSigned_(r.raw) + ').');
  var cpa = r.rows[1];
  if (r.basis === 'conv' && cpa.a && cpa.b) s.push('Cost per conversion went from ' + aiMoney_(cpa.a) + ' to ' + aiMoney_(cpa.b) + '.');
  if (r.ctrl) s.push('Over the same days ' + r.ctrl + ' moved ' + aiChSigned_(r.ctrlCh) + ', so the change itself accounts for about ' + aiChSigned_(r.liftV) + ' in ' + unit + '.');
  var cost = r.rows[3];
  if (cost.a !== null && cost.b !== null && Math.abs(cost.b - cost.a) >= 1) s.push('Spend went from ' + aiMoney_(cost.a) + ' to ' + aiMoney_(cost.b) + ' a day' + (r.ctrl ? ', ' + aiChSigned_(r.spend) + ' after the comparison' : '') + '.');
  if (set.whole && set.cat === 'Status' && cost.a !== null && cost.b !== null){ var dv = r.rows[0]; if (dv.a !== null && dv.b !== null && cost.b < cost.a) s.push('In plain terms: about ' + aiMoney_(cost.a - cost.b) + ' a day saved, for about ' + fmt(Math.max(0, dv.a - dv.b)) + ' fewer ' + unit + ' a day.'); }
  return aiNoDash_(s.join(' '));
}
function aiChVerdictText_(r){
  var unit = r.basis === 'conv' ? 'conversions' : 'clicks';
  var v = { more: 'it brought more ' + unit, fewer: 'it cost ' + unit, saved: 'it saved money without losing ' + unit, wasted: 'it added spend without more ' + unit, more_dearer: 'it brought more ' + unit + ', each costing more', fewer_cheaper: 'it brought fewer ' + unit + ', each costing less' }[r.how] || (r.conf === 'thin' ? 'it is not clear yet, because the move is within normal swings for this little data' : 'it made no clear difference');
  var c = { strong: 'Strong evidence that ', likely: 'Most likely ', possible: 'Early signs that ' }[r.conf] || '';
  return aiNoDash_((c ? c + v : v.charAt(0).toUpperCase() + v.slice(1)) + '.');
}
/* ---------------- the run ---------------- */
function aiChStore_(){
  var s = aiStoreGet_('chlog', null);
  if (!s) return { v: AI_CH_V, sets: {}, pulled: {}, gone: {}, first: 0 };
  if (s.v !== AI_CH_V){
    /* a newer way of describing changes: read the last 30 days again, keep older history as it was */
    var keep = {}, cut = aiAdd_(aiToday_(), -29);
    Object.keys(s.sets || {}).forEach(function(id){ if (s.sets[id].day < cut) keep[id] = s.sets[id]; });
    s = { v: AI_CH_V, sets: keep, pulled: {}, gone: s.gone || {}, first: s.first || 0 };
  }
  return s;
}
function aiChangesRun_(force){
  var accts = aiAccounts_(false), today = aiToday_(), y = aiAdd_(today, -1), store = aiChStore_(), now = Date.now(), a = aiAds_();
  /* 1. new change events: from the last check (with a 2 day overlap) or the full 30 days Google keeps */
  var oldest = aiAdd_(today, -29), evJobs = [];
  accts.forEach(function(x){
    var last = store.pulled[x.id] ? Utilities.formatDate(new Date(store.pulled[x.id]), AI_TZ, 'yyyy-MM-dd') : '';
    var from = last && aiAdd_(last, -2) > oldest ? aiAdd_(last, -2) : oldest;
    evJobs.push({ cid: x.id, acct: x, q: "SELECT change_event.change_date_time, change_event.change_resource_type, change_event.resource_change_operation, change_event.changed_fields, change_event.client_type, change_event.old_resource, change_event.new_resource, change_event.campaign, change_event.ad_group, change_event.change_resource_name FROM change_event WHERE change_event.change_date_time >= '" + from + " 00:00:00' AND change_event.change_date_time <= '" + today + " 23:59:59' ORDER BY change_event.change_date_time DESC LIMIT 10000" });
    evJobs.push({ cid: x.id, acct: x, names: true, q: 'SELECT campaign.id, campaign.name, campaign.advertising_channel_type, campaign.status FROM campaign' });
  });
  var evRes = aiRun_(a.c, a.token, evJobs), failed = [], fresh = 0;
  var agNeed = {};
  for (var i = 0; i < evRes.length; i += 2){
    var x = evJobs[i].acct, r = evRes[i], nr = evRes[i + 1];
    if (r.error){ failed.push({ account: x.name, accountId: x.id, check: 'changes', error: r.error }); continue; }
    var names = { camps: {}, ags: {} };
    (nr.rows || []).forEach(function(cr){ names.camps[aiS_(cr, 'campaign.id')] = { name: aiS_(cr, 'campaign.name'), type: aiS_(cr, 'campaign.advertising_channel_type'), status: aiS_(cr, 'campaign.status') }; });
    var events = (r.rows || []).map(aiChParse_).filter(function(e){ return e.day && e.day <= today; });
    var L = aiChLookup_(a, x, events);
    Object.keys(L.ag).forEach(function(id){ names.ags[id] = L.ag[id]; });
    events.forEach(function(e){ aiChDescribe_(e, L, names); });
    var sets = aiChSets_(x, events, names);
    sets.forEach(function(s){
      if (store.gone[s.id]) return;
      var o = store.sets[s.id];
      /* the same set read again keeps its earlier read, unless more edits joined it */
      if (!o){ s.seen = now; store.sets[s.id] = s; fresh++; } else { s.seen = o.seen; s.read = o.read; s.res = o.count === s.count ? o.res : null; store.sets[s.id] = s; }
      if (s.agId) (agNeed[x.id] = agNeed[x.id] || {})[s.agId] = 1;
    });
    store.pulled[x.id] = now;
  }
  if (!store.first) store.first = now;
  /* 2. daily results for everything that still needs measuring */
  var open = Object.keys(store.sets).map(function(id){ return store.sets[id]; }).filter(function(s){ return !(s.res && s.res.final) || force === 'all'; });
  if (open.length > 400) open = open.sort(function(p, q){ return p.day < q.day ? 1 : -1; }).slice(0, 400);
  var from = open.reduce(function(m, s){ var f = aiAdd_(s.day, -AI_CH_WIN); return f < m ? f : m; }, y);
  if (from < aiAdd_(y, -400)) from = aiAdd_(y, -400);
  var S = { camp: {}, ag: {}, acct: {}, port: {} };
  if (open.length){
    var mJobs = [];
    accts.forEach(function(x){
      mJobs.push({ cid: x.id, acct: x, kind: 'camp', q: "SELECT campaign.id, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + from + "' AND '" + y + "'" });
      var need = Object.keys(agNeed[x.id] || {}).filter(aiIdOk_).slice(0, 150);
      open.forEach(function(s){ if (s.acctId === x.id && s.agId && need.indexOf(s.agId) < 0 && need.length < 150 && aiIdOk_(s.agId)) need.push(s.agId); });
      if (need.length) mJobs.push({ cid: x.id, acct: x, kind: 'ag', q: "SELECT ad_group.id, segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM ad_group WHERE segments.date BETWEEN '" + from + "' AND '" + y + "' AND ad_group.id IN (" + need.join(', ') + ')' });
    });
    aiRun_(a.c, a.token, mJobs).forEach(function(r, i){
      var j = mJobs[i]; if (r.error){ if (j.kind === 'camp') failed.push({ account: j.acct.name, accountId: j.acct.id, check: 'results', error: r.error }); return; }
      var tgt = j.kind === 'camp' ? (S.camp[j.acct.id] = {}) : (S.ag[j.acct.id] = {});
      (r.rows || []).forEach(function(row){
        var id = aiS_(row, j.kind === 'camp' ? 'campaign.id' : 'ad_group.id'), d = aiS_(row, 'segments.date'), v = { i: aiN_(row, 'metrics.impressions'), k: aiN_(row, 'metrics.clicks'), c: aiN_(row, 'metrics.cost_micros'), v: aiN_(row, 'metrics.conversions') };
        var m = tgt[id] = tgt[id] || {}, e = m[d] = m[d] || aiChZero_(); e.i += v.i; e.k += v.k; e.c += v.c; e.v += v.v;
        if (j.kind === 'camp'){ var am = S.acct[j.acct.id] = S.acct[j.acct.id] || {}, ae = am[d] = am[d] || aiChZero_(); ae.i += v.i; ae.k += v.k; ae.c += v.c; ae.v += v.v; var pe = S.port[d] = S.port[d] || aiChZero_(); pe.i += v.i; pe.k += v.k; pe.c += v.c; pe.v += v.v; }
      });
    });
  }
  /* 3. measure; a finished read is kept as it is */
  var all = Object.keys(store.sets).map(function(id){ return store.sets[id]; });
  open.forEach(function(s){ if (!S.acct[s.acctId]) return; try { s.res = aiChMeasure_(s, S, all, today); s.res.at = now; } catch (e) { s.res = { state: 'error', error: String(e.message || e).slice(0, 160) }; } });
  /* 4. keep the history tidy: forget old changes that showed no effect, keep every win and every loss */
  var cut = aiAdd_(today, -AI_CH_KEEP_DAYS), cutFlat = aiAdd_(today, -400);
  Object.keys(store.sets).forEach(function(id){ var s = store.sets[id], v = s.res && s.res.verdict; if (s.day < cut || (s.day < cutFlat && !(v === 'helped' || v === 'hurt' || v === 'mixed'))) delete store.sets[id]; });
  Object.keys(store.gone).forEach(function(id){ if (now - store.gone[id] > 45 * 864e5) delete store.gone[id]; });
  store.at = now; store.atText = Utilities.formatDate(new Date(), AI_TZ, "MMM d 'at' h:mm a") + ' Central'; store.failed = failed.slice(0, 40); store.fresh = fresh; store.accounts = accts.map(function(x){ return { id: x.id, name: x.name }; });
  aiStorePut_('chlog', store);
  return store;
}
/* what the page and Claude see: newest first, without anything in the Bin */
function aiChOut_(store){
  var bin = aiBinKeys_('changes');
  var sets = Object.keys(store.sets).map(function(id){ return store.sets[id]; }).filter(function(s){ return !bin[s.id]; }).sort(function(p, q){ return p.day < q.day ? 1 : (p.day > q.day ? -1 : (p.time < q.time ? 1 : -1)); });
  return { v: store.v, at: store.at || 0, atText: store.atText || '', first: store.first || 0, sets: sets, failed: store.failed || [], accounts: store.accounts || [], fresh: store.fresh || 0 };
}
/** Changes page: the saved history straight away */
function apiChangesCached(){
  if (!aiCanUse_()) return { denied: true };
  var s = aiStoreGet_('chlog', null); if (!s || s.v !== AI_CH_V) return { ok: true, changes: null, stale: true };
  return { ok: true, changes: aiChOut_(s), stale: Date.now() - (s.at || 0) > 3 * 3600000, expect: AI_CH_EXPECT };
}
/** Changes page: read new changes from Google Ads and measure them */
function apiChanges(force){
  if (!aiCanUse_()) return { denied: true };
  try {
    var s = aiStoreGet_('chlog', null);
    var out = !force && s && s.v === AI_CH_V && Date.now() - (s.at || 0) < 20 * 60000 ? s : aiChangesRun_(false);
    aiEnsureDaily_();
    return { ok: true, changes: aiChOut_(out), expect: AI_CH_EXPECT };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Claude's expert read of one change, on request */
function apiChangeRead(id){
  if (!aiCanUse_()) return { denied: true };
  try {
    var s = aiChStore_(), c = s.sets[String(id || '')];
    if (!c || aiBinKeys_('changes')[c.id]) return { error: 'That change could not be found.' };
    var r = c.res || {};
    var facts = { account: c.acct, campaign: c.camp, ad_group: c.ag, date: c.day, kind: c.cat, change: c.title, details: c.diff.slice(0, 15), made_by_google_automatically: c.auto, measured_on: r.scope, compared_with: r.ctrl, windows: r.win, days_each_side: r.n, learning_days_left_out: r.lag, final_read: r.final, basis: r.basis, metrics_per_day: r.rows, change_after_comparison_pct: r.lift, comparison_group_change_pct: r.ctrlCh, z_score: r.z, verdict: r.verdict, confidence: r.conf, overlapping_changes: r.overlap, notes: r.notes, daily: r.series };
    var j = aiClaudeJson_('You are a Google Ads strategist with decades of experience running lead generation for apartment communities. You judge whether a change in an account caused the results that followed, like a careful analyst: you separate cause from coincidence, consider seasonality, learning periods, conversion delay, overlapping changes and small numbers, and you say plainly when the data cannot tell. Use only the numbers given. Never mention demographics or who made the change. No em dashes, no bold. Reply with JSON only.',
      '[TASK:change_read]\nFacts: ' + JSON.stringify(facts).slice(0, 18000) + '\n\nWrite money as $1,234 (cents only under $1,000) and percentages with one decimal. JSON: {"verdict":"keep|revert|wait|adjust","headline":"one sentence verdict with the key number","why":["up to 4 short points on cause and effect, with numbers"],"next":"one concrete next step in Google Ads","watch":"what to check in two weeks"}', 1400);
    var out = { ok: true, verdict: /^(keep|revert|wait|adjust)$/.test(j.verdict) ? j.verdict : 'wait', headline: aiNoDash_(aiClean_(j.headline, 300)), why: (j.why || []).slice(0, 4).map(function(x){ return aiNoDash_(aiClean_(x, 300)); }), next: aiNoDash_(aiClean_(j.next, 300)), watch: aiNoDash_(aiClean_(j.watch, 300)), at: Date.now() };
    c.read = out; aiStorePut_('chlog', s);
    return out;
  } catch (e) { return { error: String(e.message || e) }; }
}
/* alerts for changes that hurt, for the Alerts page */
function aiChAlertItems_(){
  var s = aiStoreGet_('chlog', null); if (!s || s.v !== AI_CH_V) return [];
  var bin = aiBinKeys_('changes'), lim = aiAdd_(aiToday_(), -45), by = {};
  Object.keys(s.sets).forEach(function(id){ var c = s.sets[id], r = c.res || {}; if (bin[id] || c.day < lim || r.verdict !== 'hurt' || !(r.conf === 'strong' || r.conf === 'likely' || (r.conf === 'possible' && r.lift <= -30))) return; (by[c.acctId] = by[c.acctId] || []).push(c); });
  return Object.keys(by).map(function(acctId){
    var xs = by[acctId], a0 = xs[0];
    return { id: 'change_hurt', severity: xs.some(function(c){ return c.res.conf === 'strong'; }) ? 'high' : 'medium', category: 'Recent changes', account: a0.acct, accountId: acctId, key: 'alert:change_hurt:' + acctId, issue: AI_ALERT_ISSUE.change_hurt, link: aiLink_(acctId, 'campaigns'),
      title: xs.length + (xs.length === 1 ? ' recent change may have hurt results' : ' recent changes may have hurt results'), detail: 'Measured against the rest of the account over equal weeks before and after each change.', why: 'Catching a change that hurt early saves weeks of weaker results.', steps: ['Open the Changes page for the before and after numbers and the read on each one.', 'Revert or adjust the change, or give it one more week if the read is early.'],
      items: xs.slice(0, 30).map(function(c){ return [aiDateText_(c.day), c.title, c.camp || 'Account', (c.res.basis === 'conv' ? 'Conversions ' : 'Clicks ') + aiChSigned_(c.res.lift)]; }), cols: ['Date', 'Change', 'Campaign', 'Effect after comparison'], tool: 'changes', impact: null };
  });
}
function aiDailyChanges(){ return aiChangesRun_(false); }

/* ============================== Claude ============================== */
function aiAiCfg_(){ var c = aiJson_('AI_AI', {}); return { key: c.key || '', model: c.model || AI_MODEL_DEFAULT }; }
function aiSystem_(accts, pr, extra){
  var base = aiSystemBase_(accts), blocks = [{ type: 'text', text: base, cache_control: { type: 'ephemeral' } }];
  if (!pr){ if (extra) blocks.push({ type: 'text', text: extra }); return blocks; }
  var k = aiProjectKnowledge_(pr, 300000);
  blocks.push({ type: 'text', text: 'You are working inside the Vertex project "' + pr.name + '".' + (pr.description ? ' About it: ' + pr.description : '') + (pr.instructions ? '\n\nProject instructions (follow them):\n' + pr.instructions : '') + (pr.accounts && pr.accounts.length ? '\n\nAccounts this project is about: ' + pr.accounts.join(', ') + '.' : '') + (k.text ? '\n\n' + k.text : ''), cache_control: { type: 'ephemeral' } });
  if (extra) blocks.push({ type: 'text', text: extra });
  return blocks;
}
function aiSystemBase_(accts){
  var t = aiToday_();
  return [
    'You are Vertex Ads Intelligence, the Google Ads analyst for Vertex, a property management company in Riverton. You work for Vertex\'s marketing team and answer questions about the Google Ads accounts Vertex runs for its apartment communities, using live data from the tools.',
    'Today is ' + t + ' (Central time). Reports use complete days, so "last 30 days" ends yesterday.',
    'Vertex accounts: ' + accts.map(function(a){ return a.name; }).join(', ') + '.',
    '',
    'How to work',
    '- Always look at real data before answering. Start with get_performance; use run_gaql only for things get_performance cannot do (ads, policy status, ad strength, quality score, budgets, bidding, conversion goals, landing pages, Google recommendations). Use get_audit for "what should we fix" questions. Use get_status for anything about disapproved or limited ads, keywords or assets, campaigns that are not running, bid strategy or budget status. Use get_changes for what was changed in an account and whether a change helped or hurt; its effects are already measured against a comparison group, so quote them rather than recomputing.',
    '- Make several focused calls rather than one huge one. Compare with the previous period when the question is about change. Stop calling tools once you can answer.',
    '- If a query fails, read the error, fix the query and try again. Never guess numbers you did not get.',
    '- Fair Housing is a hard rule: never use, request or recommend age, gender, parental status, marital status, income, ZIP code or audience targeting, and never describe who the renters are. Those queries are blocked on purpose.',
    '',
    'How to answer',
    '- Lead with the answer in one or two sentences. Then the evidence, then what to do. Plain English, short paragraphs, specific numbers. Write like a sharp analyst briefing a busy marketing manager.',
    '- Do not use bold or em dashes. Use ## headings only for longer answers. Bullet lists are fine.',
    '- Show tables and charts with these blocks, which draw directly from a query result so the numbers are exact. Each tool result has a source id like q1 and column keys.',
    '```table',
    '{"source":"q1","columns":["campaign","cost","conversions","cpa"],"sort":"-cost","limit":10,"title":"Campaigns by cost"}',
    '```',
    '```chart',
    '{"source":"q2","type":"line","x":"date","y":["clicks"],"title":"Clicks by day"}',
    '```',
    '  Columns must be keys from that result. You may also use these calculated columns when their inputs are present: ctr, avg_cpc, cpa, conv_rate, cost_per_value. "type" is line (for dates) or bar. "sort" is a column key, with - for descending.',
    '- End with recommended fixes when there is something to do, most valuable first, at most 6:',
    '```fixes',
    '{"items":[{"title":"Add 6 negative keywords in Norra Brand Search","why":"These searches cost $212 in 30 days with no conversions.","priority":"high","account":"Norra","area":"searchterms"}]}',
    '```',
    '  priority is high, medium or low. area is one of campaigns, keywords, searchterms, ads, conversions, adgroups, overview.',
    '- Write numbers in prose only when they come from a tool result. Say when data is missing or limited.',
    '- Format numbers the Vertex way: money with a dollar sign and commas ($1,234, and cents only under $1,000 like $36.68), conversions as whole numbers (one decimal only under 10), percentages with one decimal (4.8%), changes as +6.4% or -6.4%, dates like Oct 4. Never print raw values like 36.6812 or 154.14 conversions.',
    '- The person may attach screenshots, PDFs or spreadsheets. Read them carefully and say when a number comes from an attachment rather than live Google Ads data.',
    '- Finish every answer with exactly one block of three short follow-up questions the person is likely to ask next, specific to what you found, each under 70 characters:',
    '```next',
    '["Which search terms drove the drop?","Compare with the same month last year","Write new headlines for Brand Search"]',
    '```'
  ].join('\n');
}
/* PDFs from the project ride along at the start of the conversation */
function aiWithDocs_(messages, pr){
  if (!pr) return messages;
  var pdfs = aiProjectKnowledge_(pr, 1).pdfs;
  if (!pdfs.length || !messages.length) return messages;
  var m = JSON.parse(JSON.stringify(messages)), first = m[0], c = Array.isArray(first.content) ? first.content : [{ type: 'text', text: String(first.content) }];
  var docs = pdfs.map(function(d){ return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: d.data }, title: d.name }; });
  docs[docs.length - 1].cache_control = { type: 'ephemeral' };
  var lead = c.filter(function(b){ return b.type === 'tool_result'; }), rest = c.filter(function(b){ return b.type !== 'tool_result'; });
  first.content = lead.concat(docs).concat(rest);
  return m;
}
var AI_TOOLS = [
  { name: 'list_accounts', description: 'List the Vertex Google Ads accounts (name and id).', input_schema: { type: 'object', properties: {} } },
  { name: 'get_performance', description: 'Performance data with an optional breakdown, the same engine as the Explore page. Use this first for most questions. Returns a table with a source id.',
    input_schema: { type: 'object', properties: {
      accounts: { type: 'array', items: { type: 'string' }, description: 'Account names or ids, or ["all"].' },
      breakdown: { type: 'array', items: { type: 'string', enum: Object.keys(AI_DIMS) }, description: 'Up to 2. Empty for account totals.' },
      metrics: { type: 'array', items: { type: 'string', enum: Object.keys(AI_METRICS) } },
      period: { type: 'string', enum: Object.keys(AI_PERIODS).concat(['custom']) },
      from: { type: 'string', description: 'YYYY-MM-DD, with period custom' }, to: { type: 'string', description: 'YYYY-MM-DD, with period custom' },
      compare_previous: { type: 'boolean', description: 'Adds a change % column against the previous period of the same length.' },
      compare_to: { type: 'string', enum: ['previous', 'year'], description: 'previous: the period just before. year: the same dates last year. Implies a change column.' },
      sort_by: { type: 'string', enum: Object.keys(AI_METRICS) },
      limit: { type: 'integer', description: 'Rows, default 50, max 200.' },
      filters: { type: 'object', properties: { min_impressions: { type: 'number' }, min_clicks: { type: 'number' }, min_cost: { type: 'number' }, contains: { type: 'string' } } }
    }, required: ['accounts'] } },
  { name: 'run_gaql', description: 'Run a read only Google Ads Query Language query on one or more Vertex accounts. Allowed FROM: ' + AI_FROM_OK.join(', ') + '. Metrics need a segments.date filter. cost_micros is returned in dollars as cost. Age, gender, parental status, income, location and audience fields are blocked (Fair Housing).',
    input_schema: { type: 'object', properties: { accounts: { type: 'array', items: { type: 'string' } }, query: { type: 'string' } }, required: ['accounts', 'query'] } },
  { name: 'get_audit', description: 'The latest daily audit findings (severity, money at stake, fix) for some or all accounts.',
    input_schema: { type: 'object', properties: { accounts: { type: 'array', items: { type: 'string' } }, severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] } } } },
  { name: 'get_status', description: 'Google\'s own live status for campaigns, ad groups, ads, keywords, asset groups, assets and the account budget: what is not running, disapproved, limited by policy, limited by budget, held back by the bid strategy or under review, each with the fix and a Google Ads link. Checked within the last 3 hours.',
    input_schema: { type: 'object', properties: { accounts: { type: 'array', items: { type: 'string' } }, severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low', 'info'] }, kind: { type: 'string', enum: ['Ads and policy', 'Budget', 'Bidding', 'Keywords', 'Assets', 'Setup', 'Reach'] } } } },
  { name: 'get_changes', description: 'Changes made in Google Ads (saved every day, so older than Google\'s 30 days), each with what it changed before and after and its measured effect: conversions (or clicks) a day before and after, against a comparison group that did not change, with a verdict (helped, hurt, mixed, no clear effect, too early) and confidence. Who made a change is not available.',
    input_schema: { type: 'object', properties: { accounts: { type: 'array', items: { type: 'string' } }, days: { type: 'integer', description: 'How far back, default 90.' }, verdict: { type: 'string', enum: ['helped', 'hurt', 'mixed', 'flat', 'early'] }, kind: { type: 'string', enum: AI_CH_CATS } } } }
];
function aiClaude_(cfg, system, messages, opts){
  opts = opts || {};
  var sys = typeof system === 'string' ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system;
  var body = { model: opts.model || cfg.model, max_tokens: opts.maxTokens || 4096, system: sys, messages: messages };
  if (opts.tools !== false){ var tools = JSON.parse(JSON.stringify(AI_TOOLS.concat(opts.extraTools || []))); tools[tools.length - 1].cache_control = { type: 'ephemeral' }; body.tools = tools; if (opts.toolChoice) body.tool_choice = opts.toolChoice; }
  var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(body) });
  var code = r.getResponseCode(), j = {};
  try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (code === 200) return j;
  var m = (j.error && j.error.message) || ('HTTP ' + code);
  if (code === 401) m = 'The Claude API key was not accepted. An admin can update it under Settings.';
  else if (code === 429 || code === 529 || code === 503) m = 'Claude is busy right now. Please try again in a moment.';
  else if (code === 400 && /model/i.test(m)) m = 'Claude did not recognise the model name "' + (opts.model || cfg.model) + '". An admin can change it under Settings.';
  throw new Error(m);
}

/* ============================== conversations ============================== */
function aiChatsKey_(){ return 'AI_CHATS_' + aiHash_(aiViewer_()); }
/* the list of a person's chats lives in a Drive file, older versions kept it in a property */
function aiChatIndex_(){
  var k = aiChatsKey_(), list = aiStoreGet_('chats_' + k, null);
  if (list === null){ list = aiJson_(k, []); if (list.length){ aiStorePut_('chats_' + k, list); aiP_().deleteProperty(k); } }
  return list || [];
}
function aiSaveIndex_(list){ aiStorePut_('chats_' + aiChatsKey_(), list.slice(0, 300)); }
function aiLoadChat_(id){
  var e = aiChatIndex_().filter(function(x){ return x.id === id; })[0];
  if (!e) return null;
  var c = aiReadFile_(e.fileId); if (!c || c.owner !== aiViewer_()) return null;
  c._fileId = e.fileId; return c;
}
function aiSaveChat_(c, keepOrder){
  var fid = c._fileId; delete c._fileId;
  if (!keepOrder) c.updated = Date.now();
  fid = aiWriteFile_(fid, 'chat-' + c.id + '.json', c);
  c._fileId = fid;
  var all = aiChatIndex_(), old = all.filter(function(x){ return x.id === c.id; })[0], entry = { id: c.id, title: c.title, updated: c.updated, fileId: fid, project: c.project || '', pinned: old && old.pinned ? old.pinned : 0, memo: c.memo || (old && old.memo) || '' };
  if (keepOrder && old){ all[all.indexOf(old)] = entry; aiSaveIndex_(all); return; }
  var list = all.filter(function(x){ return x.id !== c.id; });
  list.unshift(entry);
  aiSaveIndex_(list);
}
function aiCtxLine_(ctx){
  ctx = ctx || {};
  var bits = [];
  if (ctx.accounts && ctx.accounts.length) bits.push('accounts in focus: ' + ctx.accounts.join(', '));
  if (ctx.period){ var r = aiRangeFor_(ctx); bits.push('period: ' + r.label + ' (' + r.from + ' to ' + r.to + ')'); if (ctx.compare === 'year' || ctx.compare === 'previous') bits.push('compare with ' + r.compareLabel + ' (' + r.prevFrom + ' to ' + r.prevTo + ')'); }
  return bits.length ? '\n\n[Context from the app: ' + bits.join('; ') + '.]' : '';
}
function aiTrimResults_(res){ var o = {}; Object.keys(res || {}).forEach(function(k){ var r = res[k]; o[k] = { columns: r.columns, rows: r.rows.slice(0, 500), label: r.label, rowCount: r.rowCount, kinds: r.kinds, labels: r.labels, spec: r.spec }; }); return o; }
function aiPublicChat_(c){ var pr = c.project ? aiProjectLoad_(c.project) : null; return { id: c.id, title: c.title, display: c.display.map(function(d){ if (!d.att) return d; var o = {}; Object.keys(d).forEach(function(k){ if (k !== 'att') o[k] = d[k]; }); return o; }), results: aiTrimResults_(c.results), running: c.running || false, project: pr && aiProjCan_(pr, 'use') ? { id: pr.id, name: pr.name } : null }; }

function apiChats(){ if (!aiCanUse_()) return { denied: true }; var names = {}, ix = aiProjIndex_(); Object.keys(ix).forEach(function(k){ names[k] = ix[k].name; }); return { ok: true, chats: aiChatIndex_().map(function(x){ return { id: x.id, title: x.title, updated: x.updated, project: x.project && names[x.project] ? x.project : '', projectName: x.project ? names[x.project] || '' : '', pinned: x.pinned || 0 }; }) }; }
function apiChatLoad(id){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
  return { ok: true, chat: aiPublicChat_(c) };
}
function apiChatDelete(id){
  if (!aiCanUse_()) return { denied: true };
  var e = aiChatIndex_().filter(function(x){ return x.id === id; })[0];
  if (e){ try { DriveApp.getFileById(e.fileId).setTrashed(true); } catch (x) {} }
  aiSaveIndex_(aiChatIndex_().filter(function(x){ return x.id !== id; }));
  return { ok: true };
}
/** Adds the person's message. Returns the conversation id to step through. */
function apiChatSend(id, text, ctx, projectId, files){
  if (!aiCanUse_()) return { denied: true };
  try {
    text = aiClean_(String(text || '').replace(/\r/g, ''), 6000);
    if (!text) return { error: 'Type a question first.' };
    if (!aiAiCfg_().key) return { error: 'Claude is not connected yet. An admin can add the API key under Settings.' };
    var c = id ? aiLoadChat_(id) : null;
    if (!c){
      c = { id: 'c' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), owner: aiViewer_(), title: text.replace(/\s+/g, ' ').slice(0, 70), created: Date.now(), messages: [], display: [], results: {}, qn: 0, project: '' };
      if (projectId){ var pj = aiProjectLoad_(projectId); if (!pj || !aiProjCan_(pj, 'use')) return { error: 'That project could not be found.' }; c.project = projectId; }
    }
    if (c.running) return { error: 'Wait for the current answer to finish first.' };
    aiAddTurn_(c, text, ctx, aiAtts_(files));
    aiSaveChat_(c);
    return { ok: true, id: c.id, title: c.title, project: c.project || '' };
  } catch (e) { return { error: String(e.message || e) }; }
}
/* Claude can read about this much of a conversation at once. Older query results are trimmed first. */
var AI_CTX_CHARS = 360000;
function aiBlockSize_(b){
  if (b.type === 'image') return 6000;
  if (b.type === 'document') return 25000;
  if (b.type === 'tool_result') return typeof b.content === 'string' ? b.content.length : JSON.stringify(b.content || '').length;
  if (b.type === 'text') return String(b.text || '').length;
  return JSON.stringify(b).length;
}
function aiMsgBlocks_(m){ return Array.isArray(m.content) ? m.content : [{ type: 'text', text: String(m.content || '') }]; }
/** A copy of the messages that fits in Claude's reading room. Oldest results shrink first; nothing is lost from the saved chat. */
function aiFitContext_(messages, budget){
  var total = 0;
  messages.forEach(function(m){ aiMsgBlocks_(m).forEach(function(b){ total += aiBlockSize_(b); }); });
  if (total <= budget) return messages;
  var out = messages.slice(), last = out.length - 1;
  function shrink(from, to, cap, kinds){
    for (var i = from; i < to && total > budget; i++){
      var m = out[i], changed = false;
      var blocks = aiMsgBlocks_(m).map(function(b){
        if (total <= budget || kinds.indexOf(b.type) < 0) return b;
        var t = b.type === 'tool_result' ? (typeof b.content === 'string' ? b.content : JSON.stringify(b.content || '')) : String(b.text || '');
        if (t.length <= cap) return b;
        var cut = t.slice(0, cap) + '\n[Trimmed to save room. The full result is still saved under its source id, so tables in the answer can use it.]';
        total -= t.length - cut.length; changed = true;
        if (b.type === 'tool_result'){ var o = { type: 'tool_result', tool_use_id: b.tool_use_id, content: cut }; if (b.is_error) o.is_error = true; return o; }
        return { type: 'text', text: cut };
      });
      if (changed) out[i] = { role: m.role, content: blocks };
    }
  }
  function cap(n, share){ return Math.max(200, Math.min(n, Math.floor(budget * share))); }
  shrink(0, last, cap(3000, 0.05), ['tool_result']);
  shrink(0, last, cap(4000, 0.05), ['text']);
  shrink(last, last + 1, cap(9000, 0.4), ['tool_result']);
  shrink(0, last, cap(800, 0.02), ['tool_result']);
  shrink(last, last + 1, cap(3500, 0.2), ['tool_result']);
  return out;
}
/** The data is in: asks for the answer itself, with no more steps. */
function aiFinishMessages_(messages, why){
  var ask = 'You have what you need. Write the final answer now from the results above, without calling any more tools. Lead with the answer, then the tables and actions that matter most. Keep it focused so it fits in one reply.';
  if (why === 'max_tokens') ask += ' Your last reply ran out of room, so keep this one shorter: at most 3 tables and 6 actions.';
  if (why === 'steps') ask += ' The step limit has been reached.';
  return messages.concat([{ role: 'assistant', content: [{ type: 'text', text: 'I have gathered the data for this question. I will write the answer next.' }] }, { role: 'user', content: [{ type: 'text', text: ask }] }]);
}
/** Closes a table or chart block that was cut off, so the page still shows the rest. */
function aiCloseFences_(t){
  t = String(t || '').trim();
  var n = (t.match(/```/g) || []).length;
  if (n % 2){ var i = t.lastIndexOf('```'); t = t.slice(0, i).trim(); }
  return t;
}
/** One thinking step: asks Claude what to do next. */
function apiChatStep(id){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
  var turn = c.display[c.display.length - 1];
  try {
    var cfg = aiAiCfg_(), accts = aiAccounts_(false), pr = c.project ? aiProjectLoad_(c.project) : null;
    if (pr && !aiProjCan_(pr, 'use')) pr = null;
    var fin = c.finish || 0, lastMsg = c.messages[c.messages.length - 1];
    var hasData = !!(lastMsg && lastMsg.role === 'user' && aiMsgBlocks_(lastMsg).some(function(b){ return b.type === 'tool_result'; }));
    var opt = c.deep ? { model: aiDeepModel_(), maxTokens: 8000 } : {}; if (pr) opt.extraTools = AI_PROJECT_TOOLS;
    var msgs = aiPrepMessages_(c.messages);
    if (fin && hasData){ msgs = aiFinishMessages_(msgs, c.lastStop); opt.toolChoice = { type: 'none' }; }
    if (fin >= 3) opt.model = cfg.model;
    msgs = aiFitContext_(msgs, fin >= 2 ? AI_CTX_CHARS / 2 : AI_CTX_CHARS);
    var j = aiClaude_(cfg, aiSystem_(accts, pr, aiSystemExtra_(c)), fin >= 2 ? msgs : aiWithDocs_(msgs, pr), opt);
    var stop = String(j.stop_reason || '');
    var blocks = (j.content || []).filter(function(b){ return (b.type === 'text' && String(b.text || '').trim()) || b.type === 'tool_use'; }).map(function(b){
      return b.type === 'text' ? { type: 'text', text: b.text } : { type: 'tool_use', id: b.id, name: b.name, input: b.input || {} };
    });
    var text = blocks.filter(function(b){ return b.type === 'text'; }).map(function(b){ return b.text; }).join('\n\n').trim();
    var calls = blocks.filter(function(b){ return b.type === 'tool_use'; });
    turn.diag = (turn.diag || []).concat([{ at: Date.now(), try: fin, stop: stop || 'none', model: String(j.model || opt.model || cfg.model), inTok: (j.usage && j.usage.input_tokens) || 0, outTok: (j.usage && j.usage.output_tokens) || 0, got: (j.content || []).map(function(b){ return b.type; }).join(',') }]).slice(-30);
    var wantsTools = calls.length > 0 && stop === 'tool_use' && !opt.toolChoice && (c.rounds || 0) < aiRounds_(c);
    if (wantsTools){
      c.messages.push({ role: 'assistant', content: blocks });
      c.finish = 0; turn.writing = false;
      if (text) turn.steps.push({ kind: 'note', text: aiNoDash_(text) });
      var out = calls.map(function(b){ var s = { kind: 'tool', id: b.id, name: b.name, label: aiStepLabel_(b.name, b.input), status: 'running' }; turn.steps.push(s); return s; });
      aiSaveChat_(c);
      return { ok: true, status: 'tools', steps: turn.steps, calls: out };
    }
    var answered = !calls.length && text && ['max_tokens', 'refusal', 'model_context_window_exceeded'].indexOf(stop) < 0;
    if (answered){
      c.messages.push({ role: 'assistant', content: [{ type: 'text', text: text }] });
      turn.text = aiNoDash_(text); turn.status = 'done'; turn.retry = false; turn.writing = false;
      c.running = false; c.finish = 0; c.partial = ''; c.memo = aiMemo_(turn.text);
      aiSaveChat_(c);
      return { ok: true, status: 'done', turn: turn, results: aiTrimResults_(c.results) };
    }
    /* nothing usable came back: write the answer from the same data, up to three more times */
    c.lastStop = calls.length && stop === 'tool_use' ? 'steps' : (stop || 'empty');
    if (text && text.length > String(c.partial || '').length) c.partial = text;
    if (fin < 3){
      c.finish = fin + 1; turn.writing = true;
      aiSaveChat_(c);
      return { ok: true, status: 'again', steps: turn.steps };
    }
    var best = String(c.partial || '');
    c.finish = 0; c.partial = ''; c.running = false; turn.writing = false; turn.status = 'done';
    if (best.length > 600){
      turn.text = aiNoDash_(aiCloseFences_(best)); turn.retry = false;
      c.messages.push({ role: 'assistant', content: [{ type: 'text', text: turn.text }] });
      c.memo = aiMemo_(turn.text);
    } else { turn.text = ''; turn.retry = true; }
    Logger.log('Chat ' + c.id + ' gave no answer: ' + JSON.stringify(turn.diag.slice(-4)));
    aiSaveChat_(c);
    return { ok: true, status: 'done', turn: turn, results: aiTrimResults_(c.results) };
  } catch (e) {
    turn.status = 'error'; turn.error = String(e.message || e); turn.writing = false; c.running = false; c.finish = 0;
    aiSaveChat_(c);
    return { ok: true, status: 'error', turn: turn };
  }
}
/** Writes the answer again from the data already gathered, without running the steps again. */
function apiChatFinish(id){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
  if (c.running) return { error: 'Wait for the current answer to finish first.' };
  var turn = c.display[c.display.length - 1];
  if (!turn || turn.role !== 'assistant') return { error: 'There is nothing to finish here.' };
  var last = c.messages[c.messages.length - 1];
  if (!last || last.role !== 'user') return { error: 'This answer is already written. Use Ask again to run it fresh.' };
  c.finish = 1; c.lastStop = 'retry'; c.running = true;
  turn.status = 'running'; turn.retry = false; turn.text = ''; turn.error = ''; turn.writing = true;
  aiSaveChat_(c);
  return { ok: true, turn: turn };
}
/** Runs the tool calls Claude asked for and records their results. */
function apiChatTools(id){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
  var last = c.messages[c.messages.length - 1], turn = c.display[c.display.length - 1];
  if (!last || last.role !== 'assistant') return { ok: true, steps: turn.steps };
  var calls = (last.content || []).filter(function(b){ return b.type === 'tool_use'; });
  var results = calls.map(function(b){
    var step = turn.steps.filter(function(s){ return s.id === b.id; })[0] || {};
    var r;
    try { r = aiRunTool_(c, b.name, b.input || {}); } catch (e) { r = { error: String(e.message || e) }; }
    if (r.error){ step.status = 'error'; step.summary = r.error.slice(0, 160); return { type: 'tool_result', tool_use_id: b.id, content: r.error, is_error: true }; }
    step.status = 'done'; step.summary = r.summary; step.source = r.qid || ''; step.query = r.query || ''; if (r.label) step.label = r.label;
    return { type: 'tool_result', tool_use_id: b.id, content: r.content };
  });
  c.rounds = (c.rounds || 0) + 1;
  if (c.rounds >= aiRounds_(c)) results.push({ type: 'text', text: 'You have used the maximum number of steps. Write your final answer now with what you have, without calling more tools.' });
  c.messages.push({ role: 'user', content: results });
  aiSaveChat_(c);
  return { ok: true, steps: turn.steps };
}
/** Marks a running answer as stopped. */
function apiChatStop(id){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { ok: true };
  var turn = c.display[c.display.length - 1];
  if (turn && turn.status === 'running'){ turn.status = 'stopped'; turn.steps.forEach(function(s){ if (s.status === 'running') s.status = 'stopped'; }); }
  c.running = false; c.finish = 0; aiSaveChat_(c);
  return { ok: true, turn: turn };
}
function aiStepLabel_(name, inp){
  var acc = inp.accounts && inp.accounts.length ? (inp.accounts.length > 3 ? inp.accounts.length + ' accounts' : inp.accounts.join(', ')) : 'all accounts';
  if (/^all$/i.test(String(inp.accounts && inp.accounts[0]))) acc = 'all accounts';
  if (name === 'list_accounts') return 'Listing Vertex accounts';
  if (name === 'read_project_chat'){ var ref = aiClean_(inp.chat, 60); return /^c[0-9a-f]{8,}$/i.test(ref) ? 'Opening an earlier chat in this project' : 'Reading the project chat "' + ref + '"'; }
  if (name === 'get_audit') return 'Reading the latest audit for ' + acc;
  if (name === 'get_status') return 'Checking Google\'s status for ' + acc;
  if (name === 'get_changes') return 'Reading the change history for ' + acc;
  if (name === 'run_gaql'){ var f = aiFields_(String(inp.query || '')); return 'Querying ' + (f ? f.from.replace(/_/g, ' ') : 'Google Ads') + ' for ' + acc; }
  if (name === 'get_performance'){
    var sp = aiExploreSpec_(inp), r = aiRange_(sp.period, sp.from, sp.to);
    return 'Pulling ' + sp.metrics.slice(0, 3).map(function(m){ return AI_METRICS[m].label.toLowerCase(); }).join(', ') + (sp.breakdown.length ? ' by ' + sp.breakdown.map(function(d){ return AI_DIMS[d].label.toLowerCase(); }).join(' and ') : '') + ' for ' + acc + ', ' + r.label.toLowerCase();
  }
  return 'Working';
}
/* a result goes to Claude as compact JSON, and is kept in full for tables and charts */
function aiKeep_(c, t, label, query){
  c.qn = (c.qn || 0) + 1;
  var qid = 'q' + c.qn;
  c.results[qid] = { columns: t.columns, rows: t.rows.slice(0, AI_RESULT_ROWS_STORED), label: label, query: query || '', rowCount: t.rows.length };
  var rows = t.rows.slice(0, AI_RESULT_ROWS_TO_MODEL), payload;
  while (true){
    payload = JSON.stringify({ source: qid, columns: t.columns, rows: rows, total_rows: t.rows.length, rows_shown: rows.length, totals: t.totals || undefined, notes: t.notes && t.notes.length ? t.notes : undefined, range: t.range ? t.range.text : undefined });
    if (payload.length < 40000 || rows.length <= 10) break;
    rows = rows.slice(0, Math.floor(rows.length / 2));
  }
  return { qid: qid, content: payload, summary: t.rows.length.toLocaleString('en-US') + (t.rows.length === 1 ? ' row' : ' rows'), query: query || '' };
}
function aiRunTool_(c, name, inp){
  if (name === 'list_accounts'){
    var l = aiAccounts_(false);
    return { content: JSON.stringify(l), summary: l.length + ' accounts' };
  }
  if (name === 'get_performance'){
    var sp = aiExploreSpec_(inp); sp.limit = Math.min(200, Number(inp.limit) || 50);
    var r = aiExplore_(sp), cols = r.columns.map(function(x){ return x.key; });
    var t = { columns: cols, rows: r.rows, totals: r.totals, notes: r.notes, range: r.range };
    var k = aiKeep_(c, t, aiStepLabel_(name, inp), 'Explore: ' + JSON.stringify({ accounts: r.accounts.length > 3 ? r.accounts.length + ' accounts' : r.accounts, breakdown: sp.breakdown, metrics: sp.metrics, period: r.range.text }));
    c.results[k.qid].kinds = r.columns.map(function(x){ return x.kind; });
    c.results[k.qid].spec = { accounts: sp.accounts, breakdown: sp.breakdown, metrics: sp.metrics, period: sp.period, from: sp.from, to: sp.to, compare: sp.compare || '' };
    c.results[k.qid].labels = r.columns.map(function(x){ return x.label; });
    return k;
  }
  if (name === 'run_gaql'){
    var g = aiGaql_(inp.accounts, inp.query);
    if (g.error) return { error: g.error };
    var kk = aiKeep_(c, g, aiStepLabel_(name, inp), g.query);
    if (g.errors && g.errors.length) kk.content = kk.content.slice(0, -1) + ',"skipped":' + JSON.stringify(g.errors.slice(0, 5)) + '}';
    return kk;
  }
  if (name === 'read_project_chat') return aiReadProjectChat_(c, inp);
  if (name === 'get_audit'){
    var a = aiAuditLatest_();
    if (!a) return { error: 'No audit has been run yet. Ask the person to run one from the Audit page, or answer from performance data.' };
    var want = inp.accounts && inp.accounts.length && !/^all$/i.test(String(inp.accounts[0])) ? aiResolve_(inp.accounts).map(function(x){ return x.id; }) : null;
    var dis = aiStoreGet_('dismissed', {}), now = Date.now(), binA = aiBinKeys_('audit');
    var f = a.findings.filter(function(x){ return (!want || want.indexOf(x.accountId) > -1) && (!inp.severity || x.severity === inp.severity) && !(dis[x.key] && dis[x.key].until > now) && !binA[x.key]; });
    var rows = f.map(function(x){ return [x.account, x.severity, x.category, x.title, x.impact, x.fix, x.area]; });
    var kq = aiKeep_(c, { columns: ['account', 'severity', 'category', 'finding', 'at_stake', 'fix', 'area'], rows: rows }, aiStepLabel_(name, inp), 'Audit from ' + a.atText);
    kq.summary = f.length + (f.length === 1 ? ' finding' : ' findings');
    return kq;
  }
  if (name === 'get_status'){
    var sNow = aiStoreGet_('status', null);
    if (!sNow || sNow.v !== AI_STATUS_V || Date.now() - (sNow.fullAt || sNow.at) > 3 * 3600000) sNow = aiStatusRun_('');
    var wantS = inp.accounts && inp.accounts.length && !/^all$/i.test(String(inp.accounts[0])) ? aiResolve_(inp.accounts).map(function(x){ return x.id; }) : null, hid = aiStatusHidden_(), binS = aiBinKeys_('status');
    var fs = sNow.items.filter(function(x){ return (!wantS || wantS.indexOf(x.acctId) > -1) && (!inp.severity || x.sev === inp.severity) && (!inp.kind || AI_ST[x.c].kind === inp.kind) && !hid[x.k] && !binS[x.k]; });
    var rowsS = fs.map(function(x){ return [x.acct, x.sev, AI_ST[x.c].t, x.lvl, x.camp || '', x.ag || '', x.name || '', x.det || '', x.tip || AI_ST[x.c].steps[0], x.link]; });
    var ks = aiKeep_(c, { columns: ['account', 'severity', 'issue', 'level', 'campaign', 'ad_group', 'item', 'detail', 'fix', 'link'], rows: rowsS }, aiStepLabel_(name, inp), 'Status checked ' + (sNow.fullAtText || sNow.atText));
    ks.summary = fs.length + (fs.length === 1 ? ' issue' : ' issues');
    return ks;
  }
  if (name === 'get_changes'){
    var cs = aiStoreGet_('chlog', null);
    if (!cs || cs.v !== AI_CH_V || Date.now() - (cs.at || 0) > 6 * 3600000) cs = aiChangesRun_(false);
    var oc = aiChOut_(cs), wantC = inp.accounts && inp.accounts.length && !/^all$/i.test(String(inp.accounts[0])) ? aiResolve_(inp.accounts).map(function(x){ return x.id; }) : null, sinceC = aiAdd_(aiToday_(), -(Number(inp.days) > 0 ? Math.min(730, Number(inp.days)) : 90));
    var vOf = function(s){ var r = s.res || {}; return r.state === 'measured' ? r.verdict : 'early'; };
    var fc = oc.sets.filter(function(s){ return s.day >= sinceC && (!wantC || wantC.indexOf(s.acctId) > -1) && (!inp.verdict || vOf(s) === inp.verdict) && (!inp.kind || s.cat === inp.kind); });
    var rowsC = fc.map(function(s){ var r = s.res || {}; return [s.day, s.acct, s.camp || '', s.ag || '', s.cat, s.title, (s.diff || []).slice(0, 6).map(function(x){ return x.f + ': ' + (x.a || 'none') + ' to ' + (x.b || 'none'); }).join('; '), vOf(s), r.conf || '', r.lift === undefined ? '' : r.lift, r.basis || '', r.before === undefined ? '' : r.before, r.after === undefined ? '' : r.after, r.ctrlCh === undefined || r.ctrlCh === null ? '' : r.ctrlCh, r.scope || '', (r.text ? r.text + ' ' + (r.verdictText || '') : (r.state === 'early' ? 'Too early to judge' : '')), s.auto ? 'yes' : 'no']; });
    var kc = aiKeep_(c, { columns: ['date', 'account', 'campaign', 'ad_group', 'kind', 'change', 'details', 'verdict', 'confidence', 'effect_pct_after_comparison', 'basis', 'before_per_day', 'after_per_day', 'comparison_change_pct', 'measured_on', 'read', 'auto_applied_by_google'], rows: rowsC }, aiStepLabel_(name, inp), 'Change history checked ' + (cs.atText || ''));
    kc.summary = fc.length + (fc.length === 1 ? ' change' : ' changes');
    return kc;
  }
  return { error: 'Unknown tool ' + name };
}

/* ============================== monday.com ============================== */
function aiMondayCfg_(){ var m = aiJson_('AI_MONDAY', {}); return { token: m.token || '', board: aiDigits_(m.board) }; }
function apiMondayAdd(item){
  if (!aiCanUse_()) return { denied: true };
  var m = aiMondayCfg_();
  if (!m.token || !m.board) return { error: 'monday.com is not connected. An admin can add the token and board under Settings.' };
  item = item || {};
  var title = aiClean_(item.title, 240) || 'Google Ads fix';
  if (item.account) title = aiClean_(item.account, 60) + ': ' + title;
  var body = [aiClean_(item.why, 1500), item.fix ? 'Fix: ' + aiClean_(item.fix, 1500) : '', item.link ? 'Open in Google Ads: ' + aiClean_(item.link, 400) : '', 'Added from Vertex Ads Intelligence by ' + aiViewer_()].filter(function(x){ return x; }).join('\n\n');
  function gql(query, vars){
    var r = UrlFetchApp.fetch('https://api.monday.com/v2', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: m.token, 'API-Version': '2024-10' }, payload: JSON.stringify({ query: query, variables: vars }) });
    var j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
    if (r.getResponseCode() !== 200 || j.errors || j.error_message) throw new Error('monday.com said: ' + ((j.errors && j.errors[0] && j.errors[0].message) || j.error_message || ('HTTP ' + r.getResponseCode())));
    return j.data;
  }
  try {
    var d = gql('mutation ($b: ID!, $n: String!) { create_item (board_id: $b, item_name: $n) { id } }', { b: m.board, n: title });
    var iid = d.create_item.id;
    gql('mutation ($i: ID!, $t: String!) { create_update (item_id: $i, body: $t) { id } }', { i: iid, t: body.replace(/\n/g, '<br>') });
    return { ok: true, id: iid };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== settings ============================== */
function aiMask_(s, keep){ s = String(s || ''); return s ? ('••••' + s.slice(-(keep || 4))) : ''; }
function aiFmtId_(d){ d = aiDigits_(d); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d; }
function aiTrigger_(){ return ScriptApp.getProjectTriggers().filter(function(t){ return t.getHandlerFunction() === 'aiDailyAudit'; })[0] || null; }
function apiAdminState(){
  if (!aiIsAdmin_()) return { denied: true };
  var c = aiCreds_(), ai = aiAiCfg_(), m = aiMondayCfg_(), acc = aiJson_('AI_ACCOUNTS', null);
  return { ok: true, creds: { ready: aiReady_(c), devToken: aiMask_(c.devToken), clientId: aiMask_(c.clientId, 18), hasSecret: !!c.clientSecret, hasRefresh: !!c.refreshToken, managerId: aiFmtId_(c.managerId), apiVersion: c.apiVersion || AI_API_DEFAULT },
    ai: { hasKey: !!ai.key, key: aiMask_(ai.key), model: ai.model, deepModel: aiDeepModel_() }, feedback: aiFeedbackSummary_(), monday: { hasToken: !!m.token, board: m.board },
    users: aiUsers_(), admins: aiAdmins_(), owner: aiOwner_(), audit: aiAuditCfg_(), auditOn: !!aiTrigger_(), adsError: (aiJson_('AI_ADS_ERR', null) || {}).error || '',
    budgetSheet: aiGet_('AI_BUDGET_SHEET', AI_BUDGET_SHEET_DEFAULT), hopa: aiJson_('AI_HOPA', []), accountList: acc && acc.list ? acc.list : [],
    accounts: acc && acc.list ? acc.list.length : 0, folderUrl: (function(){ try { return aiGet_('AI_FOLDER', '') ? DriveApp.getFolderById(aiGet_('AI_FOLDER', '')).getUrl() : ''; } catch (e) { return ''; } })() };
}
function apiAdminSave(o){
  if (!aiIsAdmin_()) return { denied: true };
  o = o || {};
  var c = aiCreds_();
  ['devToken', 'clientId', 'clientSecret', 'refreshToken'].forEach(function(k){ var v = aiClean_(o[k], 400); if (v) c[k] = v; });
  if (aiDigits_(o.managerId)) c.managerId = aiDigits_(o.managerId);
  if (/^v\d{2}$/.test(String(o.apiVersion || ''))) c.apiVersion = o.apiVersion;
  aiPut_('AI_CREDS', c); CacheService.getScriptCache().remove('AI_AT');
  var ai = aiJson_('AI_AI', {});
  if (aiClean_(o.aiKey, 300)) ai.key = aiClean_(o.aiKey, 300);
  if (/^claude-[a-z0-9.\-]+$/i.test(String(o.aiModel || ''))) ai.model = o.aiModel;
  if (/^claude-[a-z0-9.\-]+$/i.test(String(o.deepModel || ''))) ai.deepModel = o.deepModel;
  aiPut_('AI_AI', ai);
  var m = aiJson_('AI_MONDAY', {});
  if (aiClean_(o.mondayToken, 600)) m.token = aiClean_(o.mondayToken, 600);
  if (o.mondayBoard !== undefined) m.board = aiDigits_(o.mondayBoard);
  aiPut_('AI_MONDAY', m);
  function emails(s){ return String(s || '').split(/[\s,;]+/).map(function(x){ return x.trim().toLowerCase(); }).filter(function(x){ return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(x); }); }
  if (o.users !== undefined) aiPut_('AI_USERS', emails(o.users));
  if (o.admins !== undefined) aiPut_('AI_ADMINS', emails(o.admins));
  var ac = aiAuditCfg_();
  if (Number(o.wasteTerm) > 0) ac.wasteTerm = Math.round(Number(o.wasteTerm));
  if (Number(o.wasteKeyword) > 0) ac.wasteKeyword = Math.round(Number(o.wasteKeyword));
  if (o.auditHour !== undefined){
    var h = Number(o.auditHour);
    ScriptApp.getProjectTriggers().forEach(function(t){ if (t.getHandlerFunction() === 'aiDailyAudit' || t.getHandlerFunction() === 'aiDailyAlerts' || t.getHandlerFunction() === 'aiDailyStatus' || t.getHandlerFunction() === 'aiDailyChanges') ScriptApp.deleteTrigger(t); });
    if (h >= 1 && h <= 23){ ScriptApp.newTrigger('aiDailyAudit').timeBased().everyDays(1).atHour(h).inTimezone(AI_TZ).create(); ScriptApp.newTrigger('aiDailyAlerts').timeBased().everyDays(1).atHour(h).nearMinute(30).inTimezone(AI_TZ).create(); ScriptApp.newTrigger('aiDailyStatus').timeBased().everyDays(1).atHour(h).nearMinute(50).inTimezone(AI_TZ).create(); ScriptApp.newTrigger('aiDailyChanges').timeBased().everyDays(1).atHour(h).nearMinute(15).inTimezone(AI_TZ).create(); ac.hour = h; } else ac.hour = 0;
  }
  aiPut_('AI_AUDIT_CFG', ac);
  if (o.budgetSheet !== undefined){ var bs = aiSheetId_(o.budgetSheet); if (o.budgetSheet && !bs) return { error: 'That does not look like a Google Sheets link.' }; aiP_().setProperty('AI_BUDGET_SHEET', bs || AI_BUDGET_SHEET_DEFAULT); }
  if (o.hopa !== undefined) aiPut_('AI_HOPA', (o.hopa || []).map(aiDigits_).filter(function(x){ return x.length === 10; }));
  var test = {};
  if (aiReady_(c) && (o.devToken || o.clientId || o.clientSecret || o.refreshToken || o.managerId || o.testAds)){
    try { test.accounts = aiAccounts_(true).length; } catch (e) { test.adsError = String(e.message || e); aiPut_('AI_ADS_ERR', { at: Date.now(), error: test.adsError }); }
  }
  return { ok: true, test: test, state: apiAdminState() };
}
function apiAdminTestClaude(){
  if (!aiIsAdmin_()) return { denied: true };
  var cfg = aiAiCfg_(); if (!cfg.key) return { error: 'Add the Claude API key first.' };
  try {
    var r = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: cfg.model, max_tokens: 20, messages: [{ role: 'user', content: 'Reply with the word ready.' }] }) });
    if (r.getResponseCode() === 200) return { ok: true, model: cfg.model };
    var j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
    return { error: (j.error && j.error.message) || ('HTTP ' + r.getResponseCode()) };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Refreshes the account list for the composer. */
function apiAccounts(){ if (!aiCanUse_()) return { denied: true }; try { return { ok: true, accounts: aiAccounts_(true) }; } catch (e) { return { error: String(e.message || e) }; } }

/* ============================== shared helpers for tools ============================== */
function aiAcct1_(ref){ var l = aiResolve_(ref ? [ref] : []); if (!l.length) throw new Error('Pick an account first.'); return l[0]; }
/* runs one query on several accounts: [{account, rows, error}] */
function aiPull_(accts, q){
  var a = aiAds_(), res = aiRun_(a.c, a.token, accts.map(function(x){ return { cid: x.id, q: q }; }));
  return res.map(function(r, i){ return { account: accts[i], rows: r.rows || [], error: r.error || '' }; });
}
function aiRows_(accts, q){ var out = []; aiPull_(accts, q).forEach(function(p){ if (p.error) throw new Error(p.account.name + ': ' + p.error); p.rows.forEach(function(r){ r._acct = p.account; out.push(r); }); }); return out; }
function aiTry_(accts, q){ try { return aiRows_(accts, q); } catch (e) { return null; } }
function aiN_(row, f){ var v = aiPick_(row, f); v = Number(v) || 0; return /_micros$/.test(f) ? v / 1e6 : v; }
function aiS_(row, f){ var v = aiPick_(row, f); return v === undefined || v === null ? '' : String(v); }
function aiBetween_(r){ return "segments.date BETWEEN '" + r.from + "' AND '" + r.to + "'"; }
function aiIdOk_(s){ return /^\d{1,20}$/.test(String(s || '')); }
function aiR2_(n){ return Math.round((Number(n) || 0) * 100) / 100; }
function aiYearAgo_(s){ var y = Number(s.slice(0, 4)) - 1, md = s.slice(5); if (md === '02-29') md = '02-28'; return y + '-' + md; }
function aiRangeFor_(o){
  o = o || {};
  var r = aiRange_(o.period || 'last30', o.from, o.to);
  if (o.compare === 'year'){ r.prevFrom = aiYearAgo_(r.from); r.prevTo = aiYearAgo_(r.to); r.compareLabel = 'same period last year'; }
  else if (o.compare === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(String(o.cfrom || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(o.cto || ''))){ r.prevFrom = o.cfrom <= o.cto ? o.cfrom : o.cto; r.prevTo = o.cfrom <= o.cto ? o.cto : o.cfrom; r.compareLabel = aiDateText_(r.prevFrom) + ' to ' + aiDateText_(r.prevTo, true); }
  else r.compareLabel = 'previous period';
  r.prevText = aiDateText_(r.prevFrom) + ' to ' + aiDateText_(r.prevTo, true);
  return r;
}
/* plain text of a web page, its title and its links on the same site */
function aiPage_(url){
  url = String(url || '').trim(); if (!/^https?:\/\//i.test(url)) url = url ? 'https://' + url.replace(/^\/+/, '') : '';
  if (!url) return null;
  try {
    var t0 = Date.now(), r = UrlFetchApp.fetch(url, aiVisitReq_(url)), ms = Date.now() - t0;
    if (aiPageState_(r.getResponseCode(), r.getContentText()) !== 'ok'){ try { var r2 = UrlFetchApp.fetch(url, aiVisitReq_(url, true)); if (aiPageState_(r2.getResponseCode(), r2.getContentText()) === 'ok') r = r2; } catch (e2) {} }
    var code = r.getResponseCode(), html = String(r.getContentText() || ''), state = aiPageState_(code, html);
    var title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '';
    var host = (/^https?:\/\/([^\/?#]+)/i.exec(url) || [])[1] || '', links = [], seen = {};
    var re = /<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi, m;
    while ((m = re.exec(html)) && links.length < 60){
      var href = m[1].trim(), text = aiClean_(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), 60);
      if (/^(mailto|tel|javascript):/i.test(href)) continue;
      if (/^\//.test(href)) href = 'https://' + host + href;
      if (!/^https?:\/\//i.test(href)) continue;
      var h2 = (/^https?:\/\/([^\/?#]+)/i.exec(href) || [])[1] || '';
      if (h2.replace(/^www\./, '') !== host.replace(/^www\./, '')) continue;
      var key = href.replace(/[?#].*$/, '').replace(/\/$/, '');
      if (seen[key] || !text) continue; seen[key] = 1; links.push({ url: href, text: text });
    }
    var body = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
    return { url: url, code: code, state: state, ms: ms, title: aiClean_(title.replace(/\s+/g, ' '), 140), text: body.slice(0, 4000), links: links, kb: Math.round(html.length / 1024), viewport: /<meta[^>]+name=["']viewport["']/i.test(html), https: /^https:/i.test(url), host: host };
  } catch (e) { return { url: url, code: 0, state: aiPageState_(0, '', String(e.message || e)), error: String(e.message || e).slice(0, 160) }; }
}
/* one Claude call that must come back as JSON */
function aiClaudeJson_(system, prompt, maxTokens){
  var cfg = aiAiCfg_(); if (!cfg.key) throw new Error('Claude is not connected yet. An admin can add the API key under Settings.');
  var msgs = [{ role: 'user', content: [{ type: 'text', text: prompt }] }];
  for (var tries = 0; tries < 2; tries++){
    var j = aiClaude_(cfg, system, msgs, { tools: false, maxTokens: maxTokens || 4096 });
    var txt = (j.content || []).filter(function(b){ return b.type === 'text'; }).map(function(b){ return b.text; }).join('\n');
    var s = txt.indexOf('{'), e = txt.lastIndexOf('}');
    if (s > -1 && e > s){ try { return JSON.parse(txt.slice(s, e + 1)); } catch (x) {} }
    msgs.push({ role: 'assistant', content: [{ type: 'text', text: txt || '(empty)' }] });
    msgs.push({ role: 'user', content: [{ type: 'text', text: 'That was not valid JSON. Reply again with only the JSON object, nothing else.' }] });
  }
  throw new Error('Claude did not return a usable answer. Please try again.');
}
var AI_WRITER = 'You are the senior Google Ads copywriter for Vertex, a property management company in Riverton that markets apartment communities. Write clear, specific, warm copy that describes the property, the homes, the amenities, the location and the next step. Never describe or target who the residents are. Use only facts given to you (live ads, landing page, keywords, notes). Never invent prices, specials, awards or amenities. No em dashes. Reply with JSON only.';
var AI_FH_RULES = 'Fair Housing rules (hard): describe the property, never the people. Do not use or imply preferences about race, color, religion, sex, disability, familial status, national origin, age, marital status, sexual orientation, gender identity, source of income or public assistance. Banned examples: adults only, singles, couples, empty nesters, mature, perfect for families/students/professionals/retirees, no kids, exclusive neighborhood, safe neighborhood, near church, able-bodied, English only, no Section 8, must be employed. Prefer "accessible features" over "handicap".';

/* ---------------- Fair Housing and ad policy checks ---------------- */
var AI_FH_BLOCK = [
  [/\badults?[- ]only\b|\badult (living|community)\b/i, 'Adults only states an age or familial status preference.'],
  [/\b(couples|singles?) only\b|\bsingle person\b|\bone person\b|\bnewlyweds?\b/i, 'States a marital or familial status preference.'],
  [/\bempty[- ]nesters?\b|\bmature (couple|individual|person|persons|adults|residents|community)\b|\bolder (person|persons|adults)\b/i, 'States an age or familial status preference.'],
  [/\bno (kids|children|teens|teenagers)\b|\b(kid|child)[- ]free\b/i, 'Excludes families with children.'],
  [/\bperfect for (singles|couples|students|young professionals|professionals|retirees|seniors|families)\b|\bideal for (singles|couples|students|young professionals|professionals|retirees|seniors|families)\b|\bgreat for (singles|couples|retirees|seniors)\b/i, 'Says who the home is for, which reads as a preference.'],
  [/\bexclusive (neighborhood|neighbourhood|community|area)\b/i, 'Exclusive neighborhood can signal exclusion.'],
  [/\bsafe (neighborhood|neighbourhood|area|community)\b|\bcrime[- ]free\b/i, 'Safety claims about the area are a Fair Housing risk.'],
  [/\bnot for handicapped\b|\bable[- ]bodied\b|\bphysically fit\b|\bhealthy only\b|\bagile\b/i, 'Excludes people with disabilities.'],
  [/\b(christian|catholic|jewish|muslim|hindu|buddhist)\w*\b|\b(church|churches|synagogue|synagogues|mosque|mosques|parish)\b/i, 'Religious references are not allowed.'],
  [/\benglish only\b|\b(hispanic|latino|latina|asian|african[- ]american|caucasian|mexican|somali|hmong|white only)\b/i, 'Race, ethnicity or national origin reference.'],
  [/\bno (section\s*8|vouchers?)\b|\bsection\s*8\b|\bmust be employed\b|\bno unemployed\b|\bfelons?\b|\bcriminal record\b/i, 'Source of income or similar exclusion (protected in Minnesota).'],
  [/\bno play area\b|\bquiet (tenants|residents) only\b/i, 'Listed in Fair Housing guidance as discouraging families.']
];
var AI_FH_WARN = [
  [/\bseniors?\b|\bsenior (living|housing|citizens?|community)\b|\bretirees?\b|\bretirement\b|\b55\s*\+|\b62\s*\+|\bgolden agers?\b/i, 'Senior wording is only allowed for qualified 55+ housing.', 'senior'],
  [/\bfamily[- ]friendly\b|\bfamilies welcome\b/i, 'Family friendly is usually fine, but it can read as a preference. Describe the features instead.'],
  [/\bbachelor\b/i, 'Bachelor can imply marital status. Use studio instead.'],
  [/\bhandicap\w*\b/i, 'Use accessible features instead of handicap.'],
  [/\bwalking distance\b/i, 'Fine to use, but within a short walk avoids implying ability.']
];
function aiFhCheck_(text, hopa){
  var s = String(text || ''), out = [];
  AI_FH_BLOCK.forEach(function(r){ var m = r[0].exec(s); if (m) out.push({ level: 'block', term: m[0], why: r[1] }); });
  AI_FH_WARN.forEach(function(r){ var m = r[0].exec(s); if (m && !(hopa && r[2] === 'senior')) out.push({ level: 'warn', term: m[0], why: r[1] }); });
  return out;
}
function aiPolicyCheck_(text, kind){
  var s = String(text || ''), out = [];
  if (kind === 'h' && /!/.test(s)) out.push({ level: 'block', term: '!', why: 'Google does not allow exclamation marks in headlines.' });
  if (/([!?.,])\1/.test(s)) out.push({ level: 'block', term: s.match(/([!?.,])\1/)[0], why: 'Repeated punctuation is not allowed.' });
  var caps = s.match(/\b[A-Z]{4,}\b/g); if (caps) out.push({ level: 'warn', term: caps[0], why: 'Google may reject words in all capitals.' });
  if (/—/.test(s)) out.push({ level: 'block', term: '—', why: 'Vertex style: no em dashes.' });
  if (/\{|\}/.test(s)) out.push({ level: 'block', term: '{ }', why: 'Keyword insertion is not supported here.' });
  if (/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/.test(s)) out.push({ level: 'block', term: 'phone', why: 'Phone numbers belong in a call asset, not ad text.' });
  return out;
}
function aiHopa_(acctId){ return aiJson_('AI_HOPA', []).indexOf(String(acctId)) > -1; }
/* validates one line of copy */
function aiLine_(text, kind, limit, hopa, live){
  text = aiClean_(String(text || '').replace(/\s+/g, ' ').replace(/—/g, ', '), 200).trim();
  var issues = aiFhCheck_(text, hopa).concat(aiPolicyCheck_(text, kind));
  if (text.length > limit) issues.unshift({ level: 'block', term: text.length + '/' + limit, why: 'Too long: ' + text.length + ' of ' + limit + ' characters.' });
  if (!text) issues.unshift({ level: 'block', term: '', why: 'Empty line.' });
  if (live && live[text.toLowerCase()]) issues.push({ level: 'info', term: '', why: 'Already in a live ad.' });
  return { text: text, len: text.length, limit: limit, issues: issues };
}
function aiBlocked_(line){ return line.issues.some(function(i){ return i.level === 'block'; }); }

/* ============================== account structure for filters ============================== */
function apiToolMeta(acctRef){
  if (!aiCanUse_()) return { denied: true };
  try {
    var acct = aiAcct1_(acctRef), cache = CacheService.getScriptCache(), hit = cache.get('AI_META_' + acct.id);
    if (hit) return JSON.parse(hit);
    var rows = aiRows_([acct], "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, ad_group.id, ad_group.name, ad_group.status FROM ad_group WHERE campaign.status != 'REMOVED' AND ad_group.status != 'REMOVED'");
    var camps = {}, order = [];
    rows.forEach(function(r){
      var cid = aiS_(r, 'campaign.id');
      if (!camps[cid]){ camps[cid] = { id: cid, name: aiS_(r, 'campaign.name'), status: aiS_(r, 'campaign.status'), type: aiS_(r, 'campaign.advertising_channel_type'), adGroups: [] }; order.push(cid); }
      camps[cid].adGroups.push({ id: aiS_(r, 'ad_group.id'), name: aiS_(r, 'ad_group.name'), status: aiS_(r, 'ad_group.status') });
    });
    var crow = aiTry_([acct], "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type FROM campaign WHERE campaign.status != 'REMOVED'") || [];
    crow.forEach(function(r){ var cid = aiS_(r, 'campaign.id'); if (!camps[cid]){ camps[cid] = { id: cid, name: aiS_(r, 'campaign.name'), status: aiS_(r, 'campaign.status'), type: aiS_(r, 'campaign.advertising_channel_type'), adGroups: [] }; order.push(cid); } });
    var agr = aiTry_([acct], "SELECT asset_group.id, asset_group.name, asset_group.status, campaign.id FROM asset_group WHERE asset_group.status != 'REMOVED'") || [];
    agr.forEach(function(r){ var cid = aiS_(r, 'campaign.id'); if (camps[cid]){ camps[cid].assetGroups = camps[cid].assetGroups || []; camps[cid].assetGroups.push({ id: aiS_(r, 'asset_group.id'), name: aiS_(r, 'asset_group.name'), status: aiS_(r, 'asset_group.status') }); } });
    var out = { ok: true, account: acct, hopa: aiHopa_(acct.id), campaigns: order.map(function(k){ return camps[k]; }).sort(function(p, q){ return (p.status === 'ENABLED' ? 0 : 1) - (q.status === 'ENABLED' ? 0 : 1) || p.name.localeCompare(q.name); }) };
    try { cache.put('AI_META_' + acct.id, JSON.stringify(out), 1800); } catch (e) {}
    return out;
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 1. Ad Copy Creator ============================== */
/* What each ad type needs. k: h headlines, lh long headlines, d descriptions, cta calls to action */
var AI_AD_TYPES = {
  search: { label: 'Search ad', editor: 'Responsive search ad', channel: 'SEARCH', paths: true, parts: [{ k: 'h', label: 'Headlines', n: 15, max: 30, pins: 3 }, { k: 'd', label: 'Descriptions', n: 4, max: 90, pins: 2 }] },
  pmax: { label: 'Performance Max', editor: 'Asset group', channel: 'PERFORMANCE_MAX', biz: true, parts: [{ k: 'h', label: 'Headlines', n: 15, max: 30, tip: 'Google asks for at least one headline of 15 characters or less.' }, { k: 'lh', label: 'Long headlines', n: 5, max: 90 }, { k: 'd', label: 'Descriptions', n: 5, max: 90, tip: 'Keep at least one description to 60 characters, since some placements cut longer ones.' }] },
  display: { label: 'Display', editor: 'Responsive display ad', channel: 'DISPLAY', biz: true, parts: [{ k: 'h', label: 'Headlines', n: 5, max: 30 }, { k: 'lh', label: 'Long headline', n: 1, max: 90 }, { k: 'd', label: 'Descriptions', n: 5, max: 90 }] },
  demandgen: { label: 'Demand Gen', editor: 'Demand Gen ad', channel: 'DEMAND_GEN', biz: true, parts: [{ k: 'h', label: 'Headlines', n: 5, max: 40 }, { k: 'lh', label: 'Long headlines (video)', n: 5, max: 90 }, { k: 'd', label: 'Descriptions', n: 5, max: 90 }] },
  video: { label: 'YouTube video', editor: 'Video responsive ad', channel: 'VIDEO', biz: false, parts: [{ k: 'h', label: 'Short headlines', n: 5, max: 15, tip: 'Shown over the video as the call to action headline.' }, { k: 'lh', label: 'Long headlines', n: 5, max: 90 }, { k: 'd', label: 'Descriptions', n: 5, max: 90 }, { k: 'cta', label: 'Call to action buttons', n: 3, max: 10 }] }
};
var AI_ANGLES = ['Location and everyday life around the community', 'The homes themselves: floor plans, finishes and amenities', 'A clear next step: touring, availability, and any offer the team gave'];
function aiAdType_(t){ return AI_AD_TYPES[t] ? t : 'search'; }
function aiPart_(parts, k){ return parts.filter(function(p){ return p.k === k; })[0] || null; }
function aiTexts_(v){ if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = v ? [{ text: v }] : []; } } if (v && !Array.isArray(v) && typeof v === 'object') v = [v]; return (v || []).map(function(x){ return typeof x === 'string' ? x : (x && x.text) || ''; }).filter(function(x){ return x; }); }
var AI_FIELD_KIND = { HEADLINE: 'h', LONG_HEADLINE: 'lh', DESCRIPTION: 'd', CALL_TO_ACTION: 'cta', BUSINESS_NAME: 'biz' };

/* live ads, asset results, keywords and searches for one ad type */
function aiAdData_(acct, p, range, type){
  type = aiAdType_(type);
  var T = AI_AD_TYPES[type], agw = '';
  if (type === 'pmax') agw = aiIdOk_(p.adGroupId) ? ' AND asset_group.id = ' + p.adGroupId : (aiIdOk_(p.campaignId) ? ' AND campaign.id = ' + p.campaignId : '');
  else agw = aiIdOk_(p.adGroupId) ? ' AND ad_group.id = ' + p.adGroupId : (aiIdOk_(p.campaignId) ? ' AND campaign.id = ' + p.campaignId : '');
  var chan = " AND campaign.advertising_channel_type = '" + T.channel + "'";
  var live = [], amap = {};
  function asset(kind, text, label, imp, clk, conv){
    if (!text || !kind || kind === 'biz') return;
    var k = kind + '|' + text.toLowerCase(), o = amap[k];
    if (!o) o = amap[k] = { kind: kind, text: text, label: '', impressions: 0, clicks: 0, conversions: 0 };
    if (label && label !== 'UNSPECIFIED' && label !== 'UNKNOWN' && label !== 'PENDING') o.label = label;
    o.impressions += imp || 0; o.clicks += clk || 0; o.conversions += conv || 0;
  }
  if (type === 'pmax'){
    var gq = 'SELECT asset_group.id, asset_group.name, asset_group.final_urls, campaign.name, asset_group_asset.field_type, asset_group_asset.performance_label, asset.text_asset.text FROM asset_group_asset WHERE asset_group_asset.status != \'REMOVED\'' + chan + agw;
    var ga = aiTry_([acct], gq); if (ga === null) ga = aiTry_([acct], gq.replace('asset_group_asset.performance_label, ', '')) || [];
    var gm = aiTry_([acct], 'SELECT asset_group.id, metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros FROM asset_group WHERE ' + aiBetween_(range) + agw) || [];
    var gmm = {}; gm.forEach(function(r){ gmm[aiS_(r, 'asset_group.id')] = { impressions: aiN_(r, 'metrics.impressions'), clicks: aiN_(r, 'metrics.clicks'), conversions: aiN_(r, 'metrics.conversions'), cost: aiN_(r, 'metrics.cost_micros') }; });
    var groups = {};
    ga.forEach(function(r){
      var id = aiS_(r, 'asset_group.id'), kind = AI_FIELD_KIND[aiS_(r, 'asset_group_asset.field_type')], txt = aiS_(r, 'asset.text_asset.text');
      var g = groups[id]; if (!g){ var urls = aiPick_(r, 'asset_group.final_urls'); if (typeof urls === 'string'){ try { urls = JSON.parse(urls); } catch (e) { urls = [urls]; } } var m = gmm[id] || {}; g = groups[id] = { id: id, campaign: aiS_(r, 'campaign.name'), adGroup: aiS_(r, 'asset_group.name'), parts: { h: [], lh: [], d: [], cta: [] }, biz: '', url: (urls || [])[0] || '', impressions: m.impressions || 0, clicks: m.clicks || 0, conversions: aiR2_(m.conversions || 0), cost: aiR2_(m.cost || 0) }; }
      if (kind === 'biz') g.biz = txt; else if (kind && txt) g.parts[kind].push(txt);
      asset(kind, txt, aiS_(r, 'asset_group_asset.performance_label'), 0, 0, 0);
    });
    live = Object.keys(groups).map(function(k){ return groups[k]; });
  } else {
    var F = {
      search: { type: 'RESPONSIVE_SEARCH_AD', h: 'ad_group_ad.ad.responsive_search_ad.headlines', d: 'ad_group_ad.ad.responsive_search_ad.descriptions', extra: ['ad_group_ad.ad.responsive_search_ad.path1', 'ad_group_ad.ad.responsive_search_ad.path2'] },
      display: { type: 'RESPONSIVE_DISPLAY_AD', h: 'ad_group_ad.ad.responsive_display_ad.headlines', lh: 'ad_group_ad.ad.responsive_display_ad.long_headline', d: 'ad_group_ad.ad.responsive_display_ad.descriptions', biz: 'ad_group_ad.ad.responsive_display_ad.business_name' },
      demandgen: { type: 'DEMAND_GEN_MULTI_ASSET_AD', h: 'ad_group_ad.ad.demand_gen_multi_asset_ad.headlines', d: 'ad_group_ad.ad.demand_gen_multi_asset_ad.descriptions', biz: 'ad_group_ad.ad.demand_gen_multi_asset_ad.business_name' },
      video: { type: 'VIDEO_RESPONSIVE_AD', h: 'ad_group_ad.ad.video_responsive_ad.headlines', lh: 'ad_group_ad.ad.video_responsive_ad.long_headlines', d: 'ad_group_ad.ad.video_responsive_ad.descriptions', cta: 'ad_group_ad.ad.video_responsive_ad.call_to_actions' }
    }[type];
    var sel = ['ad_group_ad.ad.id', 'ad_group_ad.ad.final_urls', 'ad_group_ad.ad_strength', 'ad_group_ad.status', 'campaign.name', 'ad_group.name'];
    ['h', 'lh', 'd', 'cta', 'biz'].forEach(function(k){ if (F[k]) sel.push(F[k]); }); (F.extra || []).forEach(function(x){ sel.push(x); });
    var ads = aiTry_([acct], 'SELECT ' + sel.join(', ') + " FROM ad_group_ad WHERE ad_group_ad.status != 'REMOVED' AND ad_group_ad.ad.type = '" + F.type + "'" + agw + ' LIMIT 50') || [];
    var am = aiTry_([acct], 'SELECT ad_group_ad.ad.id, metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros FROM ad_group_ad WHERE ' + aiBetween_(range) + agw + chan) || [];
    var mm = {}; am.forEach(function(r){ mm[aiS_(r, 'ad_group_ad.ad.id')] = { impressions: aiN_(r, 'metrics.impressions'), clicks: aiN_(r, 'metrics.clicks'), conversions: aiN_(r, 'metrics.conversions'), cost: aiN_(r, 'metrics.cost_micros') }; });
    live = ads.map(function(r){
      var id = aiS_(r, 'ad_group_ad.ad.id'), m = mm[id] || { impressions: 0, clicks: 0, conversions: 0, cost: 0 };
      var urls = aiPick_(r, 'ad_group_ad.ad.final_urls'); if (typeof urls === 'string'){ try { urls = JSON.parse(urls); } catch (e) { urls = [urls]; } }
      var parts = { h: F.h ? aiTexts_(aiPick_(r, F.h)) : [], lh: F.lh ? aiTexts_(aiPick_(r, F.lh)) : [], d: F.d ? aiTexts_(aiPick_(r, F.d)) : [], cta: F.cta ? aiTexts_(aiPick_(r, F.cta)) : [] };
      return { id: id, campaign: aiS_(r, 'campaign.name'), adGroup: aiS_(r, 'ad_group.name'), parts: parts, headlines: parts.h, descriptions: parts.d, biz: F.biz ? aiS_(r, F.biz) : '',
        path1: F.extra ? aiS_(r, F.extra[0]) : '', path2: F.extra ? aiS_(r, F.extra[1]) : '', url: (urls || [])[0] || '', strength: aiS_(r, 'ad_group_ad.ad_strength'), status: aiS_(r, 'ad_group_ad.status'),
        impressions: m.impressions, clicks: m.clicks, conversions: aiR2_(m.conversions), cost: aiR2_(m.cost) };
    });
    var aq = 'SELECT ad_group_ad_asset_view.field_type, ad_group_ad_asset_view.performance_label, asset.text_asset.text, metrics.impressions, metrics.clicks, metrics.conversions FROM ad_group_ad_asset_view WHERE ' + aiBetween_(range) + agw + chan;
    var assets = aiTry_([acct], aq);
    if (assets === null) assets = aiTry_([acct], aq.replace('ad_group_ad_asset_view.performance_label, ', '')) || [];
    assets.forEach(function(r){ asset(AI_FIELD_KIND[aiS_(r, 'ad_group_ad_asset_view.field_type')], aiS_(r, 'asset.text_asset.text'), aiS_(r, 'ad_group_ad_asset_view.performance_label'), aiN_(r, 'metrics.impressions'), aiN_(r, 'metrics.clicks'), aiN_(r, 'metrics.conversions')); });
  }
  live.sort(function(x, y){ return y.impressions - x.impressions; });
  var al = Object.keys(amap).map(function(k){ var o = amap[k]; o.ctr = o.impressions ? Math.round(o.clicks / o.impressions * 10000) / 100 : 0; o.conversions = aiR2_(o.conversions); return o; });
  var rank = { BEST: 3, GOOD: 2, LEARNING: 1, LOW: 0 };
  al.sort(function(x, y){ return (y.conversions - x.conversions) || ((rank[y.label] || 1) - (rank[x.label] || 1)) || (y.ctr - x.ctr); });
  /* keywords and real searches: from this ad group for search ads, from the whole account for the others */
  var kwf = type === 'search' ? agw : '';
  var kw = aiTry_([acct], 'SELECT ad_group_criterion.keyword.text, ad_group_criterion.keyword.match_type, metrics.impressions, metrics.clicks, metrics.conversions FROM keyword_view WHERE ' + aiBetween_(range) + kwf + ' ORDER BY metrics.clicks DESC LIMIT 25') || [];
  var st = aiTry_([acct], 'SELECT search_term_view.search_term, metrics.clicks, metrics.conversions, metrics.impressions FROM search_term_view WHERE ' + aiBetween_(range) + kwf + ' ORDER BY metrics.clicks DESC LIMIT 30') || [];
  return { live: live, assets: al, keywords: kw.map(function(r){ return { text: aiS_(r, 'ad_group_criterion.keyword.text'), match: aiS_(r, 'ad_group_criterion.keyword.match_type'), clicks: aiN_(r, 'metrics.clicks'), conversions: aiR2_(aiN_(r, 'metrics.conversions')) }; }),
    terms: st.map(function(r){ return { text: aiS_(r, 'search_term_view.search_term'), clicks: aiN_(r, 'metrics.clicks'), conversions: aiR2_(aiN_(r, 'metrics.conversions')) }; }).filter(function(t){ return !aiFhCheck_(t.text, false).length; }) };
}
function aiProjectText_(projectId, max){
  if (!projectId) return '';
  var pr = aiProjectLoad_(projectId); if (!pr || !aiProjCan_(pr, 'use')) return '';
  var k = aiProjectKnowledge_(pr, max || 15000);
  return (pr.instructions ? 'Project instructions: ' + pr.instructions + '\n' : '') + k.text;
}
var AI_KIND_NAME = { h: 'headline', lh: 'long headline', d: 'description', cta: 'call to action' };
function aiBizName_(name){ var n = String(name || '').replace(/\s+/g, ' ').trim(); if (n.length > 25) n = n.replace(/\b(apartments?|apts|residences|townhomes)\b/gi, '').replace(/\s+/g, ' ').trim(); return n.slice(0, 25).trim(); }
/* the rules text and JSON shape for one ad type */
function aiAdRules_(type, parts){
  var T = AI_AD_TYPES[type];
  var lines = parts.map(function(p){ return 'exactly ' + p.n + ' ' + p.label.toLowerCase() + ' of at most ' + p.max + ' characters' + (p.tip ? ' (' + p.tip + ')' : ''); });
  var rules = 'Google rules for a ' + T.editor + ': ' + lines.join('; ') + ', counting spaces. No exclamation marks in any headline, no repeated punctuation, no words in all capitals, no phone numbers, no keyword insertion.'
    + (T.paths ? ' Paths are at most 15 characters, no spaces (use hyphens). Pin only when it really matters (usually the property name to headline position 1), otherwise pin is 0.' : '')
    + (T.biz ? ' Business name is at most 25 characters and should be the community name.' : '')
    + (type === 'search' ? ' Make headlines varied: the property name in 2 or 3, keyword themes from the searches in at least 4, amenities and location, and 2 or 3 clear calls to action. Each description should work on its own.' : '')
    + (type === 'pmax' || type === 'display' || type === 'demandgen' ? ' Every headline and description must make sense on its own and next to any image of the community, since Google mixes them. Long headlines are full sentences that describe the community and the next step.' : '')
    + (type === 'video' ? ' Short headlines and call to action buttons are punchy actions such as Book a tour or See floor plans. Long headlines and descriptions describe what the viewer sees in a community video and the next step.' : '');
  var shape = '{"name":"short angle name"' + parts.map(function(p){ return ',"' + p.k + '":[{"text":""' + (p.pins ? ',"pin":0' : '') + ',"why":"6 to 12 words"' + (p.k === 'h' || p.k === 'd' ? ',"keep":false' : '') + '}]'; }).join('') + (T.paths ? ',"path1":"","path2":""' : '') + (T.biz ? ',"business":""' : '') + '}';
  return { rules: rules, shape: shape };
}
/* several Claude JSON calls at once */
function aiClaudeJsonMany_(system, prompts, maxTokens){
  var cfg = aiAiCfg_(); if (!cfg.key) throw new Error('Claude is not connected yet. An admin can add the API key under Settings.');
  var sys = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
  var reqs = prompts.map(function(p){ return { url: 'https://api.anthropic.com/v1/messages', method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' }, payload: JSON.stringify({ model: cfg.model, max_tokens: maxTokens || 4096, system: sys, messages: [{ role: 'user', content: [{ type: 'text', text: p }] }] }) }; });
  var resps = prompts.length > 1 ? UrlFetchApp.fetchAll(reqs) : [UrlFetchApp.fetch(reqs[0].url, reqs[0])];
  return resps.map(function(r, i){
    var j = null;
    if (r.getResponseCode() === 200){
      try { var b = JSON.parse(r.getContentText()), txt = (b.content || []).filter(function(x){ return x.type === 'text'; }).map(function(x){ return x.text; }).join('\n'), s = txt.indexOf('{'), e = txt.lastIndexOf('}'); if (s > -1 && e > s) j = JSON.parse(txt.slice(s, e + 1)); } catch (x) { j = null; }
    }
    if (!j){ try { j = aiClaudeJson_(system, prompts[i], maxTokens); } catch (x2) { j = { error: String(x2.message || x2) }; } }
    return j;
  });
}
function apiAdCopy(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var type = aiAdType_(p.type), T = AI_AD_TYPES[type];
    var acct = aiAcct1_(p.account), hopa = aiHopa_(acct.id), mode = ['refresh', 'new', 'scratch'].indexOf(p.mode) > -1 ? p.mode : 'refresh';
    if (type === 'search' && mode !== 'scratch' && !aiIdOk_(p.adGroupId)) return { error: 'Pick an ad group, or choose Brand new.' };
    if (type !== 'search' && mode !== 'scratch' && !aiIdOk_(p.campaignId) && !aiIdOk_(p.adGroupId)) return { error: 'Pick a ' + T.label + ' campaign, or choose Brand new.' };
    var range = aiRange_(p.period || 'last90', p.from, p.to);
    var d = mode === 'scratch' ? { live: [], assets: [], keywords: [], terms: [] } : aiAdData_(acct, p, range, type);
    var url = aiClean_(p.url, 400) || (d.live[0] && d.live[0].url) || '';
    var page = url ? aiPage_(url) : null;
    var count = Math.max(1, Math.min(3, Number(p.count) || 1));
    var liveSet = {}; d.live.forEach(function(a){ ['h', 'lh', 'd', 'cta'].forEach(function(k){ (a.parts[k] || []).forEach(function(t){ liveSet[t.toLowerCase()] = 1; }); }); });
    var names = (p.campaignName ? 'Campaign: ' + aiClean_(p.campaignName, 120) + '\n' : '') + (p.adGroupName ? (type === 'pmax' ? 'Asset group: ' : 'Ad group: ') + aiClean_(p.adGroupName, 120) + '\n' : '');
    var what = { refresh: 'Refresh this ' + (type === 'pmax' ? 'asset group' : (type === 'search' ? 'ad group' : 'campaign')) + '. Keep the lines that perform best (set keep true and copy their text exactly), and replace weak ones with new ideas.', 'new': 'Write a new ' + T.editor.toLowerCase() + ' using the keywords, real searches, live ads and landing page. Do not repeat live lines.', scratch: 'Write brand new ' + T.editor.toLowerCase() + ' copy from the facts and landing page only.' }[mode];
    var biz = aiBizName_((d.live[0] && d.live[0].biz) || acct.name);
    var brief = [
      'Account (property): ' + acct.name, names.trim(), 'Ad type: ' + T.label + ' (' + T.editor + ')',
      hopa ? 'This community is qualified 55+ housing, so senior wording is allowed.' : '',
      'Mode: ' + what,
      p.facts ? 'Property facts from the team: ' + aiClean_(p.facts, 2000) : '', p.offer ? 'Current offer (use it exactly as written): ' + aiClean_(p.offer, 300) : 'No current offer was given, so do not mention specials or prices unless they are on the landing page.',
      p.tone ? 'Tone: ' + aiClean_(p.tone, 60) : '', p.avoid ? 'Avoid: ' + aiClean_(p.avoid, 300) : '',
      d.assets.length ? 'Asset results for ' + range.text + ' (type | text | Google label | impressions | clicks | CTR % | conversions):\n' + d.assets.slice(0, 50).map(function(a){ return AI_KIND_NAME[a.kind] + ' | ' + a.text + ' | ' + (a.label || 'n/a') + ' | ' + a.impressions + ' | ' + a.clicks + ' | ' + a.ctr + ' | ' + a.conversions; }).join('\n') : '',
      d.live.length ? 'Live ' + T.editor.toLowerCase() + 's: ' + d.live.slice(0, 3).map(function(a, i){ return (i + 1) + ' (' + (a.strength || 'n/a') + ' strength, ' + a.clicks + ' clicks, ' + a.conversions + ' conv): ' + ['h', 'lh', 'd', 'cta'].filter(function(k){ return a.parts[k] && a.parts[k].length; }).map(function(k){ return AI_KIND_NAME[k] + 's ' + a.parts[k].join(' / '); }).join('; ') + (a.path1 ? '; paths ' + [a.path1, a.path2].filter(function(x){ return x; }).join('/') : ''); }).join('\n') : '',
      d.keywords.length ? 'Keywords: ' + d.keywords.map(function(k){ return k.text + ' (' + k.clicks + ' clicks, ' + k.conversions + ' conv)'; }).join('; ') : '',
      d.terms.length ? 'Real searches: ' + d.terms.slice(0, 25).map(function(t){ return t.text + ' (' + t.clicks + ')'; }).join('; ') : '',
      page && page.text && page.state === 'ok' ? 'Landing page ' + page.url + ' titled "' + page.title + '": ' + page.text.slice(0, 2500) : (url ? 'The landing page could not be read (the website blocks automated visits), so rely on the live ads and the team\'s facts.' : ''),
      aiProjectText_(p.projectId, 8000)
    ].filter(function(x){ return x; }).join('\n\n');
    var parts = T.parts.slice();
    if (type === 'search' && p.longHeads !== false) parts.push({ k: 'lh', label: 'Long headlines for Performance Max, Display and YouTube', n: 5, max: 90, extra: true, tip: 'Search ads have no long headlines in Google Ads, so these are full sentences to reuse in Performance Max, Display or YouTube' });
    var R = aiAdRules_(type, parts);
    var angles = count === 1 ? ['A balanced ad that leads with the strongest themes in the data'] : AI_ANGLES.slice(0, count);
    var prompts = angles.map(function(angle, i){
      var others = angles.filter(function(x, j){ return j !== i; });
      return '[TASK:adcopy]\n' + brief + '\n\n' + AI_FH_RULES + '\n\n' + R.rules + '\n\n'
        + (count > 1 ? 'You are writing ad ' + (i + 1) + ' of ' + count + '. Its angle: ' + angle + '. The other ads cover: ' + others.join('; ') + '. Lead with your angle so this ad clearly differs from the others, while still covering the property name and a next step.\n\n' : 'Angle: ' + angle + '.\n\n')
        + (mode === 'refresh' ? (i === 0 ? 'Keep at most ' + AI_KEEP.first.h + ' proven headlines and ' + AI_KEEP.first.d + ' proven descriptions from the live ads, copied exactly with keep true. Every other line is new.\n\n' : 'This ad must read as a new ad, not a copy of the live one: reuse at most ' + AI_KEEP.other.h + ' live headlines (the property name ones) and no live descriptions. Every other line is new and written for your angle.\n\n') : 'Every line is new. Do not reuse any line from the live ads.\n\n')
        + 'Reply with JSON exactly like:\n' + (i === 0 ? '{"summary":"two sentences on the approach","insights":["what the data says, max 4 short points"],"ad":' + R.shape + '}' : '{"ad":' + R.shape + '}');
    });
    var outs = aiClaudeJsonMany_(AI_WRITER, prompts, 6000);
    var first = outs[0] || {};
    if (outs.every(function(o){ return o.error || !o.ad; })) throw new Error((outs[0] && outs[0].error) || 'Claude did not return any ads. Please try again.');
    var ads = [];
    outs.forEach(function(o, i){ if (o && o.ad) ads.push(aiAdValidate_(o.ad, type, parts, hopa, liveSet, ads.length, angles[i], biz)); });
    aiAdReuse_(ads, mode, liveSet);
    /* one round to fix broken lines, repeated lines and missing ones */
    var bad = aiAdBad_(ads, parts);
    if (bad.fix.length || bad.add.length){
      try {
        var fx = aiClaudeJson_(AI_WRITER, '[TASK:adcopy_fix]\n' + brief.slice(0, 3000) + '\n\n' + AI_FH_RULES + '\n\n' + R.rules + '\n\n'
          + (bad.fix.length ? 'These lines break the rules or repeat another ad or the live ad. Write a fresh replacement for each one that fits that ad\'s angle and passes every rule:\n' + bad.fix.map(function(b){ return JSON.stringify(b); }).join('\n') + '\n\n' : '')
          + (bad.add.length ? 'These ads are missing lines. Write the missing ones, different from the lines already in that ad:\n' + bad.add.map(function(b){ return JSON.stringify(b); }).join('\n') + '\n\n' : '')
          + 'Ads and their angles: ' + ads.map(function(a, n){ return (n + 1) + ' ' + a.angle; }).join('; ') + '.\n\nReply with JSON: {"fixes":[{"ad":0,"kind":"h","index":0,"text":""}],"adds":[{"ad":0,"kind":"h","text":""}]}', 5000);
        (fx.fixes || []).forEach(function(f){
          var ad = ads[Number(f.ad)], P = aiPart_(parts, f.kind); if (!ad || !P) return;
          var list = ad.parts[P.k], i = Number(f.index); if (!list[i]) return;
          var nl = aiLine_(f.text, P.k === 'd' ? 'd' : 'h', P.max, hopa, liveSet);
          if (!aiBlocked_(nl) && !aiSeenIn_(ads, nl.text, Number(f.ad), P.k, i) && !(liveSet[nl.text.toLowerCase()] && (mode !== 'refresh' || Number(f.ad) > 0))){ nl.pin = list[i].pin || 0; nl.why = list[i].why; nl.fixed = true; list[i] = nl; }
        });
        (fx.adds || []).forEach(function(f){
          var ad = ads[Number(f.ad)], P = aiPart_(parts, f.kind); if (!ad || !P) return;
          var list = ad.parts[P.k]; if (list.length >= P.n) return;
          var nl = aiLine_(f.text, P.k === 'd' ? 'd' : 'h', P.max, hopa, liveSet);
          if (!aiBlocked_(nl) && !aiSeenIn_(ads, nl.text, -1, P.k, -1) && !liveSet[nl.text.toLowerCase()]){ nl.pin = 0; nl.why = 'Added to complete the set'; list.push(nl); }
        });
      } catch (e) {}
    }
    ads.forEach(function(a){ aiDupes_(a); });
    aiAdReuse_(ads, mode, liveSet);
    ads.forEach(function(a){ var all = []; Object.keys(a.parts).forEach(function(k){ all = all.concat(a.parts[k]); }); a.kept = all.filter(function(l){ return liveSet[l.text.toLowerCase()]; }).length; a.fresh = all.length - a.kept; });
    return { ok: true, type: type, typeLabel: T.label, editor: T.editor, spec: parts, paths: !!T.paths, biz: !!T.biz, account: acct.name, accountId: acct.id, hopa: hopa, mode: mode, range: range.text, url: page ? page.url : url, pageOk: !!(page && page.state === 'ok'), pageBlocked: !!(page && page.state === 'blocked'), domain: page && page.host ? page.host.replace(/^www\./, '') : '',
      asked: count, summary: aiNoDash_(aiClean_(first.summary, 400)), insights: (first.insights || []).slice(0, 4).map(function(x){ return aiNoDash_(aiClean_(x, 200)); }),
      ads: ads, live: d.live.slice(0, 5), assets: d.assets.slice(0, 50), keywords: d.keywords, terms: d.terms.slice(0, 15), brief: brief.slice(0, 5000) };
  } catch (e) { return { error: String(e.message || e) }; }
}
function aiAdValidate_(a, type, spec, hopa, liveSet, n, angle, biz){
  var T = AI_AD_TYPES[type], parts = {};
  a = a || {};
  spec.forEach(function(P){
    var src = a[P.k] || (P.k === 'h' ? a.headlines : (P.k === 'd' ? a.descriptions : (P.k === 'lh' ? a.long_headlines || a.longHeadlines : a.ctas))) || [];
    if (!Array.isArray(src)) src = [src];
    parts[P.k] = src.slice(0, P.n).map(function(h){
      h = typeof h === 'string' ? { text: h } : (h || {});
      var l = aiLine_(h.text, P.k === 'd' ? 'd' : 'h', P.max, hopa, liveSet);
      l.pin = P.pins && Number(h.pin) >= 1 && Number(h.pin) <= P.pins ? Number(h.pin) : 0;
      l.why = aiNoDash_(aiClean_(h.why, 120)); l.keep = !!h.keep; return l;
    });
  });
  function path(s){ return aiClean_(String(s || '').replace(/\s+/g, '-').replace(/[^A-Za-z0-9\-]/g, ''), 40); }
  var out = { name: aiNoDash_(aiClean_(a.name, 60)) || ('Ad ' + (n + 1)), angle: angle || '', parts: parts, path1: T.paths ? path(a.path1) : '', path2: T.paths ? path(a.path2) : '', business: T.biz ? aiClean_(a.business || biz, 40) : '' };
  out.headlines = parts.h || []; out.descriptions = parts.d || [];
  return out;
}
function aiAdBad_(ads, spec){
  var fix = [], add = [];
  ads.forEach(function(a, n){
    spec.forEach(function(P){
      var list = a.parts[P.k] || [];
      list.forEach(function(l, i){ if (aiBlocked_(l)) fix.push({ ad: n, kind: P.k, index: i, limit: P.max, text: l.text, problem: l.issues.filter(function(x){ return x.level === 'block'; }).map(function(x){ return x.why; }).join(' ') }); });
      if (list.length < P.n) add.push({ ad: n, kind: P.k, limit: P.max, missing: P.n - list.length, already: list.map(function(x){ return x.text; }) });
    });
  });
  return { fix: fix.slice(0, 40), add: add };
}
/* how many lines an ad may reuse from the live ads, so several ads never come back as copies of each other */
var AI_KEEP = { first: { h: 6, d: 2, lh: 1 }, other: { h: 2, d: 0, lh: 0 } };
function aiSeenIn_(ads, text, skipAd, kind, skipIdx){
  var t = String(text || '').toLowerCase();
  return ads.some(function(a, n){ return Object.keys(a.parts).some(function(k){ return a.parts[k].some(function(l, i){ return !(n === skipAd && k === kind && i === skipIdx) && l.text.toLowerCase() === t; }); }); });
}
function aiAdReuse_(ads, mode, liveSet){
  var multi = ads.length > 1;
  ads.forEach(function(a, n){
    var cap = mode === 'refresh' ? (n === 0 ? AI_KEEP.first : AI_KEEP.other) : { h: 0, d: 0, lh: 0, cta: 0 }, used = {};
    if (mode === 'refresh' && !multi) cap = { h: 99, d: 99, lh: 99, cta: 99 };
    Object.keys(a.parts).forEach(function(k){
      a.parts[k].forEach(function(l){
        l.issues = l.issues.filter(function(x){ return !/^Same as ad |^Already in the live ad\. /.test(x.why); });
        var t = l.text.toLowerCase(), earlier = -1;
        for (var m = 0; m < n; m++){ if (Object.keys(ads[m].parts).some(function(k2){ return ads[m].parts[k2].some(function(x){ return x.text.toLowerCase() === t; }); })){ earlier = m; break; } }
        var live = !!liveSet[t];
        if (earlier > -1 && !(l.pin && k === 'h' && (used[k] || 0) < (cap[k] || 0))){ l.issues.push({ level: 'block', term: '', why: 'Same as ad ' + (earlier + 1) + '. Each ad needs its own lines.' }); return; }
        if (live || earlier > -1){ used[k] = (used[k] || 0) + 1; if (used[k] > (cap[k] === undefined ? 0 : cap[k])) l.issues.push({ level: 'block', term: '', why: 'Already in the live ad. ' + (mode === 'refresh' ? 'This ad keeps ' + (cap[k] || 0) + ' at most, so write a new one.' : 'This is a new ad, so write a new one.') }); }
      });
    });
  });
}
function aiDupes_(a){
  Object.keys(a.parts).forEach(function(k){
    var seen = {};
    a.parts[k].forEach(function(l){ var key = l.text.toLowerCase(); l.issues = l.issues.filter(function(x){ return x.why !== 'Duplicate in this ad.'; }); if (seen[key]) l.issues.push({ level: 'block', term: '', why: 'Duplicate in this ad.' }); seen[key] = 1; });
  });
  if (a.path1.length > 15) a.pathIssue = 'Path 1 is longer than 15 characters.';
  if (a.path2.length > 15) a.pathIssue = 'Path 2 is longer than 15 characters.';
  if (a.business && a.business.length > 25) a.bizIssue = 'Business name is longer than 25 characters.';
}
/** Three fresh options for one line */
function apiAdCopyLine(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var kind = ['h', 'lh', 'd', 'cta'].indexOf(p.kind) > -1 ? p.kind : 'h', limit = Math.max(10, Math.min(90, Number(p.limit) || (kind === 'h' ? 30 : (kind === 'cta' ? 10 : 90)))), hopa = !!p.hopa;
    var others = (p.others || []).slice(0, 20).map(function(x){ return aiClean_(x, 100); });
    var j = aiClaudeJson_(AI_WRITER, '[TASK:adline]\n' + aiClean_(p.brief, 5000) + '\n\n' + AI_FH_RULES + '\n\nWrite 3 alternative ' + AI_KIND_NAME[kind] + 's of at most ' + limit + ' characters' + (kind !== 'd' ? ', no exclamation marks' : '') + ' to replace "' + aiClean_(p.text, 100) + '"' + (p.hint ? ', in this direction: ' + aiClean_(p.hint, 200) : '') + '. Do not repeat any of these: ' + others.join(' / ') + '. Reply with JSON: {"options":[{"text":"","why":""}]}', 800);
    var opts = (j.options || []).slice(0, 5).map(function(o){ var l = aiLine_(o.text, kind === 'd' ? 'd' : 'h', limit, hopa, null); l.why = aiNoDash_(aiClean_(o.why, 120)); return l; }).filter(function(l){ return !aiBlocked_(l) && others.map(function(x){ return x.toLowerCase(); }).indexOf(l.text.toLowerCase()) < 0; }).slice(0, 3);
    return { ok: true, options: opts };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Re-checks a line the person typed */
function apiCheckLine(text, kind, hopa, limit){
  if (!aiCanUse_()) return { denied: true };
  var k = kind === 'd' ? 'd' : (kind === 'sl' || kind === 'co' || kind === 'sv' ? kind : (kind === 'sd' ? 'sd' : (kind === 'lh' || kind === 'cta' ? kind : 'h')));
  var lim = Number(limit) > 0 ? Math.min(90, Number(limit)) : { h: 30, d: 90, sl: 25, co: 25, sv: 25, sd: 35, lh: 90, cta: 10 }[k];
  return { ok: true, line: aiLine_(text, k === 'd' || k === 'sd' ? 'd' : (k === 'h' || k === 'lh' || k === 'cta' ? 'h' : 'd'), lim, !!hopa, null) };
}

/* ============================== 2. Keyword and Negative Builder ============================== */
var AI_GENERIC = ['apartment', 'apartments', 'apt', 'apts', 'rent', 'rental', 'rentals', 'for', 'near', 'me', 'in', 'the', 'a', 'and', 'of', 'mn', 'minneapolis', 'mpls', 'minnesota', 'bedroom', 'bedrooms', 'bed', 'br', 'studio', 'studios', '1', '2', '3', 'one', 'two', 'three', 'to', 'with', 'at', 'on', 'new', 'homes', 'home', 'units', 'unit', 'available', 'lease', 'leasing', 'st', 'saint', 'paul', 'city', 'downtown'];
function aiBrandTokens_(name){ return String(name || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(function(w){ return w.length > 2 && ['the', 'apartments', 'apartment', 'pointe', 'point', 'no'].indexOf(w) < 0; }); }
function apiKeywordBuilder(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var acct = aiAcct1_(p.account), range = aiRangeFor_(p), cw = aiIdOk_(p.campaignId) ? ' AND campaign.id = ' + p.campaignId : '';
    var minConv = Math.max(0.5, Number(p.minConv) || 1), waste = Math.max(1, Number(p.waste) || aiAuditCfg_().wasteTerm || 20);
    var terms = aiRows_([acct], 'SELECT search_term_view.search_term, search_term_view.status, campaign.id, campaign.name, ad_group.id, ad_group.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE ' + aiBetween_(range) + cw + ' AND metrics.impressions > 0');
    var kws = aiTry_([acct], "SELECT ad_group.id, ad_group_criterion.keyword.text, ad_group_criterion.negative FROM ad_group_criterion WHERE ad_group_criterion.type = 'KEYWORD' AND ad_group_criterion.status != 'REMOVED'" + cw) || [];
    var have = {}, negs = {};
    kws.forEach(function(r){ var t = aiS_(r, 'ad_group_criterion.keyword.text').toLowerCase().replace(/[\[\]"+]/g, '').trim(); if (String(aiPick_(r, 'ad_group_criterion.negative')) === 'true') negs[t] = 1; else { have[aiS_(r, 'ad_group.id') + '|' + t] = 1; have['*|' + t] = 1; } });
    var brand = aiBrandTokens_(acct.name), byTerm = {}, adds = [], protectedL = [];
    terms.forEach(function(r){
      var t = aiS_(r, 'search_term_view.search_term').toLowerCase(), st = aiS_(r, 'search_term_view.status');
      var o = { term: t, status: st, campaign: aiS_(r, 'campaign.name'), campaignId: aiS_(r, 'campaign.id'), adGroup: aiS_(r, 'ad_group.name'), adGroupId: aiS_(r, 'ad_group.id'), clicks: aiN_(r, 'metrics.clicks'), cost: aiN_(r, 'metrics.cost_micros'), conversions: aiN_(r, 'metrics.conversions'), impressions: aiN_(r, 'metrics.impressions') };
      var b = byTerm[t] = byTerm[t] || { term: t, clicks: 0, cost: 0, conversions: 0, campaigns: {}, rows: [] };
      b.clicks += o.clicks; b.cost += o.cost; b.conversions += o.conversions; b.campaigns[o.campaign] = o.campaignId; b.rows.push(o);
      if (o.conversions >= minConv && st !== 'ADDED' && st !== 'EXCLUDED' && !have[o.adGroupId + '|' + t]){
        adds.push({ campaign: o.campaign, adGroup: o.adGroupId ? o.adGroup : '', term: t, match: 'Exact', clicks: o.clicks, cost: aiR2_(o.cost), conversions: aiR2_(o.conversions), cpa: o.conversions ? aiR2_(o.cost / o.conversions) : null, sensitive: !!aiFhCheck_(t, false).length || AI_SENSITIVE_TERM.test(t) });
      }
    });
    var negList = [];
    Object.keys(byTerm).forEach(function(t){
      var b = byTerm[t];
      var sens = AI_SENSITIVE_TERM.test(t) || aiFhCheck_(t, false).length > 0;
      if (b.conversions === 0 && b.cost >= waste){
        if (sens){ protectedL.push({ term: t, cost: aiR2_(b.cost), clicks: b.clicks, why: 'Protected class wording. Excluding it could look like steering, so leave it running or ask Vertex leadership.' }); return; }
        if (brand.some(function(w){ return t.indexOf(w) > -1; })){ return; }
        if (negs[t]) return;
        Object.keys(b.campaigns).forEach(function(cn){ var rows = b.rows.filter(function(x){ return x.campaign === cn; }); var c = rows.reduce(function(s, x){ return s + x.cost; }, 0), k = rows.reduce(function(s, x){ return s + x.clicks; }, 0); if (c > 0) negList.push({ campaign: cn, term: t, match: 'Exact', level: 'Campaign', clicks: k, cost: aiR2_(c) }); });
      }
    });
    /* words that keep showing up in searches that never convert */
    var words = {};
    Object.keys(byTerm).forEach(function(t){
      var b = byTerm[t], toks = t.split(/\s+/), grams = {};
      toks.forEach(function(w, i){ grams[w] = 1; if (toks[i + 1]) grams[w + ' ' + toks[i + 1]] = 1; });
      Object.keys(grams).forEach(function(g){ var o = words[g] = words[g] || { word: g, terms: 0, cost: 0, clicks: 0, conversions: 0, examples: [], campaigns: {} }; o.terms++; o.cost += b.cost; o.clicks += b.clicks; o.conversions += b.conversions; if (o.examples.length < 4) o.examples.push(t); Object.keys(b.campaigns).forEach(function(c){ o.campaigns[c] = 1; }); });
    });
    var phrases = Object.keys(words).map(function(k){ return words[k]; }).filter(function(o){
      var parts = o.word.split(' ');
      if (o.conversions > 0 || o.terms < 2 || o.cost < waste * 1.5) return false;
      if (parts.every(function(w){ return AI_GENERIC.indexOf(w) > -1 || /^\d+$/.test(w); })) return false;
      if (parts.some(function(w){ return brand.indexOf(w) > -1; })) return false;
      if (AI_SENSITIVE_TERM.test(o.word) || aiFhCheck_(o.word, false).length) return false;
      if (o.word.length < 3) return false;
      return true;
    }).sort(function(x, y){ return y.cost - x.cost; });
    /* drop two word phrases already covered by a single word */
    var single = phrases.filter(function(o){ return o.word.indexOf(' ') < 0; }).map(function(o){ return o.word; });
    phrases = phrases.filter(function(o){ return o.word.indexOf(' ') < 0 || !o.word.split(' ').some(function(w){ return single.indexOf(w) > -1; }); }).slice(0, 25)
      .map(function(o){ return { word: o.word, match: 'Phrase', terms: o.terms, cost: aiR2_(o.cost), clicks: o.clicks, examples: o.examples, campaigns: Object.keys(o.campaigns) }; });
    adds.sort(function(x, y){ return y.conversions - x.conversions || y.clicks - x.clicks; });
    negList.sort(function(x, y){ return y.cost - x.cost; });
    var wasteTotal = negList.reduce(function(s, x){ return s + x.cost; }, 0);
    return { ok: true, account: acct.name, range: range.text, waste: waste, minConv: minConv, adds: adds.slice(0, 100), negatives: negList.slice(0, 150), phrases: phrases, protected: protectedL.slice(0, 30), wasteTotal: aiR2_(wasteTotal), terms: Object.keys(byTerm).length };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 3. Sitelink and Callout Writer ============================== */
function apiAssetWriter(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var acct = aiAcct1_(p.account), hopa = aiHopa_(acct.id), cw = aiIdOk_(p.campaignId) ? ' AND campaign.id = ' + p.campaignId : '';
    var ex = aiTry_([acct], "SELECT campaign.name, asset.type, asset.sitelink_asset.link_text, asset.sitelink_asset.description1, asset.sitelink_asset.description2, asset.callout_asset.callout_text, asset.structured_snippet_asset.header, asset.final_urls FROM campaign_asset WHERE campaign_asset.status != 'REMOVED'" + cw) || [];
    var existing = { sitelinks: [], callouts: [], snippets: [] }, seen = {};
    ex.forEach(function(r){
      var t = aiS_(r, 'asset.type');
      if (t === 'SITELINK'){ var lt = aiS_(r, 'asset.sitelink_asset.link_text'); if (!seen['s' + lt]){ seen['s' + lt] = 1; existing.sitelinks.push(lt); } }
      if (t === 'CALLOUT'){ var ct = aiS_(r, 'asset.callout_asset.callout_text'); if (!seen['c' + ct]){ seen['c' + ct] = 1; existing.callouts.push(ct); } }
      if (t === 'STRUCTURED_SNIPPET'){ var sh = aiS_(r, 'asset.structured_snippet_asset.header'); if (!seen['n' + sh]){ seen['n' + sh] = 1; existing.snippets.push(sh); } }
    });
    var url = aiClean_(p.url, 400);
    if (!url){ var u = aiTry_([acct], "SELECT ad_group_ad.ad.final_urls FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED'" + cw + ' LIMIT 20') || []; u.forEach(function(r){ var v = aiPick_(r, 'ad_group_ad.ad.final_urls'); if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = [v]; } } if (!url && v && v[0]) url = v[0]; }); }
    var page = url ? aiPage_(url) : null, links = page && page.links ? page.links.slice(0, 40) : [];
    var prompt = '[TASK:assets]\nProperty: ' + acct.name + (p.campaignName ? '\nCampaign: ' + aiClean_(p.campaignName, 120) : '') + (hopa ? '\nQualified 55+ housing: senior wording allowed.' : '')
      + (p.facts ? '\nFacts from the team: ' + aiClean_(p.facts, 1500) : '') + (p.offer ? '\nCurrent offer: ' + aiClean_(p.offer, 300) : '')
      + '\nExisting sitelinks: ' + (existing.sitelinks.join(' / ') || 'none') + '\nExisting callouts: ' + (existing.callouts.join(' / ') || 'none')
      + (page && page.text && page.state === 'ok' ? '\nLanding page (' + page.url + '): ' + page.text.slice(0, 2500) : '')
      + '\nPages you may link to (use only these URLs for sitelinks):\n' + (links.length ? links.map(function(l){ return l.text + ' | ' + l.url; }).join('\n') : (url || 'none'))
      + aiProjectText_(p.projectId, 5000)
      + '\n\n' + AI_FH_RULES + '\n\nWrite 8 sitelinks (link text at most 25 characters, two description lines at most 35 characters each, url from the list), 10 callouts (at most 25 characters each) and 1 structured snippet with header "Amenities" and 6 to 10 values (at most 25 characters each). Do not repeat existing ones. Reply with JSON: {"sitelinks":[{"text":"","d1":"","d2":"","url":""}],"callouts":[""],"snippet":{"header":"Amenities","values":[""]}}';
    var j = aiClaudeJson_(AI_WRITER, prompt, 3000);
    var allowed = {}; links.forEach(function(l){ allowed[l.url.replace(/\/$/, '')] = 1; }); if (url) allowed[url.replace(/\/$/, '')] = 1;
    var exL = {}; existing.sitelinks.concat(existing.callouts).forEach(function(t){ exL[t.toLowerCase()] = 1; });
    var sl = (j.sitelinks || []).slice(0, 12).map(function(s){
      var o = { text: aiLine_(s.text, 'd', 25, hopa, exL), d1: aiLine_(s.d1, 'd', 35, hopa, null), d2: aiLine_(s.d2, 'd', 35, hopa, null), url: aiClean_(s.url, 400) };
      o.urlOk = !!allowed[o.url.replace(/\/$/, '')]; if (!o.urlOk && url){ o.urlNote = 'Not a page we found on the site. Check it before using.'; }
      return o;
    });
    var co = (j.callouts || []).slice(0, 14).map(function(t){ return aiLine_(t, 'd', 25, hopa, exL); });
    var sn = j.snippet || {}, snv = (sn.values || []).slice(0, 10).map(function(t){ return aiLine_(t, 'd', 25, hopa, null); });
    return { ok: true, account: acct.name, url: page ? page.url : url, pageOk: !!(page && page.state === 'ok'), pageBlocked: !!(page && page.state === 'blocked'), links: links, existing: existing, sitelinks: sl, callouts: co, snippet: { header: 'Amenities', values: snv } };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 4. Why Did It Change? ============================== */
var AI_WHY_METRICS = {
  cost: { label: 'Cost', kind: 'money', good: 0, num: 'cost' },
  conversions: { label: 'Conversions', kind: 'num', good: 1, num: 'conversions' },
  clicks: { label: 'Clicks', kind: 'int', good: 1, num: 'clicks' },
  impressions: { label: 'Impressions', kind: 'int', good: 1, num: 'impressions' },
  cpa: { label: 'Cost / conv.', kind: 'money', good: -1, num: 'cost', den: 'conversions' },
  avg_cpc: { label: 'Avg. CPC', kind: 'money', good: -1, num: 'cost', den: 'clicks' },
  ctr: { label: 'CTR', kind: 'pct', good: 1, num: 'clicks', den: 'impressions', mul: 100 },
  conv_rate: { label: 'Conv. rate', kind: 'pct', good: 1, num: 'conversions', den: 'clicks', mul: 100 }
};
var AI_WHY_DIMS = {
  campaign: { label: 'Campaigns', col: 'Campaign', from: 'campaign', sel: ['campaign.id', 'campaign.name'] },
  account: { label: 'Accounts', col: 'Account', from: 'customer', sel: [], multiOnly: true },
  campaign_type: { label: 'Campaign types', col: 'Campaign type', from: 'campaign', sel: ['campaign.advertising_channel_type'] },
  ad_group: { label: 'Ad groups', col: 'Ad group', from: 'ad_group', sel: ['ad_group.id', 'ad_group.name', 'campaign.name'], single: true },
  keyword: { label: 'Keywords', col: 'Keyword', from: 'keyword_view', sel: ['ad_group_criterion.keyword.text', 'ad_group_criterion.keyword.match_type'], where: " AND ad_group_criterion.status != 'REMOVED'", single: true },
  search_term: { label: 'Search terms', col: 'Search term', from: 'search_term_view', sel: ['search_term_view.search_term'], where: ' AND metrics.impressions > 0', single: true },
  device: { label: 'Devices', col: 'Device', from: 'customer', sel: ['segments.device'] },
  network: { label: 'Networks', col: 'Network', from: 'campaign', sel: ['segments.ad_network_type'] },
  day_of_week: { label: 'Days of the week', col: 'Day', from: 'customer', sel: ['segments.day_of_week'] }
};
var AI_NETWORK = { SEARCH: 'Google Search', SEARCH_PARTNERS: 'Search partners', CONTENT: 'Display Network', YOUTUBE_SEARCH: 'YouTube', YOUTUBE_WATCH: 'YouTube', YOUTUBE: 'YouTube', MIXED: 'Cross network (Performance Max)', GOOGLE_TV: 'Google TV' };
function aiWhyKey_(dim, r, multi){
  if (dim === 'campaign') return (multi ? r._acct.name + ': ' : '') + aiS_(r, 'campaign.name');
  if (dim === 'account') return r._acct.name;
  if (dim === 'campaign_type') return pretty_(aiS_(r, 'campaign.advertising_channel_type'));
  if (dim === 'ad_group') return aiS_(r, 'ad_group.name') + ' (' + aiS_(r, 'campaign.name') + ')';
  if (dim === 'keyword') return aiS_(r, 'ad_group_criterion.keyword.text') + ' (' + aiS_(r, 'ad_group_criterion.keyword.match_type').toLowerCase() + ')';
  if (dim === 'search_term') return aiS_(r, 'search_term_view.search_term').toLowerCase();
  if (dim === 'device') return pretty_(aiS_(r, 'segments.device'));
  if (dim === 'network'){ var n = aiS_(r, 'segments.ad_network_type'); return AI_NETWORK[n] || pretty_(n); }
  if (dim === 'day_of_week') return pretty_(aiS_(r, 'segments.day_of_week'));
  return '';
}
function aiWhyVal_(M, o){ if (!M.den) return o[M.num] || 0; return o[M.den] ? (o[M.num] / o[M.den]) * (M.mul || 1) : null; }
/* runs several queries on several accounts in one go: { rows: {id: [rows]}, errors: {id: message} } */
function aiMulti_(accts, specs){
  var a = aiAds_(), jobs = [];
  specs.forEach(function(sp){ accts.forEach(function(x){ jobs.push({ cid: x.id, q: sp.q, id: sp.id, acct: x }); }); });
  var res = aiRun_(a.c, a.token, jobs), out = {}, errs = {};
  specs.forEach(function(sp){ out[sp.id] = []; });
  res.forEach(function(r, i){ var j = jobs[i]; if (r.error){ errs[j.id] = j.acct.name + ': ' + r.error; return; } r.rows.forEach(function(row){ row._acct = j.acct; out[j.id].push(row); }); });
  return { rows: out, errors: errs };
}
var AI_CHANGE_KEY = { CAMPAIGN: 'campaign', CAMPAIGN_BUDGET: 'campaignBudget', AD_GROUP: 'adGroup', AD_GROUP_CRITERION: 'adGroupCriterion', AD_GROUP_AD: 'adGroupAd', AD: 'ad', CAMPAIGN_CRITERION: 'campaignCriterion', AD_GROUP_BID_MODIFIER: 'adGroupBidModifier', ASSET: 'asset', CAMPAIGN_ASSET: 'campaignAsset', AD_GROUP_ASSET: 'adGroupAsset', CUSTOMER_ASSET: 'customerAsset', ASSET_GROUP: 'assetGroup', ASSET_GROUP_ASSET: 'assetGroupAsset', CAMPAIGN_SHARED_SET: 'campaignSharedSet', SHARED_SET: 'sharedSet', SHARED_CRITERION: 'sharedCriterion', CAMPAIGN_BID_MODIFIER: 'campaignBidModifier' };
var AI_CHANGE_NOUN = { CAMPAIGN: 'Campaign', CAMPAIGN_BUDGET: 'Budget', AD_GROUP: 'Ad group', AD_GROUP_CRITERION: 'Keyword', AD_GROUP_AD: 'Ad', AD: 'Ad', CAMPAIGN_CRITERION: 'Campaign setting', AD_GROUP_BID_MODIFIER: 'Bid adjustment', ASSET: 'Asset', CAMPAIGN_ASSET: 'Campaign asset', AD_GROUP_ASSET: 'Ad group asset', CUSTOMER_ASSET: 'Account asset', ASSET_GROUP: 'Asset group', ASSET_GROUP_ASSET: 'Asset group asset', CAMPAIGN_SHARED_SET: 'Shared negative list', SHARED_SET: 'Shared negative list', SHARED_CRITERION: 'Shared negative keyword', CAMPAIGN_BID_MODIFIER: 'Bid adjustment' };
var AI_CLIENT = { GOOGLE_ADS_WEB_CLIENT: 'Google Ads', GOOGLE_ADS_AUTOMATED_RULE: 'Automated rule', GOOGLE_ADS_SCRIPTS: 'Script', GOOGLE_ADS_BULK_UPLOAD: 'Bulk upload', GOOGLE_ADS_API: 'API', GOOGLE_ADS_EDITOR: 'Google Ads Editor', GOOGLE_ADS_MOBILE_APP: 'Google Ads app', GOOGLE_ADS_RECOMMENDATIONS: 'Applied recommendation', GOOGLE_ADS_RECOMMENDATIONS_SUBSCRIPTION: 'Auto applied recommendation', SEARCH_ADS_360_SYNC: 'Search Ads 360', SEARCH_ADS_360_POST: 'Search Ads 360', INTERNAL_TOOL: 'Google', OTHER: 'Other' };
function aiMoneyMicros_(v){ return v === undefined || v === null || v === '' ? '' : aiFmt_(Number(v) / 1e6, 'money'); }
function aiBidName_(o){ var t = aiPick_(o, 'bidding_strategy_type'); return t ? pretty_(t) : ''; }
/* one change event in plain words; geography and audience details are never shown */
function aiChangeText_(r){
  var type = aiS_(r, 'change_event.change_resource_type'), op = aiS_(r, 'change_event.resource_change_operation'), key = AI_CHANGE_KEY[type] || '';
  var oldR = aiPick_(r, 'change_event.old_resource') || {}, newR = aiPick_(r, 'change_event.new_resource') || {};
  if (typeof oldR === 'string'){ try { oldR = JSON.parse(oldR); } catch (e) { oldR = {}; } }
  if (typeof newR === 'string'){ try { newR = JSON.parse(newR); } catch (e) { newR = {}; } }
  var o = (key && oldR[key]) || {}, n = (key && newR[key]) || {}, noun = AI_CHANGE_NOUN[type] || pretty_(type);
  var fields = String(aiPick_(r, 'change_event.changed_fields') || '').split(',').map(function(f){ return f.trim(); }).filter(function(f){ return f; });
  var norm = fields.map(function(f){ return f.replace(/_/g, '').toLowerCase(); });
  function has(x){ return norm.some(function(f){ return f.indexOf(x) > -1; }); }
  var kw = aiPick_(n, 'keyword.text') || aiPick_(o, 'keyword.text'), neg = aiPick_(n, 'negative') || aiPick_(o, 'negative');
  var sensitive = /location|geo|proximity|ageRange|gender|parental|income|userList|audience|userInterest/i.test(JSON.stringify(n) + JSON.stringify(o) + fields.join(','));
  var group = noun + ' ' + op, text = '', impact = 'low';
  if (op === 'CREATE'){
    if (kw){ text = (neg ? 'Added negative keyword "' : 'Added keyword "') + kw + '"' + (aiPick_(n, 'keyword.match_type') ? ' (' + String(aiPick_(n, 'keyword.match_type')).toLowerCase() + ')' : ''); group = neg ? 'Added negative keywords' : 'Added keywords'; impact = neg ? 'medium' : 'medium'; }
    else if (type === 'AD_GROUP_AD' || type === 'AD'){ text = 'Created a new ad'; group = 'Created ads'; impact = 'medium'; }
    else if (sensitive){ text = 'Changed a targeting setting'; group = 'Targeting settings'; impact = 'medium'; }
    else { text = 'Created ' + noun.toLowerCase(); group = 'Created ' + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'low'; }
  } else if (op === 'REMOVE'){
    if (kw){ text = (neg ? 'Removed negative keyword "' : 'Removed keyword "') + kw + '"'; group = neg ? 'Removed negative keywords' : 'Removed keywords'; impact = 'medium'; }
    else if (sensitive){ text = 'Removed a targeting setting'; group = 'Targeting settings'; impact = 'medium'; }
    else { text = 'Removed ' + noun.toLowerCase(); group = 'Removed ' + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'medium'; }
  } else {
    var bits = [];
    if (has('status')){ var s0 = aiPick_(o, 'status'), s1 = aiPick_(n, 'status'); if (s1){ bits.push((s1 === 'PAUSED' ? 'Paused' : (s1 === 'ENABLED' ? 'Turned on' : (s1 === 'REMOVED' ? 'Removed' : pretty_(s1)))) + (kw ? ' keyword "' + kw + '"' : ' ' + noun.toLowerCase())); group = (s1 === 'PAUSED' ? 'Paused ' : (s1 === 'ENABLED' ? 'Turned on ' : 'Status of ')) + noun.toLowerCase() + 's'; impact = type === 'CAMPAIGN' || type === 'AD_GROUP' ? 'high' : 'medium'; void s0; } }
    if (has('amountmicros')){ bits.push('Daily budget ' + aiMoneyMicros_(aiPick_(o, 'amount_micros')) + ' to ' + aiMoneyMicros_(aiPick_(n, 'amount_micros'))); group = 'Budget changes'; impact = 'high'; }
    if (has('cpcbidmicros')){ bits.push('Max CPC ' + (aiMoneyMicros_(aiPick_(o, 'cpc_bid_micros')) || 'none') + ' to ' + (aiMoneyMicros_(aiPick_(n, 'cpc_bid_micros')) || 'none') + (kw ? ' on "' + kw + '"' : '')); group = 'Bid changes'; impact = 'medium'; }
    if (has('targetcpamicros')){ var tc = function(x){ return aiMoneyMicros_(aiPick_(x, 'target_cpa.target_cpa_micros') || aiPick_(x, 'maximize_conversions.target_cpa_micros')); }; bits.push('Target CPA ' + (tc(o) || 'none') + ' to ' + (tc(n) || 'none')); group = 'Bid strategy changes'; impact = 'high'; }
    if (has('biddingstrategytype')){ bits.push('Bid strategy ' + (aiBidName_(o) || 'unknown') + ' to ' + (aiBidName_(n) || 'unknown')); group = 'Bid strategy changes'; impact = 'high'; }
    if (has('finalurls')){ bits.push('Final URL changed'); group = 'Ad and URL edits'; impact = 'medium'; }
    if (has('headlines') || has('descriptions')){ bits.push('Ad text edited'); group = 'Ad and URL edits'; impact = 'medium'; }
    if (has('bidmodifier') && !sensitive){ bits.push('Bid adjustment changed'); group = 'Bid adjustments'; impact = 'medium'; }
    if (sensitive && !bits.length){ bits.push('Changed a targeting setting'); group = 'Targeting settings'; impact = 'medium'; }
    if (has('name') && !bits.length){ bits.push('Renamed ' + noun.toLowerCase()); group = 'Renames'; }
    if (!bits.length){ bits.push(noun + ' edited' + (fields.length && !sensitive ? ': ' + fields.slice(0, 3).map(function(f){ return f.replace(/[._]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); }).join(', ') : '')); group = noun + ' edits'; }
    text = bits.join('. ');
  }
  return { text: text, group: group, impact: impact, type: type };
}
function apiWhyChanged(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var metric = AI_WHY_METRICS[p.metric] ? p.metric : 'cpa', M = AI_WHY_METRICS[metric];
    var accts = aiResolve_(p.accounts && p.accounts.length ? p.accounts : 'all'), range = aiRangeFor_(p), multi = accts.length > 1, cfg = aiAuditCfg_();
    var base = ['metrics.impressions', 'metrics.clicks', 'metrics.cost_micros', 'metrics.conversions'];
    function q(sel, from, f, t, extra){ return 'SELECT ' + sel.concat(base).join(', ') + ' FROM ' + from + " WHERE segments.date BETWEEN '" + f + "' AND '" + t + "'" + (extra || ''); }
    var specs = [{ id: 'tot_cur', q: q([], 'customer', range.from, range.to) }, { id: 'tot_prev', q: q([], 'customer', range.prevFrom, range.prevTo) },
      { id: 'day_cur', q: q(['segments.date'], 'customer', range.from, range.to) }, { id: 'day_prev', q: q(['segments.date'], 'customer', range.prevFrom, range.prevTo) }];
    var dims = Object.keys(AI_WHY_DIMS).filter(function(k){ var D = AI_WHY_DIMS[k]; return multi ? !D.single : !D.multiOnly; });
    dims.forEach(function(k){ var D = AI_WHY_DIMS[k]; specs.push({ id: k + '_cur', q: q(D.sel, D.from, range.from, range.to, D.where) }); specs.push({ id: k + '_prev', q: q(D.sel, D.from, range.prevFrom, range.prevTo, D.where) }); });
    var isq = function(f, t){ return "SELECT campaign.id, metrics.impressions, metrics.clicks, metrics.conversions, metrics.search_impression_share, metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share FROM campaign WHERE segments.date BETWEEN '" + f + "' AND '" + t + "' AND campaign.advertising_channel_type = 'SEARCH' AND metrics.impressions > 0"; };
    specs.push({ id: 'is_cur', q: isq(range.from, range.to) }, { id: 'is_prev', q: isq(range.prevFrom, range.prevTo) });
    specs.push({ id: 'ca_cur', q: "SELECT segments.conversion_action_name, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + range.from + "' AND '" + range.to + "'" }, { id: 'ca_prev', q: "SELECT segments.conversion_action_name, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + range.prevFrom + "' AND '" + range.prevTo + "'" });
    specs.push({ id: 'goals', q: "SELECT conversion_action.name, conversion_action.category, conversion_action.include_in_conversions_metric FROM conversion_action WHERE conversion_action.status = 'ENABLED'" });
    /* Google keeps the detailed change history for 30 days */
    var today = aiToday_(), cf = range.prevFrom > aiAdd_(today, -29) ? range.prevFrom : aiAdd_(today, -29), ct = range.to, changeNote = '';
    if (cf <= ct){
      specs.push({ id: 'chg', q: "SELECT change_event.change_date_time, change_event.change_resource_type, change_event.resource_change_operation, change_event.changed_fields, change_event.user_email, change_event.client_type, change_event.old_resource, change_event.new_resource, change_event.campaign, change_event.ad_group FROM change_event WHERE change_event.change_date_time >= '" + cf + " 00:00:00' AND change_event.change_date_time <= '" + ct + " 23:59:59' ORDER BY change_event.change_date_time DESC LIMIT 2000" });
      if (cf > range.prevFrom) changeNote = 'Google keeps detailed change history for 30 days, so changes before ' + aiDateText_(cf) + ' are not shown.';
    } else changeNote = 'Google keeps detailed change history for 30 days, and this comparison is older than that.';
    var R = aiMulti_(accts, specs), D = R.rows;
    if (R.errors.tot_cur) throw new Error(R.errors.tot_cur);
    function agg(rows, keyFn){ var m = {}; rows.forEach(function(r){ var k = keyFn(r); if (!k) return; var o = m[k] = m[k] || { name: k, impressions: 0, clicks: 0, cost: 0, conversions: 0 }; o.impressions += aiN_(r, 'metrics.impressions'); o.clicks += aiN_(r, 'metrics.clicks'); o.cost += aiN_(r, 'metrics.cost_micros'); o.conversions += aiN_(r, 'metrics.conversions'); }); return m; }
    var zero = { impressions: 0, clicks: 0, cost: 0, conversions: 0 };
    var c1 = agg(D.tot_cur, function(){ return 'all'; }).all || zero, c0 = agg(D.tot_prev, function(){ return 'all'; }).all || zero;
    var v0 = aiWhyVal_(M, c0), v1 = aiWhyVal_(M, c1);
    function ratio(a, b){ return b ? a / b : 0; }
    var parts = {
      impressions: [['Impressions', c0.impressions, c1.impressions, 1]],
      clicks: [['Impressions', c0.impressions, c1.impressions, 1], ['CTR', ratio(c0.clicks, c0.impressions), ratio(c1.clicks, c1.impressions), 1]],
      cost: [['Clicks', c0.clicks, c1.clicks, 1], ['Avg. CPC', ratio(c0.cost, c0.clicks), ratio(c1.cost, c1.clicks), 1]],
      conversions: [['Clicks', c0.clicks, c1.clicks, 1], ['Conv. rate', ratio(c0.conversions, c0.clicks), ratio(c1.conversions, c1.clicks), 1]],
      cpa: [['Avg. CPC', ratio(c0.cost, c0.clicks), ratio(c1.cost, c1.clicks), 1], ['Conv. rate', ratio(c0.conversions, c0.clicks), ratio(c1.conversions, c1.clicks), -1]],
      avg_cpc: [['Avg. CPC', ratio(c0.cost, c0.clicks), ratio(c1.cost, c1.clicks), 1]],
      ctr: [['CTR', ratio(c0.clicks, c0.impressions), ratio(c1.clicks, c1.impressions), 1]],
      conv_rate: [['Conv. rate', ratio(c0.conversions, c0.clicks), ratio(c1.conversions, c1.clicks), 1]]
    }[metric];
    var water = [];
    if (v0 !== null && v1 !== null && v0 > 0 && v1 > 0 && Math.abs(v1 - v0) > 1e-9){
      var lnT = Math.log(v1 / v0), dd = v1 - v0;
      parts.forEach(function(pp){ var a = pp[1], b = pp[2]; var share = a > 0 && b > 0 ? pp[3] * Math.log(b / a) / lnT : 0; var pc = pp[0] === 'CTR' || pp[0] === 'Conv. rate'; water.push({ label: pp[0], value: aiR2_(dd * share), from: pc ? aiR2_(a * 100) : aiR2_(a), to: pc ? aiR2_(b * 100) : aiR2_(b), unit: pc ? 'pct' : (pp[0] === 'Avg. CPC' ? 'money' : 'int') }); });
    }
    /* every headline number, before and after */
    var kpis = Object.keys(AI_WHY_METRICS).map(function(k){ var X = AI_WHY_METRICS[k], a = aiWhyVal_(X, c0), b = aiWhyVal_(X, c1); return { key: k, label: X.label, kind: X.kind, good: X.good, before: a === null ? null : aiR2_(a), after: b === null ? null : aiR2_(b), change: a && b !== null ? aiR2_((b - a) / Math.abs(a) * 100) : null }; });
    /* drivers */
    function drivers(cur, prev, keep){
      var names = {}; Object.keys(cur).concat(Object.keys(prev)).forEach(function(k){ names[k] = 1; });
      return Object.keys(names).map(function(k){
        var a = prev[k] || zero, b = cur[k] || zero, contrib;
        if (!M.den) contrib = (b[M.num] || 0) - (a[M.num] || 0);
        else { var n1 = c1[M.num] - b[M.num] + a[M.num], d1 = c1[M.den] - b[M.den] + a[M.den], without = d1 ? n1 / d1 * (M.mul || 1) : null; contrib = without === null || v1 === null ? 0 : v1 - without; }
        return { name: k, prev: aiWhyVal_(M, a) === null ? null : aiR2_(aiWhyVal_(M, a)), cur: aiWhyVal_(M, b) === null ? null : aiR2_(aiWhyVal_(M, b)), prevCost: aiR2_(a.cost), curCost: aiR2_(b.cost), prevConv: aiR2_(a.conversions), curConv: aiR2_(b.conversions), prevClicks: a.clicks, curClicks: b.clicks, isNew: !prev[k], gone: !cur[k], contribution: aiR2_(contrib) };
      }).filter(function(x){ return Math.abs(x.contribution) > 0.004; }).sort(function(x, y){ return Math.abs(y.contribution) - Math.abs(x.contribution); }).slice(0, keep || 12);
    }
    var drv = {}, cur = {}, prv = {};
    dims.forEach(function(k){
      if (R.errors[k + '_cur']) return;
      cur[k] = agg(D[k + '_cur'], function(r){ return aiWhyKey_(k, r, multi); }); prv[k] = agg(D[k + '_prev'], function(r){ return aiWhyKey_(k, r, multi); });
      if (k === 'search_term'){ Object.keys(cur[k]).forEach(function(t){ if (aiFhCheck_(t, false).length) delete cur[k][t]; }); Object.keys(prv[k]).forEach(function(t){ if (aiFhCheck_(t, false).length) delete prv[k][t]; }); }
      drv[k] = drivers(cur[k], prv[k], k === 'search_term' || k === 'keyword' ? 15 : 12);
    });
    /* search terms that appeared or disappeared, and waste in this period */
    var terms = null;
    if (cur.search_term){
      var ns = { count: 0, cost: 0, conv: 0 }, gs = { count: 0, cost: 0, conv: 0 }, waste = [];
      Object.keys(cur.search_term).forEach(function(t){ var o = cur.search_term[t]; if (!prv.search_term[t]){ ns.count++; ns.cost += o.cost; ns.conv += o.conversions; } if (o.cost >= cfg.wasteTerm && !o.conversions) waste.push({ term: t, cost: aiR2_(o.cost), clicks: o.clicks }); });
      Object.keys(prv.search_term).forEach(function(t){ var o = prv.search_term[t]; if (!cur.search_term[t]){ gs.count++; gs.cost += o.cost; gs.conv += o.conversions; } });
      waste.sort(function(a, b){ return b.cost - a.cost; });
      terms = { fresh: { count: ns.count, cost: aiR2_(ns.cost), conversions: aiR2_(ns.conv) }, gone: { count: gs.count, cost: aiR2_(gs.cost), conversions: aiR2_(gs.conv) }, waste: waste.slice(0, 15), wasteCost: aiR2_(waste.reduce(function(s, w){ return s + w.cost; }, 0)), wasteCount: waste.length, threshold: cfg.wasteTerm };
    }
    /* daily trend for both periods */
    function daily(rows){ var m = {}; rows.forEach(function(r){ var d = aiS_(r, 'segments.date'); var o = m[d] = m[d] || { d: d, impressions: 0, clicks: 0, cost: 0, conversions: 0 }; o.impressions += aiN_(r, 'metrics.impressions'); o.clicks += aiN_(r, 'metrics.clicks'); o.cost += aiN_(r, 'metrics.cost_micros'); o.conversions += aiN_(r, 'metrics.conversions'); }); return Object.keys(m).sort().map(function(k){ var o = m[k]; o.cost = aiR2_(o.cost); o.conversions = aiR2_(o.conversions); return o; }); }
    var dayCur = daily(D.day_cur), dayPrev = daily(D.day_prev);
    /* impression share on search */
    function share(rows){
      var el = 0, imp = 0, lb = 0, lr = 0;
      rows.forEach(function(r){ var i = aiN_(r, 'metrics.impressions'), s = aiN_(r, 'metrics.search_impression_share'); if (!s) return; var e = i / s; imp += i; el += e; lb += e * aiN_(r, 'metrics.search_budget_lost_impression_share'); lr += e * aiN_(r, 'metrics.search_rank_lost_impression_share'); });
      return el ? { share: aiR2_(imp / el * 100), lostBudget: aiR2_(lb / el * 100), lostRank: aiR2_(lr / el * 100), eligible: Math.round(el), lostBudgetImpr: Math.round(lb), impressions: imp } : null;
    }
    var is1 = R.errors.is_cur ? null : share(D.is_cur), is0 = R.errors.is_prev ? null : share(D.is_prev), missed = null;
    if (is1 && is1.lostBudgetImpr > 0 && c1.impressions){
      var sc = (D.is_cur || []).reduce(function(s, r){ s.i += aiN_(r, 'metrics.impressions'); s.c += aiN_(r, 'metrics.clicks'); s.v += aiN_(r, 'metrics.conversions'); return s; }, { i: 0, c: 0, v: 0 });
      if (sc.i && sc.c){ var mc = is1.lostBudgetImpr * sc.c / sc.i; missed = { impressions: is1.lostBudgetImpr, clicks: Math.round(mc), conversions: aiR2_(mc * (sc.v / sc.c)) }; }
    }
    /* conversion actions */
    var goals = {}; (D.goals || []).forEach(function(r){ goals[aiS_(r, 'conversion_action.name')] = { category: pretty_(aiS_(r, 'conversion_action.category')), primary: !!aiPick_(r, 'conversion_action.include_in_conversions_metric') }; });
    var ca = {}; [['ca_cur', 'after'], ['ca_prev', 'before']].forEach(function(x){ (D[x[0]] || []).forEach(function(r){ var n = aiS_(r, 'segments.conversion_action_name'); if (!n) return; var o = ca[n] = ca[n] || { name: n, before: 0, after: 0 }; o[x[1]] += aiN_(r, 'metrics.conversions'); }); });
    var convActions = Object.keys(ca).map(function(k){ var o = ca[k], g = goals[k] || {}; return { name: k, category: g.category || '', primary: g.primary !== false, before: aiR2_(o.before), after: aiR2_(o.after), diff: aiR2_(o.after - o.before) }; }).filter(function(o){ return o.before || o.after; }).sort(function(a, b){ return Math.abs(b.diff) - Math.abs(a.diff); });
    /* change history */
    var ids = {}; (D.campaign_cur || []).concat(D.campaign_prev || []).forEach(function(r){ ids[r._acct.id + '/' + aiS_(r, 'campaign.id')] = aiS_(r, 'campaign.name'); });
    var agIds = {}; (D.ad_group_cur || []).concat(D.ad_group_prev || []).forEach(function(r){ agIds[r._acct.id + '/' + aiS_(r, 'ad_group.id')] = aiS_(r, 'ad_group.name'); });
    var events = (D.chg || []).map(function(r){
      var t = aiChangeText_(r), at = aiS_(r, 'change_event.change_date_time'), cRes = aiS_(r, 'change_event.campaign'), gRes = aiS_(r, 'change_event.ad_group');
      var cid = (/campaigns\/(\d+)/.exec(cRes) || [])[1], gid = (/adGroups\/(\d+)/.exec(gRes) || [])[1];
      var who = aiS_(r, 'change_event.user_email'), cl = aiS_(r, 'change_event.client_type');
      return { at: at, date: at.slice(0, 10), account: r._acct.name, campaign: cid ? ids[r._acct.id + '/' + cid] || 'Campaign ' + cid : '', adGroup: gid ? agIds[r._acct.id + '/' + gid] || '' : '', text: t.text, group: t.group, impact: t.impact, who: who || AI_CLIENT[cl] || pretty_(cl), via: AI_CLIENT[cl] || pretty_(cl) };
    });
    /* group many small changes on the same day, such as 40 keywords added at once */
    var gmap = {}, glist = [];
    events.forEach(function(e){ var k = e.date + '|' + e.account + '|' + e.campaign + '|' + e.group; var g = gmap[k]; if (!g){ g = gmap[k] = { date: e.date, at: e.at, account: e.account, campaign: e.campaign, group: e.group, impact: e.impact, who: e.who, via: e.via, items: [] }; glist.push(g); } g.items.push(e.text); if (e.impact === 'high') g.impact = 'high'; });
    var changes = glist.map(function(g){ return { date: g.date, account: g.account, campaign: g.campaign, impact: g.impact, who: g.who, via: g.via, count: g.items.length, text: g.items.length === 1 ? g.items[0] : g.group + ' (' + g.items.length + '): ' + g.items.slice(0, 4).join('; ') + (g.items.length > 4 ? '; and ' + (g.items.length - 4) + ' more' : ''), period: g.date >= range.from ? 'this' : (g.date >= range.prevFrom && g.date <= range.prevTo ? 'before' : 'between') }; });
    var change = v0 && v1 !== null ? aiR2_((v1 - v0) / Math.abs(v0) * 100) : null;
    /* the facts Claude explains, already formatted */
    function tf(o){ return { impressions: aiFmt_(o.impressions, 'int'), clicks: aiFmt_(o.clicks, 'int'), cost: aiFmt_(o.cost, 'money'), conversions: aiFmt_(o.conversions, 'num'), cost_per_conversion: aiFmt_(o.conversions ? o.cost / o.conversions : null, 'money'), conversion_rate: aiFmt_(o.clicks ? o.conversions / o.clicks * 100 : null, 'pct'), ctr: aiFmt_(o.impressions ? o.clicks / o.impressions * 100 : null, 'pct'), avg_cpc: aiFmt_(o.clicks ? o.cost / o.clicks : null, 'money') }; }
    var facts = { metric: M.label, accounts: multi ? accts.length + ' accounts' : accts[0].name, period: range.text, compared_with: range.prevText + ' (' + range.compareLabel + ')', before: aiFmt_(v0, M.kind), after: aiFmt_(v1, M.kind), change: change === null ? 'n/a' : aiFmt_(change, 'change'),
      totals_before: tf(c0), totals_after: tf(c1),
      parts: water.map(function(pp){ return { part: pp.label, from: aiFmt_(pp.from, pp.unit), to: aiFmt_(pp.to, pp.unit), effect_on_metric: (pp.value > 0 ? '+' : '') + aiFmt_(pp.value, M.kind) }; }) };
    Object.keys(drv).forEach(function(k){ facts['drivers_by_' + k] = drv[k].slice(0, 8).map(function(x){ return { name: x.name, before: aiFmt_(x.prev, M.kind), after: aiFmt_(x.cur, M.kind), effect: (x.contribution > 0 ? '+' : '') + aiFmt_(x.contribution, M.kind), cost_before: aiFmt_(x.prevCost, 'money'), cost_after: aiFmt_(x.curCost, 'money'), conversions_before: aiFmt_(x.prevConv, 'num'), conversions_after: aiFmt_(x.curConv, 'num'), note: x.isNew ? 'new this period' : (x.gone ? 'stopped this period' : '') }; }); });
    if (is1 || is0) facts.search_impression_share = { before: is0 ? { share: aiFmt_(is0.share, 'pct'), lost_to_budget: aiFmt_(is0.lostBudget, 'pct'), lost_to_rank: aiFmt_(is0.lostRank, 'pct') } : 'n/a', after: is1 ? { share: aiFmt_(is1.share, 'pct'), lost_to_budget: aiFmt_(is1.lostBudget, 'pct'), lost_to_rank: aiFmt_(is1.lostRank, 'pct') } : 'n/a' };
    if (missed) facts.estimated_missed_because_of_budget = { impressions: aiFmt_(missed.impressions, 'int'), clicks: aiFmt_(missed.clicks, 'int'), conversions: aiFmt_(missed.conversions, 'num'), note: 'estimate at this period\'s click and conversion rates' };
    if (convActions.length) facts.conversions_by_action = convActions.slice(0, 10).map(function(o){ return { action: o.name, category: o.category, counts_as_conversion: o.primary, before: aiFmt_(o.before, 'num'), after: aiFmt_(o.after, 'num') }; });
    if (terms) facts.search_terms = { new_this_period: { count: terms.fresh.count, cost: aiFmt_(terms.fresh.cost, 'money'), conversions: aiFmt_(terms.fresh.conversions, 'num') }, gone_this_period: { count: terms.gone.count, cost_before: aiFmt_(terms.gone.cost, 'money'), conversions_before: aiFmt_(terms.gone.conversions, 'num') }, no_conversion_spend: { terms: terms.wasteCount, cost: aiFmt_(terms.wasteCost, 'money'), top: terms.waste.slice(0, 6).map(function(w){ return w.term + ' ' + aiFmt_(w.cost, 'money'); }) } };
    facts.changes_made_in_google_ads = changes.slice(0, 40).map(function(c){ return { date: aiDateText_(c.date), when: c.period === 'this' ? 'during this period' : (c.period === 'before' ? 'during the comparison period' : 'between the two periods'), account: multi ? c.account : undefined, campaign: c.campaign, change: c.text, by: c.via }; });
    if (changeNote) facts.change_history_note = changeNote;
    var story = null;
    if (p.explain !== false && aiAiCfg_().key){
      try { story = aiClaudeJson_('You are the senior Google Ads analyst for Vertex, a property management company. Explain performance changes in plain English for a busy marketing manager: what changed, why, what helped, what hurt, which changes in the account caused it, and what could have been done better. Use only the facts given. No em dashes, no bold. Never mention demographics, locations or who renters are, and never recommend audience, age, gender, income or ZIP targeting. Reply with JSON only.',
        '[TASK:why]\n' + JSON.stringify(facts) + '\n\nThe numbers are already formatted. Copy them exactly as written, with their $ and % signs, and do not calculate new ones. Link changes made in Google Ads to the moves in the numbers only when the dates line up, and say "likely" when it is not certain. Look at whether conversions come from real leads (calls, forms, tours) or from page views, and say so if it changes the story.\n\nJSON: {"headline":"one sentence","summary":"4 to 6 sentences","helped":[{"point":"short","evidence":"numbers"}],"hurt":[{"point":"","evidence":""}],"changes":[{"when":"Nov 3","what":"","likely_effect":""}],"missed":[{"point":"what could have gone better","evidence":""}],"actions":[{"title":"","why":"","priority":"high"}]}\nUp to 4 items in each list, up to 5 actions.', 3500); } catch (e) { story = { error: String(e.message || e) }; }
    }
    function clean(list, n){ return (list || []).slice(0, n || 4).map(function(x){ var o = {}; Object.keys(x || {}).forEach(function(k){ o[k] = aiNoDash_(aiClean_(x[k], 400)); }); return o; }); }
    var st = story && !story.error ? { headline: aiNoDash_(aiClean_(story.headline, 300)), story: aiNoDash_(aiClean_(story.summary || story.story, 1800)), helped: clean(story.helped), hurt: clean(story.hurt), changes: clean(story.changes, 6), missed: clean(story.missed), actions: (story.actions || []).slice(0, 5).map(function(a){ return { title: aiNoDash_(aiClean_(a.title, 120)), why: aiNoDash_(aiClean_(a.why, 300)), priority: /^(high|medium|low)$/.test(a.priority) ? a.priority : 'medium' }; }) } : null;
    var allText = st ? [st.headline, st.story].concat(st.helped.concat(st.hurt, st.missed).map(function(x){ return x.evidence || ''; })).join(' ') : '';
    return { ok: true, metric: metric, label: M.label, kind: M.kind, good: M.good, before: v0, after: v1, change: change, range: range, accounts: accts.map(function(a){ return a.name; }), parts: water, drivers: drv, dims: dims.filter(function(k){ return drv[k]; }),
      kpis: kpis, totals: { before: c0, after: c1 }, daily: { cur: dayCur, prev: dayPrev }, share: { before: is0, after: is1 }, missed: missed, convActions: convActions.slice(0, 15), terms: terms, changes: changes.slice(0, 80), changeCount: events.length, changeNote: changeNote,
      skipped: Object.keys(R.errors).filter(function(k){ return k !== 'chg'; }).map(function(k){ return R.errors[k]; }).slice(0, 3), changeError: R.errors.chg || '',
      story: st, storyError: story && story.error ? story.error : '', unverified: st ? aiNumCheck_(allText, facts) : [] };
  } catch (e) { return { error: String(e.message || e) }; }
}
function pretty_(s){ return String(s || '').toLowerCase().replace(/_/g, ' ').replace(/^./, function(c){ return c.toUpperCase(); }); }

/* ============================== 5. Search Term Mining ============================== */
var AI_THEMES = [
  ['Brand', null],
  ['Studios', /\bstudios?\b|\befficienc(y|ies)\b/],
  ['1 bedroom', /\b(1|one)\s*(bed(room)?s?|br|bd)\b|\b1br\b/],
  ['2 bedroom', /\b(2|two)\s*(bed(room)?s?|br|bd)\b|\b2br\b/],
  ['3 bedroom', /\b(3|three)\s*(bed(room)?s?|br|bd)\b|\b3br\b/],
  ['Pets', /\bpets?\b|\bdogs?\b|\bcats?\b|\bpet[- ]friendly\b/],
  ['Price shopping', /\bcheap\b|\baffordable\b|\bbudget\b|\blow cost\b|\bunder \$?\d|\bdeals?\b|\bspecials?\b|\bmove[- ]in special/],
  ['Luxury', /\bluxury\b|\bupscale\b|\bhigh[- ]end\b|\bmodern\b|\bnew construction\b/],
  ['Location and transit', /\bnear me\b|\bnear\b|\bdowntown\b|\buptown\b|\bnortheast\b|\bnorth loop\b|\bdinkytown\b|\bst\.? paul\b|\bedina\b|\beagan\b|\bbloomington\b|\brichfield\b|\broseville\b|\blight rail\b|\bblue line\b|\bgreen line\b|\bwalkable\b/],
  ['Amenities', /\bpool\b|\bgym\b|\bfitness\b|\bparking\b|\bgarage\b|\blaundry\b|\bwasher\b|\bdryer\b|\bbalcony\b|\brooftop\b|\bfurnished\b|\butilities\b|\bdishwasher\b/],
  ['Ready to rent', /\bfor rent\b|\bavailable\b|\bmove in\b|\bapply\b|\btour\b|\bleasing\b|\bvacanc/],
  ['Residents and job seekers', /\bpay rent\b|\bportal\b|\blogin\b|\bmaintenance\b|\bjobs?\b|\bhiring\b|\bcareers?\b|\breviews?\b|\bcomplaints?\b|\bphone number\b/],
  ['Rentals by owner', /\bby owner\b|\bcraigslist\b|\bzillow\b|\bsublet\b|\broommates?\b|\brooms? for rent\b/],
  ['Sensitive (Fair Housing)', null]
];
function apiTermMining(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var accts = aiResolve_(p.accounts && p.accounts.length ? p.accounts : 'all'), range = aiRangeFor_(p);
    var rows = aiRows_(accts, 'SELECT search_term_view.search_term, campaign.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE ' + aiBetween_(range) + ' AND metrics.impressions > 0');
    var terms = {};
    rows.forEach(function(r){ var t = aiS_(r, 'search_term_view.search_term').toLowerCase(), k = r._acct.id + '|' + t; var o = terms[k] = terms[k] || { term: t, account: r._acct.name, acctId: r._acct.id, clicks: 0, cost: 0, conversions: 0, impressions: 0 }; o.clicks += aiN_(r, 'metrics.clicks'); o.cost += aiN_(r, 'metrics.cost_micros'); o.conversions += aiN_(r, 'metrics.conversions'); o.impressions += aiN_(r, 'metrics.impressions'); });
    var brandBy = {}; accts.forEach(function(a){ brandBy[a.id] = aiBrandTokens_(a.name); });
    var themes = {}; AI_THEMES.forEach(function(t){ themes[t[0]] = { name: t[0], terms: [], clicks: 0, cost: 0, conversions: 0, impressions: 0, waste: 0 }; }); themes.Other = { name: 'Other', terms: [], clicks: 0, cost: 0, conversions: 0, impressions: 0, waste: 0 };
    var all = Object.keys(terms).map(function(k){ return terms[k]; }), total = { cost: 0, clicks: 0, conversions: 0 };
    all.forEach(function(o){
      total.cost += o.cost; total.clicks += o.clicks; total.conversions += o.conversions;
      var hit = [];
      if (brandBy[o.acctId].some(function(w){ return o.term.indexOf(w) > -1; })) hit.push('Brand');
      if (AI_SENSITIVE_TERM.test(o.term) || aiFhCheck_(o.term, false).length) hit.push('Sensitive (Fair Housing)');
      AI_THEMES.forEach(function(t){ if (t[1] && t[1].test(o.term)) hit.push(t[0]); });
      if (!hit.length) hit.push('Other');
      o.themes = hit;
      hit.forEach(function(h){ var th = themes[h]; th.terms.push(o); th.clicks += o.clicks; th.cost += o.cost; th.conversions += o.conversions; th.impressions += o.impressions; if (!o.conversions) th.waste += o.cost; });
    });
    var list = Object.keys(themes).map(function(k){ var t = themes[k]; t.terms.sort(function(x, y){ return y.cost - x.cost; });
      return { name: t.name, count: t.terms.length, clicks: t.clicks, cost: aiR2_(t.cost), conversions: aiR2_(t.conversions), cpa: t.conversions ? aiR2_(t.cost / t.conversions) : null, convRate: t.clicks ? aiR2_(t.conversions / t.clicks * 100) : null, waste: aiR2_(t.waste), share: total.cost ? aiR2_(t.cost / total.cost * 100) : 0,
        sensitive: t.name === 'Sensitive (Fair Housing)', terms: t.terms.slice(0, 60).map(function(o){ return [o.term, o.account, o.clicks, aiR2_(o.cost), aiR2_(o.conversions)]; }) };
    }).filter(function(t){ return t.count; }).sort(function(x, y){ return y.cost - x.cost; });
    var avgCpa = total.conversions ? total.cost / total.conversions : null;
    return { ok: true, range: range.text, accounts: accts.map(function(a){ return a.name; }), themes: list, total: { cost: aiR2_(total.cost), clicks: total.clicks, conversions: aiR2_(total.conversions), cpa: avgCpa ? aiR2_(avgCpa) : null, terms: all.length } };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 6. Budget Pacing ============================== */
var AI_BUDGET_SHEET_DEFAULT = '';
function aiSheetId_(s){ s = String(s || ''); var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(s); return m ? m[1] : (/^[a-zA-Z0-9_-]{20,}$/.test(s) ? s : ''); }
function aiNorm_(s){ return String(s || '').toLowerCase().replace(/&/g, 'and').replace(/\b(the|apartments?|apts?|townhomes?|flats|lofts|residences?)\b/g, ' ').replace(/[^a-z0-9]/g, ''); }
/* reads the Campaign Status and Budget Overview sheet */
function aiBudgetSheet_(monthIdx){
  var id = aiSheetId_(aiGet_('AI_BUDGET_SHEET', AI_BUDGET_SHEET_DEFAULT));
  if (!id) throw new Error('Add the budget sheet link under Settings.');
  var ss = SpreadsheetApp.openById(id), sheets = ss.getSheets();
  for (var s = 0; s < sheets.length; s++){
    var v = sheets[s].getDataRange().getValues(), hr = -1;
    for (var r = 0; r < Math.min(v.length, 20); r++){ if (String(v[r][0]).trim().toUpperCase() === 'PROPERTY'){ hr = r; break; } }
    if (hr < 0) continue;
    var head = v[hr].map(function(x){ return String(x).trim().toLowerCase(); }), budgets = [];
    head.forEach(function(h, i){ if (h === 'budget') budgets.push(i); });
    if (budgets.length < 12) continue;
    var col = function(name){ return head.indexOf(name); };
    var bi = budgets[monthIdx], ai = bi + 1, ri = bi + 2;
    var rows = [];
    for (var k = hr + 1; k < v.length; k++){
      var name = String(v[k][0] || '').trim(); if (!name || /^total/i.test(name)) continue;
      var num = function(c){ var x = c > -1 ? v[k][c] : ''; if (typeof x === 'string') x = x.replace(/[$,%\s]/g, ''); var n = Number(x); return isFinite(n) && x !== '' ? n : null; };
      var occ = num(col('occ %')); if (occ !== null && occ > 1.5) occ = occ / 100;
      rows.push({ property: name, units: num(col('total units')), avail: num(col('avail')), vacant: num(col('vacant')), occ: occ, website: String(col('website') > -1 ? v[k][col('website')] : ''), budget: num(bi), sheetActual: num(ai), rollover: num(ri), notes: String(col('notes') > -1 ? v[k][col('notes')] : '').slice(0, 200) });
    }
    return { sheet: sheets[s].getName(), url: ss.getUrl(), rows: rows };
  }
  throw new Error('Could not find the budget table. The sheet needs a PROPERTY header row with Budget columns for each month.');
}
function apiBudgetPacing(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var t = aiToday_(), y = aiAdd_(t, -1), month = /^\d{4}-\d{2}$/.test(String(p.month || '')) ? p.month : t.slice(0, 7);
    var start = month + '-01', end = aiMonthEnd_(start), days = aiDays_(start, end);
    var isCur = month === t.slice(0, 7), last = isCur ? y : end;
    if (last < start) return { ok: true, month: month, empty: true, note: 'No complete days yet this month. Pacing starts tomorrow.' };
    var elapsed = aiDays_(start, last), left = isCur ? days - elapsed : 0;
    var sh = aiBudgetSheet_(Number(month.slice(5, 7)) - 1), accts = aiAccounts_(false);
    var spend = {}, last7 = {}, d7 = aiAdd_(last, -6) < start ? start : aiAdd_(last, -6);
    aiPull_(accts, "SELECT segments.date, metrics.cost_micros FROM customer WHERE segments.date BETWEEN '" + start + "' AND '" + last + "'").forEach(function(r){
      if (r.error) return;
      var s = 0, s7 = 0; r.rows.forEach(function(x){ var c = aiN_(x, 'metrics.cost_micros'); s += c; if (aiS_(x, 'segments.date') >= d7) s7 += c; });
      spend[r.account.id] = s; last7[r.account.id] = s7;
    });
    var n7 = aiDays_(d7, last), used = {}, rows = [];
    sh.rows.forEach(function(b){
      var nb = aiNorm_(b.property), a = accts.filter(function(x){ return aiNorm_(x.name) === nb; })[0] || accts.filter(function(x){ var na = aiNorm_(x.name); return na && nb && (na.indexOf(nb) > -1 || nb.indexOf(na) > -1); })[0];
      if (a) used[a.id] = 1;
      var mtd = a ? spend[a.id] || 0 : null, pace7 = a ? (last7[a.id] || 0) / n7 : null, budget = b.budget || 0;
      var projected = a ? mtd + pace7 * left : null, expected = budget * elapsed / days, pct = budget && projected !== null ? projected / budget * 100 : null;
      var status = !a ? 'Not matched' : (!budget ? 'No budget' : (pct > 110 ? 'Over pace' : (pct < 90 ? 'Under pace' : 'On pace')));
      rows.push({ property: b.property, account: a ? a.name : '', accountId: a ? a.id : '', budget: aiR2_(budget), spent: mtd === null ? null : aiR2_(mtd), expected: aiR2_(expected), projected: projected === null ? null : aiR2_(projected), pacePct: pct === null ? null : Math.round(pct), dailyAvg: pace7 === null ? null : aiR2_(pace7),
        dailyNeeded: a && left > 0 ? aiR2_(Math.max(0, budget - mtd) / left) : null, remaining: a ? aiR2_(budget - mtd) : null, status: status, occ: b.occ, vacant: b.vacant, avail: b.avail, units: b.units, notes: b.notes, rollover: b.rollover });
    });
    var unmatched = accts.filter(function(a){ return !used[a.id]; }).map(function(a){ return { name: a.name, spent: aiR2_(spend[a.id] || 0) }; });
    var tot = rows.reduce(function(s, r){ s.budget += r.budget || 0; s.spent += r.spent || 0; s.projected += r.projected || 0; return s; }, { budget: 0, spent: 0, projected: 0 });
    return { ok: true, month: month, monthLabel: AI_MON[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4), current: isCur, through: aiDateText_(last, true), days: days, elapsed: elapsed, left: left, sheet: sh.sheet, sheetUrl: sh.url, rows: rows, unmatched: unmatched,
      totals: { budget: aiR2_(tot.budget), spent: aiR2_(tot.spent), projected: aiR2_(tot.projected), pacePct: tot.budget ? Math.round(tot.projected / tot.budget * 100) : null } };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 8. Monthly Recap Writer ============================== */
function apiRecap(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var acct = aiAcct1_(p.account), t = aiToday_();
    var month = /^\d{4}-\d{2}$/.test(String(p.month || '')) ? p.month : aiMonthStart_(t, 1).slice(0, 7);
    var start = month + '-01', end = aiMonthEnd_(start); if (end >= t) end = aiAdd_(t, -1);
    var pm = aiMonthStart_(start, 1), pmEnd = aiMonthEnd_(pm), ly = aiYearAgo_(start), lyEnd = aiMonthEnd_(ly);
    function tot(f, e){ var r = aiRows_([acct], "SELECT metrics.impressions, metrics.clicks, metrics.conversions, metrics.cost_micros FROM customer WHERE segments.date BETWEEN '" + f + "' AND '" + e + "'"), o = { impressions: 0, clicks: 0, conversions: 0, cost: 0 }; r.forEach(function(x){ o.impressions += aiN_(x, 'metrics.impressions'); o.clicks += aiN_(x, 'metrics.clicks'); o.conversions += aiN_(x, 'metrics.conversions'); o.cost += aiN_(x, 'metrics.cost_micros'); }); o.conversions = aiR2_(o.conversions); o.cost = aiR2_(o.cost); o.ctr = o.impressions ? aiR2_(o.clicks / o.impressions * 100) : 0; return o; }
    var cur = tot(start, end), prev = tot(pm, pmEnd), yr = tot(ly, lyEnd);
    var camps = aiRows_([acct], "SELECT campaign.name, metrics.clicks, metrics.conversions FROM campaign WHERE segments.date BETWEEN '" + start + "' AND '" + end + "' AND metrics.impressions > 0 ORDER BY metrics.conversions DESC LIMIT 3");
    var terms = aiRows_([acct], "SELECT search_term_view.search_term, metrics.clicks, metrics.conversions FROM search_term_view WHERE segments.date BETWEEN '" + start + "' AND '" + end + "' ORDER BY metrics.clicks DESC LIMIT 15")
      .map(function(r){ return aiS_(r, 'search_term_view.search_term'); }).filter(function(x){ return !AI_SENSITIVE_TERM.test(x) && !aiFhCheck_(x, false).length; }).slice(0, 3);
    var months = aiRows_([acct], "SELECT segments.month, metrics.clicks, metrics.conversions FROM customer WHERE segments.date BETWEEN '" + aiMonthStart_(start, 11) + "' AND '" + end + "'");
    var best = { clicks: 0, conversions: 0 }; months.forEach(function(r){ if (aiS_(r, 'segments.month').slice(0, 7) === month) return; best.clicks = Math.max(best.clicks, aiN_(r, 'metrics.clicks')); best.conversions = Math.max(best.conversions, aiN_(r, 'metrics.conversions')); });
    var wins = [];
    function up(k, label){ if (prev[k] && cur[k] > prev[k]) wins.push(label + ' up ' + Math.round((cur[k] - prev[k]) / prev[k] * 100) + '% on ' + AI_MON[Number(pm.slice(5, 7)) - 1]); if (yr[k] && cur[k] > yr[k]) wins.push(label + ' up ' + Math.round((cur[k] - yr[k]) / yr[k] * 100) + '% on ' + AI_MON[Number(ly.slice(5, 7)) - 1] + ' ' + ly.slice(0, 4)); }
    up('clicks', 'Clicks'); up('conversions', 'Leads'); up('impressions', 'Impressions');
    if (cur.clicks > best.clicks && best.clicks) wins.push('Most clicks in 12 months');
    if (cur.conversions > best.conversions && best.conversions) wins.push('Most leads in 12 months');
    var facts = { property: acct.name, month: AI_MON[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4), impressions: cur.impressions, clicks: cur.clicks, leads: cur.conversions, ctr_pct: cur.ctr,
      top_campaign: camps[0] ? aiS_(camps[0], 'campaign.name') : '', top_campaign_leads: camps[0] ? aiR2_(aiN_(camps[0], 'metrics.conversions')) : 0, top_searches: terms, wins: wins };
    var name = aiClean_(p.recipient, 60);
    var j = aiClaudeJson_('You write short, warm monthly Google Ads recaps from Vertex\'s marketing team to the owner or manager of an apartment community. Vertex voice: warm, confident, collaborative, polished. Positive framing only: share what went well and what we are doing next, never dwell on declines. Use only the numbers in the facts. No em dashes, no bold, no exclamation points. Use "community", never "property" or "tenant". Reply with JSON only.',
      '[TASK:recap]\nFacts: ' + JSON.stringify(facts) + '\n\nWrite an email recap of 110 to 170 words. Greeting: ' + (name ? '"Hi ' + name + ',"' : '"Hello,"') + '. Then a blank line, a one sentence summary, 2 to 4 short highlights as sentences (not a list), one line on what we are focusing on next month that does not promise numbers, and a short warm close signed "The Vertex Marketing Team". JSON: {"subject":"","body":""}' + (p.notes ? '\nTeam notes to work in: ' + aiClean_(p.notes, 500) : ''), 1500);
    var body = aiNoDash_(aiClean_(j.body, 3000)).replace(/!/g, '.'), subject = aiNoDash_(aiClean_(j.subject, 140));
    /* every number in the email must come from the facts */
    var ok = {}; JSON.stringify(facts).replace(/\d[\d,]*\.?\d*/g, function(n){ var v = Number(n.replace(/,/g, '')); ok[v] = 1; ok[Math.round(v)] = 1; ok[aiR2_(v)] = 1; return n; });
    [cur.clicks, cur.impressions, cur.conversions, Math.round(cur.conversions), cur.ctr].forEach(function(v){ ok[v] = 1; });
    var unverified = []; (body + ' ' + subject).replace(/\$?\d[\d,]*\.?\d*%?/g, function(n){ var v = Number(n.replace(/[$,%]/g, '')); if (!ok[v] && !(v >= 1900 && v <= 2100) && unverified.indexOf(n) < 0) unverified.push(n); return n; });
    return { ok: true, account: acct.name, month: facts.month, subject: subject, body: body, facts: facts, unverified: unverified };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== 9. Landing Page Check ============================== */
function apiLandingCheck(p){
  if (!aiCanUse_()) return { denied: true };
  try {
    p = p || {};
    var accts = aiResolve_(p.accounts && p.accounts.length ? p.accounts : 'all'), range = aiRange_('last30');
    var rows = aiRows_(accts, "SELECT ad_group_ad.ad.final_urls, campaign.name, metrics.clicks, metrics.cost_micros FROM ad_group_ad WHERE " + aiBetween_(range) + " AND ad_group_ad.status = 'ENABLED'");
    var ents = aiRows_(accts, "SELECT ad_group_ad.ad.final_urls, campaign.name FROM ad_group_ad WHERE ad_group_ad.status = 'ENABLED' AND campaign.status = 'ENABLED'");
    var urls = {};
    function add(r, withM){
      var v = aiPick_(r, 'ad_group_ad.ad.final_urls'); if (typeof v === 'string'){ try { v = JSON.parse(v); } catch (e) { v = [v]; } }
      (v || []).forEach(function(u){ u = String(u || '').trim(); if (!u) return; var k = r._acct.id + '|' + u; var o = urls[k] = urls[k] || { account: r._acct.name, acctId: r._acct.id, url: u, clicks: 0, cost: 0, campaigns: {} }; o.campaigns[aiS_(r, 'campaign.name')] = 1; if (withM){ o.clicks += aiN_(r, 'metrics.clicks'); o.cost += aiN_(r, 'metrics.cost_micros'); } });
    }
    ents.forEach(function(r){ add(r, false); }); rows.forEach(function(r){ add(r, true); });
    var list = Object.keys(urls).map(function(k){ return urls[k]; }).sort(function(x, y){ return y.cost - x.cost; }).slice(0, Math.min(80, Number(p.max) || 60));
    /* the main domain for each account: the one most of its spend lands on */
    var dom = {}; list.forEach(function(o){ var h = ((/^https?:\/\/([^\/?#]+)/i.exec(o.url) || [])[1] || '').replace(/^www\./, '').toLowerCase(); var d = dom[o.acctId] = dom[o.acctId] || {}; d[h] = (d[h] || 0) + o.cost + 0.001; o.host = h; });
    var main = {}; Object.keys(dom).forEach(function(a){ main[a] = Object.keys(dom[a]).sort(function(x, y){ return dom[a][y] - dom[a][x]; })[0]; });
    var start = Date.now(), vis = aiVisitMany_(list.map(function(o){ return o.url; }), 90);
    /* Google's own test for the biggest spenders and for every page our visit could not confirm */
    var gUrls = list.filter(function(o){ var v = vis[o.url]; return v && (v.state === 'broken' || v.state === 'unknown'); }).map(function(o){ return o.url; }); list.slice(0, 10).forEach(function(o){ if (gUrls.indexOf(o.url) < 0) gUrls.push(o.url); });
    var gp = aiPsi_(gUrls.slice(0, 20), Math.max(20, AI_SECONDS - 60 - (Date.now() - start) / 1000));
    var out = list.map(function(o){
      var v = vis[o.url], g = gp[o.url] || null;
      if (!v) return { account: o.account, url: o.url, skipped: true, state: 'unknown', verdict: 'Not checked, time limit reached.', clicks: o.clicks, cost: aiR2_(o.cost), campaigns: Object.keys(o.campaigns), issues: [{ level: 'info', text: 'Not checked, time limit reached.' }] };
      var vd = aiPageVerdict_(v, g), issues = [];
      if (vd.state === 'broken') issues.push({ level: 'critical', text: 'Not loading: ' + vd.text + '.' });
      if (v.state === 'blocked' && vd.state !== 'broken') issues.push({ level: 'info', text: 'The website firewall turned away our automated check, so we could not read the page. People can usually still open it.' + (g && g.state === 'ok' ? ' Google\'s test opened it fine.' : '') });
      else if (vd.state === 'unknown') issues.push({ level: 'info', text: 'Could not check the page right now.' });
      if (v.state === 'ok' && /not found|404|page cannot be found/i.test(v.title || '')) issues.push({ level: 'critical', text: 'The page title says not found.' });
      if (!/^https:/i.test(o.url)) issues.push({ level: 'high', text: 'Not a secure https page.' });
      if (v.state === 'ok' && !v.viewport) issues.push({ level: 'medium', text: 'No mobile viewport tag, so it may not fit phones.' });
      if (g && g.state === 'ok' && (g.fieldCat === 'SLOW' || (g.score !== null && g.score < 40))) issues.push({ level: 'medium', text: 'Slow on phones: Google speed score ' + (g.score === null ? 'n/a' : g.score + '/100') + (g.fieldCat ? ', real visitors ' + ({ FAST: 'fast', AVERAGE: 'average', SLOW: 'slow' }[g.fieldCat] || g.fieldCat.toLowerCase()) : '') + '.' });
      if (v.state === 'ok' && v.kb > 3000) issues.push({ level: 'low', text: 'Heavy page: ' + v.kb + ' KB of HTML.' });
      if (main[o.acctId] && o.host && o.host !== main[o.acctId]) issues.push({ level: 'high', text: 'Different site from the rest of this account (' + main[o.acctId] + ').' });
      if (v.state === 'ok' && !v.title) issues.push({ level: 'low', text: 'The page has no title.' });
      return { account: o.account, url: o.url, status: v.code || 0, state: vd.state, visit: v.state, verdict: vd.text, google: g ? aiPsiText_(g) : 'Not tested', score: g && g.state === 'ok' ? g.score : null, field: g && g.fieldCat ? g.fieldCat : '', https: /^https:/i.test(o.url), mobile: !!v.viewport, title: v.title || '', clicks: o.clicks, cost: aiR2_(o.cost), campaigns: Object.keys(o.campaigns), issues: issues };
    });
    var rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
    out.sort(function(x, y){ var a = x.issues.length ? Math.min.apply(null, x.issues.map(function(i){ return rank[i.level]; })) : 9, b = y.issues.length ? Math.min.apply(null, y.issues.map(function(i){ return rank[i.level]; })) : 9; return a - b || y.cost - x.cost; });
    return { ok: true, checked: out.length, accounts: accts.map(function(a){ return a.name; }), rows: out, ok200: out.filter(function(x){ return !x.issues.some(function(i){ return i.level !== 'info'; }); }).length, blocked: out.filter(function(x){ return x.visit === 'blocked'; }).length, broken: out.filter(function(x){ return x.state === 'broken'; }).length, quota: Object.keys(gp).some(function(u){ return gp[u].quota; }) };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Quick takeaway from Claude for any tool result */
function apiToolTakeaway(tool, facts){
  if (!aiCanUse_()) return { denied: true };
  try {
    var j = aiClaudeJson_('You are the Google Ads analyst for Vertex, a property management company. Give a short, practical read of the data for a busy marketing manager. Use only the numbers given. No em dashes, no bold. Never mention demographics. Reply with JSON only.',
      '[TASK:takeaway]\nTool: ' + aiClean_(tool, 60) + '\nData: ' + JSON.stringify(facts).slice(0, 20000) + '\n\nWrite money as $1,234 (cents only under $1,000), conversions as whole numbers, percentages with one decimal. JSON: {"headline":"one sentence","points":["up to 4 short points with numbers"],"actions":[{"title":"","why":"","priority":"high"}]}', 1500);
    return { ok: true, headline: aiNoDash_(aiClean_(j.headline, 300)), points: (j.points || []).slice(0, 4).map(function(x){ return aiNoDash_(aiClean_(x, 300)); }), actions: (j.actions || []).slice(0, 3).map(function(a){ return { title: aiNoDash_(aiClean_(a.title, 120)), why: aiNoDash_(aiClean_(a.why, 300)), priority: /^(high|medium|low)$/.test(a.priority) ? a.priority : 'medium' }; }) };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== Projects (like Claude Projects) ============================== */
var AI_PROJ_TEXT_MAX = 400000, AI_PROJ_PDF_MAX = 6 * 1024 * 1024;
function aiProjIndex_(){ return aiStoreGet_('projects', {}); }
function aiProjectLoad_(id){ var ix = aiProjIndex_(), e = ix[id]; if (!e) return null; var pr = aiReadFile_(e.fileId); if (!pr) return null; pr._fileId = e.fileId; return pr; }
function aiProjectSave_(pr){
  var fid = pr._fileId; delete pr._fileId; pr.updated = Date.now();
  fid = aiWriteFile_(fid, 'project-' + pr.id + '.json', pr); pr._fileId = fid;
  var ix = aiProjIndex_();
  ix[pr.id] = { id: pr.id, fileId: fid, name: pr.name, owner: pr.owner, updated: pr.updated, share: pr.share };
  aiStorePut_('projects', ix);
}
/* role for the viewer: owner, edit, use or none */
function aiProjRole_(pr){
  var v = aiViewer_(); if (!pr || !v) return 'none';
  if (pr.owner === v) return 'owner';
  var sh = pr.share || {}, best = 'none';
  (sh.people || []).forEach(function(p){ if (p.email === v) best = p.role === 'edit' ? 'edit' : (best === 'edit' ? 'edit' : 'use'); });
  if (sh.org === 'edit') best = 'edit'; else if (sh.org === 'use' && best === 'none') best = 'use';
  return best;
}
function aiProjCan_(pr, need){ var r = aiProjRole_(pr); if (need === 'use') return r !== 'none'; if (need === 'edit') return r === 'owner' || r === 'edit'; return r === 'owner'; }
function aiProjPublic_(pr, full){
  var role = aiProjRole_(pr), cap = aiProjCapacity_(pr);
  var o = { id: pr.id, name: pr.name, description: pr.description || '', owner: pr.owner, ownerName: aiFirstName_(pr.owner), updated: pr.updated, created: pr.created, role: role, shared: !!((pr.share || {}).org || ((pr.share || {}).people || []).length), capacity: cap };
  if (full){
    o.instructions = pr.instructions || ''; o.accounts = pr.accounts || []; o.period = pr.period || '';
    o.share = role === 'owner' || role === 'edit' ? pr.share || { org: '', people: [] } : null;
    o.items = (pr.items || []).map(function(i){ return { id: i.id, kind: i.kind, name: i.name, chars: i.chars || 0, size: i.size || 0, by: i.by, at: i.at, url: i.url || '', preview: i.preview || '' }; });
  }
  return o;
}
function aiProjCapacity_(pr){
  var used = (pr.items || []).reduce(function(s, i){ return s + (i.kind === 'pdf' ? Math.round((i.size || 0) / 4) : (i.chars || 0)); }, 0) + String(pr.instructions || '').length;
  return { used: used, max: AI_PROJ_TEXT_MAX, pct: Math.min(100, Math.round(used / AI_PROJ_TEXT_MAX * 100)) };
}
/* knowledge for Claude: text items in full (up to max), PDFs as documents */
function aiProjectKnowledge_(pr, max){
  var parts = [], pdfs = [], n = 0;
  (pr.items || []).forEach(function(i){
    var f = aiReadFile_(i.fileId); if (!f) return;
    if (i.kind === 'pdf'){ pdfs.push({ name: i.name, data: f.data }); return; }
    var t = String(f.text || ''); if (max && n + t.length > max) t = t.slice(0, Math.max(0, max - n));
    if (!t) return; n += t.length;
    parts.push('<document name="' + String(i.name).replace(/"/g, "'") + '">\n' + t + '\n</document>');
  });
  return { text: parts.length ? 'Project knowledge:\n' + parts.join('\n') : '', pdfs: pdfs };
}
function apiProjects(){
  if (!aiCanUse_()) return { denied: true };
  var ix = aiProjIndex_(), out = [];
  Object.keys(ix).forEach(function(k){ var e = ix[k]; var fake = { owner: e.owner, share: e.share }; if (aiProjRole_(fake) !== 'none'){ var pr = aiProjectLoad_(k); if (pr) out.push(aiProjPublic_(pr, false)); } });
  out.sort(function(a, b){ return b.updated - a.updated; });
  return { ok: true, projects: out };
}
function apiProjectGet(id){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr || !aiProjCan_(pr, 'use')) return { error: 'That project could not be found, or it is not shared with you.' };
  var chats = aiChatIndex_().filter(function(c){ return c.project === id; }).map(function(c){ return { id: c.id, title: c.title, updated: c.updated, pinned: c.pinned || 0, memo: aiClean_(c.memo, 220) }; });
  return { ok: true, project: aiProjPublic_(pr, true), chats: chats };
}
function apiProjectSave(o){
  if (!aiCanUse_()) return { denied: true };
  try {
    o = o || {};
    var pr = o.id ? aiProjectLoad_(o.id) : null;
    if (o.id && !pr) return { error: 'That project could not be found.' };
    if (pr && !aiProjCan_(pr, 'edit')) return { error: 'You can use this project but not change it.' };
    if (!pr) pr = { id: 'p' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), owner: aiViewer_(), created: Date.now(), items: [], share: { org: '', people: [] } };
    if (o.name !== undefined){ var nm = aiClean_(o.name, 80).trim(); if (!nm) return { error: 'Give the project a name.' }; pr.name = nm; }
    if (!pr.name) return { error: 'Give the project a name.' };
    if (o.description !== undefined) pr.description = aiClean_(o.description, 400);
    if (o.instructions !== undefined) pr.instructions = aiClean_(o.instructions, 8000);
    if (o.accounts !== undefined) pr.accounts = (o.accounts || []).slice(0, 16).map(function(x){ return aiClean_(x, 120); });
    if (o.period !== undefined) pr.period = aiClean_(o.period, 20);
    aiProjectSave_(pr);
    return { ok: true, project: aiProjPublic_(pr, true) };
  } catch (e) { return { error: String(e.message || e) }; }
}
function apiProjectShare(id, share){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr) return { error: 'That project could not be found.' };
  if (!aiProjCan_(pr, 'edit')) return { error: 'Only people who can edit this project can change who has access.' };
  share = share || {};
  var allowed = aiUsers_().concat(aiAdmins_());
  var people = (share.people || []).map(function(p){ return { email: String(p.email || '').toLowerCase().trim(), role: p.role === 'edit' ? 'edit' : 'use' }; }).filter(function(p){ return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(p.email) && p.email !== pr.owner; });
  var missing = people.filter(function(p){ return allowed.indexOf(p.email) < 0; }).map(function(p){ return p.email; });
  pr.share = { org: share.org === 'edit' || share.org === 'use' ? share.org : '', people: people.slice(0, 50) };
  aiProjectSave_(pr);
  return { ok: true, project: aiProjPublic_(pr, true), missing: missing };
}
function apiProjectDelete(id){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr) return { ok: true };
  if (aiProjRole_(pr) !== 'owner') return { error: 'Only the owner can delete this project.' };
  (pr.items || []).forEach(function(i){ try { DriveApp.getFileById(i.fileId).setTrashed(true); } catch (e) {} });
  try { DriveApp.getFileById(pr._fileId).setTrashed(true); } catch (e) {}
  var ix = aiProjIndex_(); delete ix[id]; aiStorePut_('projects', ix);
  var list = aiChatIndex_(); list.forEach(function(c){ if (c.project === id) c.project = ''; }); aiSaveIndex_(list);
  return { ok: true };
}
/* adds pasted text, an uploaded file, or a Google Doc or Sheet by link */
function apiProjectAdd(id, item){
  if (!aiCanUse_()) return { denied: true };
  try {
    var pr = aiProjectLoad_(id); if (!pr) return { error: 'That project could not be found.' };
    if (!aiProjCan_(pr, 'edit')) return { error: 'You can use this project but not add to it.' };
    item = item || {};
    var rec = { id: 'k' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), by: aiViewer_(), at: Date.now() }, store;
    if (item.kind === 'pdf'){
      var data = String(item.data || '').replace(/^data:[^,]+,/, '');
      var size = Math.round(data.length * 3 / 4);
      if (!data) return { error: 'The file was empty.' };
      if (size > AI_PROJ_PDF_MAX) return { error: 'PDFs can be up to 6 MB.' };
      if ((pr.items || []).filter(function(i){ return i.kind === 'pdf'; }).length >= 5) return { error: 'A project can hold up to 5 PDFs.' };
      rec.kind = 'pdf'; rec.name = aiClean_(item.name, 120) || 'Document.pdf'; rec.size = size; store = { data: data };
    } else if (item.kind === 'link'){
      var url = String(item.url || '').trim(), text = '', name = '';
      if (/docs\.google\.com\/document\//.test(url)){ var doc = DocumentApp.openByUrl(url); name = doc.getName(); text = doc.getBody().getText(); rec.kind = 'doc'; }
      else if (/docs\.google\.com\/spreadsheets\//.test(url)){
        var ss = SpreadsheetApp.openByUrl(url); name = ss.getName(); rec.kind = 'sheet';
        text = ss.getSheets().slice(0, 5).map(function(sh){ var v = sh.getDataRange().getValues().slice(0, 400); return '## ' + sh.getName() + '\n' + v.map(function(r){ return r.map(function(c){ return String(c).replace(/[\r\n]+/g, ' '); }).join(' | '); }).join('\n'); }).join('\n\n');
      } else return { error: 'Paste a Google Docs or Google Sheets link.' };
      rec.name = aiClean_(name, 120) || 'Linked file'; rec.url = url; store = { text: String(text).slice(0, 200000) }; rec.chars = store.text.length;
    } else {
      var t = String(item.text || '');
      if (!t.trim()) return { error: 'Add some text first.' };
      rec.kind = item.kind === 'file' ? 'file' : 'text'; rec.name = aiClean_(item.name, 120) || 'Pasted text'; store = { text: t.slice(0, 200000) }; rec.chars = store.text.length;
    }
    rec.preview = store.text ? aiClean_(store.text.replace(/\s+/g, ' '), 160) : '';
    var cap = aiProjCapacity_(pr);
    if (cap.used + (rec.kind === 'pdf' ? Math.round(rec.size / 4) : rec.chars) > AI_PROJ_TEXT_MAX) return { error: 'This would go past the project’s knowledge capacity. Remove something first.' };
    rec.fileId = aiWriteFile_('', 'knowledge-' + rec.id + '.json', store);
    pr.items = (pr.items || []).concat([rec]);
    aiProjectSave_(pr);
    return { ok: true, project: aiProjPublic_(pr, true) };
  } catch (e) { return { error: String(e.message || e) }; }
}
function apiProjectRemove(id, itemId){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr) return { error: 'That project could not be found.' };
  if (!aiProjCan_(pr, 'edit')) return { error: 'You can use this project but not change it.' };
  pr.items = (pr.items || []).filter(function(i){ if (i.id === itemId){ try { DriveApp.getFileById(i.fileId).setTrashed(true); } catch (e) {} return false; } return true; });
  aiProjectSave_(pr);
  return { ok: true, project: aiProjPublic_(pr, true) };
}
function apiProjectRefresh(id, itemId){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr) return { error: 'That project could not be found.' };
  var it = (pr.items || []).filter(function(i){ return i.id === itemId; })[0]; if (!it || !it.url) return { error: 'Only linked Google files can be synced.' };
  var r = apiProjectAdd(id, { kind: 'link', url: it.url }); if (!r.ok) return r;
  return apiProjectRemove(id, itemId);
}
function apiProjectItem(id, itemId){
  if (!aiCanUse_()) return { denied: true };
  var pr = aiProjectLoad_(id); if (!pr || !aiProjCan_(pr, 'use')) return { error: 'Not found.' };
  var it = (pr.items || []).filter(function(i){ return i.id === itemId; })[0]; if (!it) return { error: 'Not found.' };
  var f = aiReadFile_(it.fileId) || {};
  return { ok: true, name: it.name, kind: it.kind, text: it.kind === 'pdf' ? '' : String(f.text || '').slice(0, 60000) };
}
function apiChatMove(chatId, projectId){
  if (!aiCanUse_()) return { denied: true };
  if (projectId){ var pr = aiProjectLoad_(projectId); if (!pr || !aiProjCan_(pr, 'use')) return { error: 'That project could not be found.' }; }
  var c = aiLoadChat_(chatId); if (!c) return { error: 'That conversation could not be found.' };
  c.project = projectId || ''; aiSaveChat_(c);
  return { ok: true };
}

/* ---------------- memory across the chats in a project ---------------- */
var AI_PROJECT_TOOLS = [
  { name: 'read_project_chat', description: 'Read another chat from this same project: each question, the steps and queries used, and the final answer with its tables as data. Use it when the person refers to earlier work in the project ("like you did for Arbor Pointe", "same as last time") or when an earlier chat would help.',
    input_schema: { type: 'object', properties: { chat: { type: 'string', description: 'The chat id or its title from the list of project chats.' } }, required: ['chat'] } }
];
/* the start of an answer, without tables, charts or follow ups */
function aiMemo_(text){
  var t = String(text || '').replace(/```[a-z]*\n[\s\S]*?```/g, ' ').replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  return t.slice(0, 600);
}
function aiProjectSiblings_(c){
  return aiChatIndex_().filter(function(x){ return x.project === c.project && x.id !== c.id; }).sort(function(a, b){ return (b.updated || 0) - (a.updated || 0); }).slice(0, 20);
}
function aiProjectChatsText_(c){
  var list = aiProjectSiblings_(c); if (!list.length) return '';
  /* older chats have no memo yet: write one from their last answer, once */
  var missing = list.filter(function(x){ return !x.memo; }).slice(0, 6);
  if (missing.length){
    var all = aiChatIndex_(), changed = false;
    missing.forEach(function(x){ var o = aiLoadChat_(x.id); if (!o) return; var ans = o.display.filter(function(d){ return d.role === 'assistant' && d.text; }).slice(-1)[0], q = o.display.filter(function(d){ return d.role === 'user'; })[0]; var memo = aiMemo_((q ? 'Asked: ' + q.text + '. ' : '') + (ans ? ans.text : '')); if (!memo) return; x.memo = memo; all.forEach(function(e){ if (e.id === x.id){ e.memo = memo; changed = true; } }); });
    if (changed) aiSaveIndex_(all);
  }
  return 'Other chats this person has had in this project (you can open any of them with read_project_chat to reuse its method, numbers or conclusions; never say you cannot see them):\n'
    + list.map(function(x){ return '- "' + x.title + '" (id ' + x.id + ', ' + Utilities.formatDate(new Date(x.updated || Date.now()), AI_TZ, 'MMM d') + ')' + (x.memo ? ': ' + aiClean_(x.memo, 300) : ''); }).join('\n');
}
function aiReadProjectChat_(c, inp){
  if (!c.project) return { error: 'This chat is not in a project.' };
  var ref = String(inp.chat || '').trim(), l = ref.toLowerCase(), list = aiProjectSiblings_(c);
  var hit = list.filter(function(x){ return x.id === ref; })[0] || list.filter(function(x){ return x.title.toLowerCase() === l; })[0] || list.filter(function(x){ return x.title.toLowerCase().indexOf(l) > -1 || l.indexOf(x.title.toLowerCase()) > -1; })[0];
  var words = l.split(/\W+/).filter(function(w){ return w.length > 3; });
  if (!hit){ hit = list.filter(function(x){ var t = (x.title + ' ' + (x.memo || '')).toLowerCase(); return words.some(function(w){ return t.indexOf(w) > -1; }); })[0]; }
  if (!hit && words.length){ hit = list.slice(0, 10).filter(function(x){ var o = aiLoadChat_(x.id); if (!o) return false; var t = o.display.map(function(d){ return d.text || ''; }).join(' ').toLowerCase(); return words.some(function(w){ return t.indexOf(w) > -1; }); })[0]; }
  if (!hit && list.length === 1) hit = list[0];
  if (!hit) return { error: 'No chat in this project matches "' + ref + '". Chats: ' + list.map(function(x){ return x.title + ' (id ' + x.id + ')'; }).join('; ') };
  var o = aiLoadChat_(hit.id); if (!o) return { error: 'That chat could not be opened.' };
  var out = ['Chat: ' + o.title], res = o.results || {};
  function table(spec){ try { var sp = JSON.parse(spec), r = res[sp.source]; if (!r) return '[table]'; var cols = sp.columns && sp.columns.length ? sp.columns : r.columns, idx = cols.map(function(k){ return r.columns.indexOf(k); }); return (sp.title ? sp.title + '\n' : '') + cols.join(' | ') + '\n' + r.rows.slice(0, 40).map(function(row){ return idx.map(function(i){ return i > -1 ? row[i] : ''; }).join(' | '); }).join('\n'); } catch (e) { return '[table]'; } }
  o.display.forEach(function(d){
    if (d.role === 'user'){ out.push('\nQuestion: ' + d.text); return; }
    var steps = (d.steps || []).filter(function(s){ return s.kind === 'tool'; }).map(function(s){ return '- ' + s.label + (s.query ? ' [' + String(s.query).slice(0, 300) + ']' : ''); });
    if (steps.length) out.push('Steps used:\n' + steps.slice(0, 30).join('\n'));
    var t = String(d.text || '').replace(/```table\n([\s\S]*?)```/g, function(m, sp){ return table(sp); }).replace(/```chart\n[\s\S]*?```/g, '[chart]').replace(/```next\n[\s\S]*?```/g, '').replace(/```fixes\n([\s\S]*?)```/g, function(m, sp){ try { return 'Recommended fixes: ' + JSON.parse(sp).items.map(function(i){ return i.title + ' (' + i.why + ')'; }).join('; '); } catch (e) { return ''; } });
    if (t.trim()) out.push('Answer:\n' + t.trim());
  });
  var text = out.join('\n').slice(0, 30000), nq = o.display.filter(function(d){ return d.role === 'user'; }).length;
  return { content: text, summary: nq + (nq === 1 ? ' question read' : ' questions read'), label: 'Reading the project chat "' + aiClean_(o.title, 70) + '"' };
}

/* ============================== number formatting for Claude ============================== */
function aiFmt_(v, kind){
  if (v === null || v === undefined || v === '' || (typeof v === 'number' && !isFinite(v))) return 'n/a';
  var n = Number(v);
  if (kind === 'money'){ var a = Math.abs(n); return (n < 0 ? '-$' : '$') + a.toLocaleString('en-US', { minimumFractionDigits: a >= 1000 ? 0 : 2, maximumFractionDigits: a >= 1000 ? 0 : 2 }); }
  if (kind === 'int') return Math.round(n).toLocaleString('en-US');
  if (kind === 'num') return Math.abs(n) >= 10 ? Math.round(n).toLocaleString('en-US') : (Math.round(n * 10) / 10).toString();
  if (kind === 'pct') return (Math.round(n * 10) / 10).toFixed(1) + '%';
  if (kind === 'share') return (Math.round(n * 1000) / 10).toFixed(1) + '%';
  if (kind === 'change') return (n > 0 ? '+' : (n < 0 ? '-' : '')) + Math.abs(Math.round(n * 10) / 10).toFixed(1) + '%';
  return String(v);
}
/* numbers in Claude's text that are not in the facts */
function aiNumCheck_(text, facts){
  var ok = [];
  JSON.stringify(facts).replace(/-?\d[\d,]*\.?\d*/g, function(m){ var x = Number(m.replace(/,/g, '')); if (isFinite(x)) ok.push(Math.abs(x)); return m; });
  var bad = [];
  String(text || '').replace(/\$?-?\d[\d,]*(\.\d+)?%?/g, function(m){
    var x = Math.abs(Number(m.replace(/[$,%]/g, '')));
    if (!isFinite(x) || (x >= 1900 && x <= 2100 && !/[$%.]/.test(m)) || (x <= 12 && /^\d+$/.test(m))) return m;
    var hit = ok.some(function(o){ return Math.abs(o - x) < 0.051 || Math.abs(Math.round(o) - x) < 0.001 || (o > 0 && Math.abs(o - x) / o < 0.002); });
    if (!hit && bad.indexOf(m) < 0) bad.push(m);
    return m;
  });
  return bad.slice(0, 8);
}

/* ============================== attachments ============================== */
var AI_IMG_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
/* turns uploaded files into message blocks; images and PDFs are kept in Drive */
function aiAtts_(files){
  var out = { blocks: [], display: [] };
  (files || []).slice(0, 5).forEach(function(f){
    f = f || {};
    var name = aiClean_(f.name, 120) || 'file';
    if (f.kind === 'image' || f.kind === 'pdf'){
      var data = String(f.data || '').replace(/^data:[^,]+,/, ''), size = Math.round(data.length * 3 / 4);
      var mime = f.kind === 'pdf' ? 'application/pdf' : (AI_IMG_TYPES.indexOf(f.mime) > -1 ? f.mime : '');
      if (!data || !mime) throw new Error(name + ' is not a supported image or PDF.');
      if (size > (f.kind === 'pdf' ? 10 : 5) * 1024 * 1024) throw new Error(name + ' is too large. Images can be up to 5 MB and PDFs up to 10 MB.');
      var fid = aiWriteFile_('', 'attachment-' + Utilities.getUuid().slice(0, 8) + '.json', { mime: mime, data: data });
      out.blocks.push({ type: 'sail_att', kind: f.kind, fileId: fid, mime: mime, name: name });
      out.display.push({ kind: f.kind, name: name, size: size, thumb: f.kind === 'image' && /^data:image\/(jpeg|png|webp);base64,/.test(String(f.thumb || '')) && String(f.thumb).length < 60000 ? f.thumb : '' });
    } else {
      var t = String(f.text || ''); if (!t.trim()) return;
      var cut = t.length > 120000;
      out.blocks.push({ type: 'text', text: '<attachment name="' + name.replace(/"/g, "'") + '">\n' + t.slice(0, 120000) + (cut ? '\n[cut off here, the file is longer]' : '') + '\n</attachment>', sail: 1 });
      out.display.push({ kind: 'file', name: name, size: t.length });
    }
  });
  return out;
}
/* images and PDFs go to Claude for the three most recent turns that had them */
function aiPrepMessages_(messages){
  var withAtt = [];
  messages.forEach(function(m, i){ if (m.role === 'user' && Array.isArray(m.content) && m.content.some(function(b){ return b.type === 'sail_att'; })) withAtt.push(i); });
  if (!withAtt.length) return messages;
  var keep = withAtt.slice(-3);
  return messages.map(function(m, i){
    if (withAtt.indexOf(i) < 0) return m;
    var content = [];
    m.content.forEach(function(b){
      if (b.type !== 'sail_att'){ content.push(b.sail ? { type: 'text', text: b.text } : b); return; }
      if (keep.indexOf(i) < 0){ content.push({ type: 'text', text: '[Earlier attachment: ' + b.name + '. It is not shown again.]' }); return; }
      var f = aiReadFile_(b.fileId);
      if (!f || !f.data){ content.push({ type: 'text', text: '[Attachment ' + b.name + ' could not be read.]' }); return; }
      content.push(b.kind === 'pdf' ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data }, title: b.name } : { type: 'image', source: { type: 'base64', media_type: b.mime, data: f.data } });
    });
    var lead = content.filter(function(b){ return b.type === 'tool_result'; }), rest = content.filter(function(b){ return b.type !== 'tool_result'; });
    return { role: m.role, content: lead.concat(rest) };
  });
}
/* a plain copy of history without our markers, for anything other than Claude */
function aiStripMarks_(messages){ return messages.map(function(m){ return !Array.isArray(m.content) ? m : { role: m.role, content: m.content.map(function(b){ return b.type === 'sail_att' ? { type: 'text', text: '[Attachment: ' + b.name + ']' } : (b.sail ? { type: 'text', text: b.text } : b); }) }; }); }

/* ============================== turns, edits and deep analysis ============================== */
function aiRounds_(c){ return c.deep ? 24 : AI_MAX_ROUNDS; }
function aiAddTurn_(c, text, ctx, att){
  ctx = ctx || {};
  var full = text + aiCtxLine_(ctx), last = c.messages[c.messages.length - 1];
  if (last && last.role === 'assistant'){
    var pend = (last.content || []).filter(function(b){ return b.type === 'tool_use'; });
    if (pend.length){ c.messages.push({ role: 'user', content: pend.map(function(b){ return { type: 'tool_result', tool_use_id: b.id, content: 'Stopped by the person before this ran.', is_error: true }; }) }); last = c.messages[c.messages.length - 1]; }
  }
  var blocks = att.blocks.concat([{ type: 'text', text: full }]), mi;
  if (last && last.role === 'user'){ if (typeof last.content === 'string') last.content = [{ type: 'text', text: last.content }]; mi = c.messages.length - 1; last.content = last.content.concat(blocks); }
  else { c.messages.push({ role: 'user', content: blocks }); mi = c.messages.length - 1; }
  c.deep = !!ctx.deep;
  c.display.push({ role: 'user', text: text, ctx: ctx, at: Date.now(), mi: mi, files: att.display, att: att.blocks });
  c.display.push({ role: 'assistant', steps: [], text: '', status: 'running', at: Date.now(), deep: c.deep });
  c.rounds = 0; c.running = true; c.finish = 0; c.partial = ''; c.lastStop = '';
}
/** Changes an earlier question and asks again from there */
function apiChatEdit(id, index, text, ctx){
  if (!aiCanUse_()) return { denied: true };
  try {
    var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
    index = Number(index); var d = c.display[index];
    if (!d || d.role !== 'user') return { error: 'That message cannot be edited.' };
    if (c.running) return { error: 'Wait for the current answer to finish first.' };
    text = aiClean_(String(text || '').replace(/\r/g, ''), 6000); if (!text) return { error: 'Type a question first.' };
    var mi = typeof d.mi === 'number' ? d.mi : -1;
    if (mi < 0){ var n = 0; for (var k = 0; k < c.messages.length; k++){ var m = c.messages[k]; if (m.role === 'user' && (Array.isArray(m.content) ? m.content : []).some(function(b){ return b.type === 'text' && b.text.indexOf(d.text) === 0; })){ mi = k; } } if (mi < 0) mi = c.messages.length; void n; }
    var att = { blocks: d.att || [], display: d.files || [] };
    c.messages = c.messages.slice(0, mi);
    c.display = c.display.slice(0, index);
    if (index === 0) c.title = text.replace(/\s+/g, ' ').slice(0, 70);
    aiAddTurn_(c, text, ctx || d.ctx, att);
    aiSaveChat_(c);
    return { ok: true, id: c.id, title: c.title };
  } catch (e) { return { error: String(e.message || e) }; }
}
function apiChatRename(id, title){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(id); if (!c) return { error: 'That conversation could not be found.' };
  title = aiClean_(String(title || '').replace(/\s+/g, ' '), 80).trim(); if (!title) return { error: 'Give it a name.' };
  c.title = title; aiSaveChat_(c, true);
  return { ok: true, title: title };
}
function apiChatPin(id, on){
  if (!aiCanUse_()) return { denied: true };
  var list = aiChatIndex_(), hit = false;
  list.forEach(function(x){ if (x.id === id){ x.pinned = on ? Date.now() : 0; hit = true; } });
  if (!hit) return { error: 'That conversation could not be found.' };
  aiSaveIndex_(list); return { ok: true };
}

/* ============================== preferences ============================== */
function aiPrefsKey_(){ return 'AI_PREF_' + aiHash_(aiViewer_()); }
function aiPrefs_(){ var p = aiJson_(aiPrefsKey_(), {}); return { instructions: p.instructions || '', length: p.length || 'balanced', period: p.period || 'last30', compare: p.compare || '' }; }
function apiPrefs(){ if (!aiCanUse_()) return { denied: true }; return { ok: true, prefs: aiPrefs_() }; }
function apiPrefsSave(o){
  if (!aiCanUse_()) return { denied: true };
  o = o || {};
  var p = { instructions: aiClean_(o.instructions, 2000), length: ['short', 'balanced', 'detailed'].indexOf(o.length) > -1 ? o.length : 'balanced', period: AI_PERIODS[o.period] ? o.period : 'last30', compare: o.compare === 'previous' || o.compare === 'year' ? o.compare : '' };
  aiPut_(aiPrefsKey_(), p);
  return { ok: true, prefs: p };
}
/* the part of the system prompt that is about this person and this turn */
function aiSystemExtra_(c){
  var p = aiPrefs_(), bits = [];
  if (p.instructions) bits.push('About this person and how they like answers (follow it unless it conflicts with the rules above):\n' + p.instructions);
  if (p.length === 'short') bits.push('This person prefers short answers: lead with the answer, at most one small table, keep the rest brief.');
  if (p.length === 'detailed') bits.push('This person prefers detailed answers with more breakdowns and context.');
  var sib = c && c.project ? aiProjectChatsText_(c) : ''; if (sib) bits.push(sib);
  if (c && c.deep) bits.push('Deep analysis mode is on. Be thorough: look at the trend over time, campaigns, search terms, ads, conversion goals, budget and impression share before answering, and compare with the previous period. Then write a structured report with these ## sections: Summary, What we found, What to do, and Data notes. Use tables and charts generously.');
  return bits.join('\n\n');
}
function aiDeepModel_(){ return aiJson_('AI_AI', {}).deepModel || 'claude-opus-5-5'; }

/* ============================== feedback ============================== */
function apiFeedback(chatId, index, rating, note){
  if (!aiCanUse_()) return { denied: true };
  var c = aiLoadChat_(chatId); if (!c) return { error: 'That conversation could not be found.' };
  var d = c.display[Number(index)]; if (!d || d.role !== 'assistant') return { error: 'Not found.' };
  rating = rating === 'up' ? 'up' : (rating === 'down' ? 'down' : '');
  d.rating = rating; aiSaveChat_(c, true);
  if (rating){
    var q = c.display[Number(index) - 1];
    var list = aiStoreGet_('feedback', []);
    list.unshift({ at: Date.now(), user: aiViewer_(), chat: c.id, title: c.title, rating: rating, note: aiClean_(note, 600), question: q ? aiClean_(q.text, 300) : '', answer: aiClean_(String(d.text || '').replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' '), 300) });
    aiStorePut_('feedback', list.slice(0, 500));
  }
  return { ok: true, rating: rating };
}
function aiFeedbackSummary_(){
  var list = aiStoreGet_('feedback', []);
  return { up: list.filter(function(x){ return x.rating === 'up'; }).length, down: list.filter(function(x){ return x.rating === 'down'; }).length, recent: list.slice(0, 25) };
}

/* ============================== daily brief ============================== */
function apiBrief(force){
  if (!aiCanUse_()) return { denied: true };
  try {
    var cache = CacheService.getScriptCache(), hit = !force && cache.get('AI_BRIEF');
    if (hit) return JSON.parse(hit);
    var y = aiAdd_(aiToday_(), -1), f = aiAdd_(y, -7), accts = aiAccounts_(false);
    var day = {}, by = {};
    aiPull_(accts, "SELECT segments.date, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM customer WHERE segments.date BETWEEN '" + f + "' AND '" + y + "'").forEach(function(p){
      if (p.error) return;
      var a = by[p.account.name] = { y: { cost: 0, conv: 0, clicks: 0 }, w: { cost: 0, conv: 0, clicks: 0 } };
      p.rows.forEach(function(r){
        var dt = aiS_(r, 'segments.date'), o = day[dt] = day[dt] || { cost: 0, conv: 0, clicks: 0 }, k = dt === y ? 'y' : 'w';
        var c = aiN_(r, 'metrics.cost_micros'), v = aiN_(r, 'metrics.conversions'), cl = aiN_(r, 'metrics.clicks');
        o.cost += c; o.conv += v; o.clicks += cl; a[k].cost += c; a[k].conv += v; a[k].clicks += cl;
      });
    });
    var yt = day[y] || { cost: 0, conv: 0, clicks: 0 }, w = { cost: 0, conv: 0, clicks: 0 }, nd = 0;
    Object.keys(day).forEach(function(d){ if (d !== y){ nd++; w.cost += day[d].cost; w.conv += day[d].conv; w.clicks += day[d].clicks; } });
    nd = Math.max(1, nd);
    function card(key, label, kind, v, avg, good){ return { key: key, label: label, kind: kind, value: aiR2_(v), avg: aiR2_(avg), change: avg ? aiR2_((v - avg) / Math.abs(avg) * 100) : null, good: good }; }
    var cards = [card('cost', 'Spend', 'money', yt.cost, w.cost / nd, 0), card('conversions', 'Leads', 'num', yt.conv, w.conv / nd, 1),
      card('cpa', 'Cost per lead', 'money', yt.conv ? yt.cost / yt.conv : null, w.conv ? w.cost / w.conv : null, -1), card('clicks', 'Clicks', 'int', yt.clicks, w.clicks / nd, 1)];
    var movers = [];
    function leads(n){ var r = Math.round(n); return r + (r === 1 ? ' lead' : ' leads'); }
    Object.keys(by).forEach(function(n){ var a = by[n], avg = a.w.conv / nd;
      if (!a.y.conv && !a.w.conv && a.y.cost + a.w.cost > 0) movers.push({ account: n, dir: 'down', text: 'No leads in the last 8 days, with ' + aiFmt_(a.y.cost + a.w.cost, 'money') + ' spent', gap: 999 });
      else if (avg >= 1 && a.y.conv < avg * 0.5) movers.push({ account: n, dir: 'down', text: leads(a.y.conv) + ' yesterday, usually about ' + Math.round(avg), gap: avg - a.y.conv });
      else if (avg >= 1 && a.y.conv > avg * 1.6) movers.push({ account: n, dir: 'up', text: leads(a.y.conv) + ' yesterday, usually about ' + Math.round(avg), gap: a.y.conv - avg }); });
    movers.sort(function(p, q){ return (p.dir === 'down' ? 0 : 1) - (q.dir === 'down' ? 0 : 1) || q.gap - p.gap; });
    var au = aiAuditLatest_(), dis = aiStoreGet_('dismissed', {}), now = Date.now(), crit = 0, high = 0, binB = aiBinKeys_('audit');
    if (au) au.findings.forEach(function(x){ if ((dis[x.key] && dis[x.key].until > now) || binB[x.key]) return; if (x.severity === 'critical') crit++; if (x.severity === 'high') high++; });
    var out = { ok: true, date: y, dateText: aiDateText_(y, true), cards: cards, movers: movers.slice(0, 3), audit: au ? { critical: crit, high: high, atText: au.atText } : null };
    try { cache.put('AI_BRIEF', JSON.stringify(out), 1800); } catch (e) {}
    return out;
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== exports ============================== */
function aiCellFmt_(res, key, row){
  var i = res.columns.indexOf(key), kind = res.kinds && res.kinds[i] ? res.kinds[i] : aiKind_(key), v;
  if (i > -1) v = row[i];
  else {
    var calc = { ctr: ['clicks', 'impressions', 100, 'pct'], avg_cpc: ['cost', 'clicks', 1, 'money'], cpa: ['cost', 'conversions', 1, 'money'], conv_rate: ['conversions', 'clicks', 100, 'pct'], cost_per_value: ['cost', 'conv_value', 1, 'money'] }[key];
    if (!calc) return '';
    var a = res.columns.indexOf(calc[0]), b = res.columns.indexOf(calc[1]); if (a < 0 || b < 0) return '';
    v = Number(row[b]) ? Number(row[a]) / Number(row[b]) * calc[2] : null; kind = calc[3];
  }
  if (kind === 'text') return v === null || v === undefined ? '' : aiPretty_(v);
  return aiFmt_(v, kind);
}
function aiKind_(key){
  if (/_change$/.test(key)) return 'change';
  if (/^(cost|avg_cpc|average_cpc|cpa|cost_per_conversion|conv_value|conversions_value|daily_budget|at_stake|cost_per_value|budget)$/.test(key)) return 'money';
  if (/(_share$|^ctr$|^optimization_score$)/.test(key)) return key === 'ctr' ? 'share' : 'share';
  if (key === 'conv_rate') return 'pct';
  if (/^(impressions|clicks|quality_score)$/.test(key)) return 'int';
  if (/^(conversions|all_conversions)$/.test(key)) return 'num';
  return 'text';
}
function aiPretty_(v){ var s = String(v); if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return aiDateText_(s, true); if (/^[A-Z][A-Z0-9_]+$/.test(s) && s.length > 2) return s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' '); return s; }
function aiLabel_(key, res){ var i = res.columns.indexOf(key); if (res.labels && i > -1 && res.labels[i]) return res.labels[i]; var M = AI_METRICS[key] || AI_DIMS[key]; if (M) return M.label; return key.replace(/_/g, ' ').replace(/^./, function(c){ return c.toUpperCase(); }); }
/** One answer as a Google Doc, with its tables */
function apiExportDoc(chatId, index){
  if (!aiCanUse_()) return { denied: true };
  try {
    var c = aiLoadChat_(chatId); if (!c) return { error: 'That conversation could not be found.' };
    var d = c.display[Number(index)], q = c.display[Number(index) - 1]; if (!d || !d.text) return { error: 'That answer is empty.' };
    var doc = DocumentApp.create('Vertex Ads Intelligence: ' + c.title), body = doc.getBody(), H = DocumentApp.ParagraphHeading, A = DocumentApp.Attribute;
    var base = {}; base[A.FONT_FAMILY] = 'Calibri'; base[A.FONT_SIZE] = 11; base[A.BOLD] = false;
    var serif = {}; serif[A.FONT_FAMILY] = 'EB Garamond'; serif[A.BOLD] = false;
    function para(t, h){ var p = body.appendParagraph(t); p.setAttributes(base); if (h){ p.setHeading(h); p.setAttributes(serif); } return p; }
    function clean(t){ return String(t || '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1$2').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)'); }
    para(c.title, H.TITLE);
    para('Vertex Ads Intelligence · ' + Utilities.formatDate(new Date(), AI_TZ, 'MMMM d, yyyy') + (q ? '\nQuestion: ' + q.text : ''));
    function table(rows){ if (!rows.length) return; var t = body.appendTable(rows); t.setAttributes(base); try { t.setBorderColor('#A8AAAB'); } catch (e) {} }
    String(d.text).split('```').forEach(function(part, i){
      if (i % 2){
        var nl = part.indexOf('\n'), lang = (nl > -1 ? part.slice(0, nl) : part).trim().toLowerCase(), spec = null;
        try { spec = JSON.parse(nl > -1 ? part.slice(nl + 1) : ''); } catch (e) {}
        if (!spec || lang === 'next') return;
        if (lang === 'fixes'){ para('Recommended fixes', H.HEADING2); (spec.items || []).forEach(function(f){ var li = body.appendListItem((f.priority ? f.priority.charAt(0).toUpperCase() + f.priority.slice(1) + ': ' : '') + f.title + (f.why ? '. ' + f.why : '') + (f.account ? ' (' + f.account + ')' : '')); li.setAttributes(base); li.setGlyphType(DocumentApp.GlyphType.NUMBER); }); return; }
        var res = c.results[spec.source]; if (!res) return;
        if (lang === 'table'){
          var keys = (spec.columns && spec.columns.length ? spec.columns : res.columns).slice(0, 9), rows = res.rows.slice();
          var sk = String(spec.sort || '').replace(/^-/, ''), si = res.columns.indexOf(sk), dir = /^-/.test(String(spec.sort || '')) ? -1 : 1;
          if (si > -1) rows.sort(function(x, y){ return typeof x[si] === 'number' ? (x[si] - y[si]) * dir : String(x[si]).localeCompare(String(y[si])) * dir; });
          rows = rows.slice(0, Math.min(50, Number(spec.limit) || 10));
          if (spec.title) para(spec.title, H.HEADING3);
          table([keys.map(function(k){ return aiLabel_(k, res); })].concat(rows.map(function(r){ return keys.map(function(k){ return aiCellFmt_(res, k, r); }); })));
        } else if (lang === 'chart'){
          var ys = (spec.y || []).slice(0, 3), rs = res.rows.slice(0, 31);
          para((spec.title || 'Chart') + ' (data)', H.HEADING3);
          table([[aiLabel_(spec.x, res)].concat(ys.map(function(k){ return aiLabel_(k, res); }))].concat(rs.map(function(r){ return [aiCellFmt_(res, spec.x, r)].concat(ys.map(function(k){ return aiCellFmt_(res, k, r); })); })));
        }
        return;
      }
      var buf = [], pipe = null;
      function flush(){ if (buf.length){ para(clean(buf.join(' '))); buf = []; } }
      function endPipe(){ if (pipe){ table(pipe); pipe = null; } }
      part.replace(/\r/g, '').split('\n').forEach(function(l){
        var m;
        if (/^\s*\|/.test(l)){ flush(); if (/^\s*\|?\s*:?-{2,}/.test(l)) return; pipe = (pipe || []).concat([l.trim().replace(/^\||\|$/g, '').split('|').map(function(x){ return clean(x.trim()); })]); return; }
        endPipe();
        if (!l.trim()){ flush(); return; }
        if ((m = /^(#{1,4})\s+(.*)$/.exec(l))){ flush(); para(clean(m[2]), m[1].length <= 2 ? H.HEADING2 : H.HEADING3); return; }
        if ((m = /^\s*([-*]|\d+[.)])\s+(.*)$/.exec(l))){ flush(); var li = body.appendListItem(clean(m[2])); li.setAttributes(base); if (/\d/.test(m[1])) li.setGlyphType(DocumentApp.GlyphType.NUMBER); return; }
        buf.push(l.trim());
      });
      endPipe();
      flush();
    });
    doc.saveAndClose();
    var file = DriveApp.getFileById(doc.getId());
    try { file.moveTo(aiFolder_()); } catch (e) {}
    var v = aiViewer_(); if (v && v !== aiOwner_()){ try { file.addEditor(v); } catch (e) {} }
    return { ok: true, url: doc.getUrl() };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** A table from an answer as a Google Sheet */
function apiResultSheet(chatId, qid){
  if (!aiCanUse_()) return { denied: true };
  try {
    var c = aiLoadChat_(chatId); if (!c) return { error: 'That conversation could not be found.' };
    var res = c.results[qid]; if (!res) return { error: 'That table is no longer available.' };
    var ss = SpreadsheetApp.create('Vertex Google Ads: ' + aiClean_(res.label || c.title, 80));
    var data = [res.columns.map(function(k){ return aiLabel_(k, res); })].concat(res.rows.map(function(r){ return res.columns.map(function(k, i){ var v = r[i]; return v === null || v === undefined ? '' : v; }); }));
    var sh = ss.getSheets()[0]; sh.getRange(1, 1, data.length, data[0].length).setValues(data); try { sh.setFrozenRows(1); } catch (e) {}
    var file = DriveApp.getFileById(ss.getId()); try { file.moveTo(aiFolder_()); } catch (e) {}
    var v = aiViewer_(); if (v && v !== aiOwner_()){ try { file.addEditor(v); } catch (e) {} }
    return { ok: true, url: ss.getUrl(), rows: res.rows.length };
  } catch (e) { return { error: String(e.message || e) }; }
}

/* ============================== sign in ============================== */
/* Every request from the page goes through apiCall with a session token. A session is made only after
   the person's name, their work email, the team code and a 6 digit code sent to that email. */
var AI_REQ = null;
var AI_SESSION_DAYS = 30, AI_OTP_MIN = 10, AI_OTP_TRIES = 5, AI_TEAM_TRIES = 5, AI_LOCK_MIN = 15;
var AI_DEFAULT_DOMAINS = ['vertex.example', 'sailmpls.com'];
function aiNorm2_(e){ return String(e || '').trim().toLowerCase(); }
function aiEmailOk_(e){ return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e); }
function aiDomains_(){ var v = aiGet_('AI_DOMAINS', null); if (v === null) return AI_DEFAULT_DOMAINS.slice(); try { return JSON.parse(v) || []; } catch (e) { return []; } }
function aiAllowed_(email){
  email = aiNorm2_(email); if (!email) return false;
  if (aiJson_('AI_REMOVED', []).indexOf(email) > -1) return false;
  if (aiAdmins_().indexOf(email) > -1 || aiUsers_().indexOf(email) > -1) return true;
  var d = email.split('@')[1] || ''; return aiDomains_().indexOf(d) > -1;
}
function aiIsOwner_(){ var v = aiViewer_(); return !!v && v === aiOwner_(); }
function aiAuthDb_(){ return aiStoreGet_('auth', {}); }
function aiAuthPut_(db){ aiStorePut_('auth', db); }
function aiHashFull_(s){ return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s))); }
/* the team code: one code the owner sets on the Admin page and shares with the team */
function aiTeam_(){ return aiJson_('AI_TEAM', { code: '', at: 0 }); }
function aiTeamNorm_(c){ return String(c || '').replace(/\s+/g, '').toLowerCase(); }
function aiTeamRule_(c){ c = String(c || '').replace(/\s+/g, ''); if (c.length < 6) return 'Use at least 6 characters for the team code.'; if (c.length > 40) return 'Keep the team code under 40 characters.'; return ''; }
function aiMaskEmail_(e){ var p = e.split('@'); return p[0].charAt(0) + '\u2022\u2022\u2022' + (p[0].length > 1 ? p[0].slice(-1) : '') + '@' + p[1]; }
function aiNames_(){ return aiJson_('AI_NAMES', {}); }
function aiSetName_(email, name){ var m = aiNames_(); if (name && m[email] !== name){ m[email] = name; aiPut_('AI_NAMES', m); } }
function aiAuthLog_(email, event, extra){ try { var l = aiStoreGet_('authlog', []); l.unshift({ at: Date.now(), email: email, event: event, note: aiClean_(extra, 120) }); aiStorePut_('authlog', l.slice(0, 300)); } catch (e) {} }
function aiCount_(key, ttl){ var c = CacheService.getScriptCache(), n = Number(c.get(key) || 0) + 1; c.put(key, String(n), ttl); return n; }

/* ---------------- sessions ---------------- */
function aiSessionNew_(email, name, ua){
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''), key = 'AI_S_' + aiHashFull_(token).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
  var s = { email: email, name: aiClean_(name, 60), created: Date.now(), exp: Date.now() + AI_SESSION_DAYS * 86400000, seen: Date.now(), ua: aiClean_(ua, 80) };
  aiPut_(key, s);
  return token;
}
function aiSession_(token){
  token = String(token || ''); if (token.length < 40) return null;
  var key = 'AI_S_' + aiHashFull_(token).replace(/[^A-Za-z0-9]/g, '').slice(0, 32), cache = CacheService.getScriptCache(), hit = cache.get(key), s = null;
  if (hit) { try { s = JSON.parse(hit); } catch (e) {} }
  if (!s){ s = aiJson_(key, null); if (s) cache.put(key, JSON.stringify(s), 600); }
  if (!s || s.exp < Date.now()){ if (s){ aiP_().deleteProperty(key); cache.remove(key); } return null; }
  if (Date.now() - (s.seen || 0) > 3600000){ s.seen = Date.now(); aiPut_(key, s); cache.put(key, JSON.stringify(s), 600); }
  s._key = key; return s;
}
function aiSessions_(){ var all = aiP_().getProperties(), out = []; Object.keys(all).forEach(function(k){ if (k.indexOf('AI_S_') === 0){ try { var s = JSON.parse(all[k]); s._key = k; out.push(s); } catch (e) {} } }); return out; }
function aiSignOut_(email){
  var cache = CacheService.getScriptCache(), n = 0;
  aiSessions_().forEach(function(s){ if (email === '*' || s.email === email){ aiP_().deleteProperty(s._key); cache.remove(s._key); n++; } });
  return n;
}

/* ---------------- the gate ---------------- */
/** Every call from the page comes through here with the session token. */
function apiCall(token, fn, args){
  var s = aiSession_(token);
  if (!s) return { auth: false };
  if (!aiAllowed_(s.email)){ aiSignOut_(s.email); return { auth: false, error: 'This email does not have access. Ask an admin to add you.' }; }
  fn = String(fn || '');
  if (!/^api[A-Z][A-Za-z0-9]*$/.test(fn) || /^api(Call|Auth)/.test(fn)) return { error: 'Unknown request.' };
  var g = (typeof globalThis !== 'undefined' ? globalThis : this), f = g[fn];
  if (typeof f !== 'function') return { error: 'Unknown request.' };
  AI_REQ = { email: s.email, name: s.name || aiNames_()[s.email] || '' };
  try { return f.apply(null, Array.isArray(args) ? args : []); } finally { AI_REQ = null; }
}
/** What the page needs once someone is signed in */
function apiBoot(){
  if (!aiCanUse_()) return { denied: true };
  var me = aiViewer_(), name = (AI_REQ && AI_REQ.name) || aiNames_()[me] || aiFirstName_(me), creds = aiCreds_(), ai = aiAiCfg_();
  var b = { ok: true, me: me, name: name, first: String(name).split(/\s+/)[0], admin: aiIsAdmin_(), owner: aiIsOwner_(), bin: aiIsOwner_() ? aiBinCount_() : 0, ready: { ads: aiReady_(creds), ai: !!ai.key }, today: aiToday_(), periods: aiPeriodList_(), prefs: aiPrefs_() };
  if (b.ready.ads){ try { b.accounts = aiAccounts_(false); } catch (x) { b.accounts = []; b.accountsError = String(x.message || x); } } else b.accounts = [];
  return b;
}

/* ---------------- signing in ---------------- */
function aiSendCode_(email, purpose, extra){
  if (aiCount_('AI_OTPN_' + aiHash_(email), 3600) > 6) throw new Error('Too many codes were sent. Please wait an hour and try again.');
  var code = String(Math.floor(100000 + Math.random() * 900000)), rec = { h: aiHash_('otp' + code + email), purpose: purpose, tries: 0, at: Date.now() };
  Object.keys(extra || {}).forEach(function(k){ rec[k] = extra[k]; });
  CacheService.getScriptCache().put('AI_OTP_' + aiHash_(email), JSON.stringify(rec), AI_OTP_MIN * 60);
  var html = '<div style="font-family:Calibri,Arial,sans-serif;color:#141414;max-width:460px;margin:0 auto;padding:28px 24px;border:1px solid #E4E4E2;border-radius:12px">'
    + '<div style="font-family:Garamond,Georgia,serif;letter-spacing:.42em;font-size:16px">VERTEX</div><div style="font-size:11px;letter-spacing:.14em;color:#636566;margin-top:4px">ADS INTELLIGENCE</div>'
    + '<div style="width:44px;height:1px;background:#CDA176;margin:20px 0"></div><p style="margin:0 0 10px">Hello' + (extra && extra.name ? ' ' + aiEsc_(String(extra.name).split(' ')[0]) : '') + ',</p>'
    + '<p style="margin:0 0 18px">Here is your code to sign in.</p>'
    + '<div style="font-family:Garamond,Georgia,serif;font-size:40px;letter-spacing:.18em;padding:14px 18px;background:#F4F4F3;border-radius:10px;text-align:center">' + code + '</div>'
    + '<p style="margin:18px 0 0;color:#636566;font-size:13px">It works for ' + AI_OTP_MIN + ' minutes. If you did not ask for it, you can ignore this email.</p></div>';
  MailApp.sendEmail({ to: email, subject: 'Your Vertex Ads Intelligence code: ' + code, htmlBody: html, body: 'Your Vertex Ads Intelligence code is ' + code + '. It works for ' + AI_OTP_MIN + ' minutes.', name: 'Vertex Ads Intelligence' });
  aiAuthLog_(email, 'Code sent');
}
function aiMailError_(e){
  var m = String((e && e.message) || e || '');
  try { console.error('Sign in email failed: ' + m); } catch (x) {}
  if (/permission|authori[sz]/i.test(m)) return 'The app could not send the email yet. Admin: in Apps Script, open Deploy, Manage deployments, click the pencil, choose New version and Deploy, then try again. Google said: ' + m;
  return 'The code email could not be sent. Google said: ' + m;
}
/** Step 1: name, work email and the team code. Then a code goes to the email. */
function apiAuthStart(o){
  try {
    o = o || {};
    var email = aiNorm2_(o.email), name = aiClean_(String(o.name || '').replace(/\s+/g, ' ').trim(), 60);
    if (name.length < 2) return { error: 'Type your name.' };
    if (!aiEmailOk_(email)) return { error: 'Type your full work email.' };
    var db = aiAuthDb_(), u = db[email] || {}, team = aiTeam_(), owner = email === aiOwner_();
    if (u.lockedUntil && u.lockedUntil > Date.now()) return { error: 'Too many wrong team codes. Try again in ' + Math.ceil((u.lockedUntil - Date.now()) / 60000) + ' minutes, or Ask an admin to unlock you.' };
    if (!team.code){
      if (!owner) return { error: 'Sign in is not open yet. Ask an admin for the team code.' };
    } else if (aiTeamNorm_(o.team) !== aiTeamNorm_(team.code)){
      u.fails = (u.fails || 0) + 1;
      var left = AI_TEAM_TRIES - u.fails;
      if (left <= 0){ u.lockedUntil = Date.now() + AI_LOCK_MIN * 60000; u.fails = 0; aiAuthLog_(email, 'Locked after wrong team codes'); }
      else aiAuthLog_(email, 'Wrong team code');
      db[email] = u; aiAuthPut_(db);
      return { error: left <= 0 ? 'Too many wrong team codes. Try again in ' + AI_LOCK_MIN + ' minutes, or Ask an admin to unlock you.' : 'That team code is not right. ' + left + (left === 1 ? ' try' : ' tries') + ' left.' };
    }
    if (!aiAllowed_(email)){ aiAuthLog_(email, 'No access'); return { error: 'This email does not have access yet. Ask an admin to add you.' }; }
    if (u.fails){ u.fails = 0; db[email] = u; aiAuthPut_(db); }
    try { aiSendCode_(email, 'login', { name: name }); } catch (x) { return { error: aiMailError_(x) }; }
    return { ok: true, step: 'code', email: aiMaskEmail_(email) };
  } catch (e) { return { error: String(e.message || e) }; }
}
/** Step 2: the code from the email */
function apiAuthVerify(o){
  try {
    o = o || {};
    var email = aiNorm2_(o.email), code = String(o.code || '').replace(/\D/g, ''), cache = CacheService.getScriptCache(), key = 'AI_OTP_' + aiHash_(email);
    var rec = null; try { rec = JSON.parse(cache.get(key) || 'null'); } catch (e) {}
    if (!rec) return { error: 'That code has expired. Ask for a new one.' };
    if (!aiAllowed_(email)) return { error: 'This email does not have access.' };
    if (aiHash_('otp' + code + email) !== rec.h){
      rec.tries++;
      if (rec.tries >= AI_OTP_TRIES){ cache.remove(key); aiAuthLog_(email, 'Wrong email code, too many tries'); return { error: 'Too many wrong codes. Start again for a new one.', restart: true }; }
      cache.put(key, JSON.stringify(rec), AI_OTP_MIN * 60); aiAuthLog_(email, 'Wrong email code');
      return { error: 'That code is not right. ' + (AI_OTP_TRIES - rec.tries) + ' tries left.' };
    }
    cache.remove(key);
    var db = aiAuthDb_(), u = db[email] || {};
    u.name = rec.name || u.name || ''; u.first = u.first || Date.now(); u.last = Date.now(); u.fails = 0; u.lockedUntil = 0;
    db[email] = u; aiAuthPut_(db); aiSetName_(email, u.name);
    aiAuthLog_(email, 'Signed in', o.ua);
    return { ok: true, token: aiSessionNew_(email, u.name, o.ua), name: u.name };
  } catch (e) { return { error: String(e.message || e) }; }
}
function apiAuthResend(o){
  try {
    o = o || {};
    var email = aiNorm2_(o.email), cache = CacheService.getScriptCache(), rec = null;
    try { rec = JSON.parse(cache.get('AI_OTP_' + aiHash_(email)) || 'null'); } catch (e) {}
    if (!rec) return { error: 'Start again to get a new code.', restart: true };
    try { aiSendCode_(email, 'login', { name: rec.name || '' }); } catch (x) { return { error: aiMailError_(x) }; }
    return { ok: true };
  } catch (e) { return { error: String(e.message || e) }; }
}
function apiAuthLogout(token){
  var s = aiSession_(token); if (!s) return { ok: true };
  aiP_().deleteProperty(s._key); CacheService.getScriptCache().remove(s._key);
  aiAuthLog_(s.email, 'Signed out'); return { ok: true };
}
/** Changing your own name from Preferences */
function apiMyName(name){
  if (!aiCanUse_()) return { denied: true };
  name = aiClean_(String(name || '').replace(/\s+/g, ' ').trim(), 60); if (name.length < 2) return { error: 'Type your name.' };
  var me = aiViewer_(), db = aiAuthDb_(); if (db[me]){ db[me].name = name; aiAuthPut_(db); }
  aiSetName_(me, name);
  aiSessions_().forEach(function(s){ if (s.email === me){ var k = s._key; delete s._key; s.name = name; aiPut_(k, s); CacheService.getScriptCache().remove(k); } });
  return { ok: true, name: name };
}

/* ============================== Admin page (owner only) ============================== */
function apiPeople(){
  if (!aiIsOwner_()) return { denied: true };
  var db = aiAuthDb_(), admins = aiAdmins_(), users = aiUsers_(), owner = aiOwner_(), names = aiNames_(), ses = aiSessions_(), removed = aiJson_('AI_REMOVED', []), team = aiTeam_();
  var emails = []; [owner].concat(admins, users, Object.keys(db), removed).forEach(function(e){ if (e && emails.indexOf(e) < 0) emails.push(e); });
  var people = emails.map(function(e){
    var u = db[e] || {}, live = ses.filter(function(s){ return s.email === e && s.exp > Date.now(); });
    return { email: e, name: u.name || names[e] || '', role: e === owner ? 'owner' : (admins.indexOf(e) > -1 ? 'admin' : (users.indexOf(e) > -1 ? 'user' : (aiAllowed_(e) ? 'domain' : 'none'))),
      last: u.last || 0, devices: live.length, locked: !!(u.lockedUntil && u.lockedUntil > Date.now()), removed: removed.indexOf(e) > -1,
      sessions: live.map(function(s){ return { ua: s.ua || '', created: s.created, seen: s.seen }; }) };
  }).filter(function(p){ return p.role !== 'none' || p.removed; });
  people.sort(function(x, y){ return (x.role === 'owner' ? -1 : 0) - (y.role === 'owner' ? -1 : 0) || (y.last || 0) - (x.last || 0); });
  return { ok: true, owner: owner, people: people, domains: aiDomains_(), team: { code: team.code || '', at: team.at || 0 }, log: aiStoreGet_('authlog', []).slice(0, 150) };
}
/** Sets or changes the team code. Optionally signs everyone else out so they sign in with the new one. */
function apiTeamCode(code, signOutOthers){
  if (!aiIsOwner_()) return { denied: true };
  code = String(code || '').replace(/\s+/g, ''); var rule = aiTeamRule_(code); if (rule) return { error: rule };
  aiPut_('AI_TEAM', { code: code, at: Date.now() });
  var me = aiViewer_(), n = 0;
  if (signOutOthers) aiSessions_().forEach(function(s){ if (s.email !== me){ aiP_().deleteProperty(s._key); CacheService.getScriptCache().remove(s._key); n++; } });
  aiAuthLog_(me, 'Changed the team code', signOutOthers ? 'signed out ' + n + ' devices' : '');
  var r = apiPeople(); r.signedOut = n; return r;
}
function apiPeopleSave(email, role){
  if (!aiIsOwner_()) return { denied: true };
  email = aiNorm2_(email); if (!aiEmailOk_(email)) return { error: 'Type a full email address.' };
  if (email === aiOwner_()) return { error: 'You are the owner.' };
  var users = aiUsers_().filter(function(x){ return x !== email; }), admins = aiJson_('AI_ADMINS', []).map(aiNorm2_).filter(function(x){ return x !== email; });
  if (role === 'admin') admins.push(email); else users.push(email);
  aiPut_('AI_USERS', users); aiPut_('AI_ADMINS', admins);
  aiPut_('AI_REMOVED', aiJson_('AI_REMOVED', []).filter(function(x){ return x !== email; }));
  aiAuthLog_(email, role === 'admin' ? 'Made an admin' : 'Given access', 'by ' + aiViewer_());
  return apiPeople();
}
function apiPeopleRemove(email){
  if (!aiIsOwner_()) return { denied: true };
  email = aiNorm2_(email); if (email === aiOwner_()) return { error: 'You cannot remove yourself.' };
  aiPut_('AI_USERS', aiUsers_().filter(function(x){ return x !== email; })); aiPut_('AI_ADMINS', aiJson_('AI_ADMINS', []).map(aiNorm2_).filter(function(x){ return x !== email; }));
  var r = aiJson_('AI_REMOVED', []); if (r.indexOf(email) < 0) r.push(email); aiPut_('AI_REMOVED', r);
  aiSignOut_(email); aiAuthLog_(email, 'Access removed', 'by ' + aiViewer_());
  return apiPeople();
}
function apiPeopleUnlock(email){
  if (!aiIsOwner_()) return { denied: true };
  email = aiNorm2_(email); var db = aiAuthDb_(); if (db[email]){ db[email].lockedUntil = 0; db[email].fails = 0; aiAuthPut_(db); }
  aiAuthLog_(email, 'Unlocked by the owner'); return apiPeople();
}
function apiPeopleSignOut(email){
  if (!aiIsOwner_()) return { denied: true };
  email = email === '*' ? '*' : aiNorm2_(email);
  var me = aiViewer_(), n = 0;
  if (email === '*') aiSessions_().forEach(function(s){ if (s.email !== me){ aiP_().deleteProperty(s._key); CacheService.getScriptCache().remove(s._key); n++; } });
  else n = aiSignOut_(email);
  aiAuthLog_(email === '*' ? 'everyone' : email, 'Signed out by the owner', n + ' devices');
  var r = apiPeople(); r.signedOut = n; return r;
}
function apiPeopleDomains(list){
  if (!aiIsOwner_()) return { denied: true };
  var d = (Array.isArray(list) ? list : String(list || '').split(/[\s,;]+/)).map(function(x){ return aiNorm2_(x).replace(/^@/, ''); }).filter(function(x){ return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x); });
  aiPut_('AI_DOMAINS', d); return apiPeople();
}
