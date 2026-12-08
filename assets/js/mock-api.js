/**
 * Raessa Wedding Organizer - API Mock
 * Digunakan saat pengembangan untuk mensimulasikan respons dari Google Apps Script.
 * Mendukung simulasi error dengan nama khusus:
 * - name: "__fail_validation__": VALIDATION error
 * - name: "__fail_network__": NETWORK error
 * - name: "__fail_busy__": BUSY error
 * - name: "__fail_auth__": AUTH_FAILED error (progress.login only)
 */
console.log("[Mock API] Script loaded");
(function() {
  "use strict";

  const MOCK_DELAY = 500; // milidetik

  // Simulated data store
  const mockVisitors = new Map();
  const mockBookings = new Map();
  const mockProgressSessions = new Map();

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  function generateId(prefix) {
    return prefix + Math.random().toString(36).substring(2, 10).toUpperCase();
  }

  function isFailureTrigger(name, action) {
    if (name === "__fail_validation__") return "VALIDATION";
    if (name === "__fail_network__") return "NETWORK";
    if (name === "__fail_busy__") return "BUSY";
    if (action === "progress.login" && name === "__fail_auth__") return "AUTH_FAILED";
    return null;
  }

  window.RaessaAPI_Internal = {
    visitorCreate: async function(payload) {
      await delay(MOCK_DELAY);
      console.log("[Mock API] visitor.create:", payload);

      // Check for failure simulation
      const failCode = isFailureTrigger(payload.name, "visitor.create");
      if (failCode) {
        if (failCode === "NETWORK") throw new Error("Network error");
        if (failCode === "BUSY") return { ok: false, error: { code: "BUSY", message: "Server sibuk, silakan coba lagi." } };
        if (failCode === "VALIDATION") return { ok: false, error: { code: "VALIDATION", message: "Validasi gagal", fields: { name: "Nama terlalu pendek" } } };
      }

      // Check idempotency
      if (payload.idempotencyKey && mockVisitors.has(payload.idempotencyKey)) {
        return {
          ok: true,
          data: { visitorId: mockVisitors.get(payload.idempotencyKey), duplicate: true }
        };
      }

      const visitorId = generateId("V-");
      if (payload.idempotencyKey) mockVisitors.set(payload.idempotencyKey, visitorId);

      return {
        ok: true,
        data: { visitorId: visitorId, duplicate: false }
      };
    },

    bookingCreate: async function(payload) {
      await delay(MOCK_DELAY);
      console.log("[Mock API] booking.create:", payload);

      const failCode = isFailureTrigger(payload.name, "booking.create");
      if (failCode) {
        if (failCode === "NETWORK") throw new Error("Network error");
        if (failCode === "BUSY") return { ok: false, error: { code: "BUSY", message: "Server sibuk, silakan coba lagi." } };
        if (failCode === "VALIDATION") return { ok: false, error: { code: "VALIDATION", message: "Validasi gagal", fields: { name: "Nama terlalu pendek" } } };
      }

      // Check idempotency
      if (payload.idempotencyKey && mockBookings.has(payload.idempotencyKey)) {
        return {
          ok: true,
          data: { bookingNo: mockBookings.get(payload.idempotencyKey), duplicate: true, whatsappUrl: "" }
        };
      }

      const bookingNo = "RWO-2612-" + Math.floor(Math.random() * 9999).toString().padStart(4, '0');
      if (payload.idempotencyKey) mockBookings.set(payload.idempotencyKey, bookingNo);

      const waMessage = [
        "Halo Raessa Wedding Organizer, saya ingin mengajukan booking.",
        "",
        "Detail booking:",
        "- Nama: " + payload.name,
        "- WhatsApp: " + payload.whatsapp,
        "- Email: " + (payload.email || "Belum diisi"),
        "- Paket: " + payload.package,
        "- Konsep: " + payload.concept,
        "- Tanggal Acara: " + payload.eventDate,
        "- Kota: " + payload.city,
        "- Venue: " + (payload.venue || "Belum ditentukan"),
        "- Jumlah Tamu: " + payload.guests,
        "- Anggaran: " + payload.budget,
        "- Catatan: " + (payload.notes || "Belum ada"),
        "",
        "Nomor Booking: " + bookingNo,
        "",
        "Saya memahami bahwa booking baru dikonfirmasi setelah transaksi disetujui bersama Owner Raessa. Mohon informasi lanjutnya. Terima kasih."
      ].join("\n");
      const whatsappUrl = "https://wa.me/" + String((window.RAESSA_CONFIG || {}).WHATSAPP_NUMBER || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(waMessage);

      return {
        ok: true,
        data: {
          bookingNo: bookingNo,
          duplicate: false,
          whatsappUrl: whatsappUrl
        }
      };
    },

    availabilityGet: async function() {
      await delay(MOCK_DELAY);
      return {
        ok: true,
        data: {
          capacityMax: 50,
          used: 9,
          remaining: 41,
          state: "available",
          mode: "rolling",
          windowLabel: "30 hari ke depan",
          ongoing: [
            { label: "Sekar & D.", eventDate: "2026-12-12", city: "Balikpapan", jobSummary: "Dekorasi, Katering" },
            { label: "Rina & B.", eventDate: "2027-01-15", city: "Samarinda", jobSummary: "Full Planning" }
          ],
          asOf: new Date().toISOString()
        }
      };
    },

    progressLogin: async function(payload) {
      await delay(MOCK_DELAY);
      console.log("[Mock API] progress.login:", payload);

      const failCode = isFailureTrigger(payload.name, "progress.login");
      if (failCode) {
        if (failCode === "NETWORK") throw new Error("Network error");
        if (failCode === "AUTH_FAILED") return { ok: false, error: { code: "AUTH_FAILED", message: "Nama, ID booking, atau PIN tidak cocok." } };
      }

      // Mock valid credentials: strictly check exact match for name, clientId, and password
      const expectedName = "Sekar & Dimas";
      const expectedClientId = "RWO-2612-0042";
      const expectedPin = "Raessa123";

      const validName = payload.name && payload.name.trim().toLowerCase() === expectedName.toLowerCase();
      const validClientId = payload.clientId && payload.clientId.trim().toUpperCase() === expectedClientId.toUpperCase();
      const validPin = payload.pin === expectedPin;

      if (!validName || !validClientId || !validPin) {
        return { ok: false, error: { code: "AUTH_FAILED", message: "Nama, ID booking, atau PIN tidak cocok dengan database klien." } };
      }

      const token = "mock-token-" + Date.now();
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

      // Store session for progressGet
      mockProgressSessions.set(token, {
        name: payload.name,
        clientId: payload.clientId,
        createdAt: Date.now()
      });

      return {
        ok: true,
        data: {
          token: token,
          expiresAt: expiresAt,
          pollIntervalSec: 30,
          progress: {
            client: { displayName: "Sekar & Dimas", eventDate: "2027-01-23", eventLocation: "Balikpapan" },
            overallpct: 90,
            jobs: [
              {
                job: "Dekorasi",
                weight: 35,
                pct: 90,
                tasks: [
                  {
                    id: "T-DK-001",
                    title: "Design Virtual & Moodboard",
                    description: "Pembuatan 3D visual & moodboard dekorasi pelaminan, lorong masuk, dan lighting venue sesuai konsep Intim & Hangat.",
                    schedule: "01 Des 2026 - 05 Des 2026",
                    status: "Selesai",
                    completedAt: "2026-12-04T15:30:00+08:00",
                    estimatedFinish: null,
                    progress: 90,
                    pic: "Tim Design Raessa"
                  },
                  {
                    id: "T-DK-002",
                    title: "Dekorasi Pelaminan",
                    description: "Perakitan kerangka panggung pelaminan 12x4m, pemasangan panel backdrop fabric, ukiran kayu, dan rangkaian bunga fresh.",
                    schedule: "08 Des 2026 - 14 Des 2026",
                    status: "Sedang Dikerjakan",
                    completedAt: null,
                    estimatedFinish: "2026-12-14T18:00:00+08:00",
                    progress: 90,
                    pic: "Vendor Dekorasi Raessa"
                  },
                  {
                    id: "T-DK-003",
                    title: "Pergola Floral",
                    description: "Konstruksi lengkungan kayu pergola berhias floral melingkar di area karpet merah utama (panjang 18m).",
                    schedule: "10 Des 2026 - 16 Des 2026",
                    status: "Sedang Dikerjakan",
                    completedAt: null,
                    estimatedFinish: "2026-12-16T17:00:00+08:00",
                    progress: 90,
                    pic: "Tim Konstruksi Raessa"
                  },
                  {
                    id: "T-DK-004",
                    title: "Welcome Gate",
                    description: "Pemasangan gate penyambutan tamu dengan neon flex papan nama pengantin & rangkaian bunga standing di pintu masuk venue.",
                    schedule: "18 Des 2026 - 20 Des 2026",
                    status: "Belum Dimulai",
                    completedAt: null,
                    estimatedFinish: "2026-12-20T12:00:00+08:00",
                    progress: 90,
                    pic: "Vendor Dekorasi Raessa"
                  },
                  {
                    id: "T-DK-005",
                    title: "Layout & Floor Plan",
                    description: "Finalisasi tata letak meja VIP, stage akustik, booth catering, photobooth, dan rute alur tamu optimal.",
                    schedule: "21 Des 2026 - 22 Des 2026",
                    status: "Belum Dimulai",
                    completedAt: null,
                    estimatedFinish: "2026-12-22T16:00:00+08:00",
                    progress: 90,
                    pic: "Lead Planner Raessa"
                  }
                ]
              },
              {
                job: "Wedding Planner (Full Service)",
                weight: 40,
                pct: 90,
                tasks: [
                  {
                    id: "T-WP-001",
                    title: "Kick-off Meeting & Concept Brief",
                    description: "Pertemuan perdana penentuan tema, moodboard warna, komitmen anggaran, dan penandatanganan kontrak.",
                    schedule: "15 Nov 2026",
                    status: "Selesai",
                    completedAt: "2026-11-15T14:00:00+08:00",
                    estimatedFinish: null,
                    progress: 90,
                    pic: "Owner Raessa"
                  },
                  {
                    id: "T-WP-002",
                    title: "Penjadwalan & Booking Vendor Utama",
                    description: "Booking & DP vendor katering, venue, foto-video, sound system, dan MC sesuai konsep yang disepakati.",
                    schedule: "20 Nov 2026 - 01 Des 2026",
                    status: "Selesai",
                    completedAt: "2026-11-30T17:00:00+08:00",
                    estimatedFinish: null,
                    progress: 90,
                    pic: "Koordinator Vendor"
                  },
                  {
                    id: "T-WP-003",
                    title: "Koordinasi Detail Teknis (Rundown)",
                    description: "Penyusunan alur acara menit demi menit, cue list pembawa acara, alokasi tugas kru, dan contingency plan.",
                    schedule: "02 Des 2026 - 20 Des 2026",
                    status: "Sedang Dikerjakan",
                    completedAt: null,
                    estimatedFinish: "2026-12-20T20:00:00+08:00",
                    progress: 90,
                    pic: "Lead Planner Raessa"
                  },
                  {
                    id: "T-WP-004",
                    title: "Technical Meeting All Vendors",
                    description: "Gladi bersih teknis dan koordinasi akhir dengan seluruh pimpinan vendor di lokasi venue.",
                    schedule: "15 Jan 2027",
                    status: "Belum Dimulai",
                    completedAt: null,
                    estimatedFinish: "2027-01-15T18:00:00+08:00",
                    progress: 90,
                    pic: "Lead Planner Raessa"
                  }
                ]
              },
              {
                job: "Makeup & Busana",
                weight: 25,
                pct: 90,
                tasks: [
                  {
                    id: "T-MB-001",
                    title: "Trial Makeup & Hair Styling",
                    description: "Sesi uji coba rias wajah pengantin wanita, penataan sanggul/hijab, dan makeup pengantin pria.",
                    schedule: "25 Nov 2026",
                    status: "Selesai",
                    completedAt: "2026-11-25T16:00:00+08:00",
                    estimatedFinish: null,
                    progress: 90,
                    pic: "MUA Tim Raessa"
                  },
                  {
                    id: "T-MB-002",
                    title: "Fitting Busana Akad & Resepsi",
                    description: "Penyesuaian ukuran gaun pengantin wanita (2 set), jas pengantin pria, dan aksesoris pelengkap.",
                    schedule: "05 Des 2026 - 15 Des 2026",
                    status: "Sedang Dikerjakan",
                    completedAt: null,
                    estimatedFinish: "2026-12-15T18:00:00+08:00",
                    progress: 90,
                    pic: "Designer Busana Raessa"
                  },
                  {
                    id: "T-MB-003",
                    title: "Seragam Keluarga & Panitia",
                    description: "Pendistribusian dan pengecekan akhir kain/seragam untuk 20 anggota keluarga & panitia inti.",
                    schedule: "05 Jan 2027 - 10 Jan 2027",
                    status: "Belum Dimulai",
                    completedAt: null,
                    estimatedFinish: "2027-01-10T17:00:00+08:00",
                    progress: 90,
                    pic: "Koordinator Wardrobe"
                  }
                ]
              }
            ],
            lastUpdated: new Date().toISOString()
          }
        }
      };
    },

    progressGet: async function(payload) {
      await delay(MOCK_DELAY);
      console.log("[Mock API] progress.get:", payload);

      if (!payload.token || !mockProgressSessions.has(payload.token)) {
        return { ok: false, error: { code: "SESSION_EXPIRED", message: "Sesi telah berakhir. Silakan masuk kembali." } };
      }

      const session = mockProgressSessions.get(payload.token);
      const since = payload.since;

      // Get the last updated timestamp from the session (or use a stored value)
      const mockLastUpdated = session.lastUpdated || new Date().toISOString();

      // If since matches lastUpdated, return unchanged
      if (since && since === mockLastUpdated) {
        return {
          ok: true,
          data: {
            changed: false,
            lastUpdated: mockLastUpdated,
            pollIntervalSec: 30
          }
        };
      }

      // Update session with new lastUpdated for next poll
      const newLastUpdated = new Date().toISOString();
      session.lastUpdated = newLastUpdated;

      // Return full progress data with detailed structure
      return {
        ok: true,
        data: {
          changed: true,
          client: { displayName: "Sekar & Dimas", eventDate: "2027-01-23", eventLocation: "Balikpapan" },
          overallpct: 90,
          jobs: [
            {
              job: "Dekorasi",
              weight: 35,
              pct: 90,
              tasks: [
                {
                  id: "T-DK-001",
                  title: "Design Virtual & Moodboard",
                  description: "Pembuatan 3D visual & moodboard dekorasi pelaminan, lorong masuk, dan lighting venue sesuai konsep Intim & Hangat.",
                  schedule: "01 Des 2026 - 05 Des 2026",
                  status: "Selesai",
                  completedAt: "2026-12-04T15:30:00+08:00",
                  estimatedFinish: null,
                  progress: 90,
                  pic: "Tim Design Raessa"
                },
                {
                  id: "T-DK-002",
                  title: "Dekorasi Pelaminan",
                  description: "Perakitan kerangka panggung pelaminan 12x4m, pemasangan panel backdrop fabric, ukiran kayu, dan rangkaian bunga fresh.",
                  schedule: "08 Des 2026 - 14 Des 2026",
                  status: "Sedang Dikerjakan",
                  completedAt: null,
                  estimatedFinish: "2026-12-14T18:00:00+08:00",
                  progress: 90,
                  pic: "Vendor Dekorasi Raessa"
                },
                {
                  id: "T-DK-003",
                  title: "Pergola Floral",
                  description: "Konstruksi lengkungan kayu pergola berhias floral melingkar di area karpet merah utama (panjang 18m).",
                  schedule: "10 Des 2026 - 16 Des 2026",
                  status: "Sedang Dikerjakan",
                  completedAt: null,
                  estimatedFinish: "2026-12-16T17:00:00+08:00",
                  progress: 90,
                  pic: "Tim Konstruksi Raessa"
                },
                {
                  id: "T-DK-004",
                  title: "Welcome Gate",
                  description: "Pemasangan gate penyambutan tamu dengan neon flex papan nama pengantin & rangkaian bunga standing di pintu masuk venue.",
                  schedule: "18 Des 2026 - 20 Des 2026",
                  status: "Belum Dimulai",
                  completedAt: null,
                  estimatedFinish: "2026-12-20T12:00:00+08:00",
                  progress: 90,
                  pic: "Vendor Dekorasi Raessa"
                },
                {
                  id: "T-DK-005",
                  title: "Layout & Floor Plan",
                  description: "Finalisasi tata letak meja VIP, stage akustik, booth catering, photobooth, dan rute alur tamu optimal.",
                  schedule: "21 Des 2026 - 22 Des 2026",
                  status: "Belum Dimulai",
                  completedAt: null,
                  estimatedFinish: "2026-12-22T16:00:00+08:00",
                  progress: 90,
                  pic: "Lead Planner Raessa"
                }
              ]
            },
            {
              job: "Wedding Planner (Full Service)",
              weight: 40,
              pct: 90,
              tasks: [
                {
                  id: "T-WP-001",
                  title: "Kick-off Meeting & Concept Brief",
                  description: "Pertemuan perdana penentuan tema, moodboard warna, komitmen anggaran, dan penandatanganan kontrak.",
                  schedule: "15 Nov 2026",
                  status: "Selesai",
                  completedAt: "2026-11-15T14:00:00+08:00",
                  estimatedFinish: null,
                  progress: 90,
                  pic: "Owner Raessa"
                },
                {
                  id: "T-WP-002",
                  title: "Penjadwalan & Booking Vendor Utama",
                  description: "Booking & DP vendor katering, venue, foto-video, sound system, dan MC sesuai konsep yang disepakati.",
                  schedule: "20 Nov 2026 - 01 Des 2026",
                  status: "Selesai",
                  completedAt: "2026-11-30T17:00:00+08:00",
                  estimatedFinish: null,
                  progress: 90,
                  pic: "Koordinator Vendor"
                },
                {
                  id: "T-WP-003",
                  title: "Koordinasi Detail Teknis (Rundown)",
                  description: "Penyusunan alur acara menit demi menit, cue list pembawa acara, alokasi tugas kru, dan contingency plan.",
                  schedule: "02 Des 2026 - 20 Des 2026",
                  status: "Sedang Dikerjakan",
                  completedAt: null,
                  estimatedFinish: "2026-12-20T20:00:00+08:00",
                  progress: 90,
                  pic: "Lead Planner Raessa"
                },
                {
                  id: "T-WP-004",
                  title: "Technical Meeting All Vendors",
                  description: "Gladi bersih teknis dan koordinasi akhir dengan seluruh pimpinan vendor di lokasi venue.",
                  schedule: "15 Jan 2027",
                  status: "Belum Dimulai",
                  completedAt: null,
                  estimatedFinish: "2027-01-15T18:00:00+08:00",
                  progress: 90,
                  pic: "Lead Planner Raessa"
                }
              ]
            },
            {
              job: "Makeup & Busana",
              weight: 25,
              pct: 90,
              tasks: [
                {
                  id: "T-MB-001",
                  title: "Trial Makeup & Hair Styling",
                  description: "Sesi uji coba rias wajah pengantin wanita, penataan sanggul/hijab, dan makeup pengantin pria.",
                  schedule: "25 Nov 2026",
                  status: "Selesai",
                  completedAt: "2026-11-25T16:00:00+08:00",
                  estimatedFinish: null,
                  progress: 90,
                  pic: "MUA Tim Raessa"
                },
                {
                  id: "T-MB-002",
                  title: "Fitting Busana Akad & Resepsi",
                  description: "Penyesuaian ukuran gaun pengantin wanita (2 set), jas pengantin pria, dan aksesoris pelengkap.",
                  schedule: "05 Des 2026 - 15 Des 2026",
                  status: "Sedang Dikerjakan",
                  completedAt: null,
                  estimatedFinish: "2026-12-15T18:00:00+08:00",
                  progress: 90,
                  pic: "Designer Busana Raessa"
                },
                {
                  id: "T-MB-003",
                  title: "Seragam Keluarga & Panitia",
                  description: "Pendistribusian dan pengecekan akhir kain/seragam untuk 20 anggota keluarga & panitia inti.",
                  schedule: "05 Jan 2027 - 10 Jan 2027",
                  status: "Belum Dimulai",
                  completedAt: null,
                  estimatedFinish: "2027-01-10T17:00:00+08:00",
                  progress: 90,
                  pic: "Koordinator Wardrobe"
                }
              ]
            }
          ],
          lastUpdated: newLastUpdated,
          pollIntervalSec: 30
        }
      };
    }
  };
})();
