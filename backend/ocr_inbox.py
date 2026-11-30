"""Persist originals and review items together, before starting recognition."""
import logging
import os
import threading
import uuid
from datetime import datetime, timezone

from psycopg2.extras import RealDictCursor

from .database import transaction
from .encryption import decrypt_json, encrypt_json
from .ocr_service import analyze_document, OCRProcessingError
from .persistence import fetch_file, store_file

logger = logging.getLogger("uvicorn.error")
worker_slot = threading.Lock()


def lock_state(cursor):
    cursor.execute("SELECT revision FROM application_state_meta WHERE singleton FOR UPDATE")


def bump(cursor):
    cursor.execute("UPDATE application_state_meta SET revision=revision+1, updated_at=NOW() WHERE singleton")


def read_entity(row):
    return decrypt_json(bytes(row["payload_nonce"]), bytes(row["payload_ciphertext"]),
                        f"app_entities:{row['collection']}:{row['entity_id']}", row["key_version"])


def put_entity(cursor, collection, item):
    key = item["id"]
    encrypted = encrypt_json(item, f"app_entities:{collection}:{key}")
    cursor.execute("""INSERT INTO app_entities(collection,entity_id,payload_nonce,payload_ciphertext,key_version,position)
                      VALUES (%s,%s,%s,%s,%s,COALESCE((SELECT min(position)-1 FROM app_entities WHERE collection=%s),0))
                      ON CONFLICT (collection,entity_id) DO UPDATE SET payload_nonce=excluded.payload_nonce,
                      payload_ciphertext=excluded.payload_ciphertext,key_version=excluded.key_version,updated_at=NOW()""",
                   (collection, key, *encrypted, collection))


def empty_fields(note=""):
    return dict(fornecedor="", cnpj="", dataEmissao="", dataVencimento="", valorTotal=0,
                categoria="", centroCusto="", observacoes=note)


def receive(file_name, mime, content, user):
    key = f"ocr-{uuid.uuid4()}"
    now = datetime.now(timezone.utc).isoformat()

    def attach(cursor, stored):
        lock_state(cursor)
        put_entity(cursor, "documentosOCR", dict(
            id=key, nomeArquivo=file_name, tamanho=f"{round(len(content)/1024)} KB", tipo="OUTRO",
            status="PROCESSANDO", confiancaOCR=0, dataUpload=now, dadosExtraidos=empty_fields(),
            previewUrl=f"/api/files/{stored.id}", previewMimeType=mime, hashArquivo=stored.sha256))
        put_entity(cursor, "auditLogs", dict(id=f"log-{uuid.uuid4()}", dataHora=now, usuarioId=user["id"],
                   usuario=user.get("name", ""), acao="CRIACAO", modulo="Documentos OCR",
                   descricao=f'Enviou "{file_name}" para conferência', ip=""))
        bump(cursor)

    store_file(file_name, mime, content, on_stored=attach)
    return key


def processing_doc(cursor, key):
    cursor.execute("SELECT * FROM app_entities WHERE collection='documentosOCR' AND entity_id=%s", (key,))
    row = cursor.fetchone()
    doc = read_entity(row) if row else None
    return doc if doc and doc.get("status") == "PROCESSANDO" else None


