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
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-black/85 backdrop-blur-xl border-t border-white/10 px-2 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-8px_30px_rgba(0,0,0,0.6)]">
      <div className="max-w-lg mx-auto flex items-center justify-around gap-1">
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active =
            activeTab === tab.id || (tab.id === 'mas' && activeTab === 'admin');
          return (
            <button
              key={tab.id}
              type="button"
              aria-label={tab.label}
              aria-current={active ? 'page' : undefined}
              onClick={() => onChangeTab(tab.id)}
              className="relative flex-1 flex flex-col items-center justify-center gap-1 py-1 rounded-xl transition-transform active:scale-95"
            >
              {active && (
                <span className="absolute -top-2 w-8 h-0.5 rounded-full bg-[#E50914] shadow-[0_0_8px_#E50914]" />
              )}
              <Icon
                className={`w-5 h-5 transition-all duration-200 ${
                  active ? 'text-[#E50914] scale-110' : 'text-zinc-400'
                }`}
                strokeWidth={active ? 2.4 : 1.8}
              />
              <span
                className={`text-[10px] leading-none transition-colors ${
                  active ? 'font-bold text-white' : 'font-medium text-zinc-400'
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
