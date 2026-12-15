from __future__ import annotations

import json

from app.services.generation import NOT_FOUND_ANSWER
from tests.conftest import FakeLLMClient, build_minimal_pdf


def _parse_sse(raw_text: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in raw_text.strip().split("\n\n"):
        if not block.strip():
            continue
        event_name = ""
        data_line = ""
        for line in block.splitlines():
            if line.startswith("event: "):
                event_name = line[len("event: ") :].strip()
            elif line.startswith("data: "):
                data_line = line[len("data: ") :].strip()
        if event_name and data_line:
            events.append((event_name, json.loads(data_line)))
    return events


def test_health_never_exposes_api_key(client, test_settings) -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["vector_store_ready"] is True
    assert body["model"] == test_settings.llm_model
    assert test_settings.gemini_api_key not in res.text


def test_upload_list_duplicate_and_delete_lifecycle(client) -> None:
    pdf_bytes = build_minimal_pdf(
        ["Aurora server supports zero-downtime rolling upgrades and automated snapshots."]
    )
    up1 = client.post(
        "/api/documents",
        files=[("files", ("guide.pdf", pdf_bytes, "application/pdf"))],
    )
    assert up1.status_code == 200
    results1 = up1.json()["results"]
    assert len(results1) == 1
    assert results1[0]["status"] == "ready"
    doc_id = results1[0]["document"]["id"]
    assert results1[0]["document"]["page_count"] == 1

    # Duplicate upload returns duplicate and does not add a second document
    up2 = client.post(
        "/api/documents",
        files=[("files", ("guide_duplicate.pdf", pdf_bytes, "application/pdf"))],
    )
    assert up2.status_code == 200
    assert up2.json()["results"][0]["status"] == "duplicate"

    listed = client.get("/api/documents")
    assert listed.status_code == 200
    assert len(listed.json()["documents"]) == 1

    # Delete removes document and chunks
    deleted = client.delete(f"/api/documents/{doc_id}")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert deleted.json()["removed_chunks"] >= 1

    listed_after = client.get("/api/documents")
    assert listed_after.json()["documents"] == []

    missing = client.delete(f"/api/documents/{doc_id}")
    assert missing.status_code == 404
    assert "error" in missing.json()


def test_upload_rejects_oversize_and_wrong_type_files(client, test_settings) -> None:
    oversize_data = b"a" * (test_settings.max_file_size_bytes + 10)
    res_big = client.post(
        "/api/documents",
        files=[("files", ("huge.txt", oversize_data, "text/plain"))],
    )
    assert res_big.status_code == 413
    assert res_big.json()["error"]["message"]

    res_wrong = client.post(
        "/api/documents",
        files=[("files", ("malware.exe", b"MZ...", "application/octet-stream"))],
    )
    assert res_wrong.status_code == 415
    assert "Unsupported file type" in res_wrong.json()["error"]["message"]

    # Spoofed PDF extension with non-PDF bytes
    res_spoof = client.post(
        "/api/documents",
        files=[("files", ("fake.pdf", b"not actually a pdf", "application/pdf"))],
    )
    assert res_spoof.status_code == 415


def test_chat_streams_sources_tokens_and_done(client, fake_llm: FakeLLMClient) -> None:
    content = b"Kubernetes readiness probes check pod health before routing traffic."
    up = client.post(
        "/api/documents",
        files=[("files", ("k8s.md", content, "text/markdown"))],
    )
    assert up.status_code == 200

    res = client.post(
        "/api/chat",
        json={"message": "What do Kubernetes readiness probes check?", "history": []},
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse(res.text)
    assert events[0][0] == "sources"
    assert len(events[0][1]["sources"]) >= 1
    assert events[0][1]["sources"][0]["filename"] == "k8s.md"

    tokens = [payload["token"] for name, payload in events if name == "token"]
    assert "".join(tokens) == "Based on the document [1], everything works."
    assert events[-1][0] == "done"
    assert len(fake_llm.calls) == 1


def test_chat_skips_llm_when_strict_and_nothing_passes_threshold(
    test_settings,
    fake_embeddings,
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    strict_settings = test_settings.model_copy(update={"allow_general_knowledge": False})
    strict_llm = FakeLLMClient()
    app = create_app(strict_settings, embeddings=fake_embeddings, llm_client=strict_llm)
    with TestClient(app) as tc:
        up = tc.post(
            "/api/documents",
            files=[
                ("files", ("postgres.txt", b"PostgreSQL vacuuming reclaims storage.", "text/plain"))
            ],
        )
        assert up.status_code == 200

        res = tc.post(
            "/api/chat",
            json={"message": "What is the recipe for chocolate souffle?", "history": []},
        )
        assert res.status_code == 200
        events = _parse_sse(res.text)

        assert events[0] == ("sources", {"sources": []})
        assert events[1] == ("token", {"token": NOT_FOUND_ANSWER})
        assert events[2] == ("done", {"grounded": False})
        assert strict_llm.calls == []


def test_chat_answers_outside_documents_when_general_knowledge_enabled(
    client, fake_llm: FakeLLMClient
) -> None:
    content = b"PostgreSQL vacuuming reclaims storage occupied by dead tuples."
    up = client.post(
        "/api/documents",
        files=[("files", ("postgres.txt", content, "text/plain"))],
    )
    assert up.status_code == 200

    res = client.post(
        "/api/chat",
        json={"message": "What is the recipe for chocolate souffle?", "history": []},
    )
    assert res.status_code == 200
    events = _parse_sse(res.text)

    assert events[0] == ("sources", {"sources": []})
    assert len(fake_llm.calls) == 1
    assert fake_llm.calls[0]["sources"] == []
    assert events[-1] == ("done", {"grounded": False})


def test_chat_handles_mid_stream_error_and_rate_limit(
    test_settings,
    fake_embeddings,
) -> None:
    from fastapi.testclient import TestClient

    from app.main import create_app

    failing_llm = FakeLLMClient(fail_mid_stream=True)
    app = create_app(test_settings, embeddings=fake_embeddings, llm_client=failing_llm)
    with TestClient(app) as tc:
        tc.post(
            "/api/documents",
            files=[("files", ("notes.txt", b"Rate limits protect backend uptime.", "text/plain"))],
        )

        # First request hits simulated mid-stream LLM error
        r1 = tc.post("/api/chat", json={"message": "How do rate limits help?", "history": []})
        assert r1.status_code == 200
        events = _parse_sse(r1.text)
        assert any(name == "error" for name, _ in events)

        # Exhaust remaining rate limit (limit is 5 in test_settings)
        for _ in range(4):
            r = tc.post("/api/chat", json={"message": "Rate limits", "history": []})
            assert r.status_code == 200

        blocked = tc.post("/api/chat", json={"message": "Rate limits", "history": []})
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"
        assert "Retry-After" in blocked.headers


def test_document_preview_and_scoped_chat_and_controls(client, fake_llm: FakeLLMClient) -> None:
    up_a = client.post(
        "/api/documents",
        files=[("files", ("alpha.txt", b"Quantum cryptography photonic lattice.", "text/plain"))],
    )
    up_b = client.post(
        "/api/documents",
        files=[("files", ("beta.txt", b"Beta invoices are net fifteen days.", "text/plain"))],
    )
    assert up_a.status_code == 200
    assert up_b.status_code == 200
    doc_a_id = up_a.json()["results"][0]["document"]["id"]
    doc_b_id = up_b.json()["results"][0]["document"]["id"]

    # Preview returns extracted chunks and 404 on missing document
    preview = client.get(f"/api/documents/{doc_b_id}/preview")
    assert preview.status_code == 200
    preview_body = preview.json()
    assert preview_body["document"]["filename"] == "beta.txt"
    assert preview_body["total_chunks"] >= 1
    assert "net fifteen days" in preview_body["chunks"][0]["text"]

    assert client.get("/api/documents/nonexistent-id/preview").status_code == 404

    # Scoped chat to doc A must not return doc B passages, and strict mode skips LLM
    res_scoped_a = client.post(
        "/api/chat",
        json={
            "message": "What are Beta billing invoices?",
            "history": [],
            "document_ids": [doc_a_id],
            "mode": "strict",
        },
    )
    assert res_scoped_a.status_code == 200
    events_a = _parse_sse(res_scoped_a.text)
    assert events_a[0] == ("sources", {"sources": []})
    assert events_a[1] == ("token", {"token": NOT_FOUND_ANSWER})
    assert fake_llm.calls == []

    # Scoped chat to doc B with concise detail returns doc B source and forwards detail_level
    res_scoped_b = client.post(
        "/api/chat",
        json={
            "message": "What are Beta billing invoices?",
            "history": [],
            "document_ids": [doc_b_id],
            "mode": "strict",
            "detail_level": "concise",
        },
    )
    assert res_scoped_b.status_code == 200
    events_b = _parse_sse(res_scoped_b.text)
    assert len(events_b[0][1]["sources"]) >= 1
    assert events_b[0][1]["sources"][0]["filename"] == "beta.txt"
    assert fake_llm.calls[-1]["detail_level"] == "concise"
