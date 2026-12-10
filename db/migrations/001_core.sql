CREATE TABLE IF NOT EXISTS rb_accounts (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  username VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
  display_name VARCHAR(60) NOT NULL,
  password_hash VARCHAR(180) CHARACTER SET ascii NOT NULL,
  role ENUM('admin','member') NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rb_tokens (
  digest BINARY(32) PRIMARY KEY,
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  expiry BIGINT UNSIGNED NOT NULL,
  INDEX (account_id,expiry),
  FOREIGN KEY (account_id) REFERENCES rb_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS rb_preferences (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  profile JSON NOT NULL,
  plan JSON NOT NULL,
  revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
  FOREIGN KEY (account_id) REFERENCES rb_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS rb_training (
  account_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  workout_id VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  workout_day CHAR(10) NOT NULL,
  completed_at VARCHAR(32) NOT NULL,
  title VARCHAR(80) NOT NULL,
  difficulty VARCHAR(20) NOT NULL,
  items JSON NOT NULL,
  PRIMARY KEY (account_id,workout_id),
  INDEX (account_id,workout_day,completed_at),
  FOREIGN KEY (account_id) REFERENCES rb_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS rb_mutex (id TINYINT PRIMARY KEY) ENGINE=InnoDB;
INSERT IGNORE INTO rb_mutex (id) VALUES (1);
