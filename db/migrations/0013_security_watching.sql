INSERT INTO "monitors" ("workspace_id", "site_id", "kind", "next_at")
SELECT "workspace_id", "id", 'security', CURRENT_TIMESTAMP FROM "sites"
ON CONFLICT DO NOTHING;
