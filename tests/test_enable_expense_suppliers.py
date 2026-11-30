import unittest
from unittest.mock import patch

from backend.enable_expense_suppliers import _changes, enable_expense_suppliers_on_deploy


class EnableExpenseSuppliersTests(unittest.TestCase):
    def test_only_expense_suppliers_are_enabled_for_all_current_active_clinics(self):
        units = [{"id": "all"}, {"id": "rc", "ativa": True}, {"id": "pira", "ativa": True}, {"id": "old", "ativa": False}]
        suppliers = [
            ("limited", {"id": "limited", "tipo": "FORNECEDOR", "unidadeIds": ["rc"], "ativo": True, "planoContaId": "plan"}),
            ("inactive", {"id": "inactive", "ativo": False}),
            ("client", {"id": "client", "tipo": "CLIENTE", "unidadeIds": ["rc"], "ativo": False}),
            ("already", {"id": "already", "unidadeIds": ["rc", "pira"], "ativo": True}),
        ]
        clinics, count, changed = _changes(units, suppliers)
        self.assertEqual((clinics, count), (["pira", "rc"], 3))
        self.assertEqual(changed, [
            ("limited", {**suppliers[0][1], "unidadeIds": clinics}),
            ("inactive", {"id": "inactive", "ativo": True, "unidadeIds": clinics}),
        ])

    def test_only_runs_on_the_requested_service(self):
        with (patch.dict("os.environ", {"RENDER_SERVICE_ID": "preview"}),
                patch("backend.enable_expense_suppliers.ensure_schema") as ensure):
            enable_expense_suppliers_on_deploy()
            ensure.assert_not_called()
