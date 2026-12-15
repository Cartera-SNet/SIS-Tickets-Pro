-- Base para traer los activos fijos del otro software. Las tablas ya pueden existir
-- (se crearon a mano en Neon el 2026-12-15), por eso todo es «IF NOT EXISTS».

-- Empresas del software de activos fijos (origen)
CREATE TABLE IF NOT EXISTS af_empresa (
  id            INTEGER PRIMARY KEY,
  nombre        VARCHAR(200) NOT NULL,
  ips           VARCHAR(2) NOT NULL CHECK (ips IN ('SI', 'NO')),
  logo          VARCHAR(500),
  direccion     VARCHAR(300),
  ciudad        VARCHAR(120),
  telefono      VARCHAR(80),
  nit           VARCHAR(40),
  contacto      VARCHAR(160),
  estado        VARCHAR(40)
);

-- Homologación solo IPS = 'SI' hacia empresa/sede SIS-Tickets / Esculapio
CREATE TABLE IF NOT EXISTS af_empresa_homologacion (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  af_empresa_id         INTEGER NOT NULL UNIQUE REFERENCES af_empresa(id),
  codigo_homologacion   VARCHAR(40) NOT NULL UNIQUE,
  sede_sis_id           UUID NULL,
  codigo_esculapio      VARCHAR(80) NULL,
  activo                BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Activos fijos (origen API)
CREATE TABLE IF NOT EXISTS af_activo (
  id             BIGINT PRIMARY KEY,
  empresa_id     INTEGER REFERENCES af_empresa(id),
  numero_activo  VARCHAR(80) NOT NULL,
  sn             VARCHAR(120),
  modelo         VARCHAR(160),
  marca          VARCHAR(80),
  tipo           VARCHAR(80),
  descripcion    VARCHAR(160),
  ubicacion      VARCHAR(120),
  UNIQUE (empresa_id, numero_activo)
);

CREATE INDEX IF NOT EXISTS idx_af_activo_empresa ON af_activo(empresa_id);
CREATE INDEX IF NOT EXISTS idx_af_activo_sn ON af_activo(sn);
CREATE INDEX IF NOT EXISTS idx_af_homologacion_codigo ON af_empresa_homologacion(codigo_homologacion);
