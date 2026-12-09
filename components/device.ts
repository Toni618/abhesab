// آب‌حساب — شناسه نصب مرورگر
// Browser storage is not a hardware identity; it binds a license to one browser profile/install.
"use client";

function getInstallId(): string {
  try {
    const key = "abhesab_install_id";
    let id = localStorage.getItem(key);
    if (!id) {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    throw new Error("ذخیره‌سازی محلی مرورگر غیرفعال است؛ برای فعال‌سازی لایسنس آن را مجاز کنید.");
  }
}

/** Stable hash of a random browser-install identifier; does not fingerprint hardware. */
export async function deviceHash(): Promise<string> {
  const install = getInstallId();
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ABHESAB_INSTALL:${install}`));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Human-readable device description; no raw user-agent is stored server-side. */
export function deviceLabel(): string {
  const nav = window.navigator;
  const mobile = /Mobi|Android|iPhone|iPad/i.test(nav.userAgent) ? "موبایل" : "دسکتاپ";
  const plat = /Windows/.test(nav.userAgent) ? "Windows" : /Linux/.test(nav.userAgent) ? "Linux" : /Mac/.test(nav.userAgent) ? "macOS" : "Web";
  return `${mobile} · ${plat} · ${screen.width}×${screen.height}`;
}
