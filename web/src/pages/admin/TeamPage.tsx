import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useLoader } from '../../lib/hooks';
import { formatDateShort, toISODate } from '../../lib/format';
import type { StaffMember } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Avatar } from '../../components/Avatar';
import {
  ConfirmDialog,
  ErrorState,
  Modal,
  PageHeader,
  PageLoader,
  Spinner,
} from '../../components/ui';

interface FirestoreSyncStatus {
  synced: boolean;
  skipped?: boolean;
  uid?: string;
  error?: string;
  passwordSynced?: boolean;
  passwordError?: string;
}

function firestoreFailureMessage(sync?: FirestoreSyncStatus): string | null {
  if (!sync) return null;
  const problems: string[] = [];
  if (!sync.synced && !sync.skipped) problems.push(sync.error || 'erro desconhecido');
  if (sync.passwordSynced === false) {
    problems.push(`senha: ${sync.passwordError || 'não foi possível gravar no Firebase'}`);
  }
  return problems.length > 0 ? problems.join(' | ') : null;
}

function generatePassword(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const values = new Uint32Array(10);
  window.crypto.getRandomValues(values);
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join('');
}

function formatCreatedAt(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return formatDateShort(toISODate(date));
}

function roleMeta(role: StaffMember['role']) {
  return role === 'admin'
    ? { label: 'Superadmin', className: 'border-amber-200 bg-amber-50 text-amber-800', dot: 'bg-amber-500' }
    : { label: 'Nutricionista', className: 'border-brand-200 bg-brand-50 text-brand-800', dot: 'bg-brand-500' };
}

function PasswordInput({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* área de transferência indisponível */
    }
  };

  return (
    <div>
      <label className="label" htmlFor={id}>
        Senha de acesso
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          className="input min-w-0 flex-1 font-mono tracking-wide"
          value={value}
          onChange={(event) => {
            setCopied(false);
            onChange(event.target.value);
          }}
          placeholder="Mínimo de 6 caracteres"
          autoComplete="new-password"
          disabled={disabled}
        />
        <button
          type="button"
          className="btn btn-secondary shrink-0 px-4"
          onClick={handleCopy}
          title="Copiar senha"
          aria-label="Copiar senha"
          disabled={disabled || !value}
        >
          {copied ? <Check className="h-4 w-4 text-brand-600" /> : <Copy className="h-4 w-4" />}
        </button>
        <button
          type="button"
          className="btn btn-secondary shrink-0 px-4"
          onClick={() => {
            setCopied(false);
            onChange(generatePassword());
          }}
          title="Gerar outra senha"
          aria-label="Gerar outra senha"
          disabled={disabled}
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>
      <p className="field-hint">Copie e compartilhe esta senha inicial. Ela pode ser redefinida depois.</p>
    </div>
  );
}

function CreateStaffModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (member: StaffMember) => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setEmail('');
    setPassword(generatePassword());
    setError(null);
    setSaving(false);
  }, [open]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    setError(null);

    if (name.trim().length < 3) {
      setError('Informe o nome completo da nutricionista.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um e-mail válido. Ele será o login de acesso ao painel.');
      return;
    }
    if (password.length < 6) {
      setError('A senha de acesso precisa ter pelo menos 6 caracteres.');
      return;
    }

    setSaving(true);
    try {
      const result = await api<{ staff: StaffMember; firestore?: FirestoreSyncStatus }>('/api/staff', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), password },
      });
      const syncError = firestoreFailureMessage(result.firestore);
      if (syncError) {
        toast(
          `Conta de ${result.staff.name} criada, mas a sincronização com o Firebase falhou: ${syncError}`,
          'error',
        );
      } else {
        toast(`Conta de ${result.staff.name} criada. Ela já pode entrar no painel.`);
      }
      onCreated(result.staff);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível criar a conta.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title="Nova nutricionista"
      subtitle="Crie o acesso ao painel. A nutricionista entra com este e-mail e senha e enxerga apenas os próprios pacientes."
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <UserPlus className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="staff-create-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            Criar conta
          </button>
        </>
      }
    >
      <form id="staff-create-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        <div>
          <label className="label" htmlFor="staff-name">
            Nome completo
          </label>
          <input
            id="staff-name"
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Dra. Mariana Oliveira"
            autoFocus
            disabled={saving}
          />
        </div>

        <div>
          <label className="label" htmlFor="staff-email">
            E-mail (login)
          </label>
          <input
            id="staff-email"
            type="email"
            className="input"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nutricionista@email.com"
            autoComplete="off"
            disabled={saving}
          />
        </div>

        <PasswordInput id="staff-password" value={password} onChange={setPassword} disabled={saving} />

        <div className="flex items-start gap-2.5 rounded-2xl border border-brand-100 bg-brand-50/60 px-4 py-3 text-[12.5px] leading-relaxed text-brand-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
          <span>
            A conta é criada como <strong>nutricionista</strong> (acesso ao painel). Ela não pode criar outras contas
            nem ver pacientes de outras nutricionistas.
          </span>
        </div>
      </form>
    </Modal>
  );
}

