import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, RefreshCw, X } from 'lucide-react';
import { NaftalLogo } from './NaftalLogo';
import { ROLE_META } from '../../data/seed';
import { useGmao } from '../../context/GmaoContext';
import { GmaoUser } from '../../types/gmao';

export interface NavTab {
  id: string;
  label: string;
}

interface AppHeaderProps {
  user: GmaoUser;
  tabs: NavTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
}

export function AppHeader({ user, tabs, activeTab, onTabChange }: AppHeaderProps) {
  const { logout, refreshData, loading } = useGmao();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const meta = ROLE_META[user.role];

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="sticky top-0 z-20 bg-light-surface-container-lowest border-b border-light-outline-variant">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6 min-w-0">
          <div className="flex items-center gap-3 shrink-0">
            <NaftalLogo className="h-9 w-auto" />
            <div className="flex flex-col">
              <span className="font-display text-title-lg font-bold text-naftal-navy leading-none whitespace-nowrap">
                NAFTAL GMAO
              </span>
              <span className="font-mono text-[11px] font-medium text-light-on-surface-variant whitespace-nowrap mt-0.5">
                {meta.unitSubtitle}
              </span>
            </div>
          </div>

          <nav aria-label="Navigation principale" className="hidden lg:flex items-center gap-1">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`px-3.5 py-2 rounded font-label text-label-md font-semibold transition-colors duration-120 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-light-primary-container text-light-on-primary-container'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void refreshData()}
            aria-label="Actualiser les données"
            title="Actualiser depuis MySQL"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="w-2 h-2 rounded-full bg-naftal-gold shrink-0" aria-hidden="true" />
              <span className="font-label text-label-sm font-semibold text-light-on-surface">
                {meta.badgeLabel} · {user.name}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-light-on-surface-variant" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-lg py-1.5 z-30">
                <div className="px-3.5 py-2.5 border-b border-light-outline-variant flex flex-col gap-0.5">
                  <p className="font-label text-label-sm font-semibold text-light-on-surface">
                    {user.name}
                  </p>
                  <p className="font-mono text-[11px] text-light-on-surface-variant">
                    {user.email} · Mat. {user.matricule}
                  </p>
                  <p className="font-body text-body-sm text-light-primary mt-0.5">
                    {user.roleLabel}
                  </p>
                </div>
                <div className="px-1.5 pt-1.5 flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void refreshData();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-body-sm text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Synchroniser avec MySQL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded text-body-sm text-light-error hover:bg-light-error-container cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Changer de compte / Déconnexion</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Déconnexion"
            title="Déconnexion"
            className="inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            aria-label="Ouvrir le menu"
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileNavOpen && (
        <div className="lg:hidden border-t border-light-outline-variant bg-light-surface-container-lowest px-4 py-3 flex flex-col gap-1.5">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onTabChange(tab.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full text-left px-3.5 py-2 rounded font-label text-label-md font-semibold transition-colors ${
                  isActive
                    ? 'bg-light-primary-container text-light-on-primary-container'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
          <div className="pt-2 mt-1 border-t border-light-outline-variant flex items-center justify-between gap-2 text-body-sm text-light-on-surface-variant">
            <span>
              {meta.badgeLabel} · {user.name}
            </span>
          </div>
        </div>
      )}
    </header>
  );
}
