import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getDatabase, ref, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { APP_CONFIG, FIREBASE_CONFIG } from "./config.js";

const app = initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);

// Elements
const els = {
  boothName: document.getElementById("boothName"),
  boothSubtitle: document.getElementById("boothSubtitle"),
  footerNote: document.getElementById("footerNote"),
  lookupSection: document.getElementById("lookupSection"),
  queueForm: document.getElementById("queueForm"),
  queueInput: document.getElementById("queueInput"),
  lookupError: document.getElementById("lookupError"),
  resultSection: document.getElementById("resultSection"),
  backBtn: document.getElementById("backBtn"),
  liveIndicator: document.getElementById("liveIndicator"),
  statusQueueNum: document.getElementById("statusQueueNum"),
  statusCode: document.getElementById("statusCode"),
  statusBadge: document.getElementById("statusBadge"),
  waitingState: document.getElementById("waitingState"),
  errorState: document.getElementById("errorState"),
  errorMessage: document.getElementById("errorMessage"),
  galleryState: document.getElementById("galleryState"),
  photoCount: document.getElementById("photoCount"),
  photoGrid: document.getElementById("photoGrid"),
  toast: document.getElementById("toast")
};

els.boothName.textContent = APP_CONFIG.boothName;
els.boothSubtitle.textContent = APP_CONFIG.boothSubtitle;
els.footerNote.textContent = APP_CONFIG.footerNote;
document.title = `รับรูปถ่าย - ${APP_CONFIG.boothName}`;

let currentUnsub = null;
let toastTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
}

function normalizeCode(raw) {
  return (raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
}

function isValidCode(code) {
  return /^[A-Z0-9-]{2,24}$/.test(code);
}

function isSafeImageUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function isMobileOrTablet() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod|Android/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function hideAllStates() {
  els.waitingState.classList.add("hidden");
  els.errorState.classList.add("hidden");
  els.galleryState.classList.add("hidden");
}

function showLookup() {
  if (currentUnsub) {
    currentUnsub();
    currentUnsub = null;
  }
  els.resultSection.classList.add("hidden");
  els.lookupSection.classList.remove("hidden");
  const url = new URL(window.location.href);
  url.searchParams.delete("q");
  window.history.replaceState({}, "", url.toString());
}

async function savePhoto(url, filename) {
  try {
    showToast("กำลังเตรียมไฟล์รูป...");
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error("fetch failed");
    const blob = await res.blob();
    const ext = blob.type.includes("png") ? "png" : "jpg";
    const finalName = `${filename}.${ext}`;

    // บนมือถือ / iPad ใช้ Web Share เพื่อให้กดบันทึกลงคลังรูปภาพได้ง่ายขึ้น
    if (isMobileOrTablet() && typeof File !== "undefined" && navigator.canShare) {
      const file = new File([blob], finalName, { type: blob.type || "image/jpeg" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: finalName });
        return;
      }
    }

    // คอมพิวเตอร์ หรือเบราว์เซอร์ที่ไม่รองรับ Share File
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = finalName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    showToast("เริ่มดาวน์โหลดรูปแล้ว");
  } catch (err) {
    if (err && err.name === "AbortError") return;
    window.open(url, "_blank", "noopener");
    showToast("เปิดรูปเต็มแล้ว กดค้างเพื่อบันทึกรูปได้เลย");
  }
}

function renderGallery(code, queueNumber, photos) {
  els.photoCount.textContent = `รูปถ่าย ${photos.length} ใบ`;
  els.photoGrid.innerHTML = "";

  photos.forEach((item, idx) => {
    if (!isSafeImageUrl(item.url)) return;

    const card = document.createElement("article");
    card.className = "photo-card";

    const img = document.createElement("img");
    img.src = item.url;
    img.alt = `รูปคิว ${queueNumber || code} ใบที่ ${idx + 1}`;
    img.loading = "lazy";

    const actions = document.createElement("div");
    actions.className = "photo-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "btn btn-primary btn-sm";
    saveBtn.textContent = "บันทึกรูป";
    saveBtn.addEventListener("click", () => {
      savePhoto(item.url, `photo-q${queueNumber || code}-${idx + 1}`);
    });

    const openLink = document.createElement("a");
    openLink.className = "btn btn-sm";
    openLink.href = item.url;
    openLink.target = "_blank";
    openLink.rel = "noopener";
    openLink.textContent = "เปิดรูปเต็ม";

    actions.appendChild(saveBtn);
    actions.appendChild(openLink);
    card.appendChild(img);
    card.appendChild(actions);
    els.photoGrid.appendChild(card);
  });
}

