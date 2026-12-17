/* Performance Review live demo: the sample world.
   Sets up the real server code with sample settings, then plays in a
   year of changes, notes and ideas, so every page has something true to
   show. Every community and change here is fictional.
   Built by Debashish Kumar Bora. */
(function (W) {
  'use strict';
  var K = W.KIT, D = K.d, G = W.GADS, E = W.__EMU;
  var ME = 'you@vertex.example';
  function ci(name) { return K.byName(name).i; }
  function cid(name) { return K.byName(name).id; }
  function when(ago, hm) { return D.add(D.today, -ago) + ' ' + (hm || '10:15'); }

  /* ---------------- the sample server, set up like a real one ---------------- */
  var P = PropertiesService.getScriptProperties();
  P.setProperty('PR_DEV_TOKEN', 'demo-developer-token'); P.setProperty('PR_CLIENT_ID', 'demo-client.apps.googleusercontent.com'); P.setProperty('PR_CLIENT_SECRET', 'demo-secret'); P.setProperty('PR_REFRESH_TOKEN', 'demo-refresh-token');
  var ms = D.monthStart(D.today, 9);
  P.setProperty('PR_SETTINGS', JSON.stringify({ managerId: G.manager, apiVersion: 'v25', title: 'Google Ads Performance Review', ownerName: 'Morgan Reyes', ownerRole: 'Paid Media, Vertex Living', admins: ['morgan@vertex.example', 'taylor@vertex.example'], viewers: [], aiOn: false, tenureStart: ms, milestoneLabel: 'Since the new strategy', milestoneOn: true, tierNames: ['Flagship', 'Core', 'Growth'] }));
  prSaveAccts_(K.COMMS.map(function (c) { return { id: c.id, name: c.name, display: '', include: true, tier: 'auto' }; }));

  /* ---------------- a year of history, as the team would have entered it ---------------- */
  function as(user, fn) { var u = E.user; E.user = user; try { return fn(); } finally { E.user = u; } }
  try { prAuthorize(); } catch (e) {}
  try { apiChangesSettings({ daily: true, weeks: 4, creditAuto: true }); } catch (e) {}

  var CSV = [
    [when(200, '11:05'), 'Harbor Commons', 'Harbor Commons | Apartments in Riverton', '', 'Bid strategy type changed from Maximize clicks to Maximize conversions', '', 'Campaign', 'Bid strategy'],
    [when(290, '09:20'), 'Willow Park Flats', '', '', 'Budget changed from $140.00/day to $190.00/day', '', 'Budget', 'Budget'],
    [when(80, '14:40'), 'Fenwick Place', '', '', 'Conversion action "Tour scheduled" changed. Count changed from Every to One', '', 'Conversion action', 'Conversion action'],
    [when(120, '10:10'), 'Brookline Lofts', 'Brookline Lofts | Apartments in Riverton', 'Apartments Near Me', 'Responsive search ad created. Headline 1: Brookline Lofts in Riverton', '', 'Ad', 'Ad'],
    [when(120, '10:11'), 'Brookline Lofts', 'Brookline Lofts | Apartments in Riverton', 'Apartments in Riverton', 'Responsive search ad created. Headline 1: Exposed Brick Lofts', '', 'Ad', 'Ad'],
    [when(60, '06:02'), 'The Hartley', 'Hartley | Apartments in Riverton', 'Apartments Near Me', 'Keyword added: apartments near me (Broad match)', 'auto', 'Keyword', 'Keyword'],
    [when(60, '06:02'), 'The Hartley', 'Hartley | Apartments in Riverton', 'Apartments Near Me', 'Keyword added: rent downtown (Broad match)', 'auto', 'Keyword', 'Keyword'],
    [when(60, '06:03'), 'The Hartley', 'Hartley | Apartments in Riverton', 'Apartments in Riverton', 'Keyword added: apartment for rent (Broad match)', 'auto', 'Keyword', 'Keyword'],
    [when(30, '13:30'), 'Lakeview Terrace', 'Lakeview Terrace | Apartments in Riverton', '', 'Responsive search ad edited. Headlines rewritten around lake views and balconies', '', 'Ad', 'Ad'],
    [when(30, '09:00'), 'Cedar Row', '', '', 'Budget changed from $60.00/day to $55.00/day', '', 'Budget', 'Budget'],
    [when(170, '16:20'), 'Copperfield', 'Copperfield | Brand Search', 'Brand Name', 'Max. CPC changed from $1.80 to $2.10', '', 'Keyword', 'Keyword'],
    [when(250, '08:45'), 'The Wren', '', '', 'Status changed from Paused to Enabled', '', 'Campaign', 'Campaign']
  ];
  var byName = {}; K.COMMS.forEach(function (c) { byName[c.name] = c.id; });
  var rows = CSV.map(function (r) { return [r[0], byName[r[1]], r[2], r[3], r[4], r[5], r[6], r[7]]; });
  var lo = rows.reduce(function (a, r) { return !a || r[0] < a ? r[0] : a; }, ''), hi = rows.reduce(function (a, r) { return r[0] > a ? r[0] : a; }, '');
  try { apiChangesImport({ id: 'idemo', name: 'Change history, Vertex manager account.csv', rows: rows, last: true, total: { rows: rows.length, added: 0, from: lo.slice(0, 10), to: hi.slice(0, 10) } }); } catch (e) { E.log.push('import: ' + e.message); }

  as('taylor@vertex.example', function () {
    [[230, 'all', 'Assets', 'New lake and skyline photo sets added to every Performance Max asset group'],
     [150, cid('The Calloway'), 'Landing page', 'New tour booking page went live on the website'],
     [9, cid('The Merritt'), 'Tracking', 'Website tag container replaced during the site redesign'],
     [52, cid('The Ellery'), 'Status', 'Campaigns paused while the building is fully leased']].forEach(function (x) {
      try { apiAddEvent({ date: D.add(D.today, -x[0]), acct: x[1], cat: x[2], text: x[3], camp: '' }); } catch (e) { E.log.push('event: ' + e.message); }
    });
  });
  try { apiSaveNote(cid('Fenwick Place'), 'The tour form now counts one conversion per visitor, so the drop in conversions after the tracking change is partly counting, not fewer leads.'); } catch (e) {}

  [['morgan@vertex.example', 'Spring 2 bedroom push', 'Raise budgets on the bedroom campaigns in March, when 2 bedroom searches climb fastest.', 3, 'Budget', 'all'],
   ['taylor@vertex.example', 'Holiday tour special', 'A small move-in offer for tours booked in the first two weeks of December.', 11, 'Campaign', 'all'],
   ['taylor@vertex.example', 'Lake view video for Demand Gen', 'Cut the balcony and pool footage into a 15 second video.', 5, 'Creative', cid('Lakeview Terrace')],
   ['morgan@vertex.example', 'Tag check after every site update', 'Check every conversion action after a site update, starting with the communities that changed hosting.', 0, 'Tracking', 'all']].forEach(function (x) {
    as(x[0], function () { try { apiAddIdea({ title: x[1], detail: x[2], month: x[3], cat: x[4], acct: x[5] }); } catch (e) { E.log.push('idea: ' + e.message); } });
  });

  try { apiChangesPull(); } catch (e) { E.log.push('pull: ' + e.message); }
  try { apiChangesMeasure(true); } catch (e) { E.log.push('measure: ' + e.message); }
  W.__READY = true;
})(window);
