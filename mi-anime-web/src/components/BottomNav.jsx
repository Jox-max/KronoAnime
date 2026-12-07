import { memo } from 'react';
import { Bookmark, Home, Sliders, User } from 'lucide-react';

const NAV_TABS = [
  { id: 'inicio', label: 'Inicio', icon: Home },
  { id: 'milista', label: 'Mi Lista', icon: Bookmark },
  { id: 'ajustes', label: 'Ajustes', icon: Sliders },
  { id: 'mas', label: 'Perfil', icon: User },
];

function BottomNav({ activeTab, onChangeTab }) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur-md border-t border-white/10 px-2 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <div className="max-w-lg mx-auto flex items-center justify-around gap-1">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active =
            activeTab === tab.id || (tab.id === 'mas' && activeTab === 'admin');
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className="flex-1 flex flex-col items-center justify-center gap-1 py-0.5"
            >
              <Icon
                className={`w-5 h-5 transition-colors ${
                  active ? 'text-[#E50914]' : 'text-zinc-400'
                }`}
                strokeWidth={active ? 2.4 : 1.8}
              />
              <span
                className={`text-[10px] leading-none transition-colors ${
                  active ? 'font-bold text-[#E50914]' : 'font-medium text-zinc-400'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default memo(BottomNav);
