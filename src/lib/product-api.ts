import { FoodApiError } from "./food-api";
import type { LabelProposal, ProductInput, ProductRecord } from "./product-db";

/** Browser-side calls to the product database. Same cookie session as the food and recipe calls. */

async function call<T>(input: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, { credentials: "same-origin", ...init });
  } catch {
    throw new FoodApiError("Can't reach Ostin. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string } & T;
  if (!res.ok) throw new FoodApiError(body.error ?? "Something went wrong.", res.status, body.code);
  return body;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export function listMyProducts() {
  return call<{ products: ProductRecord[] }>("/api/v1/products");
}

export function searchProducts(q: string, signal?: AbortSignal) {
  return call<{ products: ProductRecord[] }>(`/api/v1/products/search?q=${encodeURIComponent(q)}`, { signal });
}

export function getProduct(id: string) {
  return call<{ product: ProductRecord }>(`/api/v1/products/${encodeURIComponent(id)}`);
}

export function getProductByBarcode(gtin: string) {
  return call<{ product: ProductRecord }>(`/api/v1/products/barcode/${encodeURIComponent(gtin)}`);
}

export function createProduct(input: ProductInput) {
  return call<{ product: ProductRecord }>("/api/v1/products", json("POST", input));
}

export function addLabelVersion(id: string, input: ProductInput) {
  return call<{ product: ProductRecord }>(`/api/v1/products/${encodeURIComponent(id)}/labels`, json("POST", input));
}

export function discontinueProduct(id: string) {
  return call<void>(`/api/v1/products/${encodeURIComponent(id)}`, { method: "DELETE" });
}

/** A photo proposal. The form stays unsaved until the person confirms every number. */
export function readLabel(image: string) {
  return call<{ proposal: LabelProposal }>("/api/v1/products/label-read", json("POST", { image }));
}