function ResetPasswordModal({ member, onClose }: { member: StaffMember | null; onClose: () => void }) {
  const { toast } = useToast();
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    setPassword(generatePassword());
    setError(null);
    setSaving(false);
  }, [member]);

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!member || saving) return;
    setError(null);
    if (password.length < 6) {
      setError('A senha de acesso precisa ter pelo menos 6 caracteres.');
      return;
    }
    setSaving(true);
    try {
      const result = await api<{ ok: boolean; firestore?: FirestoreSyncStatus }>(
        `/api/staff/${member.id}/password`,
        { method: 'POST', body: { password } },
      );
      const syncError = firestoreFailureMessage(result.firestore);
      if (syncError) {
        toast(
          `Senha de ${member.name} redefinida, mas a sincronização com o Firebase falhou: ${syncError}`,
          'error',
        );
      } else {
        toast(`Senha de ${member.name} redefinida.`);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Não foi possível redefinir a senha.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={member !== null}
      onClose={() => (saving ? undefined : onClose())}
      size="md"
      title="Redefinir senha"
      subtitle={member ? `Defina uma nova senha de acesso para ${member.name} (${member.email}).` : undefined}
      headerIcon={
        <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
          <KeyRound className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button type="submit" form="staff-reset-form" className="btn btn-primary" disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}
            Salvar nova senha
          </button>
        </>
      }
    >
      <form id="staff-reset-form" onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <PasswordInput id="staff-new-password" value={password} onChange={setPassword} disabled={saving} />
      </form>
    </Modal>
  );
}

