-- Payment API Client — full schema (idempotent).
-- Apply with:  mysql -u root -p api_client < src/schema.sql
-- (For a fresh database, CREATE DATABASE api_client first.)

-- ------------------------------- projects -------------------------------
CREATE TABLE IF NOT EXISTS `projects` (
  `id` varchar(50) NOT NULL,
  `uuid` char(36) NOT NULL,
  `name` varchar(255) NOT NULL,
  `path` text NOT NULL,
  `default_branch` varchar(100) DEFAULT NULL,
  `base_url` varchar(255) DEFAULT 'http://127.0.0.1:8001',
  `docs_url` text,
  `docs_currencies` json DEFAULT NULL,
  `docs_notes` json DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `project_branches` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `type` varchar(50) NOT NULL,
  `branch_name` varchar(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  UNIQUE KEY `project_id` (`project_id`,`type`),
  CONSTRAINT `project_branches_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------- merchants ------------------------------
CREATE TABLE IF NOT EXISTS `merchants` (
  `id` varchar(50) NOT NULL,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `name` varchar(255) NOT NULL,
  `api_key` text NOT NULL,
  `secret_key` text NOT NULL,
  `merchant_code` varchar(100) NOT NULL,
  `currency` varchar(20) DEFAULT NULL,
  `is_active` tinyint(1) DEFAULT '1',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  KEY `project_id` (`project_id`),
  CONSTRAINT `merchants_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------- currency configs ---------------------------
CREATE TABLE IF NOT EXISTS `currency_configs` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `currency_code` varchar(10) NOT NULL,
  `required_fields` json DEFAULT NULL,
  `optional_fields` json DEFAULT NULL,
  `response_fields` json DEFAULT NULL,
  `notes` text,
  `field_validation` json DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  UNIQUE KEY `uniq_project_currency` (`project_id`,`currency_code`),
  CONSTRAINT `currency_configs_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------- endpoints ------------------------------
CREATE TABLE IF NOT EXISTS `endpoints` (
  `id` varchar(100) NOT NULL,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `name` varchar(255) NOT NULL,
  `method` varchar(10) NOT NULL,
  `path` text NOT NULL,
  `use_key_param` tinyint(1) DEFAULT '0',
  `has_currency_config` tinyint(1) DEFAULT '0',
  `has_response_fields` tinyint(1) DEFAULT '0',
  `currency_params` json DEFAULT NULL,
  `docs_url` text,
  `sort_order` int DEFAULT '0',
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  KEY `project_id` (`project_id`),
  CONSTRAINT `endpoints_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `endpoint_params` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `endpoint_id` varchar(100) NOT NULL,
  `name` varchar(100) NOT NULL,
  `label` varchar(255) DEFAULT NULL,
  `param_type` varchar(50) DEFAULT 'string',
  `description` text,
  `placeholder` varchar(255) DEFAULT NULL,
  `is_required` tinyint(1) DEFAULT '1',
  `is_credential` tinyint(1) DEFAULT '0',
  `is_auto` tinyint(1) DEFAULT '0',
  `auto_type` varchar(50) DEFAULT NULL,
  `fixed_value` varchar(255) DEFAULT NULL,
  `is_selector` tinyint(1) DEFAULT '0',
  `is_readonly` tinyint(1) DEFAULT '0',
  `input_type` varchar(50) DEFAULT NULL,
  `options` json DEFAULT NULL,
  `validation` json DEFAULT NULL,
  `sort_order` int DEFAULT '0',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  UNIQUE KEY `endpoint_id` (`endpoint_id`,`name`),
  CONSTRAINT `endpoint_params_ibfk_1` FOREIGN KEY (`endpoint_id`) REFERENCES `endpoints` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------- request history ---------------------------
-- kind: 'encrypted' (normal project flow) | 'custom' (playground)
CREATE TABLE IF NOT EXISTS `request_history` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `merchant_id` varchar(50) DEFAULT NULL,
  `endpoint_id` varchar(100) NOT NULL,
  `endpoint_name` varchar(255) DEFAULT NULL,
  `kind` varchar(20) NOT NULL DEFAULT 'encrypted',
  `success` tinyint(1) NOT NULL DEFAULT '0',
  `raw_params` text,
  `encrypted_key` text,
  `request_url` text,
  `request_method` varchar(10) DEFAULT NULL,
  `request_body` json DEFAULT NULL,
  `meta` json DEFAULT NULL,
  `response_status` int DEFAULT NULL,
  `response_raw` json DEFAULT NULL,
  `response_decrypted` json DEFAULT NULL,
  `duration_ms` int DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  KEY `idx_project` (`project_id`),
  KEY `idx_merchant` (`merchant_id`),
  KEY `idx_created` (`created_at`),
  CONSTRAINT `request_history_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------- custom requests ----------------------------
-- Saved playground requests (re-runnable).
CREATE TABLE IF NOT EXISTS `custom_requests` (
  `id` varchar(50) NOT NULL,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL DEFAULT 'custom',
  `name` varchar(255) NOT NULL,
  `method` varchar(10) NOT NULL DEFAULT 'GET',
  `url` text NOT NULL,
  `headers` json DEFAULT NULL,
  `query` json DEFAULT NULL,
  `body` mediumtext,
  `body_type` varchar(20) DEFAULT 'none',
  `pre_script` mediumtext,
  `post_script` mediumtext,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------- script presets ----------------------------
-- Named signing/verify scripts, reusable across providers. scope: 'pre' | 'post'
CREATE TABLE IF NOT EXISTS `script_presets` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `name` varchar(255) NOT NULL,
  `scope` varchar(20) NOT NULL DEFAULT 'pre',
  `content` mediumtext NOT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  UNIQUE KEY `uniq_name_scope` (`name`,`scope`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------- integration PRDs ----------------------------
-- Generated integration PRDs (provider docs vs our docs, LLM-generated).
CREATE TABLE IF NOT EXISTS `integration_prds` (
  `id` varchar(50) NOT NULL,
  `uuid` char(36) NOT NULL,
  `project_id` varchar(50) NOT NULL,
  `provider_name` varchar(255) NOT NULL,
  `base_url` varchar(500) DEFAULT NULL,
  `currencies` json DEFAULT NULL,
  `features` json DEFAULT NULL,
  `environment` varchar(50) DEFAULT NULL,
  `notes` text,
  `docs_source` json DEFAULT NULL,
  `docs_text` mediumtext,
  `prd_json` mediumtext,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  KEY `project_id` (`project_id`),
  CONSTRAINT `integration_prds_ibfk_1` FOREIGN KEY (`project_id`) REFERENCES `projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------- callback events ----------------------------
-- Incoming webhook/callback payloads captured by the receiver.
CREATE TABLE IF NOT EXISTS `callback_events` (
  `id` int NOT NULL AUTO_INCREMENT,
  `uuid` char(36) NOT NULL,
  `method` varchar(10) NOT NULL,
  `path` text,
  `query` json DEFAULT NULL,
  `headers` json DEFAULT NULL,
  `body` mediumtext,
  `content_type` varchar(255) DEFAULT NULL,
  `ip` varchar(64) DEFAULT NULL,
  `received_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uuid` (`uuid`),
  KEY `idx_received` (`received_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
