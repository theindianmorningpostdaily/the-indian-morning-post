import type { Metadata } from "next";
import { SITE_NAME, SITE_URL } from "@/lib/supabase";
import AdBookingForm from "@/components/AdBookingForm";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Advertise With Us",
  description: `Put your business in front of ${SITE_NAME} readers. Upload a banner, choose a place, and pay by UPI.`,
  alternates: { canonical: `${SITE_URL}/advertise/` },
};

export default function AdvertisePage() {
  return (
    <div className="mx-auto max-w-2xl py-6">
      <h1 className="font-serif text-3xl font-black sm:text-4xl">Advertise with us</h1>
      <p className="mt-3 text-lg text-neutral-600 dark:text-neutral-400">
        Show your business to our readers. Choose a place, add your banner and
        pay by UPI. Your ad goes live once we confirm the payment.
      </p>
      <p lang="hi" className="mt-1 text-neutral-600 dark:text-neutral-400">
        जगह चुनें, बैनर डालें और UPI से पेमेंट करें। पेमेंट की पुष्टि होते ही आपका विज्ञापन लाइव हो जाएगा।
      </p>
      <AdBookingForm />
    </div>
  );
}