function watchQueue(rawCode) {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) {
    els.lookupError.textContent = "รูปแบบรหัสคิวไม่ถูกต้อง (ใช้ตัวอักษรภาษาอังกฤษ ตัวเลข และขีดกลางเท่านั้น)";
    els.lookupError.classList.remove("hidden");
    return;
  }

  els.lookupError.classList.add("hidden");
  els.lookupSection.classList.add("hidden");
  els.resultSection.classList.remove("hidden");

  // อัปเดต URL โดยคง subpath ของ GitHub Pages ไว้
  const url = new URL(window.location.href);
  url.searchParams.set("q", code);
  window.history.replaceState({}, "", url.toString());

  if (currentUnsub) {
    currentUnsub();
    currentUnsub = null;
  }

  hideAllStates();
  els.statusQueueNum.textContent = "กำลังค้นหา";
  els.statusCode.textContent = code;
  els.statusBadge.className = "badge badge-neutral";
  els.statusBadge.textContent = "กำลังเชื่อมต่อ";
  els.liveIndicator.classList.add("hidden");

  const queueRef = ref(db, `queues/${code}`);
  currentUnsub = onValue(
    queueRef,
    (snapshot) => {
      hideAllStates();

      if (!snapshot.exists()) {
        els.statusQueueNum.textContent = "ไม่พบคิว";
        els.statusCode.textContent = code;
        els.statusBadge.className = "badge badge-neutral";
        els.statusBadge.textContent = "ไม่มีข้อมูล";
        els.liveIndicator.classList.add("hidden");
        els.errorMessage.textContent = `ไม่พบรหัสคิว "${code}" กรุณาตรวจสอบอีกครั้ง หรือสอบถามทีมงานหน้าบูธ`;
        els.errorState.classList.remove("hidden");
        return;
      }

      const data = snapshot.val();
      const qNum = data.queueNumber || code;
      els.statusQueueNum.textContent = `#${qNum}`;
      els.statusCode.textContent = code;
      els.liveIndicator.classList.remove("hidden");

      const photos = data.photos
        ? Object.values(data.photos).sort((a, b) => (a.uploadedAt || 0) - (b.uploadedAt || 0))
        : [];

      if (photos.length === 0) {
        els.statusBadge.className = "badge badge-waiting";
        els.statusBadge.textContent = "กำลังเตรียมรูป";
        els.waitingState.classList.remove("hidden");
      } else {
        els.statusBadge.className = "badge badge-ready";
        els.statusBadge.textContent = "รูปพร้อมรับแล้ว";
        renderGallery(code, qNum, photos);
        els.galleryState.classList.remove("hidden");
      }
    },
    (error) => {
      console.error(error);
      hideAllStates();
      els.liveIndicator.classList.add("hidden");
      els.statusBadge.className = "badge badge-neutral";
      els.statusBadge.textContent = "เชื่อมต่อไม่ได้";
      els.errorMessage.textContent = "เกิดข้อผิดพลาดในการดึงข้อมูล กรุณาลองโหลดหน้านี้อีกครั้ง";
      els.errorState.classList.remove("hidden");
    }
  );
}

// Events
els.queueForm.addEventListener("submit", (e) => {
  e.preventDefault();
  watchQueue(els.queueInput.value);
});

els.backBtn.addEventListener("click", () => {
  els.queueInput.value = "";
  showLookup();
});

// Auto-load เมื่อสแกน QR (?q=...)
const params = new URLSearchParams(window.location.search);
const initialCode = params.get("q");
if (initialCode) {
  els.queueInput.value = normalizeCode(initialCode);
  watchQueue(initialCode);
}