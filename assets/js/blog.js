/* Perilaku blog: iklan (assets/data/blog-ads.json), pencarian + muat lebih banyak, bagikan, progress baca. */
(function () {
  "use strict";
  var root = document.body.getAttribute("data-root") || "";
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return MAP[c]; }); };

  /* ---------- Iklan ---------- */
  var slots = $$("[data-ad-slot]");
  if (slots.length) {
    fetch(root + "assets/data/blog-ads.json").then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { renderAds(d); }).catch(function () { slots.forEach(function (e) { e.remove(); }); });
  }
  function isLive(a) {
    var t = new Date().toISOString().slice(0, 10);
    return a.active !== false && (!a.start || a.start <= t) && (!a.end || a.end >= t);
  }
  function adUrl(u, id) {
    if (/^https?:/.test(u)) return u;
    var p = u.split("#");
    return root + p[0] + (p[0].indexOf("?") > -1 ? "&" : "?") + "utm_source=blog&utm_medium=iklan&utm_campaign=" + encodeURIComponent(id) + (p[1] ? "#" + p[1] : "");
  }
  function renderAds(d) {
    var live = (d.ads || []).filter(isLive), used = {};
    slots.forEach(function (el) {
      var slot = el.getAttribute("data-ad-slot"), id = el.getAttribute("data-ad"), ad = null;
      if (id) ad = live.filter(function (a) { return a.id === id; })[0];
      if (!ad) {
        var pool = live.filter(function (a) { return (a.slots || []).indexOf(slot) > -1; });
        var fresh = pool.filter(function (a) { return !used[a.id]; });
        var pick = fresh.length ? fresh : pool;
        ad = pick[Math.floor(Math.random() * pick.length)];
      }
      if (!ad) { el.remove(); return; }
      used[ad.id] = 1;
      var ext = /^https?:/.test(ad.url);
      el.innerHTML = '<a class="ad ad--' + esc(ad.style || "wine") + '" href="' + esc(adUrl(ad.url, ad.id)) + '"' + (ext ? ' target="_blank" rel="sponsored noopener"' : "") + ' data-ad-id="' + esc(ad.id) + '">' +
        (ad.image ? '<img src="' + esc(root + ad.image) + '" alt="" loading="lazy">' : "") +
        '<span class="ad__label">' + esc(d.label || "Iklan") + "</span><strong>" + esc(ad.title) + "</strong><span>" + esc(ad.text) + '</span><span class="ad__btn">' + esc(ad.cta) + "</span></a>";
      el.hidden = false;
    });
  }

  /* ---------- Daftar artikel: cari + muat lebih banyak ---------- */
  var grid = document.querySelector("[data-post-grid]");
  if (grid) {
    var PER = 9, shown = PER, cards = $$(".post-card", grid), more = document.querySelector("[data-load-more]"), empty = document.querySelector("[data-empty]");
    var qEl = document.getElementById("q"), q = (new URLSearchParams(location.search).get("q") || "").trim().toLowerCase();
    if (qEl && q) qEl.value = q;
    var apply = function () {
      var hit = 0;
      cards.forEach(function (c) {
        var ok = !q || c.getAttribute("data-title").indexOf(q) > -1 || c.getAttribute("data-text").indexOf(q) > -1;
        if (ok) hit++;
        c.hidden = !ok || hit > shown;
      });
      if (empty) empty.hidden = hit > 0;
      if (more) more.hidden = hit <= shown;
    };
    if (more) more.addEventListener("click", function () { shown += PER; apply(); });
    if (qEl) qEl.addEventListener("input", function () { q = qEl.value.trim().toLowerCase(); shown = PER; apply(); });
    apply();
  }

  /* ---------- Artikel: bagikan + progress baca ---------- */
  var url = encodeURIComponent(location.href.split("#")[0]), title = encodeURIComponent(document.title);
  $$("[data-share]").forEach(function (a) {
    var k = a.getAttribute("data-share");
    a.href = k === "wa" ? "https://wa.me/?text=" + title + "%20" + url : k === "fb" ? "https://www.facebook.com/sharer/sharer.php?u=" + url : "https://twitter.com/intent/tweet?text=" + title + "&url=" + url;
  });
  var copy = document.querySelector("[data-copy-link]"), status = document.querySelector("[data-copy-status]");
  if (copy) copy.addEventListener("click", function () {
    var done = function (m) { copy.textContent = m; if (status) status.textContent = m; setTimeout(function () { copy.textContent = "Salin tautan"; }, 2000); };
    if (navigator.clipboard) navigator.clipboard.writeText(location.href.split("#")[0]).then(function () { done("Tautan disalin"); }, function () { done("Gagal menyalin"); });
    else done("Salin dari bilah alamat");
  });
  var bar = document.querySelector("[data-read-progress]"), article = document.querySelector(".post .prose");
  if (bar && article) {
    var tick = false;
    var update = function () {
      var r = article.getBoundingClientRect(), total = r.height - window.innerHeight * 0.6;
      bar.style.transform = "scaleX(" + Math.min(1, Math.max(0, -r.top / Math.max(total, 1))) + ")"; tick = false;
    };
    window.addEventListener("scroll", function () { if (!tick) { tick = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }
})();
