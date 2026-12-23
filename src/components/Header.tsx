import { Camera, ClipboardList, FileText, BookOpen } from 'lucide-react';
import type { NavTab } from '../types.ts';

interface HeaderProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isLiveActive: boolean;
  onPrimaryAction: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof FileText }> = [
  { id: 'setup', label: 'Setup', icon: FileText },
  { id: 'live', label: 'Live Desk', icon: Camera },
  { id: 'marks', label: 'Marks Sheet', icon: ClipboardList },
  { id: 'blueprint', label: 'Blueprint', icon: BookOpen },
];

export function Header({
  activeTab,
  onSelectTab,
  isLiveActive,
  onPrimaryAction,
}: HeaderProps) {
  return (
    <>
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-[#F6F6F2]/95 backdrop-blur-md border-b border-[#E2E3DC] no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('setup')}
            className="font-display text-lg font-semibold tracking-tight text-[#181A1F] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E1E] rounded-sm"
          >
            RedPen Live
          </button>

          {/* Zone 2: 4 clean single-line text links (desktop) */}
          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C81E1E] rounded-t-sm ${
                    active
                      ? 'text-[#181A1F] border-[#C81E1E]'
                      : 'text-[#565C68] border-transparent hover:text-[#181A1F]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className={`min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#C81E1E] ${
                isLiveActive
                  ? 'bg-[#181A1F] text-white hover:bg-[#2E323B]'
                  : 'bg-[#C81E1E] text-white hover:bg-[#9B1C1C]'
              }`}
            >
              {isLiveActive ? 'End Session' : 'Start Grading'}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile bottom thumb-zone tab bar (56px height; top+bottom = 112px <= 15% of standard tall phones) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-[#FFFFFF]/95 backdrop-blur-md border-t border-[#E2E3DC] grid grid-cols-4 items-center no-print"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                active ? 'text-[#C81E1E]' : 'text-[#565C68]'
              }`}
            >
              <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.75} />
              <span className="text-[10px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
