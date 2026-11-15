-- Results of AI pronunciation / Speaking / Writing practice. Only adds one table; touches no existing data.
-- Back up the database before applying (see docs/agents/database.md).

CREATE TABLE IF NOT EXISTS ai_practice_attempts (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    kind ENUM('pronunciation', 'speaking', 'writing') NOT NULL,
    task VARCHAR(30) NOT NULL DEFAULT '',
    prompt_id VARCHAR(40) NOT NULL DEFAULT '',
    prompt_text TEXT NULL,
    response_text TEXT NULL,
    overall TINYINT UNSIGNED NOT NULL DEFAULT 0,
    result JSON NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_ai_practice_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_ai_practice_user_kind (user_id, kind, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