def process(key):
    # Large photos are processed sequentially on the Render instance.
    with worker_slot:
        with transaction() as conn, conn.cursor(cursor_factory=RealDictCursor) as cursor:
            doc = processing_doc(cursor, key)
        if not doc:
            return
        manual = {**doc, "status": "PENDENTE_REVISAO", "confiancaOCR": 0}
        try:
            stored, content = fetch_file(doc["previewUrl"].rsplit("/", 1)[-1]) or (None, None)
            if not stored:
                raise OCRProcessingError("Original indisponível. Confira o documento manualmente.")
            result = analyze_document(content, stored.mime_type, doc["nomeArquivo"],
                                      max_pages=int(os.getenv("OCR_MAX_PAGES", "5")))
            entities = result.get("entidadesFinanceiras") or []
            entities = entities if len(entities) > 1 else [result]
            docs = []
            for n, fields in enumerate(entities, 1):
                data = serialize_financial_data(fields)
                kind = fields.get("tipo") or result["tipo"]
                counterparty = (data["pagador"] if data["sentidoSugerido"] == "ENTRADA" else
                                data["recebedor"] if kind in ("RECIBO", "COMPROVANTE") and data["sentidoSugerido"] == "SAIDA" else "")
                data["fornecedor"] = counterparty or data["fornecedor"] or data["recebedor"] or data["pagador"]
                item = {**manual, "tipo": kind, "dadosExtraidos": data, "confiancaOCR": result["confiancaOCR"]}
                if len(entities) > 1:
                    item.update(id=key if n == 1 else f"{key}-entidade-{n}", entidadeNumero=n,
                                totalEntidadesDocumento=len(entities), documentoOrigemId=key)
                docs.append(item)
        except Exception as exc:
            reason = str(exc) if isinstance(exc, OCRProcessingError) else "A leitura automática foi interrompida."
            docs = [{**manual, "dadosExtraidos": empty_fields(f"OCR não concluído: {reason}")}]

        with transaction() as conn, conn.cursor(cursor_factory=RealDictCursor) as cursor:
            lock_state(cursor)
            if not processing_doc(cursor, key):
                return
            cursor.execute("SELECT * FROM app_entities WHERE collection='regrasAutomacao' ORDER BY position")
            rules = [read_entity(row) for row in cursor.fetchall()]
            for item in docs:
                data = item["dadosExtraidos"]
                text = " ".join(str(data.get(k) or "") for k in ("fornecedor","pagador","recebedor","observacoes")).casefold()
                for rule in rules:
                    keyword = (rule.get("palavraChave") or "").strip().casefold()
                    if rule.get("ativa") and keyword and keyword in text:
                        data.update(categoria=rule["categoriaDestino"], centroCusto=rule["centroCustoDestino"])
                        break
                put_entity(cursor, "documentosOCR", item)
            bump(cursor)
        logger.info("OCR concluído: %d pendência(s), leitura automática=%s", len(docs), bool(docs[0]["confiancaOCR"]))


def serialize_financial_data(data: dict) -> dict:
    return {
        "fornecedor": data.get("fornecedor", ""),
        "cnpj": data.get("cnpj", ""),
        "dataEmissao": data.get("dataEmissao", ""),
        "dataVencimento": data.get("dataVencimento", ""),
        "parcelas": data.get("parcelas", []),
        "prazosPagamento": data.get("prazosPagamento", []),
        "valorTotal": data.get("valorTotal", 0),
        "categoria": data.get("categoria", "Despesas Operacionais"),
        "centroCusto": data.get("centroCusto", "Administrativo"),
        "linhaDigitavel": data.get("linhaDigitavel", ""),
        "chaveDocumento": data.get("chaveDocumento", ""),
        "identificadorTransacao": data.get("identificadorTransacao", ""),
        "formaPagamento": data.get("formaPagamento", "TRANSFERENCIA"),
        "documentoNumero": data.get("documentoNumero", ""),
        "pagador": data.get("pagador", ""),
        "recebedor": data.get("recebedor", ""),
        "cpfCnpjPagador": data.get("cpfCnpjPagador", ""),
        "cpfCnpjRecebedor": data.get("cpfCnpjRecebedor", ""),
        "sentidoSugerido": data.get("sentidoSugerido", "A_CONFIRMAR"),
        "impactoDRESugerido": data.get("impactoDRESugerido", "A_CONFIRMAR"),
        "finalidadeSugerida": data.get("finalidadeSugerida", "A_CONFIRMAR"),
        "parcelaNumero": data.get("parcelaNumero", ""),
        "paginaOrigem": data.get("paginaOrigem"),
        "observacoes": data.get("observacoes", ""),
        "itens": data.get("itens", []),
    }



