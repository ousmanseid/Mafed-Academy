import { StudentLifeSection } from '@/components/landing/student-life-section';

export const metadata = {
  title: 'Photo Gallery | MAFED Academy',
  description: 'Explore student life, campus moments, competitions, and academic milestones at MAFED Academy.',
};

export default function GalleryPage() {
  return (
    <div className="min-h-screen bg-[#F9FBFA]">
      <StudentLifeSection />
    </div>
  );
}
