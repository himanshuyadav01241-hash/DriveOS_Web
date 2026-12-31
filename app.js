import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { getDatabase, ref as dbRef, get, update } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-database.js";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const connectionBadge = document.getElementById("connectionBadge");
const connectionText = document.getElementById("connectionText");

const promptPlateInput = document.getElementById("promptPlateInput");
const aiPromptOutput = document.getElementById("aiPromptOutput");
const copyPromptBtn = document.getElementById("copyPromptBtn");

const fileInput = document.getElementById("fileInput");
const uploadError = document.getElementById("uploadError");
const previewArea = document.getElementById("previewArea");
const previewCanvas = document.getElementById("previewCanvas");
const ctx = previewCanvas.getContext("2d");

const removeBgBtn = document.getElementById("removeBgBtn");
const rotateRightBtn = document.getElementById("rotateRightBtn");
const resetImageBtn = document.getElementById("resetImageBtn");
const downloadPngBtn = document.getElementById("downloadPngBtn");

const bgProgressWrap = document.getElementById("bgProgressWrap");
const bgProgressLabel = document.getElementById("bgProgressLabel");
const bgProgressPct = document.getElementById("bgProgressPct");
const bgProgressBar = document.getElementById("bgProgressBar");
const bgError = document.getElementById("bgError");

const zoomRange = document.getElementById("zoomRange");
const zoomVal = document.getElementById("zoomVal");
const brightnessRange = document.getElementById("brightnessRange");
const brightnessVal = document.getElementById("brightnessVal");
const contrastRange = document.getElementById("contrastRange");
const contrastVal = document.getElementById("contrastVal");
const plateTextInput = document.getElementById("plateTextInput");
const plateSizeRange = document.getElementById("plateSizeRange");
const plateSizeVal = document.getElementById("plateSizeVal");
const plateYRange = document.getElementById("plateYRange");
const plateYVal = document.getElementById("plateYVal");

const sendToCarBtn = document.getElementById("sendToCarBtn");
const sendStatusWrap = document.getElementById("sendStatusWrap");
const sendStatusText = document.getElementById("sendStatusText");
const toastEl = document.getElementById("toast");

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_RTDB_DATA_URL_CHARS = 9_500_000;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const state = {
  sessionCode: null,
  sessionValid: false,
  originalImage: null,
  activeImage: null,
  originalBlob: null,
  zoom: 1,
  rotation: 0,
  brightness: 100,
  contrast: 100,
  plateText: "",
  plateSize: 28,
  plateY: 68
};

let auth = null;
let db = null;

let toastTimer;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2500);
}

function setConnectionStatus(type, text) {
  connectionBadge.className = `status-pill status-${type}`;
  connectionText.textContent = text;
}

function setSendBanner(type, text) {
  sendStatusWrap.className = `status-banner ${type}`;
  sendStatusText.textContent = text;
  sendStatusWrap.classList.remove("hidden");
}

function getSessionCodeFromURL() {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get("code") || "").trim();
  return /^[a-zA-Z0-9_-]{4,24}$/.test(code) ? code : null;
}

async function initFirebaseAndSession() {
  state.sessionCode = getSessionCodeFromURL();
  if (!state.sessionCode || !isFirebaseConfigured()) {
    setConnectionStatus("unavailable", "Unavailable");
    return;
  }

  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getDatabase(app);

    await signInAnonymously(auth);
    const snap = await get(dbRef(db, `sessions/${state.sessionCode}`));
    if (!snap.exists()) {
      setConnectionStatus("unavailable", "Unavailable");
      return;
    }

    const data = snap.val();
    const expired = data.expiresAt && Date.now() > Number(data.expiresAt);
    if (expired || data.active === false) {
      setConnectionStatus("unavailable", "Unavailable");
      return;
    }

    state.sessionValid = true;
    setConnectionStatus("connected", "Connected");
  } catch (err) {
    console.error(err);
    setConnectionStatus("unavailable", "Unavailable");
  }
}

