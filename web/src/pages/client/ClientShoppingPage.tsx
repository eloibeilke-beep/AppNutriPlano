import { ShoppingBasket } from 'lucide-react';
import { ShoppingPanel } from '../../components/ShoppingPanel';

export function ClientShoppingPage() {
  return (
    <div className="page-enter space-y-5">
      <div className="no-print flex items-start gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-[0_12px_24px_-12px_rgba(15,100,76,0.8)]">
          <ShoppingBasket className="h-5 w-5" />
        </span>
        <div>
          <p className="section-label">Compras</p>
          <h1 className="mt-0.5 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[32px]">
            Lista de compras
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            A lista é montada a partir do seu cardápio ativo, para 7, 14 ou 30 dias. As quantidades já consideram o
            rendimento do preparo (fator de cocção) e as perdas de limpeza (fator de correção) de cada alimento.
          </p>
        </div>
      </div>

      <ShoppingPanel mode="me" />
    </div>
  );
}