def resume_inbox():
    """Reconnect legacy placeholders using an unambiguous original; resume accepted jobs."""
    from .database import database_configured, ensure_schema
    if not database_configured():
        return []
    ensure_schema()
    jobs = []
    with transaction() as conn, conn.cursor(cursor_factory=RealDictCursor) as cursor:
        lock_state(cursor)
        cursor.execute("SELECT * FROM app_entities WHERE collection='documentosOCR'")
        documents = [read_entity(row) for row in cursor.fetchall()]
        waiting = [d for d in documents if d["status"] == "PROCESSANDO"]
        cursor.execute("SELECT 1 FROM schema_migrations WHERE version=5")
        incident = not cursor.fetchone() and os.getenv("RENDER_SERVICE_ID") == "srv-d9qt4d6417fc73847uu0"
        if not waiting and not incident:
            return []
        originals = []
        if incident or any(not d.get("previewUrl") for d in waiting):
            cursor.execute("SELECT id::text, size_bytes, sha256, created_at, metadata_nonce, metadata_ciphertext, key_version FROM document_files")
            for row in cursor.fetchall():
                meta = decrypt_json(bytes(row["metadata_nonce"]), bytes(row["metadata_ciphertext"]),
                                    f"document_files:metadata:{row['id']}", row["key_version"])
                originals.append(dict(**meta, url=f"/api/files/{row['id']}", digest=row["sha256"],
                                      size=row["size_bytes"], created=row["created_at"]))
        if incident:
            # Inspect only the attachment in the reported POST /api/files window.
            evidence = [f for f in originals if f["size"] == 1281566 and
                        f["created"].strftime("%Y-%m-%d %H:%M:%S") == "2026-11-30 17:14:34"]
            for f in evidence:
                cursor.execute("SELECT * FROM app_entities WHERE collection='lancamentos'")
                linked = [t for t in map(read_entity, cursor.fetchall()) if t.get("comprovanteUrl") == f["url"] or t.get("documentoRef") == f["url"]]
                logger.info("Conferência do anexo 30/11: %s lançamento(s) vinculado(s); tipo/vencimento/status=%s",
                            len(linked), [(t.get("tipo"), t.get("dataVencimento"), t.get("status")) for t in linked])
                if not linked and not any(d.get("previewUrl") == f["url"] for d in documents):
                    waiting.append(dict(id=f"ocr-{uuid.uuid4()}", nomeArquivo=f["file_name"], tamanho=f"{round(f['size']/1024)} KB",
                                     dataUpload=f["created"].isoformat(), dadosExtraidos=empty_fields(), tipo="OUTRO", confiancaOCR=0,
                                     status="PROCESSANDO", previewUrl=f["url"], previewMimeType=f["mime_type"], hashArquivo=f["digest"]))
            cursor.execute("INSERT INTO schema_migrations(version) VALUES(5)")
        for d in waiting:
            if not d.get("previewUrl"):
                matches = [f for f in originals if f["file_name"] == d["nomeArquivo"] and
                           f"{int(f['size']/1024+0.5)} KB" == d["tamanho"]]
                if len(matches) == 1:
                    f = matches[0]
                    d.update(previewUrl=f["url"], previewMimeType=f["mime_type"], hashArquivo=f["digest"])
            if d.get("previewUrl") and not d.get("retomado"):
                d["retomado"] = True
                jobs.append(d["id"])
            else:
                d.update(status="PENDENTE_REVISAO", dadosExtraidos=empty_fields("Leitura interrompida. Confira os dados manualmente."))
            put_entity(cursor, "documentosOCR", d)
        if waiting:
            bump(cursor)
        logger.info("Recuperação OCR: %d originais na fila, %d encaminhados à conferência manual.", len(jobs), len(waiting)-len(jobs))
    return jobs
