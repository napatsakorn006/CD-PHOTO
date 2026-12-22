import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  set,
  push,
  update,
  remove,
  onValue
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { APP_CONFIG, FIREBASE_CONFIG } from "./config.js";

const app = initializeApp(FIREBASE_CONFIG);
const db = getDatabase(app);

// รหัสเข้าหน้าแอดมิน
const ADMIN_CREDENTIALS = {
  username: "cd",
  password: "cd67"
};

// ImgBB API Key ค่าเริ่มต้น (ฝังไว้ใช้ได้ทันทีทุกเครื่อง)
const DEFAULT_IMGBB_API_KEY = "1a163cec2c80a29352d2ae9d9694a589";

const SESSION_KEY = "pb_admin_logged_in";

const STORAGE_KEYS = {
  imgbbKey: "pb_imgbb_key",
  maxSize: "pb_max_size",
  quality: "pb_quality",
  expiration: "pb_expiration",
  baseUrl: "pb_base_url"
};

function detectDefaultBaseUrl() {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/admin\.html$/i, "");
  if (!url.pathname.endsWith("/")) url.pathname += "/";
  return `${url.origin}${url.pathname}index.html`;
}

// Elements
const els = {
  loginView: document.getElementById("loginView"),
  loginForm: document.getElementById("loginForm"),
  loginUser: document.getElementById("loginUser"),
  loginPassword: document.getElementById("loginPassword"),
  loginError: document.getElementById("loginError"),
  loginBtn: document.getElementById("loginBtn"),
  adminView: document.getElementById("adminView"),
  adminBoothTitle: document.getElementById("adminBoothTitle"),
  userLabel: document.getElementById("userLabel"),
  logoutBtn: document.getElementById("logoutBtn"),
  apiKeyStatus: document.getElementById("apiKeyStatus"),
  toggleSettingsBtn: document.getElementById("toggleSettingsBtn"),
  settingsPanel: document.getElementById("settingsPanel"),
  imgbbKeyInput: document.getElementById("imgbbKeyInput"),
  maxSizeSelect: document.getElementById("maxSizeSelect"),
  qualitySelect: document.getElementById("qualitySelect"),
  expirationSelect: document.getElementById("expirationSelect"),
  baseUrlInput: document.getElementById("baseUrlInput"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  createQueueForm: document.getElementById("createQueueForm"),
  nextQueueInput: document.getElementById("nextQueueInput"),
  createQueueBtn: document.getElementById("createQueueBtn"),
  uploadStatusBar: document.getElementById("uploadStatusBar"),
  uploadStatusText: document.getElementById("uploadStatusText"),
  uploadProgressFill: document.getElementById("uploadProgressFill"),
  filterTabs: document.getElementById("filterTabs"),
  searchInput: document.getElementById("searchInput"),
  queueStats: document.getElementById("queueStats"),
  queueList: document.getElementById("queueList"),
  emptyQueueState: document.getElementById("emptyQueueState"),
  hiddenFileInput: document.getElementById("hiddenFileInput"),
  qrModal: document.getElementById("qrModal"),
  qrModalClose: document.getElementById("qrModalClose"),
  qrQueueNum: document.getElementById("qrQueueNum"),
  qrQueueCode: document.getElementById("qrQueueCode"),
  qrBox: document.getElementById("qrBox"),
  qrLinkText: document.getElementById("qrLinkText"),
  copyQrLinkBtn: document.getElementById("copyQrLinkBtn"),
  downloadQrBtn: document.getElementById("downloadQrBtn"),
  openCustomerBtn: document.getElementById("openCustomerBtn"),
  toast: document.getElementById("toast")
};

els.adminBoothTitle.textContent = `Admin - ${APP_CONFIG.boothName}`;

let queuesCache = [];
let activeFilter = "all";
let pendingUploadQueue = null;
let isUploading = false;
let queuesUnsub = null;
let currentQrCodeValue = "";
let toastTimer = null;

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
}

function getImgbbKey() {
  return (localStorage.getItem(STORAGE_KEYS.imgbbKey) || DEFAULT_IMGBB_API_KEY).trim();
}

function loadSettings() {
  els.imgbbKeyInput.value = getImgbbKey();
  els.maxSizeSelect.value = localStorage.getItem(STORAGE_KEYS.maxSize) || "2048";
  els.qualitySelect.value = localStorage.getItem(STORAGE_KEYS.quality) || "0.88";
  els.expirationSelect.value = localStorage.getItem(STORAGE_KEYS.expiration) || "604800";
  els.baseUrlInput.value = localStorage.getItem(STORAGE_KEYS.baseUrl) || detectDefaultBaseUrl();
  updateApiKeyBadge();
}

