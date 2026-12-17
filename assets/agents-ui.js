/* =====================================================================
   AGENT SERIES UI
   The interactive parts of the Agent series, shared by the desktop site
   (index.html) and the phone app (m/index.html). Facts come from
   assets/agents-data.js; styles live in assets/agents-ui.css.

   ops(a)      Campaign Ops, simulated: Claude asks, the agent proposes,
               the proposals land on the phone app and the visitor
               approves or rejects each one. Claude and the phone sit
               side by side on wide screens; on a phone the whole story
               plays inside the phone. Sample data, nothing reaches an
               account.
   beacon(a)   Beacon's dashboard with its phone view beside it, plus
               three screens that open the live demo on that page.
   screens(a)  Beacon's phone screens as a swipeable row (phone app).
   plats(a)    The AI platforms an agent works with, as small chips.
   mount(root) Wires up every walkthrough inside root.

   Buttons carry data-act="demo:<key>@<page>@<phone>", which each page
   turns into its own live demo viewer.
   Built by Debashish Kumar Bora.
   ===================================================================== */
(function (W, D) {
  'use strict';
  var UI = W.DKB_AGENT_UI = {};
  var reduced = !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function byKey(k) {
    var list = W.DKB_AGENTS || [];
    for (var i = 0; i < list.length; i++) if (list[i].k === k) return list[i];
    return null;
  }
  function initials(name) {
    return String(name || '').split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase();
  }
  var I = {
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5c.5 4.6 2.9 7 7.5 7.5-4.6.5-7 2.9-7.5 7.5-.5-4.6-2.9-7-7.5-7.5 4.6-.5 7-2.9 7.5-7.5z"/><path fill="currentColor" opacity=".7" d="M18.5 15c.2 1.7 1.1 2.6 2.8 2.8-1.7.2-2.6 1.1-2.8 2.8-.2-1.7-1.1-2.6-2.8-2.8 1.7-.2 2.6-1.1 2.8-2.8z"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
    replay: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.5H8"/></svg>'
  };
  UI.icon = I;

  /* ---------------------------------------------------------------- chips */
  UI.plats = function (a) {
    if (!a || !a.plats) return '';
    return '<ul class="ag-plats" aria-label="AI platforms">' + a.plats.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>';
  };

  /* ---------------------------------------------------------------- Campaign Ops walkthrough */
  UI.ops = function (a) {
    var s = a && a.stage;
    if (!s) return '';
    var tools = s.tools.map(function (t) { return '<li><i></i><span><b>' + esc(a.name) + '</b> ' + esc(t) + '</span></li>'; }).join('');
    var chat = '<div class="ocl-user"></div><ol class="ocl-tools">' + tools + '</ol><p class="ocl-ans">' + esc(s.answer) + '</p>';
    var ini = esc(initials(a.name));
    var n = s.proposals.length;
    return '<div class="ops-wrap"><div class="ops" data-ops="' + esc(a.k) + '">' +
      '<ol class="ops-steps" aria-label="How a change happens"><li><em>1</em><span>Watch</span></li><li><em>2</em><span>Propose</span></li><li><em>3</em><span>Approve</span></li><li><em>4</em><span>Apply</span></li></ol>' +
      '<div class="ops-claude" aria-hidden="true">' +
        '<div class="ocl-bar"><span class="ocl-logo">' + I.spark + '</span><b>Claude</b><span class="ocl-mcp"><i></i>' + esc(a.name) + ' connected</span></div>' +
        '<div class="ocl-body">' + chat + '</div>' +
        '<div class="ocl-input">Reply to Claude</div>' +
      '</div>' +
      '<div class="ops-phone" role="group" aria-label="' + esc(a.name) + ' phone app, simulated">' +
        '<div class="ph-frame"><span class="ph-island"></span><div class="ph-screen">' +
          '<div class="ph-status"><b>9:41</b><span class="ph-sig"><i></i><i></i><i></i><u></u></span></div>' +
          '<div class="ph-banner"><span class="ph-logo sm">' + ini + '</span><span class="pb-t"><b>' + esc(a.name) + '</b><span>' + n + ' changes need your approval</span></span><em>now</em></div>' +
          '<div class="ph-claude" aria-hidden="true">' +
            '<div class="pcl-bar"><span class="ocl-logo">' + I.spark + '</span><b>Claude</b><span class="ocl-mcp"><i></i>Connected</span></div>' +
            '<div class="pcl-body">' + chat + '</div>' +
            '<div class="ocl-input">Reply to Claude</div>' +
          '</div>' +
          '<div class="ph-app">' +
            '<div class="ph-head"><span class="ph-logo">' + ini + '</span><span><b>' + esc(a.name) + '</b><span>' + esc(s.account) + '</span></span></div>' +
            '<div class="ph-auto"><span><b>Autopilot</b><span>Watching around the clock</span></span><span class="ops-sw"><i></i></span></div>' +
            '<div class="ph-scroll">' +
              '<div class="ph-sec"><span>Needs approval</span><em class="ph-count zero">0</em></div>' +
              '<div class="ph-list"></div>' +
              '<div class="ph-empty" hidden><b>All caught up</b><span>Autopilot keeps watching.</span></div>' +
              '<div class="ph-done" hidden><span>Done today</span></div>' +
            '</div>' +
            '<div class="ph-tabs" aria-hidden="true"><span class="on">Inbox</span><span>Activity</span><span>Settings</span></div>' +
          '</div>' +
          '<div class="ph-toast" role="status"></div>' +
        '</div></div>' +
        '<span class="ops-hint">Try it: approve or reject</span>' +
      '</div>' +
      '<div class="ops-ctl"><button type="button" class="ops-replay">' + I.replay + 'Replay</button><span class="ops-note">Simulated on sample data</span></div>' +
    '</div></div>';
  };

  function proposal(p, i) {
    var body = p.before
      ? '<div class="opc-diff"><s>' + esc(p.before) + '</s><span>' + esc(p.after) + '</span></div>'
      : '<div class="opc-body">' + esc(p.body) + '</div>';
    return '<article class="opc t-' + esc(p.tone) + '" data-i="' + i + '">' +
      '<div class="opc-top"><span class="opc-kind">' + esc(p.kind) + '</span><span class="opc-acc">' + esc(p.where) + '</span></div>' +
      '<h4>' + esc(p.title) + '</h4>' + body + '<p class="opc-why">' + esc(p.why) + '</p>' +
      '<div class="opc-act"><button type="button" class="opc-no" data-v="no">Reject</button><button type="button" class="opc-yes" data-v="yes">' + I.check + 'Approve</button></div>' +
    '</article>';
  }

  function makeOps(st) {
    var a = byKey(st.getAttribute('data-ops'));
    if (!a || !a.stage) return null;
    var S = a.stage, timers = [], ran = false, left = 0;
    function $(s) { return st.querySelector(s); }
    function $$(s) { return Array.prototype.slice.call(st.querySelectorAll(s)); }
    function later(ms, fn) { timers.push(setTimeout(fn, reduced ? 0 : ms)); }
    function stepOn(k) { $$('.ops-steps li').forEach(function (li, i) { li.className = i < k ? 'done' : i === k ? 'now' : ''; }); }
    function count() { var c = $('.ph-count'); if (c) { c.textContent = String(left); c.classList.toggle('zero', !left); } }
    function toast(yes) {
      var t = $('.ph-toast'); if (!t) return;
      t.textContent = yes ? 'Applied in Google Ads' : 'Rejected. Nothing changed.';
      t.className = 'ph-toast on ' + (yes ? 'ok' : 'no');
      clearTimeout(t._t);
      t._t = setTimeout(function () { t.className = 'ph-toast'; }, 1900);
    }
    function decide(btn) {
      var card = btn.closest('.opc');
      if (!card || card.classList.contains('leaving')) return;
      var p = S.proposals[Number(card.getAttribute('data-i'))], yes = btn.getAttribute('data-v') === 'yes';
      card.classList.add('leaving', yes ? 'ok' : 'no');
      st.classList.add('touched');
      stepOn(yes ? 3 : 2);
      toast(yes);
      setTimeout(function () {
        if (card.parentNode) card.parentNode.removeChild(card);
        left = Math.max(0, left - 1); count();
        var row = D.createElement('div');
        row.className = 'ph-row ' + (yes ? 'ok' : 'no');
        row.innerHTML = '<i>' + (yes ? I.check : I.cross) + '</i><div><b>' + esc(yes ? p.done : p.title) + '</b><span>' + (yes ? 'Applied in Google Ads, just now' : 'Rejected, nothing changed') + '</span></div>';
        var done = $('.ph-done'); done.hidden = false; done.insertBefore(row, done.children[1] || null);
        if (!left) { $('.ph-empty').hidden = false; stepOn(4); }
      }, reduced ? 0 : 380);
    }
    function reset() {
      timers.forEach(clearTimeout); timers = [];
      st.classList.remove('app-on', 'touched', 'hinted');
      stepOn(-1);
      $$('.ocl-user').forEach(function (u) { u.textContent = ''; u.classList.remove('on'); });
      $$('.ocl-tools li').forEach(function (li) { li.className = ''; });
      $$('.ocl-ans').forEach(function (x) { x.classList.remove('on'); });
      $('.ph-banner').classList.remove('on');
      $('.ph-list').innerHTML = ''; left = 0; count();
      var done = $('.ph-done'); done.hidden = true; while (done.children.length > 1) done.removeChild(done.lastChild);
      $('.ph-empty').hidden = true;
      var sc = $('.ph-scroll'); if (sc) sc.scrollTop = 0;
    }
    function play() {
      reset(); ran = true;
      stepOn(0);
      var q = S.ask, k = 0, users = $$('.ocl-user');
      users.forEach(function (u) { u.classList.add('on'); });
      if (reduced) users.forEach(function (u) { u.textContent = q; });
      else (function type() {
        k += 2; users.forEach(function (u) { u.textContent = q.slice(0, k); });
        if (k < q.length) timers.push(setTimeout(type, 28));
      })();
      var n = S.tools.length, t = 1500;
      for (var i = 0; i < n; i++) (function (i) {
        later(t + i * 850, function () { $$('.ocl-tools').forEach(function (ol) { ol.children[i].className = 'run'; }); if (i === 1) stepOn(1); });
        later(t + i * 850 + 650, function () { $$('.ocl-tools').forEach(function (ol) { ol.children[i].className = 'ok'; }); });
      })(i);
      t += n * 850 + 500;
      later(t, function () { $$('.ocl-ans').forEach(function (x) { x.classList.add('on'); }); });
      later(t + 700, function () { $('.ph-banner').classList.add('on'); stepOn(2); });
      later(t + 1900, function () { st.classList.add('app-on'); });
      later(t + 2400, function () { $('.ph-banner').classList.remove('on'); });
      S.proposals.forEach(function (p, i) {
        later(t + 2100 + i * 320, function () {
          var w = D.createElement('div'); w.innerHTML = proposal(p, i);
          $('.ph-list').appendChild(w.firstChild); left++; count();
        });
      });
      later(t + 2100 + S.proposals.length * 320 + 500, function () { if (!st.classList.contains('touched')) st.classList.add('hinted'); });
    }
    st.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.opc-act button') : null;
      if (b) { decide(b); return; }
      if (e.target.closest && e.target.closest('.ops-replay')) play();
    });
    if ('IntersectionObserver' in W) {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting && !ran) { play(); io.disconnect(); }
      }, { threshold: 0.35 });
      io.observe(st);
    } else play();
    return { play: play, reset: reset };
  }

  /* ---------------------------------------------------------------- Beacon, desktop and phone side by side */
  UI.beacon = function (a, o) {
    if (!a || !a.shots) return '';
    o = o || {};
    var base = o.base || '', k = esc(a.k), nm = esc(a.name);
    return '<div class="bv">' +
      '<div class="bv-stage">' +
        '<button type="button" class="bv-desk" data-act="demo:' + k + '" aria-label="Open the ' + nm + ' live demo">' +
          '<span class="bv-chrome" aria-hidden="true"><i></i><i></i><i></i><span>' + nm + ', sample data</span></span>' +
          '<span class="bv-shot"><img src="' + esc(base + a.shots.desk) + '" alt="' + esc(a.shots.alt || (a.name + ' overview: how often AI names the communities, with a score for every AI platform')) + '" loading="lazy" decoding="async"></span>' +
          '<span class="bv-play">' + I.play + 'Open the live demo</span>' +
        '</button>' +
        '<button type="button" class="bv-phone" data-act="demo:' + k + '@@phone" aria-label="Open ' + nm + ' on a phone">' +
          '<span class="bv-island"></span><img src="' + esc(base + a.shots.phone) + '" alt="" loading="lazy" decoding="async">' +
        '</button>' +
      '</div>' +
      (a.gallery ? '<div class="bv-gal">' + a.gallery.map(function (g) {
        return '<button type="button" data-act="demo:' + k + '@' + esc(g.view || '') + '"><span class="bv-g"><img src="' + esc(base + g.img) + '" alt="" loading="lazy" decoding="async"></span><b>' + esc(g.t) + '</b></button>';
      }).join('') + '</div>' : '') +
    '</div>';
  };

  /* ---------------------------------------------------------------- Beacon's phone screens, swipeable */
  UI.screens = function (a, o) {
    if (!a || !a.screens) return '';
    o = o || {};
    var base = o.base || '', k = esc(a.k);
    return '<div class="bs-rail" role="list">' + a.screens.map(function (s) {
      return '<button type="button" class="bs" role="listitem" data-act="demo:' + k + '@' + esc(s.view || '') + '"><span class="bs-ph"><img src="' + esc(base + s.img) + '" alt="" loading="lazy" decoding="async"></span><b>' + esc(s.t) + '</b></button>';
    }).join('') + '</div>';
  };

  /* ---------------------------------------------------------------- wire up */
  UI.mount = function (root) {
    Array.prototype.forEach.call((root || D).querySelectorAll('[data-ops]'), function (el) {
      if (!el.__ops) el.__ops = makeOps(el);
    });
  };
  /* "demo:beacon@answers@phone" -> { k: 'beacon', view: 'answers', phone: true } */
  UI.parseDemo = function (arg) {
    var p = String(arg || '').split('@');
    return { k: p[0], view: p[1] || '', phone: p[2] === 'phone' };
  };
  UI.withView = function (url, view) {
    if (!view) return url;
    return url + (url.indexOf('?') < 0 ? '?' : '&') + 'view=' + encodeURIComponent(view);
  };
})(window, document);
