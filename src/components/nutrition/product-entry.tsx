"use client";

import { useEffect, useMemo, useState } from "react";
import { Barcode, Camera, Plus, Trash2 } from "lucide-react";
import { Decimal } from "@/calculations/decimal";
import { NUTRIENT_BY_CODE, NUTRIENT_CODES, type NutrientCode, type NutrientValues, displayValue } from "@/calculations/nutrition-math";
import { type LabelBasis, type LabelMath, type ServingUnit, labelNutrition, parseGtin, productPortion } from "@/calculations/product-math";
import { localMinutes, zonedInstant } from "@/lib/date";
import { useToday } from "@/lib/hooks";
import { addLabelVersion, createProduct, discontinueProduct, getProductByBarcode, listMyProducts, readLabel, searchProducts } from "@/lib/product-api";
import type { ProductInput, ProductRecord } from "@/lib/product-db";
import { markAiConsentNeeded } from "@/lib/session";
import { actions, newId, useAppState } from "@/lib/store";
import type { LocalDate, MealItem } from "@/lib/types";
import { AiConsentCard, useAiConsentNeeded } from "../ai-consent";
import { cn } from "../ui";

const SHOWN: NutrientCode[] = ["energy_kcal", "protein_g", "carbohydrate_g", "fat_g", "fibre_g", "sodium_mg", "saturated_fat_g", "sugars_g"];
const minutesNow = (timezone: string) => localMinutes(Date.now(), timezone);
const fmt = (value: string | null | undefined) => (value == null ? "–" : Decimal.from(value).round(1).toString());

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Couldn't read that photo."));
    reader.readAsDataURL(file);
  });
}

async function scanBarcode(file: File): Promise<string | null> {
  const Detector = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => { detect: (source: ImageBitmap) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
  if (!Detector) return null;
  const bitmap = await createImageBitmap(file);
  try {
    const codes = await new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] }).detect(bitmap);
    return codes.map((code) => parseGtin(code.rawValue)?.gtin ?? "").find((gtin) => gtin) ?? "";
  } finally {
    bitmap.close();
  }
}

function Values({ math }: { math: LabelMath }) {
  const rows = [
    math.perServing ? { title: "Per serving", values: math.perServing.values } : null,
    math.per100 ? { title: math.per100Basis === "per_100_ml" ? "Per 100 ml" : "Per 100 g", values: math.per100 } : null,
  ].filter((row): row is { title: string; values: NutrientValues } => row != null);
  return (
    <div className="grid min-w-0 gap-2">
      {rows.map((row) => (
        <div key={row.title} className="min-w-0">
          <p className="mb-1 text-[12px] font-semibold text-white/70">{row.title}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
            {SHOWN.map((code) => {
              const value = row.values[code];
              const n = NUTRIENT_BY_CODE[code];
              if (value == null && !n.required) return null;
              return (
                <div key={code} className="flex min-w-0 items-baseline justify-between gap-2 rounded-control bg-white/[0.04] px-2 py-1.5">
                  <dt className="truncate text-white/60">{n.name}</dt>
                  <dd className="shrink-0 tabular-nums text-white">{value != null ? `${displayValue(code, value)} ${n.unit}` : "not known"}</dd>
                </div>
              );
            })}
          </dl>
        </div>
      ))}
    </div>
  );
}