function updateApiKeyBadge() {
  const hasKey = Boolean(getImgbbKey());
  els.apiKeyStatus.textContent = hasKey ? "ตั้งค่า ImgBB พร้อมใช้" : "ยังไม่ได้ใส่ ImgBB Key";
  els.apiKeyStatus.className = hasKey ? "badge badge-ready" : "badge badge-waiting";
  if (!hasKey) els.settingsPanel.classList.remove("hidden");
}

function saveSettings() {
  localStorage.setItem(STORAGE_KEYS.imgbbKey, els.imgbbKeyInput.value.trim());
  localStorage.setItem(STORAGE_KEYS.maxSize, els.maxSizeSelect.value);
  localStorage.setItem(STORAGE_KEYS.quality, els.qualitySelect.value);
  localStorage.setItem(STORAGE_KEYS.expiration, els.expirationSelect.value);
  localStorage.setItem(STORAGE_KEYS.baseUrl, els.baseUrlInput.value.trim() || detectDefaultBaseUrl());
  updateApiKeyBadge();
  showToast("บันทึกการตั้งค่าไว้ในเครื่องนี้แล้ว");
}

function getCustomerLink(code) {
  const base = (localStorage.getItem(STORAGE_KEYS.baseUrl) || detectDefaultBaseUrl()).trim();
  const url = new URL(base);
  url.searchParams.set("q", code);
  return url.toString();
}

function randomSuffix(len = 3) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function suggestNextQueueNumber() {
  const nums = queuesCache
    .map((q) => parseInt(String(q.queueNumber).replace(/\D/g, ""), 10))
    .filter((n) => !Number.isNaN(n));
  const next = nums.length ? Math.max(...nums) + 1 : 1;
  els.nextQueueInput.value = String(next).padStart(3, "0");
}

function formatTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast("คัดลอกลิงก์แล้ว"),
      () => fallbackCopy(text)
    );
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
  showToast("คัดลอกลิงก์แล้ว");
}

function openQrModal(queue) {
  const link = getCustomerLink(queue.code);
  currentQrCodeValue = queue.code;
  els.qrQueueNum.textContent = `#${queue.queueNumber}`;
  els.qrQueueCode.textContent = queue.code;
  els.qrLinkText.textContent = link;
  els.openCustomerBtn.href = link;

  els.qrBox.innerHTML = "";
  new window.QRCode(els.qrBox, {
    text: link,
    width: 210,
    height: 210,
    colorDark: "#161616",
    colorLight: "#ffffff",
    correctLevel: window.QRCode.CorrectLevel.M
  });

  els.qrModal.classList.remove("hidden");
}

function closeQrModal() {
  els.qrModal.classList.add("hidden");
}

function downloadQrImage() {
  const canvas = els.qrBox.querySelector("canvas");
  const img = els.qrBox.querySelector("img");
  let dataUrl = "";
  if (canvas) dataUrl = canvas.toDataURL("image/png");
  else if (img && img.src) dataUrl = img.src;

  if (!dataUrl) {
    showToast("ไม่พบภาพ QR");
    return;
  }
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `qr-${currentQrCodeValue}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ย่อรูปผ่าน Canvas ก่อนอัปโหลด
async function compressImage(file, maxDim, quality) {
  if (!maxDim || maxDim <= 0) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      const longest = Math.max(width, height);

      if (longest <= maxDim && file.type === "image/jpeg") {
        resolve(file);
        return;
      }

      if (longest > maxDim) {
        const scale = maxDim / longest;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }));
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function uploadToImgBB(file, apiKey, expirationSec, customName = "") {
  const form = new FormData();
  form.append("key", apiKey);
  form.append("image", file);
  if (customName) {
    form.append("name", customName);
  }
  if (expirationSec && Number(expirationSec) > 0) {
    form.append("expiration", String(expirationSec));
  }

  const res = await fetch("https://api.imgbb.com/1/upload", {
    method: "POST",
    body: form
  });

  const json = await res.json();
  if (!res.ok || !json.success) {
    const msg = json?.error?.message || "อัปโหลด ImgBB ไม่สำเร็จ";
    throw new Error(msg);
  }

  return {
    url: json.data.url,
    thumb: json.data.thumb?.url || json.data.url,
    deleteUrl: json.data.delete_url || "",
    uploadedAt: Date.now()
  };
}

async function handleBatchUpload(queue, fileList) {
  if (isUploading) {
    showToast("กำลังอัปโหลดชุดก่อนหน้าอยู่ กรุณารอสักครู่");
    return;
  }

  const apiKey = getImgbbKey();
  if (!apiKey) {
    els.settingsPanel.classList.remove("hidden");
    showToast("กรุณาใส่ ImgBB API Key ในเมนูตั้งค่าก่อน");
    return;
  }

  const files = Array.from(fileList);
  if (!files.length) return;

  const maxSize = parseInt(localStorage.getItem(STORAGE_KEYS.maxSize) || "2048", 10);
  const quality = parseFloat(localStorage.getItem(STORAGE_KEYS.quality) || "0.88");
  const expiration = localStorage.getItem(STORAGE_KEYS.expiration) || "604800";
  const existingCount = queue.photos ? Object.keys(queue.photos).length : 0;

  isUploading = true;
  els.uploadStatusBar.classList.remove("hidden");
  els.uploadProgressFill.style.width = "0%";

  let okCount = 0;

  try {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      els.uploadStatusText.textContent = `คิว #${queue.queueNumber}: กำลังย่อและอัปโหลดรูป ${i + 1}/${files.length}...`;
      const prepared = await compressImage(f, maxSize, quality);
      const photoNum = existingCount + i + 1;
      const imageName = `CD67_${queue.code}_${photoNum}`;
      const uploaded = await uploadToImgBB(prepared, apiKey, expiration, imageName);

      const photoRef = push(ref(db, `queues/${queue.code}/photos`));
      await set(photoRef, uploaded);

      await update(ref(db, `queues/${queue.code}`), {
        status: "ready",
        updatedAt: Date.now()
      });

      okCount++;
      els.uploadProgressFill.style.width = `${Math.round(((i + 1) / files.length) * 100)}%`;
    }
    showToast(`อัปโหลดคิว #${queue.queueNumber} สำเร็จ ${okCount} รูป`);
  } catch (err) {
    console.error(err);
    showToast(`อัปโหลดผิดพลาด: ${err.message}`);
  } finally {
    isUploading = false;
    setTimeout(() => els.uploadStatusBar.classList.add("hidden"), 900);
  }
}

