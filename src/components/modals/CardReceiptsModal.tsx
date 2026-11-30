import { useState, type FormEvent } from 'react';
import type { Lancamento, RepasseCartao } from '../../types';
import { useApp } from '../../context/AppContext';
import { bankBelongsToUnit, isPhysicalCashAccount } from '../../utils/categoryUnits';
import { percentualCartao, reais } from '../../utils/cardSales';
import { centsFromAmount } from '../../utils/paymentSchedule';
import { formatCalendarInput } from '../../utils/inputMasks';
import { todayInBrazil } from '../../utils/paymentReminders';
import { CalendarInput, MoneyInput } from '../common/MaskedInputs';
import { ModalOverlay } from '../common/ModalOverlay';

const field = 'min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-50';

function ConfirmReceipt({ item, row, index, onDone }: {
  item: Lancamento;
  row: RepasseCartao;
  index: number;
  onDone: () => void;
}) {
  const { bancos, units, registrarRepasseCartao, flushPersistence, showToast } = useApp();
  const available = bancos.filter((bank) => bank.ativo && !isPhysicalCashAccount(bank) && bankBelongsToUnit(bank, item.unidade, units));
  const [bankId, setBankId] = useState(available.find((bank) => bank.id === item.bancoId)?.id ?? '');
  const [date, setDate] = useState(() => todayInBrazil());
  const [amount, setAmount] = useState(((row.brutoCentavos - row.taxaCentavos) / 100).toFixed(2));
  const [busy, setBusy] = useState(false);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cents = centsFromAmount(amount);
    if (busy || cents === null || !registrarRepasseCartao(item.id, index, { bancoId: bankId, data: date, liquidoCentavos: cents })) return;
    setBusy(true);
    try {
      const saved = await flushPersistence();
      showToast(saved ? 'Repasse confirmado.' : 'O repasse ainda aguarda confirmação. Confira a sincronização.', saved ? 'success' : 'error');
      onDone();
    } finally { setBusy(false); }
  }

  return <form onSubmit={confirm} className="mt-2 grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
    <div>
      <label htmlFor="card-receipt-date" className="mb-1 block text-xs font-semibold">Data do crédito</label>
      <CalendarInput id="card-receipt-date" required value={date} onValueChange={setDate} className={field} />
    </div>
    <div>
      <label htmlFor="card-receipt-amount" className="mb-1 block text-xs font-semibold">Valor líquido recebido</label>
      <MoneyInput id="card-receipt-amount" required min={0} max={row.brutoCentavos / 100} value={amount} onValueChange={setAmount} className={field} />
    </div>
    <div className="sm:col-span-2">
      <label htmlFor="card-receipt-bank" className="mb-1 block text-xs font-semibold">Conta que recebeu o crédito</label>
      <select id="card-receipt-bank" className={field} required value={bankId} onChange={(event) => setBankId(event.target.value)}>
        <option value="">Selecione a conta</option>
        {available.map((bank) => <option key={bank.id} value={bank.id}>{bank.banco}</option>)}
      </select>
    </div>
    <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
      <button type="button" onClick={onDone} disabled={busy} className={button}>Cancelar</button>
      <button type="submit" disabled={busy || !date || !bankId} className={button + ' bg-[#131b2e] text-white'}>Confirmar crédito</button>
    </div>
  </form>;
}

export function CardReceiptsModal({ item, onClose }: { item: Lancamento; onClose: () => void }) {
  const { bancos, registrarRepasseCartao, flushPersistence, showToast } = useApp();
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  if (!item.vendaCartao) return null;
  async function reverse(index: number) {
    if (busy || !window.confirm('Estornar este repasse? O crédito será retirado da conta bancária original.') ||
      !registrarRepasseCartao(item.id, index, undefined)) return;
    setBusy(true);
    try {
      const saved = await flushPersistence();
      showToast(saved ? 'Repasse estornado.' : 'O estorno ainda aguarda confirmação. Confira a sincronização.', saved ? 'success' : 'error');
    } finally { setBusy(false); }
  }
  return <ModalOverlay aria-labelledby="card-receipts-title" className="z-50 bg-[#0b1c30]/60">
    <div className="w-full max-w-xl rounded-xl bg-white shadow-xl">
      <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 id="card-receipts-title" className="text-base font-bold">Repasses da maquininha</h2>
          <p className="mt-1 text-xs text-slate-600">{item.descricao} · {item.vendaCartao.maquininha} · {percentualCartao(item.vendaCartao.taxaPontosBase)}</p>
        </div>
        <button type="button" className={button} onClick={onClose}>Fechar</button>
      </header>
      <ol className="divide-y divide-slate-100 px-5 py-2">
        {item.vendaCartao.repasses.map((row, index) => <li key={row.previstoEm} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold">Repasse {index + 1} · previsto para {formatCalendarInput(row.previstoEm, 'day')}</p>
              <p className="text-xs text-slate-600">Líquido previsto {reais(row.brutoCentavos - row.taxaCentavos)}</p>
              {row.recebido && <p className="mt-1 text-xs font-semibold text-emerald-800">
                Recebido em {formatCalendarInput(row.recebido.data, 'day')} · {reais(row.recebido.liquidoCentavos)}
                {' · '}{bancos.find((bank) => bank.id === row.recebido?.bancoId)?.banco || 'Conta cadastrada'}
              </p>}
            </div>
            {row.recebido
              ? <button className={button + ' text-rose-700'} type="button" disabled={busy} onClick={() => void reverse(index)}>Estornar baixa</button>
              : item.status !== 'CANCELADO' && selected !== index &&
                <button className={button} type="button" disabled={busy} onClick={() => setSelected(index)}>Registrar recebimento</button>}
          </div>
          {selected === index && !row.recebido && <ConfirmReceipt item={item} row={row} index={index} onDone={() => setSelected(null)} />}
        </li>)}
      </ol>
    </div>
  </ModalOverlay>;
}
