// js/sugerencias-modal.js
// ════════════════════════════════════════════════════════════
// Prompt de sugerencias — cada X días, con "no volver a mostrar"
// Persistencia por usuario en localStorage (no requiere Firestore)
// ════════════════════════════════════════════════════════════

const STORAGE_PREFIX = "gesagpro:sugerencias";
const DEFAULT_INTERVAL_DAYS = 2;
const DEFAULT_REDIRECT = "./sugerencias.html";

// ── Storage helpers ─────────────────────────────────────────
function storageKey(uid) {
    return `${STORAGE_PREFIX}:${uid}`;
}

function getState(uid) {
    try {
        return JSON.parse(localStorage.getItem(storageKey(uid)) || "{}") || {};
    } catch {
        return {};
    }
}

function setState(uid, patch) {
    try {
        const current = getState(uid);
        localStorage.setItem(storageKey(uid), JSON.stringify({ ...current, ...patch }));
    } catch (e) {
        console.warn("[sugerencias] No se pudo escribir en localStorage:", e);
    }
}

// ── API pública ─────────────────────────────────────────────
export function shouldShowSuggestions(uid, intervalDays = DEFAULT_INTERVAL_DAYS) {
    if (!uid) return false;
    const state = getState(uid);

    // Si el usuario marcó "no volver a mostrar", respetamos siempre.
    if (state.neverShow === true) return false;

    const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
    const now = Date.now();

    // Primera visita: inicializamos el timestamp pero NO mostramos todavía.
    if (!state.lastShown) {
        setState(uid, { lastShown: now });
        return false;
    }

    return (now - state.lastShown) >= intervalMs;
}

export function markSuggestionsShown(uid) {
    setState(uid, { lastShown: Date.now() });
}

export function markSuggestionsNeverShow(uid) {
    setState(uid, { neverShow: true, disabledAt: Date.now() });
}

export function getSuggestionsState(uid) {
    return getState(uid);
}

export function resetSuggestionsState(uid) {
    try { localStorage.removeItem(storageKey(uid)); } catch {}
}

// ── Carga dinámica de SweetAlert2 (por si la página no lo tiene) ─
async function ensureSwal() {
    if (typeof window.Swal !== "undefined") return window.Swal;
    await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "https://cdn.jsdelivr.net/npm/sweetalert2@11";
        s.onload = resolve;
        s.onerror = reject;
        document.head.appendChild(s);
    });
    return window.Swal;
}

// ── Función principal a llamar desde cada página ────────────
export async function promptSuggestionsIfDue({
    uid,
    isAdmin = false,
    modulos = [],
    intervalDays = DEFAULT_INTERVAL_DAYS,
    redirectUrl = DEFAULT_REDIRECT,
    delayMs = 900
} = {}) {
    if (!uid) return false;

    // Solo usuarios con acceso al módulo "sugerencias" (o admins)
    const canSend = isAdmin || (Array.isArray(modulos) && modulos.includes("sugerencias"));
    if (!canSend) return false;

    if (!shouldShowSuggestions(uid, intervalDays)) return false;

    // Marcamos como mostrado ANTES de mostrar para no repetir en la misma sesión
    markSuggestionsShown(uid);

    const Swal = await ensureSwal();

    // Pequeña espera para no competir con el boot overlay / load inicial
    await new Promise(r => setTimeout(r, delayMs));

    const result = await Swal.fire({
        // Título con gradiente
        title: `<span style="font-size: 22px; font-weight: 800; background: linear-gradient(90deg, #f472b6, #818cf8); -webkit-background-clip: text; -webkit-text-fill-color: transparent;">¡Tu idea nos hace crecer! 🚀</span>`,
        
        // HTML personalizado (incluye el emoji flotante y los textos)
        html: `
            <style>
                @keyframes float {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-12px); }
                }
                .emoji-float {
                    display: inline-block;
                    animation: float 2.5s ease-in-out infinite;
                    font-size: 65px;
                    filter: drop-shadow(0 0 15px rgba(244, 114, 182, 0.5));
                }
                /* Ocultar el borde blanco por defecto del icono de SweetAlert2 */
                .swal2-icon { border: none !important; margin: 0 !important; }
            </style>
            <div style="text-align: center; color: #cbd5e1; margin-top: -10px;">
                <p style="margin: 0 0 12px; font-size: 15px; line-height: 1.5;">
                    ¿Tienes una sugerencia genial o encontraste algo raro?
                </p>
                <p style="margin: 0; font-size: 13px; color: #94a3b8;">
                    Tu opinión ayuda a que <b style="color: #f472b6;">GesagPRO</b> sea aún más increíble. ✨
                </p>
            </div>
        `,
        
        // Reemplazamos el icono por uno personalizado animado
        iconHtml: '<span class="emoji-float">💡</span>',
        
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: '<i class="fa-solid fa-paper-plane" style="margin-right:6px;"></i>Enviar idea',
        denyButtonText:    '<i class="fa-solid fa-bell-slash" style="margin-right:6px;"></i>No volver a ver',
        cancelButtonText: "Ahora no",
        
        // Orden de los botones (Enviar a la derecha)
        reverseButtons: true,
        focusCancel: true,
        
        // Mantenemos el fondo oscuro pero con un resplandor
        background: "#0f172a",
        color: "#f8fafc",
        
        // Clases de Tailwind para hacerlo "fun" y colorido
        customClass: {
            popup: 'border border-slate-700/50 rounded-[2rem] shadow-[0_0_50px_-12px_rgba(99,102,241,0.5)]',
            confirmButton: 'bg-gradient-to-r from-pink-500 to-violet-500 hover:from-pink-400 hover:to-violet-400 text-white font-bold py-3 px-6 rounded-xl shadow-lg shadow-pink-500/30 transition-all hover:scale-105 active:scale-95 border-none',
            denyButton: 'bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold py-3 px-6 rounded-xl border border-slate-600 transition-all hover:scale-105 active:scale-95',
            cancelButton: 'bg-transparent text-slate-400 font-semibold py-3 px-6 hover:text-white transition-all shadow-none border-none'
        }
    });

    if (result.isConfirmed) {
        window.location.href = redirectUrl;
    } else if (result.isDenied) {
        markSuggestionsNeverShow(uid);
        Swal.fire({
            toast: true,
            position: "top-end",
            icon: "info",
            title: "No volveremos a mostrarte este mensaje",
            showConfirmButton: false,
            timer: 2500,
            background: "#0f172a",
            color: "#f8fafc"
        });
    }
    // Si `cancel` → no hacemos nada, vuelve a mostrarse en 2 días.

    return true;
}