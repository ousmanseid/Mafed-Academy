import { StudentLifeSection } from '@/components/landing/student-life-section';

export const metadata = {
  title: 'Photo Gallery | MAFED Academy',
  description:
    'Explore student life, campus moments, competitions, and academic milestones at MAFED Academy in Bole Bulbula, Addis Ababa, Ethiopia.',
};

export default function GalleryPage() {
  return (
    <div className="min-h-screen bg-[#FAF9F6]">
      <div className="bg-[#0B1843] border-b-4 border-[#540518] py-12 px-4 sm:px-6 lg:px-8 text-white">
        <div className="max-w-7xl mx-auto space-y-2">
          <span className="block text-[11px] font-bold uppercase tracking-[0.22em] text-[#DFB478]">
            BOLE BULBULA • ADDIS ABABA, ETHIOPIA
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-white tracking-tight">
            Campus Life &amp; Showcase Gallery
          </h1>
          <p className="text-sm text-slate-200 max-w-2xl">
            Moments of student leadership, science competitions, convocations, and daily learning at MAFED Academy.
          </p>
        </div>
      </div>
      <StudentLifeSection />
    </div>
  );
}