function renderQueues() {
  const query = els.searchInput.value.trim().toUpperCase();
  const filtered = queuesCache.filter((q) => {
    const count = q.photos ? Object.keys(q.photos).length : 0;
    const isReady = count > 0;
    if (activeFilter === "waiting" && isReady) return false;
    if (activeFilter === "ready" && !isReady) return false;
    if (query && !String(q.queueNumber).toUpperCase().includes(query) && !q.code.toUpperCase().includes(query)) {
      return false;
    }
    return true;
  });

  els.queueStats.textContent = `${filtered.length} คิว`;
  els.queueList.innerHTML = "";

  if (!filtered.length) {
    els.emptyQueueState.classList.remove("hidden");
    return;
  }
  els.emptyQueueState.classList.add("hidden");

  filtered.forEach((q) => {
    const entries = q.photos
      ? Object.entries(q.photos).sort((a, b) => (a[1].uploadedAt || 0) - (b[1].uploadedAt || 0))
      : [];

    const card = document.createElement("article");
    card.className = "queue-card";

    // Header
    const head = document.createElement("div");
    head.className = "queue-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "queue-title";

    const numEl = document.createElement("strong");
    numEl.textContent = `#${q.queueNumber}`;

    const codeEl = document.createElement("span");
    codeEl.className = "mono";
    codeEl.textContent = q.code;

    const badge = document.createElement("span");
    badge.className = entries.length ? "badge badge-ready" : "badge badge-waiting";
    badge.textContent = entries.length ? `ส่งแล้ว ${entries.length} รูป` : "รอรูป";

    titleWrap.append(numEl, codeEl, badge);

    const timeEl = document.createElement("span");
    timeEl.className = "mono";
    timeEl.textContent = formatTime(q.createdAt);

    head.append(titleWrap, timeEl);
    card.appendChild(head);

    // Thumbnails
    if (entries.length) {
      const thumbRow = document.createElement("div");
      thumbRow.className = "thumb-row";

      entries.forEach(([photoId, photo]) => {
        const box = document.createElement("div");
        box.className = "thumb-item";

        const img = document.createElement("img");
        img.src = photo.thumb || photo.url;
        img.alt = "thumb";
        img.style.cursor = "pointer";
        img.addEventListener("click", () => window.open(photo.url, "_blank", "noopener"));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "thumb-del";
        delBtn.title = "ลบรูปนี้ออกจากคิว";
        delBtn.textContent = "×";
        delBtn.addEventListener("click", async () => {
          if (!confirm(`ลบรูปนี้ออกจากคิว #${q.queueNumber}?`)) return;
          await remove(ref(db, `queues/${q.code}/photos/${photoId}`));
          if (entries.length - 1 === 0) {
            await update(ref(db, `queues/${q.code}`), { status: "waiting", updatedAt: Date.now() });
          }
          showToast("ลบรูปออกจากคิวแล้ว");
        });

        box.append(img, delBtn);
        thumbRow.appendChild(box);
      });

      card.appendChild(thumbRow);
    }

    // Actions
    const actions = document.createElement("div");
    actions.className = "queue-actions";

    const uploadBtn = document.createElement("button");
    uploadBtn.type = "button";
    uploadBtn.className = "btn btn-primary btn-sm";
    uploadBtn.textContent = entries.length ? "+ เพิ่มรูป" : "อัปโหลดรูป";
    uploadBtn.addEventListener("click", () => {
      pendingUploadQueue = q;
      els.hiddenFileInput.value = "";
      els.hiddenFileInput.click();
    });

    const qrBtn = document.createElement("button");
    qrBtn.type = "button";
    qrBtn.className = "btn btn-sm";
    qrBtn.textContent = "แสดง QR";
    qrBtn.addEventListener("click", () => openQrModal(q));

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn-sm";
    copyBtn.textContent = "คัดลอกลิงก์";
    copyBtn.addEventListener("click", () => copyText(getCustomerLink(q.code)));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger btn-sm";
    deleteBtn.textContent = "ลบคิว";
    deleteBtn.addEventListener("click", async () => {
      if (!confirm(`ต้องการลบคิว #${q.queueNumber} (${q.code}) ออกจากระบบใช่ไหม?`)) return;
      await remove(ref(db, `queues/${q.code}`));
      showToast(`ลบคิว #${q.queueNumber} แล้ว`);
    });

    actions.append(uploadBtn, qrBtn, copyBtn, deleteBtn);
    card.appendChild(actions);

    els.queueList.appendChild(card);
  });
}

