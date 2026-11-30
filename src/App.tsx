import React, { useEffect, useMemo, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { canAccessView, ROLE_DEFAULT_VIEW } from './config/accessControl';
import { ClinicFilter } from './components/common/ClinicFilter';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { MobileNavigation } from './components/layout/MobileNavigation';
import type { TipoLancamento } from './types';
import { usePwaInstall } from './hooks/usePwaInstall';
import { AuthScreen } from './components/auth/AuthScreen';
import { paymentsDueToday, todayInBrazil } from './utils/paymentReminders';

// Modals
import { NovoLancamentoModal } from './components/modals/NovoLancamentoModal';
import { UploadOCRModal } from './components/modals/UploadOCRModal';

// Views
import { OverviewView } from './components/views/OverviewView';
import { InboxView } from './components/views/InboxView';
import { PendingReviewView } from './components/views/PendingReviewView';
import { ReceitasView } from './components/views/ReceitasView';
import { CaixaFisicoView } from './components/views/CaixaFisicoView';
import { LembretesPagamentoView } from './components/views/LembretesPagamentoView';
import { FluxoCaixaView } from './components/views/FluxoCaixaView';
import { RelatoriosView } from './components/views/RelatoriosView';
import { DREGerencialView } from './components/views/DREGerencialView';
import { PontoEquilibrioView } from './components/views/PontoEquilibrioView';
import { DocumentosView } from './components/views/DocumentosView';
import { FechamentoMensalView } from './components/views/FechamentoMensalView';
import { CadastrosView } from './components/views/CadastrosView';
import { ImportExcelView } from './components/views/ImportExcelView';
import { AutomacoesView } from './components/views/AutomacoesView';
import { HistoricoAuditoriaView } from './components/views/HistoricoAuditoriaView';
import { UsuariosPermissoesView } from './components/views/UsuariosPermissoesView';
import { ConfiguracoesGeraisView } from './components/views/ConfiguracoesGeraisView';

const MainAppContent: React.FC = () => {
  const {
    currentView, setCurrentView, currentUser, persistenceStatus, persistenceMessage, retryPersistence,
    contasFixas, pagamentosContasFixas, lancamentos, units,
  } = useApp();

  const pwaInstall = usePwaInstall();
  const [newTransaction, setNewTransaction] = useState<TipoLancamento | null>(null);
  const [isUploadOCROpen, setIsUploadOCROpen] = useState(false);
  const [today, setToday] = useState(() => todayInBrazil());
  const isAdmin = currentUser?.role === 'ADMIN';
  const due = useMemo(() => isAdmin
    ? paymentsDueToday(contasFixas, pagamentosContasFixas, lancamentos, units, today) : null,
  [isAdmin, contasFixas, pagamentosContasFixas, lancamentos, units, today]);

  useEffect(() => {
    setNewTransaction(null);
    setIsUploadOCROpen(false);
  }, [currentUser?.id]);

  useEffect(() => { window.scrollTo(0, 0); }, [currentView, currentUser?.id]);

  useEffect(() => {
    if (!isAdmin) return;
    const refresh = () => setToday(todayInBrazil());
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [isAdmin, currentUser?.id]);

  if (!currentUser) {
    return <AuthScreen />;
  }

  const renderActiveView = () => {
    const allowedView = canAccessView(currentUser.role, currentView)
      ? currentView
      : ROLE_DEFAULT_VIEW[currentUser.role];

    switch (allowedView) {
      case 'overview':
        return <OverviewView />;
      case 'inbox':
        return <InboxView onOpenUploadModal={() => setIsUploadOCROpen(true)} />;
      case 'pending_review':
        return <PendingReviewView />;
      case 'receitas':
        return <ReceitasView onOpenNovoLancamentoModal={() => setNewTransaction('DESPESA')} />;
      case 'despesas':
        return <ReceitasView onOpenNovoLancamentoModal={() => setNewTransaction('DESPESA')} />;
      case 'caixa_fisico':
        return <CaixaFisicoView />;
      case 'lembretes_pagamento':
        return due && <LembretesPagamentoView today={today} due={due} />;
      case 'fluxo_caixa':
        return <FluxoCaixaView />;
      case 'relatorios': return <RelatoriosView />;
      case 'dre':
        return <DREGerencialView />;
      case 'ponto_equilibrio':
        return <PontoEquilibrioView />;
      case 'documentos':
        return <DocumentosView />;
      case 'fechamento':
        return <FechamentoMensalView />;
      case 'cadastros':
        return <CadastrosView />;
      case 'import_excel':
        return <ImportExcelView />;
      case 'automacoes':
        return <AutomacoesView />;
      case 'historico':
        return <HistoricoAuditoriaView />;
      case 'usuarios':
        return <UsuariosPermissoesView />;
      case 'configuracoes':
        return <ConfiguracoesGeraisView pwaInstall={pwaInstall} />;
      default:
        return <OverviewView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9ff] text-[#0b1c30] flex font-sans antialiased selection:bg-[#ffdea5] selection:text-[#775a19]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
      {/* Header */}
      <Header
        onOpenNovoLancamentoModal={() => setNewTransaction('DESPESA')}
        onOpenUploadModal={() => setIsUploadOCROpen(true)}
      />

      {persistenceStatus === 'LOCAL_DEMO' && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-[11px] font-semibold text-amber-900 text-center">
          {persistenceMessage}
        </div>
      )}
      {(persistenceStatus === 'ERROR' || persistenceStatus === 'CONFLICT') && (
        <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-[11px] font-semibold text-rose-900 flex items-center justify-center gap-3">
          <span>{persistenceMessage}</span>
          <button onClick={retryPersistence} className="underline font-black">Recarregar</button>
        </div>
      )}

      <div className="flex min-w-0 flex-1">


        {/* Main View Area */}
        <main className="app-main mx-auto w-full min-w-0 max-w-[1600px] flex-1">
          {due && currentView !== 'lembretes_pagamento' && (due.fixed.length > 0 || due.boletos.length > 0) && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
              <div role="status">
                <p className="text-sm font-bold">Pagamentos com vencimento hoje</p>
                <p className="mt-0.5 text-xs">
                  {due.fixed.length} {due.fixed.length === 1 ? 'conta fixa' : 'contas fixas'} · {due.boletos.length} {due.boletos.length === 1 ? 'boleto' : 'boletos'}
                </p>
              </div>
              <button type="button" onClick={() => setCurrentView('lembretes_pagamento')}
                className="min-h-10 rounded-lg bg-amber-950 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-900">
                Ver pendências
              </button>
            </div>
          )}
          {['receitas', 'despesas', 'relatorios', 'cadastros'].includes(currentView) && <ClinicFilter />}
          {renderActiveView()}
        </main>
      </div>

      </div>
      {/* Modals */}
      <MobileNavigation onOpenNew={setNewTransaction} onOpenUpload={() => setIsUploadOCROpen(true)} />
      {newTransaction && <NovoLancamentoModal
        isOpen
        tipoInicial={newTransaction}
        onClose={() => setNewTransaction(null)}
      />}

      <UploadOCRModal
        isOpen={isUploadOCROpen}
        onClose={() => setIsUploadOCROpen(false)}
      />

    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainAppContent />
    </AppProvider>
  );
}
