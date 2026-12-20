import { CampusLocationContent } from '@/components/landing/campus-location-section';
import { SCHOOL_EMAIL, SCHOOL_EMAIL_MAILTO } from '@/lib/school-contact';

export const metadata = {
  title: 'Contact Us | MAFED Academy',
  description:
    'Contact MAFED Academy at Bole Bulbula, Addis Ababa, Ethiopia via email or interactive inquiry form.',
};

export default function ContactPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6]">
      <div className="bg-[#0B1843] border-b-4 border-[#540518] py-12 px-4 sm:px-6 lg:px-8 text-white">
        <div className="max-w-7xl mx-auto space-y-2">
          <span className="block text-[11px] font-bold uppercase tracking-[0.22em] text-[#DFB478]">
            BOLE BULBULA • ADDIS ABABA, ETHIOPIA
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-white tracking-tight">
            Campus Location &amp; Inquiries
          </h1>
          <p className="text-sm text-slate-200 max-w-2xl">
            Reach our admissions and administration office directly at{' '}
            <a
              href={SCHOOL_EMAIL_MAILTO}
              className="text-[#DFB478] font-semibold underline hover:text-white"
            >
              {SCHOOL_EMAIL}
            </a>
            .
          </p>
        </div>
      </div>

      <section className="py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
          <CampusLocationContent />
        </div>
      </section>
    </div>
  );
}
