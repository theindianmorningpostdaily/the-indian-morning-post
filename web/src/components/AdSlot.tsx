"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { adsApi, slotById, type LiveAd, type SlotId } from "@/lib/ads";

// One request per page load, shared by every slot.
let request: Promise<LiveAd[]> | null = null;
const loadAds = () =>
  (request ??= adsApi<{ ads: LiveAd[] }>("live")
    .then((r) => r.ads)
    .catch(() => []));

/** Shows one live ad for this place, or nothing when there is none. */
export default function AdSlot({ slot }: { slot: SlotId }) {
  const pathname = usePathname();
  const [ad, setAd] = useState<LiveAd | null>(null);
  const hidden = /^\/(advertise|ads-admin)/.test(pathname ?? "");

  useEffect(() => {
    let active = true;
    loadAds().then((ads) => {
      const mine = ads.filter((a) => a.slot === slot);
      // Ads sharing a place take turns from page to page.
      if (active) setAd(mine[Math.floor(Math.random() * mine.length)] ?? null);
    });
    return () => {
      active = false;
    };
  }, [slot, pathname]);

  if (hidden || !ad) return null;

  const { width, height } = slotById(slot);
  const banner = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={ad.image}
      alt={`Advertisement: ${ad.business}`}
      width={width}
      height={height}
      className="h-auto w-full rounded"
    />
  );
  return (
    <aside aria-label="Advertisement" className="mx-auto my-4 max-w-3xl px-4">
      <p className="mb-1 text-center text-[11px] text-neutral-500">Advertisement</p>
      {ad.link ? (
        <a href={ad.link} target="_blank" rel="sponsored noopener noreferrer" className="block">
          {banner}
        </a>
      ) : (
        banner
      )}
    </aside>
  );
}
