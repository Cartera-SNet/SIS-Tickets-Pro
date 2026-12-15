-- Los técnicos que quedaron sin ningún nivel pasan a tener N1, N2 y N3 (el administrador puede quitarles los que no correspondan).
INSERT INTO "usuarios_niveles_atencion" ("usuario_id", "nivel")
SELECT u."id", n.nivel
FROM "usuarios" u
CROSS JOIN (VALUES ('N1'::"NivelAtencion"), ('N2'::"NivelAtencion"), ('N3'::"NivelAtencion")) AS n(nivel)
WHERE u."rol" = 'TECNICO'
  AND u."deleted_at" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "usuarios_niveles_atencion" x WHERE x."usuario_id" = u."id")
ON CONFLICT DO NOTHING;
