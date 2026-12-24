import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let toastCounter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, type: ToastType = 'success') => {
      toastCounter += 1;
      const id = toastCounter;
      setItems((current) => [...current.slice(-3), { id, message, type }]);
      window.setTimeout(() => dismiss(id), type === 'error' ? 6000 : 4200);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="no-print pointer-events-none fixed inset-x-4 top-4 z-[120] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-6 sm:top-6 sm:w-[380px]"
        aria-live="polite"
      >
        {items.map((item) => {
          const palette =
            item.type === 'success'
              ? 'border-brand-200 bg-white text-ink'
              : item.type === 'error'
                ? 'border-red-200 bg-white text-ink'
                : 'border-sky-200 bg-white text-ink';
          return (
            <div
              key={item.id}
              className={`toast-enter pointer-events-auto flex items-start gap-3 rounded-2xl border ${palette} px-4 py-3 shadow-soft`}
              role="status"
            >
              {item.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
              ) : item.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              ) : (
                <Info className="mt-0.5 h-5 w-5 shrink-0 text-sky-500" />
              )}
              <p className="flex-1 text-sm font-medium leading-snug">{item.message}</p>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="rounded-full p-1 text-muted transition hover:bg-black/5 hover:text-ink"
                aria-label="Fechar aviso"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast precisa ser usado dentro de ToastProvider.');
  return context;
}
