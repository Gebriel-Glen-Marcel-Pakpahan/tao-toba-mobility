// Client-side customer session manager with automatic token refresh & clean expiry recovery

export function saveCustomerSession(opts: {
  accessToken: string;
  refreshToken?: string | null;
  customer: { email: string; full_name?: string; phone?: string };
}): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem("ttm_staff_token");
  localStorage.removeItem("ttm_staff_info");
  localStorage.setItem("ttm_customer_token", opts.accessToken);
  if (opts.refreshToken) {
    localStorage.setItem("ttm_customer_refresh_token", opts.refreshToken);
  }
  localStorage.setItem("ttm_customer_info", JSON.stringify(opts.customer));
  window.dispatchEvent(new Event("ttm-auth-change"));
}

export function clearCustomerSession(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem("ttm_customer_token");
  localStorage.removeItem("ttm_customer_refresh_token");
  localStorage.removeItem("ttm_customer_info");
  window.dispatchEvent(new Event("ttm-auth-change"));
}

async function tryRefreshCustomerToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const refreshToken = localStorage.getItem("ttm_customer_refresh_token");
  if (!refreshToken) return null;

  try {
    const res = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const newAccess = json?.data?.access_token as string | undefined;
    const newRefresh = json?.data?.refresh_token as string | undefined;
    if (!newAccess) return null;

    localStorage.setItem("ttm_customer_token", newAccess);
    if (newRefresh) {
      localStorage.setItem("ttm_customer_refresh_token", newRefresh);
    }
    window.dispatchEvent(new Event("ttm-auth-change"));
    return newAccess;
  } catch {
    return null;
  }
}

export async function fetchWithCustomerAuth(
  input: string,
  init?: RequestInit
): Promise<Response> {
  const token = typeof window !== "undefined" ? localStorage.getItem("ttm_customer_token") : null;
  const headers = new Headers(init?.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const firstRes = await fetch(input, { ...init, headers });
  if (firstRes.status !== 401) {
    return firstRes;
  }

  // Attempt transparent refresh via refresh_token
  const refreshedToken = await tryRefreshCustomerToken();
  if (refreshedToken) {
    const retryHeaders = new Headers(init?.headers);
    retryHeaders.set("Authorization", `Bearer ${refreshedToken}`);
    const retryRes = await fetch(input, { ...init, headers: retryHeaders });
    if (retryRes.status !== 401) {
      return retryRes;
    }
  }

  // Session is truly expired; clear stale token so UI prompts fresh login
  clearCustomerSession();
  return firstRes;
}
