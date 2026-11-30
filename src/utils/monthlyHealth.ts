import type { CategoriaMaster, Lancamento } from '../types';
import { getLancamentoCompetencia, resolveGrupoDRE } from './dre';
import { normalizeDateValue } from './dateRange';
import { repassesNoFluxo } from './cardSales';

export function monthlyHealth(entries: Lancamento[], categories: CategoriaMaster[], month: string) {
  let receita = 0, deducoes = 0, resultado = 0, entradas = 0, saidas = 0, receber = 0, pagar = 0;
  const gastos = new Map<string, number>();
  const expense = (name: string, cents: number) => gastos.set(name, (gastos.get(name) || 0) + cents);
  for (const item of entries) {
    if (item.status === 'CANCELADO') continue;
    const incoming = item.tipo === 'RECEITA';
    if (getLancamentoCompetencia(item).startsWith(month)) {
      const group = resolveGrupoDRE(item, categories);
      const amount = Math.round(item.valor * 100);
      if (group !== 'NAO_AFETA_DRE') {
        resultado += incoming ? amount : -amount;
        if (group === 'RECEITA_BRUTA') receita += amount;
        if (group === 'DEDUCAO_RECEITA') deducoes += amount;
        if (!incoming) expense(item.categoria, amount);
        const fee = item.vendaCartao?.repasses.reduce((sum, r) => sum + r.taxaCentavos, 0) || 0;
        if (fee) { resultado -= fee; expense('Taxas de Maquininha', fee); }
      }
    }
    for (const event of repassesNoFluxo(item)) {
      const paid = event.status === 'PAGO';
      const date = normalizeDateValue(paid ? event.dataPagamento || event.dataVencimento : event.dataVencimento);
      if (!date.startsWith(month)) continue;
      const amount = Math.round(event.valor * 100);
      if (paid && incoming) entradas += amount;
      if (paid && !incoming) saidas += amount;
      if (!paid && incoming) receber += amount;
      if (!paid && !incoming) pagar += amount;
    }
  }
  const netRevenue = receita - deducoes;
  return {month, receita, resultado, entradas, saidas, receber, pagar, caixa: entradas - saidas,
    margem: netRevenue > 0 ? 100 * resultado / netRevenue : null,
    gastos: [...gastos].sort((a,b) => b[1] - a[1])};
}
