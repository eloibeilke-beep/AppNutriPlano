import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Home,
  CalendarDays,
  ShoppingBasket,
  MessageCircle,
  UserRound,
  LogOut,
} from 'lucide-react';
import { Logo } from './Logo';
import { Avatar } from './Avatar';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/app', label: 'Início', icon: Home, end: true },
  { to: '/app/cardapio', label: 'Cardápio', icon: CalendarDays },
  { to: '/app/compras', label: 'Compras', icon: ShoppingBasket },
  { to: '/app/conversa', label: 'Conversa', icon: MessageCircle },
  { to: '/app/perfil', label: 'Perfil', icon: UserRound },
];

export function ClientLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-dvh bg-paper">
      <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-cream/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[68px] w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <NavLink to="/app" className="shrink-0" aria-label="Ir para o início">
            <Logo className="scale-[0.94] origin-left sm:scale-100" />
          </NavLink>

          <nav className="hidden items-center gap-1 rounded-full border border-black/[0.04] bg-white p-1.5 shadow-sm md:flex">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
                      isActive ? 'bg-brand-700 text-white shadow-sm' : 'text-muted hover:bg-brand-50 hover:text-brand-800'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <div className="hidden items-center gap-2.5 sm:flex">
              <Avatar name={user?.name || 'Paciente'} color={user?.avatarColor || 'rose'} size="sm" />
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-10 w-10 items-center justify-center rounded-full text-muted transition hover:bg-white hover:text-ink"
              aria-label="Sair da conta"
              title="Sair"
            >
              <LogOut className="h-[18px] w-[18px]" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 sm:pt-7 md:pb-16 lg:px-8">
        <Outlet />
      </main>

      {/* Navegação inferior (mobile) */}
      <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-white/95 px-2 pt-1.5 shadow-[0_-12px_30px_-18px_rgba(18,37,31,0.25)] backdrop-blur-xl md:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex flex-col items-center gap-1 rounded-2xl py-1.5 text-[10.5px] font-semibold transition ${
                    isActive ? 'text-brand-800' : 'text-muted'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-8 w-14 items-center justify-center rounded-full transition ${
                        isActive ? 'bg-brand-100 text-brand-800' : 'text-muted'
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.4 : 2} />
                    </span>
                    {item.label}
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