function StaffCard({
  member,
  isSelf,
  onResetPassword,
  onRemove,
}: {
  member: StaffMember;
  isSelf: boolean;
  onResetPassword: (member: StaffMember) => void;
  onRemove: (member: StaffMember) => void;
}) {
  const meta = roleMeta(member.role);
  const isNutritionist = member.role === 'nutritionist';

  return (
    <article className="card flex flex-col p-5">
      <div className="flex items-start gap-3.5">
        <Avatar name={member.name} color={member.avatarColor} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">{member.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted">{member.email}</p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={`chip border ${meta.className}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              {meta.label}
            </span>
            {isSelf && <span className="chip border border-line bg-white text-muted">Sua conta</span>}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-black/[0.035] bg-[#f8f9f5] px-4 py-3">
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Pacientes</p>
          <p className="mt-1 text-[17px] font-bold leading-none text-ink">{member.clientsCount}</p>
          <p className="mt-1 text-[11px] text-muted">{isNutritionist ? 'vinculados a ela' : 'vinculados à conta'}</p>
        </div>
        <div>
          <p className="text-[10.5px] font-bold uppercase tracking-wide text-muted">Planos ativos</p>
          <p className="mt-1 text-[17px] font-bold leading-none text-ink">{member.activePlansCount}</p>
          <p className="mt-1 text-[11px] text-muted">cardápios em uso</p>
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-muted">
        <CalendarDays className="h-3.5 w-3.5" /> Conta criada em {formatCreatedAt(member.createdAt)}
      </p>

      <div className="mt-4 flex items-center gap-2 border-t border-line/70 pt-4">
        {isNutritionist ? (
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm flex-1"
              onClick={() => onResetPassword(member)}
            >
              <KeyRound className="h-3.5 w-3.5" /> Redefinir senha
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm px-3 text-red-600 hover:bg-red-50 hover:text-red-700"
              onClick={() => onRemove(member)}
              aria-label={`Excluir conta de ${member.name}`}
              title="Excluir conta"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <p className="text-[12px] leading-snug text-muted">
            {isSelf
              ? 'Como superadmin, você cria contas, redefine senhas e enxerga todos os pacientes.'
              : 'Conta de superadmin com acesso total ao sistema.'}
          </p>
        )}
      </div>
    </article>
  );
}

export function TeamPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { data, loading, error, reload } = useLoader(
    (signal) => api<{ staff: StaffMember[] }>('/api/staff', { signal }),
    [],
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [resetting, setResetting] = useState<StaffMember | null>(null);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (loading && !data) return <PageLoader label="Carregando equipe…" />;
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;

  const staff = data?.staff ?? [];
  const nutritionists = staff.filter((member) => member.role === 'nutritionist');
  const totalClients = nutritionists.reduce((sum, member) => sum + member.clientsCount, 0);
  const totalActivePlans = nutritionists.reduce((sum, member) => sum + member.activePlansCount, 0);

  const confirmRemove = async () => {
    if (!removing || deleting) return;
    setDeleting(true);
    try {
      const result = await api<{ ok: boolean; firestore?: FirestoreSyncStatus }>(`/api/staff/${removing.id}`, {
        method: 'DELETE',
      });
      const syncError = firestoreFailureMessage(result.firestore);
      if (syncError) {
        toast(
          `Conta de ${removing.name} excluída do banco local, mas não do Firebase: ${syncError}`,
          'error',
        );
      } else {
        toast(`Conta de ${removing.name} excluída.`);
      }
      setRemoving(null);
      reload();
    } catch (err) {
      toast((err as Error).message || 'Não foi possível excluir a conta.', 'error');
      setRemoving(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        eyebrow="Equipe"
        title="Contas de nutricionistas"
        subtitle="Crie e gerencie as contas que dão acesso ao painel. Cada nutricionista entra com o próprio e-mail e vê apenas os pacientes dela."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" /> Nova nutricionista
          </button>
        }
      />

      <section className="relative overflow-hidden rounded-3xl bg-brand-950 px-5 py-5 text-white shadow-soft sm:px-7 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_20%,rgba(69,184,139,0.38),transparent_42%),radial-gradient(circle_at_92%_90%,rgba(242,140,75,0.3),transparent_38%)]" />
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative flex items-start gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/10 text-accent-300">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent-300">Acesso de superadmin</p>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-white/75">
              Você está conectado como <strong className="font-semibold text-white">{user?.name}</strong>. Como
              superadmin, enxerga todos os pacientes e é a única pessoa que cria e gerencia contas de nutricionista.
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card flex items-center gap-3.5 px-4 py-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <UsersRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Nutricionistas</p>
            <p className="mt-0.5 text-2xl font-bold leading-none tracking-[-0.03em] text-ink">{nutritionists.length}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-50 text-sky-700">
            <UsersRound className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Pacientes acompanhados</p>
            <p className="mt-0.5 text-2xl font-bold leading-none tracking-[-0.03em] text-ink">{totalClients}</p>
          </div>
        </div>
        <div className="card flex items-center gap-3.5 px-4 py-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-50 text-accent-700">
            <CalendarDays className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">Planos ativos</p>
            <p className="mt-0.5 text-2xl font-bold leading-none tracking-[-0.03em] text-ink">{totalActivePlans}</p>
          </div>
        </div>
      </div>

      {nutritionists.length === 0 && (
        <div className="flex flex-col items-center rounded-3xl border border-dashed border-line bg-white/70 px-6 py-10 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <UserPlus className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-base font-bold text-ink">Nenhuma nutricionista cadastrada ainda</h3>
          <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted">
            Crie a primeira conta de nutricionista para que ela possa acessar o painel, cadastrar pacientes e montar
            cardápios.
          </p>
          <button type="button" className="btn btn-primary mt-5" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-4 w-4" /> Criar primeira nutricionista
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {staff.map((member) => (
          <StaffCard
            key={member.id}
            member={member}
            isSelf={member.id === user?.id}
            onResetPassword={setResetting}
            onRemove={setRemoving}
          />
        ))}
      </div>

      <p className="rounded-2xl border border-black/[0.04] bg-white/60 px-4 py-3 text-[11.5px] leading-relaxed text-muted">
        Contas de nutricionista só podem ser excluídas enquanto não tiverem pacientes ou cardápios vinculados. Para
        remover uma conta em uso, abra o prontuário de cada paciente em Pacientes e use “Transferir paciente” para
        outra nutricionista antes.
      </p>

      <CreateStaffModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={() => reload()} />
      <ResetPasswordModal member={resetting} onClose={() => setResetting(null)} />
      <ConfirmDialog
        open={removing !== null}
        title="Excluir conta de nutricionista"
        description={
          removing
            ? `A conta de ${removing.name} (${removing.email}) perderá o acesso ao painel. Esta ação não pode ser desfeita.`
            : ''
        }
        confirmLabel="Excluir conta"
        tone="danger"
        loading={deleting}
        onConfirm={confirmRemove}
        onClose={() => {
          if (!deleting) setRemoving(null);
        }}
      />
    </div>
  );
}
