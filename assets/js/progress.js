/**
 * Fitur Progress Klien - Login & Dashboard (Modern 5 Sub-Jobs)
 */
(function() {
  "use strict";

  console.log("[Progress.js] Script loaded");

  const STORAGE_KEY = "raessa_progress_session";

  let pollTimer = null;
  let currentSession = null;

  function init() {
    console.log("[Progress.js] init() called");
    const loginScreen = document.getElementById("login-screen");
    const dashboardScreen = document.getElementById("dashboard-screen");
    const loginForm = document.getElementById("login-form");
    const logoutBtn = document.getElementById("logout-btn");
    const loginError = document.getElementById("login-error");

    console.log("[Progress.js] Elements found:", { loginScreen: !!loginScreen, dashboardScreen: !!dashboardScreen, loginForm: !!loginForm, logoutBtn: !!logoutBtn, loginError: !!loginError });

    if (!loginScreen || !dashboardScreen || !loginForm) {
      console.error("[Progress.js] Required elements not found!");
      return;
    }

    // Cek session tersimpan
    const savedSession = loadSession();
    if (savedSession && !isSessionExpired(savedSession)) {
      currentSession = savedSession;
      showDashboard();
      startPolling();
    }

    // Auto-fill from URL query parameters if present
    fillFromQueryParams();

    loginForm.addEventListener("submit", handleLogin);
    console.log("[Progress.js] Submit listener attached");
    logoutBtn.addEventListener("click", handleLogout);
  }

  function fillFromQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const name = params.get("name");
    const bookingId = params.get("bookingId");
    // Password TIDAK PERNAH diterima dari URL (bocor ke history, log server & header Referer).

    if (name || bookingId) {
      const loginForm = document.getElementById("login-form");
      if (loginForm) {
        if (name) loginForm.elements.name.value = name;
        if (bookingId) loginForm.elements.bookingId.value = bookingId;
        const pw = loginForm.elements.password;
        if (pw) pw.focus();
      }
    }
  }

  function loadSession() {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function isSessionExpired(session) {
    if (!session.expiresAt) return true;
    return new Date(session.expiresAt) <= new Date();
  }

  async function handleLogin(e) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const loginError = document.getElementById("login-error");
    const notify = getNotify();

    if (!form.reportValidity()) return;

    loginError.style.display = "none";
    submitBtn.disabled = true;
    submitBtn.textContent = "Memverifikasi...";

    const data = {
      action: "progress.login",
      name: form.elements.name.value.trim(),
      clientId: form.elements.bookingId.value.trim().toUpperCase(),
      pin: form.elements.password.value.trim()
    };


    try {
      const res = await window.RaessaAPI.progressLogin(data);
      const d = res && res.ok === true ? res.data : null;
      if (d && typeof d.token === "string" && d.token.length > 0 && d.progress && d.progress.client) {
        currentSession = {
          token: d.token,
          expiresAt: d.expiresAt,
          pollIntervalSec: d.pollIntervalSec || 30,
          version: d.progress.version || null
        };
        saveSession(currentSession);
        renderDashboard(d.progress);   // render dari data login, tanpa fetch ganda
        notify("Berhasil masuk!");
        showDashboard();
        startPolling();
      } else {
        const msg = (res && res.error && res.error.message) || "Nama, ID booking, atau Password tidak cocok.";
        loginError.textContent = msg;
        loginError.style.display = "block";
        submitBtn.disabled = false;
        submitBtn.textContent = "Masuk";
      }
    } catch (err) {
      console.error("[Progress.js] Login error:", err);
      loginError.textContent = "Terjadi kesalahan jaringan. Silakan coba lagi nanti.";
      loginError.style.display = "block";
      submitBtn.disabled = false;
      submitBtn.textContent = "Masuk";
    }
  }

  function handleLogout() {
    const tok = currentSession && currentSession.token;
    if (tok && window.RaessaAPI && window.RaessaAPI.progressLogout) {
      window.RaessaAPI.progressLogout({ action: "progress.logout", token: tok }).catch(() => {});
    }
    stopPolling();
    clearSession();
    currentSession = null;
    showLogin();
  }

  function showLogin() {
    document.getElementById("login-screen").style.display = "block";
    document.getElementById("dashboard-screen").style.display = "none";
    document.getElementById("login-form").reset();
  }

  function showDashboard() {
    document.getElementById("login-screen").style.display = "none";
    document.getElementById("dashboard-screen").style.display = "block";
  }

  async function fetchProgress() {
    if (!currentSession) return;

    const since = currentSession.version || null;

    try {
      const res = await window.RaessaAPI.progressGet({
        action: "progress.get",
        token: currentSession.token,
        since: since
      });

      if (res.ok === true && res.data) {
        if (res.data.changed === false) return;   // tidak ada perubahan
        renderDashboard(res.data);
      } else if (res.error && (res.error.code === "SESSION_EXPIRED" || res.error.code === "AUTH_FAILED")) {
        getNotify()("Sesi telah berakhir. Silakan masuk kembali.");
        handleLogout();
      } else {
        console.error("Progress fetch error:", res.error);
      }
    } catch (err) {
      console.error("Progress fetch network error:", err);
    }
  }

  function renderDashboard(data) {
    const { client, overallPct, jobs, lastUpdated } = data;
    if (!client || !Array.isArray(jobs)) return;   // data tidak lengkap: jangan crash

    if (currentSession) {
      currentSession.version = data.version || null;
      saveSession(currentSession);
    }

    // Client info
    document.getElementById("client-info").textContent =
      `${client.displayName} · ${formatDate(client.eventDate)} · ${client.eventLocation}`;

    // Overall progress ring
    updateProgressRing(overallPct);

    // Jobs grid - 5 sub jobs
    renderJobs(jobs);

    // Changelog
    renderChangelog(jobs, lastUpdated);
  }

  function updateProgressRing(overallPct) {
    const progressFill = document.getElementById("progress-ring-fill");
    const overallPctEl = document.getElementById("overall-pct");
    const overallStatus = document.getElementById("overall-status");

    const circumference = 2 * Math.PI * 62; // 389.56
    const offset = circumference * (1 - overallPct / 100);

    if (progressFill) {
      progressFill.style.strokeDashoffset = offset;
    }

    if (overallPctEl) {
      overallPctEl.textContent = overallPct + "%";
    }

    if (overallStatus) {
      let statusText = "";
      let statusClass = "";
      if (overallPct === 0) { statusText = "Belum dimulai"; statusClass = "pending"; }
      else if (overallPct < 30) { statusText = "Tahap awal"; statusClass = "pending"; }
      else if (overallPct < 70) { statusText = "Sedang berlangsung"; statusClass = "in-progress"; }
      else if (overallPct < 100) { statusText = "Hampir selesai"; statusClass = "in-progress"; }
      else { statusText = "Selesai"; statusClass = "completed"; }
      overallStatus.textContent = statusText;
      overallStatus.className = "progress-status " + statusClass;
    }
  }

  function renderJobs(jobs) {
    const container = document.getElementById("jobs-grid");
    if (!container) return;

    if (!jobs || jobs.length === 0) {
      container.innerHTML = '<p class="small" style="grid-column: 1/-1; text-align: center; color: var(--muted);">Belum ada data progress pekerjaan.</p>';
      return;
    }

    // Ensure 5 sub-jobs order
    const jobOrder = [
      "Dekorasi Pelaminan",
      "Design Virtual",
      "Pergola",
      "Welcome Gate",
      "Layout"
    ];

    const sortedJobs = [...jobs].sort((a, b) => {
      const idxA = jobOrder.indexOf(a.job);
      const idxB = jobOrder.indexOf(b.job);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    });

    container.innerHTML = sortedJobs.map(job => `
      <article class="job-card" data-job="${escapeHtml(job.job)}" role="listitem">
        <header class="job-card-header">
          <h3 class="job-card-title">${escapeHtml(job.job)}</h3>
          <span class="job-weight">Bobot ${job.weight}%</span>
        </header>
        <div class="job-progress-bar" role="progressbar" aria-valuenow="${job.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress ${job.job} ${job.pct}%">
          <div class="job-progress-fill" style="width: ${job.pct}%"></div>
        </div>
        <div class="job-progress-info">
          <span>Progres</span>
          <span class="job-progress-pct">${job.pct}%</span>
        </div>
        <div class="job-tasks">
          ${renderTasks(job.tasks)}
        </div>
      </article>
    `).join("");
  }

  function renderTasks(tasks) {
    if (!tasks || tasks.length === 0) {
      return '<p class="small" style="color: var(--muted); padding: 1rem 0;">Belum ada detail tugas.</p>';
    }

    return tasks.map(task => {
      const statusClass = getStatusClass(task.status);
      const statusLabel = getStatusLabel(task.status);
      const timeInfo = getTimeInfo(task);

      return `
        <div class="task-item" data-task="${escapeHtml(task.title)}">
          <div class="task-status-indicator ${statusClass}" aria-label="Status: ${statusLabel}"></div>
          <div class="task-content">
            <h4 class="task-title">${escapeHtml(task.title)}</h4>
            <p class="task-description">${escapeHtml(task.description)}</p>
            ${task.note ? `<p class="task-description"><em>Catatan: ${escapeHtml(task.note)}</em></p>` : ""}
            <div class="task-meta">
              <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg> ${escapeHtml(task.pic || "—")}</span>
              <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> ${escapeHtml(task.schedule || "—")}</span>
            </div>
            <div class="task-progress" role="progressbar" aria-valuenow="${task.progress}" aria-valuemin="0" aria-valuemax="100" aria-label="Progress tugas ${task.progress}%">
              <div class="task-progress-fill" style="width: ${task.progress}%"></div>
            </div>
            ${timeInfo}
          </div>
        </div>
      `;
    }).join("");
  }

  function getStatusClass(status) {
    switch (status) {
      case "Selesai": return "completed";
      case "Sedang Dikerjakan": return "in-progress";
      case "Belum Dimulai": return "pending";
      default: return "pending";
    }
  }

  function getStatusLabel(status) {
    switch (status) {
      case "Selesai": return "Selesai";
      case "Sedang Dikerjakan": return "Sedang Dikerjakan";
      case "Belum Dimulai": return "Belum Dimulai";
      default: return status;
    }
  }

  function getTimeInfo(task) {
    if (task.status === "Selesai" && task.completedAt) {
      return `<div class="task-time-info time-completed"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg> Selesai: ${formatDateTime(task.completedAt)}</div>`;
    } else if (task.status === "Sedang Dikerjakan" && task.estimatedFinish) {
      return `<div class="task-time-info time-inprogress"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg> Estimasi selesai: ${formatDateTime(task.estimatedFinish)}</div>`;
    } else if (task.status === "Belum Dimulai" && task.estimatedFinish) {
      return `<div class="task-time-info time-pending"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle></svg> Dijadwalkan: ${formatDateTime(task.estimatedFinish)}</div>`;
    }
    return "";
  }

  function renderChangelog(jobs, lastUpdated) {
    const container = document.getElementById("changelog");
    if (!container) return;

    // Build changelog from task statuses
    const changelogItems = [];
    jobs.forEach(job => {
      job.tasks.forEach(task => {
        if (task.status === "Selesai" && task.completedAt) {
          changelogItems.push({
            date: task.completedAt,
            text: `[${job.job}] ${task.title} — Selesai`,
            badge: "completed"
          });
        } else if (task.status === "Sedang Dikerjakan") {
          changelogItems.push({
            date: task.updatedAt || new Date().toISOString(),
            text: `[${job.job}] ${task.title} — Sedang dikerjakan (${task.progress}%)`,
            badge: "in-progress"
          });
        } else if (task.status === "Belum Dimulai" && task.estimatedFinish) {
          changelogItems.push({
            date: task.estimatedFinish,
            text: `[${job.job}] ${task.title} — Dijadwalkan`,
            badge: "pending"
          });
        }
      });
    });

    // Sort by date descending
    changelogItems.sort((a, b) => new Date(b.date) - new Date(a.date));

    if (changelogItems.length === 0) {
      container.innerHTML = `
        <li class="changelog-item">
          <time class="changelog-date" datetime="">${formatDateTime(lastUpdated)}</time>
          <div class="changelog-content">
            <span class="changelog-badge pending">Info</span>
            <p>Belum ada catatan aktivitas terbaru.</p>
          </div>
        </li>
      `;
      return;
    }

    container.innerHTML = changelogItems.slice(0, 10).map(item => `
      <li class="changelog-item">
        <time class="changelog-date" datetime="${item.date}">${formatDateTime(item.date)}</time>
        <div class="changelog-content">
          <span class="changelog-badge ${item.badge}">${item.badge === "completed" ? "Selesai" : item.badge === "in-progress" ? "Proses" : "Dijadwalkan"}</span>
          <p>${escapeHtml(item.text)}</p>
        </div>
      </li>
    `).join("");
  }

  function startPolling() {
    if (!currentSession) return;
    stopPolling();

    const intervalMs = (currentSession.pollIntervalSec || 30) * 1000;

    pollTimer = setInterval(() => {
      if (!document.hidden) fetchProgress();
    }, Math.max(15000, intervalMs));

    // Also fetch immediately
    fetchProgress();
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function getNotify() {
    const toast = document.querySelector(".toast");
    return function(msg) {
      if (!toast) return alert(msg);
      toast.textContent = msg;
      toast.classList.add("show");
      window.clearTimeout(getNotify.timer);
      getNotify.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
    };
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso + "T00:00:00");
      return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    } catch { return iso; }
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    try {
      const d = new Date(iso);
      return d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Makassar" });
    } catch { return iso; }
  }
  function escapeHtml(value) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value ?? '').replace(/[&<>"']/g, function (ch) { return map[ch]; });
  }

  window.addEventListener('DOMContentLoaded', init);
})();