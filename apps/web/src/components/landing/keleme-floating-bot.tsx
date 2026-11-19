'use client';

import React, { useState } from 'react';
import { Sparkles, MessageSquare, X } from 'lucide-react';
import { KelemeDrawer } from '../layout/keleme-drawer';

export const KelemeFloatingBot: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      {/* Floating Action Button at Bottom-Right */}
      <div className="fixed bottom-6 right-6 z-40 flex items-center gap-3">
        {/* Floating Tooltip Pill */}
        <div className="hidden sm:flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-emerald-900/10 px-3.5 py-1.5 rounded-full shadow-lg text-xs font-semibold text-[#0C3B2E] animate-bounce select-none pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Ask Keleme AI</span>
        </div>

        {/* Trigger Button */}
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="w-14 h-14 rounded-full bg-[#0C3B2E] text-white hover:bg-[#165B46] border-2 border-[#D99B26] shadow-2xl flex items-center justify-center transition-all duration-300 hover:scale-110 group relative"
          aria-label="Open Keleme AI Assistant"
        >
          <Sparkles className="w-6 h-6 text-[#D99B26] transition-transform duration-300 group-hover:rotate-12" />
          
          {/* Notification ping dot */}
          <span className="absolute top-0 right-0 w-3.5 h-3.5 bg-[#D99B26] border-2 border-[#0C3B2E] rounded-full" />
        </button>
      </div>

      {/* Keleme Drawer Modal */}
      <KelemeDrawer
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        userRole="Public Visitor"
        userName="Guest"
      />
    </>
  );
};
