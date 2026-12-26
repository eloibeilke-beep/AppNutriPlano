import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  UsersRound,
  NotebookText,
  Apple,
  ShoppingBasket,
  MessageSquareText,
  LogOut,
  Menu,
  X,
  Sparkles,
  UserCog,
} from 'lucide-react';
import { Logo } from './Logo';
import { Avatar } from './Avatar';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/admin', label: 'Visão geral', icon: LayoutDashboard, end: true },
  { to: '/admin/clientes', label: 'Pacientes', adminLabel: 'Nutricionistas', icon: UsersRound },
  { to: '/admin/cardapios', label: 'Cardápios', icon: NotebookText },
  { to: '/admin/alimentos', label: 'Alimentos', icon: Apple },
  { to: '/admin/compras', label: 'Compras', icon: ShoppingBasket },
  { to: '/admin/mensagens', label: 'Orientações', icon: MessageSquareText },
  { to: '/admin/equipe', label: 'Equipe', icon: UserCog, adminOnly: true },
];

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isSuperadmin = user?.role === 'admin';
  const navItems = NAV_ITEMS.filter((item) => !item.adminOnly || isSuperadmin);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-brand-950 text-white">
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-brand-600/40 blur-[70px]" />
      <div className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-accent-500/20 blur-[80px]" />
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-40" />

      <div className="relative flex items-center justify-between px-6 pb-6 pt-7">
        <Logo variant="light" />
        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            className="rounded-full p-2 text-white/70 transition hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="relative mx-6 mb-5 flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.07] px-3.5 py-2.5">
        <Sparkles className="h-4 w-4 text-accent-300" />
        <div className="leading-tight">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/85">
            {isSuperadmin ? 'Painel do superadmin' : 'Painel da nutricionista'}
          </p>
          <p className="mt-0.5 text-[11px] text-white/50">
            {isSuperadmin ? 'Equipe, pacientes e cardápios' : 'Cardápios, compras e pacientes'}
          </p>
        </div>
      </div>

      <nav className="relative flex-1 space-y-1 overflow-y-auto px-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition-all duration-200 ${
                  isActive
                    ? 'bg-white text-brand-900 shadow-[0_12px_30px_-14px_rgba(0,0,0,0.55)]'
                    : 'text-white/65 hover:bg-white/[0.08] hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-[19px] w-[19px] shrink-0 ${isActive ? 'text-brand-700' : 'text-white/55 group-hover:text-white'}`} />
                  <span className="flex-1">{isSuperadmin && item.adminLabel ? item.adminLabel : item.label}</span>
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-accent-500" />}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      <div className="relative m-4 rounded-3xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur">
        <div className="flex items-center gap-3">
          <Avatar name={user?.name || 'Nutricionista'} color={user?.avatarColor || 'emerald'} size="sm" solid />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
            <p className="mt-0.5 text-[11px] text-white/50">{isSuperadmin ? 'Superadmin' : 'Nutricionista'}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
            aria-label="Sair da conta"
            title="Sair"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-paper">
      {/* Sidebar desktop */}
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-[264px] lg:block">
        <SidebarContent />
      </aside>

      {/* Drawer mobile */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="fade-enter absolute inset-0 cursor-default bg-brand-950/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-label="Fechar menu"
            tabIndex={-1}
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[86vw] shadow-lift">
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        {/* Barra superior mobile */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-line/70 bg-cream/85 px-4 py-3 backdrop-blur-xl lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-2xl border border-line bg-white text-ink shadow-sm"
            aria-label="Abrir menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Logo compact />
          <Avatar name={user?.name || 'Nutricionista'} color={user?.avatarColor || 'emerald'} size="sm" />
        </header>

        <main className="print-full px-4 pb-16 pt-5 sm:px-6 sm:pt-7 lg:px-10 lg:pb-14 lg:pt-9">
          <div className="print-full mx-auto w-full max-w-[1260px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
