import { useMemo, useState, type FormEvent } from 'react';
import { useApp } from '../../context/AppContext';
import type { ContaFixa, DadosLiquidacao, Lancamento, UnitConfig } from '../../types';
import { formatCalendarInput } from '../../utils/inputMasks';
import { fixedBillChecklist, type paymentsDueToday, todayInBrazil } from '../../utils/paymentReminders';
import { lerDecimalEmCentavos } from '../../utils/pontoEquilibrio';
import { CalendarInput, MoneyInput } from '../common/MaskedInputs';
import { ModalOverlay } from '../common/ModalOverlay';
import { LiquidacaoModal } from '../modals/LiquidacaoModal';

const card = 'rounded-xl border border-[#e5eeff] bg-white p-4 sm:p-5';
const field = 'w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 disabled:bg-slate-50';
const action = 'min-h-10 shrink-0 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-50';
const primary = action + ' bg-[#131b2e] text-white hover:bg-[#20354b]';
const secondary = action + ' border border-slate-300 bg-white text-slate-800 hover:bg-slate-50';
const brl = (amount: number) => amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dueDateLabel = (date: string) => formatCalendarInput(date, 'day');

function ContaFixaEditor({ conta, clinics, clinicId, today, onClose }: {
  conta: ContaFixa | null;
  clinics: UnitConfig[];
  clinicId: string;
  today: string;
  onClose: () => void;
}) {
  const { salvarContaFixa, pagamentosContasFixas } = useApp();
  const activeClinics = clinics.filter((clinic) => clinic.ativa !== false);
  const locked = Boolean(conta && pagamentosContasFixas.some((payment) => payment.contaId === conta.id));
  const [id] = useState(() => conta?.id ?? crypto.randomUUID());
  const [descricao, setDescricao] = useState(conta?.descricao ?? '');
  const [unidadeId, setUnidadeId] = useState(conta?.unidadeId ??
    (activeClinics.some((clinic) => clinic.id === clinicId) ? clinicId : activeClinics.length === 1 ? activeClinics[0].id : ''));
  const [primeiroVencimento, setPrimeiroVencimento] = useState(conta?.primeiroVencimento ?? today);
  const [valor, setValor] = useState(conta?.valorCentavos == null ? '' : (conta.valorCentavos / 100).toFixed(2));
  const [ultimaCompetencia, setUltimaCompetencia] = useState(conta?.ultimaCompetencia ?? '');
  const [saving, setSaving] = useState(false);
  const cents = lerDecimalEmCentavos(valor);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !descricao.trim() || !unidadeId || !primeiroVencimento || (valor !== '' && cents === null)) return;
    setSaving(true);
    try {
      if (await salvarContaFixa({
        id, unidadeId, descricao: descricao.trim(), primeiroVencimento,
        valorCentavos: cents, ultimaCompetencia: ultimaCompetencia || null,
      })) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay aria-labelledby="fixed-bill-editor" className="z-50 bg-[#0b1c30]/60">
      <form className="w-full max-w-md rounded-xl bg-white shadow-xl" onSubmit={submit}>
        <h2 id="fixed-bill-editor" className="border-b border-slate-200 px-5 py-4 text-base font-bold">
          {conta ? 'Editar conta fixa' : 'Cadastrar conta fixa'}
        </h2>
        <div className="space-y-4 p-5">
          <label className="block text-xs font-semibold">Descrição
            <input autoFocus required maxLength={150} value={descricao} onChange={(event) => setDescricao(event.target.value)}
              className={field + ' mt-1'} placeholder="Ex. aluguel, internet ou energia" />
          </label>
          <div>
            <label htmlFor="conta-fixa-clinica" className="mb-1 block text-xs font-semibold">Clínica</label>
            <select id="conta-fixa-clinica" required disabled={locked} className={field} value={unidadeId}
              onChange={(event) => setUnidadeId(event.target.value)}>
              <option value="">Selecione a clínica</option>
              {activeClinics.map((clinic) => <option key={clinic.id} value={clinic.id}>{clinic.nome}</option>)}
              {conta && !activeClinics.some((clinic) => clinic.id === conta.unidadeId) &&
                <option value={conta.unidadeId}>{clinics.find((clinic) => clinic.id === conta.unidadeId)?.nome || 'Clínica indisponível'}</option>}
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="conta-fixa-primeiro-vencimento" className="mb-1 block text-xs font-semibold">Primeiro vencimento</label>
              <CalendarInput id="conta-fixa-primeiro-vencimento" className={field} required readOnly={locked}
                value={primeiroVencimento} onValueChange={setPrimeiroVencimento} />
            </div>
            <div>
              <label htmlFor="conta-fixa-valor" className="mb-1 block text-xs font-semibold">Valor previsto (opcional)</label>
              <MoneyInput id="conta-fixa-valor" value={valor} onValueChange={setValor} min={0} max={999_999_999.99} className={field} />
            </div>
          </div>
          {conta && (
            <div>
              <label htmlFor="conta-fixa-ultima-competencia" className="mb-1 block text-xs font-semibold">Última competência (opcional)</label>
              <CalendarInput id="conta-fixa-ultima-competencia" className={field} precision="month"
                min={primeiroVencimento.slice(0, 7)} value={ultimaCompetencia} onValueChange={setUltimaCompetencia} />
            </div>
          )}
          <p className="text-xs text-slate-600">Repete no mesmo dia a cada mês. Nos meses mais curtos, vence no último dia.</p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-4">
          <button type="button" className={secondary} onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className={primary} disabled={saving || !descricao.trim() || !unidadeId || !primeiroVencimento}>
            {saving ? 'Salvando…' : 'Salvar conta fixa'}
          </button>
        </div>
      </form>
    </ModalOverlay>
  );
}