function ProductForm({ product, onSaved, onCancel, onExisting }: { product: ProductRecord | null; onSaved: (product: ProductRecord) => void; onCancel: () => void; onExisting: (product: ProductRecord) => void }) {
  const relabel = product != null;
  const [brand, setBrand] = useState(product?.brand ?? "");
  const [name, setName] = useState(product?.productName ?? "");
  const [variant, setVariant] = useState(product?.variant ?? "");
  const [market, setMarket] = useState(product?.marketCountry ?? "IN");
  const [gtin, setGtin] = useState(product?.barcodes[0]?.gtin ?? "");
  const [serving, setServing] = useState(product?.label.serving.quantity ?? "");
  const [servingUnit, setServingUnit] = useState<ServingUnit>(product?.label.serving.unit ?? "g");
  const [servingGrams, setServingGrams] = useState(product?.label.serving.grams ?? "");
  const [basis, setBasis] = useState<LabelBasis>(product?.label.basis ?? "per_serving");
  const [nutrients, setNutrients] = useState<Record<string, string>>(() => Object.fromEntries(SHOWN.map((code) => [code, product?.label.declared[code] ?? ""])));
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState<"save" | "photo" | "scan" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [askedConsent, setAskedConsent] = useState(false);
  const needsConsent = useAiConsentNeeded();

  function edit(apply: () => void) {
    apply();
    setConfirmed(false);
  }

  const declared = useMemo(() => {
    const values: NutrientValues = {};
    for (const code of NUTRIENT_CODES) {
      const text = (nutrients[code] ?? "").trim();
      if (text) values[code] = text;
    }
    return values;
  }, [nutrients]);

  const preview = useMemo(() => {
    if (!serving.trim()) return null;
    try {
      return labelNutrition({ basis, serving: { quantity: serving.trim(), unit: servingUnit, grams: servingUnit === "piece" && servingGrams.trim() ? servingGrams.trim() : null }, declared });
    } catch (err) {
      return err instanceof Error ? err.message : "Check the numbers.";
    }
  }, [basis, serving, servingUnit, servingGrams, declared]);
  const math = typeof preview === "object" && preview ? preview : null;

  async function lookup(value: string) {
    const parsed = parseGtin(value);
    if (!parsed || relabel) return;
    try {
      onExisting((await getProductByBarcode(parsed.gtin)).product);
    } catch (err) {
      const status = err instanceof Error && "status" in err ? (err as { status: number }).status : 0;
      if (status !== 404) setError(err instanceof Error ? err.message : "Couldn't look up that barcode.");
    }
  }

  async function onScan(file: File | undefined) {
    if (!file) return;
    setBusy("scan");
    setError(null);
    try {
      const found = await scanBarcode(file);
      if (found == null) setError("This browser can't read a barcode from a photo. Type the digits under the bars.");
      else if (!found) setError("No valid GTIN in that photo. Type the digits.");
      else {
        setGtin(found);
        setConfirmed(false);
        await lookup(found);
      }
    } catch {
      setError("Couldn't read that photo. Type the digits.");
    } finally {
      setBusy(null);
    }
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    if (needsConsent) {
      setAskedConsent(true);
      return;
    }
    setBusy("photo");
    setError(null);
    try {
      const { proposal } = await readLabel(await fileToDataUrl(file));
      if (!relabel) {
        setBrand(proposal.brand);
        setName(proposal.productName);
        setVariant(proposal.variant ?? "");
        if (proposal.gtin) setGtin(proposal.gtin);
      }
      if (proposal.servingQuantity) setServing(proposal.servingQuantity);
      if (proposal.servingUnit) setServingUnit(proposal.servingUnit);
      setServingGrams(proposal.servingGrams ?? "");
      if (proposal.basis) setBasis(proposal.basis);
      setNutrients(Object.fromEntries(SHOWN.map((code) => [code, proposal.declared[code] ?? ""])));
      setUnreadable(proposal.unreadable);
      setConfirmed(false);
    } catch (err) {
      if (err instanceof Error && (err as { code?: string }).code === "ai_consent_required") {
        markAiConsentNeeded();
        setAskedConsent(true);
      } else setError(err instanceof Error ? err.message : "The label couldn't be read.");
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (!math || !confirmed) return;
    const input: ProductInput = {
      confirmed: true,
      brand: brand.trim(),
      productName: name.trim(),
      variant: variant.trim() || null,
      marketCountry: market.trim() || "IN",
      gtin: gtin.trim() || null,
      servingQuantity: serving.trim(),
      servingUnit,
      servingGrams: servingUnit === "piece" && servingGrams.trim() ? servingGrams.trim() : null,
      basis,
      declared,
    };
    setBusy("save");
    setError(null);
    try {
      const saved = relabel ? await addLabelVersion(product.id, input) : await createProduct(input);
      onSaved(saved.product);
    } catch (err) {
      if (!relabel && err instanceof Error && (err as { code?: string }).code === "barcode_exists") {
        const parsed = parseGtin(gtin);
        if (parsed) {
          try {
            onExisting((await getProductByBarcode(parsed.gtin)).product);
            return;
          } catch {
            /* fall through to the message */
          }
        }
      }
      setError(err instanceof Error ? err.message : "Could not save.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold">{relabel ? `New label for ${product.brand} ${product.productName}` : "New product"}</h2>
        <button type="button" onClick={onCancel} className="text-[12px] font-semibold text-[#CDCBCA]">
          Cancel
        </button>
      </div>
      {relabel ? (
        <p className="break-words text-[12px] text-white/60">
          {product.brand} {product.productName}
          {product.variant ? `, ${product.variant}` : ""} · {product.marketCountry}. The previous label stays as it was.
        </p>
      ) : (
        <div className="grid min-w-0 gap-2">
          <input className="field text-[16px]" value={brand} onChange={(e) => edit(() => setBrand(e.target.value))} placeholder="Brand" aria-label="Brand" maxLength={120} />
          <input className="field text-[16px]" value={name} onChange={(e) => edit(() => setName(e.target.value))} placeholder="Product name" aria-label="Product name" maxLength={160} />
          <div className="grid grid-cols-2 gap-2">
            <input className="field min-w-0 text-[16px]" value={variant} onChange={(e) => edit(() => setVariant(e.target.value))} placeholder="Variant (optional)" aria-label="Variant" maxLength={80} />
            <input className="field min-w-0 text-[16px] uppercase" value={market} onChange={(e) => edit(() => setMarket(e.target.value))} placeholder="IN" aria-label="Market country" maxLength={2} />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <input className="field min-w-0 flex-1 text-[16px] tabular-nums" value={gtin} onChange={(e) => edit(() => setGtin(e.target.value))} onBlur={() => void lookup(gtin)} placeholder="Barcode (optional)" aria-label="Barcode" inputMode="numeric" maxLength={32} />
            <label className="btn-ghost h-11 shrink-0 px-3" aria-label="Scan a barcode photo">
              <Barcode className="size-4" aria-hidden />
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void onScan(e.target.files?.[0])} />
            </label>
          </div>
        </div>
      )}

      <label className="btn-ghost h-10 w-fit px-3 text-[13px]">
        <Camera className="size-4" aria-hidden /> {busy === "photo" ? "Reading…" : "Read the label photo"}
        <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={(e) => void onPhoto(e.target.files?.[0])} />
      </label>
      <p className="text-[11px] leading-snug text-white/45">A photo only fills these boxes. Check every number against the pack. Nothing is saved until you confirm.</p>
      {unreadable.length > 0 && <p className="text-[12px] leading-snug text-amber-200/90">Not read from the photo: {unreadable.join(", ")}. Type those from the pack. Leave fibre blank if the pack does not state it.</p>}

      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Numbers are
          <select className="field text-[16px]" value={basis} onChange={(e) => edit(() => setBasis(e.target.value as LabelBasis))} aria-label="Label basis">
            <option value="per_serving">per serving</option>
            <option value="per_100_g">per 100 g</option>
            <option value="per_100_ml">per 100 ml</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Serving size
          <span className="flex min-w-0 gap-2">
            <input className="field min-w-0 flex-1 text-[16px] tabular-nums" inputMode="decimal" value={serving} onChange={(e) => edit(() => setServing(e.target.value))} aria-label="Serving size" />
            <select className="field w-20 shrink-0 text-[16px]" value={servingUnit} onChange={(e) => edit(() => setServingUnit(e.target.value as ServingUnit))} aria-label="Serving unit">
              <option value="g">g</option>
              <option value="ml">ml</option>
              <option value="piece">piece</option>
            </select>
          </span>
        </label>
      </div>
      {servingUnit === "piece" && (
        <label className="grid min-w-0 gap-1 text-[12px] text-white/60">
          Grams of one piece, only if the label prints it
          <input className="field text-[16px] tabular-nums" inputMode="decimal" value={servingGrams} onChange={(e) => edit(() => setServingGrams(e.target.value))} placeholder="not printed" aria-label="Piece weight in grams" />
        </label>
      )}

      <div className="grid grid-cols-2 gap-2">
        {SHOWN.map((code) => (
          <label key={code} className="grid min-w-0 gap-1 text-[12px] text-white/60">
            {NUTRIENT_BY_CODE[code].name} ({NUTRIENT_BY_CODE[code].unit})
            <input className="field text-[16px] tabular-nums" inputMode="decimal" value={nutrients[code] ?? ""} onChange={(e) => edit(() => setNutrients({ ...nutrients, [code]: e.target.value }))} placeholder={code === "fibre_g" ? "blank if not printed" : ""} aria-label={NUTRIENT_BY_CODE[code].name} />
          </label>
        ))}
      </div>

      {math && (
        <div className="grid min-w-0 gap-2 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3">
          <Values math={math} />
          {math.warnings.map((w) => (
            <p key={w.code} className="text-[11px] leading-snug text-amber-200/90">
              {w.message}
            </p>
          ))}
        </div>
      )}
      {typeof preview === "string" && (
        <p className="text-sm text-red-200" role="alert">
          {preview}
        </p>
      )}
      {askedConsent && needsConsent && <AiConsentCard />}
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}

      <label className="flex min-w-0 items-start gap-2 text-[13px] leading-snug text-white/80">
        <input type="checkbox" className="mt-1" checked={confirmed} disabled={!math} onChange={(e) => setConfirmed(e.target.checked)} />
        I checked every number against the pack.
      </label>
      <button type="button" onClick={() => void save()} disabled={!math || !confirmed || busy != null || !brand.trim() || !name.trim()} className="btn-primary h-11 px-4">
        {busy === "save" ? "Saving…" : relabel ? "Save new label" : "Save product"}
      </button>
    </div>
  );
}

function ProductDetail({ product, date, onLogged, onRelabel, onRemoved }: { product: ProductRecord; date: LocalDate; onLogged: (summary: string) => void; onRelabel: () => void; onRemoved: () => void }) {
  const today = useToday();
  const { profile } = useAppState();
  const math: LabelMath = { per100: product.label.per100, per100Basis: product.label.per100Basis, perServing: product.label.perServing, warnings: product.label.warnings };
  const canServing = math.perServing != null;
  const weight: "g" | "ml" | null = math.per100Basis === "per_100_g" ? "g" : math.per100Basis === "per_100_ml" ? "ml" : null;
  const [by, setBy] = useState<"serving" | "g" | "ml">(canServing ? "serving" : weight ?? "serving");
  const [quantity, setQuantity] = useState(canServing ? "1" : "100");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amounts = useMemo(() => {
    try {
      return productPortion(math, quantity.trim() || "0", by);
    } catch {
      return null;
    }
    // math is derived from this product's label, which is fixed for the mounted detail.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [by, quantity, product.label.id]);

  function addToMeal() {
    if (!amounts) return;
    const qty = Decimal.parse(quantity.trim());
    if (!qty) return;
    const n = (code: NutrientCode) => (amounts.values[code] != null ? Decimal.from(amounts.values[code]!).toNumber() : 0);
    const grams = by === "g" ? qty.toString() : by === "serving" && math.per100Basis === "per_100_g" && product.label.serving.unit === "g" ? Decimal.from(product.label.serving.quantity).mul(qty).toString() : product.label.serving.grams && by === "serving" ? Decimal.from(product.label.serving.grams).mul(qty).toString() : null;
    const item: MealItem = {
      id: newId(),
      foodId: product.id,
      foodName: `${product.brand} ${product.productName}${product.variant ? `, ${product.variant}` : ""}`,
      servingId: by === "serving" ? product.label.id : null,
      servingLabel: by === "serving" ? "serving" : by,
      quantity: qty.toNumber(),
      grams: grams ? Decimal.from(grams).toNumber() : 0,
      meal: "other",
      timestamp: zonedInstant(date, date === today ? minutesNow(profile.timezone) : 12 * 60, profile.timezone),
      timezone: profile.timezone,
      date,
      nutrition: { calories: n("energy_kcal"), proteinG: n("protein_g"), carbsG: n("carbohydrate_g"), fatG: n("fat_g"), fiberG: n("fibre_g") },
      source: { type: "product", id: product.id, version: product.label.id, ...(amounts.incomplete.length ? { incomplete: amounts.incomplete } : {}) },
    };
    actions.addMealItem(item);
    onLogged(`${qty.toString()} ${by === "serving" ? "serving" : by} ${product.productName}: ${displayValue("energy_kcal", amounts.values.energy_kcal) ?? "–"} kcal · ${displayValue("protein_g", amounts.values.protein_g) ?? "–"} g protein`);
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await discontinueProduct(product.id);
      onRemoved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove.");
    } finally {
      setBusy(false);
    }
  }

  const title = `${product.brand} ${product.productName}${product.variant ? `, ${product.variant}` : ""}`;
  return (
    <div className="grid min-w-0 max-w-full gap-3 rounded-card border border-[#CDCBCA]/15 bg-white/[0.03] p-3">
      <div className="min-w-0">
        <p className="break-words text-[15px] font-semibold">{title}</p>
        <p className="mt-0.5 text-[12px] text-white/60">
          {product.marketCountry}
          {product.barcodes[0] ? ` · ${product.barcodes[0].gtin}` : ""} · label v{product.label.version} · {product.label.basis.replace(/_/g, " ")}
        </p>
      </div>
      <Values math={math} />
      {amounts?.incomplete.includes("fibre_g") && <p className="text-[11px] text-amber-200/90">Fibre is not on this label, so it stays unknown. It is not counted as zero.</p>}
      {math.warnings.map((w) => (
        <p key={w.code} className="text-[11px] leading-snug text-amber-200/90">
          {w.message}
        </p>
      ))}
      <div className="flex min-w-0 flex-wrap gap-1.5">
        {canServing && (
          <button type="button" onClick={() => setBy("serving")} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", by === "serving" ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
            1 serving · {fmt(product.label.serving.quantity)} {product.label.serving.unit}
          </button>
        )}
        {weight && (
          <button type="button" onClick={() => setBy(weight)} className={cn("rounded-full border px-3 py-1.5 text-[12px] font-semibold", by === weight ? "border-[#D41514]/60 bg-[#D41514]/15 text-white" : "border-[#CDCBCA]/25 text-white/75")}>
            by {weight}
          </button>
        )}
      </div>
      <label className="flex min-w-0 items-center gap-2 text-[12px] text-white/60">
        <span className="shrink-0">{by === "serving" ? "Servings" : by === "ml" ? "Millilitres" : "Grams"}</span>
        <input className="field min-w-0 flex-1 text-[16px] tabular-nums" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label="Amount eaten" />
      </label>
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={addToMeal} disabled={!amounts} className="btn-primary h-11 flex-1 px-4">
          <Plus className="size-4" aria-hidden /> Add to meal
        </button>
        <button type="button" onClick={onRelabel} className="btn-ghost h-11 px-3 text-[12px]">
          New label
        </button>
        <button type="button" onClick={() => void remove()} disabled={busy} aria-label="Remove product" className="btn-ghost h-11 px-3 text-white/60">
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** Your packaged products: barcode or typed entry, a label photo that only proposes numbers, then a confirmed save. */
export function MyProducts({ date }: { date: LocalDate }) {
  const [products, setProducts] = useState<ProductRecord[] | null>(null);
  const [results, setResults] = useState<ProductRecord[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ProductRecord | null>(null);
  const [mode, setMode] = useState<"list" | "new" | "label">("list");
  const [logged, setLogged] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listMyProducts()
      .then((r) => alive && setProducts(r.products))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : "Could not load products."));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchProducts(q, controller.signal)
        .then((r) => setResults(r.products))
        .catch((err: unknown) => {
          if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Search failed.");
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function saved(product: ProductRecord) {
    setProducts((list) => [product, ...(list ?? []).filter((item) => item.id !== product.id)]);
    setSelected(product);
    setMode("list");
    setNote(null);
  }

  if (mode === "new" || (mode === "label" && selected)) {
    return (
      <ProductForm
        key={mode === "label" ? selected?.id : "new"}
        product={mode === "label" ? selected : null}
        onSaved={saved}
        onCancel={() => setMode("list")}
        onExisting={(product) => {
          saved(product);
          setNote("You already saved this barcode. Add a new label only if the numbers on the pack changed.");
        }}
      />
    );
  }

  const q = query.trim();
  const visible = q.length >= 2 ? results : products;
  return (
    <div className="grid min-w-0 max-w-full gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-[15px] font-semibold">
          <Barcode className="size-4 text-[#CDCBCA]" aria-hidden /> Your products
        </h2>
        <button type="button" onClick={() => setMode("new")} className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#CDCBCA]">
          <Plus className="size-3.5" aria-hidden /> Add product
        </button>
      </div>
      <input className="field text-[16px]" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your products" aria-label="Search your products" maxLength={80} />
      {note && <p className="text-[12px] leading-snug text-amber-200/90">{note}</p>}
      {visible == null && !error && <p className="text-[12px] text-white/55">Loading…</p>}
      {visible && visible.length === 0 && <p className="text-sm text-white/55">{q.length >= 2 ? "Nothing of yours matches." : "Add a pack by its barcode or by typing the label. A photo fills the boxes; you confirm every number before it is saved."}</p>}
      {visible && visible.length > 0 && (
        <div className="grid min-w-0 gap-2">
          {visible.map((product) => (
            <button key={product.id} type="button" onClick={() => setSelected(selected?.id === product.id ? null : product)} className={cn("flex w-full min-w-0 max-w-full items-center gap-3 rounded-card border px-3 py-2.5 text-left", selected?.id === product.id ? "border-[#D41514]/50 bg-[#D41514]/10" : "border-[#CDCBCA]/15 bg-white/[0.03]")}>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">
                  {product.brand} {product.productName}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-white/55">
                  {product.variant ? `${product.variant} · ` : ""}
                  {product.marketCountry}
                  {product.barcodes[0] ? ` · ${product.barcodes[0].gtin}` : ""}
                </span>
              </span>
              <span className="shrink-0 text-right text-[12px] tabular-nums text-white/70">
                {displayValue("energy_kcal", (product.label.perServing?.values ?? product.label.per100)?.energy_kcal) ?? "–"} kcal
                <span className="block text-[10px] text-white/45">{product.label.perServing ? "per serving" : "per 100"}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className="text-sm text-red-200" role="alert">
          {error}
        </p>
      )}
      {logged && <p className="text-sm leading-snug text-[#CDCBCA]">Added {logged}.</p>}
      {selected && visible?.some((product) => product.id === selected.id) && (
        <ProductDetail
          key={selected.label.id}
          product={selected}
          date={date}
          onLogged={setLogged}
          onRelabel={() => setMode("label")}
          onRemoved={() => {
            setProducts((list) => (list ?? []).filter((item) => item.id !== selected.id));
            setResults((list) => list?.filter((item) => item.id !== selected.id) ?? list);
            setSelected(null);
          }}
        />
      )}
    </div>
  );
}
