const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (module, filename) => {
  module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText, filename);
};
const { montarVendaCartao, repassesNoFluxo, resumoVendaCartao } = require('../src/utils/cardSales.ts');
const rule = { maquininha: 'Operadora teste', parcelas: 3, taxaPontosBase: 375, prazoDias: 0, repasse: 'MENSAL' };

test('calculates the percentage over the total gross and preserves cents and month-end', () => {
  const sale = montarVendaCartao(100.01, '2026-01-31', rule);
  assert.deepEqual(sale.repasses, [
    { brutoCentavos: 3334, taxaCentavos: 125, previstoEm: '2026-01-31' },
    { brutoCentavos: 3334, taxaCentavos: 125, previstoEm: '2026-02-28' },
    { brutoCentavos: 3333, taxaCentavos: 125, previstoEm: '2026-03-31' },
  ]);
  assert.deepEqual(montarVendaCartao(100.01, '2026-01-31', { ...rule, prazoDias: 2, repasse: 'UNICO' }).repasses, [
    { brutoCentavos: 10001, taxaCentavos: 375, previstoEm: '2026-02-02' },
  ]);
  assert.equal(montarVendaCartao(0.02, '2026-01-31', rule), undefined);
});

test('cash flow uses only actual net on deposit dates and keeps the remainder projected', () => {
  const vendaCartao = montarVendaCartao(100.01, '2026-01-31', rule);
  vendaCartao.repasses[0].recebido = { bancoId: 'bank', data: '2026-02-02', liquidoCentavos: 3100 };
  const item = { id: 'venda', descricao: 'Venda', valor: 100.01, status: 'PENDENTE', vendaCartao };
  const events = repassesNoFluxo(item);
  assert.deepEqual(events.map((entry) => [entry.valor, entry.status, entry.dataVencimento, entry.dataPagamento]), [
    [31, 'PAGO', '2026-01-31', '2026-02-02'],
    [32.09, 'PENDENTE', '2026-02-28', undefined],
    [32.08, 'PENDENTE', '2026-03-31', undefined],
  ]);
  const result = resumoVendaCartao([item, { ...item, status: 'CANCELADO' }]);
  assert.deepEqual([result.bruto, result.taxa, result.recebido, result.aReceber, result.taxaEfetiva], [10001, 375, 3100, 6417, 234]);
});

test('monthly report separates sale competence, actual deposits, outstanding installments and cancellations', () => {
  const { monthlyHealth } = require('../src/utils/monthlyHealth.ts');
  const sale = { id:'s', tipo:'RECEITA', categoria:'Serviços', unidade:'Rio Claro',
    dataCompetencia:'2026-11-30', dataVencimento:'2026-12-01', status:'PENDENTE', valor:100,
    vendaCartao:{repasses:[{brutoCentavos:5000,taxaCentavos:200,previstoEm:'2026-12-01',
      recebido:{data:'2026-12-02', liquidoCentavos:4750}}, {brutoCentavos:5000,taxaCentavos:200,previstoEm:'2026-12-20'}]} };
  const cost = {tipo:'DESPESA', categoria:'Materiais', valor:10, status:'PENDENTE', dataCompetencia:'2026-11-30', dataVencimento:'2026-12-01'};
  const entries=[sale,cost,{...cost,status:'CANCELADO',valor:123}];
  const november=monthlyHealth(entries,[],'2026-11'), december=monthlyHealth(entries,[],'2026-12');
  assert.deepEqual([november.receita,november.resultado,november.margem,november.entradas],[10000,8600,86,0]);
  assert.deepEqual([december.resultado,december.entradas,december.receber,december.pagar],[0,4750,4800,1000]);
});
