// Ad places on the site. Keep the slugs in step with worker/ads.js and db/ads.sql.
export type SlotId = "top" | "home" | "article" | "bottom";

export interface Slot {
  id: SlotId;
  name: string;
  nameHi: string;
  where: string;
  width: number;
  height: number;
}

export const SLOTS: Slot[] = [
  { id: "top", name: "Top of every page", nameHi: "हर पेज पर सबसे ऊपर", where: "Below the menu, on every news page", width: 1200, height: 300 },
  { id: "home", name: "Middle of homepage", nameHi: "होमपेज के बीच में", where: "Between the top stories and the latest news", width: 1200, height: 300 },
  { id: "article", name: "Inside news articles", nameHi: "खबर के अंदर", where: "Right after the story, in every article", width: 1200, height: 600 },
  { id: "bottom", name: "Bottom of every page", nameHi: "हर पेज पर सबसे नीचे", where: "Above the footer, on every news page", width: 1200, height: 300 },
];

export const DAY_OPTIONS = [1, 3, 7, 15, 30];

export const slotById = (id: string) => SLOTS.find((s) => s.id === id) ?? SLOTS[0];

export const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export interface LiveAd {
  id: string;
  slot: SlotId;
  business: string;
  link: string | null;
  image: string;
}

export interface AdsConfig {
  open: boolean;
  prices?: Partial<Record<SlotId, number>>;
  upiId?: string;
  upiName?: string;
  whatsapp?: string;
}

/** Calls the ads API and turns any failure into a readable Error. */
export async function adsApi<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/ads/${path}`, init);
  } catch {
    throw new Error("No internet connection. Please try again.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    throw new Error(data?.error ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

/**
 * Fits any picture into the ad shape without cutting anything off: the whole
 * picture sits in the middle over a soft, blurred copy of itself.
 */
export async function fitBanner(file: File, slot: Slot): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = slot.width;
    canvas.height = slot.height;
    const ctx = canvas.getContext("2d");
    // Shrinking to a few pixels and back blurs in every browser; Safari has
    // long lacked canvas filters.
    const tiny = document.createElement("canvas");
    tiny.width = 16;
    tiny.height = Math.round((16 * slot.height) / slot.width);
    const tinyCtx = tiny.getContext("2d");
    if (!ctx || !tinyCtx || !img.naturalWidth) throw new Error();

    const draw = (
      to: CanvasRenderingContext2D, w: number, h: number,
      pick: (a: number, b: number) => number
    ) => {
      const scale = pick(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * scale;
      const ih = img.naturalHeight * scale;
      to.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
    };
    tinyCtx.fillStyle = "#ffffff";
    tinyCtx.fillRect(0, 0, tiny.width, tiny.height);
    draw(tinyCtx, tiny.width, tiny.height, Math.max);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tiny, 0, 0, slot.width, slot.height);
    draw(ctx, slot.width, slot.height, Math.min);

    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, "image/jpeg", 0.85)
    );
    if (!blob) throw new Error();
    return blob;
  } catch {
    throw new Error("This picture could not be opened. Please use a JPG or PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
