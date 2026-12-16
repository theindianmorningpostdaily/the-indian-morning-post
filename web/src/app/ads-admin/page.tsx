import type { Metadata } from "next";
import AdsAdmin from "@/components/AdsAdmin";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Manage ads",
  robots: { index: false, follow: false },
};

export default function AdsAdminPage() {
  return <AdsAdmin />;
}
