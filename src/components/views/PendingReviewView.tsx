import { bankBelongsToUnit, categoryBelongsToUnit, isPhysicalCashAccount, supplierBelongsToUnit } from '../../utils/categoryUnits';
import { normalizeTaxId, normalizeText } from '../../utils/text';
import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { SortableTableHeader } from '../common/SortableTableHeader';
import { useSortableData } from '../../hooks/useSortableData';
import { buildPaymentSchedule, centsFromAmount, type ParcelaEditavel, paymentTotal, readPaymentSchedule } from '../../utils/paymentSchedule';
import { OcrPaymentSchedule } from '../common/OcrPaymentSchedule';
import { CalendarInput, MoneyInput, TaxIdInput } from '../common/MaskedInputs';
import { CreditInstallmentsInput } from '../common/CreditInstallmentsInput';
import { readCreditInstallments } from '../../utils/creditInstallments';
import { FinalidadeFinanceira, ImpactoDRE, Lancamento, SentidoFinanceiro } from '../../types';
import { findDuplicateDocumentByHash, findFinancialMatches } from '../../utils/financialMatching';

const payableDocumentTypes = ['BOLETO', 'DDA', 'NFE', 'NFSE', 'FATURA'];

export const PendingReviewView: React.FC = () => {
  const {
    documentosOCR,
    selectedDocumentForReviewId,
    setSelectedDocumentForReviewId,
    aprovarDocumentoOCR,
    rejeitarDocumentoOCR,
    conciliarDocumentoOCR,
    addLancamento,
    addLancamentoComDDL,
    categorias,
    fornecedores,
    centrosCusto,
    condicoesPagamento,
    bancos,
    setCurrentView,
    showToast,
    selectedUnit,
    units,
    currentUser,
    isFinance,
    lancamentos,
    flushPersistence
  } = useApp();

  const pendingDocs = documentosOCR.filter((d) => d.status === 'PENDENTE_REVISAO');

  const currentDoc =
    pendingDocs.find((d) => d.id === selectedDocumentForReviewId) ||
    pendingDocs[0];

  const [fornecedor, setFornecedor] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [dataEmissao, setDataEmissao] = useState('');
  const [dataCompetencia, setDataCompetencia] = useState('');
  const [competenciaManual, setCompetenciaManual] = useState(false);
  const [valorTotal, setValorTotal] = useState('');
  const [categoria, setCategoria] = useState('');
  const [centroCusto, setCentroCusto] = useState('');
  const [parcelas, setParcelas] = useState<ParcelaEditavel[]>([]);
  const [differenceConfirmed, setDifferenceConfirmed] = useState(false);
  const [bancoId, setBancoId] = useState('');
  const [formaPagamento, setFormaPagamento] = useState<Lancamento['formaPagamento']>('BOLETO');
  const [parcelasCartao, setParcelasCartao] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [unidade, setUnidade] = useState('');
  const [sentido, setSentido] = useState<SentidoFinanceiro>('A_CONFIRMAR');
  const [impactoDRE, setImpactoDRE] = useState<ImpactoDRE>('A_CONFIRMAR');
  const [finalidade, setFinalidade] = useState<FinalidadeFinanceira>('A_CONFIRMAR');
  const [acaoFinanceira, setAcaoFinanceira] = useState<'A_CONFIRMAR' | 'CRIAR_NOVO' | 'VINCULAR_EXISTENTE' | 'SOMENTE_ARQUIVAR'>('CRIAR_NOVO');
  const [lancamentoSelecionadoId, setLancamentoSelecionadoId] = useState('');
  const [justificativaNovo, setJustificativaNovo] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const itensSort = useSortableData(currentDoc?.dadosExtraidos.itens || []);

  useEffect(() => {
    if (currentDoc) {
      const data = currentDoc.dadosExtraidos;
      const payable = payableDocumentTypes.includes(currentDoc.tipo);
      const extractedIssueDate = data.dataEmissao || (payable ? '' : new Date().toISOString().substring(0, 10));
      const extractedTotal = data.valorTotal > 0 ? String(data.valorTotal) : '';
      const automaticSchedule = data.parcelas?.length
        ? data.parcelas.map((row) => ({ ...row, valor: String(row.valor) }))
        : buildPaymentSchedule(data.dataEmissao, data.prazosPagamento || [], extractedTotal, data.dataVencimento);
      setParcelas(automaticSchedule.length ? automaticSchedule : [{
        dataVencimento: data.dataVencimento || '',
        valor: extractedTotal,
        numero: data.parcelaNumero,
        linhaDigitavel: data.linhaDigitavel
      }]);
      setDifferenceConfirmed(false);
      setFornecedor(currentDoc.dadosExtraidos.fornecedor || '');
      setCnpj(currentDoc.dadosExtraidos.cnpj || '');
      setDataEmissao(extractedIssueDate);
      setDataCompetencia(currentDoc.dadosExtraidos.dataCompetencia || extractedIssueDate);
      setCompetenciaManual(Boolean(data.dataCompetencia && data.dataCompetencia !== extractedIssueDate));
      setValorTotal(currentDoc.dadosExtraidos.valorTotal ? currentDoc.dadosExtraidos.valorTotal.toString() : '0');
      setCategoria(currentDoc.dadosExtraidos.categoria || 'Insumos Médicos & Estéticos');
      setCentroCusto(currentDoc.dadosExtraidos.centroCusto || 'Clínica / Atendimento');
      setObservacoes(currentDoc.dadosExtraidos.observacoes || '');
      setFormaPagamento(
        currentDoc.dadosExtraidos.formaPagamento ||
        (payable
          ? 'BOLETO'
          : currentDoc.dadosExtraidos.identificadorTransacao
            ? 'PIX'
            : 'TRANSFERENCIA')
      );
      setParcelasCartao(data.parcelasCartaoCredito?.toString() ?? '');
      setSentido(currentDoc.dadosExtraidos.sentidoSugerido || 'A_CONFIRMAR');
      setImpactoDRE(currentDoc.dadosExtraidos.impactoDRESugerido || 'A_CONFIRMAR');
      setFinalidade(currentDoc.dadosExtraidos.finalidadeSugerida || 'A_CONFIRMAR');
      setUnidade(isFinance && currentUser
        ? currentUser.unit
        : selectedUnit === 'Todas as Unidades'
          ? ''
          : selectedUnit);
      setAcaoFinanceira('CRIAR_NOVO');
      setLancamentoSelecionadoId('');
      setJustificativaNovo('');
    }
  }, [currentDoc?.id, currentDoc?.status, currentUser?.unit, isFinance, selectedUnit]);

  const unidadeLancamento = isFinance && currentUser ? currentUser.unit : unidade;
  const availableBanks = bancos.filter(
    (banco) => banco.ativo && bankBelongsToUnit(banco, unidadeLancamento, units) &&
      isPhysicalCashAccount(banco) === (formaPagamento === 'DINHEIRO')
  );

  useEffect(() => {
    if (!availableBanks.some((banco) => banco.id === bancoId)) {
      setBancoId(availableBanks[0]?.id || '');
    }
  }, [unidadeLancamento, bancos, units, bancoId, formaPagamento]);

  const financialMatches = useMemo(
    () => {
      if (!currentDoc) return [];
      const allowedLaunches = isFinance && currentUser
        ? lancamentos.filter((item) => item.unidade === currentUser.unit)
        : unidade
          ? lancamentos.filter((item) => item.unidade === unidade)
          : lancamentos;
      return findFinancialMatches(currentDoc, allowedLaunches);
    },
    [currentDoc, lancamentos, isFinance, currentUser, unidade]
  );
  const duplicateDocument = useMemo(
    () => currentDoc ? findDuplicateDocumentByHash(currentDoc, documentosOCR) : undefined,
    [currentDoc, documentosOCR]
  );

  useEffect(() => {
    if (!currentDoc) return;
    setAcaoFinanceira(financialMatches.length > 0 || duplicateDocument ? 'A_CONFIRMAR' : 'CRIAR_NOVO');
  }, [currentDoc?.id, financialMatches.length, duplicateDocument?.id]);

  useEffect(() => {
    if (impactoDRE !== 'RECEITA' && impactoDRE !== 'DESPESA') return;
    const categoryIsCompatible = categorias.some(
      (item) => item.ativa && categoryBelongsToUnit(item, unidadeLancamento, units) && item.tipo === impactoDRE && item.nome === categoria
    );
    if (!categoryIsCompatible) {
      setCategoria(categorias.find((item) => item.ativa && categoryBelongsToUnit(item, unidadeLancamento, units) && item.tipo === impactoDRE)?.nome || '');
    }
  }, [impactoDRE, categorias, categoria, unidadeLancamento, units]);

  useEffect(() => {
    const plan = categorias.find((item) => item.nome === categoria && item.ativa && categoryBelongsToUnit(item, unidadeLancamento, units));
    setCentroCusto(centrosCusto.find((item) => item.ativo && item.id === plan?.centroCustoId)?.nome || '');
  }, [categoria, categorias, centrosCusto, unidadeLancamento, units, currentDoc?.id]);

  const processing = documentosOCR.filter((doc) => doc.status === 'PROCESSANDO');
  if (!currentDoc && processing.length) return <section className="rounded-xl border bg-white p-6" role="status">
    <h2 className="font-bold">Documentos em leitura</h2>
    <p className="my-2 text-sm">O servidor recebeu os arquivos. A conferência ficará disponível aqui.</p>
    <ul className="list-disc pl-5 text-sm">{processing.map((doc) => <li key={doc.id}>{doc.nomeArquivo}</li>)}</ul>
  </section>;

  if (!currentDoc || currentDoc.status !== 'PENDENTE_REVISAO') {
    return (
      <div className="p-12 text-center bg-white rounded-xl border border-[#e5eeff] shadow-xs max-w-lg mx-auto my-10 space-y-4">
        <div className="w-16 h-16 bg-emerald-50 rounded-full flex items-center justify-center mx-auto text-emerald-600">
          <span className="material-symbols-outlined text-3xl">task_alt</span>
        </div>
        <div>
          <h3 className="text-lg font-bold text-[#0b1c30]">Fila de OCR Concluída!</h3>
          <p className="text-xs text-gray-500 mt-1">
            Nenhum documento pendente de revisão ou auditoria no momento.
          </p>
        </div>
        <div className="flex justify-center gap-3 pt-2">
          <button
            onClick={() => setCurrentView('inbox')}
            className="px-4 py-2 bg-[#131b2e] text-white text-xs font-bold rounded-lg hover:bg-[#0b1c30] transition"
          >
            Ir para Caixa de Entrada
          </button>
          <button
            onClick={() => setCurrentView('receitas')}
            className="px-4 py-2 border border-gray-300 text-gray-700 text-xs font-bold rounded-lg hover:bg-gray-50 transition"
          >
            Ver Lançamentos de Despesas
          </button>
        </div>
      </div>
    );
  }

  const referenceCents = centsFromAmount(valorTotal) ?? 0;
  const taxId = normalizeTaxId(cnpj);
  const completeTaxId = /^\d{11}$|^[\dA-Z]{12}\d{2}$/.test(taxId);
  const partyKind = impactoDRE === 'RECEITA' || (impactoDRE !== 'DESPESA' && sentido === 'ENTRADA') ? 'CLIENTE' : 'FORNECEDOR';
  const knownSide = impactoDRE === 'DESPESA' || impactoDRE === 'RECEITA' || sentido !== 'A_CONFIRMAR';
  const parties = fornecedores.filter((item) =>
    supplierBelongsToUnit(item, unidadeLancamento, units) && (
      !knownSide || (partyKind === 'CLIENTE' ? item.tipo === 'CLIENTE' : item.tipo !== 'CLIENTE')
    )
  );
  const normalizedPartyName = normalizeText(fornecedor);
  const partyMatches = completeTaxId
    ? parties.filter((item) => normalizeTaxId(item.cnpj) === taxId)
    : parties.filter((item) => normalizedPartyName && normalizeText(item.nome) === normalizedPartyName);
  const matchedParty = partyMatches.length === 1 ? partyMatches[0] : undefined;
  const partyStatus = !unidadeLancamento
    ? 'Selecione a unidade para verificar o cadastro.'
    : partyMatches.length > 1
      ? 'Mais de um cadastro corresponde ao documento. Confira a contraparte.'
      : matchedParty
        ? `${completeTaxId ? 'Cadastro encontrado' : 'Possível cadastro pelo nome'} · ${matchedParty.nome}${matchedParty.ativo ? '' : ' (inativo)'}`
        : 'Cadastro não encontrado nesta unidade. Confira os dados para cadastrar a contraparte.';
  const changeDirection = (direction: SentidoFinanceiro) => {
    setSentido(direction);
    const data = currentDoc.dadosExtraidos;
    if (direction === 'A_CONFIRMAR' || !['COMPROVANTE', 'RECIBO'].includes(currentDoc.tipo)) return;
    const partyName = direction === 'ENTRADA' ? data.pagador : data.recebedor;
    const partyTaxId = direction === 'ENTRADA' ? data.cpfCnpjPagador : data.cpfCnpjRecebedor;
    if (partyName) setFornecedor(partyName);
    if (partyTaxId || data.cpfCnpjPagador || data.cpfCnpjRecebedor) setCnpj(partyTaxId || '');
  };
  const isCredit = formaPagamento === 'CARTAO_CREDITO';
  const usesSchedule = formaPagamento === 'BOLETO' && payableDocumentTypes.includes(currentDoc.tipo);
  const allowMultiple = !currentDoc.totalEntidadesDocumento || Boolean(currentDoc.dadosExtraidos.parcelas?.length);
  const changeSchedule = (rows: ParcelaEditavel[]) => {
    setParcelas(rows);
    setDifferenceConfirmed(false);
  };
  const applyCondition = (terms: number[]) => {
    const calculated = buildPaymentSchedule(dataEmissao, terms, valorTotal);
    if (!calculated.length) {
      showToast('Informe a data de emissão antes de calcular os vencimentos.', 'error');
      return;
    }
    changeSchedule(calculated.length === parcelas.length
      ? calculated.map((row, index) => ({ ...parcelas[index], ...row }))
      : calculated);
  };
  const isPdfPreview = Boolean(currentDoc.previewUrl) && currentDoc.previewMimeType === 'application/pdf';
  const isImagePreview = Boolean(currentDoc.previewUrl) && (
    currentDoc.previewMimeType?.startsWith('image/') || !currentDoc.previewMimeType
  );

  const advanceToNextDoc = () => {
    const remaining = pendingDocs.filter((d) => d.id !== currentDoc.id);
    if (remaining.length > 0) {
      setSelectedDocumentForReviewId(remaining[0].id);
    } else {
      setSelectedDocumentForReviewId(null);
    }
  };

  const handleAprovar = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
    if (!dataEmissao || !dataCompetencia) {
      showToast('Informe emissão e competência antes de aprovar.', 'error');
      return;
    }
    if (!unidadeLancamento) {
      showToast('Informe a unidade responsável por esta movimentação.', 'error');
      return;
    }
    if (sentido === 'A_CONFIRMAR' || impactoDRE === 'A_CONFIRMAR' || finalidade === 'A_CONFIRMAR') {
      showToast('Confirme o sentido, o impacto no DRE e a finalidade financeira.', 'error');
      return;
    }
    const launchType = impactoDRE === 'RECEITA'
      ? 'RECEITA'
      : impactoDRE === 'DESPESA'
        ? 'DESPESA'
        : sentido === 'ENTRADA' ? 'RECEITA' : 'DESPESA';
    if (!categorias.some((item) => item.ativa && categoryBelongsToUnit(item, unidadeLancamento, units) && item.tipo === launchType && item.nome === categoria)) {
      showToast('Selecione uma categoria ativa compatível com o impacto no DRE.', 'error');
      return;
    }
    if (acaoFinanceira === 'CRIAR_NOVO' && !centroCusto) {
      showToast('Configure o centro de custo no plano de contas selecionado.', 'error'); return;
    }
    if (acaoFinanceira === 'A_CONFIRMAR') {
      showToast('Confirme se deseja vincular, registrar como novo ou somente arquivar.', 'error');
      return;
    }
    const banco = availableBanks.find((item) => item.id === bancoId);
    if (!banco) {
      showToast(`Cadastre ou selecione uma conta bancária para "${unidadeLancamento}".`, 'error');
      return;
    }

    const requiresJustification = Boolean(
      duplicateDocument || financialMatches.some((match) => match.nivel !== 'COINCIDENCIA_VALOR')
    );
    if (acaoFinanceira === 'CRIAR_NOVO' && requiresJustification && !justificativaNovo.trim()) {
      showToast('Explique por que este documento deve ser registrado como uma nova movimentação.', 'error');
      return;
    }

    const parcelasCartaoCredito = isCredit ? readCreditInstallments(parcelasCartao) : undefined;
    if (isCredit && parcelasCartao && !parcelasCartaoCredito) {
      showToast('Informe um número inteiro de parcelas maior que zero.', 'error');
      return;
    }
    const approvedSchedule = usesSchedule && acaoFinanceira === 'CRIAR_NOVO' ? readPaymentSchedule(parcelas) : null;
    if (usesSchedule && acaoFinanceira === 'CRIAR_NOVO' && !approvedSchedule) {
      showToast('Informe um vencimento válido e um valor maior que zero para cada boleto.', 'error');
      return;
    }
    const approvedCents = approvedSchedule ? paymentTotal(approvedSchedule) : referenceCents;
    if (approvedSchedule && referenceCents > 0 && approvedCents !== referenceCents && !differenceConfirmed) {
      showToast('Confirme a diferença entre o valor do documento e o total dos boletos.', 'error');
      return;
    }
    if (acaoFinanceira === 'CRIAR_NOVO' && approvedCents <= 0) {
      showToast('Informe um valor maior que zero antes de registrar o documento.', 'error');
      return;
    }
    const dataVencimento = approvedSchedule?.[0]?.dataVencimento || currentDoc.dadosExtraidos.dataVencimento || dataEmissao;
    const numVal = approvedCents / 100;
    const dadosFinais = {
      fornecedor,
      cnpj,
      dataEmissao,
      dataCompetencia,
      dataVencimento,
      valorTotal: numVal,
      categoria,
      centroCusto,
      observacoes: [observacoes, justificativaNovo].filter(Boolean).join(' | '),
      pagador: currentDoc.dadosExtraidos.pagador,
      recebedor: currentDoc.dadosExtraidos.recebedor,
      cpfCnpjPagador: currentDoc.dadosExtraidos.cpfCnpjPagador,
      cpfCnpjRecebedor: currentDoc.dadosExtraidos.cpfCnpjRecebedor,
      documentoNumero: currentDoc.dadosExtraidos.documentoNumero,
      linhaDigitavel: currentDoc.dadosExtraidos.linhaDigitavel,
      chaveDocumento: currentDoc.dadosExtraidos.chaveDocumento,
      identificadorTransacao: currentDoc.dadosExtraidos.identificadorTransacao,
      formaPagamento,
      parcelasCartaoCredito,
      sentidoSugerido: sentido,
      impactoDRESugerido: impactoDRE,
      finalidadeSugerida: finalidade,
      parcelaNumero: currentDoc.dadosExtraidos.parcelaNumero,
      parcelas: approvedSchedule ?? currentDoc.dadosExtraidos.parcelas,
      prazosPagamento: currentDoc.dadosExtraidos.prazosPagamento,
      paginaOrigem: currentDoc.dadosExtraidos.paginaOrigem,
      itens: currentDoc.dadosExtraidos.itens || []
    };

    if (acaoFinanceira === 'VINCULAR_EXISTENTE') {
      if (!lancamentoSelecionadoId) {
        showToast('Selecione o lançamento que será vinculado ao documento.', 'error');
        return;
      }
      const linked = conciliarDocumentoOCR(
        currentDoc.id,
        lancamentoSelecionadoId,
        dadosFinais,
        banco.id,
        justificativaNovo
      );
      if (!linked) return;
      const saved = await flushPersistence();
      showToast(
        saved
          ? 'Documento conciliado e salvo.'
          : 'A conciliação ainda não foi confirmada. Use “Tentar salvar” antes de sair.',
        saved ? 'success' : 'error'
      );
      if (saved) advanceToNextDoc();
      return;
    }

    if (acaoFinanceira === 'SOMENTE_ARQUIVAR') {
      aprovarDocumentoOCR(currentDoc.id, dadosFinais);
      const saved = await flushPersistence();
      showToast(
        saved
          ? 'Documento arquivado e salvo, sem gerar movimentação financeira.'
          : 'O documento ainda não foi confirmado. Use “Tentar salvar” antes de sair.',
        saved ? 'success' : 'error'
      );
      if (saved) advanceToNextDoc();
      return;
    }

    const isRealizedDocument = ['COMPROVANTE', 'RECIBO', 'EXTRATO'].includes(currentDoc.tipo);
    const baseLaunch = {
      descricao: `${currentDoc.nomeArquivo} - ${fornecedor}`,
      tipo: launchType as 'RECEITA' | 'DESPESA',
      categoria: categoria || (launchType === 'RECEITA' ? 'Procedimentos Estéticos' : 'Outras Despesas Operacionais'),
      centroCusto: centroCusto || 'Administrativo',
      valor: numVal,
      dataCompetencia,
      dataVencimento: dataVencimento || dataEmissao,
      dataPagamento: isRealizedDocument ? dataEmissao : undefined,
      status: isRealizedDocument ? 'PAGO' as const : 'PENDENTE' as const,
      fornecedorCliente: fornecedor || (launchType === 'RECEITA' ? 'Cliente Diverso' : 'Favorecido Diverso'),
      cpfCnpjContraparte: cnpj,
      bancoId: banco.id,
      contaBancaria: banco.banco,
      formaPagamento,
      parcelasCartaoCredito,
      unidade: unidadeLancamento,
      observacoes: dadosFinais.observacoes || `Processado via OCR V2 (${currentDoc.confiancaOCR}% confiança)`,
      comprovanteUrl: currentDoc.previewUrl,
      documentoRef: currentDoc.nomeArquivo,
      linhaDigitavel: currentDoc.dadosExtraidos.linhaDigitavel,
      chaveDocumento: currentDoc.dadosExtraidos.chaveDocumento,
      identificadorTransacao: currentDoc.dadosExtraidos.identificadorTransacao,
      impactoDRE: impactoDRE as Exclude<ImpactoDRE, 'A_CONFIRMAR'>,
      finalidadeFinanceira: finalidade as Exclude<FinalidadeFinanceira, 'A_CONFIRMAR'>,
      documentoConciliadoId: currentDoc.id,
      numeroParcela: currentDoc.totalEntidadesDocumento && currentDoc.entidadeNumero
        ? `${currentDoc.entidadeNumero}/${currentDoc.totalEntidadesDocumento}`
        : currentDoc.dadosExtraidos.parcelaNumero
    };

    const created = approvedSchedule
      ? addLancamentoComDDL(baseLaunch, dataEmissao, [], dataVencimento, { notify: false, parcelas: approvedSchedule })
      : addLancamento(baseLaunch);
    if (!created) return;
    aprovarDocumentoOCR(currentDoc.id, dadosFinais);

    const saved = await flushPersistence();
    showToast(
      saved
        ? approvedSchedule && approvedSchedule.length > 1
          ? `Documento aprovado e ${approvedSchedule.length} boletos salvos.`
          : 'Documento aprovado e lançamento financeiro salvos.'
        : 'A aprovação ainda não foi confirmada. Use “Tentar salvar” antes de sair.',
      saved ? 'success' : 'error'
    );
    if (saved) advanceToNextDoc();
    } finally {
      setIsSaving(false);
    }
  };

  const handleRejeitar = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      rejeitarDocumentoOCR(currentDoc.id);
      const saved = await flushPersistence();
      showToast(
        saved
          ? `Documento "${currentDoc.nomeArquivo}" rejeitado e retirado do GED.`
          : 'A rejeição ainda não foi confirmada. Use “Tentar salvar” antes de sair.',
        saved ? 'success' : 'error'
      );
      if (saved) advanceToNextDoc();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {processing.length > 0 && <p role="status" className="rounded-lg border bg-white p-3 text-sm">Em leitura: {processing.map(doc => doc.nomeArquivo).join(', ')}</p>}
      <div className="bg-white p-4 rounded-xl border border-[#e5eeff] shadow-xs flex flex-col sm:flex-row items-center gap-4 lg:gap-6">
        <div className="flex items-center gap-3 sm:max-w-[42%] sm:flex-none">
          <span className="material-symbols-outlined text-[#C5A059] text-2xl">rule</span>
          <div>
            <h2 className="text-base font-bold text-[#0b1c30]">
              Auditoria e Conferência OCR Lado a Lado
            </h2>
            <p className="text-xs text-gray-500">
              {currentDoc.totalEntidadesDocumento
                ? `${currentDoc.totalEntidadesDocumento} movimentações foram identificadas. Confirme cada uma individualmente.`
                : 'Confirme os dados, a natureza financeira e possíveis correspondências antes da aprovação.'}
            </p>
          </div>
        </div>

        {/* Document Selector Pills */}
        <div className="flex w-full min-w-0 items-center gap-2 overflow-x-auto pb-1 sm:flex-1">
          {pendingDocs.map((doc) => (
            <button
              key={doc.id}
              onClick={() => setSelectedDocumentForReviewId(doc.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                doc.id === currentDoc.id
                  ? 'bg-[#131b2e] text-white shadow-xs'
                  : 'bg-[#f8f9ff] text-gray-700 hover:bg-[#e5eeff]'
              }`}
            >
              <span className="material-symbols-outlined text-sm">
                {doc.status === 'APROVADO' ? 'check_circle' : 'pending'}
              </span>
              <span className="truncate max-w-[160px]">
                {doc.totalEntidadesDocumento && doc.entidadeNumero
                  ? `${doc.tipo} ${doc.entidadeNumero}/${doc.totalEntidadesDocumento}`
                  : doc.nomeArquivo}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Split View Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Image/PDF Viewer */}
        <div className="bg-white rounded-xl border border-[#e5eeff] p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between border-b border-gray-100 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-gray-500">visibility</span>
                <h3 className="text-xs font-bold text-[#0b1c30] uppercase tracking-wider">
                  Documento Original ({currentDoc.nomeArquivo})
                </h3>
              </div>

              <span className="text-[10px] font-bold text-[#775a19] bg-[#ffdea5] px-2 py-0.5 rounded">
                Score OCR: {currentDoc.confiancaOCR}% Confiança
              </span>
            </div>

            <div className="relative border border-gray-200 rounded-lg overflow-hidden bg-gray-100 min-h-[520px] flex items-center justify-center group">
              {isPdfPreview ? (
                <iframe
                  src={`${currentDoc.previewUrl}#view=FitH`}
                  title={`Visualização de ${currentDoc.nomeArquivo}`}
                  className="w-full h-[520px] bg-white border-0"
                />
              ) : isImagePreview ? (
                <img
                  src={currentDoc.previewUrl}
                  alt={currentDoc.nomeArquivo}
                  className="w-full h-[520px] object-contain object-top filter contrast-105 bg-white"
                />
              ) : (
                <div className="p-8 text-center text-gray-500">
                  <span className="material-symbols-outlined text-5xl text-gray-400">description</span>
                  <p className="text-xs font-bold mt-2">Pré-visualização não disponível para este formato.</p>
                  <p className="text-[11px] mt-1">Use “Abrir em Nova Aba” para acessar o documento original.</p>
                </div>
              )}
              {currentDoc.previewUrl && (
                <a
                  href={currentDoc.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="absolute z-10 top-3 right-3 px-3 py-1.5 bg-white/95 text-[#0b1c30] rounded-md text-xs font-bold shadow-lg flex items-center gap-1 border border-gray-200 hover:bg-white"
                >
                  <span className="material-symbols-outlined text-sm">open_in_new</span>
                  Abrir em Nova Aba
                </a>
              )}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-gray-100 text-[11px] text-gray-500 flex justify-between">
            <span>Formato: {currentDoc.tipo}</span>
            <span>Data Upload: {currentDoc.dataUpload}</span>
          </div>
        </div>

        {/* Right Column: Extracted Form Data for Review */}
        <div className="bg-white rounded-xl border border-[#e5eeff] p-5 shadow-xs flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#C5A059]">edit_note</span>
                <h3 className="text-xs font-bold text-[#0b1c30] uppercase tracking-wider">
                  Campos Extraídos pelo Motor OCR
                </h3>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                  currentDoc.status === 'APROVADO'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {currentDoc.status}
              </span>
            </div>

            {currentDoc.totalEntidadesDocumento && currentDoc.entidadeNumero && (
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900">
                <div>
                  <p className="text-xs font-bold">Movimentação {currentDoc.entidadeNumero} de {currentDoc.totalEntidadesDocumento}</p>
                  <p className="text-[10px] text-blue-700">
                    Página {currentDoc.dadosExtraidos.paginaOrigem || 'não identificada'} · aprovação individual
                  </p>
                </div>
                <span className="text-[10px] font-bold bg-white border border-blue-200 px-2 py-1 rounded">{currentDoc.tipo}</span>
              </div>
            )}

            <div className="bg-[#f8f9ff] border border-[#d3e4fe] p-3 rounded-lg space-y-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[#C5A059] text-lg">account_tree</span>
                <div>
                  <p className="text-xs font-bold text-[#0b1c30]">Classificação financeira</p>
                  <p className="text-[10px] text-gray-500">A sugestão do OCR só será aplicada depois da sua confirmação.</p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-gray-600 mb-1">Movimento</label>
                  <select value={sentido} onChange={(e) => changeDirection(e.target.value as SentidoFinanceiro)} className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-xs bg-white">
                    <option value="A_CONFIRMAR">Confirmar...</option>
                    <option value="ENTRADA">Entrada</option>
                    <option value="SAIDA">Saída</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-gray-600 mb-1">Impacto no DRE</label>
                  <select value={impactoDRE} onChange={(e) => setImpactoDRE(e.target.value as ImpactoDRE)} className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-xs bg-white">
                    <option value="A_CONFIRMAR">Confirmar...</option>
                    <option value="RECEITA">Receita</option>
                    <option value="DESPESA">Despesa</option>
                    <option value="NAO_AFETA">Não afeta o DRE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-gray-600 mb-1">Finalidade</label>
                  <select value={finalidade} onChange={(e) => setFinalidade(e.target.value as FinalidadeFinanceira)} className="w-full px-2.5 py-1.5 border border-gray-300 rounded-md text-xs bg-white">
                    <option value="A_CONFIRMAR">Confirmar...</option>
                    <option value="RECEBIMENTO_CLIENTE">Recebimento de cliente</option>
                    <option value="PAGAMENTO_FORNECEDOR">Pagamento de favorecido</option>
                    <option value="TRANSFERENCIA_INTERNA">Transferência interna</option>
                    <option value="EMPRESTIMO">Empréstimo</option>
                    <option value="APORTE_SOCIO">Aporte de sócio</option>
                    <option value="RETIRADA_SOCIO">Retirada de sócio</option>
                    <option value="ESTORNO_DEVOLUCAO">Estorno/devolução</option>
                    <option value="TARIFA_BANCARIA">Tarifa bancária</option>
                    <option value="ADIANTAMENTO_CLIENTE">Adiantamento de cliente</option>
                    <option value="OUTRO">Outro</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <div>
                <label htmlFor="ocr-unit" className="block text-[11px] font-semibold text-gray-700 mb-1">Unidade / Filial *</label>
                <select
                  id="ocr-unit"
                  value={unidade}
                  onChange={(e) => setUnidade(e.target.value)}
                  disabled={isFinance}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs bg-white font-semibold disabled:opacity-70"
                >
                  <option value="" disabled>Selecione a unidade...</option>
                  {units.filter((unit) => unit.ativa && unit.id !== 'all').map((unit) => (
                    <option key={unit.id} value={unit.nome}>{unit.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Conta bancária relacionada *</label>
                <select
                  value={bancoId}
                  onChange={(e) => setBancoId(e.target.value)}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs bg-white font-semibold"
                >
                  <option value="" disabled>Selecione a conta...</option>
                  {availableBanks.map((banco) => (
                    <option key={banco.id} value={banco.id}>{banco.banco} — {banco.unidade}</option>
                  ))}
                </select>
                {unidadeLancamento && availableBanks.length === 0 && (
                  <p className="text-[10px] text-rose-600 mt-1">Nenhuma conta ativa cadastrada para esta unidade.</p>
                )}
              </div>
              <div>
                <label htmlFor="ocr-forma-pagamento" className="block text-[11px] font-semibold text-gray-700 mb-1">Forma de pagamento *</label>
                <select
                  id="ocr-forma-pagamento"
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value as Lancamento['formaPagamento'])}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs bg-white font-semibold"
                >
                  <option value="PIX">PIX</option>
                  <option value="BOLETO">Boleto</option>
                  <option value="CARNE">Carnê</option>
                  <option value="CARTAO_CREDITO">Cartão de crédito</option>
                  <option value="CARTAO_DEBITO">Cartão de débito</option>
                  <option value="DINHEIRO">Dinheiro</option>
                  <option value="TRANSFERENCIA">Transferência</option>
                </select>
              </div>
              {isCredit && <CreditInstallmentsInput value={parcelasCartao} onChange={setParcelasCartao} />}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                  Contraparte / Cliente / Favorecido
                </label>
                <input
                  type="text"
                  value={fornecedor}
                  onChange={(e) => setFornecedor(e.target.value)}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs font-bold text-[#0b1c30] focus:ring-2 focus:ring-[#131b2e] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="ocr-tax-id" className="block text-[11px] font-semibold text-gray-700 mb-1">CPF/CNPJ da contraparte</label>
                <TaxIdInput
                  id="ocr-tax-id"
                  value={cnpj}
                  onValueChange={setCnpj}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs font-mono focus:ring-2 focus:ring-[#131b2e] focus:outline-none"
                />
              </div>
            </div>

            <div role="status" className={`rounded-lg border p-2.5 text-xs ${matchedParty?.ativo && completeTaxId
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-950'}`}>
              {!completeTaxId && <p>{cnpj ? 'CPF/CNPJ incompleto. Confira no documento.' : 'CPF/CNPJ não identificado no documento.'}</p>}
              <p>{partyStatus}</p>
              {matchedParty?.ativo && (fornecedor !== matchedParty.nome || (!completeTaxId && matchedParty.cnpj)) && (
                <button type="button" onClick={() => { setFornecedor(matchedParty.nome); setCnpj(matchedParty.cnpj || cnpj); }}
                  className="mt-1 min-h-8 rounded-md border border-current px-2 font-semibold">
                  Usar cadastro
                </button>
              )}
            </div>

            {(currentDoc.dadosExtraidos.pagador || currentDoc.dadosExtraidos.recebedor || currentDoc.dadosExtraidos.identificadorTransacao || currentDoc.dadosExtraidos.linhaDigitavel) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-gray-50 border border-gray-200 rounded-lg p-3 text-[10px]">
                {currentDoc.dadosExtraidos.pagador && <p><strong>Pagador:</strong> {currentDoc.dadosExtraidos.pagador}</p>}
                {currentDoc.dadosExtraidos.recebedor && <p><strong>Recebedor:</strong> {currentDoc.dadosExtraidos.recebedor}</p>}
                {currentDoc.dadosExtraidos.identificadorTransacao && <p className="break-all"><strong>ID da transação:</strong> {currentDoc.dadosExtraidos.identificadorTransacao}</p>}
                {currentDoc.dadosExtraidos.linhaDigitavel && <p className="break-all"><strong>Linha digitável:</strong> {currentDoc.dadosExtraidos.linhaDigitavel}</p>}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ocr-document-amount" className="block text-[11px] font-semibold text-gray-700 mb-1">{usesSchedule ? 'Valor do documento (R$)' : 'Valor Total (R$)'}</label>
                <MoneyInput
                  id="ocr-document-amount"
                  value={valorTotal}
                  onValueChange={(value) => { setValorTotal(value); setDifferenceConfirmed(false); }}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs font-black text-rose-700 focus:ring-2 focus:ring-[#131b2e] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="ocr-issue-date" className="block text-[11px] font-semibold text-gray-700 mb-1">Data de Emissão (Boleto/NF)</label>
                <CalendarInput
                  id="ocr-issue-date"
                  value={dataEmissao}
                  onValueChange={(value) => {
                    setDataEmissao(value);
                    if (value && !competenciaManual) setDataCompetencia(value);
                  }}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs font-semibold focus:ring-2 focus:ring-[#131b2e] focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3">
              <label htmlFor="ocr-competencia" className="block text-[11px] font-semibold text-sky-900 mb-1">
                Data de competência da DRE
              </label>
              <CalendarInput
                id="ocr-competencia"
                required
                value={dataCompetencia}
                onValueChange={(value) => { setDataCompetencia(value); setCompetenciaManual(value !== dataEmissao); }}
                className="w-full px-3 py-1.5 border border-sky-200 rounded-md text-xs font-semibold bg-white focus:ring-2 focus:ring-[#131b2e] focus:outline-none"
              />
              <p className="text-[10px] text-sky-800 mt-1">
                Por padrão usa a emissão, mas pode ser corrigida antes da aprovação.
              </p>
            </div>

            {usesSchedule && acaoFinanceira !== 'VINCULAR_EXISTENTE' && acaoFinanceira !== 'SOMENTE_ARQUIVAR' && (
              <div key={currentDoc.id}><OcrPaymentSchedule
                issueDate={dataEmissao}
                referenceCents={referenceCents}
                rows={parcelas}
                conditions={condicoesPagamento.filter((item) => item.ativa)}
                sourceTerms={currentDoc.dadosExtraidos.prazosPagamento || []}
                allowMultiple={allowMultiple}
                differenceConfirmed={differenceConfirmed}
                onConfirmDifference={setDifferenceConfirmed}
                onChange={changeSchedule}
                onApplyCondition={applyCondition}
              /></div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Categoria DRE</label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs focus:ring-2 focus:ring-[#131b2e] focus:outline-none bg-white font-semibold"
                >
                  {categorias
                    .filter((item) => item.ativa && categoryBelongsToUnit(item, unidadeLancamento, units) && (
                      impactoDRE === 'A_CONFIRMAR' ||
                      impactoDRE === 'NAO_AFETA' ||
                      item.tipo === impactoDRE
                    ))
                    .map((item) => (
                      <option key={item.id} value={item.nome}>{item.nome}</option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Centro de Custo</label>
                <input readOnly value={centroCusto} placeholder="Configure o centro de custo no plano"
                  className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs bg-gray-50 font-semibold" />

              </div>
            </div>

            {(duplicateDocument || financialMatches.length > 0) && (
              <div className="border border-amber-300 bg-amber-50 rounded-lg p-3 space-y-3">
                <div className="flex items-start gap-2">
                  <span className="material-symbols-outlined text-amber-700">rule_folder</span>
                  <div>
                    <p className="text-xs font-bold text-amber-950">Confirmação de possível correspondência</p>
                    <p className="text-[10px] text-amber-800">
                      Nenhuma vinculação será feita automaticamente. Valor igual, sozinho, é apenas coincidência.
                    </p>
                  </div>
                </div>

                {duplicateDocument && (
                  <div className="bg-white border border-rose-200 rounded p-2 text-[11px]">
                    <p className="font-bold text-rose-800">Arquivo idêntico já encontrado</p>
                    <p className="text-gray-600">{duplicateDocument.nomeArquivo} · status {duplicateDocument.status}</p>
                  </div>
                )}

                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {financialMatches.slice(0, 8).map((match) => (
                    <label key={match.lancamento.id} className="flex items-start gap-2 bg-white border border-amber-200 rounded p-2 cursor-pointer">
                      <input
                        type="radio"
                        name="financial-match"
                        checked={lancamentoSelecionadoId === match.lancamento.id}
                        onChange={() => {
                          setLancamentoSelecionadoId(match.lancamento.id);
                          setAcaoFinanceira('VINCULAR_EXISTENTE');
                        }}
                        className="mt-0.5"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="truncate text-[11px] text-[#0b1c30]">{match.lancamento.fornecedorCliente}</strong>
                          <span className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            match.nivel === 'DUPLICIDADE_FORTE'
                              ? 'bg-rose-100 text-rose-800'
                              : match.nivel === 'CORRESPONDENCIA_PROVAVEL'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-100 text-blue-800'
                          }`}>
                            {match.nivel === 'COINCIDENCIA_VALOR' ? 'VALOR IGUAL' : match.nivel.replaceAll('_', ' ')}
                          </span>
                        </span>
                        <span className="block text-[10px] text-gray-600">
                          R$ {match.lancamento.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} · {match.lancamento.dataVencimento} · {match.motivos.join(', ')}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  <button type="button" onClick={() => setAcaoFinanceira('VINCULAR_EXISTENTE')} disabled={!lancamentoSelecionadoId} className="px-2 py-1.5 rounded border border-emerald-300 bg-white text-emerald-800 text-[10px] font-bold disabled:opacity-40">Vincular selecionado</button>
                  <button type="button" onClick={() => setAcaoFinanceira('CRIAR_NOVO')} className="px-2 py-1.5 rounded border border-blue-300 bg-white text-blue-800 text-[10px] font-bold">Registrar como novo</button>
                  <button type="button" onClick={() => setAcaoFinanceira('SOMENTE_ARQUIVAR')} className="px-2 py-1.5 rounded border border-gray-300 bg-white text-gray-700 text-[10px] font-bold">Somente arquivar</button>
                </div>

                {acaoFinanceira === 'CRIAR_NOVO' && (duplicateDocument || financialMatches.some((match) => match.nivel !== 'COINCIDENCIA_VALOR')) && (
                  <div>
                    <label className="block text-[10px] font-bold text-amber-900 mb-1">Justificativa para registrar como novo *</label>
                    <input value={justificativaNovo} onChange={(e) => setJustificativaNovo(e.target.value)} className="w-full px-2.5 py-1.5 border border-amber-300 rounded text-xs bg-white" placeholder="Ex.: favorecido diferente; cobrança referente a outro serviço..." />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-gray-700 mb-1 flex flex-wrap items-center justify-between">
                <span>Observações / Notas da Auditoria OCR</span>
                <span className="text-[10px] text-gray-400 font-normal">Informações adicionais para o financeiro</span>
              </label>
              <textarea
                rows={2}
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Ex: Pagamento com 5% de desconto até dia 10; Autorizado por Dra. Mariana..."
                className="w-full px-3 py-1.5 border border-gray-300 rounded-md text-xs focus:ring-2 focus:ring-[#131b2e] focus:outline-none bg-white font-medium"
              />
            </div>

            {/* Extracted Items Table if present */}
            {currentDoc.dadosExtraidos.itens && currentDoc.dadosExtraidos.itens.length > 0 && (
              <div className="mt-3">
                <label className="block text-[11px] font-semibold text-gray-700 mb-1">Itens de Produto Extraídos</label>
                <div className="border border-gray-200 rounded-lg overflow-x-auto text-[11px]">
                  <table className="w-full text-left">
                    <thead className="bg-[#f8f9ff] text-gray-600 font-bold">
                      <tr>
                        <SortableTableHeader label="Item" sortKey="item" accessor={(item) => item.descricao} sortConfig={itensSort.sortConfig} onSort={itensSort.requestSort} className="p-2" />
                        <SortableTableHeader label="Qtd" sortKey="quantidade" accessor={(item) => item.quantidade} sortConfig={itensSort.sortConfig} onSort={itensSort.requestSort} className="p-2 text-center" />
                        <SortableTableHeader label="Unitário" sortKey="unitario" accessor={(item) => item.valorUnitario} sortConfig={itensSort.sortConfig} onSort={itensSort.requestSort} className="p-2 text-right" />
                        <SortableTableHeader label="Total" sortKey="total" accessor={(item) => item.valorTotal} sortConfig={itensSort.sortConfig} onSort={itensSort.requestSort} className="p-2 text-right" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {itensSort.sortedItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="p-2 text-gray-800">{item.descricao}</td>
                          <td className="p-2 text-center font-bold">{item.quantidade}</td>
                          <td className="p-2 text-right">R$ {item.valorUnitario.toFixed(2)}</td>
                          <td className="p-2 text-right font-bold text-[#0b1c30]">
                            R$ {item.valorTotal.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="mt-6 pt-4 border-t border-gray-100 flex flex-wrap items-center justify-between">
            <button
              onClick={handleRejeitar}
              disabled={isSaving}
              className="px-4 py-2 border border-rose-300 text-rose-700 rounded-md text-xs font-bold hover:bg-rose-50 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-base">cancel</span>
              Rejeitar Documento
            </button>

            <button
              onClick={handleAprovar}
              disabled={isSaving}
              className="px-6 py-2.5 bg-[#131b2e] text-white rounded-md text-xs font-bold hover:bg-[#0b1c30] disabled:bg-gray-400 disabled:cursor-not-allowed transition flex items-center gap-1.5 shadow-md"
            >
              <span className="material-symbols-outlined text-base">task_alt</span>
              {isSaving
                ? 'Confirmando...'
                : acaoFinanceira === 'A_CONFIRMAR'
                ? 'Confirme a ação financeira'
                : acaoFinanceira === 'VINCULAR_EXISTENTE'
                  ? 'Confirmar vínculo e conciliar'
                  : acaoFinanceira === 'SOMENTE_ARQUIVAR' || impactoDRE === 'NAO_AFETA'
                    ? 'Aprovar sem afetar o DRE'
                    : `Aprovar e registrar ${impactoDRE === 'RECEITA' ? 'receita' : 'despesa'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