export function LembretesPagamentoView({ today, due }: { today: string; due: ReturnType<typeof paymentsDueToday> }) {
  const { units, contasFixas, pagamentosContasFixas, conferirContaFixa, marcarLancamentoComoPago, flushPersistence, showToast } = useApp();
  const [clinicId, setClinicId] = useState('all');
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [editor, setEditor] = useState<{ conta: ContaFixa | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [boleto, setBoleto] = useState<Lancamento | null>(null);
  const settlement = useMemo(() => boleto ? {
    titulo: boleto.descricao, contraparte: boleto.fornecedorCliente, tipo: boleto.tipo, valor: boleto.valor, unidade: boleto.unidade,
  } : null, [boleto]);
  const clinics = units.filter((unit) => unit.id !== 'all');
  const matchesClinic = (id?: string) => clinicId === 'all' || id === clinicId;
  const clinicName = (id: string) => clinics.find((clinic) => clinic.id === id)?.nome || 'Clínica indisponível';
  const checklist = fixedBillChecklist(contasFixas.filter((conta) => matchesClinic(conta.unidadeId)), pagamentosContasFixas, selectedMonth);
  const marked = checklist.filter((row) => row.payment).length;
  const fixedDue = due.fixed.filter(({ bill }) => matchesClinic(bill.unidadeId));
  const boletosDue = due.boletos.filter(({ unitId }) => matchesClinic(unitId));

  async function check(conta: ContaFixa, month: string, paid: boolean) {
    if (checking) return;
    setChecking(true);
    try {
      await conferirContaFixa(conta.id, month, paid);
    } finally {
      setChecking(false);
    }
  }

  async function settle(dados: DadosLiquidacao) {
    if (!boleto || !marcarLancamentoComoPago(boleto.id, dados)) return;
    const saved = await flushPersistence();
    setBoleto(null);
    showToast(saved ? 'Baixa do boleto salva.' : 'A baixa ainda aguarda confirmação. Confira a sincronização.', saved ? 'success' : 'error');
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Lembretes de pagamento</h1>
          <p className="mt-1 text-sm text-slate-600">Confira as contas fixas de cada mês e os boletos que vencem hoje.</p>
        </div>
        <button type="button" className={primary} onClick={() => setEditor({ conta: null })}>Cadastrar conta fixa</button>
      </header>

      <div className="max-w-sm">
        <label htmlFor="lembretes-clinica" className="mb-1 block text-xs font-semibold text-slate-700">Filtrar por clínica</label>
        <select id="lembretes-clinica" value={clinicId} onChange={(event) => setClinicId(event.target.value)} className={field}>
          <option value="all">Todas as clínicas</option>
          {clinics.map((clinic) => (
            <option key={clinic.id} value={clinic.id}>{clinic.nome}{clinic.ativa === false ? ' (inativa)' : ''}</option>
          ))}
        </select>
      </div>

      <section aria-labelledby="pendencias-do-dia" className={card}>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="pendencias-do-dia" className="text-base font-bold">Pendências do dia</h2>
          <time dateTime={today} className="text-xs font-semibold text-slate-600">{dueDateLabel(today)}</time>
        </div>
        {!fixedDue.length && !boletosDue.length ? (
          <p className="text-sm text-slate-600">Nenhum pagamento pendente com vencimento hoje neste filtro.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {fixedDue.map(({ bill }) => (
              <li key={bill.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{bill.descricao}</p>
                  <p className="text-xs text-slate-600">Conta fixa · {clinicName(bill.unidadeId)}{bill.valorCentavos == null ? '' : ` · ${brl(bill.valorCentavos / 100)}`}</p>
                </div>
                <button type="button" className={secondary} disabled={checking}
                  onClick={() => void check(bill, today.slice(0, 7), true)}>Marcar como paga</button>
              </li>
            ))}
            {boletosDue.map(({ item, unitId }) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{item.descricao}</p>
                  <p className="text-xs text-slate-600">Boleto · {unitId ? clinicName(unitId) : item.unidade} · {brl(item.valor)}</p>
                </div>
                <button type="button" className={secondary} onClick={() => setBoleto(item)}>Dar baixa</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="checklist-mensal" className={card}>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="checklist-mensal" className="text-base font-bold">Checklist mensal de contas fixas</h2>
            {selectedMonth && checklist.length > 0 && <p className="mt-1 text-xs text-slate-600">{marked} de {checklist.length} pagas</p>}
          </div>
          <div>
            <label htmlFor="lembretes-competencia" className="mb-1 block text-xs font-semibold text-slate-700">Competência</label>
            <CalendarInput id="lembretes-competencia" precision="month" value={selectedMonth} onValueChange={setSelectedMonth} className={field} />
          </div>
        </div>
        {!checklist.length ? (
          <p className="text-sm text-slate-600">{selectedMonth ? 'Nenhuma conta fixa para esta clínica e competência.' : 'Informe a competência para ver as contas fixas.'}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {checklist.map(({ bill, dueDate, payment }) => (
              <li key={bill.id} className="flex flex-wrap items-center gap-3 py-3">
                <input type="checkbox" checked={Boolean(payment)} disabled={checking}
                  aria-label={`Marcar ${bill.descricao} como paga`}
                  onChange={(event) => void check(bill, selectedMonth, event.target.checked)} className="size-5 shrink-0 accent-emerald-700" />
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold">{bill.descricao}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{clinicName(bill.unidadeId)} · {dueDateLabel(dueDate)}</p>
                  {bill.valorCentavos != null && <p className="text-xs font-semibold text-slate-700">{brl(bill.valorCentavos / 100)}</p>}
                </div>
                <div className="text-right text-xs">
                  <p className={payment ? 'font-bold text-emerald-700' : dueDate < today ? 'font-bold text-rose-700' : 'font-semibold text-slate-600'}>
                    {payment ? 'Paga' : dueDate < today ? 'Vencida' : dueDate === today ? 'Vence hoje' : 'Pendente'}
                  </p>
                  {payment && <p className="text-slate-600">Conferida em {dueDateLabel(todayInBrazil(new Date(payment.conferidoEm)))}</p>}
                </div>
                <button type="button" className={secondary} onClick={() => setEditor({ conta: bill })}
                  aria-label={`Editar ${bill.descricao}`}>Editar</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {editor && <ContaFixaEditor conta={editor.conta} clinics={clinics} clinicId={clinicId} today={today} onClose={() => setEditor(null)} />}
      {settlement && <LiquidacaoModal item={settlement} onClose={() => setBoleto(null)} onConfirm={settle} />}
    </div>
  );
}
