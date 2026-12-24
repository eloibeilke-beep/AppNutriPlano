import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShoppingBasket,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserRound,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

const FEATURES = [
  {
    icon: CalendarDays,
    title: 'Cardápio por dia da semana',
    text: 'De 4 a 6 refeições diárias, organizadas por período: matutino, meio-dia, vespertino e noturno.',
  },
  {
    icon: ShoppingBasket,
    title: 'Compras calculadas de verdade',
    text: 'Semanal, quinzenal ou mensal, com fator de cocção e fator de correção em cada alimento.',
  },
  {
    icon: Stethoscope,
    title: 'Nutricionista e paciente conectados',
    text: 'Orientações, acompanhamento e conversa direta em um só lugar.',
  },
];

const DEMO_ACCOUNTS = [
  {
    role: 'admin' as const,
    label: 'Entrar como superadmin',
    email: 'admin@nutriplano.app',
    password: 'admin123',
    name: 'Administrador NutriPlano',
  },
  {
    role: 'nutritionist' as const,
    label: 'Entrar como nutricionista',
    email: 'nutri@nutriplano.app',
    password: 'nutri123',
    name: 'Dra. Marina Costa',
  },
  {
    role: 'client' as const,
    label: 'Entrar como paciente',
    email: 'ana@nutriplano.app',
    password: 'cliente123',
    name: 'Ana Beatriz Souza',
  },
];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const goToApp = (role: string) => {
    navigate(role === 'client' ? '/app' : '/admin', { replace: true });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading || demoLoading) return;
    setError(null);
    if (!email.trim() || !password) {
      setError('Preencha seu e-mail e sua senha para entrar.');
      return;
    }
    setLoading(true);
    try {
      const data = await login(email.trim(), password);
      goToApp(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async (account: (typeof DEMO_ACCOUNTS)[number]) => {
    if (loading || demoLoading) return;
    setError(null);
    setDemoLoading(account.role);
    setEmail(account.email);
    setPassword(account.password);
    try {
      const data = await login(account.email, account.password);
      goToApp(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Não foi possível entrar com a conta de demonstração.');
    } finally {
      setDemoLoading(null);
    }
  };

  return (
    <div className="flex min-h-dvh bg-cream">
      {/* Painel de marca */}
      <section className="relative hidden min-h-dvh w-[54%] flex-col justify-between overflow-hidden bg-brand-950 px-10 py-9 text-white lg:flex xl:px-14 xl:py-11">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(69,184,139,0.42),transparent_42%),radial-gradient(circle_at_88%_82%,rgba(242,140,75,0.34),transparent_38%)]" />
        <div className="bg-dots absolute inset-0 opacity-30" />
        <div className="pointer-events-none absolute -left-24 top-1/3 h-72 w-72 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -left-8 top-1/3 h-96 w-96 rounded-full border border-white/[0.06]" />

        <div className="relative z-10">
          <Logo variant="light" />
        </div>

        <div className="relative z-10 my-8 max-w-[560px]">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85 backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-accent-300" />
            Planejamento nutricional inteligente
          </span>
          <h1 className="mt-6 font-display text-[46px] font-medium leading-[1.02] tracking-[-0.035em] xl:text-[60px]">
            Nutrição que <em className="font-medium not-italic text-accent-300">cabe</em> na rotina.
          </h1>
          <p className="mt-5 max-w-[480px] text-[15px] leading-relaxed text-white/70">
            Cardápios semanais, lista de compras calculada de verdade e um canal direto entre nutricionista e
            paciente — tudo em um só aplicativo.
          </p>

          <div className="mt-8 space-y-4">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="flex items-start gap-3.5">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-brand-100 backdrop-blur">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{feature.title}</p>
                    <p className="mt-0.5 max-w-[430px] text-[13px] leading-relaxed text-white/55">{feature.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Mini prévia do app */}
        <div className="relative z-10 mt-2 flex items-end gap-4">
          <div className="w-[330px] -rotate-2 rounded-[26px] bg-white p-4 text-ink shadow-[0_30px_60px_-25px_rgba(0,0,0,0.6)]">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-brand-600">Hoje · 5 refeições</p>
                <p className="mt-1 text-sm font-bold">Sexta-feira, 23 de dezembro</p>
              </div>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-white">
                <Check className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 space-y-2">
              <div className="flex items-center gap-3 rounded-2xl bg-[#f7f8f4] px-3 py-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <CalendarDays className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="text-xs font-bold">Café da manhã · 07:30</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">Tapioca, ovo mexido e banana</p>
                </div>
                <span className="text-[11px] font-bold text-brand-700">463 kcal</span>
              </div>
              <div className="flex items-center gap-3 rounded-2xl bg-[#f7f8f4] px-3 py-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                  <ShoppingBasket className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="text-xs font-bold">Almoço · 12:30</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">Frango grelhado, arroz, feijão e brócolis</p>
                </div>
                <span className="text-[11px] font-bold text-brand-700">533 kcal</span>
              </div>
            </div>
          </div>
          <div className="hidden w-[200px] translate-y-2 rotate-3 rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md xl:block">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">Lista da semana</p>
            <p className="mt-2 font-display text-3xl font-medium text-white">R$ 186,94</p>
            <p className="mt-1 text-[11px] text-white/55">29 itens já com fator de cocção</p>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
              <div className="h-full w-[72%] rounded-full bg-accent-400" />
            </div>
            <p className="mt-2 text-[11px] font-semibold text-accent-200">72% da lista conferida</p>
          </div>
        </div>

        <p className="relative z-10 mt-6 text-[11px] text-white/35">
          NutriPlano · Cardápio, compras e acompanhamento nutricional
        </p>
      </section>

      {/* Formulário */}
      <section className="flex min-h-dvh w-full items-center justify-center px-5 py-10 sm:px-8 lg:w-[46%]">
        <div className="page-enter w-full max-w-[420px]">
          <div className="mb-8 flex lg:hidden">
            <Logo />
          </div>

          <div className="section-label">Acesse sua conta</div>
          <h2 className="mt-2 font-display text-[38px] font-semibold leading-[1.05] tracking-[-0.03em] text-ink">
            Bem-vindo de volta
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-muted">
            Entre para acompanhar seu cardápio, lista de compras e orientações.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            {error && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-red-100 bg-red-50/80 px-4 py-3 text-sm text-red-700" role="alert">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="leading-snug">{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="login-email" className="label">
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" />
                <input
                  id="login-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="voce@email.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="input h-[50px] pl-11"
                  disabled={loading || demoLoading !== null}
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="label">
                Senha
              </label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted/70" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Sua senha"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="input h-[50px] pl-11 pr-12"
                  disabled={loading || demoLoading !== null}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-black/[0.04] hover:text-ink"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-lg h-[50px] w-full" disabled={loading || demoLoading !== null}>
              {loading ? (
                <>
                  <Spinner className="h-4 w-4" /> Entrando…
                </>
              ) : (
                <>
                  Entrar no NutriPlano <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <div className="my-7 flex items-center gap-3">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted/80">Acesso de demonstração</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <div className="space-y-2.5">
            {DEMO_ACCOUNTS.map((account) => {
              const Icon =
                account.role === 'admin' ? ShieldCheck : account.role === 'nutritionist' ? Stethoscope : UserRound;
              const isLoading = demoLoading === account.role;
              const iconTone =
                account.role === 'admin'
                  ? 'bg-amber-100 text-amber-700'
                  : account.role === 'nutritionist'
                    ? 'bg-brand-100 text-brand-700'
                    : 'bg-orange-100 text-orange-700';
              return (
                <button
                  key={account.role}
                  type="button"
                  onClick={() => handleDemo(account)}
                  disabled={loading || demoLoading !== null}
                  className="group flex w-full items-center gap-3.5 rounded-2xl border border-line bg-white px-4 py-3 text-left shadow-[0_1px_2px_rgba(18,37,31,0.03)] transition hover:border-brand-300 hover:bg-brand-50/50 hover:shadow-card disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${iconTone}`}>
                    {isLoading ? <Spinner className="h-4 w-4" /> : <Icon className="h-[18px] w-[18px]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{account.label}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">
                      {account.name} · {account.email}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted/50 transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
                </button>
              );
            })}
          </div>

          <p className="mt-7 text-center text-[11px] leading-relaxed text-muted/70">
            Ambiente de demonstração com dados fictícios. As contas acima já estão prontas para explorar o sistema.
          </p>
        </div>
      </section>
    </div>
  );
}
