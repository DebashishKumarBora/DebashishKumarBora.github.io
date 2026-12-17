/* =====================================================================
   The Vertex sample world: what changed in the fictional portfolio and
   when, shared by the live demos that run real server code on it
   (Performance Review, Ads Intelligence). Every community, change and
   number here is made up. Built by Debashish Kumar Bora.
   ===================================================================== */
(function (W) {
  'use strict';
  var K = W.KIT, D = K.d, G = W.GADS;
  function ci(name) { return K.byName(name).i; }
  /* ---------------- what changed in results, and when ---------------- */
  G.effects = [
    { ci: 'all', ago: 230, conv: 1.1 },
    { ci: ci('Willow Park Flats'), ago: 290, spend: 1.35, clicks: 1.35, conv: 1.3 },
    { ci: ci('Harbor Commons'), ago: 200, conv: 1.38, clicks: 1.04 },
    { ci: ci('The Calloway'), ago: 150, conv: 1.45 },
    { ci: ci('Orchard House'), ago: 110, conv: 1.6 },
    { ci: ci('Fenwick Place'), ago: 80, conv: 0.45 },
    { ci: ci('The Hartley'), ago: 60, spend: 1.3, clicks: 1.32 },
    { ci: ci('The Hartley'), ago: 165, conv: 0.78, spend: 1.08 },
    { ci: ci('Fenwick Place'), ago: 210, spend: 1.12, clicks: 0.94, conv: 0.9 },
    { ci: ci('The Linden'), ago: 25, camp: 'generic', spend: 1.32, clicks: 1.3, conv: 1.55 },
    { ci: ci('Lakeview Terrace'), ago: 22, camp: 'generic', spend: 0.6, clicks: 0.64, conv: 1.02 },
    { ci: ci('The Wren'), ago: 20, conv: 1.5 },
    { ci: ci('The Wren'), ago: 20, camp: 'dg', conv: 2.6, clicks: 1.3 },
    { ci: ci('Aster Yards'), ago: 14, camp: 'generic', spend: 1.5, clicks: 1.45, conv: 0.92 }
  ];

  G.zeroConv[ci('The Merritt') + '|display'] = true;
  G.zeroConv[ci('Fenwick Place') + '|dg'] = true;

  /* ---------------- changes Google Ads recorded in the last 30 days ---------------- */
  var NEG = ['cheap apartments', 'free rent', 'apartments for sale', 'apartment jobs', 'short term rentals', 'hotel', 'motel', 'storage units', 'roommate wanted', 'condos for sale', 'houses for sale', 'how to break a lease'];
  var lv = K.byName('Lakeview Terrace'), ay = K.byName('Aster Yards'), wr = K.byName('The Wren');
  NEG.forEach(function (kw, i) {
    G.events.push({ ci: lv.i, ago: 22, time: '10:1' + (i % 10) + ':0' + (i % 6), type: 'CAMPAIGN_CRITERION', op: 'CREATE', camp: 'generic', rn: 'customers/{cid}/campaignCriteria/{camp}~' + (5001 + i), fields: 'keyword.text,keyword.match_type,negative', new: { campaignCriterion: { keyword: { text: kw, matchType: 'PHRASE' }, negative: true } } });
  });
  G.events.push({ ci: ci('The Linden'), ago: 25, time: '09:40:12', type: 'CAMPAIGN_BUDGET', op: 'UPDATE', camp: 'generic', rn: 'customers/{cid}/campaignBudgets/7101', fields: 'amount_micros', old: { campaignBudget: { amountMicros: '80000000' } }, new: { campaignBudget: { amountMicros: '105000000' } } });
  G.events.push({ ci: ci('Copperfield'), ago: 3, time: '15:02:44', type: 'CAMPAIGN_BUDGET', op: 'UPDATE', camp: 'generic', rn: 'customers/{cid}/campaignBudgets/7144', fields: 'amount_micros', old: { campaignBudget: { amountMicros: '30000000' } }, new: { campaignBudget: { amountMicros: '40000000' } } });
  G.events.push({ ci: ci('Harbor Commons'), ago: 6, time: '14:05:09', type: 'AD_GROUP_AD', op: 'UPDATE', camp: 'brand', adGroup: G.world(ci('Harbor Commons')).ags[0].id, rn: 'customers/{cid}/adGroupAds/' + G.world(ci('Harbor Commons')).ags[0].id + '~555', fields: 'status', old: { adGroupAd: { status: 'ENABLED' } }, new: { adGroupAd: { status: 'PAUSED' } } });
  var ayg = G.world(ay.i).ags.filter(function (a) { return a.camp.k.key === 'generic'; })[0];
  ['apartments near me', 'rent apartment', 'apartment for rent', 'apartments', 'flats to rent'].forEach(function (kw, i) {
    G.events.push({ ci: ay.i, ago: 14, time: '06:12:0' + i, type: 'AD_GROUP_CRITERION', op: 'CREATE', camp: 'generic', client: 'GOOGLE_ADS_RECOMMENDATIONS_SUBSCRIPTION', adGroup: ayg.id, rn: 'customers/{cid}/adGroupCriteria/' + ayg.id + '~' + (880 + i), fields: 'keyword.text,keyword.match_type', new: { adGroupCriterion: { keyword: { text: kw, matchType: 'BROAD' } } } });
  });
  ['Pet Friendly Homes', 'Virtual Tours'].forEach(function (t, i) {
    G.events.push({ ci: ci('The Hartley'), ago: 12, time: '11:00:0' + i, type: 'CUSTOMER_ASSET', op: 'CREATE', rn: 'customers/{cid}/customerAssets/' + (9001 + i) + '~SITELINK', fields: 'asset,field_type', new: { customerAsset: { asset: 'customers/' + K.byName('The Hartley').id + '/assets/' + (9001 + i), fieldType: 'SITELINK' } } });
    G.assets[String(9001 + i)] = { type: 'SITELINK', sitelinkAsset: { linkText: t } };
  });

  /* The Wren: new Demand Gen image and video ads, shown down to each asset */
  var wg = G.world(wr.i), dgc = wg.camps.filter(function (c) { return c.k.key === 'dg'; })[0], dga = wg.ags.filter(function (a) { return a.camp === dgc; })[0];
  var A = function (n) { return 'customers/' + wr.id + '/assets/' + n; };
  [['7001', 'IMAGE', 'Rooftop lounge at dusk'], ['7002', 'IMAGE', 'Coworking lounge'], ['7201', 'TEXT', 'The Wren Apartments'], ['7202', 'TEXT', 'Rooftop Living in Midtown'], ['7203', 'TEXT', 'Tour the rooftop lounge this week.'], ['7204', 'TEXT', 'Now Leasing']].forEach(function (a) {
    G.assets[a[0]] = a[1] === 'IMAGE' ? { type: 'IMAGE', name: a[2], imageAsset: { fullSize: { url: '', widthPixels: 1200, heightPixels: 628 } } } : { type: 'TEXT', textAsset: { text: a[2] } };
  });
  G.assets['7101'] = { type: 'YOUTUBE_VIDEO', name: 'Rooftop tour', youtubeVideoAsset: { youtubeVideoId: '', youtubeVideoTitle: 'A walk through the rooftop lounge' } };
  var ad1 = dga.id + '~1789661199491', ad2 = dga.id + '~1789661199495';
  G.events.push({ ci: wr.i, ago: 20, time: '09:13:05', type: 'AD_GROUP_AD', op: 'UPDATE', camp: 'dg', adGroup: dga.id, rn: 'customers/{cid}/adGroupAds/' + ad1,
    fields: 'ad.demand_gen_multi_asset_ad.headlines,ad.demand_gen_multi_asset_ad.marketing_images,ad.demand_gen_multi_asset_ad.descriptions,ad_group_ad_asset_automation_settings',
    old: { adGroupAd: { ad: { name: 'Rooftop image ad', demandGenMultiAssetAd: { headlines: [{ text: 'The Wren Apartments' }, { text: 'Now Leasing' }], descriptions: [{ text: 'New homes in Midtown.' }], marketingImages: [{ asset: A(7002) }] } }, adGroupAdAssetAutomationSettings: [{ assetAutomationType: 'TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_IN' }] } },
    new: { adGroupAd: { ad: { name: 'Rooftop image ad', demandGenMultiAssetAd: { headlines: [{ text: 'The Wren Apartments' }, { text: 'Rooftop Living in Midtown' }], descriptions: [{ text: 'New homes in Midtown.' }, { text: 'Tour the rooftop lounge this week.' }], marketingImages: [{ asset: A(7002) }, { asset: A(7001) }] } }, adGroupAdAssetAutomationSettings: [{ assetAutomationType: 'TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_OUT' }] } } });
  G.events.push({ ci: wr.i, ago: 20, time: '09:14:10', type: 'AD_GROUP_AD', op: 'UPDATE', camp: 'dg', adGroup: dga.id, rn: 'customers/{cid}/adGroupAds/' + ad2,
    fields: 'ad.demand_gen_video_responsive_ad.videos,ad.demand_gen_video_responsive_ad.long_headlines',
    old: { adGroupAd: { ad: { name: 'Rooftop video ad', demandGenVideoResponsiveAd: { videos: [], longHeadlines: [{ text: 'Find your home at The Wren' }] } } } },
    new: { adGroupAd: { ad: { name: 'Rooftop video ad', demandGenVideoResponsiveAd: { videos: [{ asset: A(7101) }], longHeadlines: [{ text: 'See the rooftop lounge and new homes at The Wren' }] } } } } });
  function deepAd(id, kind, name, share, assets) {
    return { f: { i: dgc.f.i * share, k: dgc.f.k * share, c: dgc.f.c * share, v: dgc.f.v * share },
      row: { campaign: dgc.row.campaign, adGroup: dga.row.adGroup, adGroupAd: { resourceName: 'customers/' + wr.id + '/adGroupAds/' + id, status: 'ENABLED', ad: { id: id.split('~')[1], name: name, type: kind } } }, assets: assets };
  }
  G.deepAds[wr.i] = [
    deepAd(ad1, 'DEMAND_GEN_MULTI_ASSET_AD', 'Rooftop image ad', 0.62, [{ id: '7201', ft: 'HEADLINE', w: 0.45, label: 'GOOD' }, { id: '7202', ft: 'HEADLINE', w: 0.55, label: 'BEST' }, { id: '7203', ft: 'DESCRIPTION', w: 0.6, label: 'GOOD' }, { id: '7001', ft: 'MARKETING_IMAGE', w: 0.58, label: 'BEST' }, { id: '7002', ft: 'MARKETING_IMAGE', w: 0.42, label: 'GOOD' }]),
    deepAd(ad2, 'DEMAND_GEN_VIDEO_RESPONSIVE_AD', 'Rooftop video ad', 0.38, [{ id: '7101', ft: 'YOUTUBE_VIDEO', w: 1, label: 'LEARNING' }])
  ];

  /* changes Google Ads keeps only as a summary (31 to 90 days ago) */
  G.summaries = [
    { ci: ci('Brookline Lofts'), ago: 41, type: 'AD_GROUP_AD', status: 'ADDED', camp: 'generic', n: 3 },
    { ci: ci('Cedar Row'), ago: 58, type: 'CAMPAIGN', status: 'CHANGED', camp: 'pmax', n: 1 }
  ];


  /* ---------------- the communities' websites and Google's speed test ---------------- */
  var E = W.__EMU;
  function site(host) { var h = host.replace(/^www\./, ''); for (var i = 0; i < K.COMMS.length; i++) if (K.COMMS[i].domain === h) return K.COMMS[i]; return null; }
  function page(c, path) {
    var cap = function (x) { return x.charAt(0).toUpperCase() + x.slice(1); };
    var nav = [['/', 'Home'], ['/floorplans', 'Floor Plans'], ['/amenities', 'Amenities'], ['/specials', 'Move-In Specials'], ['/gallery', 'Photo Gallery'], ['/neighborhood', 'Neighborhood'], ['/contact', 'Schedule a Tour'], ['/apply', 'Apply Online']];
    var title = path === '/floorplans' ? 'Floor Plans | ' + c.name : (path === '/specials' ? 'Move-In Specials | ' + c.name : (path === '/contact' ? 'Schedule a Tour | ' + c.name : c.name + ' | Apartments in ' + c.hood + ', ' + K.CITY));
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + title + '</title><meta name="description" content="Studio, 1 and 2 bedroom apartments at ' + c.name + ' in ' + c.hood + ', ' + K.CITY + '."></head><body>'
      + '<nav>' + nav.map(function (n) { return '<a href="https://www.' + c.domain + n[0] + '">' + n[1] + '</a>'; }).join(' ') + '</nav>'
      + '<h1>' + c.name + '</h1><p>Studio, 1 and 2 bedroom apartments in ' + c.hood + ', ' + K.CITY + '. ' + c.amen.map(cap).join(', ') + '. Schedule a tour online or call the leasing office.</p>'
      + '<p>Floor plans from 540 to 1,180 square feet. Pets welcome with our pet policy. Online leasing and applications.</p><a href="https://www.' + c.domain + '/contact">Schedule a tour</a></body></html>';
  }
  if (E) {
    E.routes.push({ match: function (r) { return /\.example$/.test(r.host); }, handle: function (r) {
      var c = site(r.host); if (!c) return { code: 404, body: 'Not found', contentType: 'text/html' };
      var path = (/^https?:\/\/[^\/]+(\/[^?#]*)?/.exec(r.url) || [])[1] || '/'; path = path.replace(/\/$/, '') || '/';
      return { code: 200, body: page(c, path), contentType: 'text/html; charset=UTF-8' };
    } });
    E.routes.push({ match: function (r) { return /pagespeedonline/.test(r.url); }, handle: function (r) {
      var u = decodeURIComponent((/[?&]url=([^&]+)/.exec(r.url) || [])[1] || ''), c = site((/^https?:\/\/([^\/?#]+)/.exec(u) || [])[1] || '') || K.COMMS[0];
      var score = 0.52 + K.hr(c.i, 404) * 0.4 - (/floorplans/.test(u) ? 0.12 : 0), lcp = 1800 + (1 - score) * 5200;
      return { code: 200, body: { id: u, lighthouseResult: { requestedUrl: u, finalUrl: u, categories: { performance: { score: Math.round(score * 100) / 100 } }, audits: { 'largest-contentful-paint': { numericValue: Math.round(lcp) } } }, loadingExperience: { metrics: { LARGEST_CONTENTFUL_PAINT_MS: { percentile: Math.round(lcp * 0.92), category: lcp < 2500 ? 'FAST' : (lcp < 4000 ? 'AVERAGE' : 'SLOW') } } } } };
    } });
  }
})(window);