function updateAiPrompt() {
  const plate = (promptPlateInput.value || "").trim().toUpperCase();
  const plateLine = plate
    ? `Replace the original registration plate with: ${plate}.`
    : "Keep the registration plate clean and natural.";

  aiPromptOutput.value =
    `Transform the car in the uploaded photo into a 16:9 commercial studio shot. ` +
    `Show the whole car, with all wheels and nothing cut off. ` +
    `Place the car at a front-three-quarter angle with its nose pointing to the left side of the image, centered and scaled smaller with generous empty transparent space around it. ` +
    `Preserve the exact car model, paint colour, wheels, and details. ` +
    `${plateLine} ` +
    `Remove the entire background completely and output a genuine transparent PNG with no extra objects or watermarks.`;
}

promptPlateInput.addEventListener("input", updateAiPrompt);
copyPromptBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(aiPromptOutput.value);
    showToast("Instruction copied");
  } catch {
    aiPromptOutput.select();
    document.execCommand("copy");
    showToast("Instruction copied");
  }
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  uploadError.classList.add("hidden");
  bgError.classList.add("hidden");
  sendStatusWrap.classList.add("hidden");

  if (!file) {
    sendToCarBtn.disabled = true;
    previewArea.classList.add("hidden");
    return;
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    uploadError.textContent = "Please choose a JPG, PNG, or WEBP image.";
    uploadError.classList.remove("hidden");
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    uploadError.textContent = "File must be smaller than 15 MB.";
    uploadError.classList.remove("hidden");
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      state.originalImage = img;
      state.activeImage = img;
      state.originalBlob = file;
      resetAdjustments();
      previewArea.classList.remove("hidden");
      sendToCarBtn.disabled = false;
      renderCanvas();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

function renderCanvas() {
  const img = state.activeImage;
  if (!img) return;
  const W = 1280, H = 720;
  previewCanvas.width = W;
  previewCanvas.height = H;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate((state.rotation * Math.PI) / 180);
  ctx.filter = `brightness(${state.brightness}%) contrast(${state.contrast}%)`;

  const rot90 = Math.abs(state.rotation % 180) === 90;
  const nW = rot90 ? img.height : img.width;
  const nH = rot90 ? img.width : img.height;
  const scale = Math.min(W / nW, H / nH) * 0.92 * state.zoom;
  ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
  ctx.restore();

  if (state.plateText.trim()) {
    const text = state.plateText.toUpperCase();
    const cx = W / 2;
    const cy = (state.plateY / 100) * H;
    const size = state.plateSize;
    ctx.save();
    ctx.font = `700 ${size}px Inter, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const tw = ctx.measureText(text).width;
    const bw = tw + size * 1.1;
    const bh = size + size * 0.65;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
    ctx.fillStyle = "#111111";
    ctx.fillText(text, cx, cy + 1);
    ctx.restore();
  }
}

function resetAdjustments() {
  state.zoom = 1;
  state.rotation = 0;
  state.brightness = 100;
  state.contrast = 100;
  zoomRange.value = 1;
  zoomVal.textContent = "100%";
  brightnessRange.value = 100;
  brightnessVal.textContent = "100%";
  contrastRange.value = 100;
  contrastVal.textContent = "100%";
}

zoomRange.addEventListener("input", () => {
  state.zoom = Number(zoomRange.value);
  zoomVal.textContent = `${Math.round(state.zoom * 100)}%`;
  renderCanvas();
});
brightnessRange.addEventListener("input", () => {
  state.brightness = Number(brightnessRange.value);
  brightnessVal.textContent = `${state.brightness}%`;
  renderCanvas();
});
contrastRange.addEventListener("input", () => {
  state.contrast = Number(contrastRange.value);
  contrastVal.textContent = `${state.contrast}%`;
  renderCanvas();
});
plateTextInput.addEventListener("input", () => {
  state.plateText = plateTextInput.value;
  renderCanvas();
});
plateSizeRange.addEventListener("input", () => {
  state.plateSize = Number(plateSizeRange.value);
  plateSizeVal.textContent = `${state.plateSize}px`;
  renderCanvas();
});
plateYRange.addEventListener("input", () => {
  state.plateY = Number(plateYRange.value);
  plateYVal.textContent = `${state.plateY}%`;
  renderCanvas();
});
rotateRightBtn.addEventListener("click", () => {
  state.rotation = (state.rotation + 90) % 360;
  renderCanvas();
});
resetImageBtn.addEventListener("click", () => {
  if (!state.originalImage) return;
  state.activeImage = state.originalImage;
  resetAdjustments();
  renderCanvas();
});

removeBgBtn.addEventListener("click", async () => {
  if (!state.originalBlob) return;
  bgError.classList.add("hidden");
  bgProgressWrap.classList.remove("hidden");
  removeBgBtn.disabled = true;
  bgProgressLabel.textContent = "Loading AI model…";
  bgProgressPct.textContent = "5%";
  bgProgressBar.style.width = "5%";

  try {
    const mod = await import("https://esm.sh/@imgly/background-removal@1.5.5");
    const removeBackground = mod.default || mod.removeBackground;
    const blob = await removeBackground(state.originalBlob, {
      progress: (key, cur, total) => {
        if (!total) return;
        const pct = Math.min(99, Math.round((cur / total) * 100));
        bgProgressLabel.textContent = key.includes("fetch") ? "Downloading AI model…" : "Removing background…";
        bgProgressPct.textContent = `${pct}%`;
        bgProgressBar.style.width = `${pct}%`;
      }
    });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      state.activeImage = img;
      renderCanvas();
      URL.revokeObjectURL(url);
      bgProgressPct.textContent = "100%";
      bgProgressBar.style.width = "100%";
      bgProgressLabel.textContent = "Done!";
      showToast("Background removed");
      setTimeout(() => bgProgressWrap.classList.add("hidden"), 1500);
    };
    img.src = url;
  } catch (err) {
    console.error(err);
    bgError.textContent = "Background removal failed on this browser.";
    bgError.classList.remove("hidden");
    bgProgressWrap.classList.add("hidden");
  } finally {
    removeBgBtn.disabled = false;
  }
});

function exportPngBlob() {
  return new Promise((resolve, reject) => {
    previewCanvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Export failed"))), "image/png", 1.0);
  });
}

function exportCompactPngDataUrl() {
  const sizes = [
    [960, 540],
    [640, 360]
  ];
  for (const [w, h] of sizes) {
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = w;
    exportCanvas.height = h;
    const ectx = exportCanvas.getContext("2d");
    ectx.drawImage(previewCanvas, 0, 0, w, h);
    const dataUrl = exportCanvas.toDataURL("image/png");
    if (dataUrl.length <= MAX_RTDB_DATA_URL_CHARS) {
      return dataUrl;
    }
  }
  return null;
}

downloadPngBtn.addEventListener("click", async () => {
  if (!state.activeImage) return;
  const blob = await exportPngBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `driveos-wallpaper-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast("PNG downloaded");
});

sendToCarBtn.addEventListener("click", async () => {
  if (!state.activeImage) return;
  if (!state.sessionCode || !state.sessionValid) {
    setSendBanner("error", "No active car session. Scan the QR code on your car screen first.");
    return;
  }

  sendToCarBtn.disabled = true;
  sendToCarBtn.textContent = "Sending…";
  setSendBanner("", "Saving wallpaper to your car session…");

  try {
    const dataUrl = exportCompactPngDataUrl();
    if (!dataUrl) {
      setSendBanner("error", "Image is too large for Realtime Database. Download the PNG or use a smaller cutout.");
      return;
    }

    await update(dbRef(db, `sessions/${state.sessionCode}`), {
      wallpaperDataUrl: dataUrl,
      wallpaperUpdatedAt: Date.now(),
      updatedByUid: auth.currentUser ? auth.currentUser.uid : null
    });

    setSendBanner("success", "Wallpaper sent! Your car screen will update automatically.");
    showToast("Sent to car");
  } catch (err) {
    console.error(err);
    setSendBanner("error", "Save failed. Check Firebase config, database rules, and session status.");
  } finally {
    sendToCarBtn.disabled = false;
    sendToCarBtn.textContent = "Send to car";
  }
});

updateAiPrompt();
initFirebaseAndSession();
