import unittest

from pydantic import ValidationError

from backend.state_models import ApplicationState
from backend.transaction_access import merge_user_state, visible_state


class PaymentRemindersAccessTests(unittest.TestCase):
    def setUp(self):
        self.admin = {"id": "admin", "role": "ADMIN"}
        self.units = [{"id": "rc", "nome": "Rio Claro", "ativa": True}]
        self.bill = {
            "id": "internet", "unidadeId": "rc", "descricao": "Internet",
            "primeiroVencimento": "2026-11-30", "valorCentavos": 12590,
        }
        self.payment = {
            "id": "internet:2026-11", "contaId": "internet", "competencia": "2026-11",
            "conferidoEm": "2026-11-30T14:00:00Z",
        }
        self.state = ApplicationState(
            units=self.units, contasFixas=[self.bill], pagamentosContasFixas=[self.payment],
            auditLogs=[{"id": "log", "usuarioId": "admin", "modulo": "Contas fixas"}],
        )

    def test_hides_and_preserves_admin_data_during_other_profiles_snapshot_saves(self):
        for role in ("FINANCE", "AUDITOR"):
            with self.subTest(role=role):
                user = {"id": "admin", "role": role, "unit": "Rio Claro"}
                scoped = visible_state(self.state, user)
                self.assertEqual((scoped.contasFixas, scoped.pagamentosContasFixas, scoped.auditLogs), ([], [], []))
                merged = merge_user_state(scoped, self.state, user)
                self.assertEqual(merged.contasFixas, self.state.contasFixas)
                self.assertEqual(merged.pagamentosContasFixas, self.state.pagamentosContasFixas)
                with self.assertRaises(PermissionError):
                    merge_user_state(self.state, self.state, user)
                if role == "FINANCE":
                    self.assertEqual(merged.auditLogs, self.state.auditLogs)

    def test_old_admin_snapshot_without_reminders_preserves_data(self):
        merged = merge_user_state(ApplicationState(units=self.units), self.state, self.admin)
        self.assertEqual(merged.contasFixas, self.state.contasFixas)
        self.assertEqual(merged.pagamentosContasFixas, self.state.pagamentosContasFixas)

    def test_rejects_nonexistent_clinic_invalid_competence_and_changing_a_paid_schedule(self):
        for invalid_bill in (
            {"id": "other", "unidadeId": "missing"},
            {"primeiroVencimento": "2026-11-29"},
        ):
            incoming = ApplicationState(units=self.units, contasFixas=[{**self.bill, **invalid_bill}])
            with self.subTest(invalid_bill=invalid_bill), self.assertRaises(ValueError):
                merge_user_state(incoming, self.state, self.admin)
        incoming = ApplicationState(units=self.units, contasFixas=[self.bill], pagamentosContasFixas=[{
            **self.payment, "id": "internet:2026-10", "competencia": "2026-10",
        }])
        with self.assertRaises(ValueError):
            merge_user_state(incoming, self.state, self.admin)

    def test_rejects_impossible_date_and_mismatched_month_id(self):
        with self.assertRaises(ValidationError):
            ApplicationState(contasFixas=[{**self.bill, "primeiroVencimento": "2026-11-31"}])
        with self.assertRaises(ValidationError):
            ApplicationState(pagamentosContasFixas=[{**self.payment, "id": "internet:2026-12"}])
