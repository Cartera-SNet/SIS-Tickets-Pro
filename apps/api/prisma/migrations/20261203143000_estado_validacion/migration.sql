-- Estado de validación previa al cierre (confirmación del solicitante / cierre en 24 h).
ALTER TYPE "EstadoTicket" ADD VALUE IF NOT EXISTS 'VALIDACION';
