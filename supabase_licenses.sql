-- MakiPartner: Tabla de Licencias Segura (Supabase)
-- Ejecuta este script en el editor SQL de tu Supabase.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS licenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  license_key VARCHAR(255) UNIQUE NOT NULL,
  email VARCHAR(255) NOT NULL,
  plan VARCHAR(50) DEFAULT 'pro',       -- 'independiente', 'pro', 'empresarial'
  status VARCHAR(50) DEFAULT 'active',  -- 'active', 'revoked', 'expired'
  hardware_id VARCHAR(255) DEFAULT NULL, -- Se ancla en la primera activación
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  activated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
);

-- Índices de búsqueda rápida
CREATE INDEX IF NOT EXISTS idx_licenses_key ON licenses(license_key);
CREATE INDEX IF NOT EXISTS idx_licenses_email ON licenses(email);

-- Políticas de Seguridad de Fila (RLS)
ALTER TABLE licenses ENABLE ROW LEVEL SECURITY;

-- 1. Denegar acceso directo anónimo a la tabla completa.
-- Solo el backend seguro (Service Role / Webhooks de LemonSqueezy o Stripe) puede gestionar la tabla.
DROP POLICY IF EXISTS "Permitir lectura para validación" ON licenses;
DROP POLICY IF EXISTS "Permitir actualización de hardware_id al activar" ON licenses;
DROP POLICY IF EXISTS "Permitir inserción" ON licenses;

CREATE POLICY "Service Role gestiona todo"
  ON licenses
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. Función Segura RPC (Remote Procedure Call) para validación de clientes sin exponer la tabla:
CREATE OR REPLACE FUNCTION activate_license(p_license_key TEXT, p_hardware_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_license RECORD;
BEGIN
  -- Buscar la licencia
  SELECT * INTO v_license FROM licenses WHERE license_key = p_license_key;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Licencia no encontrada');
  END IF;

  IF v_license.status != 'active' THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Licencia revocada o inactiva');
  END IF;

  -- Si ya está anclada a otra máquina
  IF v_license.hardware_id IS NOT NULL AND v_license.hardware_id != p_hardware_id THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Licencia ya activada en otra computadora');
  END IF;

  -- Anclar a esta máquina si es la primera vez
  IF v_license.hardware_id IS NULL THEN
    UPDATE licenses 
    SET hardware_id = p_hardware_id, activated_at = NOW() 
    WHERE id = v_license.id;
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'plan', v_license.plan,
    'email', v_license.email
  );
END;
$$;
