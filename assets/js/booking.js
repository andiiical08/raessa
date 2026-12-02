/**
 * Fitur Booking & Ketersediaan
 */
(function() {
  "use strict";

  // Simpan data planner untuk dipakai saat booking
  let plannerData = {};
  let currentBookingIdempotencyKey = null;

  function init() {
    const plannerForm = document.querySelector("[data-planner]");
    if (!plannerForm) return;

    loadAvailability();
    setupBookingButton(plannerForm);
    capturePlannerData(plannerForm);
  }

  function capturePlannerData(form) {
    // Ambil data planner saat berubah
    form.addEventListener("input", () => {
      plannerData = {
        scope: form.elements.scope?.value || "",
        scopeId: form.elements.scope?.selectedOptions?.[0]?.getAttribute("data-id") || "",
        concept: getSelectedConcept(),
        budget: form.elements.budget?.value || "",
        guests: form.elements.guests?.value || "",
        date: form.elements.date?.value || "",
        location: form.elements.location?.value || "",
        notes: form.elements.notes?.value || ""
      };
    });
    // Set initial
    setTimeout(() => {
      form.dispatchEvent(new Event("input"));
    }, 100);
  }

  function getSelectedConcept() {
    const activeBtn = document.querySelector("[data-concept][aria-pressed='true']");
    return activeBtn?.dataset.concept || "Pernikahan Intim";
  }

  async function loadAvailability() {
    const container = document.getElementById("availability-panel");
    if (!container) return;

    container.innerHTML = '<p class="small">Memuat ketersediaan...</p>';

    try {
      const res = await window.RaessaAPI.availabilityGet();
      if (res.ok) {
        renderAvailability(res.data, container);
      } else {
        container.innerHTML = '<p class="form-error">Gagal memuat ketersediaan.</p>';
      }
    } catch (e) {
      container.innerHTML = '<p class="form-error">Terjadi kesalahan jaringan.</p>';
    }
  }

  function renderAvailability(data, container) {
    const { capacityMax, used, remaining, state, ongoing, asOf } = data;
    let stateLabel = "Tersedia";
    let stateClass = "";
    if (state === "limited") { stateLabel = "Terbatas"; stateClass = "notice"; }
    if (state === "full") { stateLabel = "Penuh"; stateClass = "form-error"; }

    const ongoingHtml = ongoing && ongoing.length > 0
      ? '<ul class="ongoing-list">' + ongoing.map(o => `<li>${escapeHtml(o.label)} · ${escapeHtml(o.eventDate)} · ${escapeHtml(o.jobSummary || "")}</li>`).join("") + '</ul>'
      : '<p class="small">Belum ada acara berlangsung.</p>';

    container.innerHTML = `
      <div class="availability-summary ${stateClass}">
        <div class="avail-row">
          <span>Kapasitas Maksimal</span>
          <strong>${capacityMax} booking</strong>
        </div>
        <div class="avail-row">
          <span>Terpakai</span>
          <strong>${used}</strong>
        </div>
        <div class="avail-row">
          <span>Sisa Slot</span>
          <strong>${remaining}</strong>
        </div>
        <div class="avail-row">
          <span>Status</span>
          <strong class="${stateClass}">${stateLabel}</strong>
        </div>
        <p class="small">Diperbarui: ${formatDateTime(asOf)}</p>
      </div>
      <details class="ongoing-section">
        <summary>Pekerjaan On Going (${ongoing?.length || 0})</summary>
        ${ongoingHtml}
      </details>
    `;
  }

  function setupBookingButton(plannerForm) {
    const aside = plannerForm.parentElement.querySelector(".summary-panel");
    if (!aside) return;

    const bookingBtn = document.createElement("button");
    bookingBtn.type = "button";
    bookingBtn.className = "btn";
    bookingBtn.textContent = "Ajukan Booking";
    bookingBtn.style.marginTop = "0.5rem";

    bookingBtn.onclick = () => openBookingModal();

    // Masukkan setelah tombol WhatsApp
    const waBtn = aside.querySelector("[data-planner-whatsapp]");
    if (waBtn) waBtn.after(bookingBtn);
  }

  function openBookingModal() {
    // Validasi planner minimal
    if (!plannerData.scope || !plannerData.guests) {
      getNotify()("Lengkapi paket dan jumlah tamu di Wedding Planner terlebih dahulu.");
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay';
    overlay.innerHTML = `
      <div class="popup-content booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
        <button class="popup-close" aria-label="Tutup">&times;</button>
        <h3 id="booking-title">Ajukan Booking</h3>
        <p class="small">Lengkapi data di bawah untuk mengajukan permintaan booking. Data rencana dari Wedding Planner sudah terisi otomatis.</p>
        <form id="booking-form" class="form-panel form-grid">
          <input type="hidden" name="package" value="${escapeHtml(plannerData.scope)}">
          <input type="hidden" name="packageId" value="${escapeHtml(plannerData.scopeId)}">
          <input type="hidden" name="concept" value="${escapeHtml(plannerData.concept)}">
          <input type="hidden" name="budget" value="${escapeHtml(plannerData.budget)}">
          <input type="hidden" name="eventDate" value="${escapeHtml(plannerData.date)}">
          <input type="hidden" name="guests" value="${escapeHtml(plannerData.guests)}">
          <input type="hidden" name="venue" value="${escapeHtml(plannerData.location)}">
          <input type="hidden" name="notes" value="${escapeHtml(plannerData.notes)}">

          <div class="field">
            <label for="b-name">Nama Lengkap <span aria-hidden="true">*</span></label>
            <input type="text" id="b-name" name="name" required autocomplete="name">
          </div>
          <div class="field">
            <label for="b-whatsapp">Nomor WhatsApp <span aria-hidden="true">*</span></label>
            <input type="tel" id="b-whatsapp" name="whatsapp" required placeholder="08xx-xxxx-xxxx" autocomplete="tel">
          </div>
          <div class="field">
            <label for="b-email">Email (opsional)</label>
            <input type="email" id="b-email" name="email" autocomplete="email">
          </div>
          <div class="field">
            <label for="b-city">Kota Acara <span aria-hidden="true">*</span></label>
            <input type="text" id="b-city" name="city" required autocomplete="address-level2" value="${escapeHtml(plannerData.location)}">
          </div>
          <div class="field full">
            <label for="b-venue">Venue / Lokasi Detail (opsional)</label>
            <input type="text" id="b-venue" name="venueDetail" maxlength="120" autocomplete="address-line1">
          </div>
          <div class="field full choice">
            <input type="checkbox" id="b-consent" name="consent" required>
            <label for="b-consent">Saya memahami bahwa mengajukan booking tidak berarti booking terkonfirmasi. Booking baru dikonfirmasi setelah transaksi disetujui bersama Owner Raessa.</label>
          </div>
          <div class="field full">
            <button type="submit" class="btn">Kirim Booking</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(overlay);

    const closeBtn = overlay.querySelector('.popup-close');
    const form = overlay.querySelector('#booking-form');
    const submitBtn = form.querySelector('button[type="submit"]');

    closeBtn.onclick = () => closeModal(overlay);
    form.onsubmit = (e) => handleBookingSubmit(e, overlay);

    requestAnimationFrame(() => overlay.classList.add('active'));
  }

  function closeModal(overlay) {
    overlay.classList.remove('active');
    setTimeout(() => overlay.remove(), 300);
  }

  async function handleBookingSubmit(e, overlay) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const notify = getNotify();

    if (!form.reportValidity()) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Mengirim...';

    // Generate idempotency key sekali per percobaan booking
    currentBookingIdempotencyKey = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);

    const data = {
      action: "booking.create",
      idempotencyKey: currentBookingIdempotencyKey,
      name: form.elements.name.value.trim(),
      whatsapp: form.elements.whatsapp.value.trim(),
      email: form.elements.email.value.trim(),
      package: form.elements.package.value,
      packageId: form.elements.packageId.value,
      concept: form.elements.concept.value,
      eventDate: form.elements.eventDate.value,
      city: form.elements.city.value.trim(),
      venue: form.elements.venueDetail.value.trim(),
      guests: Number(form.elements.guests.value),
      budget: form.elements.budget.value,
      notes: form.elements.notes.value,
      consent: form.elements.consent.checked
    };

    try {
      const res = await window.RaessaAPI.bookingCreate(data);
      if (res.ok) {
        const bookingNo = res.data?.bookingNo || "";
        if (bookingNo) {
          notify("Booking berhasil dikirim! Nomor booking: " + bookingNo);
        } else {
          notify("Booking berhasil dikirim! Tim Raessa akan menghubungi Anda segera.");
        }
        closeModal(overlay);

        // Buka WhatsApp setelah delay singkat
        setTimeout(() => {
          if (res.data?.whatsappUrl) {
            window.open(res.data.whatsappUrl, "_blank");
          }
        }, 500);
      } else {
        const msg = res.error?.message || "Terjadi kesalahan, silakan coba lagi.";
        notify("Gagal: " + msg);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Kirim Booking';
      }
    } catch (err) {
      notify("Terjadi kesalahan jaringan. Silakan coba lagi nanti.");
      submitBtn.disabled = false;
      submitBtn.textContent = 'Kirim Booking';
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

  function formatDateTime(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Makassar" });
    } catch { return iso; }
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  window.addEventListener('DOMContentLoaded', init);
})();