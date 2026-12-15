-- Empresas IPS=SI del Excel de activos fijos + códigos de homologación.
-- Idempotente: ON CONFLICT no duplica si ya existen.

INSERT INTO af_empresa (id, nombre, ips) VALUES
  (1,  'Campbell 30', 'SI'),
  (2,  'Campbell Soledad', 'SI'),
  (3,  'Campbell Malambo', 'SI'),
  (5,  'Sanithelp S.A.S', 'SI'),
  (16, 'Clinica la Cordialidad S.A.S', 'SI'),
  (17, 'Juan Gabriel Reatiga Aguilar', 'SI'),
  (21, 'Inversiones Medicas Baru S.a.s.', 'SI'),
  (26, 'Centro Medico Y De Rehabilitacion Bahia S A S', 'SI'),
  (28, 'Red De Urgencias De La Costa S.a.s.', 'SI'),
  (29, 'Movid Ips S A S', 'SI'),
  (37, 'Jose Mejía', 'SI'),
  (38, 'Centro de Diagnostico e Imágenes Bahia S.A.S', 'SI')
ON CONFLICT (id) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  ips = EXCLUDED.ips;

INSERT INTO af_empresa_homologacion (af_empresa_id, codigo_homologacion)
SELECT v.af_empresa_id, v.codigo_homologacion
FROM (VALUES
  (1,  'AF-IPS-01'),
  (2,  'AF-IPS-02'),
  (3,  'AF-IPS-03'),
  (5,  'AF-IPS-05'),
  (16, 'AF-IPS-16'),
  (17, 'AF-IPS-17'),
  (21, 'AF-IPS-21'),
  (26, 'AF-IPS-26'),
  (28, 'AF-IPS-28'),
  (29, 'AF-IPS-29'),
  (37, 'AF-IPS-37'),
  (38, 'AF-IPS-38')
) AS v(af_empresa_id, codigo_homologacion)
WHERE NOT EXISTS (
  SELECT 1 FROM af_empresa_homologacion h WHERE h.af_empresa_id = v.af_empresa_id
);
