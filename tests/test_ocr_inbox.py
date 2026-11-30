import unittest
from unittest.mock import MagicMock, patch
from backend import ocr_inbox
from backend.persistence import StoredFile


class DurableInboxTests(unittest.TestCase):
    def test_original_and_queue_are_written_in_same_transaction(self):
        cursor = MagicMock()
        stored = StoredFile("one", "recibo.jpg", "image/jpeg", 4, "digest")
        def save(name, mime, content, on_stored):
            on_stored(cursor, stored)
        with patch.object(ocr_inbox, "store_file", side_effect=save), patch.object(ocr_inbox, "put_entity") as put:
            key = ocr_inbox.receive("recibo.jpg", "image/jpeg", b"1234", {"id": "admin"})
        doc, audit = [args.args for args in put.call_args_list]
        self.assertEqual((doc[0], doc[1], doc[2]["id"], doc[2]["previewUrl"]), (cursor, "documentosOCR", key, "/api/files/one"))
        self.assertEqual((audit[0], audit[1], audit[2]["usuarioId"]), (cursor, "auditLogs", "admin"))

    def test_interrupted_or_unreadable_original_remains_reviewable_without_creating_expense(self):
        doc = {"id":"one", "status":"PROCESSANDO", "previewUrl":"/api/files/one","nomeArquivo":"doc.jpg"}
        with (patch.object(ocr_inbox, "transaction"), patch.object(ocr_inbox, "processing_doc", return_value=doc),
              patch.object(ocr_inbox,"fetch_file",return_value=None), patch.object(ocr_inbox,"put_entity") as put):
            ocr_inbox.process("one")
        self.assertEqual(put.call_count, 1)
        _, collection, result = put.call_args.args
        self.assertEqual((collection, result["status"], result["previewUrl"]), ("documentosOCR","PENDENTE_REVISAO","/api/files/one"))
