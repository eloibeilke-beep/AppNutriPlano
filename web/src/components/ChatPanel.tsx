import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertCircle, MessageCircle, Send } from 'lucide-react';
import { Avatar } from './Avatar';
import { InlineLoader, Spinner } from './ui';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateLong, formatTime, todayISO } from '../lib/format';
import type { Message } from '../types';

interface ChatPanelProps {
  clientId: number;
  otherName: string;
  otherAvatarColor?: string;
  otherRoleLabel?: string;
  onRead?: () => void;
  className?: string;
}

function dayKey(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayLabel(key: string): string {
  const today = todayISO();
  if (key === today) return 'Hoje';
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const y = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  if (key === y) return 'Ontem';
  return formatDateLong(key);
}

export function ChatPanel({
  clientId,
  otherName,
  otherAvatarColor = 'emerald',
  otherRoleLabel = 'Nutricionista',
  onRead,
  className = '',
}: ChatPanelProps) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ messages: Message[] }>(`/api/clients/${clientId}/messages`);
      setMessages(data.messages);
      try {
        await api(`/api/clients/${clientId}/messages/read`, { method: 'POST' });
        onReadRef.current?.();
      } catch {
        /* marcar como lida não deve impedir a conversa */
      }
    } catch (err) {
      setError((err as Error).message || 'Não foi possível carregar a conversa.');
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    load();
  }, [load]);

  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;

  // Atualização em segundo plano: busca novas mensagens a cada 10 s e ao voltar para a janela.
  useEffect(() => {
    const refresh = async () => {
      try {
        const data = await api<{ messages: Message[] }>(`/api/clients/${clientId}/messages`);
        const current = messagesRef.current;
        const lastCurrent = current[current.length - 1];
        const lastNew = data.messages[data.messages.length - 1];
        if (lastCurrent?.id === lastNew?.id && current.length === data.messages.length) return;
        setMessages(data.messages);
        const hasUnreadFromOthers = data.messages.some((message) => message.senderId !== user?.id && !message.readAt);
        if (hasUnreadFromOthers) {
          try {
            await api(`/api/clients/${clientId}/messages/read`, { method: 'POST' });
            onReadRef.current?.();
          } catch {
            /* marcar como lida não deve impedir a conversa */
          }
        }
      } catch {
        /* falha pontual de rede em segundo plano: tenta de novo no próximo ciclo */
      }
    };
    const timer = window.setInterval(() => void refresh(), 10_000);
    const onWake = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [clientId, user?.id]);

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages, loading]);

  const resizeTextarea = () => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  };

  const send = async () => {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const data = await api<{ message: Message }>(`/api/clients/${clientId}/messages`, {
        method: 'POST',
        body: { body: text },
      });
      setMessages((current) => [...current, data.message]);
      setBody('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
        textareaRef.current.focus();
      }
    } catch (err) {
      setError((err as Error).message || 'Não foi possível enviar a mensagem.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  };

  return (
    <div className={`flex min-h-0 flex-col overflow-hidden ${className}`}>
      <div className="flex items-center gap-3 border-b border-line/80 bg-white px-4 py-3.5 sm:px-5">
        <Avatar name={otherName} color={otherAvatarColor} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">{otherName}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
            {otherRoleLabel} · canal de orientação
          </p>
        </div>
        <span className="chip hidden bg-brand-50 text-[11px] text-brand-800 sm:inline-flex">
          <MessageCircle className="h-3.5 w-3.5" />
          Conversa segura
        </span>
      </div>

      <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto bg-[#fafaf7] px-4 py-5 sm:px-6">
        {loading ? (
          <InlineLoader label="Carregando conversa…" />
        ) : error && messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-500">
              <AlertCircle className="h-5 w-5" />
            </span>
            <p className="max-w-xs text-sm text-muted">{error}</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load()}>
              Tentar novamente
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <MessageCircle className="h-6 w-6" />
            </span>
            <div>
              <p className="font-semibold text-ink">Comece a conversa</p>
              <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">
                Tire dúvidas, compartilhe como está sendo seguir o cardápio e receba orientações por aqui.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            {messages.map((message, index) => {
              const mine = message.senderId === user?.id;
              const previous = messages[index - 1];
              const showDay = index === 0 || dayKey(previous.createdAt) !== dayKey(message.createdAt);
              const grouped =
                previous && previous.senderId === message.senderId && !showDay && index > 0;
              return (
                <div key={message.id}>
                  {showDay && (
                    <div className="my-5 flex items-center gap-3 first:mt-0">
                      <span className="h-px flex-1 bg-line" />
                      <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-muted shadow-sm">
                        {dayLabel(dayKey(message.createdAt))}
                      </span>
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <div className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'} ${grouped ? 'mt-1' : 'mt-4'}`}>
                    {!mine && (
                      <div className="w-8 shrink-0">
                        {!grouped && <Avatar name={message.senderName} color={otherAvatarColor} size="xs" />}
                      </div>
                    )}
                    <div className={`max-w-[82%] sm:max-w-[70%] ${mine ? 'items-end' : 'items-start'} flex flex-col`}>
                      {!mine && !grouped && (
                        <span className="mb-1 ml-1 text-[11px] font-semibold text-muted">{message.senderName}</span>
                      )}
                      <div
                        className={`whitespace-pre-wrap break-words px-4 py-2.5 text-[13.5px] leading-relaxed shadow-sm ${
                          mine
                            ? 'rounded-2xl rounded-br-md bg-brand-700 text-white'
                            : 'rounded-2xl rounded-bl-md border border-black/[0.04] bg-white text-ink'
                        }`}
                      >
                        {message.body}
                      </div>
                      <span className={`mt-1 px-1 text-[10.5px] text-muted/70 ${mine ? 'text-right' : 'text-left'}`}>
                        {formatTime(message.createdAt)}
                        {mine && message.readAt ? ' · lida' : ''}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-line/80 bg-white px-3 py-3 sm:px-4">
        {error && messages.length > 0 && (
          <p className="mb-2 flex items-center gap-1.5 px-1 text-xs font-medium text-red-600">
            <AlertCircle className="h-3.5 w-3.5" /> {error}
          </p>
        )}
        <div className="flex items-end gap-2 rounded-[22px] border border-line bg-[#fafaf7] p-1.5 pl-4 transition focus-within:border-brand-300 focus-within:ring-4 focus-within:ring-brand-500/10">
          <textarea
            ref={textareaRef}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              resizeTextarea();
            }}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={2000}
            placeholder="Escreva sua mensagem…"
            className="max-h-[132px] min-h-[38px] flex-1 resize-none bg-transparent py-2 text-sm leading-relaxed text-ink outline-none placeholder:text-muted/55"
            aria-label="Mensagem"
          />
          <button
            type="submit"
            disabled={!body.trim() || sending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-700 text-white transition hover:bg-brand-800 disabled:cursor-not-allowed disabled:bg-brand-200"
            aria-label="Enviar mensagem"
          >
            {sending ? <Spinner className="h-4 w-4" /> : <Send className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-1.5 px-2 text-[10.5px] text-muted/70">
          Enter envia · Shift + Enter quebra a linha. Este canal não substitui uma consulta.
        </p>
      </form>
    </div>
  );
}
