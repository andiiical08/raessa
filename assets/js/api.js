/**
 * Raessa Wedding Organizer - API Client
 *
 * KONTRAK (sama untuk mode Mock dan Produksi):
 *   sukses : { ok: true,  data: {...} }
 *   gagal  : { ok: false, error: { code, message, fields? } }
 *
 * PENTING: Google Apps Script selalu membalas HTTP 200, bahkan saat login gagal.
 * Karena itu keberhasilan HANYA ditentukan oleh body.ok === true, bukan response.ok.
 */
(function () {
  "use strict";

  const cfg = window.RAESSA_CONFIG || {};
  const TIMEOUT_MS = 50000;

  const fail = (code, message) => ({ ok: false, error: { code, message } });

  if (!cfg.RAESSA_USE_MOCK) {
    async function request(method, payload, query) {
      const base = cfg.RAESSA_API_URL;
      if (!base || base.indexOf("GANTI") === 0) return fail("CONFIG", "URL API belum diatur di assets/js/config.js.");

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const res = method === "GET"
          ? await fetch(base + "?" + new URLSearchParams(query), { signal: ctrl.signal })
          : await fetch(base, {
              method: "POST",
              // text/plain = "simple request": tidak memicu preflight CORS yang tidak didukung Apps Script
              headers: { "Content-Type": "text/plain;charset=utf-8" },
              body: JSON.stringify(payload),
              redirect: "follow",
              signal: ctrl.signal
            });

        const text = await res.text();
        let body;
        try { body = JSON.parse(text); } catch (_) { body = null; }

        // Bukan JSON (mis. halaman login Google / error HTML) atau bentuk tidak dikenal => GAGAL, bukan sukses.
        if (!body || typeof body !== "object" || typeof body.ok !== "boolean") {
          console.error("[Raessa API] Respons tidak valid:", text.substring(0, 200));
          return fail("BAD_RESPONSE", "Server mengembalikan respons yang tidak dikenali. Pastikan Web App di-deploy dengan akses 'Anyone'.");
        }
        if (body.ok === true) return { ok: true, data: body.data };
        return { ok: false, error: body.error || { code: "UNKNOWN", message: "Terjadi kesalahan." } };
      } catch (e) {
        if (e && e.name === "AbortError") return fail("TIMEOUT", "Server terlalu lama merespons. Coba lagi.");
        return fail("NETWORK", "Tidak dapat terhubung ke server. Periksa koneksi internet Anda.");
      } finally {
        clearTimeout(timer);
      }
    }

    window.RaessaAPI = {
      visitorCreate: (data) => request("POST", data),
      bookingCreate: (data) => request("POST", data),
      availabilityGet: () => request("GET", null, { action: "availability.get" }),
      progressLogin: (data) => request("POST", data),
      progressGet: (data) => request("POST", data),
      progressLogout: (data) => request("POST", data)
    };
    console.log("[Raessa API] Production mode");
  } else {
    const I = () => window.RaessaAPI_Internal;
    window.RaessaAPI = {
      visitorCreate: (d) => I().visitorCreate(d),
      bookingCreate: (d) => I().bookingCreate(d),
      availabilityGet: () => I().availabilityGet(),
      progressLogin: (d) => I().progressLogin(d),
      progressGet: (d) => I().progressGet(d)
    };
    console.log("[Raessa API] Mock mode");
  }
})();
