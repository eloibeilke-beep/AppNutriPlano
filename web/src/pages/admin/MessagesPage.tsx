import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  MessageCircle,
  MessageSquareText,
  Search,
  UserRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader, useMediaQuery } from '../../lib/hooks';
import { formatRelative } from '../../lib/format';
import type { ClientSummary } from '../../types';
import { Avatar } from '../../components/Avatar';
import { ChatPanel } from '../../components/ChatPanel';
import { ClientStatusPill, EmptyState, ErrorState, PageHeader, PageLoader } from '../../components/ui';

function sortConversations(clients: ClientSummary[]): ClientSummary[] {
  return [...clients].sort((a, b) => {
    const aTime = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
    const bTime = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
    if (bTime !== aTime) return bTime - aTime;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const { data, loading, error, reload } = useLoader(
    (signal) => api<{ clients: ClientSummary[] }>('/api/clients', { signal }),
    [],
  );

  const clients = useMemo(() => sortConversations(data?.clients ?? []), [data]);
  const paramId = Number(searchParams.get('clientId'));
  const selected = clients.find((client) => client.id === paramId) || null;

  const totalUnread = clients.reduce((sum, client) => sum + client.unreadMessages, 0);
  const clientsWithMessages = clients.filter((client) => client.lastMessage).length;

  // No desktop, abre automaticamente a conversa mais recente (ou a primeira com mensagens não lidas).
  useEffect(() => {
    if (!isDesktop || selected || searchParams.get('clientId') || clients.length === 0) return;
    const preferred = clients.find((client) => client.unreadMessages > 0) || clients[0];
    if (!preferred) return;
    const next = new URLSearchParams(searchParams);
    next.set('clientId', String(preferred.id));
    setSearchParams(next, { replace: true });
  }, [isDesktop, selected, clients, searchParams, setSearchParams]);

  const selectClient = (clientId: number | null) => {
    const next = new URLSearchParams(searchParams);
    if (clientId == null) next.delete('clientId');
    else next.set('clientId', String(clientId));
    setSearchParams(next, { replace: false });
  };

  if (loading && !data) return <PageLoader label="Carregando conversas…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="page-enter space-y-5">
      <div className={selected ? 'no-print hidden lg:block' : 'no-print'}>
        <PageHeader
          eyebrow="Orientações"
          title="Conversas e orientações"
          subtitle="Converse com seus pacientes, tire dúvidas e envie orientações nutricionais. As mensagens não lidas aparecem destacadas."
          actions={
            totalUnread > 0 ? (
              <span className="chip bg-accent-500 text-white shadow-sm">
                <MessageSquareText className="h-3.5 w-3.5" />
                {totalUnread} não lida{totalUnread > 1 ? 's' : ''}
              </span>
            ) : undefined
          }
        />
      </div>

      {clients.length === 0 ? (
        <EmptyState
          icon={MessageCircle}
          title="Nenhum paciente para conversar ainda"
          description="Cadastre um paciente para iniciar o canal de orientação entre vocês."
          action={
            <Link to="/admin/clientes" className="btn btn-primary">
              Ir para pacientes
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[330px_minmax(0,1fr)]">
          {/* Lista de conversas */}
          <aside
            className={`card flex-col overflow-hidden lg:flex lg:h-[calc(100dvh-170px)] lg:min-h-[560px] ${
              selected ? 'hidden' : 'flex'
            }`}
          >
            <div className="border-b border-line/80 px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-ink">Pacientes</h2>
                <span className="text-[11.5px] text-muted">
                  {clientsWithMessages} de {clients.length} com conversa
                </span>
              </div>
              <div className="relative mt-3">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted/70" />
                <input
                  type="search"
                  placeholder="Buscar paciente…"
                  className="input py-2.5 pl-10 text-[13px]"
                  aria-label="Buscar paciente na lista de conversas"
                  onChange={(event) => {
                    const query = event.target.value.trim().toLowerCase();
                    const items = document.querySelectorAll<HTMLElement>('[data-conversation-name]');
                    items.forEach((item) => {
                      const match = !query || (item.dataset.conversationName || '').includes(query);
                      item.style.display = match ? '' : 'none';
                    });
                  }}
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {clients.map((client) => {
                const active = selected?.id === client.id;
                const unread = client.unreadMessages > 0;
                return (
                  <button
                    key={client.id}
                    type="button"
                    data-conversation-name={client.name.toLowerCase()}
                    onClick={() => selectClient(client.id)}
                    className={`flex w-full items-start gap-3 border-b border-line/60 px-4 py-3.5 text-left transition ${
                      active ? 'bg-brand-50' : unread ? 'bg-orange-50/40 hover:bg-orange-50/70' : 'hover:bg-[#fafaf7]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <Avatar name={client.name} color={client.avatarColor} size="md" />
                      {unread && (
                        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent-500 px-1 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                          {client.unreadMessages}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={`truncate text-[13.5px] ${unread ? 'font-extrabold text-ink' : 'font-semibold text-ink'}`}>
                          {client.name}
                        </p>
                        {client.lastMessage && (
                          <span className="shrink-0 text-[10.5px] font-medium text-muted">
                            {formatRelative(client.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      {client.lastMessage ? (
                        <p
                          className={`mt-0.5 truncate text-xs ${
                            unread ? 'font-semibold text-ink/80' : 'text-muted'
                          }`}
                        >
                          {client.lastMessage.senderId === client.userId ? '' : 'Você: '}
                          {client.lastMessage.body}
                        </p>
                      ) : (
                        <p className="mt-0.5 truncate text-xs italic text-muted/80">Nenhuma mensagem ainda</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-line/80 bg-[#fbfbf8] px-4 py-3 text-[11.5px] leading-relaxed text-muted">
              Selecione um paciente para ver o histórico completo e responder.
            </div>
          </aside>

          {/* Conversa */}
          <section
            className={`card min-w-0 flex-col overflow-hidden lg:flex lg:h-[calc(100dvh-170px)] lg:min-h-[560px] ${
              selected ? 'flex' : 'hidden'
            }`}
          >
            {selected ? (
              <>
                <div className="no-print flex items-center justify-between gap-2 border-b border-line/70 bg-[#fbfbf8] px-3 py-2.5 lg:hidden">
                  <button type="button" className="btn btn-ghost btn-sm -ml-1" onClick={() => selectClient(null)}>
                    <ArrowLeft className="h-4 w-4" /> Conversas
                  </button>
                  <span className="text-[12px] font-semibold text-muted">Canal de orientação</span>
                </div>
                <div className="no-print hidden items-center justify-between gap-3 border-b border-line/70 bg-[#fbfbf8] px-5 py-3 lg:flex">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ClientStatusPill status={selected.status} />
                    <p className="truncate text-[12.5px] text-muted">
                      {selected.goal || 'Objetivo não informado'}
                    </p>
                  </div>
                  <Link
                    to={`/admin/clientes/${selected.id}`}
                    className="inline-flex shrink-0 items-center gap-1.5 text-[12.5px] font-semibold text-brand-800 transition hover:text-brand-950"
                  >
                    <UserRound className="h-3.5 w-3.5" /> Abrir prontuário <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                <ChatPanel
                  key={selected.id}
                  clientId={selected.id}
                  otherName={selected.name}
                  otherAvatarColor={selected.avatarColor}
                  otherRoleLabel="Paciente"
                  onRead={() => reload()}
                  className="min-h-0 flex-1"
                />
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                  <MessageCircle className="h-6 w-6" />
                </span>
                <div>
                  <p className="font-semibold text-ink">Escolha uma conversa</p>
                  <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">
                    Selecione um paciente na lista ao lado para ler e responder as mensagens.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
