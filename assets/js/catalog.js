/* Katalog layanan Raessa: dibaca dari assets/data/catalog.json, mengisi pilihan paket di planner. */
(function () {
  "use strict";
  var root = document.getElementById("katalog");
  if (!root) return;
  var MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return MAP[c]; }); };
  var PK = ["package", "all_in_package"];
  var data, sel = document.getElementById("scope"), panelEl = document.getElementById("cat-panel");

  var src = new URL(root.getAttribute("data-src"), location.href).href;
  fetch(src).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(init).catch(function (err) {
      console.error("[Katalog] Gagal memuat " + src, err);
      panelEl.innerHTML = '<p class="cat-empty">Katalog belum dapat dimuat. Silakan hubungi kami melalui WhatsApp.<br><small>Kode: ' + esc(err && err.message || "error") + " · " + esc(src) + "</small></p>";
    });

  function init(d) {
    data = d;
    fillSelect();
    document.getElementById("cat-tabs").innerHTML = d.categories.map(function (c, i) {
      return '<button type="button" role="tab" class="cat-tab" data-cat="' + esc(c.id) + '" aria-selected="' + (i === 0) + '">' + esc(c.name) + "</button>";
    }).join("");
    document.getElementById("cat-terms").innerHTML = d.terms.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
    show(d.categories[0].id);
    root.addEventListener("click", function (e) {
      var t = e.target.closest("[data-cat]"), p = e.target.closest("[data-pick]");
      if (t) show(t.getAttribute("data-cat"));
      if (p) pick(p.getAttribute("data-pick"));
    });
  }

  function label(c, i) { return i.name + " — " + c.name + " (" + i.price_text + ")"; }

  function fillSelect() {
    if (!sel) return;
    while (sel.options.length > 1) sel.remove(1);
    data.categories.forEach(function (c) {
      var items = c.items.filter(function (i) { return PK.indexOf(i.type) !== -1; });
      if (!items.length) return;
      var g = document.createElement("optgroup"); g.label = c.name;
      items.forEach(function (i) {
        var o = document.createElement("option"); o.value = o.textContent = label(c, i); o.setAttribute("data-id", i.id); g.appendChild(o);
      });
      sel.appendChild(g);
    });
    var o = document.createElement("option");
    o.value = o.textContent = "Layanan satuan / sesuai kebutuhan"; o.setAttribute("data-id", "custom"); sel.appendChild(o);
  }

  function pick(id) {
    if (!sel) return;
    var o = Array.prototype.filter.call(sel.options, function (x) { return x.getAttribute("data-id") === id; })[0];
    if (!o) return;
    sel.value = o.value;
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    document.getElementById("planner").scrollIntoView({ behavior: "smooth" });
    sel.focus({ preventScroll: true });
  }

  function show(id) {
    var c = data.categories.filter(function (x) { return x.id === id; })[0];
    Array.prototype.forEach.call(document.querySelectorAll(".cat-tab"), function (b) { b.setAttribute("aria-selected", String(b.getAttribute("data-cat") === id)); });
    var pk = c.items.filter(function (i) { return PK.indexOf(i.type) !== -1; });
    var rest = c.items.filter(function (i) { return PK.indexOf(i.type) === -1; });
    var h = pk.length ? '<div class="cat-grid">' + pk.map(function (i) { return card(c, i); }).join("") + "</div>" : "";
    if (rest.length) {
      var groups = {}, order = [];
      rest.forEach(function (i) {
        var g = i.type === "addon" ? "Layanan tambahan (add-on)" : (i.inclusions[0] || "Layanan satuan");
        if (!groups[g]) { groups[g] = []; order.push(g); }
        groups[g].push(i);
      });
      h += order.map(function (g) {
        return '<h3 class="cat-sub">' + esc(g) + '</h3><ul class="cat-rows">' + groups[g].map(function (i) {
          return "<li><span>" + esc(i.name.replace(/^Additional Prewed: /, "")) + (i.capacity ? ' <small>(' + esc(i.capacity) + ")</small>" : "") + "</span><b>" + esc(i.price_text) + "</b></li>";
        }).join("") + "</ul>";
      }).join("");
    }
    panelEl.innerHTML = h;
  }

  function card(c, i) {
    var inc = '<ul class="cat-inc">' + i.inclusions.map(function (x) {
      var m = /^([^:]{2,70}):\s+(.+)$/.exec(x);
      return m ? "<li><b>" + esc(m[1]) + "</b>" + esc(m[2]) + "</li>" : "<li>" + esc(x) + "</li>";
    }).join("") + "</ul>";
    return '<article class="cat-card">' + (i.capacity ? '<span class="eyebrow">' + esc(i.capacity) + "</span>" : "") +
      "<h3>" + esc(i.name) + '</h3><p class="cat-price">' + esc(i.price_text) + "</p>" +
      "<details><summary>Lihat isi paket</summary>" + inc + "</details>" +
      (i.notes.length ? '<ul class="cat-notes">' + i.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>" : "") +
      '<button class="btn" type="button" data-pick="' + esc(i.id) + '">Pilih paket ini</button></article>';
  }
})();
