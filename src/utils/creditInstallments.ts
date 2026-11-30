import type { Lancamento } from '../types';

export function readCreditInstallments(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : undefined;
}

export function paymentMethodLabel(item: Partial<Pick<Lancamento, 'formaPagamento' | 'parcelasCartaoCredito'>>) {
  if (item.formaPagamento !== 'CARTAO_CREDITO') return item.formaPagamento?.replaceAll('_', ' ') || '';
  return item.parcelasCartaoCredito ? `Cartão de crédito · ${item.parcelasCartaoCredito}x` : 'Cartão de crédito';
}