function subscribeQueues() {
  if (queuesUnsub) queuesUnsub();
  queuesUnsub = onValue(
    ref(db, "queues"),
    (snapshot) => {
      const val = snapshot.val() || {};
      queuesCache = Object.values(val).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      renderQueues();
      if (!document.activeElement || document.activeElement !== els.nextQueueInput) {
        suggestNextQueueNumber();
      }
    },
    (err) => {
      console.error(err);
      showToast("ดึงข้อมูลไม่สำเร็จ กรุณาเช็ก Firebase Rules");
    }
  );
}

function showAdmin() {
  els.loginView.classList.add("hidden");
  els.adminView.classList.remove("hidden");
  els.userLabel.textContent = ADMIN_CREDENTIALS.username;
  loadSettings();
  subscribeQueues();
}

function showLogin() {
  if (queuesUnsub) {
    queuesUnsub();
    queuesUnsub = null;
  }
  els.adminView.classList.add("hidden");
  els.loginView.classList.remove("hidden");
}

// Events
els.loginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  els.loginError.classList.add("hidden");

  const inputUser = els.loginUser.value.trim().toLowerCase();
  const inputPass = els.loginPassword.value.trim();

  if (inputUser === ADMIN_CREDENTIALS.username && inputPass === ADMIN_CREDENTIALS.password) {
    sessionStorage.setItem(SESSION_KEY, "1");
    els.loginPassword.value = "";
    showAdmin();
  } else {
    els.loginError.textContent = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";
    els.loginError.classList.remove("hidden");
  }
});

els.logoutBtn.addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  showLogin();
});

els.toggleSettingsBtn.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("hidden");
});

els.saveSettingsBtn.addEventListener("click", saveSettings);

els.createQueueForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const cleanNum = els.nextQueueInput.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!cleanNum) return;

  const code = `${cleanNum}-${randomSuffix(3)}`;
  const queueData = {
    queueNumber: cleanNum,
    code,
    status: "waiting",
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  els.createQueueBtn.disabled = true;
  try {
    await set(ref(db, `queues/${code}`), queueData);
    els.nextQueueInput.value = "";
    openQrModal(queueData);
  } catch (err) {
    showToast(`สร้างคิวไม่สำเร็จ: ${err.message}`);
  } finally {
    els.createQueueBtn.disabled = false;
  }
});

els.hiddenFileInput.addEventListener("change", () => {
  if (pendingUploadQueue && els.hiddenFileInput.files.length) {
    handleBatchUpload(pendingUploadQueue, els.hiddenFileInput.files);
  }
});

els.filterTabs.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab-btn");
  if (!btn) return;
  els.filterTabs.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  renderQueues();
});

els.searchInput.addEventListener("input", renderQueues);

els.qrModalClose.addEventListener("click", closeQrModal);
els.qrModal.addEventListener("click", (e) => {
  if (e.target === els.qrModal) closeQrModal();
});
els.copyQrLinkBtn.addEventListener("click", () => copyText(els.qrLinkText.textContent));
els.downloadQrBtn.addEventListener("click", downloadQrImage);

// ตรวจสถานะล็อกอินเดิมในแท็บนี้
if (sessionStorage.getItem(SESSION_KEY) === "1") {
  showAdmin();
} else {
  showLogin();
}