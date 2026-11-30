import type { Lancamento } from '../../types';
import { percentualCartao, reais, resumoVendaCartao } from '../../utils/cardSales';

export function CardSalesSummary({ entries }: { entries: Lancamento[] }) {
  const values = resumoVendaCartao(entries.filter((entry) => entry.impactoDRE !== 'NAO_AFETA'));
  if (!values.bruto) return null;
  const columns = [
    ['Vendas no cartão monitoradas', reais(values.bruto)],
    ['Taxa contratada no DRE', `${reais(values.taxa)} · ${percentualCartao(values.taxa / values.bruto * 10_000)}`],
    ['Líquido recebido dessas vendas', reais(values.recebido)],
    ['Líquido previsto em aberto', reais(values.aReceber)],
  ];
  return <section aria-label="Taxas e repasses de cartão" className="rounded-xl border border-[#e5eeff] bg-white p-4">
    <h3 className="text-sm font-bold">Taxas e repasses de cartão</h3>
    <dl className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
      {columns.map(([label, value]) => <div key={label}>
        <dt className="text-xs text-slate-600">{label}</dt>
        <dd className="mt-1 text-sm font-extrabold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    {values.efetivaPontosBase !== null && <p className="mt-3 text-xs text-slate-700">
      Desconto efetivo nos repasses confirmados: <strong>{reais(values.taxaEfetiva)} · {percentualCartao(values.efetivaPontosBase)}</strong>.
    </p>}
  </section>;
}
