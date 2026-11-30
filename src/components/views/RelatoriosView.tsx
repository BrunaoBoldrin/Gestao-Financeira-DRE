import { useMemo, useState } from 'react';
import { BarChart, Bar, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../context/AppContext';
import { getCurrentMonthValue } from '../../utils/dateRange';
import { monthlyHealth } from '../../utils/monthlyHealth';
import { reais } from '../../utils/cardSales';

const card = 'min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const rate = (n: number | null) => n === null ? '—' : n.toLocaleString('pt-BR', {maximumFractionDigits: 1}) + '%';
const monthLabel = (key: string) => key.slice(5) + '/' + key.slice(0, 4);

export function RelatoriosView() {
  const { filteredLancamentos, categorias, selectedUnit, units } = useApp();
  const [month, setMonth] = useState(getCurrentMonthValue);
  const rows = useMemo(() => {
    const [year, m] = month.split('-').map(Number);
    return Array.from({length: 6}, (_, i) => {
      const date = new Date(year, m - 6 + i, 1);
      const key = date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2, '0');
      return monthlyHealth(filteredLancamentos, categorias, key);
    });
  }, [filteredLancamentos, categorias, month]);
  const current = rows[5];
  const chart = rows.map(r => ({...r, label: monthLabel(r.month)}));
  const clinics = selectedUnit === 'Todas as Unidades'
    ? Array.from(new Set([...units.filter(u => u.id !== 'all' && u.ativa).map(u => u.nome), ...filteredLancamentos.map(t => t.unidade)]))
    : [selectedUnit];
  return <div className="space-y-4">
    <section className={card + ' flex flex-wrap items-center justify-between gap-4'}>
      <div><h1 className="text-xl font-bold">Gráficos e relatórios</h1><p className="text-sm text-slate-600">{selectedUnit} · {monthLabel(month)}</p></div>
      <label className="text-sm font-semibold">Mês do relatório <input className="rounded border p-2" type="month" value={month}
        onChange={e => {if (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(e.target.value)) setMonth(e.target.value);}} /></label>
      <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white" onClick={() => window.print()}>Imprimir / salvar PDF</button>
    </section>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {([['Resultado do mês', reais(current.resultado)], ['Margem sobre a receita líquida', rate(current.margem)],
         ['A receber com vencimento no mês', reais(current.receber)], ['A pagar com vencimento no mês', reais(current.pagar)]]).map(([label,value]) =>
        <div className={card} key={label}><p className="text-sm text-slate-600">{label}</p><strong className="text-xl">{value}</strong></div>)}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      {([{title:'Faturamento e resultado por competência', data:[['receita','Receita bruta','#216686'],['resultado','Resultado','#9a700e']]},
         {title:'Movimentação de caixa por data de baixa', data:[['entradas','Entradas','#08735e'],['saidas','Saídas','#a64546']]}]).map(g =>
        <section className={card} key={g.title}><h2 className="mb-4 font-bold">{g.title}</h2>
          <ResponsiveContainer width="100%" height={230}><BarChart data={chart} margin={{left:6,right:8}}>
            <CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" tick={{fontSize:10}}/>
            <YAxis width={68} tick={{fontSize:10}} tickFormatter={n => (n/100).toLocaleString('pt-BR',{notation:'compact'})}/>
            <Tooltip formatter={n => reais(Number(n))}/><Legend wrapperStyle={{fontSize:12}}/>
            {g.data.map(([key,name,color]) => <Bar key={key} dataKey={key} name={name} fill={color} />)}
          </BarChart></ResponsiveContainer>
        </section>)}
    </div>
    <section className={card}><h2 className="mb-3 font-bold">Resultado por clínica · {monthLabel(month)}</h2>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Clínica','Receita bruta','Resultado','Margem','Entradas menos saídas'].map(s => <th key={s} className="p-2">{s}</th>)}</tr></thead>
        <tbody>{clinics.map(name => {const r = monthlyHealth(filteredLancamentos.filter(t => t.unidade === name), categorias, month);
          return <tr key={name} className="border-t"><th className="p-2 text-left">{name || 'Sem clínica'}</th>{[reais(r.receita),reais(r.resultado),rate(r.margem),reais(r.caixa)].map((v,i)=><td className="whitespace-nowrap p-2" key={i}>{v}</td>)}</tr>;})}</tbody></table></div>
      <p className="mt-3 text-xs text-slate-600">Resultado calculado pelos lançamentos e taxas de cartão da competência. Os valores em aberto refletem as baixas registradas até agora.</p>
    </section>
    <section className={card}><h2 className="mb-3 font-bold">Maiores gastos da competência</h2>
      {current.gastos.length ? current.gastos.slice(0,5).map(([name,value])=><div className="mb-3" key={name}>
        <div className="flex justify-between gap-3 text-sm"><span>{name}</span><strong>{reais(value)}</strong></div>
        <div className="mt-1 h-2 rounded bg-slate-100"><div className="h-full rounded bg-[#30758a]" style={{width:(100*value/(current.gastos[0][1] || 1))+'%'}}/></div>
      </div>) : <p className="text-sm">Sem gastos registrados neste mês.</p>}
    </section>
  </div>;
}
