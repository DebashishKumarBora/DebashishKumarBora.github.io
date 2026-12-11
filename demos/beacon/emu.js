/* Apps Script stand-in for the Beacon live demo. Built by Debashish Kumar Bora. */
/* Apps Script runtime emulator.
   Runs real Code.gs files in a browser (or Node) against in-memory services and
   fake web APIs. Nothing here reaches a real Google, Anthropic or monday.com
   account. Used only for the sample-data demos. */
(function (G) {
  "use strict";
  var CFG = G.__EMU_CONFIG || {};
  var EMU = G.__EMU = G.__EMU || {};
  EMU.cfg = CFG;
  EMU.log = [];
  EMU.mail = [];
  EMU.routes = EMU.routes || [];
  EMU.tz = CFG.tz || "America/Chicago";
  EMU.user = (CFG.user || "deb@example.com").toLowerCase();
  EMU.owner = (CFG.owner || EMU.user).toLowerCase();
  EMU.files = CFG.files || {};
  EMU.serviceUrl = CFG.serviceUrl || "https://script.google.com/macros/s/DEMO/exec";
  EMU.hooks = EMU.hooks || {};
  /* Google sign-in for every sample API: any refresh token gets a demo access token. */
  EMU.routes.push({ match: function (r) { return r.host === "oauth2.googleapis.com" || r.host === "www.googleapis.com" && /oauth2/.test(r.url); },
    handle: function () { return { code: 200, body: { access_token: "demo-access-token", expires_in: 3599, token_type: "Bearer", scope: "https://www.googleapis.com/auth/business.manage https://www.googleapis.com/auth/adwords" } }; } });

  /* ------------------------------------------------------------------ bytes */
  function utf8Encode(str) {
    str = String(str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var d = str.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function utf8Decode(bytes) {
    var out = "", i = 0;
    while (i < bytes.length) {
      var b = bytes[i++] & 255, c;
      if (b < 0x80) c = b;
      else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
      else if (b < 0xf0) { c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); }
      else { c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63); }
      if (c > 0xffff) { c -= 0x10000; out += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023)); }
      else out += String.fromCharCode(c);
    }
    return out;
  }
  function toBytes(v) {
    if (v === null || v === undefined) return [];
    if (typeof v === "string") return utf8Encode(v);
    if (v instanceof Blob_) return v._b.slice();
    if (v && typeof v.length === "number") { var a = []; for (var i = 0; i < v.length; i++) a.push(v[i] & 255); return a; }
    return utf8Encode(String(v));
  }
  function signed(bytes) { return bytes.map(function (b) { b &= 255; return b > 127 ? b - 256 : b; }); }
  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function b64enc(bytes) {
    var out = "", i;
    for (i = 0; i + 2 < bytes.length; i += 3) {
      var n = ((bytes[i] & 255) << 16) | ((bytes[i + 1] & 255) << 8) | (bytes[i + 2] & 255);
      out += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    var r = bytes.length - i;
    if (r === 1) { var n1 = (bytes[i] & 255) << 16; out += B64[n1 >> 18] + B64[(n1 >> 12) & 63] + "=="; }
    else if (r === 2) { var n2 = ((bytes[i] & 255) << 16) | ((bytes[i + 1] & 255) << 8); out += B64[n2 >> 18] + B64[(n2 >> 12) & 63] + B64[(n2 >> 6) & 63] + "="; }
    return out;
  }
  function b64dec(str) {
    str = String(str).replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
    var out = [], buf = 0, bits = 0;
    for (var i = 0; i < str.length; i++) {
      buf = (buf << 6) | B64.indexOf(str[i]); bits += 6;
      if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
    }
    return out;
  }
  EMU.bytes = { utf8Encode: utf8Encode, utf8Decode: utf8Decode, b64enc: b64enc, b64dec: b64dec, toBytes: toBytes };

  /* ------------------------------------------------------------------ hashes */
  function md5(bytes) {
    var K = [], S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    var msg = bytes.slice(), len = msg.length;
    msg.push(0x80); while (msg.length % 64 !== 56) msg.push(0);
    var bl = len * 8; for (i = 0; i < 8; i++) { msg.push(bl & 255); bl = Math.floor(bl / 256); }
    var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (var off = 0; off < msg.length; off += 64) {
      var M = []; for (i = 0; i < 16; i++) M[i] = msg[off + i * 4] | (msg[off + i * 4 + 1] << 8) | (msg[off + i * 4 + 2] << 16) | (msg[off + i * 4 + 3] << 24);
      var A = a0, Bv = b0, C = c0, D = d0;
      for (i = 0; i < 64; i++) {
        var F, g;
        if (i < 16) { F = (Bv & C) | (~Bv & D); g = i; }
        else if (i < 32) { F = (D & Bv) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = Bv ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (Bv | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) | 0; A = D; D = C; C = Bv;
        Bv = (Bv + ((F << S[i]) | (F >>> (32 - S[i])))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + Bv) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    var out = [];
    [a0, b0, c0, d0].forEach(function (w) { for (var j = 0; j < 4; j++) out.push((w >>> (8 * j)) & 255); });
    return out;
  }
  function sha1(bytes) {
    var msg = bytes.slice(), len = msg.length * 8, i, j;
    msg.push(0x80); while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(len / 4294967296), lo = len >>> 0;
    msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var h = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476, 0xc3d2e1f0 | 0];
    for (var off = 0; off < msg.length; off += 64) {
      var w = [];
      for (i = 0; i < 16; i++) w[i] = (msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3];
      for (i = 16; i < 80; i++) { var t = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]; w[i] = (t << 1) | (t >>> 31); }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4];
      for (i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; } else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc | 0; } else { f = b ^ c ^ d; k = 0xca62c1d6 | 0; }
        var tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) | 0;
        e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0; h[4] = (h[4] + e) | 0;
    }
    var out = []; for (i = 0; i < 5; i++) for (j = 3; j >= 0; j--) out.push((h[i] >>> (8 * j)) & 255);
    return out;
  }
  function sha256(bytes) {
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var msg = bytes.slice(), len = msg.length * 8, i, j;
    msg.push(0x80); while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(len / 4294967296), lo = len >>> 0;
    msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255, (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (var off = 0; off < msg.length; off += 64) {
      var w = [];
      for (i = 0; i < 16; i++) w[i] = (msg[off + 4 * i] << 24) | (msg[off + 4 * i + 1] << 16) | (msg[off + 4 * i + 2] << 8) | msg[off + 4 * i + 3];
      for (i = 16; i < 64; i++) {
        var s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
        var s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) | 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var out = []; for (i = 0; i < 8; i++) for (j = 3; j >= 0; j--) out.push((H[i] >>> (8 * j)) & 255);
    return out;
  }
  function hmac(hash, block, key, msg) {
    if (key.length > block) key = hash(key);
    var k = key.slice(); while (k.length < block) k.push(0);
    var ipad = k.map(function (b) { return b ^ 0x36; }), opad = k.map(function (b) { return b ^ 0x5c; });
    return hash(opad.concat(hash(ipad.concat(msg))));
  }
  EMU.hash = { md5: md5, sha1: sha1, sha256: sha256 };

  /* ------------------------------------------------------------------ Blob */
  function Blob_(bytes, type, name) { this._b = toBytes(bytes); this._t = type || "application/octet-stream"; this._n = name || null; }
  Blob_.prototype = {
    getDataAsString: function () { return utf8Decode(this._b); },
    getBytes: function () { return signed(this._b); },
    setBytes: function (b) { this._b = toBytes(b); return this; },
    setDataFromString: function (s) { this._b = utf8Encode(s); return this; },
    getContentType: function () { return this._t; },
    setContentType: function (t) { this._t = t; return this; },
    setContentTypeFromExtension: function () { return this; },
    getName: function () { return this._n; },
    setName: function (n) { this._n = n; return this; },
    copyBlob: function () { return new Blob_(this._b, this._t, this._n); },
    getAs: function (t) { return new Blob_(this._b, t, this._n); },
    getBlob: function () { return this; },
    isGoogleType: function () { return false; }
  };

  /* ------------------------------------------------------------------ dates */
  var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var dtfCache = {};
  function parts(date, tz) {
    tz = (tz === "GMT" || tz === "UTC" || tz === "Etc/GMT" || !tz) ? "UTC" : tz;
    var f = dtfCache[tz];
    if (!f) {
      try { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" }); }
      catch (e) { f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" }); }
      dtfCache[tz] = f;
    }
    var o = {};
    f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
    var y = +o.year, m = +o.month, d = +o.day, H = +o.hour % 24, M = +o.minute, S = +o.second;
    var asUtc = Date.UTC(y, m - 1, d, H, M, S);
    var off = Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
    return { y: y, m: m, d: d, H: H, M: M, S: S, ms: date.getTime() % 1000, wd: new Date(Date.UTC(y, m - 1, d)).getUTCDay(), off: off, tz: tz };
  }
  function pad(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }
  function offStr(off, colon) { var s = off < 0 ? "-" : "+"; off = Math.abs(off); return s + pad(Math.floor(off / 60), 2) + (colon ? ":" : "") + pad(off % 60, 2); }
  function tzAbbr(p) {
    if (p.tz === "UTC") return "GMT";
    var map = { "-360": "CST", "-300": p.tz.indexOf("Chicago") > -1 ? "CDT" : "EST", "-240": "EDT", "-420": p.tz.indexOf("Denver") > -1 || p.tz.indexOf("Phoenix") > -1 ? "MST" : "PDT", "-480": "PST", "330": "IST", "0": "GMT", "60": "BST" };
    return map[String(p.off)] || ("GMT" + offStr(p.off, true));
  }
  function formatDate(date, tz, fmt) {
    if (!(date instanceof Date)) date = new Date(date);
    if (isNaN(date.getTime())) throw new Error("Invalid argument: date");
    var p = parts(date, tz), out = "", i = 0;
    fmt = String(fmt);
    while (i < fmt.length) {
      var ch = fmt[i];
      if (ch === "'") {
        var j = fmt.indexOf("'", i + 1);
        if (j === i + 1) { out += "'"; i += 2; continue; }
        if (j < 0) j = fmt.length;
        out += fmt.slice(i + 1, j); i = j + 1; continue;
      }
      if (!/[A-Za-z]/.test(ch)) { out += ch; i++; continue; }
      var n = 1; while (fmt[i + n] === ch) n++;
      var tok = ch, v;
      switch (tok) {
        case "y": case "Y": v = n === 2 ? pad(p.y % 100, 2) : pad(p.y, n); break;
        case "M": case "L": v = n >= 4 ? MON[p.m - 1] : n === 3 ? MON[p.m - 1].slice(0, 3) : pad(p.m, n); break;
        case "d": v = pad(p.d, n); break;
        case "E": v = n >= 4 ? DAY[p.wd] : DAY[p.wd].slice(0, 3); break;
        case "u": v = String(p.wd === 0 ? 7 : p.wd); break;
        case "a": v = p.H < 12 ? "AM" : "PM"; break;
        case "H": v = pad(p.H, n); break;
        case "k": v = pad(p.H === 0 ? 24 : p.H, n); break;
        case "K": v = pad(p.H % 12, n); break;
        case "h": v = pad(p.H % 12 === 0 ? 12 : p.H % 12, n); break;
        case "m": v = pad(p.M, n); break;
        case "s": v = pad(p.S, n); break;
        case "S": v = pad(p.ms, 3).slice(0, n); break;
        case "z": v = n >= 4 ? (p.tz === "UTC" ? "Greenwich Mean Time" : tzAbbr(p)) : tzAbbr(p); break;
        case "Z": v = offStr(p.off, false); break;
        case "X": v = p.off === 0 ? "Z" : (n === 1 ? offStr(p.off, false).slice(0, 3) : offStr(p.off, n >= 3)); break;
        case "D": var st = Date.UTC(p.y, 0, 1); v = pad(Math.floor((Date.UTC(p.y, p.m - 1, p.d) - st) / 86400000) + 1, n); break;
        case "w": var j1 = new Date(Date.UTC(p.y, 0, 1)); v = String(Math.ceil(((Date.UTC(p.y, p.m - 1, p.d) - j1) / 86400000 + j1.getUTCDay() + 1) / 7)); break;
        case "G": v = "AD"; break;
        default: v = new Array(n + 1).join(ch);
      }
      out += v; i += n;
    }
    return out;
  }
  function parseDate(str, tz, fmt) {
    var m = String(str).match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) { var d0 = new Date(str); if (isNaN(d0)) throw new Error("Unparseable date: " + str); return d0; }
    var guess = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
    var p = parts(guess, tz);
    return new Date(guess.getTime() - p.off * 60000);
  }
  EMU.formatDate = formatDate;
  EMU.dateParts = parts;

  /* ------------------------------------------------------------------ Utilities */
  function uuid() {
    var b = [];
    for (var i = 0; i < 16; i++) b.push(Math.floor(Math.random() * 256));
    if (G.crypto && G.crypto.getRandomValues) { var u = new Uint8Array(16); G.crypto.getRandomValues(u); b = Array.prototype.slice.call(u); }
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = b.map(function (x) { return pad(x.toString(16), 2); }).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  }
  var DIGEST = { MD2: "MD5", MD5: "MD5", SHA_1: "SHA_1", SHA_256: "SHA_256", SHA_384: "SHA_256", SHA_512: "SHA_256" };
  function digestFn(alg) { alg = DIGEST[alg] || alg; return alg === "MD5" ? md5 : alg === "SHA_1" ? sha1 : sha256; }
  G.Utilities = {
    DigestAlgorithm: { MD2: "MD2", MD5: "MD5", SHA_1: "SHA_1", SHA_256: "SHA_256", SHA_384: "SHA_384", SHA_512: "SHA_512" },
    MacAlgorithm: { HMAC_MD5: "HMAC_MD5", HMAC_SHA_1: "HMAC_SHA_1", HMAC_SHA_256: "HMAC_SHA_256", HMAC_SHA_384: "HMAC_SHA_384", HMAC_SHA_512: "HMAC_SHA_512" },
    Charset: { UTF_8: "UTF_8", US_ASCII: "US_ASCII" },
    RsaAlgorithm: { RSA_SHA_1: "RSA_SHA_1", RSA_SHA_256: "RSA_SHA_256" },
    formatDate: formatDate,
    parseDate: parseDate,
    getUuid: uuid,
    sleep: function () {},
    newBlob: function (data, type, name) { return new Blob_(data, type, name); },
    base64Encode: function (d) { return b64enc(toBytes(d)); },
    base64EncodeWebSafe: function (d) { return b64enc(toBytes(d)).replace(/\+/g, "-").replace(/\//g, "_"); },
    base64Decode: function (s) { return signed(b64dec(s)); },
    base64DecodeWebSafe: function (s) { return signed(b64dec(s)); },
    computeDigest: function (alg, value) { return signed(digestFn(alg)(toBytes(value))); },
    computeHmacSha256Signature: function (value, key) { return signed(hmac(sha256, 64, toBytes(key), toBytes(value))); },
    computeHmacSignature: function (alg, value, key) {
      var f = /MD5/.test(alg) ? md5 : /SHA_1/.test(alg) ? sha1 : sha256;
      return signed(hmac(f, 64, toBytes(key), toBytes(value)));
    },
    computeRsaSha256Signature: function () { throw new Error("RSA signing is not available in the demo."); },
    formatString: function (tpl) {
      var args = [].slice.call(arguments, 1), i = 0;
      return String(tpl).replace(/%(-?\d*)(?:\.(\d+))?([sdif%])/g, function (m, w, prec, t) {
        if (t === "%") return "%";
        var v = args[i++];
        if (t === "d" || t === "i") v = String(Math.trunc(Number(v)));
        else if (t === "f") v = Number(v).toFixed(prec === undefined ? 6 : +prec);
        else v = String(v);
        return v;
      });
    },
    jsonParse: function (s) { return JSON.parse(s); },
    jsonStringify: function (o) { return JSON.stringify(o); },
    parseCsv: function (csv, delim) {
      delim = delim || ","; var rows = [], row = [], cur = "", q = false, s = String(csv);
      for (var i = 0; i < s.length; i++) {
        var c = s[i];
        if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
        else if (c === '"') q = true;
        else if (c === delim) { row.push(cur); cur = ""; }
        else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
        else cur += c;
      }
      if (cur !== "" || row.length) { row.push(cur); rows.push(row); }
      return rows;
    },
    zip: function (blobs, name) { return new Blob_([], "application/zip", name || "archive.zip"); },
    unzip: function () { return []; },
    gzip: function (b) { return b; },
    ungzip: function (b) { return b; }
  };

  /* ------------------------------------------------------------------ Logger */
  var logLines = [];
  G.Logger = {
    log: function (fmt) {
      var args = [].slice.call(arguments, 1), i = 0;
      var msg = typeof fmt === "string" ? fmt.replace(/%s/g, function () { return String(args[i++]); }) : (typeof fmt === "object" ? JSON.stringify(fmt) : String(fmt));
      logLines.push(msg); EMU.log.push(msg);
      if (logLines.length > 500) logLines.shift();
      return G.Logger;
    },
    getLog: function () { return logLines.join("\n"); },
    clear: function () { logLines = []; }
  };

  /* ------------------------------------------------------------------ Properties */
  function Props(seed) { this._s = {}; if (seed) for (var k in seed) this._s[k] = typeof seed[k] === "string" ? seed[k] : JSON.stringify(seed[k]); }
  Props.prototype = {
    getProperty: function (k) { return Object.prototype.hasOwnProperty.call(this._s, k) ? this._s[k] : null; },
    setProperty: function (k, v) {
      v = String(v);
      if (v.length > 9216) throw new Error("Argument too large: value");
      this._s[k] = v; return this;
    },
    setProperties: function (obj, deleteOthers) {
      if (deleteOthers) this._s = {};
      for (var k in obj) this.setProperty(k, obj[k]);
      return this;
    },
    getProperties: function () { var o = {}; for (var k in this._s) o[k] = this._s[k]; return o; },
    getKeys: function () { return Object.keys(this._s); },
    deleteProperty: function (k) { delete this._s[k]; return this; },
    deleteAllProperties: function () { this._s = {}; return this; }
  };
  var scriptProps = new Props(CFG.props), userProps = new Props(CFG.userProps), docProps = new Props();
  EMU.props = scriptProps;
  G.PropertiesService = {
    getScriptProperties: function () { return scriptProps; },
    getUserProperties: function () { return userProps; },
    getDocumentProperties: function () { return docProps; }
  };

  /* ------------------------------------------------------------------ Cache */
  function Cache() { this._s = {}; }
  Cache.prototype = {
    _live: function (k) { var e = this._s[k]; if (!e) return null; if (e.x < Date.now()) { delete this._s[k]; return null; } return e.v; },
    get: function (k) { return this._live(String(k)); },
    getAll: function (keys) { var o = {}, self = this; (keys || []).forEach(function (k) { var v = self._live(String(k)); if (v !== null) o[k] = v; }); return o; },
    put: function (k, v, ttl) {
      k = String(k); v = String(v);
      if (k.length > 250) throw new Error("Argument too large: key");
      if (v.length > 102400) throw new Error("Argument too large: value");
      ttl = Math.min(21600, Math.max(1, Number(ttl) || 600));
      this._s[k] = { v: v, x: Date.now() + ttl * 1000 };
    },
    putAll: function (obj, ttl) { for (var k in obj) this.put(k, obj[k], ttl); },
    remove: function (k) { delete this._s[String(k)]; },
    removeAll: function (keys) { var self = this; (keys || []).forEach(function (k) { delete self._s[String(k)]; }); }
  };
  var scriptCache = new Cache(), userCache = new Cache(), docCache = new Cache();
  G.CacheService = {
    getScriptCache: function () { return scriptCache; },
    getUserCache: function () { return userCache; },
    getDocumentCache: function () { return docCache; }
  };

  /* ------------------------------------------------------------------ Lock */
  function Lock() { this._h = false; }
  Lock.prototype = {
    tryLock: function () { this._h = true; return true; },
    waitLock: function () { this._h = true; },
    releaseLock: function () { this._h = false; },
    hasLock: function () { return this._h; }
  };
  G.LockService = { getScriptLock: function () { return new Lock(); }, getUserLock: function () { return new Lock(); }, getDocumentLock: function () { return new Lock(); } };

  /* ------------------------------------------------------------------ Session */
  function UserObj(e) { return { getEmail: function () { return e(); }, getUsername: function () { return e().split("@")[0]; }, getUserLoginId: function () { return e(); } }; }
  G.Session = {
    getActiveUser: function () { return UserObj(function () { return EMU.user; }); },
    getEffectiveUser: function () { return UserObj(function () { return EMU.owner; }); },
    getScriptTimeZone: function () { return EMU.tz; },
    getTimeZone: function () { return EMU.tz; },
    getActiveUserLocale: function () { return "en"; },
    getTemporaryActiveUserKey: function () { return "demo-user-key-" + EMU.user.replace(/[^a-z0-9]/g, ""); },
    getUser: function () { return UserObj(function () { return EMU.user; }); }
  };

  /* ------------------------------------------------------------------ HtmlService */
  function fileText(name) {
    var f = EMU.files[name];
    if (f === undefined) f = EMU.files[String(name).replace(/\.html$/, "")];
    if (f === undefined) throw new Error("No HTML file named " + name + " was found.");
    return f;
  }
  function HtmlOutput(html) { this._c = html || ""; this._title = ""; this._meta = []; this._xfo = "DEFAULT"; }
  HtmlOutput.prototype = {
    getContent: function () { return this._c; },
    setContent: function (c) { this._c = String(c); return this; },
    append: function (c) { this._c += String(c); return this; },
    appendUntrusted: function (c) { this._c += String(c).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); return this; },
    clear: function () { this._c = ""; return this; },
    setTitle: function (t) { this._title = String(t); return this; },
    getTitle: function () { return this._title; },
    addMetaTag: function (n, c) { this._meta.push({ name: n, content: c }); return this; },
    getMetaTags: function () { return this._meta.map(function (m) { return { getName: function () { return m.name; }, getContent: function () { return m.content; } }; }); },
    setXFrameOptionsMode: function (m) { this._xfo = m; return this; },
    setSandboxMode: function () { return this; },
    setFaviconUrl: function () { return this; },
    setWidth: function () { return this; }, setHeight: function () { return this; },
    getWidth: function () { return 0; }, getHeight: function () { return 0; },
    asTemplate: function () { return new HtmlTemplate(this._c); },
    getBlob: function () { return new Blob_(this._c, "text/html"); },
    getAs: function (t) { return new Blob_(this._c, t); }
  };
  function compileTemplate(src) {
    var code = "var __o=[];with(this){", re = /<\?(!?=)?([\s\S]*?)\?>/g, last = 0, m;
    while ((m = re.exec(src))) {
      code += "__o.push(" + JSON.stringify(src.slice(last, m.index)) + ");";
      var body = m[2].trim().replace(/;+\s*$/, "");
      if (m[1] === "=") code += "__o.push(__esc(" + body + "));";
      else if (m[1] === "!=") code += "__o.push(String(" + body + "));";
      else code += m[2] + "\n";
      last = re.lastIndex;
    }
    code += "__o.push(" + JSON.stringify(src.slice(last)) + ");}return __o.join('');";
    return new Function("__esc", code);
  }
  function escHtml(v) { return String(v === undefined || v === null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function HtmlTemplate(src) { Object.defineProperty(this, "_src", { value: src, enumerable: false }); }
  HtmlTemplate.prototype.evaluate = function () {
    var vars = {}, self = this;
    Object.keys(this).forEach(function (k) { vars[k] = self[k]; });
    var scope = new Proxy(vars, {
      has: function (t, k) { return k in t; },
      get: function (t, k) { return t[k]; }
    });
    return new HtmlOutput(compileTemplate(this._src).call(scope, escHtml));
  };
  HtmlTemplate.prototype.getRawContent = function () { return this._src; };
  HtmlTemplate.prototype.getCode = function () { return this._src; };
  G.HtmlService = {
    createHtmlOutputFromFile: function (n) { return new HtmlOutput(fileText(n)); },
    createHtmlOutput: function (h) { return new HtmlOutput(h && h.getDataAsString ? h.getDataAsString() : (h === undefined ? "" : String(h))); },
    createTemplateFromFile: function (n) { return new HtmlTemplate(fileText(n)); },
    createTemplate: function (h) { return new HtmlTemplate(h && h.getDataAsString ? h.getDataAsString() : String(h)); },
    getUserAgent: function () { return (G.navigator && G.navigator.userAgent) || "Mozilla/5.0"; },
    XFrameOptionsMode: { DEFAULT: "DEFAULT", ALLOWALL: "ALLOWALL" },
    SandboxMode: { IFRAME: "IFRAME", NATIVE: "NATIVE", EMULATED: "EMULATED" }
  };

  /* ------------------------------------------------------------------ ContentService */
  function TextOutput(t) { this._c = t || ""; this._m = "text/plain"; }
  TextOutput.prototype = {
    getContent: function () { return this._c; }, setContent: function (c) { this._c = String(c); return this; },
    append: function (c) { this._c += String(c); return this; }, clear: function () { this._c = ""; return this; },
    setMimeType: function (m) { this._m = m; return this; }, getMimeType: function () { return this._m; },
    downloadAsFile: function () { return this; }, getFileName: function () { return null; }
  };
  G.ContentService = {
    createTextOutput: function (t) { return new TextOutput(t === undefined ? "" : String(t)); },
    MimeType: { JSON: "application/json", TEXT: "text/plain", CSV: "text/csv", JAVASCRIPT: "application/javascript", XML: "text/xml", ATOM: "application/atom+xml", RSS: "application/rss+xml", ICAL: "text/calendar", VCARD: "text/vcard" }
  };

  /* ------------------------------------------------------------------ ScriptApp */
  var triggers = [];
  function TriggerBuilder(fn) { this._fn = fn; this._o = {}; }
  TriggerBuilder.prototype = {
    timeBased: function () { this._o.kind = "CLOCK"; return this; },
    everyHours: function (n) { this._o.everyHours = n; return this; }, everyMinutes: function (n) { this._o.everyMinutes = n; return this; },
    everyDays: function (n) { this._o.everyDays = n; return this; }, everyWeeks: function (n) { this._o.everyWeeks = n; return this; },
    atHour: function (h) { this._o.atHour = h; return this; }, nearMinute: function (m) { this._o.nearMinute = m; return this; },
    onWeekDay: function (d) { this._o.weekDay = d; return this; }, onMonthDay: function (d) { this._o.monthDay = d; return this; },
    inTimezone: function () { return this; }, after: function (ms) { this._o.after = ms; return this; }, at: function (d) { this._o.at = d; return this; },
    forSpreadsheet: function () { return this; }, onOpen: function () { return this; }, onEdit: function () { return this; }, onFormSubmit: function () { return this; },
    create: function () {
      var t = { id: uuid(), fn: this._fn, o: this._o }, api = {
        getHandlerFunction: function () { return t.fn; }, getUniqueId: function () { return t.id; },
        getTriggerSource: function () { return "CLOCK"; }, getEventType: function () { return "CLOCK"; }, getTriggerSourceId: function () { return null; }
      };
      api._t = t; triggers.push(api); return api;
    }
  };
  G.ScriptApp = {
    getService: function () { return { getUrl: function () { return EMU.serviceUrl; }, isEnabled: function () { return true; }, enable: function () {}, disable: function () {} }; },
    getProjectTriggers: function () { return triggers.slice(); },
    getUserTriggers: function () { return triggers.slice(); },
    newTrigger: function (fn) { return new TriggerBuilder(fn); },
    deleteTrigger: function (t) { triggers = triggers.filter(function (x) { return x !== t && (!t || !t.getUniqueId || x.getUniqueId() !== t.getUniqueId()); }); },
    getOAuthToken: function () { return "demo-oauth-token"; },
    getIdentityToken: function () { return "demo-identity-token"; },
    getScriptId: function () { return "demo-script-id"; },
    invalidateAuth: function () {},
    requireScopes: function () {}, requireAllScopes: function () {},
    getInstallationSource: function () { return "NONE"; },
    WeekDay: { MONDAY: "MONDAY", TUESDAY: "TUESDAY", WEDNESDAY: "WEDNESDAY", THURSDAY: "THURSDAY", FRIDAY: "FRIDAY", SATURDAY: "SATURDAY", SUNDAY: "SUNDAY" },
    EventType: { CLOCK: "CLOCK", ON_OPEN: "ON_OPEN", ON_EDIT: "ON_EDIT", ON_FORM_SUBMIT: "ON_FORM_SUBMIT" },
    TriggerSource: { CLOCK: "CLOCK", SPREADSHEETS: "SPREADSHEETS" },
    AuthMode: { FULL: "FULL", LIMITED: "LIMITED", NONE: "NONE" },
    AuthorizationStatus: { REQUIRED: "REQUIRED", NOT_REQUIRED: "NOT_REQUIRED" },
    getAuthorizationInfo: function () { return { getAuthorizationStatus: function () { return "NOT_REQUIRED"; }, getAuthorizationUrl: function () { return null; } }; }
  };

  /* ------------------------------------------------------------------ UrlFetchApp */
  function formEncode(o) {
    return Object.keys(o).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&");
  }
  function Response(code, body, headers) {
    this._code = code; this._headers = headers || {};
    this._bytes = typeof body === "string" ? null : toBytes(body);
    this._text = typeof body === "string" ? body : null;
  }
  Response.prototype = {
    getResponseCode: function () { return this._code; },
    getContentText: function () { return this._text !== null ? this._text : utf8Decode(this._bytes); },
    getContent: function () { return signed(this._bytes || utf8Encode(this._text)); },
    getBlob: function () { return new Blob_(this._bytes || utf8Encode(this._text), this._headers["Content-Type"] || "application/octet-stream"); },
    getAs: function (t) { return this.getBlob().getAs(t); },
    getHeaders: function () { return this._headers; },
    getAllHeaders: function () { return this._headers; }
  };
  function route(url, params) {
    params = params || {};
    var req = {
      url: String(url), method: String(params.method || "get").toUpperCase(), headers: params.headers || {},
      payload: params.payload, contentType: params.contentType || "", raw: params
    };
    if (req.payload && typeof req.payload === "object" && !(req.payload instanceof Blob_) && !Array.isArray(req.payload)) {
      req.form = req.payload; req.body = formEncode(req.payload);
    } else req.body = req.payload === undefined ? "" : (req.payload instanceof Blob_ ? req.payload.getDataAsString() : String(req.payload));
    try { req.json = req.body && /^\s*[\[{]/.test(req.body) ? JSON.parse(req.body) : null; } catch (e) { req.json = null; }
    var hostM = req.url.match(/^https?:\/\/([^\/?#]+)/); req.host = hostM ? hostM[1].toLowerCase() : "";
    var res = null;
    for (var i = 0; i < EMU.routes.length && !res; i++) {
      var r = EMU.routes[i];
      if (typeof r.match === "function" ? r.match(req) : r.match.test(req.url)) res = r.handle(req);
    }
    if (!res) res = { code: 404, body: JSON.stringify({ error: { code: 404, message: "Not available in the demo: " + req.host } }) };
    var body = res.body === undefined ? "" : (typeof res.body === "string" || Array.isArray(res.body) || res.body instanceof Blob_ ? res.body : JSON.stringify(res.body));
    var headers = res.headers || { "Content-Type": res.contentType || "application/json; charset=UTF-8" };
    var out = new Response(res.code || 200, body instanceof Blob_ ? body._b : body, headers);
    EMU.fetchCount = (EMU.fetchCount || 0) + 1;
    if (EMU.hooks.fetch) try { EMU.hooks.fetch(req, out); } catch (e) {}
    if (out._code >= 400 && !params.muteHttpExceptions) {
      throw new Error("Request failed for " + req.url.replace(/^(https?:\/\/[^\/]+).*$/, "$1") + " returned code " + out._code + ". Truncated server response: " + out.getContentText().slice(0, 300) + " (use muteHttpExceptions option to examine full response)");
    }
    return out;
  }
  G.UrlFetchApp = {
    fetch: function (url, params) { return route(url, params); },
    fetchAll: function (reqs) {
      return (reqs || []).map(function (r) {
        if (typeof r === "string") return route(r, {});
        var p = {}; for (var k in r) if (k !== "url") p[k] = r[k];
        return route(r.url, p);
      });
    },
    getRequest: function (url, params) { return { url: url, method: (params && params.method) || "get", headers: (params && params.headers) || {}, payload: params && params.payload }; }
  };

  /* ------------------------------------------------------------------ Mail */
  function sendMail(a, b, c, d) {
    var m = typeof a === "object" ? a : { to: a, subject: b, body: c, options: d };
    m.at = Date.now(); EMU.mail.push(m);
    if (EMU.hooks.mail) try { EMU.hooks.mail(m); } catch (e) {}
  }
  G.MailApp = { sendEmail: sendMail, getRemainingDailyQuota: function () { return 100; } };
  G.GmailApp = { sendEmail: sendMail, createDraft: function () { return { getId: function () { return "draft"; } }; }, getAliases: function () { return []; } };

  /* ------------------------------------------------------------------ Drive */
  var drive = { items: {}, seq: 1000 };
  function newId(prefix) { drive.seq++; return (prefix || "1demo") + drive.seq + "x" + Math.random().toString(36).slice(2, 10); }
  function Iter(list) { var i = 0; return { hasNext: function () { return i < list.length; }, next: function () { if (i >= list.length) throw new Error("No more items"); return list[i++]; }, getContinuationToken: function () { return null; } }; }
  function DFile(rec) { this._r = rec; }
  DFile.prototype = {
    getId: function () { return this._r.id; }, getName: function () { return this._r.name; },
    setName: function (n) { this._r.name = n; return this; },
    getUrl: function () { return "https://drive.google.com/file/d/" + this._r.id + "/view"; },
    getDownloadUrl: function () { return this.getUrl(); },
    getBlob: function () { return new Blob_(this._r.bytes, this._r.mime, this._r.name); },
    getAs: function (t) { return new Blob_(this._r.bytes, t, this._r.name); },
    setContent: function (c) { this._r.bytes = toBytes(c); this._r.updated = new Date(); return this; },
    getMimeType: function () { return this._r.mime; },
    getSize: function () { return this._r.bytes.length; },
    setTrashed: function (t) { this._r.trashed = !!t; return this; }, isTrashed: function () { return !!this._r.trashed; },
    moveTo: function (f) { this._r.parent = f.getId(); return this; },
    makeCopy: function (name, folder) { var r = { id: newId(), name: name || this._r.name, mime: this._r.mime, bytes: this._r.bytes.slice(), parent: folder ? folder.getId() : this._r.parent, created: new Date(), updated: new Date(), kind: "file" }; drive.items[r.id] = r; return new DFile(r); },
    getLastUpdated: function () { return this._r.updated; }, getDateCreated: function () { return this._r.created; },
    setSharing: function () { return this; }, addEditor: function () { return this; }, addViewer: function () { return this; },
    removeEditor: function () { return this; }, getEditors: function () { return []; }, getViewers: function () { return []; },
    getOwner: function () { return UserObj(function () { return EMU.owner; }); },
    getParents: function () { var p = drive.items[this._r.parent]; return Iter(p ? [new DFolder(p)] : []); },
    setDescription: function () { return this; }, getDescription: function () { return ""; },
    setStarred: function () { return this; }
  };
  function DFolder(rec) { this._r = rec; }
  function childrenOf(id, kind) { return Object.keys(drive.items).map(function (k) { return drive.items[k]; }).filter(function (r) { return r.parent === id && r.kind === kind && !r.trashed; }); }
  DFolder.prototype = {
    getId: function () { return this._r.id; }, getName: function () { return this._r.name; },
    setName: function (n) { this._r.name = n; return this; },
    getUrl: function () { return "https://drive.google.com/drive/folders/" + this._r.id; },
    createFile: function (a, b, c) { return createFile(a, b, c, this._r.id); },
    createFolder: function (n) { return createFolder(n, this._r.id); },
    getFiles: function () { return Iter(childrenOf(this._r.id, "file").map(function (r) { return new DFile(r); })); },
    getFilesByName: function (n) { return Iter(childrenOf(this._r.id, "file").filter(function (r) { return r.name === n; }).map(function (r) { return new DFile(r); })); },
    getFolders: function () { return Iter(childrenOf(this._r.id, "folder").map(function (r) { return new DFolder(r); })); },
    getFoldersByName: function (n) { return Iter(childrenOf(this._r.id, "folder").filter(function (r) { return r.name === n; }).map(function (r) { return new DFolder(r); })); },
    searchFiles: function () { return this.getFiles(); },
    setTrashed: function (t) { this._r.trashed = !!t; return this; }, isTrashed: function () { return !!this._r.trashed; },
    setSharing: function () { return this; }, addEditor: function () { return this; }, addViewer: function () { return this; },
    moveTo: function (f) { this._r.parent = f.getId(); return this; }, getParents: function () { return Iter([]); },
    addFile: function () { return this; }, removeFile: function () { return this; }, setDescription: function () { return this; }
  };
  var ROOT = { id: "root-demo", name: "My Drive", kind: "folder", parent: null };
  drive.items[ROOT.id] = ROOT;
  function createFile(a, b, c, parent) {
    var name, bytes, mime;
    if (a instanceof Blob_) { name = a.getName() || "Untitled"; bytes = a._b.slice(); mime = a.getContentType(); }
    else { name = String(a); bytes = toBytes(b === undefined ? "" : b); mime = c || "text/plain"; }
    var r = { id: newId(), name: name, mime: mime, bytes: bytes, parent: parent || ROOT.id, created: new Date(), updated: new Date(), kind: "file" };
    drive.items[r.id] = r; return new DFile(r);
  }
  function createFolder(name, parent) {
    var r = { id: newId("0demo"), name: String(name), kind: "folder", parent: parent || ROOT.id, created: new Date() };
    drive.items[r.id] = r; return new DFolder(r);
  }
  function getItem(id, kind) {
    var r = drive.items[String(id)];
    if (!r || r.trashed || (kind && r.kind !== kind)) throw new Error("No item with the given ID could be found. Possibly because you have not edited this item or you do not have permission to access it.");
    return r;
  }
  G.DriveApp = {
    getRootFolder: function () { return new DFolder(ROOT); },
    createFile: function (a, b, c) { return createFile(a, b, c, ROOT.id); },
    createFolder: function (n) { return createFolder(n, ROOT.id); },
    getFileById: function (id) { return new DFile(getItem(id, "file")); },
    getFolderById: function (id) { return new DFolder(getItem(id, "folder")); },
    getFilesByName: function (n) { return Iter(Object.keys(drive.items).map(function (k) { return drive.items[k]; }).filter(function (r) { return r.kind === "file" && r.name === n && !r.trashed; }).map(function (r) { return new DFile(r); })); },
    getFoldersByName: function (n) { return Iter(Object.keys(drive.items).map(function (k) { return drive.items[k]; }).filter(function (r) { return r.kind === "folder" && r.name === n && !r.trashed; }).map(function (r) { return new DFolder(r); })); },
    getFiles: function () { return Iter(Object.keys(drive.items).map(function (k) { return drive.items[k]; }).filter(function (r) { return r.kind === "file" && !r.trashed; }).map(function (r) { return new DFile(r); })); },
    searchFiles: function () { return G.DriveApp.getFiles(); },
    getStorageUsed: function () { return 0; }, getStorageLimit: function () { return 1e10; },
    Access: { ANYONE: "ANYONE", ANYONE_WITH_LINK: "ANYONE_WITH_LINK", DOMAIN: "DOMAIN", DOMAIN_WITH_LINK: "DOMAIN_WITH_LINK", PRIVATE: "PRIVATE" },
    Permission: { VIEW: "VIEW", EDIT: "EDIT", COMMENT: "COMMENT", NONE: "NONE", OWNER: "OWNER" }
  };
  EMU.drive = drive;
  G.MimeType = {
    PLAIN_TEXT: "text/plain", HTML: "text/html", CSV: "text/csv", JAVASCRIPT: "application/javascript", JSON: "application/json",
    PDF: "application/pdf", PNG: "image/png", JPEG: "image/jpeg", GIF: "image/gif", SVG: "image/svg+xml", ZIP: "application/zip",
    GOOGLE_SHEETS: "application/vnd.google-apps.spreadsheet", GOOGLE_DOCS: "application/vnd.google-apps.document",
    GOOGLE_SLIDES: "application/vnd.google-apps.presentation", FOLDER: "application/vnd.google-apps.folder",
    MICROSOFT_EXCEL: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", MICROSOFT_WORD: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  };

  /* ------------------------------------------------------------------ Sheets */
  function Range(sheet, r, c, nr, nc) { this._s = sheet; this._r = r; this._c = c; this._nr = nr; this._nc = nc; }
  function chain() { return this; }
  Range.prototype = {
    getValues: function () {
      var out = [];
      for (var i = 0; i < this._nr; i++) { var row = []; for (var j = 0; j < this._nc; j++) { var R = this._s._d[this._r - 1 + i]; var v = R ? R[this._c - 1 + j] : undefined; row.push(v === undefined || v === null ? "" : v); } out.push(row); }
      return out;
    },
    getDisplayValues: function () { return this.getValues().map(function (r) { return r.map(function (v) { return v instanceof Date ? formatDate(v, EMU.tz, "M/d/yyyy") : String(v); }); }); },
    getValue: function () { return this.getValues()[0][0]; },
    getDisplayValue: function () { return this.getDisplayValues()[0][0]; },
    setValues: function (vals) {
      for (var i = 0; i < vals.length; i++) { var R = this._s._d[this._r - 1 + i] || (this._s._d[this._r - 1 + i] = []); for (var j = 0; j < vals[i].length; j++) R[this._c - 1 + j] = vals[i][j]; }
      return this;
    },
    setValue: function (v) { var R = this._s._d[this._r - 1] || (this._s._d[this._r - 1] = []); R[this._c - 1] = v; return this; },
    clear: function () { for (var i = 0; i < this._nr; i++) { var R = this._s._d[this._r - 1 + i]; if (R) for (var j = 0; j < this._nc; j++) R[this._c - 1 + j] = ""; } return this; },
    getNumRows: function () { return this._nr; }, getNumColumns: function () { return this._nc; },
    getRow: function () { return this._r; }, getColumn: function () { return this._c; },
    getLastRow: function () { return this._r + this._nr - 1; }, getLastColumn: function () { return this._c + this._nc - 1; },
    getA1Notation: function () { return "A1"; }, getSheet: function () { return this._s; }
  };
  ["clearContent", "clearFormat", "setFontWeight", "setFontWeights", "setBackground", "setBackgrounds", "setFontColor", "setFontColors", "setNumberFormat", "setNumberFormats", "setHorizontalAlignment", "setVerticalAlignment", "setWrap", "setFontSize", "setFontFamily", "setBorder", "merge", "breakApart", "setNote", "setDataValidation", "activate", "sort", "setFormula", "setFormulas", "setRichTextValue", "setWrapStrategy", "setFontStyle", "setFontLine", "applyRowBanding", "createFilter", "protect", "insertCheckboxes"].forEach(function (k) { Range.prototype[k] = chain; });
  Range.prototype.clearContent = Range.prototype.clear;
  function Sheet(ss, name) { this._ss = ss; this._n = name; this._d = []; this._id = Math.floor(Math.random() * 1e9); }
  Sheet.prototype = {
    getName: function () { return this._n; }, setName: function (n) { this._n = n; return this; },
    getSheetId: function () { return this._id; }, getParent: function () { return this._ss; },
    getLastRow: function () { for (var i = this._d.length - 1; i >= 0; i--) { var r = this._d[i]; if (r && r.some(function (v) { return v !== "" && v !== undefined && v !== null; })) return i + 1; } return 0; },
    getLastColumn: function () { var m = 0; this._d.forEach(function (r) { if (r) for (var j = r.length - 1; j >= 0; j--) if (r[j] !== "" && r[j] !== undefined && r[j] !== null) { m = Math.max(m, j + 1); break; } }); return m; },
    getMaxRows: function () { return Math.max(1000, this._d.length); }, getMaxColumns: function () { return 26; },
    getRange: function (a, b, c, d) {
      if (typeof a === "string") {
        var m = a.replace(/^.*!/, "").match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i);
        if (!m) return new Range(this, 1, 1, 1, 1);
        var col = function (s) { var n = 0; s = s.toUpperCase(); for (var i = 0; i < s.length; i++) n = n * 26 + s.charCodeAt(i) - 64; return n; };
        var r1 = +m[2], c1 = col(m[1]), r2 = m[4] ? +m[4] : r1, c2 = m[3] ? col(m[3]) : c1;
        return new Range(this, r1, c1, r2 - r1 + 1, c2 - c1 + 1);
      }
      return new Range(this, a, b, c || 1, d || 1);
    },
    getDataRange: function () { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); },
    appendRow: function (row) { this._d[this.getLastRow()] = row.slice(); return this; },
    clear: function () { this._d = []; return this; }, clearContents: function () { this._d = []; return this; },
    deleteRows: function (start, n) { this._d.splice(start - 1, n || 1); return this; },
    deleteRow: function (r) { this._d.splice(r - 1, 1); return this; },
    insertRowsBefore: function (r, n) { var args = [r - 1, 0]; for (var i = 0; i < n; i++) args.push([]); [].splice.apply(this._d, args); return this; },
    insertRowBefore: function (r) { return this.insertRowsBefore(r, 1); }, insertRowAfter: function (r) { return this.insertRowsBefore(r + 1, 1); },
    getFrozenRows: function () { return 0; }, activate: function () { return this; }, getSheetName: function () { return this._n; }
  };
  ["setFrozenRows", "setFrozenColumns", "autoResizeColumns", "autoResizeColumn", "setColumnWidth", "setColumnWidths", "setRowHeight", "hideSheet", "showSheet", "setTabColor", "sort", "insertColumns", "deleteColumns", "hideColumns", "showColumns", "setConditionalFormatRules", "protect", "getCharts", "insertChart", "removeChart", "clearFormats", "setHiddenGridlines"].forEach(function (k) { Sheet.prototype[k] = chain; });
  function Spreadsheet(name) { this._id = newId("1sheet"); this._n = name; this._sheets = [new Sheet(this, "Sheet1")]; }
  Spreadsheet.prototype = {
    getId: function () { return this._id; }, getName: function () { return this._n; }, rename: function (n) { this._n = n; return this; },
    getUrl: function () { return "https://docs.google.com/spreadsheets/d/" + this._id + "/edit"; },
    getSheets: function () { return this._sheets.slice(); },
    getSheetByName: function (n) { return this._sheets.filter(function (s) { return s.getName() === n; })[0] || null; },
    insertSheet: function (n) { var s = new Sheet(this, n || ("Sheet" + (this._sheets.length + 1))); this._sheets.push(s); return s; },
    deleteSheet: function (s) { this._sheets = this._sheets.filter(function (x) { return x !== s; }); return this; },
    getActiveSheet: function () { return this._sheets[0]; }, getSheetById: function (id) { return this._sheets.filter(function (s) { return s.getSheetId() === id; })[0] || null; },
    setSpreadsheetTimeZone: chain, getSpreadsheetTimeZone: function () { return EMU.tz; }, addEditor: chain, addViewer: chain, toast: chain,
    getRange: function (a) { return this._sheets[0].getRange(a); }, getOwner: function () { return UserObj(function () { return EMU.owner; }); }
  };
  var sheets = {};
  EMU.sheets = sheets;
  EMU.addSheet = function (id, name, tabs) {
    var ss = new Spreadsheet(name); ss._id = id; ss._sheets = [];
    Object.keys(tabs || {}).forEach(function (t) { var sh = ss.insertSheet(t); sh._d = tabs[t].map(function (r) { return r.slice(); }); });
    if (!ss._sheets.length) ss.insertSheet("Sheet1");
    sheets[id] = ss;
    drive.items[id] = { id: id, name: name, kind: "file", mime: G.MimeType.GOOGLE_SHEETS, bytes: [], parent: ROOT.id, created: new Date(), updated: new Date() };
    return ss;
  };
  G.SpreadsheetApp = {
    create: function (name) {
      var ss = new Spreadsheet(name); sheets[ss.getId()] = ss;
      drive.items[ss.getId()] = { id: ss.getId(), name: name, kind: "file", mime: G.MimeType.GOOGLE_SHEETS, bytes: [], parent: ROOT.id, created: new Date(), updated: new Date() };
      return ss;
    },
    openById: function (id) { var s = sheets[String(id)]; if (!s) throw new Error("Unexpected error while getting the method or property openById on object SpreadsheetApp."); return s; },
    openByUrl: function (u) { var m = String(u).match(/\/d\/([^\/]+)/); return G.SpreadsheetApp.openById(m ? m[1] : u); },
    open: function (f) { return G.SpreadsheetApp.openById(f.getId()); },
    getActiveSpreadsheet: function () { return null; }, getActive: function () { return null; },
    flush: function () {}, getUi: function () { throw new Error("Cannot call SpreadsheetApp.getUi() from this context."); },
    BorderStyle: {}, WrapStrategy: { WRAP: "WRAP", CLIP: "CLIP", OVERFLOW: "OVERFLOW" }, newRichTextValue: function () { return { setText: chain, setLinkUrl: chain, build: function () { return {}; } }; },
    newConditionalFormatRule: function () { var b = { whenTextEqualTo: chain, whenNumberGreaterThan: chain, whenNumberLessThan: chain, setBackground: chain, setFontColor: chain, setRanges: chain, build: function () { return {}; } }; return b; },
    newDataValidation: function () { return { requireValueInList: chain, requireCheckbox: chain, setAllowInvalid: chain, build: function () { return {}; } }; }
  };

  /* ------------------------------------------------------------------ Docs */
  function DocEl(kind, text) { this._k = kind; this._t = text || ""; }
  ["setHeading", "setBold", "setItalic", "setFontSize", "setForegroundColor", "setBackgroundColor", "setAttributes", "setLinkUrl", "setFontFamily", "setAlignment", "setSpacingAfter", "setSpacingBefore", "setLineSpacing", "setIndentStart", "setGlyphType", "setNestingLevel", "setUnderline", "editAsText", "setWidth", "setColumnWidth", "setBorderWidth", "setBorderColor", "setPaddingTop", "setPaddingBottom"].forEach(function (k) { DocEl.prototype[k] = chain; });
  DocEl.prototype.getText = function () { return this._t; };
  DocEl.prototype.setText = function (t) { this._t = t; return this; };
  DocEl.prototype.appendText = function (t) { this._t += t; return this; };
  DocEl.prototype.getRow = function () { return new DocEl("row"); };
  DocEl.prototype.getCell = function () { return new DocEl("cell"); };
  DocEl.prototype.appendTableRow = function () { return new DocEl("row"); };
  DocEl.prototype.appendTableCell = function () { return new DocEl("cell"); };
  DocEl.prototype.getNumRows = function () { return 0; };
  function Body() { this._c = []; }
  Body.prototype = {
    appendParagraph: function (t) { var e = new DocEl("p", t); this._c.push(e); return e; },
    insertParagraph: function (i, t) { var e = new DocEl("p", t); this._c.splice(i, 0, e); return e; },
    appendListItem: function (t) { var e = new DocEl("li", t); this._c.push(e); return e; },
    appendTable: function () { var e = new DocEl("table"); this._c.push(e); return e; },
    appendHorizontalRule: function () { return new DocEl("hr"); }, appendPageBreak: function () { return new DocEl("br"); },
    appendImage: function () { return new DocEl("img"); }, clear: function () { this._c = []; return this; },
    getText: function () { return this._c.map(function (e) { return e._t; }).join("\n"); }, setText: function (t) { this._c = [new DocEl("p", t)]; return this; },
    editAsText: function () { return new DocEl("text"); }, getParagraphs: function () { return this._c.filter(function (e) { return e._k === "p"; }); },
    setMarginTop: chain, setMarginBottom: chain, setMarginLeft: chain, setMarginRight: chain, getNumChildren: function () { return this._c.length; },
    getChild: function (i) { return this._c[i] || new DocEl("p"); }, removeChild: chain, setAttributes: chain
  };
  function Doc(name) { this._id = newId("1doc"); this._n = name; this._b = new Body(); }
  Doc.prototype = {
    getId: function () { return this._id; }, getName: function () { return this._n; }, setName: function (n) { this._n = n; return this; },
    getUrl: function () { return "https://docs.google.com/document/d/" + this._id + "/edit"; },
    getBody: function () { return this._b; }, saveAndClose: chain, addEditor: chain, addViewer: chain,
    getAs: function (t) { return new Blob_(this._b.getText(), t, this._n); }, getBlob: function () { return new Blob_(this._b.getText(), "text/plain", this._n); }
  };
  G.DocumentApp = {
    create: function (n) { var d = new Doc(n); drive.items[d.getId()] = { id: d.getId(), name: n, kind: "file", mime: G.MimeType.GOOGLE_DOCS, bytes: [], parent: ROOT.id, created: new Date(), updated: new Date() }; return d; },
    openById: function () { return new Doc("Document"); }, openByUrl: function () { return new Doc("Document"); },
    getActiveDocument: function () { return null; },
    ParagraphHeading: { TITLE: "TITLE", SUBTITLE: "SUBTITLE", HEADING1: "HEADING1", HEADING2: "HEADING2", HEADING3: "HEADING3", HEADING4: "HEADING4", HEADING5: "HEADING5", HEADING6: "HEADING6", NORMAL: "NORMAL" },
    Attribute: { BOLD: "BOLD", ITALIC: "ITALIC", FONT_SIZE: "FONT_SIZE", FOREGROUND_COLOR: "FOREGROUND_COLOR", BACKGROUND_COLOR: "BACKGROUND_COLOR", FONT_FAMILY: "FONT_FAMILY", LINK_URL: "LINK_URL", HORIZONTAL_ALIGNMENT: "HORIZONTAL_ALIGNMENT", SPACING_AFTER: "SPACING_AFTER", SPACING_BEFORE: "SPACING_BEFORE", LINE_SPACING: "LINE_SPACING", BORDER_WIDTH: "BORDER_WIDTH", BORDER_COLOR: "BORDER_COLOR", PADDING_TOP: "PADDING_TOP", PADDING_BOTTOM: "PADDING_BOTTOM", PADDING_LEFT: "PADDING_LEFT", PADDING_RIGHT: "PADDING_RIGHT" },
    HorizontalAlignment: { LEFT: "LEFT", CENTER: "CENTER", RIGHT: "RIGHT", JUSTIFY: "JUSTIFY" },
    GlyphType: { BULLET: "BULLET", NUMBER: "NUMBER", HOLLOW_BULLET: "HOLLOW_BULLET", SQUARE_BULLET: "SQUARE_BULLET" }
  };

  /* ------------------------------------------------------------------ Maps */
  function hashNum(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  G.Maps = {
    newGeocoder: function () {
      var g = { setBounds: function () { return g; }, setRegion: function () { return g; }, setLanguage: function () { return g; },
        geocode: function (addr) {
          var a = hashNum(addr), b = hashNum(addr + "x");
          return { status: "OK", results: [{ formatted_address: String(addr), geometry: { location: { lat: 44.9 + (a - 0.5) * 0.3, lng: -93.25 + (b - 0.5) * 0.4 } }, address_components: [], place_id: "demo-" + Math.floor(a * 1e9) }] };
        },
        reverseGeocode: function () { return { status: "OK", results: [] }; } };
      return g;
    },
    newDirectionFinder: function () { var d = { setOrigin: function () { return d; }, setDestination: function () { return d; }, setMode: function () { return d; }, getDirections: function () { return { routes: [] }; } }; return d; },
    newStaticMap: function () { var s = { setSize: function () { return s; }, setCenter: function () { return s; }, addMarker: function () { return s; }, setZoom: function () { return s; }, getMapUrl: function () { return ""; }, getBlob: function () { return new Blob_([], "image/png"); } }; return s; },
    DirectionFinder: { Mode: { DRIVING: "driving", WALKING: "walking" } }
  };

  /* ------------------------------------------------------------------ misc */
  G.Browser = undefined;
  G.CardService = undefined;
  EMU.hashNum = hashNum;
  EMU.Blob = Blob_;
  EMU.formEncode = formEncode;

  /* Runs a server function the way google.script.run does: JSON in, JSON out. */
  EMU.call = function (fn, argsJson) {
    var f = G[fn];
    if (typeof f !== "function") {
      try { f = (0, eval)(fn); } catch (e) { f = null; }
    }
    if (typeof f !== "function" || /_$/.test(fn)) return JSON.stringify({ __err: "Script function not found: " + fn });
    var args = argsJson ? JSON.parse(argsJson) : [];
    try {
      var out = f.apply(G, args);
      if (out && typeof out === "object" && typeof out.getContent === "function" && typeof out.setTitle === "function") out = null;
      return JSON.stringify({ ok: out === undefined ? null : out });
    } catch (e) {
      if (EMU.hooks.error) try { EMU.hooks.error(fn, e); } catch (x) {}
      return JSON.stringify({ __err: (e && e.message) ? e.message : String(e) });
    }
  };
  /* Runs doGet with URL parameters and returns the page and title. */
  EMU.page = function (params) {
    var p = params || {};
    var e = { parameter: p, parameters: {}, queryString: Object.keys(p).map(function (k) { return k + "=" + encodeURIComponent(p[k]); }).join("&"), contextPath: "", contentLength: -1 };
    Object.keys(p).forEach(function (k) { e.parameters[k] = [p[k]]; });
    var out = G.doGet(e);
    if (out && typeof out.getContent === "function") return { html: out.getContent(), title: out.getTitle ? out.getTitle() : "", kind: out.setMimeType ? "text" : "html" };
    return { html: String(out || ""), title: "", kind: "html" };
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
