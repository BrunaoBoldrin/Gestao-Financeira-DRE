import unittest

from backend.state_models import ApplicationState
from backend.transaction_access import merge_user_state, visible_state


class CardSalesTests(unittest.TestCase):
    def setUp(self):
        self.admin = {"id": "admin", "role": "ADMIN"}
        self.finance = {"id": "finance", "role": "FINANCE", "unit": "Rio Claro"}
        self.rule = {
            "id": "rule", "unidadeId": "rc", "maquininha": "Cielo", "forma": "CARTAO_CREDITO",
            "parcelas": 3, "taxaPontosBase": 375, "prazoDias": 30, "repasse": "MENSAL",
        }
        self.state = ApplicationState(
            units=[{"id": "rc", "nome": "Rio Claro", "ativa": True}, {"id": "pira", "nome": "Piracicaba", "ativa": True}],
            regrasMaquininha=[self.rule, {**self.rule, "id": "rule-other", "unidadeId": "pira"}],
        )

    def test_finance_can_use_own_clinic_rates_but_cannot_change_them(self):
        scoped = visible_state(self.state, self.finance)
        self.assertEqual([item.id for item in scoped.regrasMaquininha], ["rule"])
        self.assertEqual(merge_user_state(scoped, self.state, self.finance).regrasMaquininha, self.state.regrasMaquininha)
        scoped.regrasMaquininha.clear()
        with self.assertRaises(PermissionError):
            merge_user_state(scoped, self.state, self.finance)
        old_client = ApplicationState(units=self.state.units)
        self.assertEqual(merge_user_state(old_client, self.state, self.admin).regrasMaquininha, self.state.regrasMaquininha)

    def test_automatic_fee_must_match_gross_amount(self):
        sale = {
            "id": "sale", "tipo": "RECEITA", "status": "PENDENTE", "valor": 100.01,
            "formaPagamento": "CARTAO_CREDITO", "unidade": "Rio Claro", "parcelasCartaoCredito": 3,
            "vendaCartao": {"maquininha": "Cielo", "taxaPontosBase": 375, "repasses": [
                {"brutoCentavos": 10001, "taxaCentavos": 375, "previstoEm": "2026-12-30"},
            ]},
        }
        incoming = ApplicationState(lancamentos=[sale])
        self.assertEqual(merge_user_state(incoming, self.state, self.admin).lancamentos[0]["vendaCartao"], sale["vendaCartao"])
        incoming.lancamentos[0]["vendaCartao"]["repasses"][0]["taxaCentavos"] = 374
        with self.assertRaises(ValueError):
            merge_user_state(incoming, self.state, self.admin)
