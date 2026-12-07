'use client';

import React, { useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { KelemeDrawer } from '../layout/keleme-drawer';

export const KelemeFloatingBot: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {/* Floating Action Button at Bottom-Right */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-3">
        <div className="hidden sm:flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#D4DCF0] px-3.5 py-1.5 rounded-lg shadow-lg text-xs font-semibold text-[#0B1843] select-none pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-[#540518]" />
          <span>Ask Keleme Assistant</span>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="w-14 h-14 rounded-full bg-[#0B1843] text-white hover:bg-[#540518] border-2 border-[#DFB478] shadow-2xl flex items-center justify-center transition-colors group relative cursor-pointer"
          aria-label="Open Keleme AI Assistant"
        >
          <MessageSquare className="w-6 h-6 text-[#DFB478] transition-transform duration-300 group-hover:scale-110" />
          <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-[#540518] border-2 border-[#DFB478] rounded-full" />
        </button>
      </div>

      <KelemeDrawer
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        userRole="Public Visitor"
        userName="Guest"
      />
    </>
  );
};
