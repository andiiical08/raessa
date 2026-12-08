/**
 * Fitur Pop-up Pengunjung Raessa
 */
(function() {
  "use strict";

  const STORAGE_KEY = "raessa_visitor_popup_shown";

  function init() {
    if (!localStorage.getItem(STORAGE_KEY)) {
      setTimeout(showPopup, 3000);
    }
  }

  function showPopup() {
    const overlay = document.createElement('div');
    overlay.className = 'popup-overlay';
    overlay.innerHTML = `
      <div class="popup-content" role="dialog" aria-modal="true" aria-labelledby="popup-title">
        <button class="popup-close" aria-label="Tutup">&times;</button>
        <h3 id="popup-title">Sapa Raessa</h3>
        <p class="small">Mari rencanakan pernikahan impianmu bersama kami. Isi data singkat ini agar kami bisa menghubungi Anda.</p>
        <form id="visitor-form" class="form-panel form-grid">
          <input type="text" name="website" style="display:none !important" tabindex="-1" autocomplete="off">
          <div class="field">
            <label for="v-name">Nama <span aria-hidden="true">*</span></label>
            <input type="text" id="v-name" name="name" required autocomplete="name">
          </div>
          <div class="field">
            <label for="v-email">Email <span aria-hidden="true">*</span></label>
            <input type="email" id="v-email" name="email" required autocomplete="email">
          </div>
          <div class="field">
            <label for="v-phone">Nomor Telepon <span aria-hidden="true">*</span></label>
            <input type="tel" id="v-phone" name="phone" required placeholder="08xx-xxxx-xxxx" autocomplete="tel">
          </div>
          <div class="field">
            <label for="v-city">Kota <span aria-hidden="true">*</span></label>
            <input type="text" id="v-city" name="city" required autocomplete="address-level2">
          </div>
          <div class="field full">
            <label for="v-purpose">Tujuan Kunjungan <span aria-hidden="true">*</span></label>
            <select id="v-purpose" name="purpose" required>
              <option value="">Pilih tujuan</option>
              <option value="Mencari layanan Wedding Organizer">Mencari layanan Wedding Organizer</option>
              <option value="Mencari layanan dekorasi">Mencari layanan dekorasi</option>
              <option value="Mencari layanan makeup">Mencari layanan makeup</option>
              <option value="Mencari busana pengantin">Mencari busana pengantin</option>
              <option value="Mencari layanan katering">Mencari layanan katering</option>
              <option value="Mencari inspirasi pernikahan">Mencari inspirasi pernikahan</option>
              <option value="Lainnya">Lainnya</option>
            </select>
          </div>
          <div class="field full choice">
            <input type="checkbox" id="v-consent" name="consent" required>
            <label for="v-consent">Saya setuju dihubungi oleh tim Raessa untuk keperluan follow-up layanan pernikahan.</label>
          </div>
          <div class="field full">
            <button type="submit" class="btn"> Kirim Data</button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(overlay);

    const closeBtn = overlay.querySelector('.popup-close');
    const form = overlay.querySelector('#visitor-form');
    const submitBtn = form.querySelector('button[type="submit"]');

    closeBtn.onclick = () => closePopup(overlay);
    form.onsubmit = (e) => handleSubmit(e, overlay);

    requestAnimationFrame(() => overlay.classList.add('active'));
  }

  function closePopup(overlay) {
    overlay.classList.remove('active');
    localStorage.setItem(STORAGE_KEY, 'true');
    setTimeout(() => overlay.remove(), 300);
  }

  function getNotify() {
    // Ambil fungsi notify dari main.js (global IIFE tidak ekspos, jadi kita buat sendiri sederhana)
    const toast = document.querySelector(".toast");
    return function(msg) {
      if (!toast) return alert(msg); // fallback
      toast.textContent = msg;
      toast.classList.add("show");
      window.clearTimeout(getNotify.timer);
      getNotify.timer = window.setTimeout(() => toast.classList.remove("show"), 2600);
    };
  }

  async function handleSubmit(e, overlay) {
    e.preventDefault();
    const form = e.target;
    const submitBtn = form.querySelector('button[type="submit"]');
    const notify = getNotify();

    if (!form.reportValidity()) return;

    submitBtn.disabled = true;
    submitBtn.textContent = 'Mengirim...';

    const idempotencyKey = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);

    const data = {
      action: "visitor.create",
      idempotencyKey: idempotencyKey,
      website: form.elements.website.value,
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      city: form.elements.city.value.trim(),
      purpose: form.elements.purpose.value,
      consent: form.elements.consent.checked,
      sourcePage: window.location.pathname
    };

    try {
      const res = await window.RaessaAPI.visitorCreate(data);
      if (res.ok) {
        notify("Terima kasih! Data Anda telah kami terima.");
        closePopup(overlay);
      } else {
        const msg = res.error?.message || "Terjadi kesalahan, silakan coba lagi.";
        notify("Gagal: " + msg);
        submitBtn.disabled = false;
        submitBtn.textContent = 'Kirim Data';
      }
    } catch (err) {
      notify("Terjadi kesalahan jaringan. Silakan coba lagi nanti.");
      submitBtn.disabled = false;
      submitBtn.textContent = 'Kirim Data';
    }
  }

  window.addEventListener('DOMContentLoaded', init);
})();