-- NGO Management System — Database Schema
-- Run this file to create all tables: mysql -u root -p ngo_system < schema.sql

CREATE DATABASE IF NOT EXISTS ngo_system CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ngo_system;

-- -------------------------------------------------------
-- Users
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Users (
  user_id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name               VARCHAR(150) NOT NULL,
  email              VARCHAR(255) NOT NULL,
  password           VARCHAR(255) NOT NULL,
  role               ENUM('user','staff','admin','volunteer') NOT NULL DEFAULT 'user',
  email_verified     TINYINT(1)   NOT NULL DEFAULT 0,
  verification_token VARCHAR(128) NULL,
  token_expiry       DATETIME     NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_token (verification_token)
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- NGO
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS NGO (
  ngo_id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(200) NOT NULL,
  description TEXT,
  phone       VARCHAR(30),
  city        VARCHAR(100),
  status        ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  website       VARCHAR(255) NULL,
  contact_email VARCHAR(255) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (ngo_id),
  KEY idx_ngo_status (status)
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Staff  (one user → one NGO)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Staff (
  staff_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  ngo_id     INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (staff_id),
  UNIQUE KEY uq_staff_user (user_id),
  KEY idx_staff_ngo (ngo_id),
  CONSTRAINT fk_staff_user FOREIGN KEY (user_id) REFERENCES Users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_ngo  FOREIGN KEY (ngo_id)  REFERENCES NGO   (ngo_id)  ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Cause  (campaign / fund-raiser)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Cause (
  cause_id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ngo_id              INT UNSIGNED NOT NULL,
  title               VARCHAR(255) NOT NULL,
  description         TEXT,
  goal_amount         DECIMAL(14,2) NOT NULL DEFAULT 0,
  category            VARCHAR(100),
  start_date          DATE,
  end_date            DATE,
  status              ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_by_staff_id INT UNSIGNED,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (cause_id),
  KEY idx_cause_ngo    (ngo_id),
  KEY idx_cause_status (status),
  CONSTRAINT fk_cause_ngo   FOREIGN KEY (ngo_id) REFERENCES NGO (ngo_id) ON DELETE CASCADE,
  CONSTRAINT fk_cause_staff FOREIGN KEY (created_by_staff_id) REFERENCES Staff (staff_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Donation
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Donation (
  donation_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  amount         DECIMAL(14,2) NOT NULL,
  payment_method ENUM('online','physical') NOT NULL DEFAULT 'physical',
  donation_date  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (donation_id),
  KEY idx_donation_user (user_id),
  KEY idx_donation_date (donation_date),
  CONSTRAINT fk_donation_user FOREIGN KEY (user_id) REFERENCES Users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Donation_Cause  (one donation → one cause, amount split)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Donation_Cause (
  donation_id      INT UNSIGNED NOT NULL,
  cause_id         INT UNSIGNED NOT NULL,
  amount_allocated DECIMAL(14,2) NOT NULL,
  PRIMARY KEY (donation_id, cause_id),
  KEY idx_dc_cause (cause_id),
  CONSTRAINT fk_dc_donation FOREIGN KEY (donation_id) REFERENCES Donation (donation_id) ON DELETE CASCADE,
  CONSTRAINT fk_dc_cause    FOREIGN KEY (cause_id)    REFERENCES Cause    (cause_id)    ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Volunteer
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Volunteer (
  volunteer_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED NOT NULL,
  skill          TEXT,
  availability   VARCHAR(50),
  primary_ngo_id INT UNSIGNED,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (volunteer_id),
  UNIQUE KEY uq_volunteer_user (user_id),
  KEY idx_volunteer_ngo (primary_ngo_id),
  CONSTRAINT fk_volunteer_user FOREIGN KEY (user_id)        REFERENCES Users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_volunteer_ngo  FOREIGN KEY (primary_ngo_id) REFERENCES NGO   (ngo_id)  ON DELETE SET NULL
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Volunteer_NGO  (volunteer ↔ NGO many-to-many)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Volunteer_NGO (
  volunteer_id INT UNSIGNED NOT NULL,
  ngo_id       INT UNSIGNED NOT NULL,
  PRIMARY KEY (volunteer_id, ngo_id),
  KEY idx_vngo_ngo (ngo_id),
  CONSTRAINT fk_vngo_volunteer FOREIGN KEY (volunteer_id) REFERENCES Volunteer (volunteer_id) ON DELETE CASCADE,
  CONSTRAINT fk_vngo_ngo       FOREIGN KEY (ngo_id)       REFERENCES NGO       (ngo_id)       ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Event
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Event (
  event_id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  ngo_id              INT UNSIGNED NOT NULL,
  title               VARCHAR(255) NOT NULL,
  description         TEXT,
  location            VARCHAR(255),
  start_datetime      DATETIME,
  end_datetime        DATETIME,
  status              ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  created_by_staff_id INT UNSIGNED,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id),
  KEY idx_event_ngo    (ngo_id),
  KEY idx_event_status (status),
  KEY idx_event_start  (start_datetime),
  CONSTRAINT fk_event_ngo   FOREIGN KEY (ngo_id)              REFERENCES NGO   (ngo_id)  ON DELETE CASCADE,
  CONSTRAINT fk_event_staff FOREIGN KEY (created_by_staff_id) REFERENCES Staff (staff_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Volunteer_Event  (volunteer ↔ event assignment)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Volunteer_Event (
  event_id     INT UNSIGNED NOT NULL,
  volunteer_id INT UNSIGNED NOT NULL,
  task         VARCHAR(255) NOT NULL,
  shift        VARCHAR(100),
  assigned_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id, volunteer_id),
  KEY idx_ve_volunteer (volunteer_id),
  CONSTRAINT fk_ve_event     FOREIGN KEY (event_id)     REFERENCES Event     (event_id)     ON DELETE CASCADE,
  CONSTRAINT fk_ve_volunteer FOREIGN KEY (volunteer_id) REFERENCES Volunteer (volunteer_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Feedback
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Feedback (
  feedback_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  ngo_id      INT UNSIGNED NOT NULL,
  rating      TINYINT UNSIGNED NOT NULL CHECK (rating BETWEEN 1 AND 5),
  message     TEXT,
  timestamp   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (feedback_id),
  KEY idx_feedback_ngo  (ngo_id),
  KEY idx_feedback_user (user_id),
  CONSTRAINT fk_feedback_user FOREIGN KEY (user_id) REFERENCES Users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_feedback_ngo  FOREIGN KEY (ngo_id)  REFERENCES NGO   (ngo_id)  ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Staff_Activity  (server-side staff action log — replaces localStorage)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Staff_Activity (
  activity_id   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  staff_user_id INT UNSIGNED NOT NULL,
  action        VARCHAR(500) NOT NULL,
  logged_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (activity_id),
  KEY idx_sa_user (staff_user_id),
  KEY idx_sa_ts   (logged_at),
  CONSTRAINT fk_sa_user FOREIGN KEY (staff_user_id) REFERENCES Users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Audit_Log  (admin action log)
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS Audit_Log (
  log_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id  INT UNSIGNED,
  action    TEXT NOT NULL,
  timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (log_id),
  KEY idx_audit_admin (admin_id),
  KEY idx_audit_ts    (timestamp),
  CONSTRAINT fk_audit_admin FOREIGN KEY (admin_id) REFERENCES Users (user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -------------------------------------------------------
-- Migration: run these on an existing database (skip on fresh install)
-- -------------------------------------------------------
-- ALTER TABLE Users
--   ADD COLUMN IF NOT EXISTS email_verified     TINYINT(1)   NOT NULL DEFAULT 0,
--   ADD COLUMN IF NOT EXISTS verification_token VARCHAR(128) NULL,
--   ADD COLUMN IF NOT EXISTS token_expiry       DATETIME     NULL;
--
-- ALTER TABLE NGO
--   ADD COLUMN IF NOT EXISTS status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending';
--
-- -- Mark all existing users as already verified (they registered before this feature)
-- UPDATE Users SET email_verified = 1 WHERE email_verified = 0;
--
-- -- Mark all existing NGOs as approved (they were accepted before this feature)
-- UPDATE NGO SET status = 'approved' WHERE status = 'pending';
