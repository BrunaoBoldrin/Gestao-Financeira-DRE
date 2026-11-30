const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText, filename);
};
const { fixedBillChecklist, fixedBillDueDate, paymentsDueToday, todayInBrazil } = require('../src/utils/paymentReminders.ts');
const { canAccessView } = require('../src/config/accessControl.ts');

const internet = { id: 'internet', unidadeId: 'rc', descricao: 'Internet', primeiroVencimento: '2026-01-31', ultimaCompetencia: null };
const january = { id: 'internet:2026-01', contaId: 'internet', competencia: '2026-01', conferidoEm: '2026-01-31T14:00:00Z' };

test('keeps each month independent and adjusts due dates in shorter months', () => {
  assert.equal(fixedBillDueDate(internet, '2025-12'), '');
  assert.equal(fixedBillDueDate(internet, '2026-02'), '2026-02-28');
  assert.equal(fixedBillDueDate(internet, '2026-03'), '2026-03-31');
  assert.equal(fixedBillDueDate(internet, '2028-02'), '2028-02-29');
  assert.equal(fixedBillChecklist([internet], [january], '2026-01')[0].payment, january);
  assert.equal(fixedBillChecklist([internet], [january], '2026-02')[0].payment, undefined);
  assert.deepEqual(fixedBillChecklist([{ ...internet, ultimaCompetencia: '2026-03' }], [january], '2026-04'), []);
});

test('joins unpaid bills and open expense boletos only for today and locates their clinics', () => {
  const units = [{ id: 'rc', nome: 'Rio Claro' }, { id: 'pira', nome: 'Piracicaba' }];
  const invoice = { id: 'today', tipo: 'DESPESA', formaPagamento: 'BOLETO', status: 'PENDENTE', unidade: 'PIRACICABA', dataVencimento: '31/01/2026' };
  const due = paymentsDueToday([internet, { ...internet, id: 'rent', unidadeId: 'pira' }], [january], [
    invoice,
    { ...invoice, id: 'paid', status: 'PAGO' },
    { ...invoice, id: 'cancelled', status: 'CANCELADO' },
    { ...invoice, id: 'older', dataVencimento: '2026-01-30' },
    { ...invoice, id: 'revenue', tipo: 'RECEITA' },
    { ...invoice, id: 'pix', formaPagamento: 'PIX' }
  ], units, '2026-01-31');
  assert.deepEqual(due.fixed.map((row) => row.bill.id), ['rent']);
  assert.deepEqual(due.boletos, [{ item: invoice, unitId: 'pira' }]);
});

test('takes the due day from Brazil near midnight UTC and reserves access for administrators', () => {
  assert.equal(todayInBrazil(new Date('2026-12-01T01:59:00Z')), '2026-11-30');
  assert.equal(todayInBrazil(new Date('2026-12-01T03:00:00Z')), '2026-12-01');
  assert.equal(canAccessView('ADMIN', 'lembretes_pagamento'), true);
  assert.equal(canAccessView('FINANCE', 'lembretes_pagamento'), false);
  assert.equal(canAccessView('AUDITOR', 'lembretes_pagamento'), false);
});
