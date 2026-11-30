import type { Lancamento, RegraMaquininha, VendaCartao } from '../types';
import { normalizeDateValue } from './dateRange';
import { calculateDueDateSchedule } from './financialDates';
import { centsFromAmount } from './paymentSchedule';

export const TAXA_CARTAO_DRE = 'Taxas de Maquininha';
export const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const percentualCartao = (value: number) => (value / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';

export function montarVendaCartao(valor: number, emissao: string, regra: RegraMaquininha): VendaCartao | undefined {
  const total = centsFromAmount(valor);
  const quantidade = regra.repasse === 'MENSAL' ? regra.parcelas : 1;
  if (!total || quantidade < 1 || quantidade > total || quantidade > 120 || !normalizeDateValue(emissao)) return;
  const primeiro = calculateDueDateSchedule(emissao, [regra.prazoDias])[0];
  const [ano, mes, dia] = primeiro.split('-').map(Number);
  const base = Math.floor(total / quantidade);
  const restante = total % quantidade;
  const fee = (bruto: number) => Number((BigInt(bruto) * BigInt(regra.taxaPontosBase) + 5000n) / 10000n);
  const repasses = Array.from({ length: quantidade }, (_, index) => {
    const brutoCentavos = base + Number(index < restante);
    const anterior = index * base + Math.min(index, restante);
    const data = new Date(Date.UTC(ano, mes - 1 + index, 1));
    const ultimoDia = new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + 1, 0)).getUTCDate();
    data.setUTCDate(Math.min(dia, ultimoDia));
    return {
      brutoCentavos,
      taxaCentavos: fee(anterior + brutoCentavos) - fee(anterior),
      previstoEm: data.toISOString().slice(0, 10),
    };
  });
  return { maquininha: regra.maquininha, taxaPontosBase: regra.taxaPontosBase, repasses };
}

export function resumoVendaCartao(vendas: Lancamento[]) {
  let bruto = 0, taxa = 0, recebido = 0, brutoRecebido = 0, aReceber = 0;
  for (const venda of vendas) {
    if (venda.status === 'CANCELADO' || !venda.vendaCartao) continue;
    for (const repasse of venda.vendaCartao.repasses) {
      bruto += repasse.brutoCentavos;
      taxa += repasse.taxaCentavos;
      if (repasse.recebido) {
        recebido += repasse.recebido.liquidoCentavos;
        brutoRecebido += repasse.brutoCentavos;
      } else aReceber += repasse.brutoCentavos - repasse.taxaCentavos;
    }
  }
  return { bruto, taxa, recebido, aReceber, taxaEfetiva: brutoRecebido - recebido,
    efetivaPontosBase: brutoRecebido ? (brutoRecebido - recebido) / brutoRecebido * 10_000 : null };
}

export function repassesNoFluxo(item: Lancamento): Lancamento[] {
  const repasses = item.vendaCartao?.repasses;
  if (!repasses) return [item];
  return repasses.map((repasse, index) => ({
    ...item,
    id: `${item.id}:repasse:${index}`,
    descricao: `${item.descricao} · Repasse ${index + 1}/${repasses.length}`,
    status: repasse.recebido ? 'PAGO' : 'PENDENTE',
    valor: (repasse.recebido?.liquidoCentavos ?? repasse.brutoCentavos - repasse.taxaCentavos) / 100,
    dataVencimento: repasse.previstoEm,
    dataPagamento: repasse.recebido?.data,
  }));
}
