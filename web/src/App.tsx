import { useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { Logo } from './components/Logo';
import { Spinner } from './components/ui';
import { AdminLayout } from './components/AdminLayout';
import { ClientLayout } from './components/ClientLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/admin/DashboardPage';
import { ClientsPage } from './pages/admin/ClientsPage';
import { ClientDetailPage } from './pages/admin/ClientDetailPage';
import { PlansPage } from './pages/admin/PlansPage';
import { PlanBuilderPage } from './pages/admin/PlanBuilderPage';
import { FoodsPage } from './pages/admin/FoodsPage';
import { ShoppingPage } from './pages/admin/ShoppingPage';
import { MessagesPage } from './pages/admin/MessagesPage';
import { TeamPage } from './pages/admin/TeamPage';
import { HomePage } from './pages/client/HomePage';
import { WeekPage } from './pages/client/WeekPage';
import { WeekPlannerPage } from './pages/client/WeekPlannerPage';
import { DayPage } from './pages/client/DayPage';
import { ClientShoppingPage } from './pages/client/ClientShoppingPage';
import { ClientChatPage } from './pages/client/ClientChatPage';
import { ProfilePage } from './pages/client/ProfilePage';

function SplashScreen() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-brand-950 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(69,184,139,0.4),transparent_45%),radial-gradient(circle_at_85%_85%,rgba(242,140,75,0.3),transparent_40%)]" />
      <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
      <div className="relative flex flex-col items-center gap-5">
        <Logo variant="light" />
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-white/60">
          <Spinner className="h-4 w-4 text-accent-300" />
          Preparando seu espaço…
        </div>
      </div>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

/** Só permite nutricionistas/admins; pacientes vão para o app. */
function RequireStaff() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <SplashScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.role === 'client') return <Navigate to="/app" replace />;
  return <Outlet />;
}

/** Só permite pacientes autenticados; equipe vai para o painel. */
function RequireClient() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <SplashScreen />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.role !== 'client') return <Navigate to="/admin" replace />;
  return <Outlet />;
}

/** Gestão de contas da equipe: exclusiva do superadmin (papel "admin"). */
function RequireAdmin() {
  const { user, loading } = useAuth();
  if (loading) return <SplashScreen />;
  if (user?.role !== 'admin') return <Navigate to="/admin" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <SplashScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'client' ? '/app' : '/admin'} replace />;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <SplashScreen />;
  if (user) return <Navigate to={user.role === 'client' ? '/app' : '/admin'} replace />;
  return <LoginPage />;
}

function NotFoundPage() {
  const { user } = useAuth();
  const home = !user ? '/login' : user.role === 'client' ? '/app' : '/admin';
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-brand-50 text-brand-700">
        <Compass className="h-7 w-7" />
      </span>
      <p className="mt-5 font-display text-[52px] font-semibold leading-none tracking-[-0.04em] text-ink">404</p>
      <h1 className="mt-2 text-lg font-bold text-ink">Esta página saiu do cardápio</h1>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
        O endereço que você abriu não existe ou foi movido. Volte para o início e continue de onde parou.
      </p>
      <Link to={home} className="btn btn-primary mt-5">
        Voltar ao início
      </Link>
    </div>
  );
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/login" element={<LoginRoute />} />
        <Route path="/" element={<HomeRedirect />} />

        {/* Painel da nutricionista */}
        <Route element={<RequireStaff />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="clientes" element={<ClientsPage />} />
            <Route path="clientes/:id" element={<ClientDetailPage />} />
            <Route path="cardapios" element={<PlansPage />} />
            <Route path="cardapios/:id" element={<PlanBuilderPage />} />
            <Route path="alimentos" element={<FoodsPage />} />
            <Route path="compras" element={<ShoppingPage />} />
            <Route path="mensagens" element={<MessagesPage />} />
            <Route element={<RequireAdmin />}>
              <Route path="equipe" element={<TeamPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>

        {/* Aplicativo do paciente */}
        <Route element={<RequireClient />}>
          <Route path="/app" element={<ClientLayout />}>
            <Route index element={<HomePage />} />
            <Route path="cardapio" element={<WeekPage />} />
            <Route path="cardapio/semanal" element={<WeekPlannerPage />} />
            <Route path="cardapio/:weekday" element={<DayPage />} />
            <Route path="compras" element={<ClientShoppingPage />} />
            <Route path="conversa" element={<ClientChatPage />} />
            <Route path="perfil" element={<ProfilePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
