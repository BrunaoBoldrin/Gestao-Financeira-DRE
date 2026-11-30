import type { ContaFixa, Lancamento, PagamentoContaFixa, UnitConfig } from '../types';
import { findUnit } from './categoryUnits';
import { isMonthValue, normalizeDateValue } from './dateRange';

const brazilianDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const todayInBrazil = (date = new Date()) => brazilianDate.format(date);
export const paymentCheckId = (contaId: string, competencia: string) => `${contaId}:${competencia}`;

export function fixedBillDueDate(bill: ContaFixa, month: string) {
  if (!isMonthValue(month) || month < bill.primeiroVencimento.slice(0, 7)
    || (bill.ultimaCompetencia && month > bill.ultimaCompetencia)) return '';
  const [year, monthNumber] = month.split('-').map(Number);
  const maxDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const day = Math.min(Number(bill.primeiroVencimento.slice(8, 10)), maxDay);
  return `${month}-${String(day).padStart(2, '0')}`;
}

export function fixedBillChecklist(bills: ContaFixa[], payments: PagamentoContaFixa[], month: string) {
  const paymentsById = new Map(payments.map((payment) => [payment.id, payment]));
  return bills.flatMap((bill) => {
    const dueDate = fixedBillDueDate(bill, month);
    if (!dueDate) return [];
    return [{ bill, dueDate, payment: paymentsById.get(paymentCheckId(bill.id, month)) }];
  }).sort((left, right) =>
    left.dueDate.localeCompare(right.dueDate) || left.bill.descricao.localeCompare(right.bill.descricao, 'pt-BR'));
}

export function paymentsDueToday(
  bills: ContaFixa[], payments: PagamentoContaFixa[], transactions: Lancamento[], units: UnitConfig[], today: string
) {
  return {
    fixed: fixedBillChecklist(bills, payments, today.slice(0, 7))
      .filter((row) => row.dueDate === today && !row.payment),
    boletos: transactions.filter((item) =>
      item.tipo === 'DESPESA' && item.formaPagamento === 'BOLETO' &&
      (item.status === 'PENDENTE' || item.status === 'ATRASADO') && normalizeDateValue(item.dataVencimento) === today
    ).map((item) => ({ item, unitId: findUnit(item.unidade, units)?.id })),
  };
}
