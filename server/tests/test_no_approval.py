"""Account approval was removed: new and legacy 'pending' students can use the app."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import security  # noqa: E402
from app.routers import auth as auth_mod  # noqa: E402


def student(status="pending"):
    return {"id": "u1", "email": "s@example.invalid", "full_name": "S", "role": "student",
            "approval_status": status, "approved_at": None, "is_frozen": 0}


class NoApprovalTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        app.include_router(auth_mod.router, prefix="/api/v1")
        router_prefix = auth_mod.router.prefix

        @app.get("/protected")
        def protected(user=Depends(security.get_current_user)):
            return {"id": user["id"]}

        @app.get("/optional")
        def optional(user=Depends(security.get_optional_current_user)):
            return {"id": user["id"] if user else None}

        self.client = TestClient(app)
        self.prefix = "/api/v1" + router_prefix
        self.h = {"Authorization": "Bearer tok"}

    def session(self, user):
        return patch.object(security.cache_service, "get_session", return_value=user)

    def test_legacy_pending_user_is_allowed(self):
        with self.session(student("pending")):
            self.assertEqual(self.client.get("/protected", headers=self.h).status_code, 200)
            self.assertEqual(self.client.get("/optional", headers=self.h).json(), {"id": "u1"})
            r = self.client.get(self.prefix + "/me", headers=self.h)
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["user"]["approvalStatus"], "approved")

    def test_register_creates_approved_user_usable_immediately(self):
        rows = [None, student("approved")]
        executed = []

        def fetch_one(sql, params=(), **kw):
            return rows.pop(0) if rows else student("approved")

        def execute(sql, params=(), **kw):
            executed.append(sql)

        with patch.object(auth_mod.db, "fetch_one", side_effect=fetch_one), \
             patch.object(auth_mod.db, "execute", side_effect=execute), \
             patch.object(auth_mod, "create_session", return_value="tok"):
            r = self.client.post(self.prefix + "/register", json={
                "email": "new@example.invalid", "password": "password123", "name": "New"})
        self.assertEqual(r.status_code, 200, r.text)
        insert = next(s for s in executed if "INSERT INTO users" in s)
        self.assertIn("'approved'", insert)
        self.assertIn("approved_at", insert)
        with self.session(student("approved")):
            self.assertEqual(self.client.get("/protected", headers=self.h).status_code, 200)
            self.assertEqual(self.client.get(self.prefix + "/me", headers=self.h).status_code, 200)

    def test_accounts_list_admin_only(self):
        from datetime import datetime
        admin = student("approved"); admin["role"] = "admin"
        row = student("pending"); row["created_at"] = datetime(2026, 1, 2, 3, 4, 5)
        with self.session(admin), patch.object(auth_mod.db, "fetch_all", return_value=[row]):
            r = self.client.get(self.prefix + "/accounts", headers=self.h)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(r.json()["data"][0]["createdAt"], "2026-01-02T03:04:05")
        with self.session(student("approved")):
            self.assertEqual(self.client.get(self.prefix + "/accounts", headers=self.h).status_code, 403)

    def test_frozen_user_still_blocked(self):
        u = student("approved"); u["is_frozen"] = 1
        with self.session(u):
            self.assertEqual(self.client.get("/protected", headers=self.h).status_code, 403)

    def test_approval_requests_routes_removed(self):
        for method in ("get", "put", "delete"):
            r = getattr(self.client, method)(self.prefix + "/approval-requests/u1", headers=self.h)
            self.assertIn(r.status_code, (404, 405))
        self.assertIn(self.client.get(self.prefix + "/approval-requests", headers=self.h).status_code, (404, 405))


if __name__ == "__main__":
    unittest.main()
