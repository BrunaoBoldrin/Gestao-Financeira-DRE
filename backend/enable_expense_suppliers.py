"""One-time activation of the current expense suppliers in all active clinics."""
import logging
import os

from psycopg2.extras import RealDictCursor

from .database import ensure_schema, transaction
from .encryption import decrypt_json, encrypt_json


MIGRATION_VERSION = 4
SERVICE_ID = "srv-d9qt4d6417fc73847uu0"
logger = logging.getLogger("uvicorn.error")


def _changes(units: list[dict], suppliers: list[tuple[str, dict]]) -> tuple[list[str], int, list[tuple[str, dict]]]:
    unit_ids = sorted({unit["id"] for unit in units if unit.get("id") and unit["id"] != "all" and unit.get("ativa") is not False})
    expenses = [(identifier, supplier) for identifier, supplier in suppliers if supplier.get("tipo") != "CLIENTE"]
    updates = []
    for identifier, supplier in expenses:
        registered = supplier.get("unidadeIds")
        if supplier.get("ativo") is True and isinstance(registered, list) and set(registered) == set(unit_ids):
            continue
        updates.append((identifier, {**supplier, "ativo": True, "unidadeIds": unit_ids}))
    return unit_ids, len(expenses), updates


def enable_expense_suppliers_on_deploy() -> None:
    if os.getenv("RENDER_SERVICE_ID") != SERVICE_ID:
        return
    ensure_schema()
    with transaction() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute("SELECT revision FROM application_state_meta WHERE singleton = TRUE FOR UPDATE")
            cursor.execute("SELECT 1 FROM schema_migrations WHERE version = %s", (MIGRATION_VERSION,))
            if cursor.fetchone():
                return
            cursor.execute(
                """SELECT collection, entity_id, payload_nonce, payload_ciphertext, key_version
                   FROM app_entities WHERE collection IN ('units', 'fornecedores')"""
            )
            units, suppliers = [], []
            for row in cursor.fetchall():
                identifier = row["entity_id"]
                collection = row["collection"]
                payload = decrypt_json(bytes(row["payload_nonce"]), bytes(row["payload_ciphertext"]),
                                       f"app_entities:{collection}:{identifier}", row["key_version"])
                if collection == "units":
                    units.append(payload)
                else:
                    suppliers.append((identifier, payload))
            unit_ids, count, updates = _changes(units, suppliers)
            if not unit_ids:
                raise ValueError("Nenhuma clínica ativa encontrada para vincular os favorecidos.")
            for identifier, payload in updates:
                nonce, ciphertext, key_version = encrypt_json(payload, f"app_entities:fornecedores:{identifier}")
                cursor.execute(
                    """UPDATE app_entities SET payload_nonce = %s, payload_ciphertext = %s, key_version = %s, updated_at = NOW()
                       WHERE collection = 'fornecedores' AND entity_id = %s""",
                    (nonce, ciphertext, key_version, identifier),
                )
            if updates:
                cursor.execute(
                    "UPDATE application_state_meta SET revision = revision + 1, updated_at = NOW() WHERE singleton = TRUE"
                )
            cursor.execute("INSERT INTO schema_migrations (version) VALUES (%s)", (MIGRATION_VERSION,))
    logger.info("Favorecidos: %s habilitados em %s clínicas ativas (%s cadastros atualizados).", count, len(unit_ids), len(updates))
