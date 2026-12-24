import { Link } from 'react-router-dom';
import { MessageCircle, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import type { ClientDetailResponse } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { ChatPanel } from '../../components/ChatPanel';
import { ErrorState, PageLoader } from '../../components/ui';

export function ClientChatPage() {
  const { clientId, user } = useAuth();
  const { data, loading, error, reload } = useLoader(async (signal) => {
    if (!clientId) throw new Error('Seu perfil de paciente não foi encontrado.');
    return api<ClientDetailResponse>(`/api/clients/${clientId}`, { signal });
  }, [clientId]);

  if (loading && !data) return <PageLoader label="Abrindo a conversa…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const nutritionist = data?.nutritionist ?? null;
  const nutritionistName = nutritionist?.name || 'Sua nutricionista';

  return (
    <div className="page-enter space-y-3 sm:space-y-4">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3 sm:gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-[0_12px_24px_-12px_rgba(15,100,76,0.8)] sm:h-12 sm:w-12">
            <MessageCircle className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
          </span>
          <div>
            <p className="section-label">Conversa</p>
            <h1 className="mt-0.5 text-[22px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">
              Fale com sua nutricionista
            </h1>
            <p className="mt-1.5 hidden max-w-xl text-sm leading-relaxed text-muted sm:block">
              Tire dúvidas sobre o cardápio, conte como está sendo seguir o plano e receba orientações de{' '}
              {nutritionistName}.
            </p>
          </div>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-[11.5px] font-semibold text-muted shadow-sm ring-1 ring-line sm:inline-flex">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-600" /> Canal exclusivo do seu acompanhamento
        </span>
      </div>

      <div className="card flex h-[calc(100dvh-235px)] min-h-[420px] flex-col overflow-hidden sm:h-[calc(100dvh-285px)] md:h-[calc(100dvh-255px)]">
        {clientId && (
          <ChatPanel
            key={clientId}
            clientId={clientId}
            otherName={nutritionistName}
            otherAvatarColor={nutritionist?.avatarColor || 'emerald'}
            otherRoleLabel="Nutricionista"
            className="min-h-0 flex-1"
          />
        )}
      </div>

      <p className="no-print px-2 text-center text-[11.5px] leading-relaxed text-muted">
        Precisa rever o que foi combinado?{' '}
        <Link to="/app/cardapio" className="font-bold text-brand-800 hover:underline">
          Abra seu cardápio da semana
        </Link>{' '}
        ou confira as orientações de cada refeição.
        {user?.name ? ` Conectado como ${user.name}.` : ''}
      </p>
    </div>
  );
}
