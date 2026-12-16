// js/anuncios.js
import { db, auth } from "./firebase/firebase.init.js";
import { collection, query, where, getDocs, getDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

const LS_KEY = "gesagpro_anuncios_vistos";

function getVistos() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return (typeof parsed === "object" && parsed !== null) ? parsed : {};
  } catch { return {}; }
}

function setVisto(key) {
  const v = getVistos();
  v[key] = Date.now();
  localStorage.setItem(LS_KEY, JSON.stringify(v));
}

function getKey(a) {
  const v = (a.version && String(a.version).trim()) || "1";
  return `${a.id}:${v}`;
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function isSafeUrl(url) {
  if (typeof url !== "string" || !url.trim()) return false;
  const u = url.trim().toLowerCase();
  if (u.startsWith("javascript:") || u.startsWith("data:") || u.startsWith("vbscript:")) return false;
  return u.startsWith("http://") || u.startsWith("https://") || u.startsWith("./") || u.startsWith("/") || u.startsWith("#");
}

function getTarget(url) {
  if (!url) return "_self";
  const u = url.trim().toLowerCase();
  return (u.startsWith("http://") || u.startsWith("https://")) ? "_blank" : "_self";
}

function safeIcon(icono, fallback) {
  return (/^fa-[a-z0-9-]+$/.test(icono || "")) ? icono : fallback;
}

const COLOR_MAP = {
  info:    { header: "text-indigo-400",  bg: "bg-indigo-500/20",  border: "border-indigo-500/30",  icon: "fa-circle-info" },
  success: { header: "text-emerald-400", bg: "bg-emerald-500/20", border: "border-emerald-500/30", icon: "fa-circle-check" },
  warning: { header: "text-amber-400",   bg: "bg-amber-500/20",   border: "border-amber-500/30",   icon: "fa-triangle-exclamation" },
  update:  { header: "text-cyan-400",    bg: "bg-cyan-500/20",    border: "border-cyan-500/30",    icon: "fa-rocket" },
};

function waitForUserData() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      unsub();
      if (!user) { resolve(null); return; }
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (!snap.exists()) { resolve(null); return; }
        const ud = snap.data();
        if (ud.enabled === false) { resolve(null); return; }
        resolve(ud);
      } catch (e) {
        console.error("[anuncios]", e);
        resolve(null);
      }
    });
  });
}

export async function initAnuncios(userData = null) {
  if (typeof Swal === "undefined") { console.warn("[anuncios] SweetAlert2 no cargado"); return; }

  try {
    let ud = userData;
    if (!ud) {
      ud = await waitForUserData();
      if (!ud) return;
    }

    const q = query(collection(db, "anuncios"), where("enabled", "==", true));
    const snap = await getDocs(q);
    const anuncios = [];
    snap.forEach(d => anuncios.push({ id: d.id, ...d.data() }));

    const userRole = ud.role || "viewer";
    const userModulos = Array.isArray(ud.modulos) ? ud.modulos : [];

    const filtered = anuncios.filter(a => {
      if (Array.isArray(a.targetRoles) && a.targetRoles.length > 0) {
        if (!a.targetRoles.includes(userRole)) return false;
      }
      if (Array.isArray(a.targetModulos) && a.targetModulos.length > 0) {
        if (!a.targetModulos.some(m => userModulos.includes(m))) return false;
      }
      return true;
    });

    const vistos = getVistos();
    const noVistos = filtered
      .filter(a => !vistos[getKey(a)])
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return tb - ta;
      });

    if (noVistos.length === 0) return;

    mostrarAnuncios(noVistos.slice(0, 5)); // máx 5 por sesión
  } catch (err) {
    console.error("[anuncios] Error:", err);
  }
}

export function previewAnuncio(anuncio) {
  const a = { id: anuncio.id || "__preview__", ...anuncio };
  mostrarAnuncios([a], { persist: false, disableCTA: true });
}

export function resetAnunciosVistos() {
  localStorage.removeItem(LS_KEY);
}

export function getVistosCount() {
  return Object.keys(getVistos()).length;
}

export function isVisto(anuncio) {
  return !!getVistos()[getKey(anuncio)];
}

function mostrarAnuncios(anuncios, opts = {}) {
  const { persist = true, disableCTA = false } = opts;
  let idx = 0;

  const showNext = () => {
    if (idx >= anuncios.length) return;
    const a = anuncios[idx];
    idx++;
    const remaining = anuncios.length - idx;

    const style = COLOR_MAP[a.tipo] || COLOR_MAP.info;
    const iconClass = safeIcon(a.icono, style.icon);
    const hasCTA = !disableCTA && a.ctaTexto && a.ctaUrl && isSafeUrl(a.ctaUrl);

    Swal.fire({
      html: `
        <div class="text-center space-y-4 px-2">
          <div class="inline-flex items-center justify-center w-16 h-16 rounded-2xl ${style.bg} border ${style.border}">
            <i class="fa-solid ${iconClass} text-2xl ${style.header}"></i>
          </div>
          ${a.version ? `<div><span class="inline-block px-2.5 py-1 rounded-md bg-slate-800 text-slate-300 text-[10px] font-bold tracking-wider">v${escapeHtml(a.version)}</span></div>` : ""}
          <h3 class="text-xl font-black text-white leading-tight">${escapeHtml(a.titulo)}</h3>
          <p class="text-sm text-slate-300 leading-relaxed text-left">${escapeHtml(a.mensaje).replace(/\n/g, "<br>")}</p>
          ${remaining > 0 ? `<p class="text-[10px] text-slate-500 font-bold uppercase tracking-wider">+${remaining} anuncio${remaining !== 1 ? "s" : ""} más</p>` : ""}
        </div>
      `,
      confirmButtonText: hasCTA ? a.ctaTexto : "Entendido",
      confirmButtonColor: "#6366f1",
      background: "#0f172a",
      color: "#f1f5f9",
      customClass: { popup: "rounded-3xl" },
      allowOutsideClick: false,
      allowEscapeKey: false,
    }).then(() => {
      if (persist) setVisto(getKey(a));

      if (hasCTA) {
        const target = getTarget(a.ctaUrl);
        if (target === "_blank") {
          window.open(a.ctaUrl, "_blank", "noopener,noreferrer");
          showNext();
        } else {
          window.location.href = a.ctaUrl; // navega fuera
        }
      } else {
        showNext();
      }
    });
  };

  showNext();
}