/* Ads Intelligence live demo: the sample world.
   Sets up the real server code with sample settings and a signed-in
   demo session, adds a few things Google has stopped or limited, then
   runs the daily jobs once so every page opens with something to show.
   Every community, person and number here is fictional.
   Built by Debashish Kumar Bora. */
(function (W) {
  'use strict';
  var K = W.KIT, D = K.d, G = W.GADS, E = W.__EMU;
  var ME = 'you@vertex.example';
  var TOKEN = W.DEMO_TOKEN = 'vertexdemo0session0token0for0the0live0demo0only0x';
  function ci(name) { return K.byName(name).i; }

  /* ---------------- things Google has stopped or limited ---------------- */
  function first(list, f) { for (var i = 0; i < list.length; i++) if (f(list[i])) return list[i]; return null; }
  G.mutate = function (i, w) {
    var name = K.COMMS[i].name, camp = function (k) { return first(w.camps, function (x) { return x.k.key === k; }); };
    var ad = function (k, n) { var l = w.ads.filter(function (a) { return a.camp.k.key === k; }); return l[n || 0]; };
    var kw = function (k, n) { var l = w.kws.filter(function (a) { return a.camp.k.key === k; }); return l[n || 0]; };
    function status(o, st, reasons) { o.primaryStatus = st; o.primaryStatusReasons = reasons; }
    if (name === 'Aster Yards') {
      var a = ad('generic', 0); if (a) { status(a.row.adGroupAd, 'NOT_ELIGIBLE', ['AD_GROUP_AD_DISAPPROVED']); a.row.adGroupAd.policySummary = { approvalStatus: 'DISAPPROVED', reviewStatus: 'REVIEWED', policyTopicEntries: [{ topic: 'DESTINATION_NOT_WORKING', type: 'PROHIBITED' }] }; }
      status(camp('generic').row.campaign, 'LIMITED', ['HAS_ADS_DISAPPROVED']);
    }
    if (name === 'Cedar Row') { status(camp('generic').row.campaign, 'LIMITED', ['BUDGET_CONSTRAINED']); camp('generic').row.campaign.biddingStrategySystemStatus = 'LIMITED_BY_BUDGET'; }
    if (name === 'The Merritt') { status(camp('generic').row.campaign, 'LIMITED', ['BIDDING_STRATEGY_MISCONFIGURED']); camp('generic').row.campaign.biddingStrategySystemStatus = 'MISCONFIGURED_CONVERSION_TYPES'; }
    if (name === 'Copperfield') { status(camp('generic').row.campaign, 'LEARNING', ['BIDDING_STRATEGY_LEARNING']); camp('generic').row.campaign.biddingStrategySystemStatus = 'LEARNING_BUDGET_CHANGE'; }
    if (name === 'Harbor Commons') { var k = kw('generic', 0); if (k) { status(k.row.adGroupCriterion, 'NOT_ELIGIBLE', ['AD_GROUP_CRITERION_RARELY_SERVED']); k.row.adGroupCriterion.qualityInfo.qualityScore = 3; } }
    if (name === 'Lakeview Terrace') { var b = ad('brand', 1); if (b) { status(b.row.adGroupAd, 'LIMITED', ['AD_GROUP_AD_APPROVED_LABELED']); b.row.adGroupAd.policySummary = { approvalStatus: 'APPROVED_LIMITED', reviewStatus: 'REVIEWED', policyTopicEntries: [{ topic: 'TRADEMARKS_IN_AD_TEXT', type: 'LIMITED' }] }; } }
    if (name === 'The Linden') { var g = first(w.agroups, function () { return true; }); if (g) { status(g.row.assetGroup, 'LIMITED', ['ASSET_GROUP_LIMITED']); g.row.assetGroup.adStrength = 'POOR'; } }
    if (name === 'Willow Park Flats') { var c = ad('generic', 1); if (c) { c.row.adGroupAd.ad.responsiveSearchAd.headlines[2] = { text: 'Perfect for Young Professionals' }; } }
    if (name === 'Fenwick Place') { var d = ad('bed', 0); if (d) { status(d.row.adGroupAd, 'PENDING', ['AD_GROUP_AD_UNDER_REVIEW']); d.row.adGroupAd.policySummary = { approvalStatus: 'UNKNOWN', reviewStatus: 'UNDER_REVIEW', policyTopicEntries: [] }; } }
  };

  /* ---------------- the sample server, set up like a real one ---------------- */
  var P = PropertiesService.getScriptProperties();
  P.setProperty('AI_CREDS', JSON.stringify({ devToken: 'demo-developer-token', clientId: 'demo-client.apps.googleusercontent.com', clientSecret: 'demo-secret', refreshToken: 'demo-refresh-token', managerId: G.manager, apiVersion: 'v25' }));
  P.setProperty('AI_AI', JSON.stringify({ key: 'demo-key', model: 'claude-sonnet-5-5' }));
  P.setProperty('AI_ADMINS', JSON.stringify(['morgan@vertex.example']));
  P.setProperty('AI_USERS', JSON.stringify(['taylor@vertex.example', 'casey@vertex.example']));
  P.setProperty('AI_NAMES', JSON.stringify({ 'you@vertex.example': 'Alex Rivera', 'morgan@vertex.example': 'Morgan Reyes', 'taylor@vertex.example': 'Taylor Brooks', 'casey@vertex.example': 'Casey Lin' }));
  P.setProperty('AI_TEAM', JSON.stringify({ code: 'vertex-demo', at: Date.now() }));
  var key = 'AI_S_' + aiHashFull_(TOKEN).replace(/[^A-Za-z0-9]/g, '').slice(0, 32);
  P.setProperty(key, JSON.stringify({ email: ME, name: 'Alex Rivera', created: Date.now(), exp: Date.now() + 30 * 86400000, seen: Date.now(), ua: 'Live demo' }));
  /* the budget sheet Budget Pacing reads, one row per community */
  try {
    var ss = SpreadsheetApp.create('Campaign Status and Budget Overview'), sh = ss.getSheets()[0], head = ['PROPERTY', 'Total Units', 'Avail', 'Vacant', 'Occ %', 'Website'], rows = [];
    for (var m = 0; m < 12; m++) head.push('Budget', 'Actual', 'Rollover');
    head.push('Notes');
    K.COMMS.forEach(function (c) {
      var r = [c.name, c.units, Math.round(c.units * (1 - c.occ) + 3), Math.round(c.units * (1 - c.occ)), Math.round(c.occ * 1000) / 10 + '%', c.url];
      for (var m2 = 0; m2 < 12; m2++) { var b = c.stop && m2 === Number(D.today.slice(5, 7)) - 1 ? 0 : Math.round(c.spend * [0.86, 0.88, 0.95, 1.04, 1.12, 1.16, 1.15, 1.1, 1.02, 0.96, 0.9, 0.86][m2] * (1.02 + K.hr(c.i, 500 + m2) * 0.12) / 50) * 50; r.push(b, '', ''); }
      r.push(c.name === 'The Ellery' ? 'Paused, fully leased' : '');
      rows.push(r);
    });
    var all = [['Campaign Status and Budget Overview'], []].concat([head], rows), w = head.length;
    all = all.map(function (r) { while (r.length < w) r.push(''); return r; });
    sh.getRange(1, 1, all.length, w).setValues(all);
    var LONG = '1VertexDemoBudgetSheetSampleDataOnly0', open = SpreadsheetApp.openById;
    SpreadsheetApp.openById = function (id) { return id === LONG ? ss : open(id); };
    P.setProperty('AI_BUDGET_SHEET', LONG);
  } catch (e) { E.log.push('budget sheet: ' + e.message); }
  function call(fn, args) { var r = apiCall(TOKEN, fn, args || []); if (r && r.error) E.log.push(fn + ': ' + r.error); return r; }
  W.DEMO_CALL = call;
  try { call('apiAccounts', [true]); } catch (e) { E.log.push('accounts: ' + e.message); }
  try { call('apiAuditRun', []); } catch (e) { E.log.push('audit: ' + e.message); }
  W.__READY = true;
})(window);
