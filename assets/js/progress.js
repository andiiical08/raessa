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

    // Cek session tersimpan (menggunakan sessionStorage agar sesi tertutup otomatis saat tab ditutup, mengurangi risiko XSS persistence)
    const savedSession = loadSession();
    if (savedSession && !isSessionExpired(savedSession)) {
      currentSession = savedSession;
      currentSession.version = null;   // render penuh pada muatan pertama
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
      const data = sessionStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  }

  function clearSession() {
    sessionStorage.removeItem(STORAGE_KEY);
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

    window.RaessaView.render(data);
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
    if (!iso) return "-";
    try {
      const d = new Date(iso + "T00:00:00");
      return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    } catch { return iso; }
  }

  function formatDateTime(iso) {
    if (!iso) return "-";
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