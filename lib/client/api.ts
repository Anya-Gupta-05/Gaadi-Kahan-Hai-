/** Browser fetch helpers. Every API route returns ApiResponse<T>; network failures become one too. */
import type { ApiResponse } from "../types";

const offline = <T>(): ApiResponse<T> => ({
  ok: false,
  error: { code: "INTERNAL_ERROR", message: "Server not reachable — retrying", messageHi: "सर्वर से संपर्क नहीं हुआ" },
});

export async function api<T>(url: string, init?: RequestInit): Promise<ApiResponse<T>> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...init?.headers } });
    return (await res.json()) as ApiResponse<T>;
  } catch {
    return offline<T>();
  }
}

export const getJson = <T>(url: string) => api<T>(url);
export const postJson = <T>(url: string, body: unknown = {}) => api<T>(url, { method: "POST", body: JSON.stringify(body) });
