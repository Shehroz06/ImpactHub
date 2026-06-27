-- ImpactHub — Database Migration
-- Run this on an EXISTING ngo_system database (do NOT run on a fresh install — use schema.sql instead)
-- Compatible with MySQL 8.0+
--
-- Usage: mysql -u root -p ngo_system < migration.sql

USE ngo_system;

DELIMITER //

DROP PROCEDURE IF EXISTS impacthub_migrate //

CREATE PROCEDURE impacthub_migrate()
BEGIN
  -- Users: email_verified
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND COLUMN_NAME = 'email_verified'
  ) THEN
    ALTER TABLE Users ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0;
    SELECT 'Added Users.email_verified' AS migration;
  END IF;

  -- Users: verification_token
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND COLUMN_NAME = 'verification_token'
  ) THEN
    ALTER TABLE Users ADD COLUMN verification_token VARCHAR(128) NULL;
    ALTER TABLE Users ADD INDEX idx_users_token (verification_token);
    SELECT 'Added Users.verification_token' AS migration;
  END IF;

  -- Users: token_expiry
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Users' AND COLUMN_NAME = 'token_expiry'
  ) THEN
    ALTER TABLE Users ADD COLUMN token_expiry DATETIME NULL;
    SELECT 'Added Users.token_expiry' AS migration;
  END IF;

  -- NGO: status
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'NGO' AND COLUMN_NAME = 'status'
  ) THEN
    ALTER TABLE NGO ADD COLUMN status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending';
    ALTER TABLE NGO ADD INDEX idx_ngo_status (status);
    SELECT 'Added NGO.status' AS migration;
  END IF;

  -- NGO: website
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'NGO' AND COLUMN_NAME = 'website'
  ) THEN
    ALTER TABLE NGO ADD COLUMN website VARCHAR(255) NULL;
    SELECT 'Added NGO.website' AS migration;
  END IF;

  -- NGO: contact_email
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'NGO' AND COLUMN_NAME = 'contact_email'
  ) THEN
    ALTER TABLE NGO ADD COLUMN contact_email VARCHAR(255) NULL;
    SELECT 'Added NGO.contact_email' AS migration;
  END IF;

  -- Mark all pre-existing users as already verified (they registered before this feature)
  UPDATE Users SET email_verified = 1 WHERE email_verified = 0;
  SELECT CONCAT('Marked ', ROW_COUNT(), ' existing users as verified') AS migration;

  -- Mark all pre-existing NGOs as approved (they predate the approval flow)
  UPDATE NGO SET status = 'approved' WHERE status = 'pending';
  SELECT CONCAT('Marked ', ROW_COUNT(), ' existing NGOs as approved') AS migration;
END //

DELIMITER ;

CALL impacthub_migrate();
DROP PROCEDURE impacthub_migrate;

SELECT 'Migration complete.' AS result;
