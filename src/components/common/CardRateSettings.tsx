import { useState, type FormEvent } from 'react';
import type { RegraMaquininha } from '../../types';
import { useApp } from '../../context/AppContext';
import { percentualCartao } from '../../utils/cardSales';
import { centsFromAmount } from '../../utils/paymentSchedule';

const input = 'mt-1 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const empty = { id: '', unidadeId: '', maquininha: '', forma: 'CARTAO_CREDITO' as RegraMaquininha['forma'],
  parcelas: '1', taxa: '', prazo: '', repasse: 'UNICO' as RegraMaquininha['repasse'] };

export function CardRateSettings() {
  const { units, regrasMaquininha, salvarRegraMaquininha, showToast } = useApp();
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const clinics = units.filter((unit) => unit.id !== 'all' && unit.ativa);
  const set = <K extends keyof typeof empty,>(key: K, value: typeof empty[K]) => setForm((old) => ({ ...old, [key]: value }));
  const debit = form.forma === 'CARTAO_DEBITO';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const taxa = centsFromAmount(form.taxa);
    if (busy || !form.maquininha.trim() || !form.unidadeId || taxa === null || taxa > 10_000) {
      showToast('Informe a clínica, a maquininha e um percentual de 0 a 100, com até duas casas decimais.', 'error');
      return;
    }
    const id = form.id || crypto.randomUUID();
    if (!form.id) set('id', id);
    setBusy(true);
    try {
      const saved = await salvarRegraMaquininha({
        id, unidadeId: form.unidadeId, maquininha: form.maquininha.trim(), forma: form.forma,
        parcelas: debit ? 1 : Number(form.parcelas), taxaPontosBase: taxa, prazoDias: Number(form.prazo),
        repasse: debit ? 'UNICO' : form.repasse,
      });
      if (saved) {
        setForm(empty);
        showToast('Taxa da maquininha salva.', 'success');
      }
    } finally { setBusy(false); }
  }

  return <section aria-labelledby="taxas-maquininhas" className="space-y-4 rounded-xl border border-[#e5eeff] bg-white p-5">
    <div>
      <h2 id="taxas-maquininhas" className="text-base font-bold">Taxas das maquininhas</h2>
      <p className="mt-1 text-xs text-slate-600">Cadastre o percentual total cobrado sobre a venda e o prazo em dias corridos até o primeiro repasse.</p>
    </div>
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="text-xs font-semibold">Clínica
        <select className={input} value={form.unidadeId} onChange={(event) => set('unidadeId', event.target.value)} required>
          <option value="">Selecione a clínica</option>
          {clinics.map((unit) => <option key={unit.id} value={unit.id}>{unit.nome}</option>)}
        </select>
      </label>
      <label className="text-xs font-semibold">Maquininha
        <input className={input} value={form.maquininha} onChange={(event) => set('maquininha', event.target.value)}
          maxLength={100} placeholder="Nome da operadora ou maquininha" required />
      </label>
      <label className="text-xs font-semibold">Modalidade
        <select className={input} value={form.forma} onChange={(event) => set('forma', event.target.value as RegraMaquininha['forma'])}>
          <option value="CARTAO_CREDITO">Crédito</option><option value="CARTAO_DEBITO">Débito</option>
        </select>
      </label>
      {!debit && <label className="text-xs font-semibold">Parcelas da venda
        <input className={input} type="number" min={1} max={120} step={1} required value={form.parcelas}
          onChange={(event) => set('parcelas', event.target.value)} />
      </label>}
      <label className="text-xs font-semibold">Taxa total (%)
        <input className={input} inputMode="decimal" placeholder="Ex. 3,50" value={form.taxa} required
          onChange={(event) => set('taxa', event.target.value)} />
      </label>
      <label className="text-xs font-semibold">Primeiro repasse (dias corridos)
        <input className={input} type="number" min={0} max={365} step={1} value={form.prazo} required
          onChange={(event) => set('prazo', event.target.value)} />
      </label>
      {!debit && <label className="text-xs font-semibold">Frequência do repasse
        <select className={input} value={form.repasse} onChange={(event) => set('repasse', event.target.value as RegraMaquininha['repasse'])}>
          <option value="UNICO">Repasse único</option><option value="MENSAL">Um repasse por mês</option>
        </select>
      </label>}
      <div className="flex items-end gap-2">
        <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-[#131b2e] px-4 text-xs font-bold text-white disabled:opacity-50">
          {form.id ? 'Salvar alterações da taxa' : 'Cadastrar taxa'}
        </button>
        {form.id && <button type="button" onClick={() => setForm(empty)} className="min-h-10 px-2 text-xs font-semibold">Cancelar</button>}
      </div>
    </form>
    {regrasMaquininha.length > 0 && <ul className="divide-y border-t border-slate-100">
      {regrasMaquininha.map((rule) => <li key={rule.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div>
          <p className="text-sm font-bold">{rule.maquininha} · {rule.forma === 'CARTAO_CREDITO' ? `Crédito ${rule.parcelas}x` : 'Débito'} · {percentualCartao(rule.taxaPontosBase)}</p>
          <p className="text-xs text-slate-600">{units.find((unit) => unit.id === rule.unidadeId)?.nome || 'Clínica indisponível'} · {rule.prazoDias} dias · {rule.repasse === 'UNICO' ? 'Repasse único' : 'Repasses mensais'}</p>
        </div>
        <button type="button" className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs font-bold"
          onClick={() => setForm({ ...rule, parcelas: String(rule.parcelas), prazo: String(rule.prazoDias), taxa: String(rule.taxaPontosBase / 100).replace('.', ',') })}>Editar taxa</button>
      </li>)}
    </ul>}
  </section>;
}
