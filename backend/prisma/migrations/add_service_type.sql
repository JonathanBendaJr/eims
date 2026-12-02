-- Add serviceType column to service_configurations
-- Allows web services to have a specific sub-type label (REST_API, WEB_APPLICATION, etc.)
ALTER TABLE service_configurations ADD serviceType NVARCHAR(50) NULL;
UPDATE service_configurations SET serviceType = 'WEB_SERVICE' WHERE serviceType IS NULL;
