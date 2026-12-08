/* Tampilan dashboard progress. Kategori diambil otomatis dari kolom "job" di sheet Tasks. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => MAP[c]);
  const ST = { "Selesai": ["done", "Selesai"], "Sedang Dikerjakan": ["doing", "Sedang dikerjakan"], "Belum Dimulai": ["todo", "Belum dimulai"], "COMPLETED": ["done", "Selesai"], "IN_PROGRESS": ["doing", "Sedang dikerjakan"], "PENDING": ["todo", "Belum dimulai"] };
  const STEPS = ["Belum dimulai", "Dikerjakan", "Selesai"];
  const ICON = {
    s: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z",
    c: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
    u: "M6 3v8M9 3v8M6 7h3M7.5 11v10M17 3c-2 2-2 6 0 8v10",
    b: "M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 01-8 0z",
    l: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"
  };
  const icon = (job) => {
    const j = job.toLowerCase();
    const k = /dekor|bunga|pelamin/.test(j) ? "s" : /foto|video|dokumen/.test(j) ? "c" : /kater|makan|food/.test(j) ? "u" : /make|rias|busana|gaun|baju|kebaya/.test(j) ? "b" : "l";
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICON[k] + '"/></svg>';
  };
  const fd = (iso) => {
    if (!iso) return "-";
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(iso);
    return isNaN(d) ? "-" : d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  };

  let D = null, job = "all", st = "all", q = "", wired = false;
  const openState = new Map();

  function render(data) {
    D = data;
    D.all = [];
    D.jobs.forEach((j) => j.tasks.forEach((t) => D.all.push(Object.assign({ job: j.job }, t))));
    if (job !== "all" && !D.jobs.some((j) => j.job === job)) job = "all";
    if (!wired) wire();
    hero(); stats(); tabs(); list(); activity();
  }

  function hero() {
    const c = D.client, pct = D.overallPct || 0, n = D.all.length, done = D.all.filter((t) => t.status === "Selesai").length;
    $("dashboard-title").textContent = c.displayName || "Progress Acara Anda";
    $("client-info").textContent = [fd(c.eventDate), c.eventLocation].filter((x) => x && x !== "-").join(" · ");
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.eventDate || "");
    let cd = "";
    if (m) {
      const now = new Date(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const days = Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - t0) / 864e5);
      cd = days > 0 ? "H-" + days + " menuju hari bahagia" : days === 0 ? "Hari ini hari bahagia Anda" : "Acara telah berlangsung";
    }
    $("pd-count").textContent = cd;
    $("overall-pct").innerHTML = pct + '%<span>' + done + ' dari ' + n + ' tugas</span>';
    $("pd-ring").style.strokeDashoffset = 326.7 * (1 - pct / 100);
    $("pd-svg").setAttribute("aria-label", "Progress keseluruhan " + pct + " persen");
  }

  function stats() {
    const n = (c) => D.all.filter((t) => ST[t.status] && ST[t.status][0] === c).length;
    const items = [["all", D.all.length, "Semua tugas"], ["done", n("done"), "Selesai"], ["doing", n("doing"), "Sedang dikerjakan"], ["todo", n("todo"), "Belum dimulai"]];
    $("pd-stats").innerHTML = items.map((i) => '<button type="button" class="pd-stat" data-st="' + i[0] + '" aria-pressed="' + (st === i[0]) + '"><b>' + i[1] + '</b><small>' + i[2] + '</small></button>').join("");
  }

  function tabs() {
    const all = [{ job: "all", pct: D.overallPct, tasks: D.all }].concat(D.jobs);
    $("pd-tabs").innerHTML = all.map((j) => '<button type="button" role="tab" class="pd-tab" data-job="' + esc(j.job) + '" aria-selected="' + (job === j.job) + '">' + (j.job === "all" ? "" : icon(j.job)) + esc(j.job === "all" ? "Semua" : j.job) + ' <em>' + j.pct + '%</em></button>').join("");
  }

  function match(t) {
    const s = ST[t.status];
    if (st !== "all" && (!s || s[0] !== st)) return false;
    return !q || (t.title + " " + t.description + " " + t.note).toLowerCase().indexOf(q) !== -1;
  }

  function list() {
    const box = $("pd-list");
    $("pd-reset").hidden = st === "all" && !q && job === "all";
    if (!D.all.length) { box.innerHTML = '<div class="pd-empty">Tim kami belum menerbitkan daftar tugas untuk acara Anda. Silakan cek kembali nanti.</div>'; return; }
    let html = "";
    D.jobs.forEach((j) => {
      if (job !== "all" && j.job !== job) return;
      const ts = j.tasks.filter(match);
      if (!ts.length) return;
      html += '<div class="pd-grp"><h3>' + esc(j.job) + '</h3><small>' + j.pct + '% · ' + ts.length + ' tugas</small></div><div class="pd-bar"><i style="width:' + j.pct + '%"></i></div>';
      html += ts.map(card).join("");
    });
    box.innerHTML = html || '<div class="pd-empty">Tidak ada tugas yang cocok dengan filter.</div>';
  }

  function card(t) {
    const s = ST[t.status] || ["todo", "Belum Dimulai"];
    const idx = ["todo", "doing", "done"].indexOf(s[0]);
    const open = openState.has(t.id) ? openState.get(t.id) : s[0] === "doing";
    return '<details class="pd-task st-' + s[0] + '" data-id="' + esc(t.id) + '"' + (open ? " open" : "") + '><summary><span class="pd-tt">' + esc(t.title) + '</span><span class="pd-pill">' + s[1] + '</span></summary><div class="pd-body">' +
      (t.description ? '<p>' + esc(t.description) + '</p>' : "") +
      (t.note ? '<p class="pd-note"><b>Catatan tim:</b> ' + esc(t.note) + '</p>' : "") +
      '<ol class="pd-steps">' + STEPS.map((x, i) => '<li' + (i <= idx ? ' class="on"' : "") + '>' + x + '</li>').join("") + '</ol>' +
      '<small>' + (s[0] === "done" && t.completedAt ? "Selesai " + fd(t.completedAt) : "Diperbarui " + fd(t.updatedAt)) + '</small></div></details>';
  }

  function activity() {
    const V = { done: "diselesaikan", doing: "mulai dikerjakan", todo: "dijadwalkan" };
    const rows = D.all.filter((t) => t.updatedAt).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 6);
    $("pd-activity").innerHTML = rows.length ? rows.map((t) => { const c = ST[t.status] ? ST[t.status][0] : "todo"; return '<li class="st-' + c + '"><time>' + fd(t.updatedAt) + '</time><b>' + esc(t.job) + '</b> · ' + esc(t.title) + ' ' + V[c] + '</li>'; }).join("") : "<li>Belum ada aktivitas.</li>";
  }

  function wire() {
    wired = true;
    $("dashboard-screen").addEventListener("click", (e) => {
      const a = e.target.closest("[data-job],[data-st]");
      if (a && a.hasAttribute("data-job")) job = a.dataset.job;
      else if (a) st = st === a.dataset.st ? "all" : a.dataset.st;
      else if (e.target.closest("#pd-reset")) { job = "all"; st = "all"; q = ""; $("pd-q").value = ""; }
      else return;
      stats(); tabs(); list();
    });
    $("pd-q").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); list(); });
    $("pd-list").addEventListener("toggle", (e) => { if (e.target.dataset && e.target.dataset.id) openState.set(e.target.dataset.id, e.target.open); }, true);
  }

  window.RaessaView = { render: render };
})();
